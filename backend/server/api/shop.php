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
        $list[] = [
            'id' => (int)$r['id'],
            'name' => $r['name'],
            'description' => $r['description'],
            'cover' => upload_url($r['cover']),
            'price' => (int)$r['price'],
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
    $amount = (int)$goods['price'] * $quantity;
    if ((int)$user['coin'] < $amount) {
        json_fail('回生点不足，当前余额 ' . (int)$user['coin']);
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
    db()->prepare(
        'INSERT INTO orders (order_no, user_id, goods_id, goods_name, cover, price, quantity, amount, status, address, contact, created_at)
         VALUES (?,?,?,?,?,?,?,?,0,?,?,NOW())'
    )->execute([$orderNo, (int)$user['id'], $goodsId, $goods['name'], $goods['cover'], (int)$goods['price'], $quantity, $amount, $address, $contact]);
    $orderId = (int)db()->lastInsertId();
    db()->prepare('UPDATE goods SET stock = stock - ? WHERE id = ?')->execute([$quantity, $goodsId]);
    db()->prepare('UPDATE users SET coin = coin - ? WHERE id = ?')->execute([$amount, (int)$user['id']]);
    coin_log((int)$user['id'], 'shop', '兑换「' . body_preview((string)$goods['name'], 20) . '」x' . $quantity, -$amount, (int)$user['coin'] - $amount);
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
    json_ok(['order_id' => $orderId, 'order_no' => $orderNo, 'amount' => $amount], '兑换成功，订单已提交');
}

/** 订单统一的输出结构（列表与详情共用） */
function order_public(array $r): array
{
    return [
        'id' => (int)$r['id'],
        'order_no' => $r['order_no'],
        'goods_id' => (int)$r['goods_id'],
        'goods_name' => $r['goods_name'],
        'cover' => upload_url($r['cover']),
        'price' => (int)$r['price'],
        'quantity' => (int)$r['quantity'],
        'amount' => (int)$r['amount'],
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
        $stmt = db()->prepare('SELECT id, username, nickname, avatar, bio, coin, heat, vip_level FROM users WHERE id = ? AND status = 1 LIMIT 1');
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
    json_ok(['goods' => [
        'id' => (int)$r['id'],
        'name' => $r['name'],
        'description' => $r['description'],
        'cover' => upload_url($r['cover']),
        'price' => (int)$r['price'],
        'stock' => (int)$r['stock'],
        'category' => $r['category'],
    ]]);
}
