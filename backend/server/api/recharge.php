<?php
/**
 * 回生点充值：套餐、下单、我的充值订单、到账入账
 * 已接入易支付：真实渠道由后台下发，回调入账见 api/pay.php。
 */

/**
 * 支付方式（key|名称|说明）
 * 接入易支付后以后台「支付设置」的渠道为准；未配置时退回人工通道。
 */
function recharge_methods(): array
{
    if (pay_ready()) {
        $channels = pay_channels();
        if ($channels) {
            return $channels;
        }
    }
    $defaults = [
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

/** 是否为网关渠道（manual 走人工，不下发收银台） */
function recharge_is_gateway_method(string $key): bool
{
    if ($key === '' || $key === 'manual') {
        return false;
    }
    return in_array($key, array_column(pay_channels(), 'key'), true);
}

function recharge_package_public(array $r): array
{
    $type = ($r['credit_type'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $coin = $type === 'coin' ? (int)$r['coin'] : 0;
    $bonus = $type === 'coin' ? (int)$r['bonus'] : 0;
    $price = number_format((float)$r['price'], 2, '.', '');
    return [
        'id' => (int)$r['id'],
        'title' => $r['title'],
        'credit_type' => $type,
        'coin' => $coin,
        'bonus' => $bonus,
        'total_coin' => $coin + $bonus,
        'balance_amount' => $type === 'balance' ? $price : '0.00',
        'price' => $price,
        'tag' => (string)$r['tag'],
        'hot' => (int)$r['hot'] === 1,
    ];
}

function recharge_order_public(array $r): array
{
    $labels = [0 => '待支付', 1 => '已到账', 2 => '已取消', 3 => '已退款'];
    $type = ($r['credit_type'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    return [
        'id' => (int)$r['id'],
        'order_no' => $r['order_no'],
        'package_id' => (int)$r['package_id'],
        'title' => $r['title'],
        'credit_type' => $type,
        'coin' => (int)$r['coin'],
        'bonus' => (int)$r['bonus'],
        'total_coin' => (int)$r['coin'] + (int)$r['bonus'],
        'balance_amount' => number_format((float)($r['balance_amount'] ?? 0), 2, '.', ''),
        'amount' => number_format((float)$r['amount'], 2, '.', ''),
        'pay_method' => $r['pay_method'],
        'pay_type' => (string)($r['pay_type'] ?? ''),
        'trade_no' => (string)($r['trade_no'] ?? ''),
        'pay_source' => (string)($r['pay_source'] ?? ''),
        'status' => (int)$r['status'],
        'status_text' => $labels[(int)$r['status']] ?? '待支付',
        'refund_status' => (int)($r['refund_status'] ?? 0),
        'refund_at' => $r['refund_at'] ?? null,
        'refund_reason' => (string)($r['refund_reason'] ?? ''),
        'remark' => (string)$r['remark'],
        'created_at' => $r['created_at'],
        'paid_at' => $r['paid_at'] ?: '',
    ];
}

/** 充值页配置：开关、比例、限额、支付方式与套餐列表 */
function api_recharge_config(): void
{
    $rows = db()->query('SELECT * FROM recharge_packages WHERE status = 1 ORDER BY sort ASC, id ASC')->fetchAll();
    $cfg = pay_config();
    json_ok([
        'enabled' => app_config('recharge_enabled', '1') === '1',
        'ratio' => max(1, (int)app_config('recharge_ratio', '5')),
        'min' => max(1, (int)app_config('recharge_min', '1')),
        'max' => max(1, (int)app_config('recharge_max', '2000')),
        'note' => app_config('recharge_note', ''),
        'auto_paid' => app_config('recharge_auto_paid', '0') === '1',
        'pay_enabled' => pay_ready(),
        'pay_expire_minutes' => $cfg['expire'],
        'exchange_enabled' => app_config('wallet_exchange_enabled', '1') === '1',
        'exchange_min' => max(0.01, (float)app_config('wallet_exchange_min', '1')),
        'methods' => recharge_methods(),
        'packages' => array_map('recharge_package_public', $rows),
    ]);
}

/** 下单：选套餐或自定义金额，返回待支付订单（网关渠道附带收银台地址） */
function api_recharge_create(): void
{
    $user = require_user();
    pay_guard($user);
    if (app_config('recharge_enabled', '1') !== '1') {
        json_fail('充值通道暂时关闭，请稍后再试');
    }
    pay_expire_orders();

    $methods = recharge_methods();
    $allowed = array_column($methods, 'key');
    $payMethod = trim((string)input('pay_method', $allowed[0] ?? 'manual'));
    if (!in_array($payMethod, $allowed, true)) {
        $payMethod = $allowed[0] ?? 'manual';
    }

    $packageId = int_input('package_id');
    $creditType = (string)input('credit_type', 'coin') === 'balance' ? 'balance' : 'coin';
    $title = '';
    $coin = 0;
    $bonus = 0;
    $amount = 0.0;
    $balanceAmount = 0.0;

    if ($packageId > 0) {
        $stmt = db()->prepare('SELECT * FROM recharge_packages WHERE id = ? AND status = 1 LIMIT 1');
        $stmt->execute([$packageId]);
        $package = $stmt->fetch();
        if (!$package) {
            json_fail('套餐不存在或已下架', 404, 404);
        }
        $title = (string)$package['title'];
        $creditType = ($package['credit_type'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
        $amount = (float)$package['price'];
        if ($creditType === 'balance') {
            $balanceAmount = round($amount, 2);
        } else {
            $coin = (int)$package['coin'];
            $bonus = (int)$package['bonus'];
        }
    } else {
        $amount = round((float)input('amount'), 2);
        $min = max(1, (int)app_config('recharge_min', '1'));
        $max = max($min, (int)app_config('recharge_max', '2000'));
        if ($amount < $min || $amount > $max) {
            json_fail('充值金额需在 ' . $min . ' - ' . $max . ' 元之间');
        }
        if ($creditType === 'balance') {
            $balanceAmount = $amount;
            $title = '余额充值 ' . number_format($amount, 2, '.', '') . ' 元';
        } else {
            $ratio = max(1, (int)app_config('recharge_ratio', '5'));
            $coin = (int)floor($amount * $ratio);
            if ($coin < 1) {
                json_fail('充值金额太小，请重新输入');
            }
            $title = '自定义充值 ' . number_format($amount, 2, '.', '') . ' 元';
        }
    }
    if ($amount <= 0 || ($creditType === 'coin' && $coin <= 0)) {
        json_fail('充值金额不正确');
    }

    $orderNo = 'R' . date('YmdHis') . str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT);
    db()->prepare(
        'INSERT INTO recharge_orders (order_no, user_id, package_id, title, credit_type, balance_amount, coin, bonus, amount, pay_method, pay_type, status, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,0,NOW())'
    )->execute([
        $orderNo, (int)$user['id'], $packageId, $title, $creditType, $balanceAmount,
        $coin, $bonus, $amount, $payMethod, $payMethod,
    ]);
    $orderId = (int)db()->lastInsertId();

    // 调试开关：接入真实通道后默认关闭（后台可临时打开排查）
    if (app_config('recharge_auto_paid', '0') === '1') {
        recharge_credit($orderId, 0, '自动到账（调试开关）', ['pay_source' => 'auto']);
    }

    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE id = ? LIMIT 1');
    $stmt->execute([$orderId]);
    $order = $stmt->fetch();

    $payUrl = '';
    if ((int)$order['status'] === 0 && recharge_is_gateway_method($payMethod)) {
        $payUrl = pay_public_base()
            . '/api/pay/submit?order_no=' . urlencode($orderNo)
            . '&t=' . pay_order_token($orderNo);
    }

    json_ok([
        'order' => recharge_order_public($order),
        'pay_url' => $payUrl,
    ], $payUrl !== '' ? '订单已创建，正在打开收银台' : '充值订单已创建');
}

function api_recharge_orders(): void
{
    $user = require_user();
    [$page, $per, $offset] = page_meta();
    pay_expire_orders();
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
    db()->prepare('UPDATE recharge_orders SET status = 2, remark = ? WHERE id = ? AND status = 0')
        ->execute(['用户取消', $id]);
    json_ok(null, '订单已取消');
}

/**
 * 订单到账：加回生点 + 写流水 + 通知用户
 * 幂等锚点：UPDATE ... WHERE status = 0，rowCount 为 0 视为已处理。
 * $extra 支持 pay_type / trade_no / notify_raw / pay_source（白名单）。
 */
function recharge_credit(int $orderId, int $adminId = 0, string $remark = '', array $extra = []): bool
{
    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE id = ? LIMIT 1');
    $stmt->execute([$orderId]);
    $order = $stmt->fetch();
    if (!$order || (int)$order['status'] !== 0) {
        return false;
    }

    $userId = (int)$order['user_id'];
    $isBalance = ($order['credit_type'] ?? 'coin') === 'balance';
    $total = (int)$order['coin'] + (int)$order['bonus'];
    $balanceAmount = round((float)($order['balance_amount'] ?? 0), 2);
    if ($isBalance && $balanceAmount <= 0) {
        $balanceAmount = round((float)$order['amount'], 2);
    }

    $noticeTitle = '';
    $noticeBody = '';

    try {
        db()->beginTransaction();

        $sets = ['status = 1', 'paid_at = NOW()', 'admin_id = ?', 'remark = ?'];
        $args = [$adminId, mb_substr($remark, 0, 200)];
        foreach (['pay_type', 'trade_no', 'pay_source'] as $key) {
            if (isset($extra[$key])) {
                $sets[] = '`' . $key . '` = ?';
                $args[] = mb_substr((string)$extra[$key], 0, 64);
            }
        }
        if (isset($extra['notify_raw'])) {
            $sets[] = 'notify_raw = ?';
            $args[] = (string)$extra['notify_raw'];
        }
        $args[] = $orderId;

        $upd = db()->prepare(
            'UPDATE recharge_orders SET ' . implode(', ', $sets) . ' WHERE id = ? AND status = 0'
        );
        $upd->execute($args);
        if ($upd->rowCount() < 1) {
            db()->rollBack();
            return false;
        }

        if ($isBalance) {
            // 余额充值：到账金额即实付金额，不加赠回生点
            $lock = db()->prepare('SELECT balance FROM users WHERE id = ? FOR UPDATE');
            $lock->execute([$userId]);
            $current = (float)($lock->fetch()['balance'] ?? 0);
            $next = round($current + $balanceAmount, 2);
            db()->prepare('UPDATE users SET balance = ? WHERE id = ?')->execute([$next, $userId]);
            db()->prepare(
                'INSERT INTO balance_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
            )->execute([
                $userId,
                'recharge',
                mb_substr('余额充值 ' . $order['order_no'] . ' +' . number_format($balanceAmount, 2), 0, 120),
                $balanceAmount,
                $next,
            ]);
            $noticeTitle = '余额到账 +￥' . number_format($balanceAmount, 2);
            $noticeBody = '订单 ' . $order['order_no'] . ' · ' . $order['title']
                . '，当前余额 ￥' . number_format($next, 2);
        } else {
            $lock = db()->prepare('SELECT coin, vip_level FROM users WHERE id = ? FOR UPDATE');
            $lock->execute([$userId]);
            $u = $lock->fetch();
            $vipLevel = (int)($u['vip_level'] ?? 0);
            $vipBonus = (int)round($total * vip_recharge_percent($vipLevel) / 100);
            $credit = $total + $vipBonus;

            db()->prepare('UPDATE users SET coin = coin + ? WHERE id = ?')->execute([$credit, $userId]);
            $balance = (int)($u['coin'] ?? 0) + $credit;

            db()->prepare(
                'INSERT INTO coin_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
            )->execute([
                $userId,
                'recharge',
                mb_substr('充值到账 ' . $order['order_no'] . ' +' . $credit . ($vipBonus > 0 ? '（VIP 加赠 +' . $vipBonus . '）' : ''), 0, 120),
                $credit,
                $balance,
            ]);
            $noticeTitle = '充值到账 +' . $credit . ' 回生点';
            $noticeBody = '订单 ' . $order['order_no'] . ' · ' . $order['title']
                . ($vipBonus > 0 ? '，VIP 加赠 +' . $vipBonus : '') . '，当前回生点 ' . $balance;
        }

        db()->prepare(
            'INSERT INTO notifications (user_id, actor_id, type, title, content, source_id, comment_id, order_id, is_read, created_at)
             VALUES (?,0,?,?,?,0,0,0,0,NOW())'
        )->execute([$userId, 'coin', mb_substr($noticeTitle, 0, 80), mb_substr($noticeBody, 0, 255)]);

        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('recharge credit fail #' . $orderId . ': ' . $ex->getMessage());
        return false;
    }

    return true;
}
