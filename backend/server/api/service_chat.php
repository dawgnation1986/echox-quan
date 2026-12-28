<?php
/**
 * 客服会话（按订单隔离 + 总对话）
 * 与普通私信 direct_messages 相互独立，APP 客服中心与后台客服工作台共用。
 */

function service_account(): ?array
{
    $id = (int)app_config('service_user_id', '1');
    if ($id <= 0) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function service_order(int $orderId): ?array
{
    if ($orderId <= 0) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM orders WHERE id = ? LIMIT 1');
    $stmt->execute([$orderId]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function service_session_public(array $r): array
{
    $order = service_order((int)$r['order_id']);
    return [
        'id' => (int)$r['id'],
        'session_key' => $r['session_key'],
        'order_id' => (int)$r['order_id'],
        'title' => $r['title'] ?: ((int)$r['order_id'] > 0 ? '订单咨询' : '在线咨询'),
        'last_message' => $r['last_message'],
        'last_at' => $r['last_at'] ?: ($r['created_at'] ?? ''),
        'unread' => (int)($r['user_unread'] ?? 0),
        'order' => $order ? order_public($order) : null,
    ];
}

function service_message_public(array $r, int $uid, array $senders = []): array
{
    $from = $senders[(int)$r['from_id']] ?? null;
    return [
        'id' => (int)$r['id'],
        'session_id' => (int)$r['session_id'],
        'from_id' => (int)$r['from_id'],
        'to_id' => (int)$r['to_id'],
        'from_name' => $from ? $from['nickname'] : '',
        'from_avatar' => $from ? $from['avatar'] : '',
        'content' => $r['content'],
        'images' => content_images_public($r['images'] ?? null),
        'voice' => content_voice_public($r['voice'] ?? null),
        'msg_type' => $r['msg_type'] ?: 'text',
        'order_id' => (int)$r['order_id'],
        'created_at' => $r['created_at'],
        'mine' => (int)$r['from_id'] === $uid,
        'read' => $r['read_at'] !== null,
    ];
}

/** 一次性把这批消息的发送者查出来，同一条会话里可能换过接待客服 */
function service_senders(array $rows): array
{
    $ids = [];
    foreach ($rows as $r) {
        $id = (int)($r['from_id'] ?? 0);
        if ($id > 0) {
            $ids[$id] = $id;
        }
    }
    if (!$ids) {
        return [];
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare('SELECT * FROM users WHERE id IN (' . $in . ')');
    $stmt->execute(array_values($ids));
    $map = [];
    foreach ($stmt->fetchAll() as $u) {
        $map[(int)$u['id']] = user_brief($u);
    }
    return $map;
}

/** 这条会话当前由哪个客服接待 */
function service_session_agent(array $session, ?array $fallback): ?array
{
    $id = (int)($session['service_id'] ?? 0);
    if ($id > 0) {
        $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if ($row) {
            return $row;
        }
    }
    return $fallback;
}

function service_session_owned(int $sessionId, int $uid): array
{
    $stmt = db()->prepare('SELECT * FROM service_sessions WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$sessionId, $uid]);
    $session = $stmt->fetch();
    if (!$session) {
        json_fail('会话不存在', 404, 404);
    }
    return $session;
}

/** 取（或创建）某个用户的总对话会话 */
function service_general_session(int $uid, int $serviceId): ?array
{
    if ($uid <= 0 || $serviceId <= 0 || $uid === $serviceId) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM service_sessions WHERE user_id = ? AND session_key = ? LIMIT 1');
    $stmt->execute([$uid, 'general']);
    $session = $stmt->fetch();
    if ($session) {
        return $session;
    }
    try {
        db()->prepare(
            'INSERT INTO service_sessions (user_id, service_id, session_key, order_id, title, last_message, last_at, created_at)
             VALUES (?,?,?,0,?,"",NOW(),NOW())'
        )->execute([$uid, $serviceId, 'general', '在线咨询']);
    } catch (Throwable $e) {
        // 并发创建撞唯一键时忽略，下面再查一次
    }
    $stmt->execute([$uid, 'general']);
    $session = $stmt->fetch();
    return $session ?: null;
}

/**
 * 旧版 APP 的「联系客服」走的是私信接口，这里把私信桥接进总对话，
 * 保证老版本发来的消息在后台客服工作台里能看到，历史记录也不会丢。
 */
function service_bridge_dm(int $fromId, int $toId, string $content, ?array $voice = null): void
{
    $account = service_account();
    if (!$account) {
        return;
    }
    $serviceId = (int)$account['id'];
    if ($fromId !== $serviceId && $toId !== $serviceId) {
        return;
    }
    $uid = $fromId === $serviceId ? $toId : $fromId;
    $session = service_general_session($uid, $serviceId);
    if (!$session) {
        return;
    }
    $content = trim($content);
    if ($content === '' && !$voice) {
        return;
    }
    db()->prepare(
        'INSERT INTO service_messages (session_id, from_id, to_id, content, voice, msg_type, order_id, created_at)
         VALUES (?,?,?,?,?,?,0,NOW())'
    )->execute([(int)$session['id'], $fromId, $toId, $content, content_voice_store($voice), $voice ? 'voice' : 'text']);

    $unreadField = $fromId === $serviceId ? 'user_unread' : 'service_unread';
    // 不覆盖 service_id，后台手动切换的接待员不该被老版本发来的私信冲掉
    db()->prepare(
        'UPDATE service_sessions SET last_message = ?, last_at = NOW(), ' . $unreadField . ' = ' . $unreadField . ' + 1 WHERE id = ?'
    )->execute([$voice ? '[语音]' : body_preview($content, 80), (int)$session['id']]);
}

function service_mark_user_read(int $sessionId, int $uid): void
{
    db()->prepare('UPDATE service_messages SET read_at = NOW() WHERE session_id = ? AND from_id <> ? AND read_at IS NULL')
        ->execute([$sessionId, $uid]);
    db()->prepare('UPDATE service_sessions SET user_unread = 0 WHERE id = ?')->execute([$sessionId]);
}

/** 我的客服会话列表 */
function api_service_sessions(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT * FROM service_sessions WHERE user_id = ? ORDER BY last_at DESC, id DESC LIMIT 50');
    $stmt->execute([$uid]);
    $rows = $stmt->fetchAll();

    $totalUnread = 0;
    $list = [];
    foreach ($rows as $r) {
        $totalUnread += (int)$r['user_unread'];
        $list[] = service_session_public($r);
    }
    $account = service_account();
    json_ok([
        'list' => $list,
        'unread' => $totalUnread,
        'service' => $account ? user_brief($account) : null,
        'service_online' => $account !== null,
    ]);
}

/** 打开（或创建）会话：order_id 传 0 即总对话 */
function api_service_open_session(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $account = service_account();
    if (!$account) {
        json_fail('客服暂未配置，请稍后再试', 503, 503);
    }
    $serviceId = (int)$account['id'];
    if ($uid === $serviceId) {
        json_fail('当前登录的就是客服账号，请到管理后台「客服工作台」回复用户');
    }

    $orderId = int_input('order_id');
    $order = null;
    if ($orderId > 0) {
        $order = service_order($orderId);
        if (!$order || (int)$order['user_id'] !== $uid) {
            json_fail('订单不存在或不属于当前账号', 404, 404);
        }
    }
    $key = $orderId > 0 ? 'order:' . $orderId : 'general';
    $title = $order ? '订单 ' . $order['order_no'] : '在线咨询';

    $stmt = db()->prepare('SELECT * FROM service_sessions WHERE user_id = ? AND session_key = ? LIMIT 1');
    $stmt->execute([$uid, $key]);
    $session = $stmt->fetch();
    if (!$session) {
        db()->prepare(
            'INSERT INTO service_sessions (user_id, service_id, session_key, order_id, title, last_message, last_at, created_at)
             VALUES (?,?,?,?,?,"",NOW(),NOW())'
        )->execute([$uid, $serviceId, $key, $orderId, $title]);
        $sessionId = (int)db()->lastInsertId();
        $stmt = db()->prepare('SELECT * FROM service_sessions WHERE id = ? LIMIT 1');
        $stmt->execute([$sessionId]);
        $session = $stmt->fetch();
    } else {
        // 不要在这里把 service_id 改回默认客服，否则后台切换的接待员会被下一次用户发消息冲掉
        service_mark_user_read((int)$session['id'], $uid);
    }

    $stmt = db()->prepare('SELECT * FROM service_messages WHERE session_id = ? ORDER BY id ASC LIMIT 200');
    $stmt->execute([(int)$session['id']]);
    $rows = $stmt->fetchAll();
    $senders = service_senders($rows);
    $messages = array_map(fn($r) => service_message_public($r, $uid, $senders), $rows);

    json_ok([
        'session' => service_session_public($session),
        'messages' => $messages,
        'service' => user_brief(service_session_agent($session, $account)),
        'order' => $order ? order_public($order) : null,
    ]);
}

/** 拉取会话消息（after_id 用于增量轮询） */
function api_service_messages(int $sessionId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $session = service_session_owned($sessionId, $uid);
    $afterId = max(0, int_input('after_id'));

    service_mark_user_read($sessionId, $uid);

    $stmt = db()->prepare('SELECT * FROM service_messages WHERE session_id = ? AND id > ? ORDER BY id ASC LIMIT 200');
    $stmt->execute([$sessionId, $afterId]);
    $rows = $stmt->fetchAll();
    $senders = service_senders($rows);
    $account = service_account();
    json_ok([
        'list' => array_map(fn($r) => service_message_public($r, $uid, $senders), $rows),
        'session' => service_session_public($session),
        'service' => user_brief(service_session_agent($session, $account)),
    ]);
}

/** 发送消息；msg_type=order 时一键发送订单信息卡片 */
function api_service_send(int $sessionId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $session = service_session_owned($sessionId, $uid);
    $account = service_account();
    if (!$account) {
        json_fail('客服暂未配置，请稍后再试', 503, 503);
    }
    $serviceId = (int)$account['id'];
    $msgType = (string)input('msg_type', 'text');
    $order = null;
    $voice = null;

    if ($msgType === 'order') {
        $orderId = (int)$session['order_id'];
        if ($orderId <= 0) {
            $orderId = int_input('order_id');
        }
        $order = service_order($orderId);
        if (!$order || (int)$order['user_id'] !== $uid) {
            json_fail('没有可发送的订单');
        }
        $express = trim((string)($order['express_company'] ?? ''));
        $tracking = trim((string)($order['tracking_no'] ?? ''));
        $logistics = $tracking !== '' ? ($express !== '' ? $express . ' ' : '快递 ') . $tracking : '待发货';
        $statusText = ['待发货', '已发货', '已完成', '已取消'][(int)$order['status']] ?? '待发货';
        $content = "【订单信息】\n订单号：" . $order['order_no']
            . "\n商品：" . $order['goods_name'] . ' x' . (int)$order['quantity']
            . "\n状态：" . $statusText
            . "\n物流：" . $logistics
            . "\n金额：" . (int)$order['amount'] . ' 回生点';
    } elseif ($msgType === 'voice') {
        $voice = content_voice_normalize(input('voice'));
        if (!$voice) {
            json_fail('语音消息无效，请重新录制');
        }
        $content = '';
        $images = [];
    } else {
        $content = trim((string)input('content'));
        $images = content_images_normalize(input('images', []), 6);
        if ($content === '' && !$images) {
            json_fail('消息内容不能为空');
        }
        if (mb_strlen($content) > 500) {
            json_fail('单条消息最多 500 字');
        }
    }

    db()->prepare(
        'INSERT INTO service_messages (session_id, from_id, to_id, content, images, voice, msg_type, order_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,NOW())'
    )->execute([$sessionId, $uid, $serviceId, $content, isset($images) ? content_images_store($images) : null, content_voice_store($voice), $msgType, $order ? (int)$order['id'] : (int)$session['order_id']]);
    $messageId = (int)db()->lastInsertId();

    // 用户发消息不改 service_id：这条会话由谁接待由后台决定
    db()->prepare(
        'UPDATE service_sessions
         SET last_message = ?, last_at = NOW(), service_unread = service_unread + 1
         WHERE id = ?'
    )->execute([$voice ? '[语音]' : body_preview($content !== '' ? $content : '[图片]', 80), $sessionId]);

    $stmt = db()->prepare('SELECT * FROM service_messages WHERE id = ? LIMIT 1');
    $stmt->execute([$messageId]);
    $row = $stmt->fetch();
    json_ok(['message' => service_message_public($row, $uid, service_senders([$row]))], '已发送');
}

function api_service_read(int $sessionId): void
{
    $user = require_user();
    service_session_owned($sessionId, (int)$user['id']);
    service_mark_user_read($sessionId, (int)$user['id']);
    json_ok(null, '已读');
}
