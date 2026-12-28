// echox-panel —— Echox 语音/视频通话（LiveKit 自建）Go 管理面板
//
// 单文件二进制：管理员账号与会话、操作日志存 SQLite（bcrypt 密码），
// 通话记录读现有业务库（MySQL app_config/calls/users），实时房间与参与者走
// 本机 LiveKit RoomService（Twirp + JWT），服务启停与日志走 systemctl / journalctl。
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	_ "github.com/go-sql-driver/mysql"
	_ "github.com/mattn/go-sqlite3"
	"golang.org/x/crypto/bcrypt"
)

//go:embed templates/*.html static/* static/fonts/*
var assets embed.FS

const version = "1.0.0"

type Config struct {
	Listen        string `json:"listen"`
	DB            string `json:"db"`
	BasePath      string `json:"base_path"`
	SiteName      string `json:"site_name"`
	LiveKitURL    string `json:"livekit_url"`
	LiveKitKey    string `json:"livekit_key"`
	LiveKitSecret string `json:"livekit_secret"`
	MySQLDSN      string `json:"mysql_dsn"`
	WhisperDir    string `json:"whisper_dir"`
	ASRHealthURL  string `json:"asr_health_url"`
}

type Panel struct {
	cfg       Config
	db        *sql.DB
	mysql     *sql.DB
	sqliteErr error
	staticFS  fs.FS

	loginMu    sync.Mutex
	loginFails map[string]*loginFail
}

type loginFail struct {
	Count int
	Until time.Time
}

type Admin struct {
	ID          int64
	Username    string
	DisplayName string
	Role        string
	Disabled    bool
}

type Session struct {
	Token   string
	AdminID int64
	CSRF    string
	IP      string
	Expires int64
}

type ctxKey int

const (
	ctxKeyAdmin ctxKey = iota
	ctxKeySession
)

func main() {
	cfgPath := flag.String("config", "/opt/echox-rtc/panel/config.json", "config file path")
	flag.Parse()

	cfg, err := loadConfig(*cfgPath)
	if err != nil {
		log.Fatalf("load config: %v", err)
	}
	if cfg.BasePath == "/" {
		cfg.BasePath = ""
	}
	cfg.BasePath = strings.TrimRight(cfg.BasePath, "/")

	p := &Panel{cfg: cfg, loginFails: map[string]*loginFail{}}

	if err := os.MkdirAll(filepath.Dir(cfg.DB), 0755); err != nil {
		log.Fatalf("mkdir db dir: %v", err)
	}
	p.db, err = openSQLite(cfg.DB)
	if err != nil {
		log.Fatalf("open sqlite: %v", err)
	}

	if cfg.MySQLDSN != "" {
		if db, err := sql.Open("mysql", cfg.MySQLDSN); err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
			if err := db.PingContext(ctx); err != nil {
				log.Printf("mysql ping failed (will retry lazily): %v", err)
			}
			cancel()
			p.mysql = db
		} else {
			log.Printf("mysql open failed: %v", err)
		}
	}

	sub, err := fs.Sub(assets, "static")
	if err != nil {
		log.Fatalf("static fs: %v", err)
	}
	p.staticFS = sub

	mux := p.routes()
	var handler http.Handler = mux
	if cfg.BasePath != "" {
		inner := mux
		handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == cfg.BasePath {
				http.Redirect(w, r, cfg.BasePath+"/", http.StatusFound)
				return
			}
			if !strings.HasPrefix(r.URL.Path, cfg.BasePath+"/") {
				http.NotFound(w, r)
				return
			}
			http.StripPrefix(cfg.BasePath, inner).ServeHTTP(w, r)
		})
	}

	srv := &http.Server{
		Addr:              cfg.Listen,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	log.Printf("echox-panel %s listening on %s (base=%s)", version, cfg.Listen, cfg.BasePath)
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("listen: %v", err)
	}
}

func loadConfig(path string) (Config, error) {
	def := Config{
		Listen:       "127.0.0.1:7886",
		DB:           "/opt/echox-rtc/panel/panel.db",
		BasePath:     "/rtc-panel",
		SiteName:     "Echox 通话服务",
		LiveKitURL:   "http://127.0.0.1:7880",
		WhisperDir:   "/opt/echox-rtc/whisper/models",
		ASRHealthURL: "http://127.0.0.1:7883/health",
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return def, nil
		}
		return def, err
	}
	cfg := def
	if err := json.Unmarshal(data, &cfg); err != nil {
		return def, err
	}
	return cfg, nil
}

func openSQLite(path string) (*sql.DB, error) {
	dsn := "file:" + path + "?_busy_timeout=5000&_journal_mode=WAL&_foreign_keys=on"
	db, err := sql.Open("sqlite3", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS admins (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			username TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			display_name TEXT NOT NULL DEFAULT '',
			role TEXT NOT NULL DEFAULT 'admin',
			disabled INTEGER NOT NULL DEFAULT 0,
			created_at TEXT NOT NULL DEFAULT '',
			last_login_at TEXT NOT NULL DEFAULT '',
			last_login_ip TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS sessions (
			token TEXT PRIMARY KEY,
			admin_id INTEGER NOT NULL,
			csrf TEXT NOT NULL DEFAULT '',
			ip TEXT NOT NULL DEFAULT '',
			user_agent TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT '',
			expires_at INTEGER NOT NULL DEFAULT 0
		)`,
		`CREATE TABLE IF NOT EXISTS settings (
			k TEXT PRIMARY KEY,
			v TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS audit_logs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			admin_id INTEGER NOT NULL DEFAULT 0,
			username TEXT NOT NULL DEFAULT '',
			action TEXT NOT NULL DEFAULT '',
			detail TEXT NOT NULL DEFAULT '',
			ip TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at)`,
	}
	for _, s := range stmts {
		if _, err := db.Exec(s); err != nil {
			return nil, err
		}
	}
	return db, nil
}

func (p *Panel) routes() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("/login", p.handleLogin)
	mux.HandleFunc("/setup", p.handleSetup)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "ok")
	})
	mux.HandleFunc("/logout", p.authed(p.handleLogout))
	mux.HandleFunc("/", p.authed(p.handleDashboard))
	mux.HandleFunc("/calls", p.authed(p.handleCalls))
	mux.HandleFunc("/rooms", p.authed(p.handleRooms))
	mux.HandleFunc("/room", p.authed(p.handleRoom))
	mux.HandleFunc("/room/delete", p.authed(p.handleRoomDelete))
	mux.HandleFunc("/room/kick", p.authed(p.handleRoomKick))
	mux.HandleFunc("/room/mute", p.authed(p.handleRoomMute))
	mux.HandleFunc("/service", p.authed(p.handleService))
	mux.HandleFunc("/service/action", p.authed(p.handleServiceAction))
	mux.HandleFunc("/asr", p.authed(p.handleASR))
	mux.HandleFunc("/asr/save", p.authed(p.handleASRSave))
	mux.HandleFunc("/admins", p.authed(p.handleAdmins))
	mux.HandleFunc("/admins/create", p.authed(p.handleAdminCreate))
	mux.HandleFunc("/admins/toggle", p.authed(p.handleAdminToggle))
	mux.HandleFunc("/admins/password", p.authed(p.handleAdminPassword))
	mux.HandleFunc("/admins/delete", p.authed(p.handleAdminDelete))
	mux.HandleFunc("/account", p.authed(p.handleAccount))
	mux.HandleFunc("/account/save", p.authed(p.handleAccountSave))
	mux.HandleFunc("/logs", p.authed(p.handleLogs))
	mux.HandleFunc("/settings", p.authed(p.handleSettings))
	mux.HandleFunc("/settings/save", p.authed(p.handleSettingsSave))
	mux.Handle("/static/", http.StripPrefix("/static/", http.FileServer(http.FS(p.staticFS))))
	return mux
}

/* ------------------------------------------------------------------ 会话与权限 */

func randHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 16)
	}
	return hex.EncodeToString(b)
}

func (p *Panel) cookieName() string   { return "echox_rtc_sid" }
func (p *Panel) cookiePath() string {
	if p.cfg.BasePath != "" {
		return p.cfg.BasePath
	}
	return "/"
}

func (p *Panel) isSecure(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (p *Panel) createSession(w http.ResponseWriter, r *http.Request, adminID int64) (*Session, error) {
	s := &Session{
		Token:   randHex(24),
		AdminID: adminID,
		CSRF:    randHex(16),
		IP:      clientIP(r),
		Expires: time.Now().Add(7 * 24 * time.Hour).Unix(),
	}
	if _, err := p.db.Exec(`INSERT INTO sessions (token, admin_id, csrf, ip, user_agent, created_at, expires_at) VALUES (?,?,?,?,?,?,?)`,
		s.Token, s.AdminID, s.CSRF, s.IP, truncate(r.UserAgent(), 180), nowStr(), s.Expires); err != nil {
		return nil, err
	}
	http.SetCookie(w, &http.Cookie{
		Name:     p.cookieName(),
		Value:    s.Token,
		Path:     p.cookiePath(),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   p.isSecure(r),
		MaxAge:   7 * 24 * 3600,
	})
	return s, nil
}

func (p *Panel) loadSession(r *http.Request) *Session {
	c, err := r.Cookie(p.cookieName())
	if err != nil || c.Value == "" {
		return nil
	}
	var s Session
	err = p.db.QueryRow(`SELECT token, admin_id, csrf, ip, expires_at FROM sessions WHERE token = ?`, c.Value).
		Scan(&s.Token, &s.AdminID, &s.CSRF, &s.IP, &s.Expires)
	if err != nil {
		return nil
	}
	if s.Expires < time.Now().Unix() {
		_, _ = p.db.Exec(`DELETE FROM sessions WHERE token = ?`, s.Token)
		return nil
	}
	return &s
}

func (p *Panel) destroySession(w http.ResponseWriter, r *http.Request, token string) {
	_, _ = p.db.Exec(`DELETE FROM sessions WHERE token = ?`, token)
	http.SetCookie(w, &http.Cookie{
		Name:     p.cookieName(),
		Value:    "",
		Path:     p.cookiePath(),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		Secure:   p.isSecure(r),
		MaxAge:   -1,
	})
}

func (p *Panel) adminByID(id int64) *Admin {
	var a Admin
	var disabled int
	err := p.db.QueryRow(`SELECT id, username, display_name, role, disabled FROM admins WHERE id = ?`, id).
		Scan(&a.ID, &a.Username, &a.DisplayName, &a.Role, &disabled)
	if err != nil {
		return nil
	}
	a.Disabled = disabled != 0
	return &a
}

func (p *Panel) adminCount() int {
	var n int
	_ = p.db.QueryRow(`SELECT COUNT(*) FROM admins`).Scan(&n)
	return n
}

func (p *Panel) authed(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if p.adminCount() == 0 {
			http.Redirect(w, r, p.cfg.BasePath+"/setup", http.StatusSeeOther)
			return
		}
		sess := p.loadSession(r)
		if sess == nil {
			if r.Method == http.MethodPost {
				http.Error(w, "登录已过期，请刷新页面后重新登录", http.StatusUnauthorized)
				return
			}
			http.Redirect(w, r, p.cfg.BasePath+"/login", http.StatusSeeOther)
			return
		}
		if r.Method == http.MethodPost {
			if err := r.ParseForm(); err == nil {
				if r.FormValue("csrf") != sess.CSRF {
					http.Error(w, "CSRF 校验失败，请刷新页面重试", http.StatusBadRequest)
					return
				}
			}
		}
		admin := p.adminByID(sess.AdminID)
		if admin == nil || admin.Disabled {
			p.destroySession(w, r, sess.Token)
			http.Redirect(w, r, p.cfg.BasePath+"/login", http.StatusSeeOther)
			return
		}
		if r.Method == http.MethodPost {
			_ = r.ParseForm()
		}
		ctx := context.WithValue(r.Context(), ctxKeyAdmin, admin)
		ctx = context.WithValue(ctx, ctxKeySession, sess)
		next(w, r.WithContext(ctx))
	}
}

func currentAdmin(r *http.Request) *Admin {
	if a, ok := r.Context().Value(ctxKeyAdmin).(*Admin); ok {
		return a
	}
	return nil
}

func currentSession(r *http.Request) *Session {
	if s, ok := r.Context().Value(ctxKeySession).(*Session); ok {
		return s
	}
	return nil
}

/* ------------------------------------------------------------------ 登录 / 初始化 / 退出 */

func (p *Panel) handleSetup(w http.ResponseWriter, r *http.Request) {
	if p.adminCount() > 0 {
		http.Redirect(w, r, p.cfg.BasePath+"/login", http.StatusSeeOther)
		return
	}
	errMsg := ""
	if r.Method == http.MethodPost {
		_ = r.ParseForm()
		username := strings.TrimSpace(r.FormValue("username"))
		password := r.FormValue("password")
		confirm := r.FormValue("password2")
		display := strings.TrimSpace(r.FormValue("display_name"))
		switch {
		case !validUsername(username):
			errMsg = "用户名需为 3~24 位字母、数字、下划线、点或短横线"
		case len(password) < 6:
			errMsg = "密码至少 6 位"
		case password != confirm:
			errMsg = "两次输入的密码不一致"
		default:
			hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
			if err == nil {
				_, err = p.db.Exec(`INSERT INTO admins (username, password_hash, display_name, role, created_at) VALUES (?,?,?,'admin',?)`,
					username, string(hash), display, nowStr())
			}
			if err != nil {
				errMsg = "创建失败：" + err.Error()
			} else {
				http.Redirect(w, r, p.cfg.BasePath+"/login?msg="+url.QueryEscape("管理员已创建，请登录"), http.StatusSeeOther)
				return
			}
		}
	}
	p.render(w, "setup", p.page(r, "初始化管理员", "", map[string]any{
		"Err": errMsg, "LoginMode": true,
	}))
}

func (p *Panel) handleLogin(w http.ResponseWriter, r *http.Request) {
	if p.adminCount() == 0 {
		http.Redirect(w, r, p.cfg.BasePath+"/setup", http.StatusSeeOther)
		return
	}
	if p.loadSession(r) != nil {
		http.Redirect(w, r, p.cfg.BasePath+"/", http.StatusSeeOther)
		return
	}
	errMsg := ""
	if r.Method == http.MethodPost {
		_ = r.ParseForm()
		username := strings.TrimSpace(r.FormValue("username"))
		password := r.FormValue("password")
		ip := clientIP(r)
		if p.loginBlocked(ip) {
			errMsg = "登录失败次数过多，请 5 分钟后再试"
		} else {
			var id int64
			var hash string
			var disabled int
			err := p.db.QueryRow(`SELECT id, password_hash, disabled FROM admins WHERE username = ?`, username).Scan(&id, &hash, &disabled)
			if err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil {
				p.recordLoginFail(ip)
				errMsg = "用户名或密码错误"
			} else if disabled != 0 {
				errMsg = "该管理员已被禁用"
			} else {
				p.clearLoginFail(ip)
				if _, err := p.createSession(w, r, id); err != nil {
					errMsg = "创建会话失败：" + err.Error()
				} else {
					_, _ = p.db.Exec(`UPDATE admins SET last_login_at = ?, last_login_ip = ? WHERE id = ?`, nowStr(), ip, id)
					p.audit(r, "登录", "管理员登录面板")
					http.Redirect(w, r, p.cfg.BasePath+"/", http.StatusSeeOther)
					return
				}
			}
		}
	}
	p.render(w, "login", p.page(r, "管理员登录", "", map[string]any{
		"Err": errMsg, "LoginMode": true,
	}))
}

func (p *Panel) handleLogout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Redirect(w, r, p.cfg.BasePath+"/", http.StatusSeeOther)
		return
	}
	if s := currentSession(r); s != nil {
		p.audit(r, "退出登录", "")
		p.destroySession(w, r, s.Token)
	}
	http.Redirect(w, r, p.cfg.BasePath+"/login", http.StatusSeeOther)
}

func validUsername(s string) bool {
	if len(s) < 3 || len(s) > 24 {
		return false
	}
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '.' || c == '-') {
			return false
		}
	}
	return true
}

func (p *Panel) loginBlocked(ip string) bool {
	p.loginMu.Lock()
	defer p.loginMu.Unlock()
	f, ok := p.loginFails[ip]
	if !ok {
		return false
	}
	if time.Now().After(f.Until) {
		delete(p.loginFails, ip)
		return false
	}
	return f.Count >= 8
}

func (p *Panel) recordLoginFail(ip string) {
	p.loginMu.Lock()
	defer p.loginMu.Unlock()
	f, ok := p.loginFails[ip]
	if !ok || time.Now().After(f.Until) {
		f = &loginFail{}
		p.loginFails[ip] = f
	}
	f.Count++
	f.Until = time.Now().Add(5 * time.Minute)
}

func (p *Panel) clearLoginFail(ip string) {
	p.loginMu.Lock()
	defer p.loginMu.Unlock()
	delete(p.loginFails, ip)
}

/* ------------------------------------------------------------------ 通用工具 */

func nowStr() string {
	return time.Now().Format("2006-01-02 15:04:05")
}

func clientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		if ip := strings.TrimSpace(parts[0]); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

func (p *Panel) audit(r *http.Request, action, detail string) {
	var id int64
	username := ""
	if a := currentAdmin(r); a != nil {
		id = a.ID
		username = a.Username
	}
	_, _ = p.db.Exec(`INSERT INTO audit_logs (admin_id, username, action, detail, ip, created_at) VALUES (?,?,?,?,?,?)`,
		id, username, action, truncate(detail, 500), clientIP(r), nowStr())
}

func (p *Panel) getSetting(k, def string) string {
	var v string
	if err := p.db.QueryRow(`SELECT v FROM settings WHERE k = ?`, k).Scan(&v); err != nil {
		return def
	}
	return v
}

func (p *Panel) setSetting(k, v string) {
	_, _ = p.db.Exec(`INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v)
}

func (p *Panel) siteName() string {
	if n := p.getSetting("site_title", ""); n != "" {
		return n
	}
	if p.cfg.SiteName != "" {
		return p.cfg.SiteName
	}
	return "Echox 通话服务"
}

func (p *Panel) page(r *http.Request, title, active string, extra map[string]any) map[string]any {
	m := map[string]any{
		"Base":     p.cfg.BasePath,
		"Title":    title,
		"Active":   active,
		"SiteName": p.siteName(),
		"Version":  version,
		"Year":     time.Now().Year(),
		"Admin":    nil,
		"CSRF":     "",
		"Msg":      r.URL.Query().Get("msg"),
		"Err":      r.URL.Query().Get("err"),
	}
	if a := currentAdmin(r); a != nil {
		m["Admin"] = a
		m["CSRF"] = ""
		if s := currentSession(r); s != nil {
			m["CSRF"] = s.CSRF
		}
	}
	for k, v := range extra {
		m[k] = v
	}
	return m
}

func (p *Panel) redirectMsg(w http.ResponseWriter, r *http.Request, path, msg string, isErr bool) {
	q := url.Values{}
	if msg != "" {
		if isErr {
			q.Set("err", msg)
		} else {
			q.Set("msg", msg)
		}
	}
	target := p.cfg.BasePath + path
	if enc := q.Encode(); enc != "" {
		target += "?" + enc
	}
	http.Redirect(w, r, target, http.StatusSeeOther)
}

var funcMap = template.FuncMap{
	"mask": maskSecret,
	"bytes": humanBytes,
	"add":   func(a, b int) int { return a + b },
	"sub":   func(a, b int) int { return a - b },
	"dash": func(s string) string {
		if strings.TrimSpace(s) == "" {
			return "—"
		}
		return s
	},
	"dur": formatDuration,
	"ts": func(unix int64) string {
		if unix <= 0 {
			return "—"
		}
		return time.Unix(unix, 0).Format("2006-01-02 15:04:05")
	},
	"join": strings.Join,
	"inc":  func(i int) int { return i + 1 },
	"dec":  func(i int) int { return i - 1 },
	"eq":   func(a, b any) bool { return fmt.Sprint(a) == fmt.Sprint(b) },
}

func (p *Panel) render(w http.ResponseWriter, page string, data map[string]any) {
	tmpl, err := template.New("layout").Funcs(funcMap).ParseFS(assets, "templates/layout.html", "templates/"+page+".html")
	if err != nil {
		http.Error(w, "模板解析失败: "+err.Error(), http.StatusInternalServerError)
		return
	}
	var buf bytes.Buffer
	if err := tmpl.ExecuteTemplate(&buf, "layout", data); err != nil {
		http.Error(w, "页面渲染失败: "+err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(buf.Bytes())
}

func maskSecret(s string) string {
	if s == "" {
		return "（未设置）"
	}
	r := []rune(s)
	if len(r) <= 6 {
		return strings.Repeat("•", len(r))
	}
	return string(r[:3]) + strings.Repeat("•", 6) + string(r[len(r)-3:])
}

func humanBytes(n int64) string {
	if n < 0 {
		return "0 B"
	}
	units := []string{"B", "KB", "MB", "GB", "TB"}
	f := float64(n)
	i := 0
	for f >= 1024 && i < len(units)-1 {
		f /= 1024
		i++
	}
	if i == 0 {
		return fmt.Sprintf("%.0f %s", f, units[i])
	}
	return fmt.Sprintf("%.1f %s", f, units[i])
}

func formatDuration(sec int) string {
	if sec <= 0 {
		return "—"
	}
	if sec >= 3600 {
		return fmt.Sprintf("%d:%02d:%02d", sec/3600, (sec%3600)/60, sec%60)
	}
	return fmt.Sprintf("%02d:%02d", sec/60, sec%60)
}

func runOut(timeout time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, name, args...)
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

/* ------------------------------------------------------------------ 仪表盘 */

func (p *Panel) handleDashboard(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	extra := map[string]any{
		"ASRURL": p.cfg.ASRHealthURL, "LiveKitOK": false, "LiveKitErr": "",
		"RoomCount": 0, "PartCount": 0, "Rooms": []RoomInfo{},
		"HasDB": p.mysql != nil, "Stats": map[string]int{}, "Recent": []CallRow{},
		"Sys": sysInfo(), "Services": serviceBrief(),
	}
	if p.lkConfigured() {
		if rooms, err := p.ListRooms(); err == nil {
			total := 0
			for _, rm := range rooms {
				total += rm.NumParticipants
			}
			extra["LiveKitOK"] = true
			extra["RoomCount"] = len(rooms)
			extra["PartCount"] = total
			if len(rooms) > 5 {
				extra["Rooms"] = rooms[:5]
			} else {
				extra["Rooms"] = rooms
			}
		} else {
			extra["LiveKitErr"] = err.Error()
		}
	} else {
		extra["LiveKitErr"] = "未配置 LiveKit 连接信息"
	}
	if p.mysql != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		stats := map[string]int{"total": 0, "today": 0, "active": 0, "ringing": 0, "missed": 0, "declined": 0, "connected": 0}
		row := p.mysql.QueryRowContext(ctx, `SELECT COUNT(*),
			COALESCE(SUM(created_at >= CURDATE()),0),
			COALESCE(SUM(status = 'active'),0),
			COALESCE(SUM(status = 'ringing'),0),
			COALESCE(SUM(status = 'missed'),0),
			COALESCE(SUM(status = 'declined'),0),
			COALESCE(SUM(started_at IS NOT NULL AND status IN ('active','ended')),0)
			FROM calls`)
		var total, today, active, ringing, missed, declined, connected int
		if err := row.Scan(&total, &today, &active, &ringing, &missed, &declined, &connected); err == nil {
			stats = map[string]int{"total": total, "today": today, "active": active, "ringing": ringing, "missed": missed, "declined": declined, "connected": connected}
		}
		extra["Stats"] = stats
		if calls, err := p.queryCalls(ctx, "1=1", nil, 8, 0); err == nil {
			extra["Recent"] = calls
		}
	}
	if h, ok := p.asrHealth(); ok {
		extra["ASRHealth"] = h
	}
	p.render(w, "dashboard", p.page(r, "仪表盘", "dashboard", extra))
}

/* ------------------------------------------------------------------ 通话记录（MySQL） */

type CallRow struct {
	ID          int64
	Type        int
	Status      string
	Room        string
	CallerID    int64
	CalleeID    int64
	CallerName  string
	CalleeName  string
	StartedAt   string
	EndedAt     string
	CreatedAt   string
	DurationSec int
}

func (p *Panel) queryCalls(ctx context.Context, where string, args []any, limit, offset int) ([]CallRow, error) {
	base := `SELECT c.id, c.type, c.status, c.room, c.caller_id, c.callee_id,
		COALESCE(NULLIF(u1.nickname,''), u1.username, CONCAT('用户', c.caller_id)) AS caller_name,
		COALESCE(NULLIF(u2.nickname,''), u2.username, CONCAT('用户', c.callee_id)) AS callee_name,
		COALESCE(c.started_at, ''), COALESCE(c.ended_at, ''), c.created_at,
		COALESCE(TIMESTAMPDIFF(SECOND, c.started_at, COALESCE(c.ended_at, NOW())), 0)
		FROM calls c
		LEFT JOIN users u1 ON u1.id = c.caller_id
		LEFT JOIN users u2 ON u2.id = c.callee_id
		WHERE ` + where + ` ORDER BY c.id DESC LIMIT ? OFFSET ?`
	qargs := append(append([]any{}, args...), limit, offset)
	rows, err := p.mysql.QueryContext(ctx, base, qargs...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := make([]CallRow, 0, limit)
	for rows.Next() {
		var c CallRow
		if err := rows.Scan(&c.ID, &c.Type, &c.Status, &c.Room, &c.CallerID, &c.CalleeID, &c.CallerName, &c.CalleeName, &c.StartedAt, &c.EndedAt, &c.CreatedAt, &c.DurationSec); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (p *Panel) countCalls(ctx context.Context, where string, args []any) (int, error) {
	var n int
	err := p.mysql.QueryRowContext(ctx, `SELECT COUNT(*) FROM calls c
		LEFT JOIN users u1 ON u1.id = c.caller_id
		LEFT JOIN users u2 ON u2.id = c.callee_id
		WHERE `+where, args...).Scan(&n)
	return n, err
}

func (p *Panel) handleCalls(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	typ := strings.TrimSpace(r.URL.Query().Get("type"))
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	const perPage = 20
	extra := map[string]any{
		"HasDB": p.mysql != nil, "Q": q, "Status": status, "Type": typ, "Page": page,
		"Pages": 1, "Total": 0, "Calls": []CallRow{}, "PrevURL": "", "NextURL": "",
	}
	if p.mysql == nil {
		p.render(w, "calls", p.page(r, "通话记录", "calls", extra))
		return
	}
	where := "1=1"
	args := []any{}
	if status != "" {
		where += " AND c.status = ?"
		args = append(args, status)
	}
	if typ == "1" || typ == "2" {
		where += " AND c.type = ?"
		args = append(args, typ)
	}
	if q != "" {
		like := "%" + q + "%"
		where += " AND (u1.username LIKE ? OR u1.nickname LIKE ? OR u2.username LIKE ? OR u2.nickname LIKE ? OR c.room LIKE ? OR c.id = ?)"
		idv, _ := strconv.ParseInt(q, 10, 64)
		args = append(args, like, like, like, like, like, idv)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	total, err := p.countCalls(ctx, where, args)
	if err != nil {
		extra["Err"] = "查询失败：" + err.Error()
	} else {
		pages := (total + perPage - 1) / perPage
		if pages < 1 {
			pages = 1
		}
		if page > pages {
			page = pages
		}
		calls, err := p.queryCalls(ctx, where, args, perPage, (page-1)*perPage)
		if err != nil {
			extra["Err"] = "查询失败：" + err.Error()
		} else {
			extra["Calls"] = calls
		}
		extra["Page"] = page
		extra["Pages"] = pages
		extra["Total"] = total
		mk := func(pg int) string {
			v := url.Values{}
			v.Set("page", strconv.Itoa(pg))
			if q != "" {
				v.Set("q", q)
			}
			if status != "" {
				v.Set("status", status)
			}
			if typ != "" {
				v.Set("type", typ)
			}
			return p.cfg.BasePath + "/calls?" + v.Encode()
		}
		if page > 1 {
			extra["PrevURL"] = mk(page - 1)
		}
		if page < pages {
			extra["NextURL"] = mk(page + 1)
		}
	}
	p.render(w, "calls", p.page(r, "通话记录", "calls", extra))
}

/* ------------------------------------------------------------------ 实时房间 */

func (p *Panel) handleRooms(w http.ResponseWriter, r *http.Request) {
	extra := map[string]any{"Rooms": []RoomInfo{}, "Err": "", "LiveKitOK": false}
	if !p.lkConfigured() {
		extra["Err"] = "未配置 LiveKit 连接信息"
	} else if rooms, err := p.ListRooms(); err != nil {
		extra["Err"] = err.Error()
	} else {
		extra["LiveKitOK"] = true
		extra["Rooms"] = rooms
	}
	p.render(w, "rooms", p.page(r, "实时房间", "rooms", extra))
}

func (p *Panel) handleRoom(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimSpace(r.URL.Query().Get("name"))
	if name == "" {
		p.redirectMsg(w, r, "/rooms", "", false)
		return
	}
	extra := map[string]any{"Room": name, "Participants": []ParticipantInfo{}, "Err": ""}
	if !p.lkConfigured() {
		extra["Err"] = "未配置 LiveKit 连接信息"
	} else if list, err := p.ListParticipants(name); err != nil {
		extra["Err"] = err.Error()
	} else {
		extra["Participants"] = list
	}
	p.render(w, "room", p.page(r, "房间详情", "rooms", extra))
}

func (p *Panel) handleRoomDelete(w http.ResponseWriter, r *http.Request) {
	room := strings.TrimSpace(r.FormValue("room"))
	if room == "" {
		p.redirectMsg(w, r, "/rooms", "缺少房间名", true)
		return
	}
	if err := p.DeleteRoom(room); err != nil {
		p.redirectMsg(w, r, "/rooms", "结束房间失败："+err.Error(), true)
		return
	}
	p.audit(r, "结束房间", room)
	p.redirectMsg(w, r, "/rooms", "房间 "+room+" 已结束", false)
}

func (p *Panel) handleRoomKick(w http.ResponseWriter, r *http.Request) {
	room := strings.TrimSpace(r.FormValue("room"))
	identity := strings.TrimSpace(r.FormValue("identity"))
	back := "/room?name=" + url.QueryEscape(room)
	if room == "" || identity == "" {
		p.redirectMsg(w, r, "/rooms", "参数错误", true)
		return
	}
	if err := p.RemoveParticipant(room, identity); err != nil {
		p.redirectMsg(w, r, back, "移出失败："+err.Error(), true)
		return
	}
	p.audit(r, "移出参与者", room+" / "+identity)
	p.redirectMsg(w, r, back, "已将 "+identity+" 移出房间", false)
}

func (p *Panel) handleRoomMute(w http.ResponseWriter, r *http.Request) {
	room := strings.TrimSpace(r.FormValue("room"))
	identity := strings.TrimSpace(r.FormValue("identity"))
	track := strings.TrimSpace(r.FormValue("track"))
	muted := r.FormValue("muted") == "1"
	back := "/room?name=" + url.QueryEscape(room)
	if room == "" || identity == "" || track == "" {
		p.redirectMsg(w, r, "/rooms", "参数错误", true)
		return
	}
	if err := p.MutePublishedTrack(room, identity, track, muted); err != nil {
		p.redirectMsg(w, r, back, "操作失败："+err.Error(), true)
		return
	}
	act := "取消静音轨道"
	if muted {
		act = "静音轨道"
	}
	p.audit(r, act, room+" / "+identity+" / "+track)
	p.redirectMsg(w, r, back, act+"成功", false)
}

/* ------------------------------------------------------------------ 服务控制 */

var serviceWhitelist = []string{"echox-livekit", "echox-asr", "nginx"}

type SvcStatus struct {
	Name   string
	Active string
	Sub    string
	PID    string
	Mem    string
	Since  string
}

func serviceStatus(name string) SvcStatus {
	st := SvcStatus{Name: name, Active: "unknown"}
	out, err := runOut(4*time.Second, "systemctl", "show", name,
		"-p", "ActiveState", "-p", "SubState", "-p", "MainPID", "-p", "MemoryCurrent", "-p", "ExecMainStartTimestamp")
	if err != nil {
		st.Active = "未安装/未运行"
		return st
	}
	for _, line := range strings.Split(out, "\n") {
		kv := strings.SplitN(line, "=", 2)
		if len(kv) != 2 {
			continue
		}
		switch kv[0] {
		case "ActiveState":
			st.Active = kv[1]
		case "SubState":
			st.Sub = kv[1]
		case "MainPID":
			st.PID = kv[1]
		case "MemoryCurrent":
			if n, err := strconv.ParseInt(kv[1], 10, 64); err == nil {
				st.Mem = humanBytes(n)
			}
		case "ExecMainStartTimestamp":
			st.Since = kv[1]
		}
	}
	if st.PID == "0" {
		st.PID = ""
	}
	return st
}

func serviceBrief() []SvcStatus {
	list := make([]SvcStatus, 0, len(serviceWhitelist))
	for _, n := range serviceWhitelist {
		list = append(list, serviceStatus(n))
	}
	return list
}

func (p *Panel) handleService(w http.ResponseWriter, r *http.Request) {
	svc := r.URL.Query().Get("svc")
	allowed := false
	for _, n := range serviceWhitelist {
		if n == svc {
			allowed = true
		}
	}
	if !allowed {
		svc = serviceWhitelist[0]
	}
	logs := ""
	if out, err := runOut(5*time.Second, "journalctl", "-u", svc, "-n", "100", "--no-pager", "-o", "short-iso"); err == nil {
		logs = out
	} else {
		logs = "读取日志失败：" + err.Error()
	}
	p.render(w, "service", p.page(r, "服务管理", "service", map[string]any{
		"Services": serviceBrief(),
		"Current":  svc,
		"Status":   serviceStatus(svc),
		"Logs":     logs,
	}))
}

func (p *Panel) handleServiceAction(w http.ResponseWriter, r *http.Request) {
	svc := strings.TrimSpace(r.FormValue("svc"))
	action := strings.TrimSpace(r.FormValue("action"))
	okSvc := false
	for _, n := range serviceWhitelist {
		if n == svc {
			okSvc = true
		}
	}
	okAct := action == "start" || action == "stop" || action == "restart"
	if !okSvc || !okAct {
		p.redirectMsg(w, r, "/service", "参数不合法", true)
		return
	}
	out, err := runOut(25*time.Second, "systemctl", action, svc)
	if err != nil {
		p.audit(r, "服务操作失败", svc+" "+action+" "+truncate(out, 120))
		p.redirectMsg(w, r, "/service?svc="+url.QueryEscape(svc), "操作失败："+truncate(out, 160), true)
		return
	}
	p.audit(r, "服务操作", svc+" "+action)
	p.redirectMsg(w, r, "/service?svc="+url.QueryEscape(svc), "已执行：systemctl "+action+" "+svc, false)
}

/* ------------------------------------------------------------------ 系统信息 */

type SysInfo struct {
	Hostname string
	Load1    string
	Load5    string
	Load15   string
	Uptime   string
	MemTotal int64
	MemAvail int64
	MemPct   int
	DiskTot  int64
	DiskFree int64
	DiskPct  int
	NumCPU   int
	GoVer    string
}

func sysInfo() SysInfo {
	si := SysInfo{GoVer: "go1.21+", NumCPU: 1}
	si.Hostname, _ = os.Hostname()
	if b, err := os.ReadFile("/proc/loadavg"); err == nil {
		f := strings.Fields(string(b))
		if len(f) >= 3 {
			si.Load1, si.Load5, si.Load15 = f[0], f[1], f[2]
		}
	}
	if b, err := os.ReadFile("/proc/uptime"); err == nil {
		f := strings.Fields(string(b))
		if len(f) > 0 {
			if sec, err := strconv.ParseFloat(f[0], 64); err == nil {
				si.Uptime = humanUptime(int64(sec))
			}
		}
	}
	if b, err := os.ReadFile("/proc/meminfo"); err == nil {
		for _, line := range strings.Split(string(b), "\n") {
			f := strings.Fields(line)
			if len(f) < 2 {
				continue
			}
			n, _ := strconv.ParseInt(f[1], 10, 64)
			switch f[0] {
			case "MemTotal:":
				si.MemTotal = n * 1024
			case "MemAvailable:":
				si.MemAvail = n * 1024
			}
		}
		if si.MemTotal > 0 {
			si.MemPct = int(float64(si.MemTotal-si.MemAvail) / float64(si.MemTotal) * 100)
		}
	}
	var st syscall.Statfs_t
	if err := syscall.Statfs("/", &st); err == nil {
		si.DiskTot = int64(st.Blocks) * int64(st.Bsize)
		si.DiskFree = int64(st.Bavail) * int64(st.Bsize)
		if si.DiskTot > 0 {
			si.DiskPct = int(float64(si.DiskTot-si.DiskFree) / float64(si.DiskTot) * 100)
		}
	}
	return si
}

func humanUptime(sec int64) string {
	d := sec / 86400
	h := (sec % 86400) / 3600
	m := (sec % 3600) / 60
	if d > 0 {
		return fmt.Sprintf("%d 天 %d 小时", d, h)
	}
	if h > 0 {
		return fmt.Sprintf("%d 小时 %d 分", h, m)
	}
	return fmt.Sprintf("%d 分钟", m)
}

/* ------------------------------------------------------------------ 语音识别（app_config + echox-asr） */

type ModelFile struct {
	Name string
	Size string
	Path string
}

func (p *Panel) asrHealth() (map[string]any, bool) {
	url := p.cfg.ASRHealthURL
	if url == "" {
		return nil, false
	}
	client := &http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get(url)
	if err != nil {
		return nil, false
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	out := map[string]any{}
	if json.Unmarshal(data, &out) != nil {
		return nil, false
	}
	return out, true
}

func (p *Panel) asrConfigFromDB() map[string]string {
	cfg := map[string]string{}
	if p.mysql == nil {
		return cfg
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	rows, err := p.mysql.QueryContext(ctx, `SELECT k, COALESCE(v, '') FROM app_config WHERE k LIKE 'asr\_%'`)
	if err != nil {
		return cfg
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if rows.Scan(&k, &v) == nil {
			cfg[k] = v
		}
	}
	return cfg
}

func (p *Panel) handleASR(w http.ResponseWriter, r *http.Request) {
	cfg := p.asrConfigFromDB()
	models := make([]ModelFile, 0)
	dir := p.cfg.WhisperDir
	if dir != "" {
		if ents, err := os.ReadDir(dir); err == nil {
			for _, e := range ents {
				if e.IsDir() || !strings.HasSuffix(e.Name(), ".bin") {
					continue
				}
				size := int64(0)
				if info, err := e.Info(); err == nil {
					size = info.Size()
				}
				models = append(models, ModelFile{Name: e.Name(), Size: humanBytes(size), Path: filepath.Join(dir, e.Name())})
			}
		}
	}
	health, healthOK := p.asrHealth()
	p.render(w, "asr", p.page(r, "语音识别", "asr", map[string]any{
		"HasDB":   p.mysql != nil,
		"Cfg":     cfg,
		"Models":  models,
		"Health":  health,
		"HealthOK": healthOK,
	}))
}

func (p *Panel) handleASRSave(w http.ResponseWriter, r *http.Request) {
	if p.mysql == nil {
		p.redirectMsg(w, r, "/asr", "未配置 MySQL，无法保存", true)
		return
	}
	engine := r.FormValue("asr_engine")
	if engine != "local" && engine != "openai" && engine != "tencent" {
		engine = "local"
	}
	values := map[string]string{
		"asr_engine":              engine,
		"asr_local_model":         strings.TrimSpace(r.FormValue("asr_local_model")),
		"asr_base_url":            strings.TrimRight(strings.TrimSpace(r.FormValue("asr_base_url")), "/"),
		"asr_api_key":             strings.TrimSpace(r.FormValue("asr_api_key")),
		"asr_model":               strings.TrimSpace(r.FormValue("asr_model")),
		"asr_tencent_secret_id":   strings.TrimSpace(r.FormValue("asr_tencent_secret_id")),
		"asr_tencent_secret_key":  strings.TrimSpace(r.FormValue("asr_tencent_secret_key")),
		"asr_tencent_region":      strings.TrimSpace(r.FormValue("asr_tencent_region")),
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for k, v := range values {
		if k == "asr_tencent_region" && v == "" {
			v = "ap-shanghai"
		}
		if _, err := p.mysql.ExecContext(ctx, `INSERT INTO app_config (k, v, updated_at) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = NOW()`, k, v); err != nil {
			p.redirectMsg(w, r, "/asr", "保存失败："+err.Error(), true)
			return
		}
	}
	p.audit(r, "修改语音识别设置", "engine="+engine+" model="+values["asr_local_model"])
	p.redirectMsg(w, r, "/asr", "语音识别设置已保存", false)
}

/* ------------------------------------------------------------------ 管理员管理 */

func (p *Panel) handleAdmins(w http.ResponseWriter, r *http.Request) {
	type row struct {
		ID          int64
		Username    string
		DisplayName string
		Role        string
		Disabled    bool
		CreatedAt   string
		LastLoginAt string
		LastLoginIP string
		IsSelf      bool
	}
	rows, err := p.db.Query(`SELECT id, username, display_name, role, disabled, created_at, last_login_at, last_login_ip FROM admins ORDER BY id ASC`)
	list := make([]row, 0)
	if err == nil {
		defer rows.Close()
		me := currentAdmin(r)
		for rows.Next() {
			var it row
			var disabled int
			if rows.Scan(&it.ID, &it.Username, &it.DisplayName, &it.Role, &disabled, &it.CreatedAt, &it.LastLoginAt, &it.LastLoginIP) == nil {
				it.Disabled = disabled != 0
				it.IsSelf = me != nil && me.ID == it.ID
				list = append(list, it)
			}
		}
	}
	p.render(w, "admins", p.page(r, "管理员", "admins", map[string]any{"Admins": list}))
}

func (p *Panel) handleAdminCreate(w http.ResponseWriter, r *http.Request) {
	username := strings.TrimSpace(r.FormValue("username"))
	password := r.FormValue("password")
	display := strings.TrimSpace(r.FormValue("display_name"))
	if !validUsername(username) || len(password) < 6 {
		p.redirectMsg(w, r, "/admins", "用户名需 3~24 位字母数字下划线，密码至少 6 位", true)
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		p.redirectMsg(w, r, "/admins", "生成密码失败", true)
		return
	}
	if _, err := p.db.Exec(`INSERT INTO admins (username, password_hash, display_name, role, created_at) VALUES (?,?,?,'admin',?)`,
		username, string(hash), display, nowStr()); err != nil {
		p.redirectMsg(w, r, "/admins", "创建失败（用户名可能已存在）："+err.Error(), true)
		return
	}
	p.audit(r, "新增管理员", username)
	p.redirectMsg(w, r, "/admins", "管理员 "+username+" 已创建", false)
}

func (p *Panel) handleAdminToggle(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.FormValue("id"), 10, 64)
	me := currentAdmin(r)
	if me == nil || id == me.ID {
		p.redirectMsg(w, r, "/admins", "不能禁用当前登录账号", true)
		return
	}
	target := p.adminByID(id)
	if target == nil {
		p.redirectMsg(w, r, "/admins", "管理员不存在", true)
		return
	}
	next := 1
	if target.Disabled {
		next = 0
	}
	if _, err := p.db.Exec(`UPDATE admins SET disabled = ? WHERE id = ?`, next, id); err != nil {
		p.redirectMsg(w, r, "/admins", "操作失败："+err.Error(), true)
		return
	}
	if next == 1 {
		_, _ = p.db.Exec(`DELETE FROM sessions WHERE admin_id = ?`, id)
	}
	act := "启用管理员"
	if next == 1 {
		act = "禁用管理员"
	}
	p.audit(r, act, target.Username)
	p.redirectMsg(w, r, "/admins", act+"："+target.Username, false)
}

func (p *Panel) handleAdminPassword(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.FormValue("id"), 10, 64)
	password := r.FormValue("password")
	if len(password) < 6 {
		p.redirectMsg(w, r, "/admins", "新密码至少 6 位", true)
		return
	}
	target := p.adminByID(id)
	if target == nil {
		p.redirectMsg(w, r, "/admins", "管理员不存在", true)
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		p.redirectMsg(w, r, "/admins", "生成密码失败", true)
		return
	}
	if _, err := p.db.Exec(`UPDATE admins SET password_hash = ? WHERE id = ?`, string(hash), id); err != nil {
		p.redirectMsg(w, r, "/admins", "保存失败："+err.Error(), true)
		return
	}
	me := currentAdmin(r)
	if me != nil && me.ID != id {
		_, _ = p.db.Exec(`DELETE FROM sessions WHERE admin_id = ?`, id)
	}
	p.audit(r, "重置管理员密码", target.Username)
	p.redirectMsg(w, r, "/admins", "已重置 "+target.Username+" 的密码", false)
}

func (p *Panel) handleAdminDelete(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.FormValue("id"), 10, 64)
	me := currentAdmin(r)
	if me == nil || id == me.ID {
		p.redirectMsg(w, r, "/admins", "不能删除当前登录账号", true)
		return
	}
	target := p.adminByID(id)
	if target == nil {
		p.redirectMsg(w, r, "/admins", "管理员不存在", true)
		return
	}
	if p.adminCount() <= 1 {
		p.redirectMsg(w, r, "/admins", "至少保留一个管理员", true)
		return
	}
	_, _ = p.db.Exec(`DELETE FROM sessions WHERE admin_id = ?`, id)
	if _, err := p.db.Exec(`DELETE FROM admins WHERE id = ?`, id); err != nil {
		p.redirectMsg(w, r, "/admins", "删除失败："+err.Error(), true)
		return
	}
	p.audit(r, "删除管理员", target.Username)
	p.redirectMsg(w, r, "/admins", "已删除管理员 "+target.Username, false)
}

/* ------------------------------------------------------------------ 个人账号 */

func (p *Panel) handleAccount(w http.ResponseWriter, r *http.Request) {
	me := currentAdmin(r)
	var createdAt, lastLogin, lastIP string
	if me != nil {
		_ = p.db.QueryRow(`SELECT created_at, last_login_at, last_login_ip FROM admins WHERE id = ?`, me.ID).Scan(&createdAt, &lastLogin, &lastIP)
	}
	p.render(w, "account", p.page(r, "个人账号", "account", map[string]any{
		"CreatedAt": createdAt, "LastLogin": lastLogin, "LastIP": lastIP,
	}))
}

func (p *Panel) handleAccountSave(w http.ResponseWriter, r *http.Request) {
	me := currentAdmin(r)
	if me == nil {
		http.Redirect(w, r, p.cfg.BasePath+"/login", http.StatusSeeOther)
		return
	}
	display := strings.TrimSpace(r.FormValue("display_name"))
	oldPwd := r.FormValue("old_password")
	newPwd := r.FormValue("new_password")
	_, _ = p.db.Exec(`UPDATE admins SET display_name = ? WHERE id = ?`, truncate(display, 40), me.ID)
	msg := "资料已保存"
	if newPwd != "" {
		if len(newPwd) < 6 {
			p.redirectMsg(w, r, "/account", "新密码至少 6 位", true)
			return
		}
		var hash string
		if err := p.db.QueryRow(`SELECT password_hash FROM admins WHERE id = ?`, me.ID).Scan(&hash); err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(oldPwd)) != nil {
			p.redirectMsg(w, r, "/account", "当前密码不正确", true)
			return
		}
		nh, err := bcrypt.GenerateFromPassword([]byte(newPwd), bcrypt.DefaultCost)
		if err != nil {
			p.redirectMsg(w, r, "/account", "生成密码失败", true)
			return
		}
		_, _ = p.db.Exec(`UPDATE admins SET password_hash = ? WHERE id = ?`, string(nh), me.ID)
		msg = "密码已修改"
		p.audit(r, "修改自己的密码", "")
	}
	p.audit(r, "修改个人资料", display)
	p.redirectMsg(w, r, "/account", msg, false)
}

/* ------------------------------------------------------------------ 操作日志 */

func (p *Panel) handleLogs(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	const perPage = 50
	var total int
	_ = p.db.QueryRow(`SELECT COUNT(*) FROM audit_logs`).Scan(&total)
	pages := (total + perPage - 1) / perPage
	if pages < 1 {
		pages = 1
	}
	if page > pages {
		page = pages
	}
	type logRow struct {
		ID        int64
		Username  string
		Action    string
		Detail    string
		IP        string
		CreatedAt string
	}
	rows, err := p.db.Query(`SELECT id, username, action, detail, ip, created_at FROM audit_logs ORDER BY id DESC LIMIT ? OFFSET ?`, perPage, (page-1)*perPage)
	list := make([]logRow, 0)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var it logRow
			if rows.Scan(&it.ID, &it.Username, &it.Action, &it.Detail, &it.IP, &it.CreatedAt) == nil {
				list = append(list, it)
			}
		}
	}
	extra := map[string]any{"Logs": list, "Page": page, "Pages": pages, "Total": total}
	if page > 1 {
		extra["PrevURL"] = p.cfg.BasePath + "/logs?page=" + strconv.Itoa(page-1)
	}
	if page < pages {
		extra["NextURL"] = p.cfg.BasePath + "/logs?page=" + strconv.Itoa(page+1)
	}
	p.render(w, "logs", p.page(r, "操作日志", "logs", extra))
}

/* ------------------------------------------------------------------ 面板设置 */

func (p *Panel) handleSettings(w http.ResponseWriter, r *http.Request) {
	mysqlHost := ""
	if p.cfg.MySQLDSN != "" {
		// 仅展示 @ 之后的主机部分，避免泄露账号密码
		if idx := strings.LastIndex(p.cfg.MySQLDSN, "@"); idx >= 0 {
			rest := p.cfg.MySQLDSN[idx+1:]
			if slash := strings.Index(rest, "/"); slash >= 0 {
				mysqlHost = rest[:slash]
			} else {
				mysqlHost = rest
			}
		} else {
			mysqlHost = "已配置"
		}
	}
	p.render(w, "settings", p.page(r, "面板设置", "settings", map[string]any{
		"SiteTitle":    p.getSetting("site_title", ""),
		"SiteNote":     p.getSetting("site_note", ""),
		"LiveKitURL":   p.cfg.LiveKitURL,
		"LiveKitKey":   maskSecret(p.cfg.LiveKitKey),
		"LiveKitSec":   maskSecret(p.cfg.LiveKitSecret),
		"MySQLHost":    mysqlHost,
		"DBPath":       p.cfg.DB,
		"WhisperDir":   p.cfg.WhisperDir,
		"BasePath":     p.cfg.BasePath,
		"Listen":       p.cfg.Listen,
		"HasDB":        p.mysql != nil,
	}))
}

func (p *Panel) handleSettingsSave(w http.ResponseWriter, r *http.Request) {
	title := truncate(strings.TrimSpace(r.FormValue("site_title")), 40)
	note := truncate(strings.TrimSpace(r.FormValue("site_note")), 200)
	p.setSetting("site_title", title)
	p.setSetting("site_note", note)
	p.audit(r, "修改面板设置", "title="+title)
	p.redirectMsg(w, r, "/settings", "设置已保存", false)
}
