<?php
/**
 * 私信礼物
 *
 * - 礼物来自商城 goods：送出时扣赠送人钱（回生点 / 余额）并扣 1 件库存，写 gifts + 一条 direct_messages(type=gift)
 * - 收礼人填收货地址收下后生成商城订单（订单归收礼人，方便看物流），通知赠送人
 * - 24 小时未收下自动过期：退回赠送人的钱并还回库存（读详情 / 收下 / 列表展示时惰性触发）
 */

const GIFT_EXPIRE_HOURS = 24;

/** @return array{0:string,1:float|int,2:int,3:float} [币种, 单价(对应币种), 回生点价, 余额价] */
function gift_goods_price(array $goods): array
{
    $currency = ($goods['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $coin = (int)$goods['price'];
    $balance = round((float)($goods['price_balance'] ?? 0), 2);
    return [$currency, $currency === 'balance' ? $balance : $coin, $coin, $balance];
}

/** 礼物给前端看的状态（列表明细通用；地址与订单仅收礼人可见） */
function gift_public(array $row, int $viewerId): array
{
    $fromId = (int)($row['from_id'] ?? 0);
    $toId = (int)($row['to_id'] ?? 0);
    $isSender = $fromId === $viewerId;
    $isReceiver = $toId === $viewerId;
    $status = (int)($row['status'] ?? 0);
    $created = strtotime((string)($row['created_at'] ?? '')) ?: 0;
    if ($status === 0 && $created > 0 && $created < time() - GIFT_EXPIRE_HOURS * 3600) {
        $status = 2; // 列表先按已过期展示，真正退款在详情 / 收下时做
    }
    $out = [
        'id' => (int)$row['id'],
        'goods_id' => (int)$row['goods_id'],
        'goods_name' => (string)($row['goods_name'] ?? ''),
        'cover' => upload_url((string)($row['cover'] ?? '')),
        'description' => (string)($row['description'] ?? ''),
        'price' => (int)($row['price'] ?? 0),
        'price_currency' => (string)($row['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin',
        'price_balance' => number_format((float)($row['price_balance'] ?? 0), 2, '.', ''),
        'note' => (string)($row['note'] ?? ''),
        'status' => $status,
        'from_id' => $fromId,
        'to_id' => $toId,
        'from_name' => red_packet_user_name($row['from_nickname'] ?? '', $row['from_username'] ?? ''),
        'from_avatar' => upload_url((string)($row['from_avatar'] ?? '')),
        'to_name' => red_packet_user_name($row['to_nickname'] ?? '', $row['to_username'] ?? ''),
        'is_sender' => $isSender,
        'is_receiver' => $isReceiver,
        'created_at' => $row['created_at'] ?? '',
    ];
    if ($status === 1) {
        $out['claimed_at'] = $row['claimed_at'] ?? null;
        if ($isReceiver) {
            $out['order_id'] = (int)($row['order_id'] ?? 0);
            $out['address'] = (string)($row['address'] ?? '');
            $out['contact'] = (string)($row['contact'] ?? '');
        }
    }
    return $out;
}

/** 批量取礼物：id => public */
function gifts_map(array $ids, int $viewerId): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) {
        return [];
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    try {
        $stmt = db()->prepare(
            'SELECT g.*, fu.nickname AS from_nickname, fu.username AS from_username,
                    fu.avatar AS from_avatar,
                    tu.nickname AS to_nickname, tu.username AS to_username
             FROM gifts g
             LEFT JOIN users fu ON fu.id = g.from_id
             LEFT JOIN users tu ON tu.id = g.to_id
             WHERE g.id IN (' . $in . ')'
        );
        $stmt->execute($ids);
    } catch (Throwable $ex) {
        log_line('gifts_map fail: ' . $ex->getMessage());
        return [];
    }
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $map[(int)$row['id']] = gift_public($row, $viewerId);
    }
    return $map;
}

/** 过期退回：调用方已在事务内锁住 gifts 行并确认 status=0（退款 + 还库存） */
function gift_refund_locked(array $gift): void
{
    $fromId = (int)$gift['from_id'];
    $currency = (string)($gift['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $name = body_preview((string)$gift['goods_name'], 20);
    if ($currency === 'balance') {
        $amt = round((float)$gift['price_balance'], 2);
        if ($amt > 0) {
            balance_change($fromId, $amt, 'gift_refund', '礼物超时未收下退回：' . $name);
        }
    } else {
        $amt = (int)$gift['price'];
        if ($amt > 0) {
            $lock = db()->prepare('SELECT coin FROM users WHERE id = ? FOR UPDATE');
            $lock->execute([$fromId]);
            $coin = (int)($lock->fetch()['coin'] ?? 0);
            db()->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$coin + $amt, $fromId]);
            coin_log($fromId, 'gift_refund', '礼物超时未收下退回：' . $name, $amt, $coin + $amt);
        }
    }
    db()->prepare('UPDATE goods SET stock = stock + 1 WHERE id = ?')->execute([(int)$gift['goods_id']]);
}

/** POST /gifts —— 送礼物：从商城选一件礼物，扣赠送人钱并扣库存 */
function api_gift_send(): void
{
    $user = require_user();
    pay_guard($user);
    $uid = (int)$user['id'];
    $toId = int_input('to_id');
    $goodsId = int_input('goods_id');
    if ($toId <= 0) {
        json_fail('请选择收礼的人');
    }
    if ($toId === $uid) {
        json_fail('不能给自己送礼物');
    }
    $toStmt = db()->prepare('SELECT id, nickname, username FROM users WHERE id = ? LIMIT 1');
    $toStmt->execute([$toId]);
    if (!$toStmt->fetch()) {
        json_fail('收礼的人不存在', 404, 404);
    }

    $gStmt = db()->prepare('SELECT * FROM goods WHERE id = ? AND status = 1 LIMIT 1');
    $gStmt->execute([$goodsId]);
    $goods = $gStmt->fetch();
    if (!$goods) {
        json_fail('礼物不存在或已下架', 404, 404);
    }
    if ((int)$goods['stock'] < 1) {
        json_fail('这个礼物暂时没货了');
    }
    [$currency, $unit, $unitCoin, $unitBalance] = gift_goods_price($goods);
    if ($unit <= 0) {
        json_fail('商品价格异常，请联系管理员');
    }

    $note = trim((string)input('note', ''));
    if ($note === '') {
        $note = '送你一份心意';
    }
    if (mb_strlen($note, 'UTF-8') > 30) {
        json_fail('附言最多 30 字');
    }

    $giftId = 0;
    $messageId = 0;
    $leftCoin = (int)$user['coin'];
    try {
        db()->beginTransaction();
        $lock = db()->prepare('SELECT coin, balance FROM users WHERE id = ? FOR UPDATE');
        $lock->execute([$uid]);
        $me = $lock->fetch() ?: ['coin' => 0, 'balance' => 0];
        if ($currency === 'balance') {
            $bal = round((float)$me['balance'], 2);
            if ($bal + 0.001 < $unit) {
                db()->rollBack();
                json_fail('余额不足，还差 ￥' . number_format($unit - $bal, 2));
            }
            $leftCoin = (int)$me['coin'];
            $after = balance_change($uid, -$unit, 'gift', '送出礼物：' . body_preview((string)$goods['name'], 20));
            if ($after === null) {
                db()->rollBack();
                json_fail('余额不足');
            }
        } else {
            $leftCoin = (int)$me['coin'];
            if ($leftCoin < $unit) {
                db()->rollBack();
                json_fail('回生点不足，当前 ' . $leftCoin);
            }
            db()->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$leftCoin - $unit, $uid]);
            $leftCoin -= $unit;
        }
        $stock = db()->prepare('UPDATE goods SET stock = stock - 1 WHERE id = ? AND stock >= 1');
        $stock->execute([$goodsId]);
        if ($stock->rowCount() < 1) {
            db()->rollBack();
            json_fail('这个礼物暂时没货了');
        }
        db()->prepare(
            'INSERT INTO gifts (from_id, to_id, goods_id, goods_name, cover, description, price, price_currency, price_balance, note, status, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,0,NOW())'
        )->execute([
            $uid, $toId, $goodsId, $goods['name'], $goods['cover'], $goods['description'],
            $currency === 'balance' ? 0 : (int)$unitCoin,
            $currency,
            $currency === 'balance' ? $unitBalance : 0,
            $note,
        ]);
        $giftId = (int)db()->lastInsertId();
        db()->prepare(
            "INSERT INTO direct_messages (from_id, to_id, content, type, gift_id, created_at) VALUES (?,?,?,'gift',?,NOW())"
        )->execute([$uid, $toId, $note, $giftId]);
        $messageId = (int)db()->lastInsertId();
        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('gift send fail: ' . $ex->getMessage());
        json_fail('送礼失败，请稍后重试', 500, 500);
    }

    if ($currency === 'coin') {
        coin_log($uid, 'gift', '送出礼物：' . body_preview((string)$goods['name'], 20), -(int)$unit, $leftCoin);
    }
    $senderName = $user['nickname'] ?: $user['username'];
    notify($toId, 'gift', $senderName . ' 送你一份礼物', body_preview($goods['name'] . ' · ' . $note, 60), $giftId, 0, $uid, 0);

    json_ok([
        'gift_id' => $giftId,
        'message_id' => $messageId,
        'coin' => $leftCoin,
    ], '礼物已送出');
}

/** GET /gifts/{id} —— 礼物详情（双方可见；过期时顺手退回） */
function api_gift_detail(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT * FROM gifts WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $gift = $stmt->fetch();
    if (!$gift) {
        json_fail('礼物不存在', 404, 404);
    }
    if ((int)$gift['from_id'] !== $uid && (int)$gift['to_id'] !== $uid) {
        json_fail('这个礼物不是给你的', 403, 403);
    }
    if ((int)$gift['status'] === 0) {
        $created = strtotime((string)$gift['created_at']) ?: 0;
        if ($created < time() - GIFT_EXPIRE_HOURS * 3600) {
            try {
                db()->beginTransaction();
                $lk = db()->prepare('SELECT * FROM gifts WHERE id = ? FOR UPDATE');
                $lk->execute([$id]);
                $locked = $lk->fetch();
                if ($locked && (int)$locked['status'] === 0) {
                    db()->prepare('UPDATE gifts SET status = 2, claimed_at = NOW() WHERE id = ?')->execute([$id]);
                    gift_refund_locked($locked);
                }
                db()->commit();
            } catch (Throwable $ex) {
                if (db()->inTransaction()) {
                    db()->rollBack();
                }
                log_line('gift expire fail: ' . $ex->getMessage());
            }
        }
    }
    $map = gifts_map([$id], $uid);
    json_ok(['gift' => $map[$id] ?? gift_public($gift, $uid)]);
}

/** POST /gifts/{id}/claim —— 收下礼物：必须选收礼人自己的收货地址，生成商城订单 */
function api_gift_claim(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $addressId = int_input('address_id');
    $orderId = 0;
    $orderNo = '';
    $fromId = 0;
    $pdo = db();
    try {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM gifts WHERE id = ? FOR UPDATE');
        $stmt->execute([$id]);
        $gift = $stmt->fetch();
        if (!$gift) {
            $pdo->rollBack();
            json_fail('礼物不存在', 404, 404);
        }
        $status = (int)$gift['status'];
        $fromId = (int)$gift['from_id'];
        if ($status === 1) {
            if ((int)$gift['to_id'] !== $uid) {
                $pdo->rollBack();
                json_fail($fromId === $uid ? '对方已收下这个礼物' : '这个礼物已被别人收下', 410, 410);
            }
            $pdo->commit();
            $map = gifts_map([$id], $uid);
            json_ok(['already' => true, 'gift' => $map[$id] ?? gift_public($gift, $uid)], '礼物已收下');
        }
        if ($status === 2) {
            $pdo->rollBack();
            json_fail('礼物已过期', 410, 410);
        }
        if ($fromId === $uid) {
            $pdo->rollBack();
            json_fail('不能收下自己送的礼物');
        }
        if ((int)$gift['to_id'] !== $uid) {
            $pdo->rollBack();
            json_fail('这个礼物不是送给你的', 403, 403);
        }
        $created = strtotime((string)$gift['created_at']) ?: time();
        if ($created < time() - GIFT_EXPIRE_HOURS * 3600) {
            $pdo->prepare('UPDATE gifts SET status = 2, claimed_at = NOW() WHERE id = ?')->execute([$id]);
            gift_refund_locked($gift);
            $pdo->commit();
            json_fail('礼物已过期，已退回给赠送人', 410, 410);
        }
        $aStmt = $pdo->prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ? LIMIT 1');
        $aStmt->execute([$addressId, $uid]);
        $addr = $aStmt->fetch();
        if (!$addr) {
            $pdo->rollBack();
            json_fail('请选择收货地址');
        }
        $address = trim($addr['province'] . $addr['city'] . $addr['district'] . $addr['detail']);
        $contact = trim($addr['name'] . ' ' . $addr['phone']);
        $currency = (string)($gift['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
        $orderNo = date('YmdHis') . str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT);
        $pdo->prepare(
            'INSERT INTO orders (order_no, user_id, goods_id, goods_name, cover, price, quantity, amount, price_currency, price_balance, amount_balance, coupon_id, coupon_discount, status, address, contact, created_at)
             VALUES (?,?,?,?,?,?,1,?,?,?,?,0,0,0,?,?,NOW())'
        )->execute([
            $orderNo,
            $uid,
            (int)$gift['goods_id'],
            $gift['goods_name'],
            $gift['cover'],
            $currency === 'balance' ? 0 : (int)$gift['price'],
            $currency === 'balance' ? 0 : (int)$gift['price'],
            $currency,
            $currency === 'balance' ? round((float)$gift['price_balance'], 2) : 0,
            $currency === 'balance' ? round((float)$gift['price_balance'], 2) : 0,
            $address,
            $contact,
        ]);
        $orderId = (int)$pdo->lastInsertId();
        $pdo->prepare('UPDATE gifts SET status = 1, claimed_at = NOW(), address = ?, contact = ?, order_id = ? WHERE id = ?')
            ->execute([$address, $contact, $orderId, $id]);
        $pdo->commit();
    } catch (Throwable $ex) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        log_line('gift claim fail: ' . $ex->getMessage());
        json_fail('收下礼物失败，请稍后重试', 500, 500);
    }

    $receiverName = $user['nickname'] ?: $user['username'];
    notify($fromId, 'gift', $receiverName . ' 收下了你的礼物', body_preview((string)$gift['goods_name'], 50), $id, 0, $uid, $orderId);
    $map = gifts_map([$id], $uid);
    json_ok([
        'already' => false,
        'gift' => $map[$id] ?? gift_public($gift, $uid),
        'order_id' => $orderId,
        'order_no' => $orderNo,
    ], '礼物已收下');
}
