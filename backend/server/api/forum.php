<?php
/**
 * Echox 社区（论坛）：节点 / 帖子（图集、精华、审核、收藏）/ 回复 / 点赞 / 首页横幅 / 我的动态
 * 与源码广场分离，复用 users / tokens / notifications。
 */

/** 帖子/回复作者的精简公开信息（不暴露余额等隐私字段） */
function forum_author_public(array $r): array
{
    $uid = (int)($r['user_id'] ?? 0);
    $role = user_effective_role([
        'id' => $uid,
        'role' => $r['author_role'] ?? 'user',
    ]);
    $vip = (int)($r['author_vip'] ?? 0);
    $level = (int)($r['author_level'] ?? 0);
    $exp = (int)($r['author_exp'] ?? 0);
    $username = (string)($r['author_username'] ?? '');
    return [
        'id' => $uid,
        'username' => $username,
        'nickname' => (string)($r['author_nickname'] ?? '') ?: ($username ?: '用户'),
        'avatar' => upload_url((string)($r['author_avatar'] ?? '')),
        'bio' => (string)($r['author_bio'] ?? ''),
        'heat' => (int)($r['author_heat'] ?? 0),
        'vip_level' => $vip,
        'vip_label' => $vip > 0 ? 'VIP' . $vip : '普通用户',
        'exp' => $exp,
        'level' => $level,
        'level_label' => 'LV' . $level,
        'level_title' => $level <= 0 ? '注册会员' : '正式会员',
        'role' => $role,
        'role_label' => role_label($role),
    ];
}

function forum_node_row(array $r): array
{
    return [
        'id' => (int)$r['id'],
        'name' => (string)$r['name'],
        'slug' => (string)$r['slug'],
        'description' => (string)($r['description'] ?? ''),
        'color' => (string)($r['color'] ?? '#2563eb'),
        'topic_count' => (int)($r['topic_count'] ?? 0),
    ];
}

function forum_topic_select(): string
{
    return 'SELECT t.*, n.name AS node_name, n.slug AS node_slug, n.color AS node_color,
                   u.username AS author_username, u.nickname AS author_nickname, u.avatar AS author_avatar,
                   u.bio AS author_bio, u.heat AS author_heat, u.vip_level AS author_vip, u.role AS author_role,
                   u.level AS author_level, u.exp AS author_exp
            FROM forum_topics t
            INNER JOIN forum_nodes n ON n.id = t.node_id
            INNER JOIN users u ON u.id = t.user_id';
}

/* ------------------------------------------------------------ 图集 */

/** 清洗图集：最多 9 张，只接受 forum/ 上传路径或 http(s) 地址 */
function forum_images_normalize($raw): array
{
    if (is_string($raw)) {
        $decoded = json_decode($raw, true);
        $raw = is_array($decoded) ? $decoded : [];
    }
    if (!is_array($raw)) {
        return [];
    }
    $out = [];
    foreach ($raw as $item) {
        if (!is_string($item)) {
            continue;
        }
        $item = trim($item);
        if ($item === '' || strlen($item) > 255) {
            continue;
        }
        if (preg_match('#^https?://#i', $item)) {
            $out[] = $item;
        } elseif (preg_match('#^forum/[A-Za-z0-9_\-./]+$#', $item) && strpos($item, '..') === false) {
            $out[] = $item;
        }
        if (count($out) >= 9) {
            break;
        }
    }
    return array_values(array_unique($out));
}

/** 读出给客户端展示的图集（转成完整 URL） */
function forum_images_public($raw): array
{
    $list = forum_images_normalize($raw);
    return array_map(static fn($path) => upload_url($path), $list);
}

/** 入库用 JSON（空则 null） */
function forum_images_store(array $images): ?string
{
    return $images ? json_encode($images, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : null;
}

function forum_topic_row(array $r, int $viewerId = 0, array $likedTopicIds = [], bool $detail = false, array $favoritedTopicIds = []): array
{
    $contentText = strip_emoji_markers((string)($r['content'] ?? ''));
    $raw = trim((string)preg_replace('/\s+/u', ' ', strip_tags(str_replace(['**', '~~', '`'], '', $contentText))));
    $excerpt = mb_strlen($raw, 'UTF-8') > 120 ? mb_substr($raw, 0, 120, 'UTF-8') . '…' : $raw;
    $item = [
        'id' => (int)$r['id'],
        'title' => (string)$r['title'],
        'excerpt' => $excerpt,
        'images' => forum_images_public($r['images'] ?? null),
        'node' => [
            'id' => (int)$r['node_id'],
            'name' => (string)($r['node_name'] ?? ''),
            'slug' => (string)($r['node_slug'] ?? ''),
            'color' => (string)($r['node_color'] ?? '#2563eb'),
        ],
        'author' => forum_author_public($r),
        'views' => (int)($r['views'] ?? 0),
        'likes_count' => (int)($r['likes_count'] ?? 0),
        'replies_count' => (int)($r['replies_count'] ?? 0),
        'liked' => in_array((int)$r['id'], $likedTopicIds, true),
        'favorited' => in_array((int)$r['id'], $favoritedTopicIds, true),
        'pinned' => (int)($r['pinned'] ?? 0) === 1,
        'essence' => (int)($r['essence'] ?? 0) === 1,
        'audit_status' => (int)($r['audit_status'] ?? 1),
        'audit_reason' => (string)($r['audit_reason'] ?? ''),
        'is_owner' => $viewerId > 0 && $viewerId === (int)$r['user_id'],
        'created_at' => (string)$r['created_at'],
        'last_reply_at' => ($r['last_reply_at'] ?? null) ?: null,
    ];
    if ($detail) {
        $item['content'] = (string)($r['content'] ?? '');
        $item['favorites_count'] = (int)($r['favorites_count'] ?? 0);
    }
    return $item;
}

/** 当前用户点过赞的帖子 id（一次查完，避免 N+1） */
function forum_liked_topic_ids(int $viewerId, array $topicIds): array
{
    if ($viewerId <= 0 || !$topicIds) {
        return [];
    }
    $ids = array_values(array_unique(array_map('intval', $topicIds)));
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare(
        "SELECT target_id FROM forum_likes WHERE user_id = ? AND target_type = 'topic' AND target_id IN ($marks)"
    );
    $stmt->execute(array_merge([$viewerId], $ids));
    return array_map('intval', array_column($stmt->fetchAll(), 'target_id'));
}

function forum_liked_reply_ids(int $viewerId, array $replyIds): array
{
    if ($viewerId <= 0 || !$replyIds) {
        return [];
    }
    $ids = array_values(array_unique(array_map('intval', $replyIds)));
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare(
        "SELECT target_id FROM forum_likes WHERE user_id = ? AND target_type = 'reply' AND target_id IN ($marks)"
    );
    $stmt->execute(array_merge([$viewerId], $ids));
    return array_map('intval', array_column($stmt->fetchAll(), 'target_id'));
}

function forum_favorited_topic_ids(int $viewerId, array $topicIds): array
{
    if ($viewerId <= 0 || !$topicIds) {
        return [];
    }
    $ids = array_values(array_unique(array_map('intval', $topicIds)));
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare(
        "SELECT topic_id FROM forum_favorites WHERE user_id = ? AND topic_id IN ($marks)"
    );
    $stmt->execute(array_merge([$viewerId], $ids));
    return array_map('intval', array_column($stmt->fetchAll(), 'topic_id'));
}

function forum_favorite_count(int $topicId): int
{
    $stmt = db()->prepare('SELECT COUNT(*) AS c FROM forum_favorites WHERE topic_id = ?');
    $stmt->execute([$topicId]);
    return (int)($stmt->fetch()['c'] ?? 0);
}

function forum_reply_row(array $r, int $viewerId = 0, array $likedReplyIds = []): array
{
    return [
        'id' => (int)$r['id'],
        'topic_id' => (int)$r['topic_id'],
        'floor' => (int)($r['floor'] ?? 0),
        'parent_id' => (int)($r['parent_id'] ?? 0),
        'content' => (string)($r['content'] ?? ''),
        'images' => forum_images_public($r['images'] ?? null),
        'author' => forum_author_public($r),
        'likes_count' => (int)($r['likes_count'] ?? 0),
        'liked' => in_array((int)$r['id'], $likedReplyIds, true),
        'is_owner' => $viewerId > 0 && $viewerId === (int)$r['user_id'],
        'created_at' => (string)$r['created_at'],
    ];
}

/** 帖子列表统一查询（列表 / 我的帖子 / 节点页共用） */
function forum_topics_query(array $opts): array
{
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    $page = max(1, (int)($opts['page'] ?? 1));
    $per = max(1, min(30, (int)($opts['per'] ?? 10)));
    $offset = ($page - 1) * $per;
    $sort = ($opts['sort'] ?? 'new') === 'hot' ? 'hot' : 'new';

    $where = ['t.status = 1'];
    $params = [];
    $allAudit = !empty($opts['all_audit']);
    if ($allAudit) {
        $audit = $opts['audit_status'] ?? null;
        if ($audit !== null && $audit !== '' && in_array((int)$audit, [0, 1, 2], true)) {
            $where[] = 't.audit_status = ?';
            $params[] = (int)$audit;
        }
    } else {
        $where[] = 't.audit_status = 1';
    }
    $nodeId = (int)($opts['node_id'] ?? 0);
    if ($nodeId > 0) {
        $where[] = 't.node_id = ?';
        $params[] = $nodeId;
    }
    $userId = (int)($opts['user_id'] ?? 0);
    if ($userId > 0) {
        $where[] = 't.user_id = ?';
        $params[] = $userId;
    }
    $keyword = trim((string)($opts['keyword'] ?? ''));
    if ($keyword !== '') {
        $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $keyword) . '%';
        // 关键词同时匹配节点名（搜「技术」能搜到技术交流节点下的帖子）
        $where[] = '(t.title LIKE ? OR t.content LIKE ? OR n.name LIKE ?)';
        $params[] = $like;
        $params[] = $like;
        $params[] = $like;
    }
    $whereSql = implode(' AND ', $where);

    $order = $sort === 'hot'
        ? 't.pinned DESC, t.essence DESC, (t.likes_count * 5 + t.replies_count * 3 + t.views) DESC, t.id DESC'
        : 't.pinned DESC, t.essence DESC, t.created_at DESC, t.id DESC';

    $countStmt = db()->prepare(
        "SELECT COUNT(*) AS c FROM forum_topics t
         INNER JOIN forum_nodes n ON n.id = t.node_id
         INNER JOIN users u ON u.id = t.user_id
         WHERE $whereSql"
    );
    $countStmt->execute($params);
    $total = (int)($countStmt->fetch()['c'] ?? 0);

    $sql = forum_topic_select() . " WHERE $whereSql ORDER BY $order LIMIT $offset,$per";
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $ids = array_column($rows, 'id');
    $likedIds = forum_liked_topic_ids($viewerId, $ids);
    $favoritedIds = forum_favorited_topic_ids($viewerId, $ids);
    $list = [];
    foreach ($rows as $row) {
        $list[] = forum_topic_row($row, $viewerId, $likedIds, false, $favoritedIds);
    }
    return [
        'list' => $list,
        'total' => $total,
        'page' => $page,
        'per' => $per,
        'has_more' => $offset + count($rows) < $total,
    ];
}

/* ------------------------------------------------------------------ 节点 */

function api_forum_node_list(): void
{
    $sql = 'SELECT n.*, (SELECT COUNT(*) FROM forum_topics t WHERE t.node_id = n.id AND t.status = 1 AND t.audit_status = 1) AS topic_count
            FROM forum_nodes n WHERE n.active = 1 ORDER BY n.sort ASC, n.id ASC';
    $rows = db()->query($sql)->fetchAll();
    json_ok(['list' => array_map('forum_node_row', $rows)]);
}

/* ------------------------------------------------------------------ 帖子 */

function api_forum_topic_list(): void
{
    [$page, $per] = page_meta();
    json_ok(forum_topics_query([
        'node_id' => int_input('node_id'),
        'sort' => (string)input('sort', 'new'),
        'keyword' => (string)input('keyword'),
        'page' => $page,
        'per' => $per,
    ]));
}

function api_forum_my_topics(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$page, $per] = page_meta();
    $auditRaw = input('audit_status', '');
    $audit = ($auditRaw === '' || $auditRaw === null || !in_array((int)$auditRaw, [0, 1, 2], true)) ? null : (int)$auditRaw;
    $result = forum_topics_query([
        'user_id' => $uid,
        'sort' => (string)input('sort', 'new'),
        'keyword' => (string)input('keyword'),
        'all_audit' => true,
        'audit_status' => $audit,
        'page' => $page,
        'per' => $per,
    ]);

    $counts = ['all' => 0, 0 => 0, 1 => 0, 2 => 0];
    $cntStmt = db()->prepare('SELECT audit_status, COUNT(*) AS c FROM forum_topics WHERE user_id = ? AND status = 1 GROUP BY audit_status');
    $cntStmt->execute([$uid]);
    foreach ($cntStmt->fetchAll() as $row) {
        $key = (int)$row['audit_status'];
        $counts[$key] = (int)$row['c'];
        $counts['all'] += (int)$row['c'];
    }
    $result['counts'] = $counts;
    json_ok($result);
}

function api_forum_topic_detail(int $id): void
{
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    $exists = db()->prepare('SELECT id, user_id, audit_status FROM forum_topics WHERE id = ? AND status = 1 LIMIT 1');
    $exists->execute([$id]);
    $brief = $exists->fetch();
    if (!$brief) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    if ((int)$brief['audit_status'] !== 1 && $viewerId !== (int)$brief['user_id']) {
        json_fail((int)$brief['audit_status'] === 0 ? '帖子还在审核中，通过后才对外展示' : '帖子未通过审核', 403, 403);
    }
    db()->prepare('UPDATE forum_topics SET views = views + 1 WHERE id = ?')->execute([$id]);
    if ($viewerId > 0) {
        try {
            level_trigger_daily($viewerId, 'watch', 5, '每日浏览社区内容');
        } catch (Throwable $e) {
            // 等级模块异常不影响帖子访问
        }
    }

    $stmt = db()->prepare(forum_topic_select() . ' WHERE t.id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    $likedIds = forum_liked_topic_ids($viewerId, [$id]);
    $favIds = forum_favorited_topic_ids($viewerId, [$id]);
    $row['favorites_count'] = forum_favorite_count($id);
    json_ok(['topic' => forum_topic_row($row, $viewerId, $likedIds, true, $favIds)]);
}

/** 校验发帖/编辑字段，失败直接 json_fail */
function forum_topic_payload(): array
{
    $title = trim((string)input('title'));
    $content = trim((string)input('content'));
    $nodeId = int_input('node_id');
    if (mb_strlen($title, 'UTF-8') < 2) {
        json_fail('标题至少 2 个字');
    }
    if (mb_strlen($title, 'UTF-8') > 80) {
        json_fail('标题最多 80 个字');
    }
    if ($content === '') {
        json_fail('正文不能为空');
    }
    if (mb_strlen($content, 'UTF-8') > 6000) {
        json_fail('正文最多 6000 个字');
    }
    if ($nodeId <= 0) {
        json_fail('请选择节点');
    }
    $nodeStmt = db()->prepare('SELECT id FROM forum_nodes WHERE id = ? AND active = 1 LIMIT 1');
    $nodeStmt->execute([$nodeId]);
    if (!$nodeStmt->fetch()) {
        json_fail('节点不存在或已停用');
    }
    $images = forum_images_normalize(input('images', []));
    return [
        'title' => mb_substr($title, 0, 80, 'UTF-8'),
        'content' => $content,
        'node_id' => $nodeId,
        'images' => $images,
    ];
}

function api_forum_topic_create(): void
{
    $user = require_user();
    $data = forum_topic_payload();
    $stmt = db()->prepare(
        'INSERT INTO forum_topics (user_id, node_id, title, content, images, status, audit_status, created_at, updated_at)
         VALUES (?,?,?,?,?,1,1,NOW(),NOW())'
    );
    $stmt->execute([(int)$user['id'], $data['node_id'], $data['title'], $data['content'], forum_images_store($data['images'])]);
    $topicId = (int)db()->lastInsertId();
    db()->prepare('UPDATE users SET heat = heat + 2 WHERE id = ?')->execute([(int)$user['id']]);
    json_ok(['id' => $topicId], '发布成功');
}

function api_forum_topic_update(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT id, user_id FROM forum_topics WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $topic = $stmt->fetch();
    if (!$topic) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    if ((int)$topic['user_id'] !== $uid) {
        json_fail('只能编辑自己的帖子', 403, 403);
    }
    $data = forum_topic_payload();
    db()->prepare(
        'UPDATE forum_topics SET node_id = ?, title = ?, content = ?, images = ?, updated_at = NOW() WHERE id = ? AND user_id = ?'
    )->execute([$data['node_id'], $data['title'], $data['content'], forum_images_store($data['images']), $id, $uid]);
    json_ok(['id' => $id], '修改已保存');
}

function api_forum_topic_delete(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id, user_id FROM forum_topics WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $topic = $stmt->fetch();
    if (!$topic) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    if ((int)$topic['user_id'] !== (int)$user['id']) {
        json_fail('只能删除自己的帖子', 403, 403);
    }
    db()->prepare('UPDATE forum_topics SET status = 0, updated_at = NOW() WHERE id = ?')->execute([$id]);
    json_ok(['id' => $id], '帖子已删除');
}

/* ------------------------------------------------------------------ 回复 */

function api_forum_reply_list(int $id): void
{
    $topicStmt = db()->prepare('SELECT id FROM forum_topics WHERE id = ? AND status = 1 LIMIT 1');
    $topicStmt->execute([$id]);
    if (!$topicStmt->fetch()) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    [$page, $per, $offset] = page_meta();
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);

    $countStmt = db()->prepare('SELECT COUNT(*) AS c FROM forum_replies WHERE topic_id = ? AND status = 1');
    $countStmt->execute([$id]);
    $total = (int)($countStmt->fetch()['c'] ?? 0);

    $stmt = db()->prepare(
        'SELECT r.*, u.username AS author_username, u.nickname AS author_nickname, u.avatar AS author_avatar,
                u.bio AS author_bio, u.heat AS author_heat, u.vip_level AS author_vip, u.role AS author_role,
                u.level AS author_level, u.exp AS author_exp
         FROM forum_replies r INNER JOIN users u ON u.id = r.user_id
         WHERE r.topic_id = ? AND r.status = 1
         ORDER BY r.floor ASC, r.id ASC LIMIT ' . $offset . ',' . $per
    );
    $stmt->execute([$id]);
    $rows = $stmt->fetchAll();
    $likedIds = forum_liked_reply_ids($viewerId, array_column($rows, 'id'));
    $list = [];
    foreach ($rows as $row) {
        $list[] = forum_reply_row($row, $viewerId, $likedIds);
    }
    json_ok([
        'list' => $list,
        'total' => $total,
        'page' => $page,
        'per' => $per,
        'has_more' => $offset + count($rows) < $total,
    ]);
}

function api_forum_reply_create(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $content = trim((string)input('content'));
    $images = forum_images_normalize(input('images', []));
    $parentId = max(0, int_input('parent_id'));
    if ($content === '' && !$images) {
        json_fail('回复内容不能为空');
    }
    if (mb_strlen($content, 'UTF-8') > 2000) {
        json_fail('回复最多 2000 个字');
    }

    $topicAuthorId = 0;
    $parentAuthorId = 0;
    $topicTitle = '';
    $floor = 1;
    $replyId = 0;
    db()->beginTransaction();
    try {
        $stmt = db()->prepare('SELECT id, user_id, title, replies_count FROM forum_topics WHERE id = ? AND status = 1 FOR UPDATE');
        $stmt->execute([$id]);
        $topic = $stmt->fetch();
        if (!$topic) {
            db()->rollBack();
            json_fail('帖子不存在或已删除', 404, 404);
        }
        $topicAuthorId = (int)$topic['user_id'];
        $topicTitle = (string)$topic['title'];
        if ($parentId > 0) {
            $pStmt = db()->prepare('SELECT id, user_id FROM forum_replies WHERE id = ? AND topic_id = ? AND status = 1 LIMIT 1');
            $pStmt->execute([$parentId, $id]);
            $parentRow = $pStmt->fetch();
            if (!$parentRow) {
                db()->rollBack();
                json_fail('要回复的楼层不存在或已删除', 404, 404);
            }
            $parentAuthorId = (int)$parentRow['user_id'];
        }
        $floor = (int)$topic['replies_count'] + 1;
        db()->prepare(
            'INSERT INTO forum_replies (topic_id, user_id, content, images, floor, parent_id, status, created_at) VALUES (?,?,?,?,?,?,1,NOW())'
        )->execute([$id, $uid, $content, forum_images_store($images), $floor, $parentId]);
        $replyId = (int)db()->lastInsertId();
        db()->prepare(
            'UPDATE forum_topics SET replies_count = replies_count + 1, last_reply_at = NOW(), last_reply_user_id = ? WHERE id = ?'
        )->execute([$uid, $id]);
        db()->prepare('UPDATE users SET heat = heat + 1 WHERE id = ?')->execute([$uid]);
        db()->commit();
    } catch (Throwable $ex) {
        if (db()->inTransaction()) {
            db()->rollBack();
        }
        throw $ex;
    }

    $notifyUser = $parentAuthorId > 0 ? $parentAuthorId : $topicAuthorId;
    $notifyTitle = ($user['nickname'] ?: $user['username']) . ($parentAuthorId > 0 ? ' 回复了你的回复' : ' 回复了你的帖子');
    notify(
        $notifyUser,
        'forum_reply',
        $notifyTitle,
        mb_substr(str_replace(["\r", "\n"], ' ', $content !== '' ? $content : '[图片]'), 0, 80, 'UTF-8'),
        $id,
        $replyId,
        $uid
    );

    $rowStmt = db()->prepare(
        'SELECT r.*, u.username AS author_username, u.nickname AS author_nickname, u.avatar AS author_avatar,
                u.bio AS author_bio, u.heat AS author_heat, u.vip_level AS author_vip, u.role AS author_role,
                u.level AS author_level, u.exp AS author_exp
         FROM forum_replies r INNER JOIN users u ON u.id = r.user_id WHERE r.id = ? LIMIT 1'
    );
    $rowStmt->execute([$replyId]);
    $row = $rowStmt->fetch();
    $reply = $row ? forum_reply_row($row, $uid, []) : null;
    $totalStmt = db()->prepare('SELECT replies_count FROM forum_topics WHERE id = ? LIMIT 1');
    $totalStmt->execute([$id]);
    json_ok([
        'reply' => $reply,
        'replies_count' => (int)($totalStmt->fetch()['replies_count'] ?? $floor),
    ], '回复成功');
}

/* ------------------------------------------------------------------ 点赞 / 收藏 */

function api_forum_topic_like(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT id, user_id, title FROM forum_topics WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $topic = $stmt->fetch();
    if (!$topic) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    $find = db()->prepare("SELECT id FROM forum_likes WHERE user_id = ? AND target_type = 'topic' AND target_id = ? LIMIT 1");
    $find->execute([$uid, $id]);
    $like = $find->fetch();
    if ($like) {
        db()->prepare('DELETE FROM forum_likes WHERE id = ?')->execute([(int)$like['id']]);
        db()->prepare('UPDATE forum_topics SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = ?')->execute([$id]);
        $liked = false;
    } else {
        db()->prepare("INSERT INTO forum_likes (user_id, target_type, target_id, created_at) VALUES (?, 'topic', ?, NOW())")
            ->execute([$uid, $id]);
        db()->prepare('UPDATE forum_topics SET likes_count = likes_count + 1 WHERE id = ?')->execute([$id]);
        $liked = true;
        notify(
            (int)$topic['user_id'],
            'forum_like',
            ($user['nickname'] ?: $user['username']) . ' 赞了你的帖子',
            mb_substr((string)$topic['title'], 0, 80, 'UTF-8'),
            $id,
            0,
            $uid
        );
    }
    $cnt = db()->prepare('SELECT likes_count FROM forum_topics WHERE id = ? LIMIT 1');
    $cnt->execute([$id]);
    json_ok([
        'liked' => $liked,
        'likes_count' => (int)($cnt->fetch()['likes_count'] ?? 0),
    ], $liked ? '已点赞' : '已取消点赞');
}

function api_forum_reply_like(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare(
        'SELECT r.id, r.user_id, r.topic_id, r.content, t.title AS topic_title
         FROM forum_replies r INNER JOIN forum_topics t ON t.id = r.topic_id
         WHERE r.id = ? AND r.status = 1 AND t.status = 1 LIMIT 1'
    );
    $stmt->execute([$id]);
    $reply = $stmt->fetch();
    if (!$reply) {
        json_fail('回复不存在或已删除', 404, 404);
    }
    $find = db()->prepare("SELECT id FROM forum_likes WHERE user_id = ? AND target_type = 'reply' AND target_id = ? LIMIT 1");
    $find->execute([$uid, $id]);
    $like = $find->fetch();
    if ($like) {
        db()->prepare('DELETE FROM forum_likes WHERE id = ?')->execute([(int)$like['id']]);
        db()->prepare('UPDATE forum_replies SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = ?')->execute([$id]);
        $liked = false;
    } else {
        db()->prepare("INSERT INTO forum_likes (user_id, target_type, target_id, created_at) VALUES (?, 'reply', ?, NOW())")
            ->execute([$uid, $id]);
        db()->prepare('UPDATE forum_replies SET likes_count = likes_count + 1 WHERE id = ?')->execute([$id]);
        $liked = true;
        notify(
            (int)$reply['user_id'],
            'forum_like',
            ($user['nickname'] ?: $user['username']) . ' 赞了你的回复',
            mb_substr((string)$reply['topic_title'], 0, 80, 'UTF-8'),
            (int)$reply['topic_id'],
            $id,
            $uid
        );
    }
    $cnt = db()->prepare('SELECT likes_count FROM forum_replies WHERE id = ? LIMIT 1');
    $cnt->execute([$id]);
    json_ok([
        'liked' => $liked,
        'likes_count' => (int)($cnt->fetch()['likes_count'] ?? 0),
    ], $liked ? '已点赞' : '已取消点赞');
}

/** POST /forum/replies/{id}/delete —— 删除自己的回复（根回复连同楼中楼一起软删，回退回复计数） */
function api_forum_reply_delete(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT id, topic_id, user_id, parent_id FROM forum_replies WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $reply = $stmt->fetch();
    if (!$reply) {
        json_fail('回复不存在或已删除', 404, 404);
    }
    if ((int)$reply['user_id'] !== (int)$user['id']) {
        json_fail('只能删除自己的回复', 403, 403);
    }
    $topicId = (int)$reply['topic_id'];
    $pdo = db();
    $ids = [(int)$id];
    try {
        $pdo->beginTransaction();
        if ((int)($reply['parent_id'] ?? 0) === 0) {
            $childStmt = $pdo->prepare('SELECT id FROM forum_replies WHERE parent_id = ? AND status = 1');
            $childStmt->execute([$id]);
            foreach ($childStmt->fetchAll() as $row) {
                $ids[] = (int)$row['id'];
            }
        }
        $in = implode(',', array_fill(0, count($ids), '?'));
        $del = $pdo->prepare("UPDATE forum_replies SET status = 0 WHERE id IN ($in)");
        $del->execute($ids);
        $removed = $del->rowCount();
        $pdo->prepare('UPDATE forum_topics SET replies_count = GREATEST(replies_count - ?, 0) WHERE id = ?')
            ->execute([$removed, $topicId]);
        $cntStmt = $pdo->prepare('SELECT replies_count FROM forum_topics WHERE id = ? LIMIT 1');
        $cntStmt->execute([$topicId]);
        $repliesCount = (int)($cntStmt->fetch()['replies_count'] ?? 0);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        json_fail('删除回复失败，请稍后重试');
    }
    json_ok([
        'id' => (int)$id,
        'deleted_ids' => $ids,
        'replies_count' => $repliesCount,
    ], '回复已删除');
}

function api_forum_topic_favorite(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare('SELECT id, user_id, title FROM forum_topics WHERE id = ? AND status = 1 AND audit_status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $topic = $stmt->fetch();
    if (!$topic) {
        json_fail('帖子不存在或已删除', 404, 404);
    }
    $find = db()->prepare('SELECT id FROM forum_favorites WHERE user_id = ? AND topic_id = ? LIMIT 1');
    $find->execute([$uid, $id]);
    $fav = $find->fetch();
    if ($fav) {
        db()->prepare('DELETE FROM forum_favorites WHERE id = ?')->execute([(int)$fav['id']]);
        $favorited = false;
    } else {
        db()->prepare('INSERT INTO forum_favorites (user_id, topic_id, created_at) VALUES (?,?,NOW())')->execute([$uid, $id]);
        $favorited = true;
        notify(
            (int)$topic['user_id'],
            'forum_favorite',
            ($user['nickname'] ?: $user['username']) . ' 收藏了你的帖子',
            mb_substr((string)$topic['title'], 0, 80, 'UTF-8'),
            $id,
            0,
            $uid
        );
    }
    json_ok([
        'favorited' => $favorited,
        'favorites_count' => forum_favorite_count($id),
    ], $favorited ? '已收藏' : '已取消收藏');
}

/* ------------------------------------------------------------------ 图片上传 */

/** POST /forum/upload-image —— 发帖图集上传（字段 image，≤6MB，jpg/png/gif/webp） */
function api_forum_upload_image(): void
{
    require_user();
    $file = $_FILES['image'] ?? $_FILES['file'] ?? null;
    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_fail('请选择要上传的图片');
    }
    if ((int)($file['size'] ?? 0) > 6 * 1024 * 1024) {
        json_fail('图片不能超过 6MB');
    }
    if (function_exists('getimagesize')) {
        $info = @getimagesize((string)$file['tmp_name']);
        if (!$info) {
            json_fail('只支持 jpg / png / gif / webp 图片');
        }
    }
    $path = save_upload($file, 'forum', ['jpg', 'jpeg', 'png', 'gif', 'webp'], 6 * 1024 * 1024);
    json_ok(['path' => $path, 'url' => upload_url($path)], '上传成功');
}

/* ------------------------------------------------------------------ 我的：收藏 / 回复 / 动态 */

function api_forum_my_favorites(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$page, $per, $offset] = page_meta();
    $countStmt = db()->prepare(
        'SELECT COUNT(*) AS c FROM forum_favorites f INNER JOIN forum_topics t ON t.id = f.topic_id
         WHERE f.user_id = ? AND t.status = 1 AND t.audit_status = 1'
    );
    $countStmt->execute([$uid]);
    $total = (int)($countStmt->fetch()['c'] ?? 0);

    $stmt = db()->prepare(
        forum_topic_select() . '
         INNER JOIN forum_favorites fav ON fav.topic_id = t.id AND fav.user_id = ?
         WHERE t.status = 1 AND t.audit_status = 1
         ORDER BY fav.id DESC LIMIT ' . $offset . ',' . $per
    );
    $stmt->execute([$uid]);
    $rows = $stmt->fetchAll();
    $ids = array_column($rows, 'id');
    $likedIds = forum_liked_topic_ids($uid, $ids);
    $favIds = forum_favorited_topic_ids($uid, $ids);
    $list = [];
    foreach ($rows as $row) {
        $list[] = forum_topic_row($row, $uid, $likedIds, false, $favIds);
    }
    json_ok([
        'list' => $list,
        'total' => $total,
        'page' => $page,
        'per' => $per,
        'has_more' => $offset + count($rows) < $total,
    ]);
}

function api_forum_my_replies(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$page, $per, $offset] = page_meta();
    $countStmt = db()->prepare(
        'SELECT COUNT(*) AS c FROM forum_replies r INNER JOIN forum_topics t ON t.id = r.topic_id
         WHERE r.user_id = ? AND r.status = 1 AND t.status = 1 AND t.audit_status = 1'
    );
    $countStmt->execute([$uid]);
    $total = (int)($countStmt->fetch()['c'] ?? 0);

    $stmt = db()->prepare(
        'SELECT r.id, r.topic_id, r.floor, r.content, r.likes_count, r.created_at,
                t.title AS topic_title, n.name AS node_name, n.color AS node_color
         FROM forum_replies r
         INNER JOIN forum_topics t ON t.id = r.topic_id
         INNER JOIN forum_nodes n ON n.id = t.node_id
         WHERE r.user_id = ? AND r.status = 1 AND t.status = 1 AND t.audit_status = 1
         ORDER BY r.id DESC LIMIT ' . $offset . ',' . $per
    );
    $stmt->execute([$uid]);
    $list = [];
    foreach ($stmt->fetchAll() as $row) {
        $list[] = [
            'id' => (int)$row['id'],
            'topic_id' => (int)$row['topic_id'],
            'topic_title' => (string)$row['topic_title'],
            'floor' => (int)$row['floor'],
            'content' => (string)$row['content'],
            'likes_count' => (int)$row['likes_count'],
            'node' => ['name' => (string)$row['node_name'], 'color' => (string)$row['node_color']],
            'created_at' => (string)$row['created_at'],
        ];
    }
    json_ok([
        'list' => $list,
        'total' => $total,
        'page' => $page,
        'per' => $per,
        'has_more' => $offset + count($list) < $total,
    ]);
}

/** GET /forum/my-dynamics?type=all|topic|reply|like|favorite —— 我的动态（合并帖子/回复/点赞/收藏） */
function api_forum_my_dynamics(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$page, $per] = page_meta();
    $type = (string)input('type', 'all');
    if (!in_array($type, ['all', 'topic', 'reply', 'like', 'favorite'], true)) {
        $type = 'all';
    }

    $items = [];

    if ($type === 'all' || $type === 'topic') {
        $stmt = db()->prepare(
            forum_topic_select() . ' WHERE t.user_id = ? AND t.status = 1 AND t.audit_status = 1 ORDER BY t.id DESC LIMIT 60'
        );
        $stmt->execute([$uid]);
        $rows = $stmt->fetchAll();
        $ids = array_column($rows, 'id');
        $likedIds = forum_liked_topic_ids($uid, $ids);
        $favIds = forum_favorited_topic_ids($uid, $ids);
        foreach ($rows as $row) {
            $items[] = [
                'kind' => 'topic',
                'id' => (int)$row['id'],
                'created_at' => (string)$row['created_at'],
                'topic_id' => (int)$row['id'],
                'topic' => forum_topic_row($row, $uid, $likedIds, false, $favIds),
            ];
        }
    }

    if ($type === 'all' || $type === 'reply') {
        $stmt = db()->prepare(
            'SELECT r.id, r.topic_id, r.floor, r.content, r.created_at,
                    t.title AS topic_title, n.name AS node_name, n.color AS node_color
             FROM forum_replies r
             INNER JOIN forum_topics t ON t.id = r.topic_id
             INNER JOIN forum_nodes n ON n.id = t.node_id
             WHERE r.user_id = ? AND r.status = 1 AND t.status = 1 AND t.audit_status = 1
             ORDER BY r.id DESC LIMIT 60'
        );
        $stmt->execute([$uid]);
        foreach ($stmt->fetchAll() as $row) {
            $items[] = [
                'kind' => 'reply',
                'id' => (int)$row['id'],
                'created_at' => (string)$row['created_at'],
                'topic_id' => (int)$row['topic_id'],
                'topic_title' => (string)$row['topic_title'],
                'content' => mb_substr((string)$row['content'], 0, 160, 'UTF-8'),
                'floor' => (int)$row['floor'],
                'node' => ['name' => (string)$row['node_name'], 'color' => (string)$row['node_color']],
            ];
        }
    }

    if ($type === 'all' || $type === 'like') {
        $stmt = db()->prepare(
            "(SELECT 'topic' AS target_type, l.id AS like_id, l.created_at, t.id AS topic_id, t.title AS topic_title,
                     NULL AS reply_id, NULL AS reply_content, NULL AS reply_floor
              FROM forum_likes l INNER JOIN forum_topics t ON t.id = l.target_id
              WHERE l.user_id = ? AND l.target_type = 'topic' AND t.status = 1 AND t.audit_status = 1
              ORDER BY l.id DESC LIMIT 60)
             UNION ALL
             (SELECT 'reply' AS target_type, l.id AS like_id, l.created_at, t.id AS topic_id, t.title AS topic_title,
                     r.id AS reply_id, r.content AS reply_content, r.floor AS reply_floor
              FROM forum_likes l
              INNER JOIN forum_replies r ON r.id = l.target_id
              INNER JOIN forum_topics t ON t.id = r.topic_id
              WHERE l.user_id = ? AND l.target_type = 'reply' AND r.status = 1 AND t.status = 1 AND t.audit_status = 1
              ORDER BY l.id DESC LIMIT 60)"
        );
        $stmt->execute([$uid, $uid]);
        foreach ($stmt->fetchAll() as $row) {
            $items[] = [
                'kind' => 'like',
                'id' => (int)$row['like_id'],
                'created_at' => (string)$row['created_at'],
                'target_type' => (string)$row['target_type'],
                'topic_id' => (int)$row['topic_id'],
                'topic_title' => (string)$row['topic_title'],
                'reply_id' => (int)($row['reply_id'] ?? 0),
                'content' => $row['reply_content'] !== null ? mb_substr((string)$row['reply_content'], 0, 140, 'UTF-8') : '',
                'floor' => (int)($row['reply_floor'] ?? 0),
            ];
        }
    }

    if ($type === 'all' || $type === 'favorite') {
        $stmt = db()->prepare(
            'SELECT f.id, f.created_at, t.id AS topic_id, t.title AS topic_title
             FROM forum_favorites f INNER JOIN forum_topics t ON t.id = f.topic_id
             WHERE f.user_id = ? AND t.status = 1 AND t.audit_status = 1
             ORDER BY f.id DESC LIMIT 60'
        );
        $stmt->execute([$uid]);
        foreach ($stmt->fetchAll() as $row) {
            $items[] = [
                'kind' => 'favorite',
                'id' => (int)$row['id'],
                'created_at' => (string)$row['created_at'],
                'topic_id' => (int)$row['topic_id'],
                'topic_title' => (string)$row['topic_title'],
            ];
        }
    }

    usort($items, static function (array $a, array $b): int {
        $cmp = strcmp((string)$b['created_at'], (string)$a['created_at']);
        return $cmp !== 0 ? $cmp : ((int)$b['id'] <=> (int)$a['id']);
    });

    $total = count($items);
    $offset = ($page - 1) * $per;
    $slice = array_slice($items, $offset, $per);
    json_ok([
        'list' => $slice,
        'total' => $total,
        'page' => $page,
        'per' => $per,
        'has_more' => $offset + count($slice) < $total,
    ]);
}

/* ------------------------------------------------------------------ 论坛用户主页数据 */

/** GET /forum/users/{id} —— 论坛个人主页：论坛数据（帖子/回复/获赞/粉丝）与最近帖子/回复 */
function api_forum_user_forum(int $id): void
{
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('用户不存在', 404, 404);
    }
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    $role = user_effective_role($row);
    $vip = (int)($row['vip_level'] ?? 0);
    $level = (int)($row['level'] ?? 0);
    $user = [
        'id' => (int)$row['id'],
        'username' => (string)$row['username'],
        'nickname' => (string)(($row['nickname'] ?? '') ?: $row['username']),
        'avatar' => upload_url((string)($row['avatar'] ?? '')),
        'bio' => (string)($row['bio'] ?? ''),
        'heat' => (int)($row['heat'] ?? 0),
        'vip_level' => $vip,
        'vip_label' => $vip > 0 ? 'VIP' . $vip : '普通用户',
        'exp' => (int)($row['exp'] ?? 0),
        'level' => $level,
        'level_label' => 'LV' . $level,
        'level_title' => $level <= 0 ? '注册会员' : '正式会员',
        'role' => $role,
        'role_label' => role_label($role),
        'created_at' => (string)($row['created_at'] ?? ''),
    ];

    $count = static function (string $sql, array $params): int {
        $s = db()->prepare($sql);
        $s->execute($params);
        return (int)($s->fetch()['c'] ?? 0);
    };
    $topicsCount = $count('SELECT COUNT(*) AS c FROM forum_topics WHERE user_id = ? AND status = 1 AND audit_status = 1', [$id]);
    $repliesCount = $count(
        'SELECT COUNT(*) AS c FROM forum_replies r INNER JOIN forum_topics t ON t.id = r.topic_id
         WHERE r.user_id = ? AND r.status = 1 AND t.status = 1 AND t.audit_status = 1',
        [$id]
    );
    $likesReceived = $count('SELECT COALESCE(SUM(likes_count),0) AS c FROM forum_topics WHERE user_id = ? AND status = 1 AND audit_status = 1', [$id])
        + $count('SELECT COALESCE(SUM(r.likes_count),0) AS c FROM forum_replies r INNER JOIN forum_topics t ON t.id = r.topic_id WHERE r.user_id = ? AND r.status = 1 AND t.status = 1 AND t.audit_status = 1', [$id]);
    $fans = $count('SELECT COUNT(*) AS c FROM follows WHERE target_id = ?', [$id]);
    $following = $count('SELECT COUNT(*) AS c FROM follows WHERE user_id = ?', [$id]);

    $tStmt = db()->prepare(
        forum_topic_select() . ' WHERE t.user_id = ? AND t.status = 1 AND t.audit_status = 1 ORDER BY t.pinned DESC, t.id DESC LIMIT 10'
    );
    $tStmt->execute([$id]);
    $topicRows = $tStmt->fetchAll();
    $ids = array_column($topicRows, 'id');
    $likedIds = forum_liked_topic_ids($viewerId, $ids);
    $favIds = forum_favorited_topic_ids($viewerId, $ids);
    $topics = [];
    foreach ($topicRows as $tRow) {
        $topics[] = forum_topic_row($tRow, $viewerId, $likedIds, false, $favIds);
    }

    $rStmt = db()->prepare(
        'SELECT r.id, r.topic_id, r.floor, r.content, r.likes_count, r.created_at,
                t.title AS topic_title, n.name AS node_name, n.color AS node_color
         FROM forum_replies r
         INNER JOIN forum_topics t ON t.id = r.topic_id
         INNER JOIN forum_nodes n ON n.id = t.node_id
         WHERE r.user_id = ? AND r.status = 1 AND t.status = 1 AND t.audit_status = 1
         ORDER BY r.id DESC LIMIT 8'
    );
    $rStmt->execute([$id]);
    $replies = [];
    foreach ($rStmt->fetchAll() as $rRow) {
        $replies[] = [
            'id' => (int)$rRow['id'],
            'topic_id' => (int)$rRow['topic_id'],
            'topic_title' => (string)$rRow['topic_title'],
            'floor' => (int)$rRow['floor'],
            'content' => (string)$rRow['content'],
            'likes_count' => (int)$rRow['likes_count'],
            'node' => ['name' => (string)$rRow['node_name'], 'color' => (string)$rRow['node_color']],
            'created_at' => (string)$rRow['created_at'],
        ];
    }

    json_ok([
        'user' => $user,
        'stats' => [
            'topics' => $topicsCount,
            'replies' => $repliesCount,
            'likes' => $likesReceived,
            'fans' => $fans,
            'following' => $following,
            'heat' => (int)($row['heat'] ?? 0),
        ],
        'topics' => $topics,
        'replies' => $replies,
        'is_self' => $viewerId === $id,
    ]);
}

/* ------------------------------------------------------------------ 首页横幅 */

/** GET /forum/banners —— 首页横幅（后台「首页横幅」管理，按权重倒序，只出展示中的） */
function api_forum_banner_list(): void
{
    $rows = db()->query(
        'SELECT id, badge, title, subtitle, image, link, sort_order FROM forum_banners
         WHERE status = 1 ORDER BY sort_order DESC, id ASC LIMIT 12'
    )->fetchAll();
    $list = [];
    foreach ($rows as $r) {
        $image = trim((string)$r['image']);
        if ($image !== '') {
            $image = upload_url($image);
        }
        $title = str_replace(['\\n', "\r\n"], ["\n", "\n"], (string)$r['title']);
        $list[] = [
            'id' => (int)$r['id'],
            'badge' => (string)$r['badge'],
            'title' => $title,
            'subtitle' => (string)$r['subtitle'],
            'image' => $image,
            'link' => trim((string)$r['link']),
            'sort_order' => (int)$r['sort_order'],
        ];
    }
    json_ok(['list' => $list]);
}
