<?php
/**
 * 回生点商城
 */

function api_goods_list(): void
{
    $category = (string)input('category');
    $where = ['status = 1'];
    $params = [];
    if ($category !== '' && $category !== '全部') {
        $where[] = 'category = ?';
        $params[] = $category;
    }
    $stmt = db()->prepare('SELECT * FROM goods WHERE ' . implode(' AND ', $where) . ' ORDER BY price ASC, id ASC');
    $stmt->execute($params);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $type = ($r['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
        $list[] = [
            'id' => (int)$r['id'],
            'name' => $r['name'],
            'description' => $r['description'],
            'cover' => upload_url($r['cover']),
            'price' => $type === 'balance' ? 0 : (int)$r['price'],
            'price_currency' => $type,
            'price_balance' => number_format((float)($r['price_balance'] ?? 0), 2, '.', ''),
            'stock' => (int)$r['stock'],
            'category' => $r['category'],
        ];
    }
    $cats = db()->query('SELECT DISTINCT category FROM goods WHERE status = 1')->fetchAll(PDO::FETCH_COLUMN);
    json_ok(['list' => $list, 'categories' => array_values($cats)]);
}

function api_goods_buy(int $goodsId): void
{
    $user = require_user();
    pay_guard($user);
    $quantity = max(1, min(5, int_input('quantity', 1)));
    $stmt = db()->prepare('SELECT * FROM goods WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$goodsId]);
    $goods = $stmt->fetch();
    if (!$goods) {
        json_fail('商品不存在或已下架', 404, 404);
    }
    if ((int)$goods['stock'] < $quantity) {
        json_fail('库存不足');
    }

    $currency = ($goods['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $unitCoin = (int)$goods['price'];
    $unitBalance = round((float)($goods['price_balance'] ?? 0), 2);
    $unit = $currency === 'balance' ? $unitBalance : $unitCoin;
    if ($unit <= 0) {
        json_fail('商品价格异常，请联系管理员');
    }
    $amount = $currency === 'balance' ? round($unit * $quantity, 2) : $unit * $quantity;

    // 优惠券：按币种与适用范围校验，门槛按券前总额算
    $couponUserCouponId = int_input('coupon_id');
    $couponDiscount = 0.0;
    if ($couponUserCouponId > 0) {
        $applied = coupon_find_usable($couponUserCouponId, (int)$user['id'], 'goods', $currency, (float)$amount);
        if (!$applied) {
            json_fail('优惠券不可用：币种、适用范围或门槛不符');
        }
        $couponDiscount = round((float)$applied['discount'], 2);
        $amount = $currency === 'coin'
            ? max(0, (int)round($amount - $couponDiscount))
            : max(0, round($amount - $couponDiscount, 2));
    }

    $addressId = int_input('address_id');
    $address = '';
    $contact = '';
    if ($addressId > 0) {
        $addrStmt = db()->prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ? LIMIT 1');
        $addrStmt->execute([$addressId, (int)$user['id']]);
        $addr = $addrStmt->fetch();
        if (!$addr) {
            json_fail('收货地址不存在，请重新选择');
        }
        $address = trim($addr['province'] . $addr['city'] . $addr['district'] . $addr['detail']);
        $contact = trim($addr['name'] . ' ' . $addr['phone']);
    } else {
        $address = mb_substr((string)input('address'), 0, 200);
        $contact = mb_substr((string)input('contact'), 0, 50);
    }
    if ($address === '' || $contact === '') {
        json_fail('请填写收货信息');
    }

    $orderNo = date('YmdHis') . str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT);
    $orderId = 0;
    $leftCoin = (int)$user['coin'];
    $leftBalance = round((float)($user['balance'] ?? 0), 2);

    try {
        db()->beginTransaction();

        $lock = db()->prepare('SELECT coin, balance FROM users WHERE id = ? FOR UPDATE');
        $lock->execute([(int)$user['id']]);
        $me = $lock->fetch() ?: ['coin' => 0, 'balance' => 0];

        if ($currency === 'balance') {
            $leftBalance = round((float)$me['balance'], 2);
            if ($leftBalance + 0.001 < $amount) {
                db()->rollBack();
                json_fail('余额不足，还差 ￥' . number_format($amount - $leftBalance, 2));
            }
            $leftCoin = (int)$me['coin'];
        } else {
            $leftCoin = (int)$me['coin'];
            if ($leftCoin < $amount) {
                db()->rollBack();
                json_fail('回生点不足，当前 ' . $leftCoin);
            }
            $leftBalance = round((float)$me['balance'], 2);
        }

        $stock = db()->prepare('UPDATE goods SET stock = stock - ? WHERE id = ? AND stock >= ?');
        $stock->execute([$quantity, $goodsId, $quantity]);
        if ($stock->rowCount() < 1) {
            db()->rollBack();
            json_fail('库存不足');
        }

        db()->prepare(
            'INSERT INTO orders (order_no, user_id, goods_id, goods_name, cover, price, quantity, amount, price_currency, price_balance, amount_balance, coupon_id, coupon_discount, status, address, contact, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,NOW())'
        )->execute([
            $orderNo,
            (int)$user['id'],
            $goodsId,
            $goods['name'],
            $goods['cover'],
            $currency === 'balance' ? 0 : $unitCoin,
            $quantity,
            $currency === 'balance' ? 0 : $amount,
            $currency,
            $currency === 'balance' ? $unitBalance : 0,
            $currency === 'balance' ? $amount : 0,
            $couponUserCouponId,
            $couponDiscount,
            $address,
            $contact,
        ]);
        $orderId = (int)db()->lastInsertId();
        if ($couponUserCouponId > 0 && !coupon_consume($couponUserCouponId, 'goods', $orderId)) {
            db()->rollBack();
            json_fail('优惠券已被使用，请重新选择');
        }

        $logTitle = '兑换「' . body_preview((string)$goods['name'], 20) . '」x' . $quantity;
        if ($currency === 'balance') {
            $leftBalance = round($leftBalance - $amount, 2);
            db()->prepare('UPDATE users SET balance = ? WHERE id = ?')->execute([$leftBalance, (int)$user['id']]);
            // 流水与订单同一事务：写不进去就整单回滚，不会出现扣了钱没流水
            db()->prepare('INSERT INTO balance_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())')
                ->execute([(int)$user['id'], 'shop', mb_substr($logTitle, 0, 120), -$amount, $leftBalance]);
        } else {
            $leftCoin -= $amount;
            db()->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$leftCoin, (int)$user['id']]);
            db()->prepare('INSERT INTO coin_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())')
                ->execute([(int)$user['id'], 'shop', mb_substr($logTitle, 0, 120), -$amount, $leftCoin]);
        }

        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('goods buy fail: ' . $ex->getMessage());
        json_fail('兑换失败，请稍后再试', 500, 500);
    }

    notify(
        (int)$user['id'],
        'order',
        '兑换成功，等待发货',
        '订单 ' . $orderNo . ' · ' . body_preview((string)$goods['name'], 20) . ' x' . $quantity,
        0,
        0,
        0,
        $orderId
    );

    json_ok([
        'order_id' => $orderId,
        'order_no' => $orderNo,
        'amount' => $currency === 'balance' ? number_format($amount, 2, '.', '') : $amount,
        'currency' => $currency,
        'coupon_discount' => number_format($couponDiscount, 2, '.', ''),
        'coin' => $leftCoin,
        'balance' => number_format($leftBalance, 2, '.', ''),
    ], $couponDiscount > 0
        ? '兑换成功，优惠券抵扣 ' . ($currency === 'balance' ? '￥' . number_format($couponDiscount, 2) : (int)round($couponDiscount) . ' 回生点')
        : '兑换成功，订单已提交');
}

/** 订单统一的输出结构（列表与详情共用） */
function order_public(array $r): array
{
    $currency = ($r['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $unit = $currency === 'balance' ? (float)($r['price_balance'] ?? 0) : (int)$r['price'];
    $total = $currency === 'balance' ? (float)($r['amount_balance'] ?? 0) : (int)$r['amount'];
    return [
        'id' => (int)$r['id'],
        'order_no' => $r['order_no'],
        'goods_id' => (int)$r['goods_id'],
        'goods_name' => $r['goods_name'],
        'cover' => upload_url($r['cover']),
        'price' => $currency === 'balance' ? 0 : (int)$r['price'],
        'price_currency' => $currency,
        'price_balance' => number_format($currency === 'balance' ? $unit : 0, 2, '.', ''),
        'quantity' => (int)$r['quantity'],
        'amount' => $currency === 'balance' ? 0 : (int)$r['amount'],
        'amount_balance' => number_format($currency === 'balance' ? $total : 0, 2, '.', ''),
        'amount_text' => $currency === 'balance'
            ? '￥' . number_format($total, 2)
            : (int)$r['amount'] . ' 回生点',
        'status' => (int)$r['status'],
        'status_text' => ['待发货', '已发货', '已完成', '已取消'][(int)$r['status']] ?? '待发货',
        'address' => $r['address'],
        'contact' => $r['contact'],
        'express_company' => $r['express_company'] ?? '',
        'tracking_no' => $r['tracking_no'] ?? '',
        'created_at' => $r['created_at'],
    ];
}

function api_order_list(): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50');
    $stmt->execute([(int)$user['id']]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = order_public($r);
    }
    json_ok(['list' => $list]);
}

/** 订单详情：只能查看自己的订单 */
function api_order_detail(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, (int)$user['id']]);
    $order = $stmt->fetch();
    if (!$order) {
        json_fail('订单不存在或已被删除', 404, 404);
    }
    json_ok(['order' => order_public($order)]);
}

/** 客服配置：公开，未配置客服账号时退化为联系方式展示 */
function api_service_config(): void
{
    $serviceUserId = (int)app_config('service_user_id', '1');
    $serviceUser = null;
    if ($serviceUserId > 0) {
        $stmt = db()->prepare('SELECT id, username, nickname, avatar, bio, coin, heat, vip_level, level, exp FROM users WHERE id = ? AND status = 1 LIMIT 1');
        $stmt->execute([$serviceUserId]);
        $row = $stmt->fetch();
        if ($row) {
            $serviceUser = user_brief($row);
        } else {
            $serviceUserId = 0;
        }
    }
    json_ok([
        'title' => app_config('service_title', 'Echox 官方客服'),
        'desc' => app_config('service_desc', '下单、发货、物流与售后问题都可以联系我们'),
        'hours' => app_config('service_hours', ''),
        'qq' => app_config('service_qq', ''),
        'wechat' => app_config('service_wechat', ''),
        'link' => app_config('service_link', ''),
        'notice' => app_config('service_notice', '请选择需要咨询的订单，客服会按订单号为你处理'),
        'user_id' => $serviceUserId,
        'user' => $serviceUser,
    ]);
}

function api_goods_detail(int $id): void
{
    $stmt = db()->prepare('SELECT * FROM goods WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $r = $stmt->fetch();
    if (!$r) {
        json_fail('商品不存在', 404, 404);
    }
    $type = ($r['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    json_ok(['goods' => [
        'id' => (int)$r['id'],
        'name' => $r['name'],
        'description' => $r['description'],
        'cover' => upload_url($r['cover']),
        'price' => $type === 'balance' ? 0 : (int)$r['price'],
        'price_currency' => $type,
        'price_balance' => number_format((float)($r['price_balance'] ?? 0), 2, '.', ''),
        'stock' => (int)$r['stock'],
        'category' => $r['category'],
    ]]);
}
