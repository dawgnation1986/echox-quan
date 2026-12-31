<?php
/**
 * 社交：关注 / 私信 / 付费源码购买
 */

/** 取一个可用用户，不存在则 404 */
function social_user(int $id): array
{
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('用户不存在', 404, 404);
    }
    return $row;
}

function social_count(string $sql, array $params): int
{
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return (int)($stmt->fetch()['c'] ?? 0);
}

function api_user_profile(int $id): void
{
    $row = social_user($id);
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    $brief = user_brief($row);
    $brief['created_at'] = $row['created_at'];

    $stats = [
        'sources' => social_count('SELECT COUNT(*) AS c FROM sources WHERE user_id = ? AND status = 1', [$id]),
        'downloads' => social_count('SELECT COUNT(*) AS c FROM downloads WHERE user_id = ?', [$id]),
        'favorites' => social_count('SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?', [$id]),
        'heat' => (int)$row['heat'],
        'follows' => social_count('SELECT COUNT(*) AS c FROM follows WHERE user_id = ?', [$id]),
        'fans' => social_count('SELECT COUNT(*) AS c FROM follows WHERE target_id = ?', [$id]),
    ];

    $isFollowing = false;
    if ($viewerId > 0 && $viewerId !== $id) {
        $isFollowing = social_count('SELECT COUNT(*) AS c FROM follows WHERE user_id = ? AND target_id = ?', [$viewerId, $id]) > 0;
    }

    json_ok([
        'user' => $brief,
        'stats' => $stats,
        'is_following' => $isFollowing,
        'is_self' => $viewerId === $id,
    ]);
}

function api_user_search(): void
{
    $keyword = trim((string)input('keyword'));
    if ($keyword === '') {
        json_ok(['list' => []]);
    }
    $like = '%' . $keyword . '%';
    $id = ctype_digit($keyword) ? (int)$keyword : 0;
    $stmt = db()->prepare(
        'SELECT id, username, nickname, avatar, bio, coin, heat, vip_level, level, exp FROM users
         WHERE status = 1 AND (id = ? OR username LIKE ? OR nickname LIKE ?)
         ORDER BY heat DESC, id DESC LIMIT 20'
    );
    $stmt->execute([$id, $like, $like]);
    json_ok(['list' => array_map(fn($row) => user_brief($row), $stmt->fetchAll())]);
}

function api_user_follow(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    if ($uid === $id) {
        json_fail('不能关注自己');
    }
    social_user($id);

    $stmt = db()->prepare('INSERT IGNORE INTO follows (user_id, target_id, created_at) VALUES (?, ?, NOW())');
    $stmt->execute([$uid, $id]);
    if ($stmt->rowCount() > 0) {
        notify(
            $id,
            'follow',
            ($user['nickname'] ?: $user['username']) . ' 关注了你',
            '快去他的主页看看吧',
            0,
            0,
            $uid
        );
    }
    json_ok([
        'following' => true,
        'fans' => social_count('SELECT COUNT(*) AS c FROM follows WHERE target_id = ?', [$id]),
    ], '已关注');
}

function api_user_unfollow(int $id): void
{
    $user = require_user();
    db()->prepare('DELETE FROM follows WHERE user_id = ? AND target_id = ?')->execute([(int)$user['id'], $id]);
    json_ok([
        'following' => false,
        'fans' => social_count('SELECT COUNT(*) AS c FROM follows WHERE target_id = ?', [$id]),
    ], '已取消关注');
}

function api_user_follows(int $id): void
{
    social_user($id);
    [$page, $per, $offset] = page_meta();
    $type = (string)input('type', 'following');
    if ($type === 'friends') {
        // 我的朋友 = 互相关注
        $total = social_count(
            'SELECT COUNT(*) AS c FROM follows f1
             INNER JOIN follows f2 ON f2.user_id = f1.target_id AND f2.target_id = f1.user_id
             WHERE f1.user_id = ?',
            [$id]
        );
        $sql = 'SELECT u.* FROM follows f1
                INNER JOIN follows f2 ON f2.user_id = f1.target_id AND f2.target_id = f1.user_id
                INNER JOIN users u ON u.id = f1.target_id
                WHERE f1.user_id = ? AND u.status = 1
                ORDER BY f1.id DESC LIMIT ' . $offset . ',' . $per;
    } elseif ($type === 'fans') {
        $total = social_count('SELECT COUNT(*) AS c FROM follows WHERE target_id = ?', [$id]);
        $sql = 'SELECT u.* FROM follows f INNER JOIN users u ON u.id = f.user_id
                WHERE f.target_id = ? AND u.status = 1
                ORDER BY f.id DESC LIMIT ' . $offset . ',' . $per;
    } else {
        $total = social_count('SELECT COUNT(*) AS c FROM follows WHERE user_id = ?', [$id]);
        $sql = 'SELECT u.* FROM follows f INNER JOIN users u ON u.id = f.target_id
                WHERE f.user_id = ? AND u.status = 1
                ORDER BY f.id DESC LIMIT ' . $offset . ',' . $per;
    }
    $stmt = db()->prepare($sql);
    $stmt->execute([$id]);
    json_ok([
        'list' => array_map('user_brief', $stmt->fetchAll()),
        'total' => $total,
        'page' => $page,
        'per' => $per,
        'has_more' => $offset + $per < $total,
    ]);
}

function api_dm_conversations(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare(
        'SELECT m.id, m.content, m.red_packet_id, m.gift_id, m.type, m.created_at,
                u.id AS user_id, u.username AS user_username, u.nickname AS user_nickname,
                u.avatar AS user_avatar, u.bio AS user_bio, u.coin AS user_coin,
                u.heat AS user_heat, u.vip_level AS user_vip, u.level AS user_level, u.exp AS user_exp
         FROM direct_messages m
         INNER JOIN (
            SELECT MAX(id) AS mid FROM direct_messages
            WHERE (from_id = ? OR to_id = ?) AND type <> \'red_packet_tip\'
            GROUP BY IF(from_id = ?, to_id, from_id)
         ) t ON t.mid = m.id
         INNER JOIN users u ON u.id = IF(m.from_id = ?, m.to_id, m.from_id)
         ORDER BY m.id DESC LIMIT 50'
    );
    $stmt->execute([$uid, $uid, $uid, $uid]);
    $rows = $stmt->fetchAll();

    $unreadStmt = db()->prepare(
        "SELECT from_id, COUNT(*) AS c FROM direct_messages
         WHERE to_id = ? AND read_at IS NULL AND type <> 'red_packet_tip' GROUP BY from_id"
    );
    $unreadStmt->execute([$uid]);
    $unread = [];
    foreach ($unreadStmt->fetchAll() as $r) {
        $unread[(int)$r['from_id']] = (int)$r['c'];
    }

    $list = [];
    foreach ($rows as $r) {
        $otherId = (int)$r['user_id'];
        $list[] = [
            'user' => user_brief([
                'id' => $r['user_id'],
                'username' => $r['user_username'],
                'nickname' => $r['user_nickname'],
                'avatar' => $r['user_avatar'],
                'bio' => $r['user_bio'],
                'coin' => $r['user_coin'],
                'heat' => $r['user_heat'],
                'vip_level' => $r['user_vip'],
                'level' => $r['user_level'],
                'exp' => $r['user_exp'],
            ]),
            'last_message' => trim(((int)($r['red_packet_id'] ?? 0) > 0 ? '[红包] ' : '') . (($r['type'] ?? '') === 'gift' || (int)($r['gift_id'] ?? 0) > 0 ? '[礼物] ' : '') . (($r['type'] ?? '') === 'voice' ? '[语音] ' : '') . body_preview((string)$r['content'], 60)),
            'unread' => $unread[$otherId] ?? 0,
            'updated_at' => $r['created_at'],
        ];
    }
    json_ok(['list' => $list]);
}

function api_dm_messages(int $userId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $other = social_user($userId);
    $afterId = max(0, int_input('after_id'));

    db()->prepare("UPDATE direct_messages SET read_at = NOW() WHERE to_id = ? AND from_id = ? AND read_at IS NULL AND type <> 'red_packet_tip'")
        ->execute([$uid, $userId]);

    $stmt = db()->prepare(
        'SELECT * FROM direct_messages
         WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND id > ?
         ORDER BY id ASC LIMIT 200'
    );
    $stmt->execute([$uid, $userId, $userId, $uid, $afterId]);
    $rows = $stmt->fetchAll();
    $rpMap = red_packets_map(array_map(fn($r) => (int)($r['red_packet_id'] ?? 0), $rows), $uid);
    $giftMap = gifts_map(array_map(fn($r) => (int)($r['gift_id'] ?? 0), $rows), $uid);
    $list = [];
    foreach ($rows as $r) {
        $rpId = (int)($r['red_packet_id'] ?? 0);
        $giftId = (int)($r['gift_id'] ?? 0);
        $list[] = [
            'id' => (int)$r['id'],
            'from_id' => (int)$r['from_id'],
            'to_id' => (int)$r['to_id'],
            'content' => $r['content'],
            'type' => (string)($r['type'] ?? 'text'),
            'images' => content_images_public($r['images'] ?? null),
            'voice' => content_voice_public($r['voice'] ?? null),
            'created_at' => $r['created_at'],
            'read' => $r['read_at'] !== null,
            'red_packet_id' => $rpId,
            'red_packet' => $rpId > 0 ? ($rpMap[$rpId] ?? null) : null,
            'gift_id' => $giftId,
            'gift' => $giftId > 0 ? ($giftMap[$giftId] ?? null) : null,
        ];
    }
    json_ok(['list' => $list, 'user' => user_brief($other)]);
}

function api_dm_send(int $userId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    if ($uid === $userId) {
        json_fail('不能给自己发私信');
    }
    social_user($userId);
    $content = trim((string)input('content'));
    $images = content_images_normalize(input('images', []), 6);
    $voice = content_voice_normalize(input('voice'));
    if ($voice) {
        // 语音消息单独一条，不带文字和图片
        $content = '';
        $images = [];
    }
    if ($content === '' && !$images && !$voice) {
        json_fail('私信内容不能为空');
    }
    if (mb_strlen($content) > 500) {
        json_fail('私信最多 500 字');
    }
    db()->prepare('INSERT INTO direct_messages (from_id, to_id, content, images, voice, type, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())')
        ->execute([$uid, $userId, $content, content_images_store($images), content_voice_store($voice), $voice ? 'voice' : 'text']);
    $messageId = (int)db()->lastInsertId();
    // 对方是客服账号时，同步进客服会话（老版本 APP 的「联系客服」仍走私信）
    $preview = $voice ? '[语音]' : ($content !== '' ? $content : '[图片]');
    if (function_exists('service_bridge_dm')) {
        service_bridge_dm($uid, $userId, $preview, $voice);
    }
    notify(
        $userId,
        'message',
        ($user['nickname'] ?: $user['username']) . ' 给你发了私信',
        body_preview($preview, 40),
        0,
        0,
        $uid
    );
    ws_emit([$uid, $userId], ['type' => 'dm_update', 'a' => $uid, 'b' => $userId]);
    json_ok(['id' => $messageId], '已发送');
}

function api_purchase_list(): void
{
    $user = require_user();
    $stmt = db()->prepare(
        'SELECT o.id AS order_id, o.source_id, o.price, o.created_at, s.title, s.cover
         FROM source_orders o INNER JOIN sources s ON s.id = o.source_id
         WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 100'
    );
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = [
            'order_id' => (int)$r['order_id'],
            'source_id' => (int)$r['source_id'],
            'title' => $r['title'],
            'cover' => upload_url($r['cover']),
            'price' => (int)$r['price'],
            'created_at' => $r['created_at'],
        ];
    }
    $orderStmt = db()->prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50');
    $orderStmt->execute([(int)$user['id']]);
    $orders = [];
    foreach ($orderStmt->fetchAll() as $r) {
        $orders[] = order_public($r);
    }
    json_ok(['list' => $list, 'orders' => $orders]);
}

function api_source_buy(int $id): void
{
    $user = require_user();
    pay_guard($user);
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT * FROM sources WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $source = $stmt->fetch();
    if (!$source) {
        json_fail('源码不存在', 404, 404);
    }
    $currency = ($source['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $originCoin = (int)$source['price'];
    $originBalance = round((float)($source['price_balance'] ?? 0), 2);
    if (($currency === 'coin' && $originCoin <= 0) || ($currency === 'balance' && $originBalance <= 0)) {
        json_fail('该源码免费');
    }
    if ((int)$source['user_id'] === $uid) {
        json_fail('不能购买自己的源码');
    }

    $orderStmt = db()->prepare('SELECT id FROM source_orders WHERE user_id = ? AND source_id = ? LIMIT 1');
    $orderStmt->execute([$uid, $id]);
    $order = $orderStmt->fetch();
    if ($order) {
        $fresh = db()->prepare('SELECT coin, balance FROM users WHERE id = ? LIMIT 1');
        $fresh->execute([$uid]);
        $row = $fresh->fetch() ?: ['coin' => 0, 'balance' => 0];
        json_ok([
            'order_id' => (int)$order['id'],
            'coin' => (int)$row['coin'],
            'balance' => number_format((float)$row['balance'], 2, '.', ''),
            'purchased' => true,
        ], '你已购买过该源码');
    }

    $vipLevel = (int)vip_sync_level($uid)['level'];
    if ($currency === 'coin') {
        $discountPercent = vip_discount_percent($vipLevel);
        $price = $discountPercent > 0
            ? max(1, (int)floor($originCoin * (100 - $discountPercent) / 100))
            : $originCoin;
        $saved = $originCoin - $price;
    } else {
        $price = $originBalance;
        $saved = 0;
    }

    // 优惠券：按币种与适用范围校验，门槛按券前价格算
    $couponUserCouponId = int_input('coupon_id');
    $couponDiscount = 0.0;
    if ($couponUserCouponId > 0) {
        $applied = coupon_find_usable($couponUserCouponId, $uid, 'source', $currency, (float)$price);
        if (!$applied) {
            json_fail('优惠券不可用：币种、适用范围或门槛不符');
        }
        $couponDiscount = round((float)$applied['discount'], 2);
        $price = $currency === 'coin'
            ? max(0, (int)round($price - $couponDiscount))
            : max(0, round($price - $couponDiscount, 2));
    }

    // 平台抽成：后台开启才抽，比例 0~100；抽成后的金额才是作者到账
    $commissionRate = app_config('source_commission_enabled', '0') === '1'
        ? max(0, min(100, (float)app_config('source_commission_percent', '0')))
        : 0;
    $sellerId = (int)$source['user_id'];
    $sellerCoin = 0;
    $sellerBalance = 0.0;
    if ($currency === 'coin') {
        $sellerGot = (int)floor($price * (100 - $commissionRate) / 100);
    } else {
        $sellerGot = round($price * (100 - $commissionRate) / 100, 2);
    }

    $orderId = 0;
    $newCoin = 0;
    $newBalance = 0.0;
    db()->beginTransaction();
    try {
        $lock = db()->prepare('SELECT coin, balance FROM users WHERE id = ? FOR UPDATE');
        $lock->execute([$uid]);
        $row = $lock->fetch() ?: ['coin' => 0, 'balance' => 0];
        $coin = (int)$row['coin'];
        $balance = (float)$row['balance'];

        if ($currency === 'coin') {
            if ($coin < $price) {
                db()->rollBack();
                json_fail('回生点不足，还差 ' . ($price - $coin));
            }
            db()->prepare(
                'INSERT INTO source_orders (user_id, source_id, price, price_currency, price_balance, coupon_id, coupon_discount, status, created_at)
                 VALUES (?,?,?,?,0,?,?,1,NOW())'
            )->execute([$uid, $id, $price, 'coin', $couponUserCouponId, $couponDiscount]);
            $orderId = (int)db()->lastInsertId();
            if ($couponUserCouponId > 0 && !coupon_consume($couponUserCouponId, 'source', $orderId)) {
                db()->rollBack();
                json_fail('优惠券已被使用，请重新选择');
            }
            db()->prepare('UPDATE users SET coin = coin - ? WHERE id = ?')->execute([$price, $uid]);
            $newCoin = $coin - $price;
            $newBalance = $balance;
        } else {
            if ($balance + 0.001 < $price) {
                db()->rollBack();
                json_fail('余额不足，还差 ￥' . number_format($price - $balance, 2));
            }
            db()->prepare(
                'INSERT INTO source_orders (user_id, source_id, price, price_currency, price_balance, coupon_id, coupon_discount, status, created_at)
                 VALUES (?,?,0,?,?,?,?,1,NOW())'
            )->execute([$uid, $id, 'balance', $price, $couponUserCouponId, $couponDiscount]);
            $orderId = (int)db()->lastInsertId();
            if ($couponUserCouponId > 0 && !coupon_consume($couponUserCouponId, 'source', $orderId)) {
                db()->rollBack();
                json_fail('优惠券已被使用，请重新选择');
            }
            db()->prepare('UPDATE users SET balance = balance - ? WHERE id = ?')->execute([$price, $uid]);
            $newCoin = $coin;
            $newBalance = round($balance - $price, 2);
        }

        // 作者到账（同一事务里，买家扣款成功才给卖家加）
        $sl = db()->prepare('SELECT coin, balance FROM users WHERE id = ? FOR UPDATE');
        $sl->execute([$sellerId]);
        $srow = $sl->fetch() ?: ['coin' => 0, 'balance' => 0];
        if ($currency === 'coin') {
            $sellerCoin = (int)$srow['coin'] + $sellerGot;
            if ($sellerGot > 0) {
                db()->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$sellerCoin, $sellerId]);
            }
        } else {
            $sellerBalance = round((float)$srow['balance'] + $sellerGot, 2);
            if ($sellerGot > 0) {
                db()->prepare('UPDATE users SET balance = ? WHERE id = ?')->execute([$sellerGot > 0 ? $sellerBalance : (float)$srow['balance'], $sellerId]);
            }
        }
        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        error_log('source buy fail: ' . $ex->getMessage());
        json_fail('购买失败，请稍后再试', 500, 500);
    }

    $paidText = $currency === 'coin' ? $price . ' 回生点' : '￥' . number_format($price, 2);
    $incomeText = $currency === 'coin' ? $sellerGot . ' 回生点' : '￥' . number_format($sellerGot, 2);
    $commissionNote = $commissionRate > 0
        ? '（售价 ' . $paidText . '，平台抽成 ' . rtrim(rtrim(number_format($commissionRate, 2, '.', ''), '0'), '.') . '%）'
        : '';
    notify(
        (int)$source['user_id'],
        'order',
        '有用户购买了你的源码',
        '《' . body_preview((string)$source['title'], 30) . '》 你到账 +' . $incomeText . $commissionNote,
        $id,
        0,
        $uid
    );
    if ($currency === 'coin') {
        coin_log($uid, 'source_buy', '购买源码《' . body_preview((string)$source['title'], 24) . '》', -$price, $newCoin);
    } else {
        balance_log($uid, 'source_buy', '购买源码《' . body_preview((string)$source['title'], 24) . '》 ￥' . number_format($price, 2), -$price, $newBalance);
    }
    // 卖家流水：区分到账类型，带上抽成说明
    if ($sellerGot > 0) {
        $sellTitle = '源码售出《' . body_preview((string)$source['title'], 24) . '》' . $commissionNote;
        if ($currency === 'coin') {
            coin_log($sellerId, 'source_sell', $sellTitle, $sellerGot, $sellerCoin);
        } else {
            balance_log($sellerId, 'source_sell', $sellTitle, $sellerGot, $sellerBalance);
        }
    }

    $couponText = $currency === 'coin'
        ? (int)round($couponDiscount) . ' 回生点'
        : '￥' . number_format($couponDiscount, 2);
    $message = '购买成功，已解锁下载';
    if ($couponDiscount > 0) {
        $message = '购买成功，优惠券抵扣 ' . $couponText;
    } elseif ($saved > 0) {
        $message = '购买成功，VIP 立减 ' . $saved . ' 回生点';
    }

    json_ok([
        'order_id' => $orderId,
        'coin' => $newCoin,
        'balance' => number_format($newBalance, 2, '.', ''),
        'purchased' => true,
        'currency' => $currency,
        'price' => $currency === 'coin' ? $price : number_format($price, 2, '.', ''),
        'discount' => $saved,
        'coupon_discount' => number_format($couponDiscount, 2, '.', ''),
    ], $message);
}

/* ------------------------------------------------------------------ 语音上传 */

/** POST /upload/voice —— 聊天语音上传（字段 voice，≤10MB，m4a/webm/ogg/mp3/aac/wav/amr/3gp） */
function api_upload_voice(): void
{
    require_user();
    $file = $_FILES['voice'] ?? $_FILES['file'] ?? null;
    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_fail('请选择要上传的语音');
    }
    if ((int)($file['size'] ?? 0) <= 0) {
        json_fail('语音文件为空');
    }
    if ((int)($file['size'] ?? 0) > 10 * 1024 * 1024) {
        json_fail('语音不能超过 10MB');
    }
    $path = save_upload($file, 'voice', ['m4a', 'webm', 'ogg', 'mp3', 'aac', 'wav', 'amr', '3gp'], 10 * 1024 * 1024);
    json_ok(['path' => $path, 'url' => upload_url($path)], '上传成功');
}
