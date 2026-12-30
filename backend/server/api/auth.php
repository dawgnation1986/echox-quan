<?php
/**
 * 认证相关接口
 */

function api_captcha(): void
{
    // 数字图片验证码：4 位纯数字，登录 / 注册 / 支付共用
    $code = '';
    for ($i = 0; $i < 4; $i++) {
        $code .= (string)random_int(0, 9);
    }
    $key = bin2hex(random_bytes(16));
    db()->prepare('DELETE FROM captchas WHERE expires_at < NOW()')->execute();
    db()->prepare('INSERT INTO captchas (ckey, code, expires_at) VALUES (?, ?, ?)')
        ->execute([$key, $code, date('Y-m-d H:i:s', time() + 300)]);

    $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="108" height="42" viewBox="0 0 108 42">'
        . '<rect width="108" height="42" rx="9" fill="#eef4ff"/>';
    for ($i = 0; $i < 4; $i++) {
        $svg .= '<line x1="' . random_int(0, 36) . '" y1="' . random_int(0, 42) . '" x2="' . random_int(72, 108)
            . '" y2="' . random_int(0, 42) . '" stroke="#bfd4fb" stroke-width="1"/>';
    }
    for ($i = 0; $i < 14; $i++) {
        $svg .= '<circle cx="' . random_int(2, 106) . '" cy="' . random_int(2, 40) . '" r="1" fill="#93b4f5"/>';
    }
    $x = 14;
    foreach (str_split($code) as $i => $ch) {
        $rotate = random_int(-14, 14);
        $y = random_int(27, 32);
        $colors = ['#1d4ed8', '#0f172a', '#2563eb', '#1e3a8a'];
        $svg .= '<text x="' . $x . '" y="' . $y . '" fill="' . $colors[$i % 4] . '" font-size="' . random_int(22, 26)
            . '" font-family="Menlo, Consolas, Arial" font-weight="800" transform="rotate(' . $rotate . ' ' . $x . ' ' . $y . ')">'
            . $ch . '</text>';
        $x += 22 + random_int(0, 3);
    }
    $svg .= '</svg>';

    json_ok([
        'key' => $key,
        'image' => 'data:image/svg+xml;base64,' . base64_encode($svg),
    ]);
}

/** 只校验不消费（支付弹层预检验证码用，真正支付时 captcha_check 还会再校验并消费一次） */
function captcha_peek(string $key, string $code): bool
{
    if ($key === '' || $code === '') {
        return false;
    }
    $stmt = db()->prepare('SELECT code FROM captchas WHERE ckey = ? AND expires_at > NOW() LIMIT 1');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    return $row && strcasecmp($row['code'], $code) === 0;
}

/** 支付弹层用：输完 4 位数字先在服务端核一次，错了直接让它刷新重输，不进入支付密码步骤 */
function api_captcha_verify(): void
{
    if (!captcha_peek((string)input('captcha_key'), (string)input('captcha_code'))) {
        json_fail('验证码错误');
    }
    json_ok(['ok' => true]);
}

/** 支付弹层用：支付密码先验一次，错了停留在支付密码页重输 */
function api_pay_password_verify(): void
{
    $user = require_user();
    pay_password_verify($user);
    json_ok(['ok' => true]);
}

/** 敏感操作（如清理应用数据）前的身份确认：只校验登录密码，不改任何数据 */
function api_verify_password(): void
{
    $user = require_user();
    $hash = trim((string)($user['password'] ?? ''));
    if ($hash === '') {
        json_fail('该账号未设置登录密码');
    }
    $password = (string)input('password');
    if ($password === '') {
        json_fail('请输入登录密码');
    }
    if (!password_verify($password, $hash)) {
        usleep(300000);
        json_fail('登录密码不正确');
    }
    json_ok(['ok' => true]);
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

/** 图形验证码校验：不过直接返回失败（登录 / 注册 / 支付统一用这个） */
function captcha_require(): void
{
    if (!captcha_check((string)input('captcha_key'), (string)input('captcha_code'))) {
        json_fail('图形验证码错误或已过期');
    }
}

/** 支付密码校验：用户设置过支付密码就必须带上且正确，没设置则跳过 */
function pay_password_verify(array $user): void
{
    $hash = trim((string)($user['pay_password'] ?? ''));
    if ($hash === '') {
        return;
    }
    $input = (string)input('pay_password');
    if ($input === '') {
        json_fail('请输入支付密码');
    }
    if (!password_verify($input, $hash)) {
        json_fail('支付密码错误');
    }
}

/** 支付前置校验：数字图片验证码 + 支付密码（已设置时） */
function pay_guard(array $user): void
{
    captcha_require();
    pay_password_verify($user);
}

/** 设置 / 修改支付密码：首次设置验登录密码；已设置过则必须验原支付密码 */
function api_pay_password_set(): void
{
    $user = require_user();
    $payPassword = trim((string)input('pay_password'));
    if (!preg_match('/^\d{6}$/', $payPassword)) {
        json_fail('支付密码需为 6 位数字');
    }
    $had = trim((string)($user['pay_password'] ?? '')) !== '';
    if ($had) {
        $old = (string)input('old_pay_password');
        if ($old === '') {
            json_fail('请输入原支付密码');
        }
        if (!password_verify($old, (string)$user['pay_password'])) {
            json_fail('原支付密码不正确');
        }
    } else {
        $loginPassword = (string)input('login_password');
        if ($loginPassword === '' || !password_verify($loginPassword, (string)$user['password'])) {
            json_fail('登录密码不正确');
        }
    }
    if ($had && isset($old) && $old !== '' && password_verify($payPassword, (string)$user['pay_password'])) {
        json_fail('新支付密码不能和原支付密码相同');
    }
    if (password_verify($payPassword, (string)$user['password'])) {
        json_fail('支付密码不能和登录密码相同');
    }
    db()->prepare('UPDATE users SET pay_password = ? WHERE id = ?')
        ->execute([password_hash($payPassword, PASSWORD_DEFAULT), (int)$user['id']]);
    json_ok(['has_pay_password' => true], $had ? '支付密码已修改' : '支付密码已设置');
}

/** 首次强制设置支付密码（支付弹层里用）：验图形验证码，不要求登录密码 */
function api_pay_password_init(): void
{
    $user = require_user();
    if (trim((string)($user['pay_password'] ?? '')) !== '') {
        json_fail('支付密码已设置，请直接验证或到安全中心修改');
    }
    captcha_require();
    $payPassword = trim((string)input('pay_password'));
    if (!preg_match('/^\d{6}$/', $payPassword)) {
        json_fail('支付密码需为 6 位数字');
    }
    if (password_verify($payPassword, (string)$user['password'])) {
        json_fail('支付密码不能和登录密码相同');
    }
    db()->prepare('UPDATE users SET pay_password = ? WHERE id = ?')
        ->execute([password_hash($payPassword, PASSWORD_DEFAULT), (int)$user['id']]);
    json_ok(['has_pay_password' => true], '支付密码已设置');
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
    captcha_require();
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
