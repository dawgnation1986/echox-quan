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
