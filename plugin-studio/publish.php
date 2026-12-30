<?php
/**
 * 把模块工坊里的项目发布到插件商店（写入 plugins 表并上架 status=1）。
 *
 * 用法：
 *   php plugin-studio/publish.php <key>
 *
 * 读取：
 *   plugin-studio/projects/<key>/plugin.json   插件信息
 *   plugin-studio/dist/<key>.html              编译后的单文件模块
 * 数据库：
 *   如果同机存在生产配置 server/config.php（宝塔部署环境）就用生产库，否则用本地开发库 127.0.0.1:3307/echox。
 * 输出：一行 JSON（ok / id / key / html_size / total 或 error），失败退出码 1。
 */
header('Content-Type: text/plain; charset=utf-8');

$key = $argv[1] ?? '';
if (!preg_match('/^[a-z0-9_-]{2,40}$/', $key)) {
    echo json_encode(['ok' => false, 'error' => '项目标识不合法'], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}

$root = dirname(__DIR__);
$metaPath = "$root/plugin-studio/projects/$key/plugin.json";
$htmlPath = "$root/plugin-studio/dist/$key.html";

if (!is_file($metaPath)) {
    echo json_encode(['ok' => false, 'error' => "找不到项目信息：$metaPath"], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}
if (!is_file($htmlPath)) {
    echo json_encode(['ok' => false, 'error' => "找不到编译产物：$htmlPath（先在工坊里导出或编译）"], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}

$meta = json_decode(file_get_contents($metaPath), true);
if (!is_array($meta)) {
    echo json_encode(['ok' => false, 'error' => 'plugin.json 解析失败'], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}
$html = file_get_contents($htmlPath);
if (strlen($html) > 1000000) {
    echo json_encode(['ok' => false, 'error' => '模块 HTML 超过 1MB 上限（后台保存限制）'], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}

$name = trim((string)($meta['name'] ?? ''));
if ($name === '') {
    echo json_encode(['ok' => false, 'error' => 'plugin.json 缺少 name'], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}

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

    $sql = "INSERT INTO `plugins` (`key`,name,summary,description,category,icon,color,version,author,html,sort,status,created_at,updated_at)
VALUES (?,?,?,?,?,?,?,?,?,?,?,1,NOW(),NOW())
ON DUPLICATE KEY UPDATE name=VALUES(name),summary=VALUES(summary),description=VALUES(description),category=VALUES(category),icon=VALUES(icon),color=VALUES(color),version=VALUES(version),author=VALUES(author),html=VALUES(html),sort=VALUES(sort),status=1,updated_at=NOW()";
    $st = $pdo->prepare($sql);
    $st->execute([
        $key,
        $name,
        (string)($meta['summary'] ?? ''),
        (string)($meta['description'] ?? ''),
        (string)($meta['category'] ?? '工具'),
        (string)($meta['icon'] ?? 'extension-puzzle-outline'),
        (string)($meta['color'] ?? '#2563eb'),
        (string)($meta['version'] ?? '1.0.0'),
        (string)($meta['author'] ?? 'Echox Lab'),
        $html,
        (int)($meta['sort'] ?? 0),
    ]);
    $row = $pdo->prepare('SELECT id FROM `plugins` WHERE `key` = ?');
    $row->execute([$key]);
    $id = (int)$row->fetchColumn();
    $total = (int)$pdo->query('SELECT COUNT(*) FROM `plugins`')->fetchColumn();
    echo json_encode([
        'ok' => true,
        'id' => $id,
        'key' => $key,
        'name' => $name,
        'version' => (string)($meta['version'] ?? '1.0.0'),
        'html_size' => strlen($html),
        'total' => $total,
        'message' => "已上架「{$name}」v" . (string)($meta['version'] ?? '1.0.0') . '（id=' . $id . '，共 ' . $total . ' 个插件）',
    ], JSON_UNESCAPED_UNICODE) . PHP_EOL;
} catch (Throwable $e) {
    echo json_encode(['ok' => false, 'error' => '数据库写入失败：' . $e->getMessage()], JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit(1);
}
