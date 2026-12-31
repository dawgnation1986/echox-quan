<?php
/**
 * Echox 源码社区 —— 公共引导 & 工具函数
 */
declare(strict_types=1);

error_reporting(E_ALL);
ini_set('display_errors', '0');
date_default_timezone_set('Asia/Shanghai');

define('ROOT_PATH', dirname(__DIR__));
define('UPLOAD_PATH', ROOT_PATH . '/storage/uploads');

$GLOBALS['ECHOX_CONFIG'] = require __DIR__ . '/config.php';

function cfg(string $key, $default = null)
{
    $cfg = $GLOBALS['ECHOX_CONFIG'];
    foreach (explode('.', $key) as $seg) {
        if (!is_array($cfg) || !array_key_exists($seg, $cfg)) {
            return $default;
        }
        $cfg = $cfg[$seg];
    }
    return $cfg;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $c = cfg('db');
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $c['host'], $c['port'], $c['name'], $c['charset']);
    $pdo = new PDO($dsn, $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function json_ok($data = null, string $message = 'ok'): void
{
    respond(0, $message, $data, 200);
}

function json_fail(string $message, int $code = 1, int $status = 400): void
{
    respond($code, $message, null, $status);
}

function respond(int $code, string $message, $data, int $status): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'success' => $code === 0,
        'code' => $code,
        'message' => $message,
        'data' => $data,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** 请求体（JSON 或表单） */
function body(): array
{
    static $cache = null;
    if (is_array($cache)) {
        return $cache;
    }
    $raw = file_get_contents('php://input');
    $data = [];
    if ($raw !== '' && $raw !== false) {
        $json = json_decode($raw, true);
        if (is_array($json)) {
            $data = $json;
        }
    }
    if (!$data) {
        $data = $_POST;
    }
    $cache = $data;
    return $cache;
}

function input(string $key, $default = '')
{
    $data = body();
    if (array_key_exists($key, $data)) {
        return is_string($data[$key]) ? trim($data[$key]) : $data[$key];
    }
    if (array_key_exists($key, $_GET)) {
        $v = $_GET[$key];
        return is_string($v) ? trim($v) : $v;
    }
    return $default;
}

function int_input(string $key, int $default = 0): int
{
    $v = input($key, $default);
    return is_numeric($v) ? (int)$v : $default;
}

function bearer_token(): string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if ($header === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            if (strcasecmp($k, 'Authorization') === 0) {
                $header = $v;
            }
        }
    }
    if (stripos($header, 'Bearer ') === 0) {
        return trim(substr($header, 7));
    }
    return (string)input('token', '');
}

/** 当前登录用户，未登录返回 null */
function current_user(): ?array
{
    static $cache = false;
    if ($cache !== false) {
        return $cache;
    }
    $token = bearer_token();
    if ($token === '') {
        $cache = null;
        return null;
    }
    // 这里不再按 status 过滤：封禁的账号单独标记出来，接口统一回「账号已被封禁」，
    // 而不是让用户看到一条莫名其妙的「登录已失效」。
    $stmt = db()->prepare(
        'SELECT u.* FROM tokens t INNER JOIN users u ON u.id = t.user_id
         WHERE t.token = ? AND t.expires_at > NOW() LIMIT 1'
    );
    $stmt->execute([$token]);
    $user = $stmt->fetch();
    if ($user && (int)$user['status'] !== 1) {
        $GLOBALS['ECHOX_BANNED'] = true;
        $cache = null;
        return null;
    }
    $cache = $user ?: null;
    return $cache;
}

function require_user(): array
{
    $user = current_user();
    if (!$user) {
        if (!empty($GLOBALS['ECHOX_BANNED'])) {
            json_fail('账号已被封禁，暂时无法使用', 403, 403);
        }
        json_fail('登录已失效，请重新登录', 401, 401);
    }
    return $user;
}

/** 客服账号 id 列表：app_config.service_accounts + 默认接待 service_user_id */
function service_account_ids(): array
{
    $ids = [];
    foreach (explode(',', (string)app_config('service_accounts', '')) as $v) {
        $v = (int)trim($v);
        if ($v > 0) {
            $ids[] = $v;
        }
    }
    $cur = (int)app_config('service_user_id', '0');
    if ($cur > 0) {
        $ids[] = $cur;
    }
    return array_values(array_unique($ids));
}

function is_service_account(int $userId): bool
{
    return $userId > 0 && in_array($userId, service_account_ids(), true);
}

/** 实际身份：super / admin / service（客服）/ user，客服身份从配置里取，不改 users.role */
function user_effective_role(array $user): string
{
    $role = user_role($user['role'] ?? 'user');
    if ($role !== 'user') {
        return $role;
    }
    return is_service_account((int)($user['id'] ?? 0)) ? 'service' : 'user';
}

/**
 * 后台相关接口的闸门。super 能进所有，admin 只能进运营类，
 * 支付设置、系统设置这种只留给超管 —— 页面上藏按钮不算数，接口这里也要挡。
 * 客服账号（service_accounts）也算后台成员，只能进客服工作台等相关模块。
 */
function require_staff(): array
{
    $user = require_user();
    if (user_effective_role($user) === 'user') {
        json_fail('当前账号没有后台权限', 403, 403);
    }
    return $user;
}

function require_super(): array
{
    $user = require_user();
    if (user_role($user['role'] ?? 'user') !== 'super') {
        json_fail('只有超级管理员可以操作', 403, 403);
    }
    return $user;
}

function issue_token(int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $ttl = (int)cfg('app.token_ttl', 2592000);
    $stmt = db()->prepare('INSERT INTO tokens (user_id, token, expires_at) VALUES (?, ?, ?)');
    $stmt->execute([$userId, $token, date('Y-m-d H:i:s', time() + $ttl)]);
    return $token;
}

function base_url(): string
{
    // 反向代理 / 隧道（如 cloudflared）转发到本机时是明文 HTTP，本地只能从转发头拿到真实协议与主机名
    $proto = trim((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    if ($proto !== '') {
        $proto = strtolower(trim(explode(',', $proto)[0]));
        $https = $proto === 'https';
    } else {
        $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    }

    $host = trim((string)($_SERVER['HTTP_X_FORWARDED_HOST'] ?? ''));
    if ($host !== '') {
        $host = trim(explode(',', $host)[0]);
    }
    if ($host === '') {
        $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    }
    if ($host === '') {
        $host = '127.0.0.1:8080';
    }

    return ($https ? 'https://' : 'http://') . $host;
}

function asset_url(string $path): string
{
    $path = trim($path);
    if ($path === '') {
        return '';
    }
    if (preg_match('#^https?://#i', $path)) {
        return $path;
    }
    return base_url() . '/' . ltrim($path, '/');
}

/** 上传资源（storage/uploads 下的相对路径） */
function upload_url(string $path): string
{
    $path = trim($path);
    if ($path === '') {
        return '';
    }
    if (preg_match('#^https?://#i', $path)) {
        return $path;
    }
    return asset_url('uploads/' . ltrim($path, '/'));
}

function e(?string $value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function body_preview(?string $text, int $limit = 80): string
{
    $text = trim(strip_tags(strip_emoji_markers((string)$text)));
    if (mb_strlen($text, 'UTF-8') <= $limit) {
        return $text;
    }
    return mb_substr($text, 0, $limit, 'UTF-8') . '…';
}

function page_meta(): array
{
    $page = max(1, int_input('page', 1));
    $per = max(1, min(30, int_input('per', 10)));
    return [$page, $per, ($page - 1) * $per];
}

/**
 * 账户角色：user 普通用户 / admin 管理员 / super 超级管理员
 * 第一个注册的账户写成 super，之后改角色只有超管有权限。
 */
function user_role(?string $role): string
{
    return in_array($role, ['super', 'admin'], true) ? $role : 'user';
}

function role_label(?string $role): string
{
    if ($role === 'service') {
        return '客服';
    }
    return ['super' => '超级管理员', 'admin' => '管理员'][user_role($role)] ?? '普通用户';
}

/** 用户公开信息 */
function user_brief(?array $row): array
{
    if (!$row) {
        return [
            'id' => 0, 'username' => '', 'nickname' => '匿名用户', 'avatar' => '',
            'bio' => '', 'coin' => 0, 'heat' => 0, 'vip_level' => 0, 'vip_label' => '普通用户',
            'exp' => 0, 'level' => 0, 'level_label' => 'LV0', 'level_title' => '注册会员',
            'role' => 'user', 'role_label' => '普通用户',
        ];
    }
    $vip = (int)($row['vip_level'] ?? 0);
    $level = (int)($row['level'] ?? 0);
    $exp = (int)($row['exp'] ?? 0);
    $balance = round((float)($row['balance'] ?? 0), 2);
    $effective = user_effective_role($row);
    return [
        'id' => (int)$row['id'],
        'username' => $row['username'] ?? '',
        'nickname' => $row['nickname'] ?: ($row['username'] ?? '用户'),
        'avatar' => upload_url($row['avatar'] ?? ''),
        'bio' => $row['bio'] ?? '',
        'coin' => (int)($row['coin'] ?? 0),
        'balance' => $balance,
        'cash' => number_format($balance, 2, '.', ''),
        'heat' => (int)($row['heat'] ?? 0),
        'vip_level' => $vip,
        'vip_label' => $vip > 0 ? 'VIP' . $vip : '普通用户',
        'exp' => $exp,
        'level' => $level,
        'level_label' => 'LV' . $level,
        'level_title' => $level <= 0 ? '注册会员' : '正式会员',
        'role' => $effective,
        'role_label' => role_label($effective),
    ];
}

/** 用户本人完整信息 */
function user_self(array $row): array
{
    $base = user_brief($row);
    $base['email'] = $row['email'] ?? '';
    $base['has_pay_password'] = trim((string)($row['pay_password'] ?? '')) !== '';
    $base['created_at'] = $row['created_at'] ?? '';
    $base['sign_streak'] = (int)($row['sign_streak'] ?? 0);
    $base['last_signin'] = $row['last_signin'] ?? null;
    $base['vip_expire'] = $row['vip_expire'] ?? null;
    $base['level_verified'] = (int)($row['level_verified'] ?? 0) === 1;
    $base['signed_today'] = ($row['last_signin'] ?? null) === date('Y-m-d');
    $base['unread'] = unread_notifications((int)$row['id']);
    return $base;
}

/** 源码列表项 */
function source_public(array $row, bool $withDetail = false): array
{
    $screens = json_decode((string)($row['screenshots'] ?? '[]'), true);
    $item = [
        'id' => (int)$row['id'],
        'title' => $row['title'],
        'intro' => $row['intro'],
        'cover' => upload_url($row['cover']),
        'type_id' => (int)$row['type_id'],
        'type_name' => $row['type_name'] ?? '',
        'kind' => $row['kind'] ?? 'source',
        'pkg' => $row['pkg'],
        'version' => $row['version'],
        'tags' => $row['tags'] === '' ? [] : array_values(array_filter(explode(',', $row['tags']))),
        'downloads' => (int)$row['download_count'],
        'views' => (int)$row['view_count'],
        'favorites' => (int)$row['favorite_count'],
        'comments' => (int)$row['comment_count'],
        'price' => (int)$row['price'],
        'price_currency' => ($row['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin',
        'price_balance' => number_format((float)($row['price_balance'] ?? 0), 2, '.', ''),
        'created_at' => $row['created_at'],
        'author' => user_brief([
            'id' => $row['author_id'] ?? 0,
            'username' => $row['author_username'] ?? '',
            'nickname' => $row['author_nickname'] ?? '',
            'avatar' => $row['author_avatar'] ?? '',
            'heat' => $row['author_heat'] ?? 0,
            'vip_level' => $row['author_vip'] ?? 0,
            'exp' => $row['author_exp'] ?? 0,
            'level' => $row['author_level'] ?? 0,
        ]),
        'favorited' => !empty($row['favorited']),
        'file_size' => (int)$row['file_size'],
        'delivery' => trim((string)($row['link_url'] ?? '')) !== '' ? 'link' : 'file',
    ];
    if ($withDetail) {
        $item['detail'] = (string)$row['detail'];
        $item['screenshots'] = array_map('upload_url', is_array($screens) ? $screens : []);
        $item['file_name'] = $row['file_name'];
        // 链接发布的源码不在这里下发外链，统一走 /download 接口（保留购买校验与下载计数）
        $item['link_trusted'] = !empty($row['link_trusted']);
        // 文件型源码也不下发 /uploads 直链：未付费为空，有权限的给限时签名链接
        $item['download_url'] = '';
        $filePath = trim((string)($row['file_path'] ?? ''));
        if ($filePath !== '') {
            $viewer = current_user();
            $viewerId = (int)($viewer['id'] ?? 0);
            $isBalancePrice = ($row['price_currency'] ?? 'coin') === 'balance';
            $needPay = $isBalancePrice ? (float)($row['price_balance'] ?? 0) > 0 : (int)($row['price'] ?? 0) > 0;
            $canDownload = !$needPay
                || ($viewerId > 0 && ($viewerId === (int)($row['user_id'] ?? 0) || source_paid_by($viewerId, (int)$row['id'])));
            if ($canDownload) {
                $item['download_url'] = signed_source_file_url((int)$row['id'], $filePath, $viewerId);
            }
        }
    }
    return $item;
}

/** 源码文件下载签名（短期有效）：绑定 source / 用户 / 过期时间 / 文件路径 */
function source_file_sign(int $sourceId, int $uid, int $exp, string $path): string
{
    $secret = hash('sha256', (app_config('pay_key', '') ?: 'echox') . '|' . (app_config('rtc_api_secret', '') ?: '') . '|echox-source-file');
    return hash_hmac('sha256', $sourceId . '|' . $uid . '|' . $exp . '|' . $path, $secret);
}

/** 生成带签名的限时下载地址（默认 15 分钟），替代 /uploads/sources 直链 */
function signed_source_file_url(int $sourceId, string $path, int $uid, int $ttl = 900): string
{
    $path = ltrim(trim($path), '/');
    if ($sourceId <= 0 || $path === '') {
        return '';
    }
    $exp = time() + max(60, $ttl);
    $query = http_build_query([
        'sid' => $sourceId,
        'uid' => max(0, $uid),
        'exp' => $exp,
        'sig' => source_file_sign($sourceId, max(0, $uid), $exp, $path),
    ]);
    return base_url() . '/api/files/source?' . $query;
}

/** 保存上传文件，返回相对 uploads 的路径 */
function save_upload(array $file, string $subDir, array $allowExt, int $maxBytes = 0): string
{
    if (!isset($file['tmp_name']) || $file['error'] !== UPLOAD_ERR_OK) {
        json_fail('文件上传失败，请重试');
    }
    $maxBytes = $maxBytes ?: (int)cfg('app.upload_max', 62914560);
    if ($file['size'] > $maxBytes) {
        json_fail('文件超出大小限制');
    }
    $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
    if ($allowExt && !in_array($ext, $allowExt, true)) {
        json_fail('不支持的文件类型：' . $ext);
    }
    $dir = UPLOAD_PATH . '/' . $subDir;
    if (!is_dir($dir) && !mkdir($dir, 0777, true) && !is_dir($dir)) {
        json_fail('存储目录不可写', 500, 500);
    }
    $name = date('YmdHis') . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
    $target = $dir . '/' . $name;
    if (!move_uploaded_file($file['tmp_name'], $target)) {
        json_fail('文件保存失败', 500, 500);
    }
    return $subDir . '/' . $name;
}

/** WebSocket 网关共享密钥：首次用到时随机生成，落到 <root>/ws/ws-secret.txt，WS 服务与 PHP 同文件读取 */
function ws_secret(): string
{
    $file = ROOT_PATH . '/ws/ws-secret.txt';
    if (is_file($file)) {
        $saved = trim((string)file_get_contents($file));
        if (strlen($saved) >= 16) {
            return $saved;
        }
    }
    $secret = bin2hex(random_bytes(24));
    @mkdir(dirname($file), 0755, true);
    @file_put_contents($file, $secret);
    return $secret;
}

/**
 * 给指定用户（或全员广播）推一条 WebSocket 事件：POST 到本机 WS 网关 /emit。
 * 短超时 + 忽略失败：WS 只是加速实时性，挂了也不影响接口本身（APP 端还有轮询兜底）。
 */
function ws_emit(array $uids, array $payload, bool $broadcast = false): void
{
    $uids = array_values(array_unique(array_filter(array_map('intval', $uids), static fn($v) => $v > 0)));
    if (!$uids && !$broadcast) {
        return;
    }
    $port = (int)(getenv('ECHOX_WS_PORT') ?: 7890);
    $body = json_encode(['uids' => $uids, 'broadcast' => $broadcast, 'payload' => $payload], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($body === false) {
        return;
    }
    try {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\nX-Echox-Ws-Secret: " . ws_secret() . "\r\n",
                'content' => $body,
                'timeout' => 0.35,
                'ignore_errors' => true,
            ],
        ]);
        @file_get_contents('http://127.0.0.1:' . $port . '/emit', false, $ctx);
    } catch (Throwable $e) {
        // WS 网关不可用时静默忽略
    }
}

/** 站内通知：给某个用户写一条消息 */
function notify(
    int $userId,
    string $type,
    string $title,
    string $content = '',
    int $sourceId = 0,
    int $commentId = 0,
    int $actorId = 0,
    int $orderId = 0
): void {
    if ($userId <= 0 || $userId === $actorId) {
        return;
    }
    try {
        db()->prepare(
            'INSERT INTO notifications (user_id, actor_id, type, title, content, source_id, comment_id, order_id, created_at)
             VALUES (?,?,?,?,?,?,?,?,NOW())'
        )->execute([
            $userId,
            $actorId,
            mb_substr($type, 0, 20),
            mb_substr($title, 0, 80),
            mb_substr($content, 0, 255),
            $sourceId,
            $commentId,
            $orderId,
        ]);
    } catch (Throwable $ex) {
        log_line('notify fail: ' . $ex->getMessage());
    }
}

/** 记录一条回生点流水 */
function coin_log(int $userId, string $type, string $title, int $amount, int $balance): void
{
    try {
        db()->prepare(
            'INSERT INTO coin_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
        )->execute([$userId, mb_substr($type, 0, 20), mb_substr($title, 0, 120), $amount, $balance]);
    } catch (Throwable $ex) {
        log_line('coin_log fail: ' . $ex->getMessage());
    }
}

/** 未读通知数量 */
function unread_notifications(int $userId): int
{
    try {
        $stmt = db()->prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0');
        $stmt->execute([$userId]);
        return (int)($stmt->fetch()['c'] ?? 0);
    } catch (Throwable $ex) {
        return 0;
    }
}

/** 读取站点配置 */
function app_config(string $key, string $default = ''): string
{
    try {
        $stmt = db()->prepare('SELECT v FROM app_config WHERE k = ? LIMIT 1');
        $stmt->execute([$key]);
        $row = $stmt->fetch();
        return $row ? (string)$row['v'] : $default;
    } catch (Throwable $ex) {
        return $default;
    }
}

/** 写入运行日志（仅用于调试） */
function log_line(string $message): void
{
    $dir = ROOT_PATH . '/storage/logs';
    if (!is_dir($dir)) {
        @mkdir($dir, 0777, true);
    }
    @file_put_contents($dir . '/api.log', '[' . date('Y-m-d H:i:s') . '] ' . $message . PHP_EOL, FILE_APPEND);
}


/* ------------------------------------------------------------------ 通用图片消息 / 表情 token 辅助 */

/** 预览文本里的表情 token 换成 [表情]（如 [e:aru:001]） */
function strip_emoji_markers(?string $text): string
{
    return (string)preg_replace('/\[e:[a-z0-9]+:[0-9]+\]/i', '[表情]', (string)$text);
}

/** 清洗消息/评论/回复图集：最多 $max 张，只接受 forum/ 上传路径或 http(s) 地址 */
function content_images_normalize($raw, int $max = 6): array
{
    if (is_string($raw)) {
        $decoded = json_decode($raw, true);
        $raw = is_array($decoded) ? $decoded : [];
    }
    if (!is_array($raw)) {
        return [];
    }
    $out = [];
    foreach ($raw as $item) {
        if (!is_string($item)) {
            continue;
        }
        $item = trim($item);
        if ($item === '' || strlen($item) > 255) {
            continue;
        }
        if (preg_match('#^https?://#i', $item)) {
            $out[] = $item;
        } elseif (preg_match('#^forum/[A-Za-z0-9_\-./]+$#', $item) && strpos($item, '..') === false) {
            $out[] = $item;
        }
        if (count($out) >= $max) {
            break;
        }
    }
    return array_values(array_unique($out));
}

function content_images_public($raw): array
{
    return array_map(static fn($path) => upload_url($path), content_images_normalize($raw));
}

function content_images_store(array $images): ?string
{
    return $images ? json_encode($images, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : null;
}

/** 清洗语音消息：{path, duration}，只接受 voice/ 上传路径，时长限制 1~60 秒 */
function content_voice_normalize($raw): ?array
{
    if (is_string($raw)) {
        $decoded = json_decode($raw, true);
        $raw = is_array($decoded) ? $decoded : [];
    }
    if (!is_array($raw)) {
        return null;
    }
    $path = trim((string)($raw['path'] ?? ''));
    if ($path === '' || !preg_match('#^voice/[A-Za-z0-9_\-]+\.(m4a|webm|ogg|mp3|aac|wav|amr|3gp)$#i', $path)) {
        return null;
    }
    $duration = (int)($raw['duration'] ?? 0);
    return ['path' => $path, 'duration' => max(1, min(60, $duration ?: 1))];
}

function content_voice_public($raw): ?array
{
    $voice = content_voice_normalize($raw);
    if (!$voice) {
        return null;
    }
    return ['path' => $voice['path'], 'url' => upload_url($voice['path']), 'duration' => $voice['duration']];
}

function content_voice_store(?array $voice): ?string
{
    return $voice ? json_encode($voice, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : null;
}

