<?php
/**
 * VIP 成长体系
 * 成长值 = 累计登录 30% + 累计充值 70%
 * 登录满 180 天拿满 300 分，充值满 1000 元拿满 700 分，合计 1000 分。
 */

/** 登录维度满分天数 */
const VIP_LOGIN_DAYS_FULL = 180;
/** 充值维度满分金额（元） */
const VIP_RECHARGE_AMOUNT_FULL = 1000;
/** 各等级所需成长值（下标即等级，0 为普通用户） */
const VIP_GROWTH_THRESHOLDS = [0, 20, 60, 120, 200, 300, 420, 560, 700, 850];

/** 记录当天登录（同一天只记一次） */
function vip_mark_login(int $userId): void
{
    if ($userId <= 0) {
        return;
    }
    $stmt = db()->prepare('INSERT IGNORE INTO login_days (user_id, day, created_at) VALUES (?, ?, NOW())');
    $stmt->execute([$userId, date('Y-m-d')]);
}

/** 累计登录天数 */
function vip_login_days(int $userId): int
{
    $stmt = db()->prepare('SELECT COUNT(*) AS c FROM login_days WHERE user_id = ?');
    $stmt->execute([$userId]);
    return (int)($stmt->fetch()['c'] ?? 0);
}

/** 累计充值金额（只统计已到账订单） */
function vip_recharge_amount(int $userId): float
{
    $stmt = db()->prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM recharge_orders WHERE user_id = ? AND status = 1');
    $stmt->execute([$userId]);
    return (float)($stmt->fetch()['s'] ?? 0);
}

function vip_level_by_growth(int $growth): int
{
    $level = 0;
    foreach (VIP_GROWTH_THRESHOLDS as $index => $need) {
        if ($growth >= $need) {
            $level = $index;
        }
    }
    return $level;
}

/** 源码购买折扣（百分比，每级 2%，最高 18%） */
function vip_discount_percent(int $level): int
{
    return min(18, max(0, $level) * 2);
}

/** 充值加赠比例（百分比，每级 1%，最高 9%） */
function vip_recharge_percent(int $level): int
{
    return min(9, max(0, $level));
}

/** 每日签到额外回生点（每级 2 点） */
function vip_signin_bonus(int $level): int
{
    return max(0, $level) * 2;
}

/** 成长值明细 */
function vip_growth_info(int $userId): array
{
    $days = vip_login_days($userId);
    $amount = vip_recharge_amount($userId);
    $loginScore = (int)round(min(1, $days / VIP_LOGIN_DAYS_FULL) * 300);
    $rechargeScore = (int)round(min(1, $amount / VIP_RECHARGE_AMOUNT_FULL) * 700);
    return [
        'login_days' => $days,
        'recharge_amount' => round($amount, 2),
        'login_score' => $loginScore,
        'recharge_score' => $rechargeScore,
        'growth' => $loginScore + $rechargeScore,
    ];
}

/** 按成长值同步等级；后台手动授予了更高等级时保留较高值 */
function vip_sync_level(int $userId): array
{
    $info = vip_growth_info($userId);
    $calc = vip_level_by_growth((int)$info['growth']);
    $stmt = db()->prepare('SELECT vip_level FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $current = (int)($stmt->fetch()['vip_level'] ?? 0);
    if ($calc > $current) {
        db()->prepare('UPDATE users SET vip_level = ? WHERE id = ?')->execute([$calc, $userId]);
    }
    $info['level'] = max($current, $calc);
    $info['calc_level'] = $calc;
    return $info;
}

/** 会员中心：等级、成长进度、登录/充值构成与权益 */
function api_vip_info(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $info = vip_sync_level($uid);
    $level = (int)$info['level'];
    $maxLevel = count(VIP_GROWTH_THRESHOLDS) - 1;
    $next = $level < $maxLevel ? VIP_GROWTH_THRESHOLDS[$level + 1] : null;
    $base = VIP_GROWTH_THRESHOLDS[min($level, $maxLevel)];
    $progress = $next === null ? 1 : max(0, min(1, ($info['growth'] - $base) / max(1, $next - $base)));

    $levels = [];
    foreach (VIP_GROWTH_THRESHOLDS as $index => $need) {
        $levels[] = [
            'level' => $index,
            'growth' => $need,
            'discount' => vip_discount_percent($index),
            'recharge_bonus' => vip_recharge_percent($index),
            'signin_bonus' => vip_signin_bonus($index),
        ];
    }

    json_ok([
        'level' => $level,
        'label' => $level > 0 ? 'VIP' . $level : '普通用户',
        'growth' => (int)$info['growth'],
        'calc_level' => (int)$info['calc_level'],
        'login_days' => (int)$info['login_days'],
        'recharge_amount' => $info['recharge_amount'],
        'login_score' => (int)$info['login_score'],
        'recharge_score' => (int)$info['recharge_score'],
        'next_level' => $next === null ? null : $level + 1,
        'next_growth' => $next,
        'progress' => round($progress, 4),
        'max_level' => $maxLevel,
        'discount_percent' => vip_discount_percent($level),
        'recharge_percent' => vip_recharge_percent($level),
        'signin_bonus' => vip_signin_bonus($level),
        'levels' => $levels,
    ]);
}
