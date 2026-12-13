<?php
/**
 * 消息通知 & APP 版本 / 加速镜像配置
 */

function notification_public(array $r): array
{
    return [
        'id' => (int)$r['id'],
        'type' => $r['type'],
        'title' => $r['title'],
        'content' => $r['content'],
        'source_id' => (int)$r['source_id'],
        'comment_id' => (int)$r['comment_id'],
        'order_id' => (int)($r['order_id'] ?? 0),
        'is_read' => (int)$r['is_read'] === 1,
        'created_at' => $r['created_at'],
        'actor' => user_brief([
            'id' => $r['actor_id'] ?? 0,
            'username' => $r['actor_username'] ?? '',
            'nickname' => $r['actor_nickname'] ?? '',
            'avatar' => $r['actor_avatar'] ?? '',
            'heat' => $r['actor_heat'] ?? 0,
            'vip_level' => $r['actor_vip'] ?? 0,
        ]),
    ];
}

function api_notification_list(): void
{
    $user = require_user();
    [$page, $per, $offset] = page_meta();
    $sql = 'SELECT n.*, u.username AS actor_username, u.nickname AS actor_nickname,
                   u.avatar AS actor_avatar, u.heat AS actor_heat, u.vip_level AS actor_vip
            FROM notifications n
            LEFT JOIN users u ON u.id = n.actor_id
            WHERE n.user_id = ?
            ORDER BY n.id DESC LIMIT ' . $offset . ',' . $per;
    $stmt = db()->prepare($sql);
    $stmt->execute([(int)$user['id']]);
    $rows = $stmt->fetchAll();

    $totalStmt = db()->prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?');
    $totalStmt->execute([(int)$user['id']]);
    $total = (int)$totalStmt->fetch()['c'];

    json_ok([
        'list' => array_map('notification_public', $rows),
        'total' => $total,
        'unread' => unread_notifications((int)$user['id']),
        'has_more' => $offset + count($rows) < $total,
    ]);
}

function api_notification_unread(): void
{
    $user = require_user();
    json_ok(['unread' => unread_notifications((int)$user['id'])]);
}

function api_notification_read(): void
{
    $user = require_user();
    $id = int_input('id');
    if ($id > 0) {
        db()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
            ->execute([$id, (int)$user['id']]);
    } else {
        db()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
            ->execute([(int)$user['id']]);
    }
    json_ok(['unread' => unread_notifications((int)$user['id'])], '已读');
}

function api_notification_delete(): void
{
    $user = require_user();
    $id = int_input('id');
    if ($id > 0) {
        db()->prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?')->execute([$id, (int)$user['id']]);
    } else {
        db()->prepare('DELETE FROM notifications WHERE user_id = ?')->execute([(int)$user['id']]);
    }
    json_ok(['unread' => unread_notifications((int)$user['id'])], '已清理');
}

/** APP 启动检测更新（公开接口） */function api_app_version(): void
{
    $current = int_input('version_code', 0);
    $code = (int)app_config('update_version_code', '1');
    $enabled = app_config('update_enabled', '0') === '1';
    $mirrors = json_decode(app_config('mirror_urls', '[]'), true);
    if (!is_array($mirrors)) {
        $mirrors = [];
    }
    $mirrors = array_values(array_filter(array_map('trim', $mirrors), fn($m) => $m !== ''));

    json_ok([
        'enabled' => $enabled,
        'latest_code' => $code,
        'latest_name' => app_config('update_version_name', '1.0.0'),
        'notes' => app_config('update_notes', ''),
        'apk_url' => app_config('update_apk_url', ''),
        'force' => app_config('update_force', '0') === '1',
        'has_update' => $enabled && $code > $current,
        'mirror_enabled' => app_config('mirror_enabled', '1') === '1',
        'mirrors' => $mirrors,
        'github_repo' => app_config('update_github_repo', 'dawgnation1986/echox-quan'),
        'agreement_version' => app_config('agreement_version', '1'),
        'server_time' => date('Y-m-d H:i:s'),
    ]);
}

/** CI 发布回调：GitHub Actions 构建完成后自动写入最新版本信息 */
function api_app_release_hook(): void
{
    $secret = app_config('release_hook_token', '');
    $token = $_SERVER['HTTP_X_RELEASE_TOKEN'] ?? '';
    if ($secret === '' || !hash_equals($secret, (string)$token)) {
        json_fail('发布密钥不正确', 403, 403);
    }
    $code = int_input('version_code');
    $name = trim((string)input('version_name'));
    $apk = trim((string)input('apk_url'));
    if ($code <= 0 || $name === '' || $apk === '') {
        json_fail('version_code / version_name / apk_url 都不能为空');
    }
    $fields = [
        'update_version_code' => (string)$code,
        'update_version_name' => $name,
        'update_notes' => (string)input('notes', ''),
        'update_apk_url' => $apk,
        'update_force' => int_input('force') === 1 ? '1' : '0',
        'update_enabled' => '1',
    ];
    foreach ($fields as $key => $value) {
        db()->prepare(
            'INSERT INTO app_config (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)'
        )->execute([$key, $value]);
    }
    json_ok(['version' => $name, 'code' => $code], '版本信息已同步');
}
