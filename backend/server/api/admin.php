<?php
/**
 * APP 内的后台入口。
 *
 * 后台是另一套 Laravel 应用，APP 不能直接带 token 进去，
 * 所以这里签发一张 5 分钟、只能用一次的票据，WebView 拿它换后台会话。
 * 票据在兑换时立刻置 used，重放没有意义。
 */

/** 后台的公网地址；没配过就留空，前端会提示先配 */
function admin_base_url(): string
{
    $url = trim(app_config('admin_url', ''));
    if ($url === '') {
        return '';
    }
    if (!preg_match('#^https?://#i', $url)) {
        $url = 'https://' . $url;
    }
    return rtrim($url, '/');
}

/** 当前账号能进后台吗，以及能进哪些模块 */
function api_admin_entry(): void
{
    $user = require_staff();
    $role = user_role($user['role'] ?? 'user');
    json_ok([
        'admin_url' => admin_base_url(),
        'role' => $role,
        'role_label' => role_label($role),
        'is_super' => $role === 'super',
        // 运营类管理员看不到这几个模块，后台侧还会再挡一次
        'denied' => $role === 'super' ? [] : ['pay', 'settings', 'admins', 'releases', 'logs'],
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

    json_ok([
        'url' => $base . '/admin/sso?token=' . $token,
        'expires_in' => 300,
        'role' => user_role($user['role'] ?? 'user'),
        'role_label' => role_label($user['role'] ?? 'user'),
    ]);
}
