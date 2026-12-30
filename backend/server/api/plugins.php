<?php
/**
 * 插件商店（实验性）：插件目录 + 云端下发 HTML 模块包
 * 模块是编译好的独立 HTML/JS 包，APP 下载后存本机、用内置 WebView 热加载运行。
 */

function plugin_public(array $row): array
{
    $html = (string)($row['html'] ?? '');
    return [
        'key' => (string)$row['key'],
        'name' => (string)$row['name'],
        'summary' => (string)$row['summary'],
        'description' => (string)($row['description'] ?? ''),
        'category' => (string)$row['category'],
        'icon' => (string)$row['icon'],
        'color' => (string)$row['color'],
        'version' => (string)$row['version'],
        'author' => (string)$row['author'],
        'size_label' => $html === '' ? '' : (strlen($html) >= 1024 ? round(strlen($html) / 1024, 1) . ' KB' : strlen($html) . ' B'),
        'updated_at' => (string)($row['updated_at'] ?? ''),
    ];
}

function plugin_find(string $key): ?array
{
    if ($key === '' || !preg_match('/^[a-z0-9_\-]{2,40}$/', $key)) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM plugins WHERE `key` = ? AND status = 1 LIMIT 1');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function api_plugin_list(): void
{
    $rows = db()->query('SELECT * FROM plugins WHERE status = 1 ORDER BY sort ASC, id ASC')->fetchAll();
    json_ok(['list' => array_map('plugin_public', $rows)]);
}

function api_plugin_detail(): void
{
    $row = plugin_find((string)input('key'));
    if (!$row) {
        json_fail('插件不存在或已下架', 404, 404);
    }
    json_ok(['plugin' => plugin_public($row)]);
}

function api_plugin_bundle(): void
{
    $row = plugin_find((string)input('key'));
    if (!$row) {
        json_fail('插件不存在或已下架', 404, 404);
    }
    json_ok([
        'plugin' => plugin_public($row),
        'html' => (string)$row['html'],
    ]);
}

/**
 * 服务端插件主密钥（app_config.plugin_secret，64 位 hex）。
 * 不在仓库 SQL 里写死、也不进 APK：首次用到时随机生成并落库，
 * 只有服务端接口和工坊导出（plugin-studio/secret.php 直连同库）能拿到。
 */
function plugin_server_secret(): string
{
    $secret = (string)app_config('plugin_secret', '');
    if (strlen($secret) >= 64) {
        return $secret;
    }
    $fresh = bin2hex(random_bytes(32));
    $st = db()->prepare('INSERT IGNORE INTO app_config (k, v) VALUES (?, ?)');
    $st->execute(['plugin_secret', $fresh]);
    $secret = (string)db()->query("SELECT v FROM app_config WHERE k = 'plugin_secret'")->fetchColumn();
    if (strlen($secret) < 64) {
        json_fail('服务端插件密钥初始化失败', 500, 500);
    }
    return $secret;
}

/** 插件内容密钥（64 位 hex）：HMAC-SHA256(serverSecret, 'echox-plugin-v3:' + key + ':' + version) */
function plugin_content_key(string $key, string $version): string
{
    return hash_hmac('sha256', 'echox-plugin-v3:' . strtolower($key) . ':' . $version, plugin_server_secret());
}

/**
 * 在线授权换密钥：登录用户请求后，服务端派生内容密钥并用「设备公钥（Android Keystore RSA）」包裹下发。
 * APP 用本机不可导出的私钥解包，拿到内容密钥后可以缓存密文在本地离线使用；
 * 导出的 HTML 里没有服务端密钥也没有内容密钥。
 */
function api_plugin_key(): void
{
    $user = require_user();
    $key = strtolower(trim((string)input('key')));
    $version = trim((string)input('ver'));
    $pubRaw = trim((string)input('pub'));
    if (!preg_match('/^[a-z0-9_\-]{2,40}$/', $key)) {
        json_fail('插件标识不合法', 400, 400);
    }
    if ($version !== '' && !preg_match('/^[0-9A-Za-z._\-]{1,24}$/', $version)) {
        json_fail('版本号不合法', 400, 400);
    }
    $row = plugin_find($key);
    if (!$row) {
        json_fail('插件不存在或已下架', 404, 404);
    }
    $pubBin = base64_decode(preg_replace('/\s+/', '', $pubRaw), true);
    if ($pubBin === false || strlen($pubBin) < 200 || strlen($pubBin) > 1024) {
        json_fail('设备公钥无效', 400, 400);
    }
    $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($pubBin), 64, "\n") . "-----END PUBLIC KEY-----\n";
    $rawKey = hex2bin(plugin_content_key($key, $version));
    $wrapped = '';
    $ok = @openssl_public_encrypt($rawKey, $wrapped, $pem, OPENSSL_PKCS1_OAEP_PADDING);
    if (!$ok || $wrapped === '') {
        json_fail('设备公钥不可用', 400, 400);
    }
    json_ok([
        'key' => $key,
        'ver' => $version,
        'uid' => (int)$user['id'],
        'algo' => 'RSA-OAEP-SHA1',
        'wrapped' => base64_encode($wrapped),
    ]);
}
