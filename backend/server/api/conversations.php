<?php
/**
 * 消息页会话偏好：置顶 / 免打扰 / 隐藏（删除该聊天，不删好友与群）/ 标为未读。
 * 仅隐藏会话形式，不清除聊天记录；对方再发消息或从联系人 / 群聊里还能重新打开。
 */

function api_conversation_prefs_list(): void
{
    $user = require_user();
    $st = db()->prepare('SELECT scene, target_id, pinned, muted, hidden, unread_mark, updated_at FROM conversation_prefs WHERE user_id = ?');
    $st->execute([(int)$user['id']]);
    $list = [];
    foreach ($st->fetchAll() as $r) {
        $list[] = [
            'scene' => (string)$r['scene'],
            'target_id' => (int)$r['target_id'],
            'pinned' => (int)$r['pinned'],
            'muted' => (int)$r['muted'],
            'hidden' => (int)$r['hidden'],
            'unread_mark' => (int)$r['unread_mark'],
            'updated_at' => (string)$r['updated_at'],
        ];
    }
    json_ok(['list' => $list]);
}

function api_conversation_prefs_set(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $scene = trim((string)input('scene'));
    $targetId = int_input('target_id', 0);
    if (!in_array($scene, ['dm', 'group'], true) || $targetId <= 0) {
        json_fail('会话标识不合法');
    }
    $target = null;
    if ($scene === 'dm') {
        $st = db()->prepare('SELECT id, username, nickname FROM users WHERE id = ? LIMIT 1');
        $st->execute([$targetId]);
        $target = $st->fetch();
        if (!$target || $targetId === $uid) {
            json_fail('用户不存在', 404, 404);
        }
    } else {
        $st = db()->prepare('SELECT id FROM chat_groups WHERE id = ? AND status = 1 LIMIT 1');
        $st->execute([$targetId]);
        if (!$st->fetch()) {
            json_fail('群聊不存在或已解散', 404, 404);
        }
        $m = group_member_row($targetId, $uid);
        if (!$m || (int)$m['status'] !== 1) {
            json_fail('你不在这个群里', 403, 403);
        }
    }
    $existSt = db()->prepare('SELECT * FROM conversation_prefs WHERE user_id = ? AND scene = ? AND target_id = ? LIMIT 1');
    $existSt->execute([$uid, $scene, $targetId]);
    $row = $existSt->fetch();
    $fields = ['pinned', 'muted', 'hidden', 'unread_mark'];
    $data = [
        'pinned' => $row ? (int)$row['pinned'] : 0,
        'muted' => $row ? (int)$row['muted'] : 0,
        'hidden' => $row ? (int)$row['hidden'] : 0,
        'unread_mark' => $row ? (int)$row['unread_mark'] : 0,
    ];
    foreach ($fields as $f) {
        $v = input($f, null);
        if ($v !== null) {
            $data[$f] = (int)$v ? 1 : 0;
        }
    }
    if ($row) {
        db()->prepare('UPDATE conversation_prefs SET pinned = ?, muted = ?, hidden = ?, unread_mark = ?, updated_at = NOW() WHERE id = ?')
            ->execute([$data['pinned'], $data['muted'], $data['hidden'], $data['unread_mark'], (int)$row['id']]);
    } else {
        db()->prepare('INSERT INTO conversation_prefs (user_id, scene, target_id, pinned, muted, hidden, unread_mark, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())')
            ->execute([$uid, $scene, $targetId, $data['pinned'], $data['muted'], $data['hidden'], $data['unread_mark']]);
    }
    $read = db()->prepare('SELECT scene, target_id, pinned, muted, hidden, unread_mark, updated_at FROM conversation_prefs WHERE user_id = ? AND scene = ? AND target_id = ?');
    $read->execute([$uid, $scene, $targetId]);
    $saved = $read->fetch();
    json_ok([
        'pref' => [
            'scene' => (string)$saved['scene'],
            'target_id' => (int)$saved['target_id'],
            'pinned' => (int)$saved['pinned'],
            'muted' => (int)$saved['muted'],
            'hidden' => (int)$saved['hidden'],
            'unread_mark' => (int)$saved['unread_mark'],
            'updated_at' => (string)$saved['updated_at'],
        ],
    ], '已更新');
}
