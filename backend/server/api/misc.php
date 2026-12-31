<?php
/**
 * 群聊、意见反馈、平台概览
 */

function api_message_list(): void
{
    $afterId = int_input('after_id');
    $limit = max(1, min(50, int_input('limit', 30)));
    $sql = 'SELECT m.*, u.username, u.nickname, u.avatar, u.vip_level, u.level, u.exp, u.heat, u.role
            FROM messages m LEFT JOIN users u ON u.id = m.user_id
            WHERE m.id > ? ORDER BY m.id DESC LIMIT ' . $limit;
    $stmt = db()->prepare($sql);
    $stmt->execute([$afterId]);
    $rows = array_reverse($stmt->fetchAll());

    // 点赞数与当前用户的点赞状态
    $likeMap = [];
    $likedMap = [];
    $ids = array_map(fn($r) => (int)$r['id'], $rows);
    if ($ids) {
        $in = implode(',', $ids);
        $likeRows = db()->query(
            'SELECT message_id, COUNT(*) AS c FROM message_likes WHERE message_id IN (' . $in . ') GROUP BY message_id'
        )->fetchAll();
        foreach ($likeRows as $r) {
            $likeMap[(int)$r['message_id']] = (int)$r['c'];
        }
        $me = current_user();
        if ($me) {
            $likedStmt = db()->prepare(
                'SELECT message_id FROM message_likes WHERE user_id = ? AND message_id IN (' . $in . ')'
            );
            $likedStmt->execute([(int)$me['id']]);
            foreach ($likedStmt->fetchAll() as $r) {
                $likedMap[(int)$r['message_id']] = true;
            }
        }
    }

    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    $rpMap = red_packets_map(array_map(fn($r) => (int)($r['red_packet_id'] ?? 0), $rows), $viewerId);
    $giftMap = gifts_map(array_map(fn($r) => (int)($r['gift_id'] ?? 0), $rows), $viewerId);

    $list = [];
    foreach ($rows as $r) {
        $mid = (int)$r['id'];
        $rpId = (int)($r['red_packet_id'] ?? 0);
        $giftId = (int)($r['gift_id'] ?? 0);
        $list[] = [
            'id' => $mid,
            'content' => $r['content'],
            'images' => content_images_public($r['images'] ?? null),
            'voice' => content_voice_public($r['voice'] ?? null),
            'type' => $r['type'],
            'red_packet_id' => $rpId,
            'red_packet' => $rpId > 0 ? ($rpMap[$rpId] ?? null) : null,
            'gift_id' => $giftId,
            'gift' => $giftId > 0 ? ($giftMap[$giftId] ?? null) : null,
            'created_at' => $r['created_at'],
            'likes' => $likeMap[$mid] ?? 0,
            'liked' => isset($likedMap[$mid]),
            'user' => (int)$r['user_id'] === 0
                ? [
                    'id' => 0, 'username' => 'echox', 'nickname' => '官方', 'avatar' => '',
                    'bio' => 'Echox 官方运营', 'coin' => 0, 'heat' => 0,
                    'vip_level' => 9, 'vip_label' => '官方',
                    'exp' => 0, 'level' => 0, 'level_label' => 'LV0', 'level_title' => '注册会员',
                ]
                : user_brief([
                    'id' => $r['user_id'],
                    'username' => $r['username'] ?? '',
                    'nickname' => $r['nickname'] ?? '',
                    'avatar' => $r['avatar'] ?? '',
                    'heat' => $r['heat'] ?? 0,
                    'vip_level' => $r['vip_level'] ?? 0,
                    'level' => $r['level'] ?? 0,
                    'exp' => $r['exp'] ?? 0,
                    'role' => $r['role'] ?? 'user',
                ]),
        ];
    }
    // 领取提示不算发言，统计里排除
    $total = (int)db()->query("SELECT COUNT(*) AS c FROM messages WHERE type <> 'red_packet_tip'")->fetch()['c'];
    $today = (int)db()->query("SELECT COUNT(*) AS c FROM messages WHERE type <> 'red_packet_tip' AND created_at >= CURDATE()")->fetch()['c'];
    $active = (int)db()->query(
        "SELECT COUNT(DISTINCT user_id) AS c FROM messages
         WHERE user_id > 0 AND type <> 'red_packet_tip' AND created_at >= (NOW() - INTERVAL 10 MINUTE)"
    )->fetch()['c'];
    json_ok([
        'list' => $list,
        'total' => $total,
        'notice' => trim(app_config('chat_notice')),
        'stats' => ['today' => $today, 'active' => $active],
    ]);
}

function api_message_like(int $messageId): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id FROM messages WHERE id = ? LIMIT 1');
    $stmt->execute([$messageId]);
    if (!$stmt->fetch()) {
        json_fail('消息不存在', 404, 404);
    }
    $stmt = db()->prepare('SELECT id FROM message_likes WHERE message_id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$messageId, (int)$user['id']]);
    if ($stmt->fetch()) {
        db()->prepare('DELETE FROM message_likes WHERE message_id = ? AND user_id = ?')
            ->execute([$messageId, (int)$user['id']]);
        $liked = false;
        $message = '已取消点赞';
    } else {
        db()->prepare('INSERT INTO message_likes (message_id, user_id, created_at) VALUES (?,?,NOW())')
            ->execute([$messageId, (int)$user['id']]);
        $liked = true;
        $message = '已点赞';
    }
    $countStmt = db()->prepare('SELECT COUNT(*) AS c FROM message_likes WHERE message_id = ?');
    $countStmt->execute([$messageId]);
    ws_emit([], ['type' => 'public_update'], true);
    json_ok(['liked' => $liked, 'likes' => (int)($countStmt->fetch()['c'] ?? 0)], $message);
}

function api_message_delete(int $messageId): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT user_id FROM messages WHERE id = ? LIMIT 1');
    $stmt->execute([$messageId]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('消息不存在', 404, 404);
    }
    if ((int)$row['user_id'] !== (int)$user['id']) {
        json_fail('只能删除自己的消息', 403, 403);
    }
    db()->prepare('DELETE FROM message_likes WHERE message_id = ?')->execute([$messageId]);
    db()->prepare('DELETE FROM messages WHERE id = ?')->execute([$messageId]);
    ws_emit([], ['type' => 'public_update'], true);
    json_ok(['id' => $messageId], '已删除');
}

function api_message_send(): void
{
    $user = require_user();
    $content = trim((string)input('content'));
    $images = content_images_normalize(input('images', []), 6);
    $voice = content_voice_normalize(input('voice'));
    if ($voice) {
        // 语音消息单独一条，不带文字和图片
        $content = '';
        $images = [];
    }
    if ($content === '' && !$images && !$voice) {
        json_fail('说点什么吧');
    }
    if (mb_strlen($content) > 300) {
        json_fail('单条消息最多 300 字');
    }
    db()->prepare('INSERT INTO messages (user_id, content, images, voice, type, created_at) VALUES (?,?,?,?,?,NOW())')
        ->execute([(int)$user['id'], $content, content_images_store($images), content_voice_store($voice), $voice ? 'voice' : 'text']);
    $messageId = (int)db()->lastInsertId();
    db()->prepare('UPDATE users SET heat = heat + 1 WHERE id = ?')->execute([(int)$user['id']]);
    ws_emit([], ['type' => 'public_update'], true);
    json_ok(['id' => $messageId], '已发送');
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
