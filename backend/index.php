<?php
/**
 * Echox 统一入口（单站点根目录部署）
 *
 * 同一个站点根目录同时承载：
 *   - 主站域名（如 app.example.com）：/api/* 交给 server/index.php，其余按静态页面处理
 *   - 后台子域名（如 myadmin.example.com）：全部请求交给 admin/ 下的 Laravel
 *
 * 配合伪静态 location / { try_files $uri $uri/ /index.php?$query_string; } 使用；
 * 未配置伪静态时也可以通过 /index.php/xxx 的形式直接测试。
 */
declare(strict_types=1);

$requestUri = (string)($_SERVER['REQUEST_URI'] ?? '/');
$path = parse_url($requestUri, PHP_URL_PATH);
$path = is_string($path) && $path !== '' ? $path : '/';

// 兼容 /index.php 或 /index.php/xxx 形式：还原成真实路径
if ($path === '/index.php' || strpos($path, '/index.php/') === 0) {
    $rest = substr($path, strlen('/index.php'));
    if ($rest === false || $rest === '') {
        $rest = '/';
    }
    $query = parse_url($requestUri, PHP_URL_QUERY);
    $_SERVER['REQUEST_URI'] = $rest . (is_string($query) && $query !== '' ? '?' . $query : '');
    $path = $rest;
}

$host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
$hostName = preg_replace('/:\d+$/', '', $host) ?? $host;
$isAdminHost = strpos($hostName, 'myadmin.') === 0;

/* ------------------------------------------------------------------ *
 * 后台子域名 → Laravel
 * ------------------------------------------------------------------ */
if ($isAdminHost) {
    $publicIndex = __DIR__ . '/admin/public/index.php';
    if (!is_file($publicIndex)) {
        http_response_code(503);
        header('Content-Type: text/plain; charset=utf-8');
        echo '管理后台尚未部署完整（缺少 admin/public/index.php）';
        return;
    }
    // 只允许本站资源：挡掉 Cloudflare 自动注入的第三方统计脚本（static.cloudflareinsights.com），
    // 否则 APP 内置 WebView 加载该脚本失败时会触发 onHttpError(503) 导致整页提示 503
    header("Content-Security-Policy: default-src 'self' https://app.miyuku.dpdns.org data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://app.miyuku.dpdns.org; connect-src 'self' https://app.miyuku.dpdns.org; font-src 'self' data:; frame-src 'self' https://app.miyuku.dpdns.org; form-action 'self'; base-uri 'self'");

    // Laravel 的公共入口以 admin/public 为基准目录，转发过去即可复用其相对路径引导
    $_SERVER['SCRIPT_FILENAME'] = $publicIndex;
    $_SERVER['SCRIPT_NAME'] = '/index.php';
    require $publicIndex;
    return;
}

/* ------------------------------------------------------------------ *
 * 主站：接口
 * ------------------------------------------------------------------ */
if ($path === '/api' || strpos($path, '/api/') === 0) {
    $apiEntry = __DIR__ . '/server/index.php';
    if (!is_file($apiEntry)) {
        http_response_code(503);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['success' => false, 'message' => '接口服务尚未部署完整'], JSON_UNESCAPED_UNICODE);
        return;
    }
    require $apiEntry;
    return;
}

/* ------------------------------------------------------------------ *
 * 主站：根路径发布页
 * ------------------------------------------------------------------ */
if ($path === '/' || $path === '/download' || $path === '/download/') {
    $page = __DIR__ . '/download/index.html';
    if (is_file($page)) {
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-cache');
        readfile($page);
        return;
    }
}

/* ------------------------------------------------------------------ *
 * 其它不存在的路由
 * ------------------------------------------------------------------ */
http_response_code(404);
header('Content-Type: text/html; charset=utf-8');
echo '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>404 Not Found</title></head>'
    . '<body style="font-family:system-ui,sans-serif;text-align:center;padding:80px 16px;color:#333">'
    . '<h1 style="font-size:28px;margin:0 0 12px">404</h1><p style="color:#888">页面不存在</p></body></html>';
