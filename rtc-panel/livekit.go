package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func b64url(b []byte) string {
	return base64.RawURLEncoding.EncodeToString(b)
}

// lkToken 生成调用 LiveKit 管理接口用的 JWT（HS256，与 livekit.yaml 的 keys 配套）
func (p *Panel) lkToken(grants map[string]any) string {
	now := time.Now().Unix()
	claims := map[string]any{
		"iss":   p.cfg.LiveKitKey,
		"sub":   "echox-panel",
		"name":  "echox-panel",
		"nbf":   now - 10,
		"exp":   now + 600,
		"video": grants,
	}
	header := b64url([]byte(`{"alg":"HS256","typ":"JWT"}`))
	payload, _ := json.Marshal(claims)
	body := b64url(payload)
	mac := hmac.New(sha256.New, []byte(p.cfg.LiveKitSecret))
	mac.Write([]byte(header + "." + body))
	return header + "." + body + "." + b64url(mac.Sum(nil))
}

func (p *Panel) lkConfigured() bool {
	return strings.TrimSpace(p.cfg.LiveKitURL) != "" && p.cfg.LiveKitKey != "" && p.cfg.LiveKitSecret != ""
}

// lkCall 调 LiveKit 的 Twirp RoomService 接口
func (p *Panel) lkCall(method string, body map[string]any) (map[string]any, error) {
	if !p.lkConfigured() {
		return nil, fmt.Errorf("未配置 LiveKit 连接信息")
	}
	if body == nil {
		body = map[string]any{}
	}
	raw, _ := json.Marshal(body)
	url := strings.TrimRight(p.cfg.LiveKitURL, "/") + "/twirp/livekit.RoomService/" + method
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+p.lkToken(map[string]any{
		"roomCreate": true,
		"roomList":   true,
		"roomAdmin":  true,
		"roomRecord": true,
		"roomDelete": true,
		"canPublish": true,
		"canSubscribe": true,
	}))
	client := &http.Client{Timeout: 6 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("连接 LiveKit 失败: %v", err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if resp.StatusCode != http.StatusOK {
		var e struct {
			Code string `json:"code"`
			Msg  string `json:"msg"`
		}
		_ = json.Unmarshal(data, &e)
		msg := e.Msg
		if msg == "" {
			msg = strings.TrimSpace(string(data))
		}
		if msg == "" {
			msg = resp.Status
		}
		return nil, fmt.Errorf("LiveKit 返回错误: %s", msg)
	}
	out := map[string]any{}
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("LiveKit 响应解析失败: %v", err)
	}
	return out, nil
}

// mStr / mInt / mInt64 / mBool：兼容 protojson 的 lowerCamel 与 snake_case，且 int64 可能是字符串
func mStr(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k]; ok && v != nil {
			switch t := v.(type) {
			case string:
				return t
			case float64:
				return strconv.FormatFloat(t, 'f', -1, 64)
			case bool:
				if t {
					return "true"
				}
				return "false"
			}
		}
	}
	return ""
}

func mInt(m map[string]any, keys ...string) int {
	return int(mInt64(m, keys...))
}

func mInt64(m map[string]any, keys ...string) int64 {
	for _, k := range keys {
		v, ok := m[k]
		if !ok || v == nil {
			continue
		}
		switch t := v.(type) {
		case float64:
			return int64(t)
		case string:
			if n, err := strconv.ParseInt(t, 10, 64); err == nil {
				return n
			}
		case json.Number:
			if n, err := t.Int64(); err == nil {
				return n
			}
		}
	}
	return 0
}

func mBool(m map[string]any, keys ...string) bool {
	for _, k := range keys {
		v, ok := m[k]
		if !ok || v == nil {
			continue
		}
		switch t := v.(type) {
		case bool:
			return t
		case string:
			return t == "true" || t == "1"
		case float64:
			return t != 0
		}
	}
	return false
}

func toSlice(v any) []any {
	if s, ok := v.([]any); ok {
		return s
	}
	return nil
}

// RoomInfo 实时房间
type RoomInfo struct {
	Name            string
	SID             string
	NumParticipants int
	NumPublishers   int
	MaxParticipants int
	CreatedAt       int64
	ActiveRecording bool
}

// TrackInfo 参与者轨道
type TrackInfo struct {
	SID   string
	Type  string
	Name  string
	Muted bool
}

// ParticipantInfo 房间参与者
type ParticipantInfo struct {
	SID      string
	Identity string
	Name     string
	State    string
	JoinedAt int64
	Tracks   []TrackInfo
}

// ListRooms 获取实时房间列表
func (p *Panel) ListRooms() ([]RoomInfo, error) {
	resp, err := p.lkCall("ListRooms", map[string]any{})
	if err != nil {
		return nil, err
	}
	rooms := make([]RoomInfo, 0)
	for _, item := range toSlice(resp["rooms"]) {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		rooms = append(rooms, RoomInfo{
			Name:            mStr(m, "name"),
			SID:             mStr(m, "sid"),
			NumParticipants: mInt(m, "numParticipants", "num_participants"),
			NumPublishers:   mInt(m, "numPublishers", "num_publishers"),
			MaxParticipants: mInt(m, "maxParticipants", "max_participants"),
			CreatedAt:       mInt64(m, "creationTime", "creation_time"),
			ActiveRecording: mBool(m, "activeRecording", "active_recording"),
		})
	}
	return rooms, nil
}

// ListParticipants 获取房间内参与者
func (p *Panel) ListParticipants(room string) ([]ParticipantInfo, error) {
	resp, err := p.lkCall("ListParticipants", map[string]any{"room": room})
	if err != nil {
		return nil, err
	}
	list := make([]ParticipantInfo, 0)
	for _, item := range toSlice(resp["participants"]) {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		pr := ParticipantInfo{
			SID:      mStr(m, "sid"),
			Identity: mStr(m, "identity"),
			Name:     mStr(m, "name"),
			State:    mStr(m, "state"),
			JoinedAt: mInt64(m, "joinedAt", "joined_at"),
		}
		for _, ti := range toSlice(m["tracks"]) {
			tm, ok := ti.(map[string]any)
			if !ok {
				continue
			}
			pr.Tracks = append(pr.Tracks, TrackInfo{
				SID:   mStr(tm, "sid"),
				Type:  mStr(tm, "type"),
				Name:  mStr(tm, "name"),
				Muted: mBool(tm, "muted"),
			})
		}
		list = append(list, pr)
	}
	return list, nil
}

// DeleteRoom 结束房间（踢出所有人）
func (p *Panel) DeleteRoom(room string) error {
	_, err := p.lkCall("DeleteRoom", map[string]any{"room": room})
	return err
}

// RemoveParticipant 把某个参与者请出房间
func (p *Panel) RemoveParticipant(room, identity string) error {
	_, err := p.lkCall("RemoveParticipant", map[string]any{"room": room, "identity": identity})
	return err
}

// MutePublishedTrack 静音/取消静音某条轨道
func (p *Panel) MutePublishedTrack(room, identity, trackSID string, muted bool) error {
	_, err := p.lkCall("MutePublishedTrack", map[string]any{
		"room":     room,
		"identity": identity,
		"trackSid": trackSID,
		"muted":    muted,
	})
	return err
}
