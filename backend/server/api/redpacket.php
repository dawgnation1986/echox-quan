<?php
/**
 * 私信 / 群聊红包
 *
 * - 发红包从发件人现金余额扣款（balance_logs type=red_packet），写红包记录 + 一条消息（direct_messages 或 messages）
 * - 单个红包整包一人领取（先到先得）；领取入领取人余额（type=red_packet），通知发件人
 * - 24 小时没人领取，下次被点开时自动退回发件人余额（status=2）
 * - 领取用 red_packets 行锁 + red_packet_claims 唯一键双重防重
 */

const RED_PACKET_EXPIRE_HOURS = 24;
const RED_PACKET_MAX_AMOUNT = 200.0;

/** 昵称优先，没有昵称退回用户名 */
function red_packet_user_name($nickname, $username): string
{
    $n = trim((string)$nickname);
    return $n !== '' ? $n : trim((string)$username);
}

/** 红包给前端看的状态（金额只在本人已领取时返回，避免未拆先漏） */
function red_packet_public(array $row, int $viewerId): array
{
    $status = (int)($row['status'] ?? 0);
    $createdAt = strtotime((string)($row['created_at'] ?? '')) ?: 0;
    if ($status === 0 && $createdAt > 0 && $createdAt < time() - RED_PACKET_EXPIRE_HOURS * 3600) {
        $status = 2; // 列表先按已过期展示，真正退款在点开时做
    }
    $claimedBy = (int)($row['claimed_by'] ?? 0);
    $mine = $status === 1 && $claimedBy > 0 && $claimedBy === $viewerId;
    $rawCover = trim((string)($row['cover'] ?? 'default')) ?: 'default';
    $builtinCover = in_array($rawCover, ['default', 'gold', 'rose', 'ocean'], true);
    $out = [
        'id' => (int)$row['id'],
        'scene' => (string)($row['scene'] ?? 'dm'),
        'greeting' => (string)($row['greeting'] ?? ''),
        'cover' => $builtinCover ? $rawCover : 'custom',
        'status' => $status,
        'mine' => $mine,
        'is_sender' => (int)($row['from_id'] ?? 0) === $viewerId,
        'from_id' => (int)($row['from_id'] ?? 0),
        'from_name' => red_packet_user_name($row['from_nickname'] ?? '', $row['from_username'] ?? ''),
    ];
    if (!$builtinCover) {
        $out['cover_url'] = upload_url($rawCover);
    }
    if ($status === 1 && $claimedBy > 0) {
        $out['claimed_by'] = $claimedBy;
        $out['claimer_name'] = red_packet_user_name($row['claimer_nickname'] ?? '', $row['claimer_username'] ?? '');
    }
    if ($mine) {
        $amount = $row['claim_amount'] ?? $row['amount'] ?? 0;
        $out['amount'] = number_format((float)$amount, 2, '.', '');
    }
    return $out;
}

/** 批量取消息里关联的红包状态：id => public */
function red_packets_map(array $ids, int $viewerId): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) {
        return [];
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    try {
        $stmt = db()->prepare(
            'SELECT p.*, c.user_id AS claim_user_id, c.amount AS claim_amount,
                    fu.nickname AS from_nickname, fu.username AS from_username,
                    cu.nickname AS claimer_nickname, cu.username AS claimer_username
             FROM red_packets p
             LEFT JOIN red_packet_claims c ON c.packet_id = p.id
             LEFT JOIN users fu ON fu.id = p.from_id
             LEFT JOIN users cu ON cu.id = p.claimed_by
             WHERE p.id IN (' . $in . ')'
        );
        $stmt->execute($ids);
    } catch (Throwable $ex) {
        log_line('red_packets_map fail: ' . $ex->getMessage());
        return [];
    }
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $map[(int)$row['id']] = red_packet_public($row, $viewerId);
    }
    return $map;
}

/** 领取成功后写入一条居中提示消息：群聊进 messages，私信进 direct_messages（type=red_packet_tip） */
function red_packet_tip_insert(PDO $pdo, array $packet, int $claimerId): void
{
    $pid = (int)$packet['id'];
    if ((string)($packet['scene'] ?? 'dm') === 'dm') {
        // 私信提示直接标记已读，不占未读红点；聊天页按 type 渲染成居中胶囊
        $pdo->prepare(
            "INSERT INTO direct_messages (from_id, to_id, content, type, red_packet_id, read_at, created_at)
             VALUES (?,?,?,'red_packet_tip',?,NOW(),NOW())"
        )->execute([$claimerId, (int)$packet['from_id'], '', $pid]);
    } else {
        $pdo->prepare(
            "INSERT INTO messages (user_id, content, type, red_packet_id, created_at)
             VALUES (?,?,'red_packet_tip',?,NOW())"
        )->execute([$claimerId, '', $pid]);
    }
}

/** POST /redpackets —— 发红包：scene=dm 需 to_id；群聊发到社区群聊 */
function api_red_packet_create(): void
{
    $user = require_user();
    pay_guard($user);
    $uid = (int)$user['id'];
    $scene = (string)input('scene', 'group') === 'dm' ? 'dm' : 'group';
    $toId = $scene === 'dm' ? int_input('to_id') : 0;
    if ($scene === 'dm') {
        if ($toId <= 0) {
            json_fail('请选择收红包的人');
        }
        if ($toId === $uid) {
            json_fail('不能给自己发红包');
        }
        social_user($toId);
    }

    $rawAmount = trim((string)input('amount', ''));
    if (!preg_match('/^\d{1,3}(\.\d{1,2})?$/', $rawAmount)) {
        json_fail('红包金额格式不对，最多两位小数');
    }
    $amount = round((float)$rawAmount, 2);
    if ($amount < 0.01) {
        json_fail('红包金额不能少于 0.01 元');
    }
    if ($amount > RED_PACKET_MAX_AMOUNT) {
        json_fail('单个红包最多 ' . (int)RED_PACKET_MAX_AMOUNT . ' 元');
    }
    $greeting = trim((string)input('greeting', ''));
    if ($greeting === '') {
        $greeting = '恭喜发财，大吉大利';
    }
    if (mb_strlen($greeting, 'UTF-8') > 30) {
        json_fail('红包祝福语最多 30 字');
    }
    $coverRaw = trim((string)input('cover', 'default'));
    $cover = 'default';
    if (in_array($coverRaw, ['default', 'gold', 'rose', 'ocean'], true)) {
        $cover = $coverRaw;
    } elseif (preg_match('#^[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|gif|webp)$#i', $coverRaw)) {
        // 客户端上传的自定义封面：/upload/image 返回的 path（如 forum/2026...jpg）
        $cover = substr($coverRaw, 0, 200);
    }

    $pdo = db();
    $packetId = 0;
    $messageId = 0;
    $afterBalance = null;
    try {
        $pdo->beginTransaction();
        $afterBalance = balance_change($uid, -$amount, 'red_packet', '发红包：' . $greeting);
        if ($afterBalance === null) {
            $pdo->rollBack();
            json_fail('余额不足，请先充值');
        }
        $pdo->prepare(
            'INSERT INTO red_packets (scene, from_id, to_id, amount, greeting, cover, status, created_at)
             VALUES (?,?,?,?,?,?,0,NOW())'
        )->execute([$scene, $uid, $toId, number_format($amount, 2, '.', ''), $greeting, $cover]);
        $packetId = (int)$pdo->lastInsertId();

        if ($scene === 'dm') {
            $pdo->prepare(
                'INSERT INTO direct_messages (from_id, to_id, content, red_packet_id, created_at) VALUES (?,?,?,?,NOW())'
            )->execute([$uid, $toId, $greeting, $packetId]);
            $messageId = (int)$pdo->lastInsertId();
        } else {
            $pdo->prepare(
                'INSERT INTO messages (user_id, content, type, red_packet_id, created_at) VALUES (?,?,\'red_packet\',?,NOW())'
            )->execute([$uid, $greeting, $packetId]);
            $messageId = (int)$pdo->lastInsertId();
            $pdo->prepare('UPDATE users SET heat = heat + 1 WHERE id = ?')->execute([$uid]);
        }
        $pdo->commit();
    } catch (Throwable $ex) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        log_line('red_packet_create fail: ' . $ex->getMessage());
        json_fail('发红包失败，请稍后重试');
    }

    $senderName = $user['nickname'] ?: $user['username'];
    if ($scene === 'dm') {
        if (function_exists('service_bridge_dm')) {
            service_bridge_dm($uid, $toId, '[红包] ' . $greeting);
        }
        notify($toId, 'message', $senderName . ' 给你发了私信', '[红包] ' . $greeting, 0, 0, $uid, 0);
    }

    json_ok([
        'id' => $packetId,
        'message_id' => $messageId,
        'balance' => number_format((float)$afterBalance, 2, '.', ''),
    ], '红包已发出');
}

/** POST /redpackets/{id}/open —— 拆红包（自己发的不显示内容，领取过的人重复点返回已领金额） */
function api_red_packet_open(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $pdo = db();

    try {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM red_packets WHERE id = ? FOR UPDATE');
        $stmt->execute([$id]);
        $packet = $stmt->fetch();
        if (!$packet) {
            $pdo->rollBack();
            json_fail('红包不存在', 404, 404);
        }

        $status = (int)$packet['status'];
        if ($status === 1) {
            $claimStmt = $pdo->prepare('SELECT user_id, amount FROM red_packet_claims WHERE packet_id = ? LIMIT 1');
            $claimStmt->execute([$id]);
            $claim = $claimStmt->fetch();
            $pdo->commit();
            if ($claim && (int)$claim['user_id'] === $uid) {
                $packet['status'] = 1;
                $packet['claimed_by'] = $uid;
                $packet['claim_amount'] = $claim['amount'];
                $fresh = red_packets_map([$id], $uid)[$id] ?? red_packet_public($packet, $uid);
                json_ok(['already' => true, 'red_packet' => $fresh], '已领取过');
            }
            json_fail('手慢了，红包已被领完', 410, 410);
        }
        if ($status === 2) {
            $pdo->rollBack();
            json_fail('红包已过期', 410, 410);
        }
        if ((int)$packet['from_id'] === $uid) {
            $pdo->rollBack();
            json_fail('不能领取自己发的红包');
        }
        if ((string)$packet['scene'] === 'dm' && (int)$packet['to_id'] !== $uid) {
            $pdo->rollBack();
            json_fail('这个红包不是发给你的', 403, 403);
        }

        // 超过 24 小时没人领：退回发件人余额
        $createdAt = strtotime((string)$packet['created_at']) ?: time();
        if ($createdAt < time() - RED_PACKET_EXPIRE_HOURS * 3600) {
            $pdo->prepare('UPDATE red_packets SET status = 2, claimed_at = NOW() WHERE id = ?')->execute([(int)$packet['id']]);
            $refund = balance_change((int)$packet['from_id'], (float)$packet['amount'], 'red_packet_refund', '红包超时未领取退回：' . $packet['greeting']);
            if ($refund === null) {
                $pdo->rollBack();
                json_fail('红包已过期，退回失败，请稍后重试');
            }
            $pdo->commit();
            json_fail('红包已过期，金额已退回给发红包的人', 410, 410);
        }

        $amount = round((float)$packet['amount'], 2);
        $amountText = number_format($amount, 2, '.', '');
        $pdo->prepare('INSERT INTO red_packet_claims (packet_id, user_id, amount, created_at) VALUES (?,?,?,NOW())')
            ->execute([(int)$packet['id'], $uid, $amountText]);
        $upd = $pdo->prepare('UPDATE red_packets SET status = 1, claimed_by = ?, claimed_at = NOW() WHERE id = ? AND status = 0');
        $upd->execute([$uid, (int)$packet['id']]);
        if ($upd->rowCount() !== 1) {
            $pdo->rollBack();
            json_fail('手慢了，红包已被领完', 410, 410);
        }
        $newBalance = balance_change($uid, $amount, 'red_packet', '领取红包：' . $packet['greeting']);
        if ($newBalance === null) {
            $pdo->rollBack();
            json_fail('领取失败，请稍后重试');
        }
        red_packet_tip_insert($pdo, $packet, $uid);
        $pdo->commit();
    } catch (Throwable $ex) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        log_line('red_packet_open fail: ' . $ex->getMessage());
        json_fail('领取红包失败，请稍后重试');
    }

    $packet['status'] = 1;
    $packet['claimed_by'] = $uid;
    $packet['claim_amount'] = $amountText;
    $claimerName = $user['nickname'] ?: $user['username'];
    // 重新取一次带昵称的完整状态（气泡与领取提示都要用）
    $publicPacket = red_packets_map([(int)$packet['id']], $uid)[(int)$packet['id']] ?? red_packet_public($packet, $uid);
    notify(
        (int)$packet['from_id'],
        'red_packet',
        $claimerName . ' 领取了你的红包',
        '¥' . $amountText . ' · ' . $packet['greeting'],
        0,
        0,
        $uid,
        0
    );

    json_ok([
        'red_packet' => $publicPacket,
        'amount' => $amountText,
        'balance' => number_format((float)$newBalance, 2, '.', ''),
    ], '领取成功');
}
