<?php
/**
 * 社区等级（B 站 LV0-LV6 经验体系，规则 1:1 对齐哔哩哔哩）
 *
 * 等级门槛：
 *   LV0 注册会员（注册即得）
 *   LV1 正式会员（通过转正答题，0 经验）
 *   LV2 200 / LV3 1500 / LV4 4500 / LV5 10800 / LV6 28800 经验
 * 经验来源：
 *   每日登录 +5；每日观看（浏览源码/帖子详情）+5；每日分享 +5；
 *   每日投币（给源码打赏）+10/次，每日上限 50（5 次）；
 *   首次绑定邮箱 +20；转正答题 0 经验（解锁 LV1）；
 *   作品收到投币（回生点打赏）：作者按 1 回生点 = 1 经验入账。
 */

const LEVEL_MAX = 6;
/** 各级所需累计经验（下标即等级；LV1 答题转正后从 0 经验起） */
const LEVEL_EXP_TABLE = [0 => 0, 1 => 0, 2 => 200, 3 => 1500, 4 => 4500, 5 => 10800, 6 => 28800];
const LEVEL_COIN_EXP = 10;
const LEVEL_COIN_MAX = 50;
const LEVEL_COIN_MAX_TIMES = 5;

function level_title(int $level): string
{
    if ($level <= 0) {
        return '注册会员';
    }
    return '正式会员';
}

function level_calc(int $exp, bool $verified): int
{
    if (!$verified) {
        return 0;
    }
    $level = 1;
    for ($lv = 2; $lv <= LEVEL_MAX; $lv++) {
        if ($exp >= LEVEL_EXP_TABLE[$lv]) {
            $level = $lv;
        }
    }
    return $level;
}

/** 读取并同步用户等级状态（exp / level / verified） */
function level_user_state(int $userId): array
{
    $stmt = db()->prepare('SELECT id, exp, level, level_verified FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $row = $stmt->fetch() ?: [];
    $exp = (int)($row['exp'] ?? 0);
    $verified = (int)($row['level_verified'] ?? 0) === 1;
    $calc = level_calc($exp, $verified);
    if ((int)($row['level'] ?? 0) !== $calc) {
        db()->prepare('UPDATE users SET level = ? WHERE id = ?')->execute([$calc, $userId]);
    }
    return [
        'exp' => $exp,
        'level' => $calc,
        'verified' => $verified,
        'level_title' => level_title($calc),
        'next_level' => $calc < LEVEL_MAX && $verified ? $calc + 1 : ($calc === 0 ? 1 : null),
    ];
}

/** 写入一条经验流水并累加经验，返回最新等级状态 */
function level_add_exp(int $userId, string $action, int $amount, string $note = ''): array
{
    $amount = max(0, $amount);
    $day = date('Y-m-d');
    db()->prepare('INSERT INTO level_exp_logs (user_id, action, amount, day, note) VALUES (?, ?, ?, ?, ?)')
        ->execute([$userId, $action, $amount, $day, $note]);
    if ($amount > 0) {
        db()->prepare('UPDATE users SET exp = exp + ? WHERE id = ?')->execute([$amount, $userId]);
    }
    return level_user_state($userId);
}

/** 每日一次的任务：已记录过则跳过并返回 false */
function level_trigger_daily(int $userId, string $action, int $amount, string $note): bool
{
    $day = date('Y-m-d');
    $stmt = db()->prepare(
        'INSERT INTO level_exp_logs (user_id, action, amount, day, note)
         SELECT ?, ?, ?, ?, ? FROM DUAL
         WHERE NOT EXISTS (SELECT 1 FROM level_exp_logs WHERE user_id = ? AND action = ? AND day = ?)'
    );
    $stmt->execute([$userId, $action, $amount, $day, $note, $userId, $action, $day]);
    if ($stmt->rowCount() < 1) {
        return false;
    }
    db()->prepare('UPDATE users SET exp = exp + ? WHERE id = ?')->execute([$amount, $userId]);
    level_user_state($userId);
    return true;
}

function level_has_action_today(int $userId, string $action): bool
{
    $stmt = db()->prepare('SELECT id FROM level_exp_logs WHERE user_id = ? AND action = ? AND day = ? LIMIT 1');
    $stmt->execute([$userId, $action, date('Y-m-d')]);
    return (bool)$stmt->fetch();
}

/** 今日投币（打赏）进度 */
function level_coin_today(int $userId): array
{
    $stmt = db()->prepare("SELECT COUNT(*) AS c, COALESCE(SUM(amount), 0) AS s FROM level_exp_logs WHERE user_id = ? AND action = 'coin' AND day = ?");
    $stmt->execute([$userId, date('Y-m-d')]);
    $row = $stmt->fetch() ?: [];
    return ['count' => (int)($row['c'] ?? 0), 'exp' => (int)($row['s'] ?? 0)];
}

/** 每日投币：每打赏一次 +10 经验，每日最多 5 次 / 50 经验 */
function level_trigger_coin(int $userId): int
{
    $today = level_coin_today($userId);
    if ($today['count'] >= LEVEL_COIN_MAX_TIMES || $today['exp'] >= LEVEL_COIN_MAX) {
        return 0;
    }
    $day = date('Y-m-d');
    db()->prepare('INSERT INTO level_exp_logs (user_id, action, amount, day, note) VALUES (?, ?, ?, ?, ?)')
        ->execute([$userId, 'coin', LEVEL_COIN_EXP, $day, '每日投币（打赏）']);
    db()->prepare('UPDATE users SET exp = exp + ? WHERE id = ?')->execute([LEVEL_COIN_EXP, $userId]);
    level_user_state($userId);
    return LEVEL_COIN_EXP;
}

/** 是否已经领取过「首次绑定邮箱」奖励（只认真实发生的绑定动作） */
function level_bind_email_done(int $userId): bool
{
    $has = db()->prepare("SELECT id FROM level_exp_logs WHERE user_id = ? AND action = 'bind_email' LIMIT 1");
    $has->execute([$userId]);
    return (bool)$has->fetch();
}

/** 转正答题题库（答案只留在服务端） */
function level_quiz_bank(): array
{
    return [
        [
            'id' => 1,
            'q' => '在 Echox 发布源码或作品时，以下哪种做法是正确的？',
            'options' => [
                '分享自己拥有合法权利的内容，并如实填写说明',
                '搬运他人的付费源码免费分享',
                '随便填一个网盘链接就行',
                '冒用他人作品并署上自己的名字',
            ],
            'answer' => 0,
        ],
        [
            'id' => 2,
            'q' => '看到有人在评论区发布广告或人身攻击时，应该怎么做？',
            'options' => [
                '跟着一起刷屏',
                '友善提醒，并通过意见反馈或举报告诉管理员',
                '私信辱骂对方',
                '把对方信息挂出来让大家去骂',
            ],
            'answer' => 1,
        ],
        [
            'id' => 3,
            'q' => '购买或下载源码后，以下哪种做法符合社区规范？',
            'options' => [
                '遵守作者的开源协议，不擅自倒卖或冒充原创',
                '改个名字就可以当成自己的作品卖',
                '购买后可以随意二次售卖',
                '把付费源码直接转发到群里',
            ],
            'answer' => 0,
        ],
        [
            'id' => 4,
            'q' => '使用社区私信或群聊时，以下哪种行为不被允许？',
            'options' => [
                '和朋友交流技术问题',
                '发送广告、诈骗或骚扰信息',
                '分享自己的作品',
                '向别人请教问题',
            ],
            'answer' => 1,
        ],
        [
            'id' => 5,
            'q' => '关于账号安全，以下做法正确的是？',
            'options' => [
                '把账号密码借给朋友登录',
                '在第三方网站输入 Echox 密码',
                '妥善保管密码、不共用账号，发现异常及时反馈',
                '所有网站都用同一套密码',
            ],
            'answer' => 2,
        ],
    ];
}

function level_info_payload(int $userId): array
{
    $state = level_user_state($userId);
    $level = (int)$state['level'];
    $exp = (int)$state['exp'];
    $verified = (bool)$state['verified'];

    $table = [];
    foreach (LEVEL_EXP_TABLE as $lv => $need) {
        $table[] = ['level' => $lv, 'exp' => $need, 'title' => level_title($lv), 'current' => $lv === $level];
    }

    $nextLevel = null;
    $nextExp = null;
    $percent = 0;
    if ($level >= LEVEL_MAX) {
        $nextLevel = null;
        $percent = 100;
    } elseif ($level === 0) {
        $nextLevel = 1;
        $nextExp = LEVEL_EXP_TABLE[2];
        $percent = 0;
    } else {
        $nextLevel = $level + 1;
        $nextExp = LEVEL_EXP_TABLE[$nextLevel];
        $floor = LEVEL_EXP_TABLE[$level];
        $percent = max(0, min(100, (int)floor(($exp - $floor) * 100 / max(1, $nextExp - $floor))));
    }

    $daily = [];
    $dailyDefs = [
        'login' => ['每日登录', '每日首次登录 Echox'],
        'watch' => ['每日观看', '每日首次浏览源码或帖子详情'],
        'share' => ['每日分享', '每日首次分享内容给好友'],
    ];
    foreach ($dailyDefs as $key => [$title, $desc]) {
        $daily[] = [
            'key' => $key,
            'title' => $title,
            'desc' => $desc,
            'exp' => 5,
            'done' => level_has_action_today($userId, $key),
        ];
    }
    $coin = level_coin_today($userId);
    $daily[] = [
        'key' => 'coin',
        'title' => '每日投币',
        'desc' => '打赏源码 1 次 +10 经验，每日 5 次 / 上限 50',
        'exp' => LEVEL_COIN_EXP,
        'max' => LEVEL_COIN_MAX,
        'today' => min(LEVEL_COIN_MAX, (int)$coin['exp']),
        'count' => (int)$coin['count'],
        'max_count' => LEVEL_COIN_MAX_TIMES,
        'done' => (int)$coin['exp'] >= LEVEL_COIN_MAX,
    ];

    $stmt = db()->prepare('SELECT email FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $email = trim((string)($stmt->fetch()['email'] ?? ''));

    $once = [
        [
            'key' => 'verify',
            'title' => '转正答题',
            'desc' => '答对 5 道社区规范题，成为正式会员（LV1）',
            'exp' => 0,
            'done' => $verified,
        ],
        [
            'key' => 'bind_email',
            'title' => '绑定邮箱',
            'desc' => '首次绑定邮箱，奖励 20 经验',
            'exp' => 20,
            'done' => level_bind_email_done($userId),
        ],
    ];

    $quiz = null;
    if (!$verified) {
        $quiz = [];
        foreach (level_quiz_bank() as $q) {
            $quiz[] = ['id' => $q['id'], 'q' => $q['q'], 'options' => $q['options']];
        }
    }

    $logsStmt = db()->prepare('SELECT action, amount, day, note, created_at FROM level_exp_logs WHERE user_id = ? ORDER BY id DESC LIMIT 10');
    $logsStmt->execute([$userId]);
    $logs = array_map(fn($r) => [
        'action' => (string)$r['action'],
        'amount' => (int)$r['amount'],
        'day' => (string)$r['day'],
        'note' => (string)$r['note'],
        'created_at' => (string)$r['created_at'],
    ], $logsStmt->fetchAll());

    return [
        'level' => $level,
        'exp' => $exp,
        'verified' => $verified,
        'level_title' => level_title($level),
        'next_level' => $nextLevel,
        'next_exp' => $nextExp,
        'percent' => $percent,
        'max_level' => LEVEL_MAX,
        'email' => $email,
        'table' => $table,
        'daily' => $daily,
        'once' => $once,
        'quiz' => $quiz,
        'logs' => $logs,
    ];
}

function api_level_info(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    // 只读：查看等级页不会自动发放任何经验，所有经验都来自真实行为记录
    $freshStmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $freshStmt->execute([$uid]);
    $payload = level_info_payload($uid);
    $payload['user'] = user_self($freshStmt->fetch() ?: $user);
    json_ok($payload);
}

function api_level_verify(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $state = level_user_state($uid);
    if ($state['verified']) {
        json_ok(['already' => true, 'level' => $state['level'], 'exp' => $state['exp']], '你已经是正式会员了');
    }
    $answers = input('answers', []);
    if (!is_array($answers)) {
        json_fail('请先完成答题');
    }
    $wrong = 0;
    foreach (level_quiz_bank() as $q) {
        $picked = $answers[$q['id']] ?? $answers[(string)$q['id']] ?? null;
        if ($picked === null || (int)$picked !== (int)$q['answer']) {
            $wrong++;
        }
    }
    if ($wrong > 0) {
        json_fail('还有 ' . $wrong . ' 道题没答对，再检查一下社区规范吧');
    }
    db()->prepare('UPDATE users SET level_verified = 1 WHERE id = ?')->execute([$uid]);
    $stmt = db()->prepare("SELECT id FROM level_exp_logs WHERE user_id = ? AND action = 'verify' LIMIT 1");
    $stmt->execute([$uid]);
    if (!$stmt->fetch()) {
        db()->prepare("INSERT INTO level_exp_logs (user_id, action, amount, day, note) VALUES (?, 'verify', 0, ?, '通过转正答题')")
            ->execute([$uid, date('Y-m-d')]);
    }
    $state = level_user_state($uid);
    json_ok([
        'level' => $state['level'],
        'exp' => $state['exp'],
        'verified' => true,
        'level_title' => level_title((int)$state['level']),
    ], '答题通过，已转正为 LV' . $state['level']);
}

function api_level_share(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $gained = level_trigger_daily($uid, 'share', 5, '每日分享') ? 5 : 0;
    $state = level_user_state($uid);
    json_ok([
        'gained' => $gained,
        'done' => true,
        'level' => $state['level'],
        'exp' => $state['exp'],
    ], $gained > 0 ? '分享成功，经验 +5' : '今天已经领过分享经验了');
}

function api_level_bind_email(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $email = trim((string)input('email'));
    $stmt = db()->prepare('SELECT email FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$uid]);
    $current = trim((string)($stmt->fetch()['email'] ?? ''));
    if (level_bind_email_done($uid)) {
        $state = level_user_state($uid);
        json_ok([
            'email' => $current,
            'gained' => 0,
            'level' => $state['level'],
            'exp' => $state['exp'],
        ], '邮箱已绑定，奖励已领取过');
    }
    if ($current === '') {
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            json_fail('请输入正确的邮箱地址');
        }
        $dup = db()->prepare('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1');
        $dup->execute([$email, $uid]);
        if ($dup->fetch()) {
            json_fail('该邮箱已被其他账号使用');
        }
        db()->prepare('UPDATE users SET email = ? WHERE id = ?')->execute([$email, $uid]);
        $current = $email;
    } elseif ($email !== '' && strcasecmp($email, $current) !== 0) {
        // 账号已填写过邮箱：需要用户在等级中心主动确认后才发奖励，不允许靠传参换绑
        json_fail('当前账号已填写邮箱 ' . $current . '，确认绑定即可领取奖励');
    }
    // 只有用户主动调用绑定/确认接口才发放 +20，不再做任何自动补发
    level_add_exp($uid, 'bind_email', 20, '首次绑定邮箱');
    $state = level_user_state($uid);
    json_ok([
        'email' => $current,
        'gained' => 20,
        'level' => $state['level'],
        'exp' => $state['exp'],
    ], '邮箱绑定成功，经验 +20');
}
