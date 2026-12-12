<?php
/**
 * 备忘录 & 我的网站
 */

function api_note_list(): void
{
    $user = require_user();
    $rows = db()->prepare('SELECT * FROM notes WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC, id DESC');
    $rows->execute([(int)$user['id']]);
    $list = [];
    foreach ($rows->fetchAll() as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'title' => $r['title'],
            'content' => $r['content'],
            'color' => $r['color'],
            'pinned' => (int)$r['pinned'] === 1,
            'created_at' => $r['created_at'],
            'updated_at' => $r['updated_at'],
        ];
    }
    json_ok(['list' => $list]);
}

function api_note_save(): void
{
    $user = require_user();
    $id = int_input('id');
    $title = mb_substr(trim((string)input('title')), 0, 60);
    $content = (string)input('content');
    $color = (string)input('color', '#3b82f6');
    $pinned = int_input('pinned') === 1 ? 1 : 0;
    if ($title === '' && trim($content) === '') {
        json_fail('标题和内容不能同时为空');
    }
    if ($id > 0) {
        $stmt = db()->prepare('SELECT user_id FROM notes WHERE id = ?');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row || (int)$row['user_id'] !== (int)$user['id']) {
            json_fail('备忘录不存在', 404, 404);
        }
        db()->prepare('UPDATE notes SET title=?, content=?, color=?, pinned=?, updated_at=NOW() WHERE id=?')
            ->execute([$title, $content, $color, $pinned, $id]);
        json_ok(['id' => $id], '已保存');
    }
    db()->prepare('INSERT INTO notes (user_id, title, content, color, pinned, created_at, updated_at) VALUES (?,?,?,?,?,NOW(),NOW())')
        ->execute([(int)$user['id'], $title, $content, $color, $pinned]);
    json_ok(['id' => (int)db()->lastInsertId()], '已新建备忘录');
}

function api_note_delete(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('DELETE FROM notes WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, (int)$user['id']]);
    json_ok(null, '已删除');
}

function api_website_list(): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM websites WHERE user_id = ? ORDER BY id DESC');
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'name' => $r['name'],
            'url' => $r['url'],
            'icon' => upload_url($r['icon']),
            'description' => $r['description'],
            'clicks' => (int)$r['clicks'],
            'created_at' => $r['created_at'],
        ];
    }
    json_ok(['list' => $list]);
}

function api_website_save(): void
{
    $user = require_user();
    $id = int_input('id');
    $name = mb_substr(trim((string)input('name')), 0, 50);
    $url = trim((string)input('url'));
    if ($name === '') {
        json_fail('请填写网站名称');
    }
    if (!preg_match('#^https?://#i', $url)) {
        $url = 'https://' . $url;
    }
    if (!filter_var($url, FILTER_VALIDATE_URL)) {
        json_fail('网站地址格式不正确');
    }
    $icon = '';
    if (isset($_FILES['icon']) && $_FILES['icon']['error'] === UPLOAD_ERR_OK) {
        $icon = save_upload($_FILES['icon'], 'icons', ['jpg', 'jpeg', 'png', 'webp'], 5 * 1024 * 1024);
    }
    $description = mb_substr((string)input('description'), 0, 150);

    if ($id > 0) {
        $stmt = db()->prepare('SELECT * FROM websites WHERE id = ? AND user_id = ?');
        $stmt->execute([$id, (int)$user['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            json_fail('网站不存在', 404, 404);
        }
        db()->prepare('UPDATE websites SET name=?, url=?, icon=?, description=? WHERE id=?')
            ->execute([$name, $url, $icon !== '' ? $icon : $row['icon'], $description, $id]);
        json_ok(['id' => $id], '已保存');
    }
    db()->prepare('INSERT INTO websites (user_id, name, url, icon, description, created_at) VALUES (?,?,?,?,?,NOW())')
        ->execute([(int)$user['id'], $name, $url, $icon, $description]);
    json_ok(['id' => (int)db()->lastInsertId()], '已添加');
}

function api_website_delete(int $id): void
{
    $user = require_user();
    db()->prepare('DELETE FROM websites WHERE id = ? AND user_id = ?')->execute([$id, (int)$user['id']]);
    json_ok(null, '已删除');
}

function api_website_click(int $id): void
{
    db()->prepare('UPDATE websites SET clicks = clicks + 1 WHERE id = ?')->execute([$id]);
    json_ok(null);
}
