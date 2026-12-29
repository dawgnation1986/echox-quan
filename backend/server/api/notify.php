<?php
/**
 * 消息通知 & APP 版本 / 加速镜像配置
 */

function notification_public(array $r): array
{
    $attachType = (string)($r['attach_type'] ?? '');
    $attachValue = (float)($r['attach_value'] ?? 0);
    $couponId = (int)($r['attach_coupon'] ?? 0);
    $claimed = (int)($r['claimed'] ?? 0) === 1;
    $label = '';
    if ($attachType === 'coin') {
        $label = (int)$attachValue . ' 回生点';
    } elseif ($attachType === 'balance') {
        $label = '￥' . number_format($attachValue, 2);
    } elseif ($attachType === 'coupon' && $couponId > 0) {
        $stmt = db()->prepare('SELECT title FROM coupons WHERE id = ? LIMIT 1');
        $stmt->execute([$couponId]);
        $label = (string)($stmt->fetch()['title'] ?? '优惠券');
    } elseif ($attachType === 'text') {
        $label = (string)($r['attach_text'] ?? '');
    }
    // 图文通知：images 存的是 uploads 下的相对路径，出去一律转成完整地址
    $images = [];
    $rawImages = $r['images'] ?? '';
    if (is_string($rawImages) && $rawImages !== '') {
        foreach ((array)json_decode($rawImages, true) as $one) {
            $one = trim((string)$one);
            if ($one !== '') {
                $images[] = upload_url($one);
            }
        }
    }

    return [
        'id' => (int)$r['id'],
        'type' => $r['type'],
        'title' => $r['title'],
        'content' => $r['content'],
        'images' => $images,
        'source_id' => (int)$r['source_id'],
        'comment_id' => (int)$r['comment_id'],
        'order_id' => (int)($r['order_id'] ?? 0),
        'is_read' => (int)$r['is_read'] === 1,
        'created_at' => $r['created_at'],
        'attach_type' => $attachType,
        'attach_value' => number_format($attachValue, 2, '.', ''),
        'attach_coupon' => $couponId,
        'attach_text' => (string)($r['attach_text'] ?? ''),
        'attach_label' => $label,
        'claimed' => $claimed,
        'can_claim' => !$claimed && in_array($attachType, ['coin', 'balance', 'coupon'], true),
        'claim_at' => $r['claim_at'] ?? null,
        'actor' => user_brief([
            'id' => $r['actor_id'] ?? 0,
            'username' => $r['actor_username'] ?? '',
            'nickname' => $r['actor_nickname'] ?? '',
            'avatar' => $r['actor_avatar'] ?? '',
            'heat' => $r['actor_heat'] ?? 0,
            'vip_level' => $r['actor_vip'] ?? 0,
            'level' => $r['actor_level'] ?? 0,
            'exp' => $r['actor_exp'] ?? 0,
        ]),
    ];
}

/** 通知分类：通知类型 → 4 个展示分类（互动 / 订单 / 私信 / 系统） */
function notice_category_types(): array
{
    return [
        'interact' => ['comment', 'reply', 'like', 'favorite', 'follow', 'reward', 'forum_reply', 'forum_like', 'forum_mention', 'forum_favorite'],
        'order' => ['order', 'coin', 'red_packet', 'gift'],
        'message' => ['message', 'service'],
    ];
}

function notice_category_of(string $type): string
{
    foreach (notice_category_types() as $cat => $types) {
        if (in_array($type, $types, true)) {
            return $cat;
        }
    }
    return 'system';
}

/** 各分类未读数（all 为总未读） */
function notice_category_counts(int $userId): array
{
    $counts = ['all' => 0, 'interact' => 0, 'order' => 0, 'message' => 0, 'system' => 0];
    try {
        $stmt = db()->prepare('SELECT type, COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0 GROUP BY type');
        $stmt->execute([$userId]);
        foreach ($stmt->fetchAll() as $r) {
            $c = (int)$r['c'];
            $counts['all'] += $c;
            $counts[notice_category_of((string)$r['type'])] += $c;
        }
    } catch (Throwable $e) {
        // 忽略统计异常
    }
    return $counts;
}

function api_notification_list(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$page, $per, $offset] = page_meta();
    $category = trim((string)input('category', 'all'));
    $catTypes = notice_category_types();
    if (!in_array($category, ['all', 'interact', 'order', 'message', 'system'], true)) {
        $category = 'all';
    }
    $where = 'n.user_id = ?';
    $params = [$uid];
    if ($category === 'system') {
        $known = array_merge($catTypes['interact'], $catTypes['order'], $catTypes['message']);
        $where .= ' AND n.type NOT IN (' . implode(',', array_fill(0, count($known), '?')) . ')';
        $params = array_merge($params, $known);
    } elseif ($category !== 'all') {
        $types = $catTypes[$category];
        $where .= ' AND n.type IN (' . implode(',', array_fill(0, count($types), '?')) . ')';
        $params = array_merge($params, $types);
    }
    $sql = 'SELECT n.*, u.username AS actor_username, u.nickname AS actor_nickname,
                   u.avatar AS actor_avatar, u.heat AS actor_heat, u.vip_level AS actor_vip,
                   u.level AS actor_level, u.exp AS actor_exp
            FROM notifications n
            LEFT JOIN users u ON u.id = n.actor_id
            WHERE ' . $where . '
            ORDER BY n.id DESC LIMIT ' . $offset . ',' . $per;
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $totalStmt = db()->prepare('SELECT COUNT(*) AS c FROM notifications n WHERE ' . $where);
    $totalStmt->execute($params);
    $total = (int)$totalStmt->fetch()['c'];

    json_ok([
        'list' => array_map('notification_public', $rows),
        'total' => $total,
        'unread' => unread_notifications($uid),
        'has_more' => $offset + count($rows) < $total,
        'category' => $category,
        'counts' => notice_category_counts($uid),
    ]);
}

function api_notification_unread(): void
{
    $user = require_user();
    json_ok(['unread' => unread_notifications((int)$user['id'])]);
}

function api_notification_read(): void
{
    $user = require_user();
    $id = int_input('id');
    if ($id > 0) {
        db()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
            ->execute([$id, (int)$user['id']]);
    } else {
        db()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
            ->execute([(int)$user['id']]);
    }
    json_ok(['unread' => unread_notifications((int)$user['id'])], '已读');
}

function api_notification_delete(): void
{
    $user = require_user();
    $id = int_input('id');
    if ($id > 0) {
        db()->prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?')->execute([$id, (int)$user['id']]);
    } else {
        db()->prepare('DELETE FROM notifications WHERE user_id = ?')->execute([(int)$user['id']]);
    }
    json_ok(['unread' => unread_notifications((int)$user['id'])], '已清理');
}

/** 单条通知详情：点开即标记已读 */
function api_notification_detail(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare(
        'SELECT n.*, u.username AS actor_username, u.nickname AS actor_nickname,
                u.avatar AS actor_avatar, u.heat AS actor_heat, u.vip_level AS actor_vip,
                u.level AS actor_level, u.exp AS actor_exp
         FROM notifications n LEFT JOIN users u ON u.id = n.actor_id
         WHERE n.id = ? AND n.user_id = ? LIMIT 1'
    );
    $stmt->execute([$id, (int)$user['id']]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('通知不存在', 404, 404);
    }
    if ((int)$row['is_read'] !== 1) {
        db()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ?')->execute([$id]);
        $row['is_read'] = 1;
    }
    json_ok(['notice' => notification_public($row)]);
}

/**
 * 领取通知附件
 * id > 0 领单条；id = 0 一键领取全部可领的
 * 金币/余额/券都在一个事务里发，发不出去的（券已发完）保持未领取
 */
function api_notification_claim(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $id = input('id') === null ? -1 : int_input('id', -1);
    $all = $id <= 0;

    $sql = 'SELECT * FROM notifications WHERE user_id = ? AND claimed = 0
              AND attach_type IN ("coin","balance","coupon")';
    $params = [$uid];
    if (!$all) {
        $sql .= ' AND id = ?';
        $params[] = $id;
    }
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    if (!$rows) {
        json_fail($all ? '没有可领取的附件' : '这条通知没有可领取的附件');
    }

    $claimedCount = 0;
    $coinGain = 0;
    $balanceGain = 0.0;
    $coupons = 0;
    $skipped = [];

    try {
        db()->beginTransaction();
        $lock = db()->prepare('SELECT coin, balance FROM users WHERE id = ? FOR UPDATE');
        $lock->execute([$uid]);
        $wallet = $lock->fetch() ?: ['coin' => 0, 'balance' => 0];
        $coin = (int)$wallet['coin'];
        $balance = (float)$wallet['balance'];

        foreach ($rows as $n) {
            $type = (string)$n['attach_type'];
            $value = (float)$n['attach_value'];
            if ($type === 'coin' && $value > 0) {
                $gain = (int)$value;
                $coin += $gain;
                $coinGain += $gain;
                db()->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$coin, $uid]);
                db()->prepare(
                    'INSERT INTO coin_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
                )->execute([$uid, 'notify_claim', mb_substr('通知领取 ' . $n['title'], 0, 120), $gain, $coin]);
            } elseif ($type === 'balance' && $value > 0) {
                $gain = round($value, 2);
                $balance = round($balance + $gain, 2);
                $balanceGain = round($balanceGain + $gain, 2);
                db()->prepare('UPDATE users SET balance = ? WHERE id = ?')->execute([$balance, $uid]);
                db()->prepare(
                    'INSERT INTO balance_logs (user_id, type, title, amount, balance, created_at) VALUES (?,?,?,?,?,NOW())'
                )->execute([$uid, 'notify_claim', mb_substr('通知领取 ' . $n['title'], 0, 120), $gain, $balance]);
            } elseif ($type === 'coupon') {
                if (coupon_issue((int)$n['attach_coupon'], $uid, 'notify') === null) {
                    $skipped[] = $n['title'];
                    continue;
                }
                $coupons++;
            } else {
                continue;
            }
            db()->prepare('UPDATE notifications SET claimed = 1, claim_at = NOW(), is_read = 1 WHERE id = ?')
                ->execute([(int)$n['id']]);
            $claimedCount++;
        }
        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        log_line('notify claim fail: ' . $ex->getMessage());
        json_fail('领取失败，请稍后再试', 500, 500);
    }

    $parts = [];
    if ($coinGain > 0) $parts[] = '回生点 +' . $coinGain;
    if ($balanceGain > 0) $parts[] = '余额 +￥' . number_format($balanceGain, 2);
    if ($coupons > 0) $parts[] = '优惠券 x' . $coupons;
    $message = $parts ? '领取成功：' . implode('，', $parts) : '没有可领取的内容';
    if ($skipped) {
        $message .= '；' . implode('、', $skipped) . ' 已发完，稍后再试';
    }

    json_ok([
        'claimed' => $claimedCount,
        'coin' => $coinGain,
        'balance' => number_format($balanceGain, 2, '.', ''),
        'coupons' => $coupons,
        'skipped' => $skipped,
        'unread' => unread_notifications($uid),
    ], $message);
}

/** APP 启动检测更新（公开接口） */function api_app_version(): void
{
    $current = int_input('version_code', 0);
    $code = (int)app_config('update_version_code', '1');
    $enabled = app_config('update_enabled', '0') === '1';
    $mirrors = json_decode(app_config('mirror_urls', '[]'), true);
    if (!is_array($mirrors)) {
        $mirrors = [];
    }
    $mirrors = array_values(array_filter(array_map('trim', $mirrors), fn($m) => $m !== ''));

    json_ok([
        'enabled' => $enabled,
        'latest_code' => $code,
        'latest_name' => app_config('update_version_name', '1.0.0'),
        'notes' => app_config('update_notes', ''),
        'apk_url' => app_config('update_apk_url', ''),
        'force' => app_config('update_force', '0') === '1',
        'has_update' => $enabled && $code > $current,
        'mirror_enabled' => app_config('mirror_enabled', '1') === '1',
        'mirrors' => $mirrors,
        'github_repo' => app_config('update_github_repo', 'dawgnation1986/echox-quan'),
        'agreement_version' => app_config('agreement_version', '1'),
        'server_time' => date('Y-m-d H:i:s'),
    ]);
}

/** CI 发布回调：GitHub Actions 构建完成后自动写入最新版本信息 */
function api_app_release_hook(): void
{
    $secret = app_config('release_hook_token', '');
    $token = $_SERVER['HTTP_X_RELEASE_TOKEN'] ?? '';
    if ($secret === '' || !hash_equals($secret, (string)$token)) {
        json_fail('发布密钥不正确', 403, 403);
    }
    $code = int_input('version_code');
    $name = trim((string)input('version_name'));
    $apk = trim((string)input('apk_url'));
    if ($code <= 0 || $name === '' || $apk === '') {
        json_fail('version_code / version_name / apk_url 都不能为空');
    }
    $fields = [
        'update_version_code' => (string)$code,
        'update_version_name' => $name,
        'update_notes' => (string)input('notes', ''),
        'update_apk_url' => $apk,
        'update_force' => int_input('force') === 1 ? '1' : '0',
        'update_enabled' => '1',
    ];
    foreach ($fields as $key => $value) {
        db()->prepare(
            'INSERT INTO app_config (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)'
        )->execute([$key, $value]);
    }
    json_ok(['version' => $name, 'code' => $code], '版本信息已同步');
}
