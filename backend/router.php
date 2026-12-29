<?php
/**
 * 静态资源路由（php -S 0.0.0.0:8080 router.php）
 */
$uri = urldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');

$blocked = ['/server', '/database', '/.mysql', '/.secrets', '/.git', '/scripts', '/_ref', '/node_modules'];
foreach ($blocked as $prefix) {
    if (strpos($uri, $prefix) === 0) {
        http_response_code(404);
        echo 'Not Found';
        return true;
    }
}

// 源码包禁止直连（走 /api/files/source 的签名地址）
if (strpos($uri, '/uploads/sources/') === 0) {
    http_response_code(403);
    echo 'Forbidden';
    return true;
}

// /uploads/* -> storage/uploads/*
if (strpos($uri, '/uploads/') === 0) {
    $target = __DIR__ . '/storage/uploads/' . ltrim(substr($uri, 9), '/');
    $real = realpath($target);
    $base = realpath(__DIR__ . '/storage/uploads');
    if ($real && $base && strpos($real, $base) === 0 && is_file($real)) {
        $ext = strtolower(pathinfo($real, PATHINFO_EXTENSION));
        $mime = [
            'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png',
            'webp' => 'image/webp', 'gif' => 'image/gif', 'svg' => 'image/svg+xml',
            'zip' => 'application/zip', 'rar' => 'application/vnd.rar',
            '7z' => 'application/x-7z-compressed', 'apk' => 'application/vnd.android.package-archive',
            'pdf' => 'application/pdf', 'txt' => 'text/plain; charset=utf-8',
            'm4a' => 'audio/mp4', 'mp3' => 'audio/mpeg', 'aac' => 'audio/aac', 'wav' => 'audio/wav',
            'ogg' => 'audio/ogg', 'opus' => 'audio/ogg', 'webm' => 'audio/webm', 'amr' => 'audio/amr',
            '3gp' => 'audio/3gpp',
        ][$ext] ?? 'application/octet-stream';
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($real));
        header('Cache-Control: public, max-age=604800');
        readfile($real);
        return true;
    }
    http_response_code(404);
    echo 'Not Found';
    return true;
}

// 下载 / 发布页：根路径与 /download 直接输出静态页
if ($uri === '/' || $uri === '/download' || $uri === '/download/') {
    $page = __DIR__ . '/download/index.html';
    if (is_file($page)) {
        header('Content-Type: text/html; charset=utf-8');
        readfile($page);
        return true;
    }
}

if ($uri !== '/') {
    $file = __DIR__ . str_replace('/', DIRECTORY_SEPARATOR, $uri);
    if (is_file($file)) {
        if (strtolower(pathinfo($file, PATHINFO_EXTENSION)) === 'php') {
            http_response_code(404);
            echo 'Not Found';
            return true;
        }
        return false; // 交给内置服务器输出静态文件
    }
}

require __DIR__ . '/server/index.php';
