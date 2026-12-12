<?php
/**
 * Echox 管理后台 · 首次部署安装向导
 *
 * 单文件、不引导 Laravel 框架，直接放在站点根目录（backend/admin/public）即可访问。
 * 安全约定：一旦 ../.env 存在，本页面只提示「系统已安装」，不接受任何写操作与强制重装参数。
 */
declare(strict_types=1);

$baseDir     = dirname(__DIR__);                       // backend/admin
$envPath     = $baseDir . '/.env';
$examplePath = $baseDir . '/.env.example';
$lockPath    = $baseDir . '/storage/installed.lock';
$sqlDir      = dirname($baseDir) . '/database';        // backend/database
$schemaPath  = $sqlDir . '/schema.sql';
$upgradePath = $sqlDir . '/upgrade_20261212.sql';
$selfName    = basename(__FILE__);

function e($value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function h(string $path): string
{
    return str_replace('\\', '/', $path);
}

/* ------------------------------------------------------------------ *
 * 安全闸门：已安装则只读展示
 * ------------------------------------------------------------------ */
$installed = is_file($envPath);

$input = [
    'db_host'    => '127.0.0.1',
    'db_port'    => '3306',
    'db_name'    => 'echox',
    'db_user'    => 'root',
    'db_pass'    => '',
    'admin_user' => 'admin',
    'admin_pass' => '',
    'admin_nick' => '管理员',
];

$errors  = [];      // 致命错误（红色）
$steps   = [];      // 安装过程记录
$done    = false;   // 是否安装成功
$doneInfo = [];

/* ------------------------------------------------------------------ *
 * 环境自检（只展示，不阻断安装）
 * ------------------------------------------------------------------ */
$checks = [];
$checks[] = [
    'label'  => 'PHP 版本 >= 8.2',
    'ok'     => version_compare(PHP_VERSION, '8.2.0', '>='),
    'detail' => '当前 ' . PHP_VERSION,
    'level'  => 'error',
];
foreach (['pdo_mysql', 'mbstring', 'openssl', 'fileinfo'] as $ext) {
    $loaded = extension_loaded($ext);
    $checks[] = [
        'label'  => 'PHP 扩展 ' . $ext,
        'ok'     => $loaded,
        'detail' => $loaded ? '已启用' : '未启用，请在 php.ini 中开启',
        'level'  => 'error',
    ];
}
$vendorPath = $baseDir . '/vendor/autoload.php';
$vendorOk   = is_file($vendorPath);
$checks[] = [
    'label'  => 'Laravel 依赖 vendor/autoload.php',
    'ok'     => $vendorOk,
    'detail' => $vendorOk ? '存在' : '缺失，请先在 backend/admin 下执行 composer install',
    'level'  => 'warning',
];
foreach (['storage' => $baseDir . '/storage', 'bootstrap/cache' => $baseDir . '/bootstrap/cache'] as $label => $dir) {
    $ok = is_dir($dir) && is_writable($dir);
    $checks[] = [
        'label'  => $label . ' 目录可写',
        'ok'     => $ok,
        'detail' => $ok ? '可写' : (!is_dir($dir) ? '目录不存在' : '不可写'),
        'level'  => 'error',
    ];
}

/* ------------------------------------------------------------------ *
 * 工具函数
 * ------------------------------------------------------------------ */

/** 判断当前请求是否为 https */
function detectHttps(): bool
{
    $proto = strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    if ($proto !== '' && strpos($proto, 'https') !== false) {
        return true;
    }
    $https = strtolower((string)($_SERVER['HTTPS'] ?? ''));
    if ($https !== '' && $https !== 'off' && $https !== '0') {
        return true;
    }
    if (strtolower((string)($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https') {
        return true;
    }
    return (string)($_SERVER['SERVER_PORT'] ?? '') === '443';
}

/** 用当前请求推断站点根地址 */
function detectUrl(): string
{
    $scheme = detectHttps() ? 'https' : 'http';
    $host   = (string)($_SERVER['HTTP_X_FORWARDED_HOST'] ?? ($_SERVER['HTTP_HOST'] ?? ''));
    if ($host === '') {
        $host = (string)($_SERVER['SERVER_NAME'] ?? 'localhost');
    }
    $host = preg_replace('/[^A-Za-z0-9\.\-:\[\]]/', '', $host);
    if ($host === '') {
        $host = 'localhost';
    }
    return $scheme . '://' . $host;
}

/** 去掉 CREATE DATABASE / USE 语句，避免把表建到固定的 echox 库上 */
function stripDatabaseSwitch(string $sql): string
{
    $sql = preg_replace('/^[ \t]*CREATE[ \t]+DATABASE\b[^;]*;/im', '', $sql) ?? $sql;
    $sql = preg_replace('/^[ \t]*USE[ \t]+`?[A-Za-z0-9_]+`?[ \t]*;/im', '', $sql) ?? $sql;
    return $sql;
}

/** 整段执行失败时的兜底：按分号切分（跳过注释与引号内的分号） */
function splitSqlStatements(string $sql): array
{
    $out = [];
    $buf = '';
    $len = strlen($sql);
    $inSingle = $inDouble = $inBacktick = false;
    $inLineComment = $inBlockComment = false;

    for ($i = 0; $i < $len; $i++) {
        $ch   = $sql[$i];
        $next = $i + 1 < $len ? $sql[$i + 1] : '';

        if ($inLineComment) {
            if ($ch === "\n") {
                $inLineComment = false;
                $buf .= $ch;
            }
            continue;
        }
        if ($inBlockComment) {
            if ($ch === '*' && $next === '/') {
                $inBlockComment = false;
                $i++;
            }
            continue;
        }
        if (!$inSingle && !$inDouble && !$inBacktick) {
            if ($ch === '-' && $next === '-') {
                $inLineComment = true;
                $i++;
                continue;
            }
            if ($ch === '#') {
                $inLineComment = true;
                continue;
            }
            if ($ch === '/' && $next === '*') {
                $inBlockComment = true;
                $i++;
                continue;
            }
        }
        if ($ch === "'" && !$inDouble && !$inBacktick) {
            if ($inSingle && $next === "'") {   // '' 转义
                $buf .= "''";
                $i++;
                continue;
            }
            $inSingle = !$inSingle;
            $buf .= $ch;
            continue;
        }
        if ($ch === '\\' && $inSingle) {        // \' 转义
            $buf .= $ch . $next;
            $i++;
            continue;
        }
        if ($ch === '"' && !$inSingle && !$inBacktick) {
            $inDouble = !$inDouble;
            $buf .= $ch;
            continue;
        }
        if ($ch === '`' && !$inSingle && !$inDouble) {
            $inBacktick = !$inBacktick;
            $buf .= $ch;
            continue;
        }
        if ($ch === ';' && !$inSingle && !$inDouble && !$inBacktick) {
            $stmt = trim($buf);
            if ($stmt !== '') {
                $out[] = $stmt;
            }
            $buf = '';
            continue;
        }
        $buf .= $ch;
    }
    $stmt = trim($buf);
    if ($stmt !== '') {
        $out[] = $stmt;
    }
    return $out;
}

/** 执行一个 SQL 文件：先整段 exec，失败再逐条执行以定位错误 */
function runSqlFile(PDO $pdo, string $path): void
{
    if (!is_file($path)) {
        throw new RuntimeException('缺少 SQL 文件：' . h($path));
    }
    $sql = file_get_contents($path);
    if ($sql === false) {
        throw new RuntimeException('无法读取 SQL 文件：' . h($path));
    }
    $sql = stripDatabaseSwitch($sql);

    try {
        $pdo->exec($sql);
        return;
    } catch (PDOException $e) {
        // 整段失败后逐条重试，方便给出精确到语句的错误
    }

    $statements = splitSqlStatements($sql);
    foreach ($statements as $idx => $stmt) {
        try {
            $pdo->exec($stmt);
        } catch (PDOException $e) {
            $snippet = preg_replace('/\s+/', ' ', substr($stmt, 0, 200));
            throw new RuntimeException(
                '执行 ' . basename($path) . ' 第 ' . ($idx + 1) . ' 条语句失败：' . $e->getMessage()
                . ' | 语句片段：' . $snippet,
                0,
                $e
            );
        }
    }
}

/** 基于 .env.example 生成 .env 内容 */
function buildEnvContent(string $examplePath, array $overrides): string
{
    $template = '';
    if (is_file($examplePath)) {
        $template = (string)file_get_contents($examplePath);
    }
    if (trim($template) === '') {
        $template = "APP_NAME=Laravel\nAPP_ENV=local\nAPP_KEY=\nAPP_DEBUG=true\nAPP_URL=http://localhost\n";
    }

    $lines   = preg_split('/\r\n|\r|\n/', $template) ?: [];
    $written = [];
    $out     = [];

    foreach ($lines as $line) {
        $trim = trim($line);
        if ($trim === '') {
            $out[] = '';
            continue;
        }
        // 被注释掉的同名配置（例如 # DB_HOST=...）直接丢弃，统一追加真实值
        if (preg_match('/^#[ \t]*([A-Z0-9_]+)=/', $trim, $m) && isset($overrides[$m[1]])) {
            continue;
        }
        if (preg_match('/^([A-Z0-9_]+)=/', $trim, $m)) {
            $key = $m[1];
            if (isset($overrides[$key])) {
                $out[] = $key . '=' . $overrides[$key];
                $written[$key] = true;
                continue;
            }
        }
        $out[] = $line;
    }

    foreach ($overrides as $key => $value) {
        if (!isset($written[$key])) {
            $out[] = $key . '=' . $value;
        }
    }

    return implode("\n", $out) . "\n";
}

/** 递归创建目录 */
function ensureDir(string $dir): void
{
    if (is_dir($dir)) {
        return;
    }
    if (!@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('目录创建失败：' . h($dir));
    }
}

/* ------------------------------------------------------------------ *
 * 安装处理
 * ------------------------------------------------------------------ */
if (!$installed && strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET')) === 'POST') {
    foreach (array_keys($input) as $key) {
        if (isset($_POST[$key])) {
            $input[$key] = is_string($_POST[$key]) ? trim($_POST[$key]) : $input[$key];
        }
    }
    // 密码保留原值，不做 trim（首尾空格可能是真实密码）
    $input['db_pass']    = (string)($_POST['db_pass'] ?? '');
    $input['admin_pass'] = (string)($_POST['admin_pass'] ?? '');

    if ($input['db_host'] === '') {
        $input['db_host'] = '127.0.0.1';
    }
    if ($input['db_port'] === '') {
        $input['db_port'] = '3306';
    }
    if ($input['db_name'] === '') {
        $input['db_name'] = 'echox';
    }
    if ($input['admin_user'] === '') {
        $input['admin_user'] = 'admin';
    }
    if ($input['admin_nick'] === '') {
        $input['admin_nick'] = '管理员';
    }

    if (!preg_match('/^[A-Za-z0-9\.\-]{1,120}$/', $input['db_host'])) {
        $errors[] = '数据库地址格式不正确，只允许字母、数字、点、横线。';
    }
    if (!preg_match('/^\d{1,5}$/', $input['db_port']) || (int)$input['db_port'] < 1 || (int)$input['db_port'] > 65535) {
        $errors[] = '数据库端口必须是 1 - 65535 之间的数字。';
    }
    if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $input['db_name'])) {
        $errors[] = '数据库名只能包含字母、数字和下划线，且长度不超过 64。';
    }
    if ($input['db_user'] === '') {
        $errors[] = '数据库用户名不能为空。';
    }
    if (!preg_match('/^[A-Za-z0-9_\.\-@]{1,32}$/', $input['admin_user'])) {
        $errors[] = '管理员账号只能包含字母、数字、下划线、点、横线或 @，长度 1-32。';
    }
    if (mb_strlen($input['admin_pass'], 'UTF-8') < 8) {
        $errors[] = '管理员密码至少 8 位。';
    }
    if (mb_strlen($input['admin_nick'], 'UTF-8') > 40) {
        $errors[] = '管理员昵称不能超过 40 个字符。';
    }

    if (!$errors) {
        try {
            /* 1. 连接 MySQL（不指定 dbname） */
            $options = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_TIMEOUT            => 5,
            ];
            if (defined('PDO::MYSQL_ATTR_MULTI_STATEMENTS')) {
                $options[PDO::MYSQL_ATTR_MULTI_STATEMENTS] = true;
            }
            $dsn = 'mysql:host=' . $input['db_host'] . ';port=' . $input['db_port'] . ';charset=utf8mb4';
            try {
                $pdo = new PDO($dsn, $input['db_user'], $input['db_pass'], $options);
            } catch (PDOException $e) {
                throw new RuntimeException('数据库连接失败：' . $e->getMessage(), 0, $e);
            }
            $steps[] = ['ok' => true, 'text' => '数据库连接成功（' . $input['db_host'] . ':' . $input['db_port'] . '）'];

            /* 2. 建库并切库 */
            $dbName = $input['db_name'];
            $pdo->exec('CREATE DATABASE IF NOT EXISTS `' . $dbName . '` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
            $pdo->exec('USE `' . $dbName . '`');
            $steps[] = ['ok' => true, 'text' => '数据库 `' . $dbName . '` 已就绪（utf8mb4 / utf8mb4_unicode_ci）'];

            /* 3. 判断是否已有业务表 */
            $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?');
            $stmt->execute([$dbName, 'users']);
            $hasUsers = (int)$stmt->fetchColumn() > 0;

            if ($hasUsers) {
                $steps[] = ['ok' => true, 'text' => '检测到已有 users 表，跳过 schema.sql（不覆盖现有数据）'];
            } else {
                runSqlFile($pdo, $schemaPath);
                $steps[] = ['ok' => true, 'text' => '建表脚本 schema.sql 执行完成'];
            }

            runSqlFile($pdo, $upgradePath);
            $steps[] = ['ok' => true, 'text' => '升级脚本 upgrade_20261212.sql 执行完成'];

            /* 4. 写入管理员 */
            $hash = password_hash($input['admin_pass'], PASSWORD_DEFAULT);
            $stmt = $pdo->prepare(
                "INSERT INTO admin_users (username, password, nickname, role, status) VALUES (?, ?, ?, 'admin', 1)
                 ON DUPLICATE KEY UPDATE password = VALUES(password), nickname = VALUES(nickname), status = 1"
            );
            $stmt->execute([$input['admin_user'], $hash, $input['admin_nick']]);
            $steps[] = ['ok' => true, 'text' => '管理员账号 ' . $input['admin_user'] . ' 已写入 admin_users'];

            /* 5. 生成 .env */
            if (is_file($envPath)) {
                $steps[] = ['ok' => true, 'text' => '.env 已存在，跳过生成（未覆盖现有配置）'];
            } else {
                $overrides = [
                    'APP_NAME'        => 'Echox 管理后台',
                    'APP_ENV'         => 'production',
                    'APP_KEY'         => 'base64:' . base64_encode(random_bytes(32)),
                    'APP_DEBUG'       => 'false',
                    'APP_URL'         => detectUrl(),
                    'LOG_LEVEL'       => 'warning',
                    'DB_CONNECTION'   => 'mysql',
                    'DB_HOST'         => $input['db_host'],
                    'DB_PORT'         => $input['db_port'],
                    'DB_DATABASE'     => $input['db_name'],
                    'DB_USERNAME'     => $input['db_user'],
                    'DB_PASSWORD'     => str_replace(["\r", "\n"], '', $input['db_pass']),
                    'SESSION_DRIVER'  => 'file',
                    'CACHE_STORE'     => 'file',
                    'QUEUE_CONNECTION' => 'sync',
                ];
                $envContent = buildEnvContent($examplePath, $overrides);
                if (@file_put_contents($envPath, $envContent) === false) {
                    $lastError = error_get_last();
                    throw new RuntimeException(
                        '.env 写入失败：' . h($envPath) . '（' . ($lastError['message'] ?? '未知原因，请检查目录权限') . '）'
                    );
                }
                $steps[] = ['ok' => true, 'text' => '配置文件 .env 已生成（APP_URL=' . $overrides['APP_URL'] . '）'];
            }

            /* 6. storage 目录 */
            $dirs = [
                $baseDir . '/storage/framework/cache/data',
                $baseDir . '/storage/framework/sessions',
                $baseDir . '/storage/framework/views',
                $baseDir . '/storage/logs',
            ];
            foreach ($dirs as $dir) {
                ensureDir($dir);
            }
            $steps[] = ['ok' => true, 'text' => 'storage 目录结构检查完成'];

            /* 7. 安装锁 */
            $lockBody = 'installed_at=' . date('Y-m-d H:i:s') . "\n";
            if (@file_put_contents($lockPath, $lockBody) === false) {
                $lastError = error_get_last();
                throw new RuntimeException(
                    '写入安装锁失败：' . h($lockPath) . '（' . ($lastError['message'] ?? '未知原因') . '）'
                );
            }
            $steps[] = ['ok' => true, 'text' => '安装锁 storage/installed.lock 已写入'];

            $done = true;
            $doneInfo = [
                'url'      => '/admin/login',
                'username' => $input['admin_user'],
                'nickname' => $input['admin_nick'],
                'db'       => $input['db_name'],
            ];
        } catch (Throwable $e) {
            $errors[] = $e->getMessage();
        }
    }
}

$pageTitle = $installed ? '系统已安装' : ($done ? '安装完成' : '环境准备与安装');
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title><?php echo e($pageTitle); ?> - Echox 管理后台</title>
<style>
    :root {
        --blue: #2563eb;
        --blue-dark: #1d4ed8;
        --line: #e3e9f9;
        --text: #1f2937;
        --muted: #667085;
        --bg: #f4f8ff;
    }
    * { box-sizing: border-box; }
    html, body { width: 100%; }
    body {
        margin: 0;
        padding: 0;
        background: linear-gradient(180deg, #f7faff 0%, #eef3ff 55%, #f7faff 100%);
        color: var(--text);
        font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Helvetica Neue", Arial, sans-serif;
        font-size: 15px;
        line-height: 1.7;
        word-break: break-word;
        overflow-wrap: anywhere;
        -webkit-text-size-adjust: 100%;
    }
    .wrap {
        max-width: 900px;
        margin: 0 auto;
        padding: 30px 16px 60px;
    }
    .brand { margin-bottom: 18px; }
    .brand h1 {
        margin: 0 0 4px;
        font-size: 22px;
        line-height: 1.35;
        color: var(--blue);
        letter-spacing: .2px;
    }
    .brand p { margin: 0; color: var(--muted); font-size: 13.5px; }
    .card {
        background: #fff;
        border: 1px solid var(--line);
        border-radius: 14px;
        padding: 22px;
        margin-bottom: 16px;
        box-shadow: 0 6px 20px rgba(37, 99, 235, .06);
    }
    .card h2 {
        margin: 0 0 14px;
        font-size: 17px;
        line-height: 1.5;
        color: var(--blue);
        display: flex;
        align-items: baseline;
        gap: 8px;
        flex-wrap: wrap;
    }
    .card h2 small { color: var(--muted); font-size: 12.5px; font-weight: 400; }
    .muted { color: var(--muted); font-size: 13px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Consolas, "Courier New", monospace; }

    .alert {
        border-radius: 10px;
        padding: 12px 14px;
        margin-bottom: 14px;
        font-size: 14px;
    }
    .alert strong { display: block; margin-bottom: 4px; }
    .alert-err { background: #fef2f2; border: 1px solid #fecaca; color: #b42318; }
    .alert-warn { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
    .alert-ok { background: #f0f7ff; border: 1px solid #cfe0fd; color: #1e40af; }
    .alert-danger { background: #fef2f2; border: 1px solid #fca5a5; color: #b42318; font-weight: 600; }
    .alert ul { margin: 6px 0 0; padding-left: 20px; }

    .check-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        padding: 9px 0;
        border-bottom: 1px dashed var(--line);
        font-size: 14px;
    }
    .check-row:last-child { border-bottom: 0; }
    .check-label { flex: 1 1 auto; min-width: 0; }
    .check-detail { display: block; color: var(--muted); font-size: 12.5px; }
    .badge {
        flex: 0 0 auto;
        display: inline-block;
        padding: 2px 9px;
        border-radius: 999px;
        font-size: 12px;
        line-height: 1.6;
        border: 1px solid transparent;
        white-space: nowrap;
    }
    .badge-ok { background: #eff6ff; color: #1d4ed8; border-color: #cfe0fd; }
    .badge-err { background: #fef2f2; color: #b42318; border-color: #fecaca; }
    .badge-warn { background: #fffbeb; color: #92400e; border-color: #fde68a; }

    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
    .field label { font-size: 13px; color: #344054; font-weight: 600; }
    .field .hint { font-size: 12px; color: var(--muted); font-weight: 400; }
    .field input {
        width: 100%;
        padding: 10px 12px;
        font-size: 14px;
        font-family: inherit;
        color: var(--text);
        background: #fff;
        border: 1px solid var(--line);
        border-radius: 9px;
        outline: none;
        transition: border-color .15s, box-shadow .15s;
    }
    .field input:focus {
        border-color: var(--blue);
        box-shadow: 0 0 0 3px rgba(37, 99, 235, .12);
    }
    .field-full { grid-column: 1 / -1; }
    .divider { height: 1px; background: var(--line); margin: 20px 0; }

    .btn {
        display: inline-block;
        border: 0;
        border-radius: 10px;
        background: var(--blue);
        color: #fff;
        font-size: 15px;
        font-weight: 600;
        font-family: inherit;
        padding: 12px 26px;
        cursor: pointer;
        transition: background .15s;
        text-decoration: none;
        text-align: center;
    }
    .btn:hover { background: var(--blue-dark); }
    .btn-ghost {
        background: #fff;
        color: var(--blue);
        border: 1px solid var(--line);
        font-weight: 500;
    }
    .btn-ghost:hover { background: #f5f8ff; }
    .actions { margin-top: 20px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }

    .steps { margin: 0; padding: 0; list-style: none; }
    .steps li { padding: 6px 0; font-size: 14px; border-bottom: 1px dashed var(--line); }
    .steps li:last-child { border-bottom: 0; }
    .steps .tag { color: var(--blue); font-weight: 600; margin-right: 6px; }

    .kv { margin: 0; }
    .kv div { display: flex; gap: 10px; padding: 7px 0; border-bottom: 1px dashed var(--line); font-size: 14px; flex-wrap: wrap; }
    .kv div:last-child { border-bottom: 0; }
    .kv dt { flex: 0 0 108px; color: var(--muted); }
    .kv dd { margin: 0; flex: 1 1 auto; min-width: 0; font-weight: 600; color: var(--text); }
    .link { color: var(--blue); text-decoration: none; }
    .link:hover { text-decoration: underline; }
    .foot { text-align: center; color: var(--muted); font-size: 12px; margin-top: 6px; }

    @media (max-width: 640px) {
        .wrap { padding: 20px 12px 44px; }
        .card { padding: 16px; border-radius: 12px; }
        .grid { grid-template-columns: 1fr; }
        .brand h1 { font-size: 19px; }
        .btn { width: 100%; }
        .kv dt { flex-basis: 100%; }
    }
</style>
</head>
<body>
<div class="wrap">
    <div class="brand">
        <h1>Echox 管理后台</h1>
        <p>首次部署安装向导 · <?php echo e($pageTitle); ?></p>
    </div>

<?php if ($installed): ?>
    <div class="card">
        <h2>系统已安装</h2>
        <p class="muted" style="margin-top:0;">
            检测到配置文件 <span class="mono">backend/admin/.env</span> 已存在，安装向导已自动锁定，不再执行任何写操作。
        </p>
        <div class="alert alert-warn">
            <strong>如需重新部署</strong>
            请先在服务器上手动备份并移除 <span class="mono">backend/admin/.env</span>（以及 <span class="mono">storage/installed.lock</span>），再刷新本页面。
        </div>
        <div class="alert alert-danger">
            安装完成后请立即删除 public/install.php，避免暴露安装入口。
        </div>
        <div class="actions">
            <a class="btn" href="/admin/login">前往后台登录</a>
        </div>
    </div>

<?php elseif ($done): ?>
    <div class="card">
        <h2>安装完成</h2>
        <div class="alert alert-ok">
            <strong>数据库、管理员账号与配置文件均已写入。</strong>
            现在可以登录后台，建议首次登录后立即修改管理员密码。
        </div>
        <dl class="kv">
            <div><dt>后台登录地址</dt><dd><a class="link mono" href="<?php echo e($doneInfo['url']); ?>"><?php echo e($doneInfo['url']); ?></a></dd></div>
            <div><dt>管理员账号</dt><dd class="mono"><?php echo e($doneInfo['username']); ?></dd></div>
            <div><dt>管理员昵称</dt><dd><?php echo e($doneInfo['nickname']); ?></dd></div>
            <div><dt>数据库</dt><dd class="mono"><?php echo e($doneInfo['db']); ?></dd></div>
        </dl>
        <div class="divider"></div>
        <h2 style="font-size:15px;">安装步骤记录</h2>
        <ul class="steps">
            <?php foreach ($steps as $step): ?>
                <li><span class="tag">完成</span><?php echo e($step['text']); ?></li>
            <?php endforeach; ?>
        </ul>
        <div class="alert alert-danger" style="margin-top:16px; margin-bottom:0;">
            安装完成后请立即删除 public/install.php（完整路径：<?php echo e(h(__DIR__) . '/install.php'); ?>）。
        </div>
        <div class="actions">
            <a class="btn" href="<?php echo e($doneInfo['url']); ?>">前往后台登录</a>
        </div>
    </div>

<?php else: ?>
    <div class="card">
        <h2>环境自检 <small>仅提示，不阻断安装</small></h2>
        <?php foreach ($checks as $check): ?>
            <?php
            if ($check['ok']) {
                $badgeClass = 'badge-ok';
                $badgeText  = '通过';
            } elseif ($check['level'] === 'warning') {
                $badgeClass = 'badge-warn';
                $badgeText  = '警告';
            } else {
                $badgeClass = 'badge-err';
                $badgeText  = '未满足';
            }
            ?>
            <div class="check-row">
                <div class="check-label">
                    <?php echo e($check['label']); ?>
                    <span class="check-detail"><?php echo e($check['detail']); ?></span>
                </div>
                <span class="badge <?php echo e($badgeClass); ?>"><?php echo e($badgeText); ?></span>
            </div>
        <?php endforeach; ?>
    </div>

    <?php if ($errors): ?>
        <div class="card">
            <h2>安装失败</h2>
            <div class="alert alert-err">
                <strong>请根据下面的原因修正后重新提交：</strong>
                <ul>
                    <?php foreach ($errors as $error): ?>
                        <li><?php echo e($error); ?></li>
                    <?php endforeach; ?>
                </ul>
            </div>
            <?php if ($steps): ?>
                <p class="muted" style="margin-bottom:6px;">失败前已完成的步骤：</p>
                <ul class="steps">
                    <?php foreach ($steps as $step): ?>
                        <li><span class="tag">完成</span><?php echo e($step['text']); ?></li>
                    <?php endforeach; ?>
                </ul>
            <?php endif; ?>
        </div>
    <?php endif; ?>

    <div class="card">
        <h2>数据库与管理员设置</h2>
        <p class="muted" style="margin-top:0;">
            数据库为空时会执行 schema.sql 完成初始化；已有 users 表时只执行增量升级脚本，不会覆盖现有数据。
        </p>
        <form method="post" action="<?php echo e($selfName); ?>" autocomplete="off">
            <div class="grid">
                <div class="field">
                    <label for="db_host">数据库地址</label>
                    <input type="text" id="db_host" name="db_host" value="<?php echo e($input['db_host']); ?>" placeholder="127.0.0.1" required>
                </div>
                <div class="field">
                    <label for="db_port">数据库端口</label>
                    <input type="text" id="db_port" name="db_port" value="<?php echo e($input['db_port']); ?>" placeholder="3306" inputmode="numeric" required>
                </div>
                <div class="field">
                    <label for="db_name">数据库名 <span class="hint">不存在会自动创建</span></label>
                    <input type="text" id="db_name" name="db_name" value="<?php echo e($input['db_name']); ?>" placeholder="echox" required>
                </div>
                <div class="field">
                    <label for="db_user">数据库用户名</label>
                    <input type="text" id="db_user" name="db_user" value="<?php echo e($input['db_user']); ?>" placeholder="root" required>
                </div>
                <div class="field field-full">
                    <label for="db_pass">数据库密码 <span class="hint">没有密码请留空</span></label>
                    <input type="password" id="db_pass" name="db_pass" value="" autocomplete="new-password">
                </div>
            </div>

            <div class="divider"></div>

            <div class="grid">
                <div class="field">
                    <label for="admin_user">管理员账号</label>
                    <input type="text" id="admin_user" name="admin_user" value="<?php echo e($input['admin_user']); ?>" placeholder="admin" required>
                </div>
                <div class="field">
                    <label for="admin_pass">管理员密码 <span class="hint">至少 8 位</span></label>
                    <input type="password" id="admin_pass" name="admin_pass" value="" minlength="8" autocomplete="new-password" required>
                </div>
                <div class="field field-full">
                    <label for="admin_nick">管理员昵称</label>
                    <input type="text" id="admin_nick" name="admin_nick" value="<?php echo e($input['admin_nick']); ?>" placeholder="管理员" maxlength="40">
                </div>
            </div>

            <div class="actions">
                <button type="submit" class="btn">开始安装</button>
                <span class="muted">安装会写入 .env、创建数据表并生成 storage/installed.lock</span>
            </div>
        </form>
    </div>

    <p class="foot">Echox 管理后台 · 安装向导 · 安装完成后请删除本文件</p>
<?php endif; ?>
</div>
</body>
</html>
