<?php
/**
 * 群聊、意见反馈、平台概览
 */

function api_message_list(): void
{
    $afterId = int_input('after_id');
    $limit = max(1, min(50, int_input('limit', 30)));
    $sql = 'SELECT m.*, u.username, u.nickname, u.avatar, u.vip_level, u.heat
            FROM messages m LEFT JOIN users u ON u.id = m.user_id
            WHERE m.id > ? ORDER BY m.id DESC LIMIT ' . $limit;
    $stmt = db()->prepare($sql);
    $stmt->execute([$afterId]);
    $rows = array_reverse($stmt->fetchAll());
    $list = [];
    foreach ($rows as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'content' => $r['content'],
            'type' => $r['type'],
            'created_at' => $r['created_at'],
            'user' => (int)$r['user_id'] === 0
                ? [
                    'id' => 0, 'username' => 'echox', 'nickname' => '官方', 'avatar' => '',
                    'bio' => 'Echox 官方运营', 'coin' => 0, 'heat' => 0,
                    'vip_level' => 9, 'vip_label' => '官方',
                ]
                : user_brief([
                    'id' => $r['user_id'],
                    'username' => $r['username'] ?? '',
                    'nickname' => $r['nickname'] ?? '',
                    'avatar' => $r['avatar'] ?? '',
                    'heat' => $r['heat'] ?? 0,
                    'vip_level' => $r['vip_level'] ?? 0,
                ]),
        ];
    }
    $total = (int)db()->query('SELECT COUNT(*) AS c FROM messages')->fetch()['c'];
    json_ok(['list' => $list, 'total' => $total]);
}

function api_message_send(): void
{
    $user = require_user();
    $content = trim((string)input('content'));
    if ($content === '') {
        json_fail('说点什么吧');
    }
    if (mb_strlen($content) > 300) {
        json_fail('单条消息最多 300 字');
    }
    db()->prepare('INSERT INTO messages (user_id, content, created_at) VALUES (?,?,NOW())')
        ->execute([(int)$user['id'], $content]);
    db()->prepare('UPDATE users SET heat = heat + 1 WHERE id = ?')->execute([(int)$user['id']]);
    json_ok(['id' => (int)db()->lastInsertId()], '已发送');
}

function api_feedback_create(): void
{
    $user = current_user();
    $content = trim((string)input('content'));
    if (mb_strlen($content) < 5) {
        json_fail('请至少描述 5 个字');
    }
    $type = (string)input('type', '建议');
    $contact = mb_substr((string)input('contact'), 0, 60);
    db()->prepare('INSERT INTO feedbacks (user_id, type, content, contact, created_at) VALUES (?,?,?,?,NOW())')
        ->execute([(int)($user['id'] ?? 0), mb_substr($type, 0, 10), $content, $contact]);
    json_ok(null, '反馈已提交，感谢你的建议');
}

function api_feedback_list(): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM feedbacks WHERE user_id = ? ORDER BY id DESC LIMIT 30');
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'type' => $r['type'],
            'content' => $r['content'],
            'reply' => $r['reply'],
            'status' => (int)$r['status'],
            'status_text' => (int)$r['status'] === 1 ? '已回复' : '处理中',
            'created_at' => $r['created_at'],
        ];
    }
    json_ok(['list' => $list]);
}

function api_overview(): void
{
    $pdo = db();
    $sources = (int)$pdo->query('SELECT COUNT(*) AS c FROM sources WHERE status = 1')->fetch()['c'];
    $users = (int)$pdo->query('SELECT COUNT(*) AS c FROM users WHERE status = 1')->fetch()['c'];
    $downloads = (int)$pdo->query('SELECT COALESCE(SUM(download_count),0) AS c FROM sources')->fetch()['c'];
    $today = (int)$pdo->query('SELECT COUNT(*) AS c FROM sources WHERE DATE(created_at) = CURDATE()')->fetch()['c'];
    $hot = source_list_query('s.status = 1', [], 's.download_count DESC', 3);
    json_ok([
        'sources' => $sources,
        'users' => $users,
        'downloads' => $downloads,
        'today' => $today,
        'hot' => array_map(fn($r) => source_public($r), $hot),
        'server_time' => date('Y-m-d H:i:s'),
    ]);
}
