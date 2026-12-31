<?php
/**
 * 群聊（多群）：建群 / 拉群 / 群二维码邀请 / 成员与管理员 / 禁言 / 附件（额度可调）/ 群消息。
 * 全部走轮询（前端 2.5s 拉 after_id 增量），后台调整即时生效。
 */

function group_quota_global_mb(): int
{
    $v = (int)app_config('group_file_quota_mb', '20');
    return max(1, min(200, $v ?: 20));
}

function group_quota_effective(array $group): int
{
    $global = group_quota_global_mb();
    $own = (int)($group['file_quota_mb'] ?? 0);
    if ($own <= 0) {
        return $global;
    }
    return max(1, min($global, $own));
}

function group_generate_code(): string
{
    $chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    for ($try = 0; $try < 10; $try++) {
        $code = '';
        for ($i = 0; $i < 8; $i++) {
            $code .= $chars[random_int(0, strlen($chars) - 1)];
        }
        $st = db()->prepare('SELECT id FROM chat_groups WHERE invite_code = ? LIMIT 1');
        $st->execute([$code]);
        if (!$st->fetch()) {
            return $code;
        }
    }
    return bin2hex(random_bytes(5));
}

function group_find(int $id): ?array
{
    if ($id <= 0) {
        return null;
    }
    $st = db()->prepare('SELECT * FROM chat_groups WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $row = $st->fetch();
    return $row ?: null;
}

function group_find_by_code(string $code): ?array
{
    $code = trim($code);
    if ($code === '' || !preg_match('/^[a-zA-Z0-9]{4,20}$/', $code)) {
        return null;
    }
    $st = db()->prepare('SELECT * FROM chat_groups WHERE invite_code = ? LIMIT 1');
    $st->execute([$code]);
    $row = $st->fetch();
    return $row ?: null;
}

function group_member_row(int $groupId, int $userId): ?array
{
    $st = db()->prepare('SELECT * FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1');
    $st->execute([$groupId, $userId]);
    $row = $st->fetch();
    return $row ?: null;
}

function group_require_alive(array $group): array
{
    if ((int)$group['status'] !== 1) {
        json_fail('群聊已解散', 404, 404);
    }
    return $group;
}

/** 要求是群成员（status=1），返回 [group, member] */
function group_require_member(int $groupId, int $uid): array
{
    $group = group_find($groupId);
    if (!$group) {
        json_fail('群聊不存在', 404, 404);
    }
    group_require_alive($group);
    $member = group_member_row($groupId, $uid);
    if (!$member || (int)$member['status'] !== 1) {
        json_fail('你还不在这个群里', 403, 403);
    }
    return [$group, $member];
}

/** 要求管理员及以上（role >= 1） */
function group_require_admin(int $groupId, int $uid): array
{
    [$group, $member] = group_require_member($groupId, $uid);
    if ((int)$member['role'] < 1) {
        json_fail('只有群主或管理员可以这样操作', 403, 403);
    }
    return [$group, $member];
}

function group_require_owner(int $groupId, int $uid): array
{
    [$group, $member] = group_require_member($groupId, $uid);
    if ((int)$member['role'] !== 2) {
        json_fail('只有群主可以这样操作', 403, 403);
    }
    return [$group, $member];
}

function group_member_count(int $groupId): int
{
    $st = db()->prepare('SELECT COUNT(*) AS c FROM chat_group_members WHERE group_id = ? AND status = 1');
    $st->execute([$groupId]);
    return (int)($st->fetch()['c'] ?? 0);
}

function group_active_member_ids(int $groupId): array
{
    $st = db()->prepare('SELECT user_id FROM chat_group_members WHERE group_id = ? AND status = 1');
    $st->execute([$groupId]);
    return array_map('intval', array_column($st->fetchAll(), 'user_id'));
}

function group_system_message(int $groupId, string $text): void
{
    $st = db()->prepare("INSERT INTO chat_group_messages (group_id, user_id, content, type, created_at) VALUES (?, 0, ?, 'system', NOW())");
    $st->execute([$groupId, mb_substr($text, 0, 200)]);
}

function group_is_muted(array $group, array $member): array
{
    $uid = (int)$member['user_id'];
    $role = (int)$member['role'];
    $until = $member['muted_until'] ? strtotime((string)$member['muted_until']) : 0;
    if ($until > time()) {
        return [true, date('m-d H:i', $until), '你已被禁言至 ' . date('m-d H:i', $until)];
    }
    if ((int)$group['muted_all'] === 1 && $role < 1) {
        return [true, '', '全员禁言中，只有群主和管理员可以发言'];
    }
    return [false, '', ''];
}

/** 群聊信息（成员视角 / 预览视角） */
function group_public(array $group, int $uid, bool $withCode = true): array
{
    $member = $uid > 0 ? group_member_row((int)$group['id'], $uid) : null;
    $role = $member && (int)$member['status'] === 1 ? (int)$member['role'] : -1;
    $muted = false;
    $mutedUntil = '';
    if ($member && (int)$member['status'] === 1) {
        [$muted, $mutedUntil] = group_is_muted($group, $member);
    }
    return [
        'id' => (int)$group['id'],
        'name' => (string)$group['name'],
        'avatar' => upload_url((string)($group['avatar'] ?? '')),
        'description' => (string)($group['description'] ?? ''),
        'notice' => (string)($group['notice'] ?? ''),
        'owner_id' => (int)$group['owner_id'],
        'join_mode' => (int)$group['join_mode'],
        'invite_code' => $withCode ? (string)$group['invite_code'] : '',
        'muted_all' => (int)$group['muted_all'],
        'member_count' => group_member_count((int)$group['id']),
        'max_members' => (int)$group['max_members'],
        'file_quota_mb' => group_quota_effective($group),
        'file_quota_own' => (int)$group['file_quota_mb'],
        'file_quota_global' => group_quota_global_mb(),
        'my_role' => $role,
        'my_status' => $member ? (int)$member['status'] : 0,
        'my_nickname' => $member ? (string)$member['nickname'] : '',
        'muted' => $muted,
        'muted_until_text' => $mutedUntil,
        'created_at' => (string)$group['created_at'],
    ];
}

function group_member_public(array $row): array
{
    $until = $row['muted_until'] ? strtotime((string)$row['muted_until']) : 0;
    return [
        'id' => (int)$row['user_id'],
        'username' => (string)($row['username'] ?? ''),
        'nickname' => (string)($row['nickname'] ?? ''),
        'group_nickname' => (string)($row['group_nickname'] ?? ''),
        'avatar' => upload_url((string)($row['avatar'] ?? '')),
        'vip_level' => (int)($row['vip_level'] ?? 0),
        'level' => (int)($row['level'] ?? 0),
        'role' => (int)$row['role'],
        'status' => (int)$row['status'],
        'muted' => $until > time(),
        'muted_until' => $until > time() ? date('Y-m-d H:i:s', $until) : '',
        'joined_at' => (string)$row['joined_at'],
    ];
}

function group_member_list(int $groupId): array
{
    $st = db()->prepare(
        'SELECT m.user_id, m.role, m.nickname AS group_nickname, m.muted_until, m.status, m.joined_at,
                u.username, u.nickname, u.avatar, u.vip_level, u.level
         FROM chat_group_members m INNER JOIN users u ON u.id = m.user_id
         WHERE m.group_id = ? AND m.status IN (1, 2)
         ORDER BY (m.role = 2) DESC, (m.role = 1) DESC, m.id ASC LIMIT 300'
    );
    $st->execute([$groupId]);
    return array_map('group_member_public', $st->fetchAll());
}

function group_users_brief(array $ids): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) {
        return [];
    }
    $in = implode(',', array_fill(0, count($ids), '?'));
    $st = db()->prepare("SELECT * FROM users WHERE id IN ($in)");
    $st->execute($ids);
    $map = [];
    foreach ($st->fetchAll() as $row) {
        $map[(int)$row['id']] = user_brief($row);
    }
    return $map;
}

function group_file_public(array $row): array
{
    $name = (string)$row['name'];
    $ext = (string)$row['ext'];
    return [
        'id' => (int)$row['id'],
        'name' => $name,
        'ext' => $ext,
        'size' => (int)$row['size'],
        'url' => upload_url((string)$row['path']),
        'created_at' => (string)$row['created_at'],
    ];
}

/* ------------------------------------------------------------------ 群列表 / 创建 */

function api_groups_list(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $st = db()->prepare(
        'SELECT g.*, m.role AS my_role, m.nickname AS my_group_nickname, m.muted_until AS my_muted_until, m.last_read_id
         FROM chat_group_members m INNER JOIN chat_groups g ON g.id = m.group_id
         WHERE m.user_id = ? AND m.status = 1 AND g.status = 1
         ORDER BY g.updated_at DESC, g.id DESC LIMIT 100'
    );
    $st->execute([$uid]);
    $rows = $st->fetchAll();
    $list = [];
    foreach ($rows as $r) {
        $gid = (int)$r['id'];
        $lastSt = db()->prepare('SELECT * FROM chat_group_messages WHERE group_id = ? ORDER BY id DESC LIMIT 1');
        $lastSt->execute([$gid]);
        $last = $lastSt->fetch();
        $unreadSt = db()->prepare('SELECT COUNT(*) AS c FROM chat_group_messages WHERE group_id = ? AND id > ? AND user_id <> ? AND type <> \'system\'');
        $unreadSt->execute([$gid, (int)$r['last_read_id'], $uid]);
        $unread = (int)($unreadSt->fetch()['c'] ?? 0);
        $preview = '';
        if ($last) {
            $t = (string)($last['type'] ?? 'text');
            if ($t === 'file') {
                $preview = '[文件]';
            } elseif ($t === 'voice') {
                $preview = '[语音]';
            } elseif ($t === 'system') {
                $preview = body_preview((string)$last['content'], 40);
            } else {
                $preview = body_preview((string)$last['content'], 40) ?: '[图片]';
            }
        }
        $gpub = group_public($r, $uid);
        $list[] = array_merge($gpub, [
            'last_message' => $preview,
            'last_time' => $last ? (string)$last['created_at'] : (string)$r['created_at'],
            'unread' => $unread,
            'my_role' => (int)$r['my_role'],
            'muted' => $gpub['muted'],
        ]);
    }
    json_ok(['list' => $list]);
}

function api_group_create(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $name = trim((string)input('name'));
    $desc = trim((string)input('description'));
    $joinMode = max(0, min(2, int_input('join_mode', 0)));
    $memberIds = input('member_ids', []);
    if (!is_array($memberIds)) {
        $memberIds = [];
    }
    if (mb_strlen($name) < 2) {
        json_fail('群名称至少 2 个字');
    }
    if (mb_strlen($name) > 30) {
        json_fail('群名称最多 30 个字');
    }
    if (mb_strlen($desc) > 200) {
        json_fail('群介绍最多 200 字');
    }
    $maxMembers = max(2, (int)app_config('group_max_members', '200'));
    $members = array_values(array_unique(array_filter(array_map('intval', $memberIds), fn($v) => $v > 0 && $v !== $uid)));
    $members = array_slice($members, 0, max(1, $maxMembers - 1));

    $code = group_generate_code();
    $st = db()->prepare(
        "INSERT INTO chat_groups (name, description, owner_id, join_mode, invite_code, max_members, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW())"
    );
    $st->execute([$name, $desc, $uid, $joinMode, $code, $maxMembers]);
    $gid = (int)db()->lastInsertId();

    $ownerSt = db()->prepare("INSERT INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 2, 1, NOW())");
    $ownerSt->execute([$gid, $uid]);

    if ($members) {
        $validSt = db()->prepare('SELECT id FROM users WHERE id = ? AND status = 1 LIMIT 1');
        $addSt = db()->prepare("INSERT IGNORE INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 0, 1, NOW())");
        foreach ($members as $mid) {
            $validSt->execute([$mid]);
            if ($validSt->fetchColumn()) {
                $addSt->execute([$gid, $mid]);
            }
        }
    }
    group_system_message($gid, ($user['nickname'] ?: $user['username']) . ' 创建了群聊');

    $group = group_find($gid);
    json_ok(['group' => group_public($group, $uid)], '群聊已创建');
}

function api_group_detail(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group] = group_require_member($id, $uid);
    json_ok([
        'group' => group_public($group, $uid),
        'members' => group_member_list($id),
        'pending' => group_pending_members($group, $uid),
    ]);
}

function group_pending_members(array $group, int $uid): array
{
    $member = group_member_row((int)$group['id'], $uid);
    if (!$member || (int)$member['role'] < 1) {
        return [];
    }
    $st = db()->prepare(
        'SELECT m.user_id, m.role, m.nickname AS group_nickname, m.muted_until, m.status, m.joined_at,
                u.username, u.nickname, u.avatar, u.vip_level, u.level
         FROM chat_group_members m INNER JOIN users u ON u.id = m.user_id
         WHERE m.group_id = ? AND m.status = 2 ORDER BY m.id ASC LIMIT 100'
    );
    $st->execute([(int)$group['id']]);
    return array_map('group_member_public', $st->fetchAll());
}

function api_group_members(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group] = group_require_member($id, $uid);
    json_ok([
        'members' => group_member_list($id),
        'pending' => group_pending_members($group, $uid),
    ]);
}

function api_group_update(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group, $member] = group_require_admin($id, $uid);
    $fields = [];
    $args = [];
    if (isset($_REQUEST['name']) || input('name', null) !== null) {
        $name = trim((string)input('name', $group['name']));
        if ($name !== '' && $name !== (string)$group['name']) {
            if (mb_strlen($name) < 2 || mb_strlen($name) > 30) {
                json_fail('群名称需 2-30 个字');
            }
            $fields[] = 'name = ?';
            $args[] = $name;
        }
    }
    $desc = input('description', null);
    if ($desc !== null) {
        $desc = trim((string)$desc);
        if (mb_strlen($desc) > 200) {
            json_fail('群介绍最多 200 字');
        }
        $fields[] = 'description = ?';
        $args[] = $desc;
    }
    $notice = input('notice', null);
    if ($notice !== null) {
        $notice = trim((string)$notice);
        if (mb_strlen($notice) > 500) {
            json_fail('群公告最多 500 字');
        }
        $fields[] = 'notice = ?';
        $args[] = $notice;
    }
    $joinMode = input('join_mode', null);
    if ($joinMode !== null) {
        $fields[] = 'join_mode = ?';
        $args[] = max(0, min(2, (int)$joinMode));
    }
    if (input('file_quota_mb', null) !== null) {
        json_fail('群附件额度只允许在管理后台统一设置', 403, 403);
    }
    if (!$fields) {
        json_fail('没有需要修改的内容');
    }
    $fields[] = 'updated_at = NOW()';
    $args[] = $id;
    $sql = 'UPDATE chat_groups SET ' . implode(', ', $fields) . ' WHERE id = ?';
    $st = db()->prepare($sql);
    $st->execute($args);
    if (input('notice', null) !== null && trim((string)input('notice', '')) !== (string)$group['notice']) {
        group_system_message($id, '群公告已更新');
    }
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['group' => group_public(group_find($id), $uid)], '已保存');
}

function api_group_invite_reset(int $id): void
{
    $user = require_user();
    [$group] = group_require_admin($id, (int)$user['id']);
    $code = group_generate_code();
    db()->prepare('UPDATE chat_groups SET invite_code = ?, updated_at = NOW() WHERE id = ?')->execute([$code, $id]);
    json_ok(['group' => group_public(group_find($id), (int)$user['id'])], '群二维码已更新');
}

function api_group_avatar(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group] = group_require_admin($id, $uid);
    $file = $_FILES['avatar'] ?? $_FILES['image'] ?? $_FILES['file'] ?? null;
    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_fail('请选择要上传的群头像');
    }
    if ((int)($file['size'] ?? 0) > 6 * 1024 * 1024) {
        json_fail('群头像不能超过 6MB');
    }
    if (function_exists('getimagesize')) {
        $info = @getimagesize((string)$file['tmp_name']);
        if (!$info) {
            json_fail('群头像只支持 jpg / png / webp 图片');
        }
    }
    $path = save_upload($file, 'group_avatar', ['jpg', 'jpeg', 'png', 'webp'], 6 * 1024 * 1024);
    db()->prepare('UPDATE chat_groups SET avatar = ?, updated_at = NOW() WHERE id = ?')->execute([$path, $id]);
    group_system_message($id, ($user['nickname'] ?: $user['username']) . ' 更新了群头像');
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['group' => group_public(group_find($id), $uid)], '群头像已更新');
}

function api_group_add_members(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group, $member] = group_require_member($id, $uid);
    $memberIds = input('member_ids', []);
    if (!is_array($memberIds)) {
        $memberIds = [];
    }
    $ids = array_values(array_unique(array_filter(array_map('intval', $memberIds), fn($v) => $v > 0 && $v !== $uid)));
    if (!$ids) {
        json_fail('请选择要邀请的成员');
    }
    $isAdmin = (int)$member['role'] >= 1;
    $joinMode = (int)$group['join_mode'];
    if (!$isAdmin && $joinMode === 2) {
        json_fail('本群仅群主或管理员可以拉人');
    }
    $maxMembers = (int)$group['max_members'] ?: 200;
    $current = group_member_count($id);
    $validSt = db()->prepare('SELECT id FROM users WHERE id = ? AND status = 1 LIMIT 1');
    $updSt = db()->prepare('UPDATE chat_group_members SET status = ?, role = 0 WHERE group_id = ? AND user_id = ?');
    $insSt = db()->prepare('INSERT INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 0, ?, NOW())');
    $added = 0;
    $pending = 0;
    foreach ($ids as $mid) {
        $validSt->execute([$mid]);
        if (!$validSt->fetchColumn()) {
            continue;
        }
        $exist = group_member_row($id, $mid);
        if ($exist && (int)$exist['status'] === 1) {
            continue;
        }
        if ($current + $added >= $maxMembers) {
            break;
        }
        $status = $isAdmin ? 1 : ($joinMode === 1 ? 2 : 1);
        if ($status === 1) {
            $current++;
            $added++;
            group_system_message($id, ($user['nickname'] ?: $user['username']) . ' 邀请 ' . ($exist && $exist['nickname'] ? $exist['nickname'] : ('用户' . $mid)) . ' 加入了群聊');
        } else {
            $pending++;
        }
        if ($exist) {
            $updSt->execute([$status, $id, $mid]);
        } else {
            $insSt->execute([$id, $mid, $status]);
        }
    }
    db()->prepare('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?')->execute([$id]);
    ws_emit(array_merge(group_active_member_ids($id), $ids), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['added' => $added, 'pending' => $pending, 'group' => group_public(group_find($id), $uid)], $added ? '已加入群聊' : ($pending ? '已提交入群申请，等待管理员审核' : '没有可邀请的成员'));
}

function api_group_preview(): void
{
    $uid = 0;
    $viewer = current_user();
    if ($viewer) {
        $uid = (int)$viewer['id'];
    }
    $id = int_input('id');
    $code = trim((string)input('code'));
    $group = $id > 0 ? group_find($id) : group_find_by_code($code);
    if (!$group) {
        json_fail('群聊不存在', 404, 404);
    }
    if ((int)$group['status'] !== 1) {
        json_fail('群聊已解散', 404, 404);
    }
    $member = $uid > 0 ? group_member_row((int)$group['id'], $uid) : null;
    $canJoin = (int)$group['join_mode'] === 0
        || ((int)$group['join_mode'] === 1)
        || ($code !== '' && $code === (string)$group['invite_code']);
    if ($member && (int)$member['status'] === 1) {
        $canJoin = true;
    }
    $owners = group_users_brief([(int)$group['owner_id']]);
    json_ok([
        'group' => group_public($group, $uid, false),
        'owner' => $owners[(int)$group['owner_id']] ?? null,
        'my_status' => $member ? (int)$member['status'] : 0,
        'can_join' => $canJoin,
    ]);
}

function api_group_join(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $group = group_find($id);
    if (!$group) {
        json_fail('群聊不存在', 404, 404);
    }
    group_require_alive($group);
    $code = trim((string)input('code'));
    $exist = group_member_row($id, $uid);
    if ($exist && (int)$exist['status'] === 1) {
        json_ok(['group' => group_public($group, $uid), 'joined' => true], '已经在群里了');
    }
    if ($exist && (int)$exist['status'] === 2) {
        json_fail('已提交入群申请，等待管理员审核', 409, 409);
    }
    $maxMembers = (int)$group['max_members'] ?: 200;
    if (group_member_count($id) >= $maxMembers) {
        json_fail('群成员已满');
    }
    $mode = (int)$group['join_mode'];
    $byCode = $code !== '' && $code === (string)$group['invite_code'];
    if ($mode === 2 && !$byCode) {
        json_fail('本群仅凭邀请或群二维码加入');
    }
    $status = $mode === 1 && !$byCode ? 2 : 1;
    if ($exist) {
        db()->prepare('UPDATE chat_group_members SET status = ? WHERE group_id = ? AND user_id = ?')->execute([$status, $id, $uid]);
    } else {
        db()->prepare('INSERT INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 0, ?, NOW())')->execute([$id, $uid, $status]);
    }
    if ($status === 1) {
        group_system_message($id, ($user['nickname'] ?: $user['username']) . ' 加入了群聊');
        db()->prepare('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?')->execute([$id]);
        ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
        json_ok(['group' => group_public(group_find($id), $uid), 'joined' => true], '已加入群聊');
    }
    json_ok(['group' => group_public($group, $uid), 'joined' => false, 'pending' => true], '已提交入群申请，等待管理员审核');
}

/* ------------------------------------------------------------------ 群消息 */

function api_group_messages(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group, $member] = group_require_member($id, $uid);
    $afterId = max(0, int_input('after_id', 0));
    $limit = 100;
    $st = db()->prepare('SELECT * FROM chat_group_messages WHERE group_id = ? AND id > ? ORDER BY id DESC LIMIT ' . $limit);
    $st->execute([$id, $afterId]);
    $rows = array_reverse($st->fetchAll());
    $newest = 0;
    foreach ($rows as $r) {
        $newest = max($newest, (int)$r['id']);
    }
    if ($newest > 0) {
        db()->prepare('UPDATE chat_group_members SET last_read_id = GREATEST(last_read_id, ?) WHERE group_id = ? AND user_id = ?')
            ->execute([$newest, $id, $uid]);
    }
    $fileIds = [];
    $senderIds = [];
    foreach ($rows as $r) {
        if ((int)$r['file_id'] > 0) {
            $fileIds[] = (int)$r['file_id'];
        }
        if ((int)$r['user_id'] > 0) {
            $senderIds[] = (int)$r['user_id'];
        }
    }
    $fileMap = [];
    if ($fileIds) {
        $in = implode(',', array_fill(0, count($fileIds), '?'));
        $fst = db()->prepare("SELECT * FROM chat_group_files WHERE id IN ($in)");
        $fst->execute(array_values(array_unique($fileIds)));
        foreach ($fst->fetchAll() as $fr) {
            $fileMap[(int)$fr['id']] = group_file_public($fr);
        }
    }
    $userMap = group_users_brief($senderIds);
    $memberNicks = [];
    $mst = db()->prepare('SELECT user_id, nickname, role FROM chat_group_members WHERE group_id = ? AND status = 1');
    $mst->execute([$id]);
    foreach ($mst->fetchAll() as $mr) {
        $memberNicks[(int)$mr['user_id']] = ['nickname' => (string)$mr['nickname'], 'role' => (int)$mr['role']];
    }
    $list = [];
    foreach ($rows as $r) {
        $sid = (int)$r['user_id'];
        $sender = $userMap[$sid] ?? null;
        $mInfo = $memberNicks[$sid] ?? null;
        $list[] = [
            'id' => (int)$r['id'],
            'group_id' => (int)$r['group_id'],
            'user_id' => $sid,
            'content' => (string)$r['content'],
            'type' => (string)$r['type'],
            'images' => content_images_public($r['images'] ?? null),
            'voice' => content_voice_public($r['voice'] ?? null),
            'file' => (int)$r['file_id'] > 0 ? ($fileMap[(int)$r['file_id']] ?? null) : null,
            'created_at' => (string)$r['created_at'],
            'sender' => $sender,
            'sender_group_nickname' => $mInfo ? $mInfo['nickname'] : '',
            'sender_role' => $mInfo ? $mInfo['role'] : 0,
        ];
    }
    $group = group_find($id);
    json_ok([
        'list' => $list,
        'group' => group_public($group, $uid),
        'mine' => ['role' => (int)$member['role'], 'nickname' => (string)$member['nickname']],
    ]);
}

function group_send_guard(int $id, int $uid): array
{
    [$group, $member] = group_require_member($id, $uid);
    [$muted, , $reason] = group_is_muted($group, $member);
    if ($muted) {
        json_fail($reason, 403, 403);
    }
    return [$group, $member];
}

function api_group_send(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    group_send_guard($id, $uid);
    $content = trim((string)input('content'));
    $images = content_images_normalize(input('images', []), 6);
    $voice = content_voice_normalize(input('voice'));
    if ($voice) {
        $content = '';
        $images = [];
    }
    if ($content === '' && !$images && !$voice) {
        json_fail('消息内容不能为空');
    }
    if (mb_strlen($content) > 1000) {
        json_fail('群消息最多 1000 字');
    }
    $type = $voice ? 'voice' : ($images && $content === '' ? 'image' : 'text');
    $st = db()->prepare('INSERT INTO chat_group_messages (group_id, user_id, content, images, voice, type, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())');
    $st->execute([$id, $uid, $content, content_images_store($images), content_voice_store($voice), $type]);
    db()->prepare('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?')->execute([$id]);
    $msgId = (int)db()->lastInsertId();
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['id' => $msgId], '已发送');
}

function api_group_upload_file(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group] = group_send_guard($id, $uid);
    $file = $_FILES['file'] ?? $_FILES['image'] ?? null;
    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_fail('请选择要上传的文件');
    }
    $quotaMb = group_quota_effective($group);
    $maxBytes = $quotaMb * 1024 * 1024;
    $size = (int)($file['size'] ?? 0);
    if ($size <= 0) {
        json_fail('文件为空');
    }
    if ($size > $maxBytes) {
        json_fail('文件不能超过 ' . $quotaMb . 'MB（群附件额度）');
    }
    $ext = strtolower(pathinfo((string)$file['name'], PATHINFO_EXTENSION));
    $allowExt = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'pdf', 'txt', 'md', 'zip', 'rar', '7z', 'tar', 'gz', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'mp3', 'mp4', 'wav', 'amr', 'apk', 'json', 'xml', 'epub'];
    if ($ext === '' || !in_array($ext, $allowExt, true)) {
        json_fail('不支持的文件类型：' . ($ext ?: '未知'));
    }
    $path = save_upload($file, 'groups', [$ext], $maxBytes);
    $name = mb_substr(trim((string)$file['name']), 0, 120);
    db()->prepare('INSERT INTO chat_group_files (group_id, user_id, name, ext, size, path, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())')
        ->execute([$id, $uid, $name, $ext, $size, $path]);
    $fileId = (int)db()->lastInsertId();
    db()->prepare("INSERT INTO chat_group_messages (group_id, user_id, content, file_id, type, created_at) VALUES (?, ?, ?, ?, 'file', NOW())")
        ->execute([$id, $uid, $name, $fileId]);
    $msgId = (int)db()->lastInsertId();
    db()->prepare('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?')->execute([$id]);
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok([
        'id' => $msgId,
        'file' => [
            'id' => $fileId,
            'name' => $name,
            'ext' => $ext,
            'size' => $size,
            'url' => upload_url($path),
        ],
    ], '已上传');
}

/* ------------------------------------------------------------------ 管理操作 */

function api_group_set_role(int $id, int $memberUserId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    group_require_owner($id, $uid);
    if ($memberUserId === $uid) {
        json_fail('不能修改自己的群主身份');
    }
    $target = group_member_row($id, $memberUserId);
    if (!$target || (int)$target['status'] !== 1) {
        json_fail('该成员不在群里');
    }
    $role = int_input('role', 0) === 1 ? 1 : 0;
    db()->prepare('UPDATE chat_group_members SET role = ? WHERE group_id = ? AND user_id = ?')->execute([$role, $id, $memberUserId]);
    $owner = $user['nickname'] ?: $user['username'];
    $who = $target['nickname'] ?: ('用户' . $memberUserId);
    group_system_message($id, $role === 1 ? "{$owner} 将 {$who} 设为管理员" : "{$owner} 取消了 {$who} 的管理员身份");
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['role' => $role], $role === 1 ? '已设为管理员' : '已取消管理员');
}

function api_group_mute_member(int $id, int $memberUserId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group, $me] = group_require_admin($id, $uid);
    $target = group_member_row($id, $memberUserId);
    if (!$target || (int)$target['status'] !== 1) {
        json_fail('该成员不在群里');
    }
    $targetRole = (int)$target['role'];
    if ($targetRole === 2) {
        json_fail('不能禁言群主');
    }
    if ((int)$me['role'] !== 2 && $targetRole === 1) {
        json_fail('管理员不能禁言其他管理员');
    }
    $minutes = int_input('minutes', 0);
    if ($minutes <= 0) {
        db()->prepare('UPDATE chat_group_members SET muted_until = NULL WHERE group_id = ? AND user_id = ?')->execute([$id, $memberUserId]);
        ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
        json_ok(['muted' => false], '已解除禁言');
    }
    $minutes = min($minutes, 43200);
    db()->prepare('UPDATE chat_group_members SET muted_until = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE group_id = ? AND user_id = ?')
        ->execute([$minutes, $id, $memberUserId]);
    $label = $minutes >= 60 ? (round($minutes / 60, 1) . ' 小时') : ($minutes . ' 分钟');
    $owner = $user['nickname'] ?: $user['username'];
    $who = $target['nickname'] ?: ('用户' . $memberUserId);
    group_system_message($id, "{$owner} 将 {$who} 禁言 {$label}");
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['muted' => true, 'minutes' => $minutes], "已禁言 {$label}");
}

function api_group_mute_all(int $id): void
{
    $user = require_user();
    [$group, $me] = group_require_admin($id, (int)$user['id']);
    $on = int_input('muted_all', 0) ? 1 : 0;
    db()->prepare('UPDATE chat_groups SET muted_all = ?, updated_at = NOW() WHERE id = ?')->execute([$on, $id]);
    $owner = $user['nickname'] ?: $user['username'];
    group_system_message($id, $on ? "{$owner} 开启了全员禁言" : "{$owner} 关闭了全员禁言");
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['muted_all' => $on, 'group' => group_public(group_find($id), (int)$user['id'])], $on ? '已开启全员禁言' : '已关闭全员禁言');
}

function api_group_kick(int $id, int $memberUserId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group, $me] = group_require_admin($id, $uid);
    if ($memberUserId === $uid) {
        json_fail('不能移出自己，请使用退出群聊');
    }
    $target = group_member_row($id, $memberUserId);
    if (!$target || (int)$target['status'] !== 1) {
        json_fail('该成员不在群里');
    }
    if ((int)$target['role'] === 2) {
        json_fail('不能移出群主');
    }
    if ((int)$me['role'] !== 2 && (int)$target['role'] === 1) {
        json_fail('管理员不能移出其他管理员');
    }
    db()->prepare('UPDATE chat_group_members SET status = 0, role = 0, muted_until = NULL WHERE group_id = ? AND user_id = ?')
        ->execute([$id, $memberUserId]);
    $owner = $user['nickname'] ?: $user['username'];
    $who = $target['nickname'] ?: ('用户' . $memberUserId);
    group_system_message($id, "{$owner} 将 {$who} 移出了群聊");
    ws_emit(array_merge(group_active_member_ids($id), [$memberUserId]), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['removed' => true], '已移出群聊');
}

function api_group_set_nickname(int $id, int $memberUserId): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [, $me] = group_require_member($id, $uid);
    if ($memberUserId !== $uid && (int)$me['role'] < 1) {
        json_fail('只有群主或管理员可以修改他人群昵称', 403, 403);
    }
    $target = group_member_row($id, $memberUserId);
    if (!$target || (int)$target['status'] !== 1) {
        json_fail('该成员不在群里');
    }
    $nick = trim((string)input('nickname'));
    if (mb_strlen($nick) > 20) {
        json_fail('群昵称最多 20 个字');
    }
    db()->prepare('UPDATE chat_group_members SET nickname = ? WHERE group_id = ? AND user_id = ?')->execute([$nick, $id, $memberUserId]);
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['nickname' => $nick], '已保存群昵称');
}

function api_group_approve(int $id, int $memberUserId): void
{
    $user = require_user();
    [$group] = group_require_admin($id, (int)$user['id']);
    $target = group_member_row($id, $memberUserId);
    if (!$target || (int)$target['status'] !== 2) {
        json_fail('没有待审核的申请');
    }
    $action = trim((string)input('action', 'approve'));
    if ($action === 'reject') {
        db()->prepare('UPDATE chat_group_members SET status = 0 WHERE group_id = ? AND user_id = ?')->execute([$id, $memberUserId]);
        json_ok(['approved' => false], '已拒绝');
    }
    $maxMembers = (int)$group['max_members'] ?: 200;
    if (group_member_count($id) >= $maxMembers) {
        json_fail('群成员已满');
    }
    db()->prepare('UPDATE chat_group_members SET status = 1 WHERE group_id = ? AND user_id = ?')->execute([$id, $memberUserId]);
    group_system_message($id, ($target['nickname'] ?: ('用户' . $memberUserId)) . ' 加入了群聊');
    ws_emit(array_merge(group_active_member_ids($id), [$memberUserId]), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['approved' => true], '已同意入群');
}

function api_group_leave(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    [$group, $member] = group_require_member($id, $uid);
    if ((int)$member['role'] === 2) {
        json_fail('群主不能直接退出，请先解散群聊');
    }
    db()->prepare('UPDATE chat_group_members SET status = 0, role = 0, muted_until = NULL WHERE group_id = ? AND user_id = ?')
        ->execute([$id, $uid]);
    group_system_message($id, ($user['nickname'] ?: $user['username']) . ' 退出了群聊');
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['left' => true], '已退出群聊');
}

function api_group_dissolve(int $id): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    group_require_owner($id, $uid);
    db()->prepare('UPDATE chat_groups SET status = 0, updated_at = NOW() WHERE id = ?')->execute([$id]);
    group_system_message($id, '群主已解散群聊');
    ws_emit(group_active_member_ids($id), ['type' => 'group_update', 'group_id' => $id]);
    json_ok(['dissolved' => true], '群聊已解散');
}
