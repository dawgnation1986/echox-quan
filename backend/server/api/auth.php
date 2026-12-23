<?php
/**
 * 认证相关接口
 */

function api_captcha(): void
{
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $code = '';
    for ($i = 0; $i < 4; $i++) {
        $code .= $chars[random_int(0, strlen($chars) - 1)];
    }
    $key = bin2hex(random_bytes(16));
    db()->prepare('DELETE FROM captchas WHERE expires_at < NOW()')->execute();
    db()->prepare('INSERT INTO captchas (ckey, code, expires_at) VALUES (?, ?, ?)')
        ->execute([$key, $code, date('Y-m-d H:i:s', time() + 300)]);

    $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="44" viewBox="0 0 120 44">'
        . '<rect width="120" height="44" rx="10" fill="#eef4ff"/>';
    for ($i = 0; $i < 5; $i++) {
        $svg .= '<line x1="' . random_int(0, 40) . '" y1="' . random_int(0, 44) . '" x2="' . random_int(80, 120)
            . '" y2="' . random_int(0, 44) . '" stroke="#bfd4fb" stroke-width="1"/>';
    }
    $x = 12;
    foreach (str_split($code) as $i => $ch) {
        $rotate = random_int(-16, 16);
        $y = random_int(28, 33);
        $colors = ['#2563eb', '#1d4ed8', '#3b82f6', '#0f172a'];
        $svg .= '<text x="' . $x . '" y="' . $y . '" fill="' . $colors[$i % 4] . '" font-size="' . random_int(21, 25)
            . '" font-family="Manrope, Arial" font-weight="700" transform="rotate(' . $rotate . ' ' . $x . ' ' . $y . ')">'
            . $ch . '</text>';
        $x += 25 + random_int(0, 4);
    }
    $svg .= '</svg>';

    json_ok([
        'key' => $key,
        'image' => 'data:image/svg+xml;base64,' . base64_encode($svg),
    ]);
}

function captcha_check(string $key, string $code): bool
{
    if ($key === '' || $code === '') {
        return false;
    }
    $stmt = db()->prepare('SELECT code FROM captchas WHERE ckey = ? AND expires_at > NOW() LIMIT 1');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    db()->prepare('DELETE FROM captchas WHERE ckey = ?')->execute([$key]);
    return $row && strcasecmp($row['code'], $code) === 0;
}

function api_register(): void
{
    $username = (string)input('username');
    $email = (string)input('email');
    $password = (string)input('password');
    $nickname = (string)input('nickname');
    $inviteInput = strtoupper(trim((string)input('invite_code')));

    if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{2,15}$/', $username)) {
        json_fail('用户名需 3-16 位，字母开头，仅含字母数字下划线');
    }
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        json_fail('邮箱格式不正确');
    }
    if (strlen($password) < 6) {
        json_fail('密码至少 6 位');
    }
    if (!captcha_check((string)input('captcha_key'), (string)input('captcha_code'))) {
        json_fail('验证码错误或已过期');
    }
    $exists = db()->prepare('SELECT id FROM users WHERE username = ? OR (email <> "" AND email = ?) LIMIT 1');
    $exists->execute([$username, $email]);
    if ($exists->fetch()) {
        json_fail('用户名或邮箱已被注册');
    }
    // 填了邀请码就必须是有效账号的码，避免用户填错了还以为绑上了
    $inviter = null;
    if ($inviteInput !== '') {
        $iq = db()->prepare('SELECT * FROM users WHERE invite_code = ? AND status = 1 LIMIT 1');
        $iq->execute([$inviteInput]);
        $inviter = $iq->fetch() ?: null;
        if (!$inviter) {
            json_fail('邀请码不正确，请检查后重试');
        }
    }
    // 站里还没有超管时，这个新注册的账号就是超管
    $hasSuper = (int)db()->query("SELECT COUNT(*) FROM users WHERE role = 'super'")->fetchColumn() > 0;
    $role = $hasSuper ? 'user' : 'super';
    $inviteCode = invite_generate_code();
    $stmt = db()->prepare(
        'INSERT INTO users (username, email, password, nickname, avatar, bio, coin, heat, role, invite_code, invited_by, created_at)
         VALUES (?, ?, ?, ?, "", "这个人很懒，还没有留下简介", 100, 10, ?, ?, ?, NOW())'
    );
    $stmt->execute([
        $username,
        $email,
        password_hash($password, PASSWORD_DEFAULT),
        $nickname !== '' ? mb_substr($nickname, 0, 20) : $username,
        $role,
        $inviteCode,
        $inviter ? (int)$inviter['id'] : 0,
    ]);
    $userId = (int)db()->lastInsertId();

    // 邀请奖励：拉新和被邀请的双方都加回生点，各记一条流水
    $inviteeReward = 0;
    if ($inviter && app_config('invite_enabled', '1') === '1') {
        $inviterReward = max(0, (int)app_config('invite_reward_inviter', '20'));
        $inviteeReward = max(0, (int)app_config('invite_reward_invitee', '20'));
        if ($inviterReward > 0) {
            db()->prepare('UPDATE users SET coin = coin + ? WHERE id = ?')->execute([$inviterReward, (int)$inviter['id']]);
            coin_log(
                (int)$inviter['id'],
                'invite',
                '邀请好友奖励 · ' . $username,
                $inviterReward,
                (int)$inviter['coin'] + $inviterReward
            );
        }
        if ($inviteeReward > 0) {
            db()->prepare('UPDATE users SET coin = coin + ? WHERE id = ?')->execute([$inviteeReward, $userId]);
            coin_log(
                $userId,
                'invite',
                '接受邀请奖励 · 来自 ' . ($inviter['nickname'] ?: $inviter['username']),
                $inviteeReward,
                100 + $inviteeReward
            );
        }
    }

    vip_mark_login($userId);
    try {
        level_auto_bind_email($userId);
    } catch (Throwable $e) {
        // 等级模块异常不影响注册
    }
    $user = db()->query("SELECT * FROM users WHERE id = $userId")->fetch();
    $msg = '注册成功，已赠送 100 回生点';
    if ($inviter && $inviteeReward > 0) {
        $msg .= '，邀请奖励再 +' . $inviteeReward . ' 回生点';
    }
    json_ok([
        'token' => issue_token($userId),
        'user' => user_self($user),
    ], $msg);
}

function api_login(): void
{
    $account = (string)input('account');
    $password = (string)input('password');
    if ($account === '' || $password === '') {
        json_fail('请输入账号和密码');
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1');
    $stmt->execute([$account, $account]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, $user['password'])) {
        json_fail('账号或密码不正确');
    }
    if ((int)$user['status'] !== 1) {
        json_fail('该账号已被封禁', 403, 403);
    }
    $uid = (int)$user['id'];
    vip_mark_login($uid);
    vip_sync_level($uid);
    try {
        level_trigger_daily($uid, 'login', 5, '每日登录');
    } catch (Throwable $e) {
        // 等级模块异常不影响登录
    }
    $fresh = db()->prepare('SELECT * FROM users WHERE id = ?');
    $fresh->execute([$uid]);
    json_ok([
        'token' => issue_token($uid),
        'user' => user_self($fresh->fetch()),
    ], '欢迎回来');
}

function api_logout(): void
{
    $token = bearer_token();
    if ($token !== '') {
        db()->prepare('DELETE FROM tokens WHERE token = ?')->execute([$token]);
    }
    json_ok(null, '已退出登录');
}

function api_check(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    vip_mark_login($uid);
    vip_sync_level($uid);
    try {
        level_trigger_daily($uid, 'login', 5, '每日登录');
    } catch (Throwable $e) {
        // 等级模块异常不影响登录
    }
    $fresh = db()->prepare('SELECT * FROM users WHERE id = ?');
    $fresh->execute([$uid]);
    json_ok(['user' => user_self($fresh->fetch())]);
}
