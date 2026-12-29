<?php
/**
 * 钱包：现金余额 + 回生点兑换
 *
 * 两套账分开记：
 *   users.balance 现金余额（元） → balance_logs
 *   users.coin    回生点        → coin_logs
 * 充值的到账类型由套餐/订单的 credit_type 决定；余额可按比例兑换成回生点。
 */

function balance_log(int $userId, string $type, string $title, float $amount, float $balance): void
{
    try {
        db()->prepare(
            'INSERT INTO balance_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
        )->execute([$userId, mb_substr($type, 0, 20), mb_substr($title, 0, 120), $amount, $balance]);
    } catch (Throwable $ex) {
        log_line('balance_log fail: ' . $ex->getMessage());
    }
}

/**
 * 余额变动（正数入账，负数扣减），返回变动后的余额；扣减不足返回 null。
 * 外面已经开了事务就直接跟着走，不再自己 begin —— 嵌套事务会直接抛异常，
 * 活动抽奖里就是这么把余额奖品吞掉的。
 */
function balance_change(int $userId, float $delta, string $type, string $title): ?float
{
    $delta = round($delta, 2);
    if ($userId <= 0 || abs($delta) < 0.001) {
        return null;
    }
    $own = !db()->inTransaction();
    try {
        if ($own) {
            db()->beginTransaction();
        }
        $stmt = db()->prepare('SELECT balance FROM users WHERE id = ? FOR UPDATE');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if (!$row) {
            if ($own) {
                db()->rollBack();
            }
            return null;
        }
        $current = (float)$row['balance'];
        $next = round($current + $delta, 2);
        if ($next < 0) {
            if ($own) {
                db()->rollBack();
            }
            return null;
        }
        db()->prepare('UPDATE users SET balance = ? WHERE id = ?')->execute([$next, $userId]);
        if ($own) {
            db()->commit();
        }
    } catch (Throwable $ex) {
        if ($own && db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('balance_change fail: ' . $ex->getMessage());
        return null;
    }
    balance_log($userId, $type, $title, $delta, $next);
    return $next;
}

/** 兑换比例：1 元 → 多少回生点（后台「充值套餐」可单独调，留空退回充值比例） */
function wallet_ratio(): int
{
    $own = (int)app_config('wallet_exchange_ratio', '0');
    return $own > 0 ? $own : max(1, (int)app_config('recharge_ratio', '5'));
}

/** 钱包总览：余额、回生点、兑换配置与双份流水 */
function api_wallet(): void
{
    $user = require_user();
    $uid = (int)$user['id'];

    $fresh = db()->prepare('SELECT coin, balance FROM users WHERE id = ? LIMIT 1');
    $fresh->execute([$uid]);
    $row = $fresh->fetch() ?: ['coin' => 0, 'balance' => 0];

    $balanceLogs = [];
    $stmt = db()->prepare('SELECT * FROM balance_logs WHERE user_id = ? ORDER BY id DESC LIMIT 30');
    $stmt->execute([$uid]);
    foreach ($stmt->fetchAll() as $r) {
        $balanceLogs[] = [
            'id' => (int)$r['id'],
            'type' => $r['type'],
            'title' => $r['title'],
            'amount' => number_format((float)$r['amount'], 2, '.', ''),
            'balance' => number_format((float)$r['balance'], 2, '.', ''),
            'created_at' => $r['created_at'],
        ];
    }

    $coinLogs = [];
    $stmt = db()->prepare('SELECT * FROM coin_logs WHERE user_id = ? ORDER BY id DESC LIMIT 30');
    $stmt->execute([$uid]);
    foreach ($stmt->fetchAll() as $r) {
        $coinLogs[] = [
            'id' => (int)$r['id'],
            'type' => $r['type'],
            'title' => $r['title'],
            'amount' => (int)$r['amount'],
            'balance' => (int)$r['balance'],
            'created_at' => $r['created_at'],
        ];
    }

    $sum = db()->prepare(
        'SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) AS income,
                COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END),0) AS outcome
         FROM balance_logs WHERE user_id = ?'
    );
    $sum->execute([$uid]);
    $agg = $sum->fetch() ?: ['income' => 0, 'outcome' => 0];

    $vipLevel = (int)($user['vip_level'] ?? 0);
    $ratio = wallet_ratio();

    json_ok([
        'balance' => number_format((float)$row['balance'], 2, '.', ''),
        'coin' => (int)$row['coin'],
        'ratio' => $ratio,
        'vip_bonus_percent' => vip_recharge_percent($vipLevel),
        'exchange_enabled' => app_config('wallet_exchange_enabled', '1') === '1',
        'exchange_min' => max(0.01, (float)app_config('wallet_exchange_min', '1')),
        'balance_income' => number_format((float)$agg['income'], 2, '.', ''),
        'balance_outcome' => number_format((float)$agg['outcome'], 2, '.', ''),
        'balance_logs' => $balanceLogs,
        'coin_logs' => $coinLogs,
    ]);
}

/** 余额兑换回生点：扣余额、加点、双流水、通知 */
function api_wallet_exchange(): void
{
    $user = require_user();
    pay_guard($user);
    if (app_config('wallet_exchange_enabled', '1') !== '1') {
        json_fail('兑换通道暂时关闭');
    }
    $uid = (int)$user['id'];
    $amount = round((float)input('amount'), 2);
    $min = max(0.01, (float)app_config('wallet_exchange_min', '1'));
    if ($amount < $min) {
        json_fail('单次兑换不少于 ' . number_format($min, 2) . ' 元');
    }
    $ratio = wallet_ratio();
    $base = (int)floor($amount * $ratio);
    if ($base < 1) {
        json_fail('兑换金额太小，至少能换 1 回生点');
    }

    $coins = 0;
    $balance = 0.0;
    try {
        db()->beginTransaction();
        $stmt = db()->prepare('SELECT coin, balance, vip_level FROM users WHERE id = ? FOR UPDATE');
        $stmt->execute([$uid]);
        $row = $stmt->fetch();
        if (!$row) {
            db()->rollBack();
            json_fail('账号不存在', 404, 404);
        }
        $current = (float)$row['balance'];
        if ($current + 0.001 < $amount) {
            db()->rollBack();
            json_fail('余额不足，当前 ￥' . number_format($current, 2));
        }
        $vipBonus = (int)round($base * vip_recharge_percent((int)$row['vip_level']) / 100);
        $coins = $base + $vipBonus;
        $balance = round($current - $amount, 2);
        $coinBalance = (int)$row['coin'] + $coins;

        db()->prepare('UPDATE users SET balance = ?, coin = ? WHERE id = ?')
            ->execute([$balance, $coinBalance, $uid]);
        db()->prepare(
            'INSERT INTO coin_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
        )->execute([
            $uid,
            'exchange',
            mb_substr('余额兑换 ' . number_format($amount, 2) . ' 元 → ' . $coins . ' 回生点'
                . ($vipBonus > 0 ? '（VIP 加赠 +' . $vipBonus . '）' : ''), 0, 120),
            $coins,
            $coinBalance,
        ]);
        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('wallet exchange fail: ' . $ex->getMessage());
        json_fail('兑换失败，请稍后再试', 500, 500);
    }

    balance_log($uid, 'exchange', '兑换回生点 ' . number_format($amount, 2) . ' 元 → ' . $coins . ' 点', -$amount, $balance);
    notify(
        $uid,
        'coin',
        '兑换成功 +' . $coins . ' 回生点',
        '余额 -￥' . number_format($amount, 2) . '，当前余额 ￥' . number_format($balance, 2),
        0,
        0,
        0
    );

    json_ok([
        'balance' => number_format($balance, 2, '.', ''),
        'coin' => $coins,
    ], '兑换成功，回生点 +' . $coins);
}
