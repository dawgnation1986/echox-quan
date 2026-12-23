<?php
/**
 * 个人中心
 */

/** 连续签到每满一个周期的额外奖励回生点 */
function signin_week_bonus(): int
{
    return max(0, (int)app_config('signin_week_bonus', '50'));
}

/** 连签周期天数（「我的」页签到格数） */
function signin_week_days(): int
{
    return max(2, min(30, (int)app_config('signin_week_days', '7')));
}

/** 每日签到基础回生点 */
function signin_base(): int
{
    return max(0, (int)app_config('signin_base', '5'));
}

function invite_generate_code(): string
{
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for ($try = 0; $try < 20; $try++) {
        $code = '';
        for ($i = 0; $i < 6; $i++) {
            $code .= $chars[random_int(0, strlen($chars) - 1)];
        }
        $stmt = db()->prepare('SELECT id FROM users WHERE invite_code = ? LIMIT 1');
        $stmt->execute([$code]);
        if (!$stmt->fetch()) {
            return $code;
        }
    }
    return strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
}

/** 取用户的邀请码，旧账号首次用到时补一个 */
function invite_ensure_code(array $user): string
{
    $code = strtoupper(trim((string)($user['invite_code'] ?? '')));
    if ($code !== '') {
        return $code;
    }
    $code = invite_generate_code();
    db()->prepare('UPDATE users SET invite_code = ? WHERE id = ? AND invite_code = ""')
        ->execute([$code, (int)$user['id']]);
    return $code;
}

function api_invite_info(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $code = invite_ensure_code($user);
    $stmt = db()->prepare('SELECT COUNT(*) AS c FROM users WHERE invited_by = ?');
    $stmt->execute([$uid]);
    $invited = (int)($stmt->fetch()['c'] ?? 0);
    $earned = 0;
    try {
        $stmt = db()->prepare('SELECT COALESCE(SUM(amount),0) AS s FROM coin_logs WHERE user_id = ? AND type = "invite"');
        $stmt->execute([$uid]);
        $earned = (int)($stmt->fetch()['s'] ?? 0);
    } catch (Throwable $ex) {
        $earned = 0;
    }
    json_ok([
        'enabled' => app_config('invite_enabled', '1') === '1',
        'code' => $code,
        'link' => rtrim(base_url(), '/') . '/web.html?invite=' . $code,
        'reward_inviter' => max(0, (int)app_config('invite_reward_inviter', '20')),
        'reward_invitee' => max(0, (int)app_config('invite_reward_invitee', '20')),
        'invited_count' => $invited,
        'earned' => $earned,
    ]);
}

function api_me(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    try {
        level_trigger_daily($uid, 'login', 5, '每日登录');
    } catch (Throwable $e) {
        // 等级模块异常不影响 /me
    }
    vip_mark_login($uid);
    vip_sync_level($uid);
    $stat = function (string $sql) use ($uid): int {
        $stmt = db()->prepare($sql);
        $stmt->execute([$uid]);
        return (int)($stmt->fetch()['c'] ?? 0);
    };
    $fresh = db()->prepare('SELECT * FROM users WHERE id = ?');
    $fresh->execute([$uid]);
    $row = $fresh->fetch();

    $downloadsSum = $stat('SELECT COALESCE(SUM(s.download_count),0) AS c FROM sources s WHERE s.user_id = ?');
    json_ok([
        'user' => user_self($row),
        'stats' => [
            'sources' => $stat('SELECT COUNT(*) AS c FROM sources WHERE user_id = ? AND status = 1'),
            'favorites' => $stat('SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?'),
            'notes' => $stat('SELECT COUNT(*) AS c FROM notes WHERE user_id = ?'),
            'websites' => $stat('SELECT COUNT(*) AS c FROM websites WHERE user_id = ?'),
            'orders' => $stat('SELECT COUNT(*) AS c FROM orders WHERE user_id = ?'),
            'downloads' => $stat('SELECT COUNT(*) AS c FROM downloads WHERE user_id = ?'),
            'download_sum' => $downloadsSum,
            'comments' => $stat('SELECT COUNT(*) AS c FROM comments WHERE user_id = ?'),
            'following' => $stat('SELECT COUNT(*) AS c FROM follows WHERE user_id = ?'),
            'fans' => $stat('SELECT COUNT(*) AS c FROM follows WHERE target_id = ?'),
        ],
        'signin_week_bonus' => signin_week_bonus(),
        'signin_week_days' => signin_week_days(),
    ]);
}

function api_me_update(): void
{
    $user = require_user();
    $nickname = (string)input('nickname', $user['nickname']);
    $bio = (string)input('bio', $user['bio']);
    if ($nickname === '') {
        json_fail('昵称不能为空');
    }
    db()->prepare('UPDATE users SET nickname = ?, bio = ?, updated_at = NOW() WHERE id = ?')
        ->execute([mb_substr($nickname, 0, 20), mb_substr($bio, 0, 100), (int)$user['id']]);
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([(int)$user['id']]);
    json_ok(['user' => user_self($stmt->fetch())], '资料已更新');
}

/** 头像重新编码为 JPEG（最长边 512px、质量 85），避免 HEIC/异常编码让客户端解码失败 */
function avatar_encode_jpeg(string $file): bool
{
    $raw = @file_get_contents($file);
    if ($raw === false || $raw === '') {
        return false;
    }
    $image = @imagecreatefromstring($raw);
    if (!$image) {
        return false;
    }
    $width = imagesx($image);
    $height = imagesy($image);
    if ($width < 1 || $height < 1) {
        imagedestroy($image);
        return false;
    }
    $scale = min(1, 512 / max($width, $height));
    $newW = max(1, (int)round($width * $scale));
    $newH = max(1, (int)round($height * $scale));
    if ($newW !== $width || $newH !== $height) {
        $canvas = imagecreatetruecolor($newW, $newH);
        $white = imagecolorallocate($canvas, 255, 255, 255);
        imagefilledrectangle($canvas, 0, 0, $newW, $newH, $white);
        imagecopyresampled($canvas, $image, 0, 0, 0, 0, $newW, $newH, $width, $height);
        imagedestroy($image);
        $image = $canvas;
    }
    $ok = @imagejpeg($image, $file, 85);
    imagedestroy($image);
    return (bool)$ok;
}

function api_me_avatar(): void
{
    $user = require_user();
    if (!isset($_FILES['avatar']) || $_FILES['avatar']['error'] !== UPLOAD_ERR_OK) {
        json_fail('请选择头像图片');
    }
    if (!function_exists('imagecreatefromstring') || !function_exists('imagejpeg')) {
        json_fail('请上传 JPG/PNG 格式的图片');
    }
    $path = save_upload($_FILES['avatar'], 'avatars', ['jpg', 'jpeg', 'png', 'webp'], 12 * 1024 * 1024);
    $file = UPLOAD_PATH . '/' . $path;
    if (!avatar_encode_jpeg($file) || (int)@filesize($file) <= 0) {
        @unlink($file);
        json_fail('请上传 JPG/PNG 格式的图片');
    }
    db()->prepare('UPDATE users SET avatar = ? WHERE id = ?')->execute([$path, (int)$user['id']]);
    json_ok(['avatar' => upload_url($path)], '头像已更新');
}

function api_me_password(): void
{
    $user = require_user();
    $old = (string)input('old_password');
    $new = (string)input('new_password');
    if (!password_verify($old, $user['password'])) {
        json_fail('原密码不正确');
    }
    if (strlen($new) < 6) {
        json_fail('新密码至少 6 位');
    }
    db()->prepare('UPDATE users SET password = ? WHERE id = ?')
        ->execute([password_hash($new, PASSWORD_DEFAULT), (int)$user['id']]);
    db()->prepare('DELETE FROM tokens WHERE user_id = ? AND token <> ?')
        ->execute([(int)$user['id'], bearer_token()]);
    json_ok(null, '密码修改成功');
}

function api_me_signin(): void
{
    $user = require_user();
    $today = date('Y-m-d');
    if (($user['last_signin'] ?? '') === $today) {
        json_fail('今天已经签到过了，明天再来');
    }
    $yesterday = date('Y-m-d', strtotime('-1 day'));
    $streak = ($user['last_signin'] ?? '') === $yesterday ? ((int)$user['sign_streak'] + 1) : 1;
    $vipBonus = vip_signin_bonus((int)($user['vip_level'] ?? 0));
    $weekDays = signin_week_days();
    $weekBonus = ($streak % $weekDays === 0) ? signin_week_bonus() : 0;
    $coin = signin_base() + min($streak, 10) + $vipBonus + $weekBonus;
    db()->prepare('UPDATE users SET last_signin = ?, sign_streak = ?, coin = coin + ?, heat = heat + 2 WHERE id = ?')
        ->execute([$today, $streak, $coin, (int)$user['id']]);
    coin_log(
        (int)$user['id'],
        'signin',
        '每日签到 · 连续 ' . $streak . ' 天'
            . ($vipBonus > 0 ? ' · VIP 加成 +' . $vipBonus : '')
            . ($weekBonus > 0 ? ' · 连签 ' . $weekDays . ' 天奖励 +' . $weekBonus : ''),
        $coin,
        (int)$user['coin'] + $coin
    );
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
    $stmt->execute([(int)$user['id']]);
    $parts = [];
    if ($vipBonus > 0) {
        $parts[] = 'VIP 加成 +' . $vipBonus;
    }
    if ($weekBonus > 0) {
        $parts[] = '连签 ' . $weekDays . ' 天额外 +' . $weekBonus;
    }
    json_ok([
        'coin' => $coin,
        'vip_bonus' => $vipBonus,
        'week_bonus' => $weekBonus,
        'week_days' => $weekDays,
        'streak' => $streak,
        'user' => user_self($stmt->fetch()),
    ], '签到成功，获得 ' . $coin . ' 回生点' . ($parts ? '（' . implode('，', $parts) . '）' : ''));
}

function api_me_sources(): void
{
    $user = require_user();
    [$page, $per, $offset] = page_meta();
    $rows = source_list_query('s.user_id = ?', [(int)$user['id']], 's.id DESC', $per, $offset);
    $stmt = db()->prepare('SELECT COUNT(*) AS c FROM sources WHERE user_id = ?');
    $stmt->execute([(int)$user['id']]);
    $total = (int)$stmt->fetch()['c'];
    json_ok([
        'list' => array_map(fn($r) => source_public($r), $rows),
        'total' => $total,
        'has_more' => $offset + count($rows) < $total,
    ]);
}

function api_user_detail(int $id): void
{
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('用户不存在', 404, 404);
    }
    $brief = user_brief($row);
    $count = function (string $sql) use ($id): int {
        $s = db()->prepare($sql);
        $s->execute([$id]);
        return (int)($s->fetch()['c'] ?? 0);
    };
    $brief['source_count'] = $count('SELECT COUNT(*) AS c FROM sources WHERE user_id = ? AND status = 1');
    $brief['download_sum'] = $count('SELECT COALESCE(SUM(download_count),0) AS c FROM sources WHERE user_id = ?');
    $brief['favorite_sum'] = $count('SELECT COUNT(*) AS c FROM favorites f INNER JOIN sources s ON s.id = f.source_id WHERE s.user_id = ?');
    $brief['created_at'] = $row['created_at'];
    $brief['sources'] = array_map(fn($r) => source_public($r), source_list_query('s.user_id = ? AND s.status = 1', [$id], 's.id DESC', 6));
    json_ok(['user' => $brief]);
}
