<?php
/**
 * APP 内的后台入口。
 *
 * 后台是另一套 Laravel 应用，APP 不能直接带 token 进去，
 * 所以这里签发一张 5 分钟、只能用一次的票据，WebView 拿它换后台会话。
 * 票据在兑换时立刻置 used，重放没有意义。
 */

/** 后台的公网地址；配置里没有时按当前接口域名推导（app.xxx → myadmin.xxx），不写死旧地址 */
function admin_base_url(): string
{
    $url = trim(app_config('admin_url', ''));
    if ($url === '') {
        $proto = trim((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        if ($proto !== '') {
            $scheme = strtolower(trim(explode(',', $proto)[0])) === 'https' ? 'https' : 'http';
        } else {
            $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        }
        $host = trim((string)($_SERVER['HTTP_X_FORWARDED_HOST'] ?? ''));
        if ($host !== '') {
            $host = trim(explode(',', $host)[0]);
        }
        if ($host === '') {
            $host = (string)($_SERVER['HTTP_HOST'] ?? '');
        }
        $host = preg_replace('/:\d+$/', '', $host) ?? $host;
        if ($host !== '' && preg_match('/^(app|api)\./i', $host)) {
            $url = $scheme . '://' . preg_replace('/^(app|api)\./i', 'myadmin.', $host, 1);
        }
    }
    if ($url === '') {
        return '';
    }
    if (!preg_match('#^https?://#i', $url)) {
        $url = 'https://' . $url;
    }
    return rtrim($url, '/');
}

/** 该身份进后台后看不到哪些模块（后台 AdminAuth 还会按权限组再挡一次） */
function admin_denied_modules(string $role): array
{
    if ($role === 'super') {
        return [];
    }
    if ($role === 'service') {
        // 客服只开放 客服工作台 / 订单，用户管理和数据概览都不给
        return ['dashboard', 'users', 'sources', 'categories', 'comments', 'announcements', 'messages', 'feedbacks',
            'goods', 'recharge', 'pay', 'coupons', 'activities', 'broadcast', 'settings', 'admins', 'logs', 'releases'];
    }
    return ['pay', 'settings', 'admins', 'releases', 'logs'];
}

/** 当前账号能进后台吗，以及能进哪些模块 */
function api_admin_entry(): void
{
    $user = require_staff();
    $role = user_effective_role($user);
    json_ok([
        'admin_url' => admin_base_url(),
        'role' => $role,
        'role_label' => role_label($role),
        'is_super' => $role === 'super',
        'denied' => admin_denied_modules($role),
    ]);
}

/**
 * 签发一次性登录票据。
 * 后台地址 = 配置里的 admin.url；配了才能用，避免把用户导到错的地方。
 */
function api_admin_sso(): void
{
    $user = require_staff();
    $base = admin_base_url();
    if ($base === '') {
        json_fail('后台地址还没配置，请先在后台「更新与镜像」页填写后台访问地址');
    }

    $token = bin2hex(random_bytes(24));
    $stmt = db()->prepare('INSERT INTO admin_sso (user_id, token, expires_at, used, created_at) VALUES (?, ?, ?, 0, NOW())');
    $stmt->execute([(int)$user['id'], $token, date('Y-m-d H:i:s', time() + 300)]);

    // 顺手清掉过期的，表不会越堆越大
    db()->exec('DELETE FROM admin_sso WHERE expires_at < NOW() - INTERVAL 1 DAY');

    $role = user_effective_role($user);
    json_ok([
        'url' => $base . '/admin/sso?token=' . $token,
        'expires_in' => 300,
        'role' => $role,
        'role_label' => role_label($role),
    ]);
}
