<?php
/**
 * 语音 / 视频通话（LiveKit 自建通道）
 *
 * 流程：
 *   主叫 POST /call/create  → 服务端建房（calls 表 + LiveKit room 自动创建）并下发主叫的 LiveKit token
 *   被叫 端轮询 GET /call/incoming → 看到 ringing 的来电 → POST /call/accept 拿 token 进房 / POST /call/decline 拒接
 *   主叫 端轮询 GET /call/status → 看到 active（对方已接）/ declined / canceled / missed
 *   任意一方 POST /call/end 挂断；双方通过 /call/status 感知对方挂断
 * 通话结束/拒接/取消/超时都会往双方私信里写一条记录（[语音通话] …），聊天记录可查。
 */

const CALL_RING_TIMEOUT = 45;

function call_require_enabled(): void
{
    if (app_config('rtc_enabled', '0') !== '1' || call_cfg('api_key') === '' || call_cfg('api_secret') === '') {
        json_fail('语音通话暂未开启，请稍后再试', 403, 403);
    }
}

function call_cfg(string $key, string $default = ''): string
{
    return trim(app_config('rtc_' . $key, $default));
}

function call_b64url(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

/** 生成 LiveKit 访问 token（HS256 JWT，与 livekit-server 的 key/secret 配套） */
function call_jwt(int $userId, string $name, string $room): string
{
    $key = call_cfg('api_key');
    $secret = call_cfg('api_secret');
    if ($key === '' || $secret === '') {
        json_fail('通话服务尚未配置，请联系管理员', 503, 503);
    }
    $now = time();
    $payload = [
        'iss' => $key,
        'sub' => 'u' . $userId,
        'name' => $name !== '' ? $name : ('用户' . $userId),
        'nbf' => $now - 10,
        'exp' => $now + 3600,
        'video' => [
            'roomJoin' => true,
            'room' => $room,
            'canPublish' => true,
            'canSubscribe' => true,
            'canPublishData' => true,
        ],
    ];
    $header = call_b64url(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $body = call_b64url(json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $sig = call_b64url(hash_hmac('sha256', $header . '.' . $body, $secret, true));
    return $header . '.' . $body . '.' . $sig;
}

function call_row(int $id): ?array
{
    $stmt = db()->prepare('SELECT * FROM calls WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

/** 取我参与的通话，不是我的返回 null */
function call_row_for_user(int $id, int $userId): ?array
{
    $row = call_row($id);
    if (!$row) {
        return null;
    }
    if ((int)$row['caller_id'] !== $userId && (int)$row['callee_id'] !== $userId) {
        return null;
    }
    return $row;
}

function call_duration(array $row): int
{
    if (empty($row['started_at'])) {
        return 0;
    }
    try {
        // 交给 MySQL 算差值：NOW() 与记录同属数据库时区，不受 PHP / 数据库时区不一致影响
        $stmt = db()->prepare('SELECT GREATEST(0, TIMESTAMPDIFF(SECOND, started_at, COALESCE(ended_at, NOW()))) AS d FROM calls WHERE id = ?');
        $stmt->execute([(int)$row['id']]);
        return (int)($stmt->fetch()['d'] ?? 0);
    } catch (Throwable $ex) {
        return 0;
    }
}

function call_type_label(int $type): string
{
    return $type === 2 ? '[视频通话]' : '[语音通话]';
}

function call_duration_text(int $seconds): string
{
    $seconds = max(0, $seconds);
    if ($seconds >= 3600) {
        return sprintf('%d:%02d:%02d', intdiv($seconds, 3600), intdiv($seconds % 3600, 60), $seconds % 60);
    }
    return sprintf('%02d:%02d', intdiv($seconds, 60), $seconds % 60);
}

/** 往双方私信里写一条通话记录（type=text，双方聊天记录都能看到） */
function call_log_message(array $row, string $status, int $actorId, int $duration): void
{
    $tag = call_type_label((int)$row['type']);
    if ($status === 'declined') {
        $text = $tag . ' 已拒绝';
    } elseif ($status === 'canceled') {
        $text = $tag . ' 已取消';
    } elseif ($status === 'missed') {
        $text = $tag . ' 未接听';
    } elseif ($duration > 0) {
        $text = $tag . ' 通话时长 ' . call_duration_text($duration);
    } else {
        $text = $tag . ' 已结束';
    }
    $callerId = (int)$row['caller_id'];
    $calleeId = (int)$row['callee_id'];
    // 拒接/被叫挂断记为被叫发出，其余记在主叫名下，气泡方向更符合直觉
    $fromId = $actorId > 0 ? $actorId : $callerId;
    $toId = $fromId === $callerId ? $calleeId : $callerId;
    try {
        db()->prepare("INSERT INTO direct_messages (from_id, to_id, content, images, voice, type, created_at) VALUES (?, ?, ?, NULL, NULL, 'text', NOW())")
            ->execute([$fromId, $toId, mb_substr($text, 0, 120)]);
    } catch (Throwable $ex) {
        log_line('call log message fail: ' . $ex->getMessage());
    }
}

/** 超过响铃时限还没接的来电 → missed，并写一条未接记录 */
function call_expire_stale(): void
{
    try {
        $stmt = db()->prepare("SELECT * FROM calls WHERE status = 'ringing' AND created_at < DATE_SUB(NOW(), INTERVAL " . CALL_RING_TIMEOUT . " SECOND) ORDER BY id ASC LIMIT 20");
        $stmt->execute();
        foreach ($stmt->fetchAll() as $row) {
            $upd = db()->prepare("UPDATE calls SET status = 'missed', ended_at = NOW() WHERE id = ? AND status = 'ringing'");
            $upd->execute([(int)$row['id']]);
            if ($upd->rowCount() > 0) {
                call_log_message($row, 'missed', (int)$row['caller_id'], 0);
            }
        }
    } catch (Throwable $ex) {
        log_line('call expire fail: ' . $ex->getMessage());
    }
}

/** 输出给 APP 的通话对象（含对方资料与 token） */
function call_payload(array $row, int $viewerId, array $viewer): array
{
    $callerId = (int)$row['caller_id'];
    $peerId = $callerId === $viewerId ? (int)$row['callee_id'] : $callerId;
    $peerStmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $peerStmt->execute([$peerId]);
    $peer = $peerStmt->fetch() ?: null;
    $status = (string)$row['status'];
    $live = in_array($status, ['ringing', 'active'], true);
    return [
        'id' => (int)$row['id'],
        'room' => (string)$row['room'],
        'type' => (int)$row['type'],
        'status' => $status,
        'role' => $callerId === $viewerId ? 'caller' : 'callee',
        'peer' => user_brief($peer),
        'url' => $live ? call_cfg('url') : '',
        'token' => $live ? call_jwt($viewerId, (string)($viewer['nickname'] ?: $viewer['username']), (string)$row['room']) : '',
        'started_at' => $row['started_at'],
        'ended_at' => $row['ended_at'],
        'duration' => call_duration($row),
        'created_at' => $row['created_at'],
        'ring_timeout' => CALL_RING_TIMEOUT,
    ];
}

/** GET /call/config：客户端启动时查询通话功能是否开启、信令地址 */
function api_call_config(): void
{
    require_user();
    $enabled = app_config('rtc_enabled', '0') === '1' && call_cfg('api_key') !== '' && call_cfg('api_secret') !== '';
    json_ok([
        'enabled' => $enabled,
        'url' => $enabled ? call_cfg('url') : '',
        'ring_timeout' => CALL_RING_TIMEOUT,
    ]);
}

/** POST /call/create：发起语音/视频通话 */
function api_call_create(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    call_require_enabled();
    call_expire_stale();
    $to = int_input('to');
    $type = int_input('type', 1) === 2 ? 2 : 1;
    if ($to <= 0 || $to === $uid) {
        json_fail('不能呼叫自己');
    }
    social_user($to);

    // 我这边还有未处理完的通话
    $stmt = db()->prepare("SELECT * FROM calls WHERE status IN ('ringing','active') AND (caller_id = ? OR callee_id = ?) ORDER BY id DESC LIMIT 1");
    $stmt->execute([$uid, $uid]);
    if ($exists = $stmt->fetch()) {
        if ((string)$exists['status'] === 'active') {
            json_fail('你正在通话中，请先挂断');
        }
        if ((int)$exists['caller_id'] === $uid) {
            // 我发起的响铃还没结束：复用同一通
            json_ok(call_payload($exists, $uid, $user), '已发起呼叫');
        }
        json_fail('当前有来电未处理');
    }

    // 对方忙线
    $stmt = db()->prepare("SELECT status FROM calls WHERE status IN ('ringing','active') AND (caller_id = ? OR callee_id = ?) LIMIT 1");
    $stmt->execute([$to, $to]);
    if ($busy = $stmt->fetch()) {
        json_fail((string)$busy['status'] === 'active' ? '对方正在通话中，请稍后再拨' : '对方正在忙，请稍后再拨');
    }

    $room = 'call_' . bin2hex(random_bytes(8));
    db()->prepare("INSERT INTO calls (caller_id, callee_id, room, type, status, created_at) VALUES (?, ?, ?, ?, 'ringing', NOW())")
        ->execute([$uid, $to, $room, $type]);
    $row = call_row((int)db()->lastInsertId());
    if (!$row) {
        json_fail('呼叫失败，请重试', 500, 500);
    }
    $name = (string)($user['nickname'] ?: $user['username']);
    notify($to, 'call', $name . ' 请求' . ($type === 2 ? '视频' : '语音') . '通话', '打开 APP 即可接听', 0, 0, $uid);
    json_ok(call_payload($row, $uid, $user), '已发起呼叫');
}

/** GET /call/incoming：被叫轮询当前待接听的来电 */
function api_call_incoming(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    call_expire_stale();
    $stmt = db()->prepare("SELECT * FROM calls WHERE callee_id = ? AND status = 'ringing' ORDER BY id DESC LIMIT 1");
    $stmt->execute([$uid]);
    $row = $stmt->fetch();
    if (!$row) {
        json_ok(['call' => null]);
    }
    json_ok(['call' => call_payload($row, $uid, $user)]);
}

/** GET /call/status?id=：查询通话状态（主叫等接听、通话中互相感知挂断） */
function api_call_status(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    call_expire_stale();
    $id = int_input('id');
    $row = call_row_for_user($id, $uid);
    if (!$row) {
        json_ok(['call' => null]);
    }
    json_ok(['call' => call_payload($row, $uid, $user)]);
}

/** POST /call/accept：被叫接听 */
function api_call_accept(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    call_require_enabled();
    $id = int_input('id');
    // 视频来电可以选「语音接听」：把通话类型降成语音，主叫端轮询到后也会切到语音界面并关摄像头
    $audioOnly = int_input('audio_only') === 1;
    $row = call_row_for_user($id, $uid);
    if (!$row || (int)$row['callee_id'] !== $uid) {
        json_fail('通话不存在', 404, 404);
    }
    call_expire_stale();
    $sql = $audioOnly
        ? "UPDATE calls SET status = 'active', started_at = NOW(), type = 1 WHERE id = ? AND status = 'ringing'"
        : "UPDATE calls SET status = 'active', started_at = NOW() WHERE id = ? AND status = 'ringing'";
    $upd = db()->prepare($sql);
    $upd->execute([$id]);
    $fresh = call_row($id);
    if (!$fresh || $upd->rowCount() === 0) {
        if ($fresh && (string)$fresh['status'] === 'active') {
            json_ok(call_payload($fresh, $uid, $user), '已接通');
        }
        json_fail('通话已结束');
    }
    json_ok(call_payload($fresh, $uid, $user), '已接通');
}

/** POST /call/decline：被叫拒接 */
function api_call_decline(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $id = int_input('id');
    $row = call_row_for_user($id, $uid);
    if (!$row || (int)$row['callee_id'] !== $uid) {
        json_fail('通话不存在', 404, 404);
    }
    $upd = db()->prepare("UPDATE calls SET status = 'declined', ended_at = NOW(), ended_by = ? WHERE id = ? AND status = 'ringing'");
    $upd->execute([$uid, $id]);
    if ($upd->rowCount() > 0) {
        call_log_message($row, 'declined', $uid, 0);
    }
    json_ok(['id' => $id, 'status' => 'declined'], '已拒绝');
}

/** POST /call/cancel：主叫取消拨号 / 通话中主动挂断 */
function api_call_cancel(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $id = int_input('id');
    $row = call_row_for_user($id, $uid);
    if (!$row) {
        json_fail('通话不存在', 404, 404);
    }
    $status = (string)$row['status'];
    if (!in_array($status, ['ringing', 'active'], true)) {
        json_ok(['id' => $id, 'status' => $status], '通话已结束');
    }
    $next = $status === 'ringing' && (int)$row['caller_id'] === $uid ? 'canceled' : 'ended';
    $duration = call_duration($row);
    $upd = db()->prepare("UPDATE calls SET status = ?, ended_at = NOW(), ended_by = ? WHERE id = ? AND status = ?");
    $upd->execute([$next, $uid, $id, $status]);
    if ($upd->rowCount() > 0) {
        call_log_message($row, $next, $uid, $next === 'ended' ? $duration : 0);
    }
    json_ok(['id' => $id, 'status' => $next, 'duration' => $duration], '已结束通话');
}

/** POST /call/end：任意一方挂断（与 cancel 行为一致，语义更明确） */
function api_call_end(): void
{
    api_call_cancel();
}

/** GET /call/history：我的通话记录 */
function api_call_history(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT * FROM calls WHERE caller_id = ? OR callee_id = ? ORDER BY id DESC LIMIT 40');
    $stmt->execute([$uid, $uid]);
    $list = [];
    foreach ($stmt->fetchAll() as $row) {
        $callerId = (int)$row['caller_id'];
        $peerId = $callerId === $uid ? (int)$row['callee_id'] : $callerId;
        $peerStmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $peerStmt->execute([$peerId]);
        $peer = $peerStmt->fetch() ?: null;
        $list[] = [
            'id' => (int)$row['id'],
            'type' => (int)$row['type'],
            'status' => (string)$row['status'],
            'outgoing' => $callerId === $uid,
            'peer' => user_brief($peer),
            'duration' => call_duration($row),
            'created_at' => $row['created_at'],
        ];
    }
    json_ok(['list' => $list]);
}

/** POST /call/voice：视频通话中切换为语音（双方都切，服务端把 type 改成 1） */
function api_call_voice(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    call_require_enabled();
    $id = int_input('id');
    $row = call_row_for_user($id, $uid);
    if (!$row) {
        json_fail('通话不存在', 404, 404);
    }
    call_expire_stale();
    $fresh = call_row($id);
    if (!$fresh || (string)$fresh['status'] !== 'active') {
        json_fail('通话已结束');
    }
    if ((int)$fresh['type'] !== 1) {
        db()->prepare("UPDATE calls SET type = 1 WHERE id = ? AND status = 'active'")->execute([$id]);
        $fresh = call_row($id);
    }
    json_ok(call_payload($fresh, $uid, $user), '已切换为语音通话');
}

/** GET /call/members：可发起通话的人（私信联系人 + 群聊最近发言人优先，其余活跃用户兜底；不含自己） */
function api_call_members(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare(
        'SELECT u.*,
                GREATEST(COALESCE(dm.last_mid, 0), COALESCE(g.last_mid, 0)) AS last_mid
         FROM users u
         LEFT JOIN (
             SELECT other_id, MAX(id) AS last_mid FROM (
                 SELECT id, IF(from_id = ?, to_id, from_id) AS other_id
                 FROM direct_messages WHERE from_id = ? OR to_id = ?
             ) d GROUP BY other_id
         ) dm ON dm.other_id = u.id
         LEFT JOIN (
             SELECT user_id, MAX(id) AS last_mid FROM messages WHERE user_id <> ? GROUP BY user_id
         ) g ON g.user_id = u.id
         WHERE u.status = 1 AND u.id <> ?
         ORDER BY (dm.last_mid IS NULL AND g.last_mid IS NULL) ASC, last_mid DESC, u.id DESC
         LIMIT 40'
    );
    $stmt->execute([$uid, $uid, $uid, $uid, $uid]);
    $list = [];
    foreach ($stmt->fetchAll() as $row) {
        $list[] = user_brief($row);
    }
    json_ok(['list' => $list]);
}
