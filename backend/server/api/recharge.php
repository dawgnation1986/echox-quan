<?php
/**
 * 回生点充值：套餐、下单、我的充值订单
 * 支付通道未接入前，订单由后台「充值订单」确认到账后自动加回生点。
 */

/** 支付方式（key|名称|说明），后台可配置 */
function recharge_methods(): array
{
    $defaults = [
        ['key' => 'wechat', 'label' => '微信支付', 'desc' => '支付通道接入中，下单后由客服确认到账'],
        ['key' => 'alipay', 'label' => '支付宝', 'desc' => '支付通道接入中，下单后由客服确认到账'],
        ['key' => 'manual', 'label' => '客服协助', 'desc' => '联系客服人工充值，适合大额与对公'],
    ];
    $raw = trim(app_config('recharge_methods', ''));
    if ($raw === '') {
        return $defaults;
    }
    $list = [];
    foreach (preg_split('/\r\n|\r|\n/', $raw) as $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }
        $parts = array_map('trim', explode('|', $line));
        $key = preg_replace('/[^a-z0-9_]/i', '', $parts[0] ?? '');
        if ($key === '') {
            continue;
        }
        $list[] = [
            'key' => $key,
            'label' => mb_substr($parts[1] ?? $key, 0, 20),
            'desc' => mb_substr($parts[2] ?? '', 0, 80),
        ];
    }
    return $list ?: $defaults;
}

function recharge_package_public(array $r): array
{
    $coin = (int)$r['coin'];
    $bonus = (int)$r['bonus'];
    return [
        'id' => (int)$r['id'],
        'title' => $r['title'],
        'coin' => $coin,
        'bonus' => $bonus,
        'total_coin' => $coin + $bonus,
        'price' => number_format((float)$r['price'], 2, '.', ''),
        'tag' => (string)$r['tag'],
        'hot' => (int)$r['hot'] === 1,
    ];
}

function recharge_order_public(array $r): array
{
    $labels = [0 => '待支付', 1 => '已到账', 2 => '已取消'];
    return [
        'id' => (int)$r['id'],
        'order_no' => $r['order_no'],
        'package_id' => (int)$r['package_id'],
        'title' => $r['title'],
        'coin' => (int)$r['coin'],
        'bonus' => (int)$r['bonus'],
        'total_coin' => (int)$r['coin'] + (int)$r['bonus'],
        'amount' => number_format((float)$r['amount'], 2, '.', ''),
        'pay_method' => $r['pay_method'],
        'status' => (int)$r['status'],
        'status_text' => $labels[(int)$r['status']] ?? '待支付',
        'remark' => (string)$r['remark'],
        'created_at' => $r['created_at'],
        'paid_at' => $r['paid_at'] ?: '',
    ];
}

/** 充值页配置：开关、比例、限额、支付方式与套餐列表 */
function api_recharge_config(): void
{
    $rows = db()->query('SELECT * FROM recharge_packages WHERE status = 1 ORDER BY sort ASC, id ASC')->fetchAll();
    json_ok([
        'enabled' => app_config('recharge_enabled', '1') === '1',
        'ratio' => max(1, (int)app_config('recharge_ratio', '5')),
        'min' => max(1, (int)app_config('recharge_min', '1')),
        'max' => max(1, (int)app_config('recharge_max', '2000')),
        'note' => app_config('recharge_note', ''),
        'auto_paid' => app_config('recharge_auto_paid', '0') === '1',
        'methods' => recharge_methods(),
        'packages' => array_map('recharge_package_public', $rows),
    ]);
}

/** 下单：选套餐或自定义金额，返回待支付订单 */
function api_recharge_create(): void
{
    $user = require_user();
    if (app_config('recharge_enabled', '1') !== '1') {
        json_fail('充值通道暂时关闭，请稍后再试');
    }
    $methods = recharge_methods();
    $payMethod = trim((string)input('pay_method', 'wechat'));
    $allowed = array_column($methods, 'key');
    if (!in_array($payMethod, $allowed, true)) {
        $payMethod = $allowed[0] ?? 'wechat';
    }

    $packageId = int_input('package_id');
    $title = '';
    $coin = 0;
    $bonus = 0;
    $amount = 0.0;

    if ($packageId > 0) {
        $stmt = db()->prepare('SELECT * FROM recharge_packages WHERE id = ? AND status = 1 LIMIT 1');
        $stmt->execute([$packageId]);
        $package = $stmt->fetch();
        if (!$package) {
            json_fail('套餐不存在或已下架', 404, 404);
        }
        $title = (string)$package['title'];
        $coin = (int)$package['coin'];
        $bonus = (int)$package['bonus'];
        $amount = (float)$package['price'];
    } else {
        $amount = round((float)input('amount'), 2);
        $min = max(1, (int)app_config('recharge_min', '1'));
        $max = max($min, (int)app_config('recharge_max', '2000'));
        if ($amount < $min || $amount > $max) {
            json_fail('充值金额需在 ' . $min . ' - ' . $max . ' 元之间');
        }
        $ratio = max(1, (int)app_config('recharge_ratio', '5'));
        $coin = (int)floor($amount * $ratio);
        if ($coin < 1) {
            json_fail('充值金额太小，请重新输入');
        }
        $title = '自定义充值 ' . number_format($amount, 2, '.', '') . ' 元';
    }
    if ($amount <= 0 || $coin <= 0) {
        json_fail('充值金额不正确');
    }

    $orderNo = 'R' . date('YmdHis') . str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT);
    db()->prepare(
        'INSERT INTO recharge_orders (order_no, user_id, package_id, title, coin, bonus, amount, pay_method, status, created_at)
         VALUES (?,?,?,?,?,?,?,?,0,NOW())'
    )->execute([$orderNo, (int)$user['id'], $packageId, $title, $coin, $bonus, $amount, $payMethod]);
    $orderId = (int)db()->lastInsertId();

    // 未接入支付通道时可开启「自动到账」方便调试，正式环境请关闭
    if (app_config('recharge_auto_paid', '0') === '1') {
        recharge_credit($orderId, 0, '自动到账');
    }

    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE id = ? LIMIT 1');
    $stmt->execute([$orderId]);
    json_ok(['order' => recharge_order_public($stmt->fetch())], '充值订单已创建');
}

function api_recharge_orders(): void
{
    $user = require_user();
    [$page, $per, $offset] = page_meta();
    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE user_id = ? ORDER BY id DESC LIMIT ' . $offset . ',' . $per);
    $stmt->execute([(int)$user['id']]);
    $rows = $stmt->fetchAll();
    $totalStmt = db()->prepare('SELECT COUNT(*) AS c FROM recharge_orders WHERE user_id = ?');
    $totalStmt->execute([(int)$user['id']]);
    $total = (int)$totalStmt->fetch()['c'];
    json_ok([
        'list' => array_map('recharge_order_public', $rows),
        'total' => $total,
        'has_more' => $offset + count($rows) < $total,
        'coin' => (int)$user['coin'],
    ]);
}

function api_recharge_order(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, (int)$user['id']]);
    $order = $stmt->fetch();
    if (!$order) {
        json_fail('充值订单不存在', 404, 404);
    }
    json_ok(['order' => recharge_order_public($order)]);
}

function api_recharge_cancel(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, (int)$user['id']]);
    $order = $stmt->fetch();
    if (!$order) {
        json_fail('充值订单不存在', 404, 404);
    }
    if ((int)$order['status'] !== 0) {
        json_fail('该订单已处理，无法取消');
    }
    db()->prepare('UPDATE recharge_orders SET status = 2 WHERE id = ? AND status = 0')->execute([$id]);
    json_ok(null, '订单已取消');
}

/** 订单到账：加回生点 + 写流水 + 通知用户（后台确认与自动到账共用） */
function recharge_credit(int $orderId, int $adminId = 0, string $remark = ''): bool
{
    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE id = ? LIMIT 1');
    $stmt->execute([$orderId]);
    $order = $stmt->fetch();
    if (!$order || (int)$order['status'] !== 0) {
        return false;
    }
    $upd = db()->prepare('UPDATE recharge_orders SET status = 1, paid_at = NOW(), admin_id = ?, remark = ? WHERE id = ? AND status = 0');
    $upd->execute([$adminId, mb_substr($remark, 0, 200), $orderId]);
    if ($upd->rowCount() < 1) {
        return false;
    }
    $userId = (int)$order['user_id'];
    $total = (int)$order['coin'] + (int)$order['bonus'];
    $vipStmt = db()->prepare('SELECT vip_level FROM users WHERE id = ? LIMIT 1');
    $vipStmt->execute([$userId]);
    $vipLevel = (int)($vipStmt->fetch()['vip_level'] ?? 0);
    $vipBonus = (int)round($total * vip_recharge_percent($vipLevel) / 100);
    $credit = $total + $vipBonus;
    db()->prepare('UPDATE users SET coin = coin + ? WHERE id = ?')->execute([$credit, $userId]);
    $stmt = db()->prepare('SELECT coin FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $balance = (int)($stmt->fetch()['coin'] ?? 0);
    coin_log(
        $userId,
        'recharge',
        '充值到账 ' . $order['order_no'] . ' +' . $credit . ($vipBonus > 0 ? '（VIP 加赠 +' . $vipBonus . '）' : ''),
        $credit,
        $balance
    );
    notify(
        $userId,
        'coin',
        '充值到账 +' . $credit . ' 回生点',
        '订单 ' . $order['order_no'] . ' · ' . $order['title']
            . ($vipBonus > 0 ? '，VIP 加赠 +' . $vipBonus : '') . '，当前余额 ' . $balance,
        0,
        0,
        0
    );
    return true;
}
