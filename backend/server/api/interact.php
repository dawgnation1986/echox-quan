<?php
/**
 * 评论、收藏、打赏、排行榜
 */

function api_comment_list(int $sourceId): void
{
    $page = max(1, int_input('page', 1));
    $per = max(1, min(30, int_input('per', 20)));
    $offset = ($page - 1) * $per;
    $sql = 'SELECT c.*, u.username, u.nickname, u.avatar, u.vip_level, u.level, u.exp, u.heat, u.role,
                   p.nickname AS parent_nickname, p.username AS parent_username
            FROM comments c
            LEFT JOIN users u ON u.id = c.user_id
            LEFT JOIN comments pc ON pc.id = c.parent_id
            LEFT JOIN users p ON p.id = pc.user_id
            WHERE c.source_id = ? AND c.status = 1
            ORDER BY c.id DESC LIMIT ' . $offset . ',' . $per;
    $stmt = db()->prepare($sql);
    $stmt->execute([$sourceId]);
    $rows = $stmt->fetchAll();
    $totalStmt = db()->prepare('SELECT COUNT(*) AS c FROM comments WHERE source_id = ? AND status = 1');
    $totalStmt->execute([$sourceId]);
    $total = (int)$totalStmt->fetch()['c'];

    $list = [];
    foreach ($rows as $r) {
        $list[] = [
            'id' => (int)$r['id'],
            'content' => $r['content'],
            'images' => content_images_public($r['images'] ?? null),
            'created_at' => $r['created_at'],
            'parent_id' => (int)$r['parent_id'],
            'parent_name' => $r['parent_nickname'] ?: ($r['parent_username'] ?? ''),
            'user' => user_brief([
                'id' => $r['user_id'],
                'username' => $r['username'] ?? '',
                'nickname' => $r['nickname'] ?? '',
                'avatar' => $r['avatar'] ?? '',
                'heat' => $r['heat'] ?? 0,
                'vip_level' => $r['vip_level'] ?? 0,
                'level' => $r['level'] ?? 0,
                'exp' => $r['exp'] ?? 0,
                'role' => $r['role'] ?? 'user',
            ]),
        ];
    }
    json_ok(['list' => $list, 'total' => $total, 'has_more' => $offset + count($rows) < $total]);
}

function api_comment_create(int $sourceId): void
{
    $user = require_user();
    $content = trim((string)input('content'));
    $images = content_images_normalize(input('images', []), 6);
    if ($content === '' && !$images) {
        json_fail('评论内容不能为空');
    }
    if (mb_strlen($content) > 300) {
        json_fail('评论最多 300 字');
    }
    $check = db()->prepare('SELECT id, user_id, title FROM sources WHERE id = ? AND status = 1 LIMIT 1');
    $check->execute([$sourceId]);
    $sourceRow = $check->fetch();
    if (!$sourceRow) {
        json_fail('源码不存在', 404, 404);
    }
    $parentId = int_input('parent_id');
    db()->prepare('INSERT INTO comments (source_id, user_id, parent_id, content, images, created_at) VALUES (?,?,?,?,?,NOW())')
        ->execute([$sourceId, (int)$user['id'], $parentId, $content, content_images_store($images)]);
    $commentId = (int)db()->lastInsertId();
    db()->prepare('UPDATE sources SET comment_count = comment_count + 1 WHERE id = ?')->execute([$sourceId]);
    db()->prepare('UPDATE users SET heat = heat + 2 WHERE id = ?')->execute([(int)$user['id']]);

    $actorName = $user['nickname'] ?: $user['username'];
    if ($parentId > 0) {
        $parentStmt = db()->prepare('SELECT user_id FROM comments WHERE id = ? LIMIT 1');
        $parentStmt->execute([$parentId]);
        $parentRow = $parentStmt->fetch();
        if ($parentRow && (int)$parentRow['user_id'] !== (int)$user['id']) {
            notify(
                (int)$parentRow['user_id'],
                'reply',
                $actorName . ' 回复了你的评论',
                body_preview($content !== '' ? $content : '[图片]', 60),
                $sourceId,
                $commentId,
                (int)$user['id']
            );
        }
    }
    if ((int)$sourceRow['user_id'] !== (int)$user['id']) {
        notify(
            (int)$sourceRow['user_id'],
            'comment',
            $actorName . ' 评论了你的源码',
            '《' . body_preview((string)$sourceRow['title'], 24) . '》' . body_preview($content !== '' ? $content : '[图片]', 50),
            $sourceId,
            $commentId,
            (int)$user['id']
        );
    }
    json_ok(['id' => $commentId], '评论成功');
}

function api_comment_like(int $commentId): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id FROM comment_likes WHERE comment_id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$commentId, (int)$user['id']]);
    if ($stmt->fetch()) {
        db()->prepare('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?')->execute([$commentId, (int)$user['id']]);
        db()->prepare('UPDATE comments SET like_count = GREATEST(like_count - 1, 0) WHERE id = ?')->execute([$commentId]);
        $liked = false;
    } else {
        db()->prepare('INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?)')->execute([$commentId, (int)$user['id']]);
        db()->prepare('UPDATE comments SET like_count = like_count + 1 WHERE id = ?')->execute([$commentId]);
        $liked = true;
        $ownerStmt = db()->prepare('SELECT user_id, source_id, content FROM comments WHERE id = ? LIMIT 1');
        $ownerStmt->execute([$commentId]);
        $owner = $ownerStmt->fetch();
        if ($owner) {
            notify(
                (int)$owner['user_id'],
                'like',
                ($user['nickname'] ?: $user['username']) . ' 赞了你的评论',
                body_preview((string)$owner['content'], 60),
                (int)$owner['source_id'],
                $commentId,
                (int)$user['id']
            );
        }
    }
    $countStmt = db()->prepare('SELECT like_count FROM comments WHERE id = ?');
    $countStmt->execute([$commentId]);
    json_ok(['liked' => $liked, 'likes' => (int)($countStmt->fetch()['like_count'] ?? 0)]);
}

function api_favorite_toggle(int $sourceId): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id FROM favorites WHERE user_id = ? AND source_id = ? LIMIT 1');
    $stmt->execute([(int)$user['id'], $sourceId]);
    if ($stmt->fetch()) {
        db()->prepare('DELETE FROM favorites WHERE user_id = ? AND source_id = ?')->execute([(int)$user['id'], $sourceId]);
        db()->prepare('UPDATE sources SET favorite_count = GREATEST(favorite_count - 1, 0) WHERE id = ?')->execute([$sourceId]);
        $favorited = false;
        $message = '已取消收藏';
    } else {
        db()->prepare('INSERT INTO favorites (user_id, source_id, created_at) VALUES (?, ?, NOW())')->execute([(int)$user['id'], $sourceId]);
        db()->prepare('UPDATE sources SET favorite_count = favorite_count + 1 WHERE id = ?')->execute([$sourceId]);
        $favorited = true;
        $message = '已加入收藏';
        $ownerStmt = db()->prepare('SELECT user_id, title FROM sources WHERE id = ? LIMIT 1');
        $ownerStmt->execute([$sourceId]);
        $owner = $ownerStmt->fetch();
        if ($owner) {
            notify(
                (int)$owner['user_id'],
                'favorite',
                ($user['nickname'] ?: $user['username']) . ' 收藏了你的源码',
                '《' . body_preview((string)$owner['title'], 30) . '》',
                $sourceId,
                0,
                (int)$user['id']
            );
        }
    }
    $countStmt = db()->prepare('SELECT favorite_count FROM sources WHERE id = ?');
    $countStmt->execute([$sourceId]);
    json_ok(['favorited' => $favorited, 'favorites' => (int)($countStmt->fetch()['favorite_count'] ?? 0)], $message);
}

function api_favorite_list(): void
{
    $user = require_user();
    [$page, $per, $offset] = page_meta();
    $sql = 'SELECT s.*, t.name AS type_name, u.id AS author_id, u.username AS author_username,
                   u.nickname AS author_nickname, u.avatar AS author_avatar, u.heat AS author_heat, u.vip_level AS author_vip,
                   u.level AS author_level, u.exp AS author_exp,
                   1 AS favorited
            FROM favorites f
            INNER JOIN sources s ON s.id = f.source_id AND s.status = 1
            LEFT JOIN types t ON t.id = s.type_id
            LEFT JOIN users u ON u.id = s.user_id
            WHERE f.user_id = ? ORDER BY f.id DESC LIMIT ' . $offset . ',' . $per;
    $stmt = db()->prepare($sql);
    $stmt->execute([(int)$user['id']]);
    $rows = $stmt->fetchAll();
    $totalStmt = db()->prepare('SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?');
    $totalStmt->execute([(int)$user['id']]);
    json_ok([
        'list' => array_map(fn($r) => source_public($r), $rows),
        'total' => (int)$totalStmt->fetch()['c'],
        'has_more' => false,
    ]);
}

function api_source_reward(int $sourceId): void
{
    $user = require_user();
    $amount = int_input('amount', 0);
    $allows = [1, 5, 10, 20, 50, 100];
    if (!in_array($amount, $allows, true)) {
        json_fail('打赏数额不支持');
    }
    if ((int)$user['coin'] < $amount) {
        json_fail('回生点不足，去商城或签到获取吧');
    }
    $stmt = db()->prepare('SELECT user_id, title FROM sources WHERE id = ? LIMIT 1');
    $stmt->execute([$sourceId]);
    $source = $stmt->fetch();
    if (!$source) {
        json_fail('源码不存在', 404, 404);
    }
    if ((int)$source['user_id'] === (int)$user['id']) {
        json_fail('不能给自己的源码打赏');
    }
    $message = mb_substr(trim((string)input('message')), 0, 60);
    db()->prepare('INSERT INTO rewards (source_id, user_id, amount, message, created_at) VALUES (?,?,?,?,NOW())')
        ->execute([$sourceId, (int)$user['id'], $amount, $message]);
    db()->prepare('UPDATE users SET coin = coin - ? WHERE id = ?')->execute([$amount, (int)$user['id']]);
    db()->prepare('UPDATE users SET coin = coin + ?, heat = heat + ? WHERE id = ?')
        ->execute([$amount, $amount * 2, (int)$source['user_id']]);
    coin_log((int)$user['id'], 'reward_out', '打赏《' . body_preview((string)$source['title'], 24) . '》', -$amount, (int)$user['coin'] - $amount);
    $authorStmt = db()->prepare('SELECT coin FROM users WHERE id = ? LIMIT 1');
    $authorStmt->execute([(int)$source['user_id']]);
    coin_log((int)$source['user_id'], 'reward_in', '收到打赏', $amount, (int)($authorStmt->fetch()['coin'] ?? 0));
    notify(
        (int)$source['user_id'],
        'reward',
        ($user['nickname'] ?: $user['username']) . ' 打赏了 ' . $amount . ' 回生点',
        $message !== '' ? $message : '《' . body_preview((string)$source['title'], 30) . '》',
        $sourceId,
        0,
        (int)$user['id']
    );
    try {
        // 投币经验：打赏人每次 +10（每日上限 50）；作者按 1 回生点 = 1 经验入账
        level_trigger_coin((int)$user['id']);
        level_add_exp((int)$source['user_id'], 'reward_in', $amount, '作品收到投币');
    } catch (Throwable $e) {
        // 等级模块异常不影响打赏主流程
    }
    json_ok(['coin' => (int)$user['coin'] - $amount], '打赏成功，感谢支持');
}

function api_rank_users(): void
{
    $period = (string)input('period', 'week');
    $interval = $period === 'day' ? '1 DAY' : ($period === 'month' ? '30 DAY' : ($period === 'all' ? '10 YEAR' : '7 DAY'));
    $sql = 'SELECT u.id, u.username, u.nickname, u.avatar, u.heat, u.vip_level, u.level, u.exp,
                   (SELECT COUNT(*) FROM sources s WHERE s.user_id = u.id AND s.status = 1) AS source_count,
                   (SELECT COUNT(*) FROM favorites f INNER JOIN sources s2 ON s2.id = f.source_id WHERE s2.user_id = u.id) AS favorite_count,
                   (SELECT COALESCE(SUM(s3.download_count), 0) FROM sources s3 WHERE s3.user_id = u.id) AS download_sum
            FROM users u
            WHERE u.status = 1
            ORDER BY (u.heat + download_sum) DESC, u.id ASC
            LIMIT 50';
    $rows = db()->query($sql)->fetchAll();
    $list = [];
    foreach ($rows as $i => $r) {
        $brief = user_brief($r);
        $brief['rank'] = $i + 1;
        $brief['source_count'] = (int)$r['source_count'];
        $brief['favorite_count'] = (int)$r['favorite_count'];
        $brief['heat'] = (int)$r['heat'] + (int)$r['download_sum'];
        $list[] = $brief;
    }
    json_ok(['list' => $list, 'period' => $period, 'interval' => $interval]);
}

function api_rank_sources(): void
{
    $rows = source_list_query('s.status = 1', [], 's.download_count DESC, s.id DESC', 30);
    $list = [];
    foreach ($rows as $i => $r) {
        $item = source_public($r);
        $item['rank'] = $i + 1;
        $list[] = $item;
    }
    json_ok(['list' => $list]);
}

function api_source_rewards(int $sourceId): void
{
    $stmt = db()->prepare(
        'SELECT r.amount, r.message, r.created_at, u.id, u.username, u.nickname, u.avatar, u.vip_level, u.heat, u.level, u.exp
         FROM rewards r LEFT JOIN users u ON u.id = r.user_id
         WHERE r.source_id = ? ORDER BY r.id DESC LIMIT 20'
    );
    $stmt->execute([$sourceId]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $list[] = [
            'amount' => (int)$r['amount'],
            'message' => $r['message'] ?? '',
            'created_at' => $r['created_at'],
            'user' => user_brief($r),
        ];
    }
    json_ok(['list' => $list]);
}
