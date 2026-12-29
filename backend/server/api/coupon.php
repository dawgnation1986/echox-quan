<?php
/**
 * 优惠券：积分券 / 余额券分开，源码与商城共用一套券池
 *
 * 券种（coupons.kind）：
 *   cash     立减，value = 减免额（与券币种同单位）
 *   discount 折扣，value = 折扣率（90 表示 9 折）
 * 适用范围（coupons.scope）：source / goods / all
 * 币种（coupons.currency）：coin / balance，决定这张券只能抵哪种钱
 */

function coupon_scope_text(string $scope): string
{
    return ['source' => '源码可用', 'goods' => '商城可用', 'all' => '源码与商城通用'][$scope] ?? '通用';
}

function coupon_currency_text(string $currency): string
{
    return $currency === 'balance' ? '余额券' : '积分券';
}

function coupon_public(array $c, array $uc = []): array
{
    $value = (float)$c['value'];
    return [
        'id' => (int)($uc['id'] ?? 0),
        'coupon_id' => (int)$c['id'],
        'title' => $c['title'],
        'scope' => $c['scope'],
        'scope_text' => coupon_scope_text((string)$c['scope']),
        'currency' => $c['currency'],
        'currency_text' => coupon_currency_text((string)$c['currency']),
        'kind' => $c['kind'],
        'value' => number_format($value, 2, '.', ''),
        'value_text' => $c['kind'] === 'discount'
            ? rtrim(rtrim(number_format($value / 10, 2, '.', ''), '0'), '.') . ' 折'
            : ($c['currency'] === 'balance' ? '减 ￥' . number_format($value, 2) : '减 ' . (int)$value . ' 点'),
        'min_amount' => number_format((float)$c['min_amount'], 2, '.', ''),
        'min_text' => (float)$c['min_amount'] > 0
            ? '满 ' . ($c['currency'] === 'balance' ? '￥' : '') . rtrim(rtrim(number_format((float)$c['min_amount'], 2, '.', ''), '0'), '.') . ' 可用'
            : '无门槛',
        'status' => (int)($uc['status'] ?? 0),
        'expire_at' => $uc['expire_at'] ?? ($c['end_at'] ?? null),
        'purchasable' => (int)($c['purchasable'] ?? 0) === 1,
        'price' => number_format((float)($c['price'] ?? 0), 2, '.', ''),
        'buy_currency' => $c['buy_currency'] ?? 'coin',
    ];
}

/** 计算这张券能抵多少（同币种单位），不适用返回 0 */
function coupon_discount_amount(array $c, float $base): float
{
    if ($base <= 0) {
        return 0.0;
    }
    if ((float)$c['min_amount'] > 0 && $base + 0.0001 < (float)$c['min_amount']) {
        return 0.0;
    }
    $value = (float)$c['value'];
    if ($c['kind'] === 'discount') {
        $rate = max(1, min(99, $value)) / 100;
        $discount = $base - $base * $rate;
    } else {
        $discount = min($value, $base);
    }
    return round(max(0, $discount), 2);
}

/**
 * 校验并取出可用券；$userCouponId 为 user_coupons.id
 * 返回 ['id','coupon','discount']，不可用返回 null
 */
function coupon_find_usable(int $userCouponId, int $userId, string $scope, string $currency, float $base): ?array
{
    if ($userCouponId <= 0) {
        return null;
    }
    $stmt = db()->prepare(
        'SELECT uc.id AS uc_id, uc.status AS uc_status, uc.expire_at AS uc_expire,
                c.id AS coupon_id, c.title, c.scope, c.currency, c.kind, c.value, c.min_amount, c.end_at
         FROM user_coupons uc INNER JOIN coupons c ON c.id = uc.coupon_id
         WHERE uc.id = ? AND uc.user_id = ? LIMIT 1'
    );
    $stmt->execute([$userCouponId, $userId]);
    $row = $stmt->fetch();
    if (!$row || (int)$row['uc_status'] !== 0) {
        return null;
    }
    if (!empty($row['uc_expire']) && strtotime((string)$row['uc_expire']) < time()) {
        return null;
    }
    if ((string)$row['currency'] !== $currency) {
        return null;
    }
    if ((string)$row['scope'] !== 'all' && (string)$row['scope'] !== $scope) {
        return null;
    }
    $discount = coupon_discount_amount($row, $base);
    if ($discount <= 0) {
        return null;
    }
    return ['id' => (int)$row['uc_id'], 'coupon' => $row, 'discount' => $discount];
}

/** 标记券已用（与订单同事务调用），抢不到（已被用）返回 false */
function coupon_consume(int $userCouponId, string $orderType, int $orderId): bool
{
    $stmt = db()->prepare(
        'UPDATE user_coupons SET status = 1, used_at = NOW(), order_type = ?, order_id = ?
         WHERE id = ? AND status = 0'
    );
    $stmt->execute([$orderType, $orderId, $userCouponId]);
    return $stmt->rowCount() > 0;
}

/** 发一张券到卡包，成功返回 user_coupons.id */
function coupon_issue(int $couponId, int $userId, string $source = 'admin'): ?int
{
    if ($couponId <= 0 || $userId <= 0) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM coupons WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$couponId]);
    $coupon = $stmt->fetch();
    if (!$coupon) {
        return null;
    }
    // 发行上限：条件更新，抢不到就是发完了
    $upd = db()->prepare('UPDATE coupons SET issued = issued + 1 WHERE id = ? AND (total = 0 OR issued < total)');
    $upd->execute([$couponId]);
    if ($upd->rowCount() < 1) {
        return null;
    }
    db()->prepare(
        'INSERT INTO user_coupons (user_id, coupon_id, status, source, expire_at, created_at) VALUES (?,?,0,?,?,NOW())'
    )->execute([$userId, $couponId, $source, $coupon['end_at'] ?: null]);
    return (int)db()->lastInsertId();
}

/** 卡包 + 可购买券 */
function api_coupon_list(): void
{
    $user = require_user();
    $uid = (int)$user['id'];

    $stmt = db()->prepare(
        'SELECT uc.id AS uc_id, uc.status AS uc_status, uc.expire_at AS uc_expire, uc.source AS uc_source,
                c.*
         FROM user_coupons uc INNER JOIN coupons c ON c.id = uc.coupon_id
         WHERE uc.user_id = ? ORDER BY uc.id DESC LIMIT 100'
    );
    $stmt->execute([$uid]);
    $mine = [];
    foreach ($stmt->fetchAll() as $r) {
        $expired = $r['uc_status'] === 0 && !empty($r['uc_expire']) && strtotime((string)$r['uc_expire']) < time();
        $item = coupon_public($r, [
            'id' => $r['uc_id'],
            'status' => $expired ? 2 : (int)$r['uc_status'],
            'expire_at' => $r['uc_expire'],
        ]);
        $item['source'] = $r['uc_source'];
        $mine[] = $item;
    }

    $shop = [];
    $rows = db()->query('SELECT * FROM coupons WHERE status = 1 AND purchasable = 1 ORDER BY id DESC LIMIT 30')->fetchAll();
    foreach ($rows as $r) {
        if ((int)$r['total'] > 0 && (int)$r['issued'] >= (int)$r['total']) {
            continue;
        }
        $owned = db()->prepare('SELECT COUNT(*) AS c FROM user_coupons WHERE user_id = ? AND coupon_id = ?');
        $owned->execute([$uid, (int)$r['id']]);
        if ((int)$owned->fetch()['c'] >= max(1, (int)$r['per_user'])) {
            continue;
        }
        $shop[] = coupon_public($r);
    }

    $fresh = db()->prepare('SELECT coin, balance FROM users WHERE id = ? LIMIT 1');
    $fresh->execute([$uid]);
    $wallet = $fresh->fetch() ?: ['coin' => 0, 'balance' => 0];

    json_ok([
        'list' => $mine,
        'usable' => count(array_filter($mine, fn($c) => (int)$c['status'] === 0)),
        'shop' => $shop,
        'coin' => (int)$wallet['coin'],
        'balance' => number_format((float)$wallet['balance'], 2, '.', ''),
    ]);
}

/** 购买优惠券（用券自己的 buy_currency 结算） */
function api_coupon_buy(): void
{
    $user = require_user();
    pay_guard($user);
    $uid = (int)$user['id'];
    $couponId = int_input('coupon_id');
    $stmt = db()->prepare('SELECT * FROM coupons WHERE id = ? AND status = 1 AND purchasable = 1 LIMIT 1');
    $stmt->execute([$couponId]);
    $coupon = $stmt->fetch();
    if (!$coupon) {
        json_fail('该优惠券不可购买或已下架', 404, 404);
    }
    $ownedStmt = db()->prepare('SELECT COUNT(*) AS c FROM user_coupons WHERE user_id = ? AND coupon_id = ?');
    $ownedStmt->execute([$uid, $couponId]);
    if ((int)$ownedStmt->fetch()['c'] >= max(1, (int)$coupon['per_user'])) {
        json_fail('已达该券的限领数量');
    }
    $price = round((float)$coupon['price'], 2);
    if ($price <= 0) {
        json_fail('该券无需购买，去卡包看看');
    }
    $currency = $coupon['buy_currency'] === 'balance' ? 'balance' : 'coin';
    $userCouponId = 0;

    try {
        db()->beginTransaction();
        $lock = db()->prepare('SELECT coin, balance FROM users WHERE id = ? FOR UPDATE');
        $lock->execute([$uid]);
        $me = $lock->fetch() ?: ['coin' => 0, 'balance' => 0];

        if ($currency === 'balance') {
            if ((float)$me['balance'] + 0.001 < $price) {
                db()->rollBack();
                json_fail('余额不足，还差 ￥' . number_format($price - (float)$me['balance'], 2));
            }
            db()->prepare('UPDATE users SET balance = balance - ? WHERE id = ?')->execute([$price, $uid]);
        } else {
            $cost = (int)ceil($price);
            if ((int)$me['coin'] < $cost) {
                db()->rollBack();
                json_fail('回生点不足，还差 ' . ($cost - (int)$me['coin']) . ' 点');
            }
            db()->prepare('UPDATE users SET coin = coin - ? WHERE id = ?')->execute([$cost, $uid]);
        }

        $userCouponId = coupon_issue($couponId, $uid, 'buy') ?: 0;
        if ($userCouponId <= 0) {
            db()->rollBack();
            json_fail('该券已发完');
        }
        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('coupon buy fail: ' . $ex->getMessage());
        json_fail('购买失败，请稍后再试', 500, 500);
    }

    $fresh = db()->prepare('SELECT coin, balance FROM users WHERE id = ? LIMIT 1');
    $fresh->execute([$uid]);
    $now = $fresh->fetch() ?: ['coin' => 0, 'balance' => 0];
    if ($currency === 'balance') {
        balance_log($uid, 'coupon_buy', '购买优惠券《' . $coupon['title'] . '》', -$price, (float)$now['balance']);
    } else {
        coin_log($uid, 'coupon_buy', '购买优惠券《' . $coupon['title'] . '》', -(int)ceil($price), (int)$now['coin']);
    }

    json_ok([
        'user_coupon_id' => $userCouponId,
        'coin' => (int)$now['coin'],
        'balance' => number_format((float)$now['balance'], 2, '.', ''),
    ], '购买成功，已放入卡包');
}
