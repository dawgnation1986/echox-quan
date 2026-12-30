<?php
/**
 * 模块工坊导出加密模块时读取服务端插件主密钥（app_config.plugin_secret）。
 *
 * 用法：php plugin-studio/secret.php
 * 输出：一行 JSON {"ok":true,"secret":"<64位hex>"} 或 {"ok":false,"error":"..."}
 *
 * 数据库选择与 publish.php 一致：同机存在 server/config.php（宝塔部署环境）就用生产库，
 * 否则用本地开发库 127.0.0.1:3307/echox。
 * 密钥只在服务端数据库里（首次用到时随机生成），导出的 HTML 和 APP 里都没有它。
 */
header('Content-Type: application/json; charset=utf-8');

$root = dirname(__DIR__);

try {
    $prodCfg = "$root/server/config.php";
    if (is_file($prodCfg)) {
        $cfg = require $prodCfg;
        $d = $cfg['db'];
        $dsn = 'mysql:host=' . $d['host'] . ';port=' . $d['port'] . ';dbname=' . $d['name'] . ';charset=utf8mb4';
        $pdo = new PDO($dsn, $d['user'], $d['pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    } else {
        $pdo = new PDO('mysql:host=127.0.0.1;port=3307;dbname=echox;charset=utf8mb4', 'echox', 'echox_2026', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    }

    $read = $pdo->prepare('SELECT v FROM app_config WHERE k = ?');
    $read->execute(['plugin_secret']);
    $secret = (string)$read->fetchColumn();
    if (strlen($secret) < 64) {
        $ins = $pdo->prepare('INSERT IGNORE INTO app_config (k, v) VALUES (?, ?)');
        $ins->execute(['plugin_secret', bin2hex(random_bytes(32))]);
        $read->execute(['plugin_secret']);
        $secret = (string)$read->fetchColumn();
    }
    if (strlen($secret) < 64) {
        throw new RuntimeException('plugin_secret 初始化失败');
    }
    echo json_encode(['ok' => true, 'secret' => $secret]);
} catch (Throwable $e) {
    echo json_encode(['ok' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
    exit(1);
}
