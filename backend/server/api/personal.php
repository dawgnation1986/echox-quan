<?php
/**
 * 地址簿、回生点流水、下载记录 & 我的网站
 */

function api_address_list(): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC');
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'name' => $r['name'],
            'phone' => $r['phone'],
            'province' => $r['province'],
            'city' => $r['city'],
            'district' => $r['district'],
            'detail' => $r['detail'],
            'is_default' => (int)$r['is_default'] === 1,
            'full' => $r['province'] . $r['city'] . $r['district'] . $r['detail'],
        ];
    }
    json_ok(['list' => $list]);
}

function api_address_save(int $id = 0): void
{
    $user = require_user();
    $id = $id > 0 ? $id : int_input('id');
    $name = mb_substr(trim((string)input('name')), 0, 30);
    $phone = mb_substr(trim((string)input('phone')), 0, 20);
    $province = mb_substr(trim((string)input('province')), 0, 30);
    $city = mb_substr(trim((string)input('city')), 0, 30);
    $district = mb_substr(trim((string)input('district')), 0, 30);
    $detail = mb_substr(trim((string)input('detail')), 0, 200);
    $isDefault = int_input('is_default') === 1 ? 1 : 0;
    if ($name === '' || $phone === '' || $detail === '') {
        json_fail('请填写收货人、手机号和详细地址');
    }
    if (!preg_match('/^1[3-9]\d{9}$/', $phone)) {
        json_fail('手机号格式不正确');
    }

    $countStmt = db()->prepare('SELECT COUNT(*) AS c FROM addresses WHERE user_id = ?');
    $countStmt->execute([(int)$user['id']]);
    $isFirst = (int)($countStmt->fetch()['c'] ?? 0) === 0;

    if ($id > 0) {
        $stmt = db()->prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ? LIMIT 1');
        $stmt->execute([$id, (int)$user['id']]);
        if (!$stmt->fetch()) {
            json_fail('地址不存在', 404, 404);
        }
        if ($isDefault === 1) {
            db()->prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?')->execute([(int)$user['id']]);
        }
        db()->prepare('UPDATE addresses SET name=?, phone=?, province=?, city=?, district=?, detail=?, is_default=? WHERE id=? AND user_id=?')
            ->execute([$name, $phone, $province, $city, $district, $detail, $isDefault, $id, (int)$user['id']]);
        json_ok(['id' => $id], '地址已更新');
    }

    $isDefault = $isFirst ? 1 : $isDefault;
    if ($isDefault === 1) {
        db()->prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?')->execute([(int)$user['id']]);
    }
    db()->prepare('INSERT INTO addresses (user_id, name, phone, province, city, district, detail, is_default, created_at) VALUES (?,?,?,?,?,?,?,?,NOW())')
        ->execute([(int)$user['id'], $name, $phone, $province, $city, $district, $detail, $isDefault]);
    json_ok(['id' => (int)db()->lastInsertId()], '地址已保存');
}

function api_address_delete(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT is_default FROM addresses WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, (int)$user['id']]);
    $row = $stmt->fetch();
    if (!$row) {
        json_ok(null, '已删除');
    }
    db()->prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?')->execute([$id, (int)$user['id']]);
    if ((int)$row['is_default'] === 1) {
        db()->prepare('UPDATE addresses SET is_default = 1 WHERE user_id = ? ORDER BY id DESC LIMIT 1')->execute([(int)$user['id']]);
    }
    json_ok(null, '已删除');
}

function api_address_default(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, (int)$user['id']]);
    if (!$stmt->fetch()) {
        json_fail('地址不存在', 404, 404);
    }
    db()->prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?')->execute([(int)$user['id']]);
    db()->prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?')->execute([$id, (int)$user['id']]);
    json_ok(null, '已设为默认地址');
}

function api_coin_logs(): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM coin_logs WHERE user_id = ? ORDER BY id DESC LIMIT 100');
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'type' => $r['type'],
            'title' => $r['title'],
            'amount' => (int)$r['amount'],
            'balance' => (int)$r['balance'],
            'created_at' => $r['created_at'],
        ];
    }
    $sum = db()->prepare('SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) AS income, COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END),0) AS outcome FROM coin_logs WHERE user_id = ?');
    $sum->execute([(int)$user['id']]);
    $row = $sum->fetch();
    json_ok([
        'list' => $list,
        'income' => (int)($row['income'] ?? 0),
        'outcome' => (int)($row['outcome'] ?? 0),
        'coin' => (int)$user['coin'],
    ]);
}

function api_me_downloads(): void
{
    $user = require_user();
    $stmt = db()->prepare(
        'SELECT s.*, t.name AS type_name,
                u.id AS author_id, u.username AS author_username, u.nickname AS author_nickname,
                u.avatar AS author_avatar, u.heat AS author_heat, u.vip_level AS author_vip,
                u.level AS author_level, u.exp AS author_exp,
                MAX(d.created_at) AS downloaded_at
         FROM downloads d
         INNER JOIN sources s ON s.id = d.source_id
         LEFT JOIN types t ON t.id = s.type_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE d.user_id = ? AND s.status = 1
         GROUP BY s.id
         ORDER BY downloaded_at DESC
         LIMIT 100'
    );
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $item = source_public($r);
        $item['downloaded_at'] = $r['downloaded_at'];
        $list[] = $item;
    }
    json_ok(['list' => $list, 'total' => count($list)]);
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

function api_user_websites(int $id): void
{
    $stmt = db()->prepare('SELECT * FROM websites WHERE user_id = ? ORDER BY id DESC LIMIT 50');
    $stmt->execute([$id]);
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
