<?php
/**
 * 活动中心。
 *
 * 四种形态：
 *   post  图文活动，跟帖子一样看正文和图
 *   wheel 大转盘
 *   egg   砸金蛋
 *   lotto 抽签
 *
 * 后三种只是表现不同，本质都是按权重抽奖：前端把结果转到对应奖品上。
 * 获奖判定全在服务端，前端传来的 index 只用于展示，不参与抽奖。
 */

function activity_kinds(): array
{
    return ['post' => '图文活动', 'wheel' => '大转盘', 'egg' => '砸金蛋', 'lotto' => '抽签'];
}

function activity_live(array $r): bool
{
    if ((int)($r['status'] ?? 0) !== 1) {
        return false;
    }
    $now = time();
    if (!empty($r['start_at']) && strtotime((string)$r['start_at']) > $now) {
        return false;
    }
    if (!empty($r['end_at']) && strtotime((string)$r['end_at']) < $now) {
        return false;
    }
    return true;
}

function activity_public(array $r, bool $detail = false): array
{
    $images = [];
    foreach ((array)json_decode((string)($r['images'] ?? '[]'), true) as $one) {
        $one = trim((string)$one);
        if ($one !== '') {
            $images[] = upload_url($one);
        }
    }
    $item = [
        'id' => (int)$r['id'],
        'title' => (string)$r['title'],
        'subtitle' => (string)($r['subtitle'] ?? ''),
        'cover' => upload_url((string)($r['cover'] ?? '')),
        'kind' => (string)$r['kind'],
        'kind_label' => activity_kinds()[(string)$r['kind']] ?? '活动',
        'content' => (string)($r['content'] ?? ''),
        'images' => $images,
        'cost_coin' => (int)$r['cost_coin'],
        'per_day' => (int)$r['per_day'],
        'start_at' => $r['start_at'] ?? null,
        'end_at' => $r['end_at'] ?? null,
        'status' => (int)$r['status'],
        'is_live' => activity_live($r),
        'sort' => (int)$r['sort'],
    ];
    return $item;
}

function activity_prize_public(array $p, int $index): array
{
    $kind = (string)$p['kind'];
    $value = (float)$p['value'];
    $label = $p['name'];
    return [
        'id' => (int)$p['id'],
        'index' => $index,
        'name' => $label,
        'kind' => $kind,
        'value' => number_format($value, 2, '.', ''),
        'value_text' => $kind === 'coin'
            ? (int)$value . ' 回生点'
            : ($kind === 'balance' ? '￥' . number_format($value, 2) : ($kind === 'coupon' ? '优惠券' : '')),
        'left' => (int)$p['stock'] < 0 ? -1 : max(0, (int)$p['stock'] - (int)$p['issued']),
    ];
}

function api_activity_list(): void
{
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    // audience_user_id > 0 的活动只给指定用户看，方便单独测试
    $stmt = db()->prepare(
        'SELECT * FROM activities WHERE status = 1 AND (audience_user_id = 0 OR audience_user_id = ?)
         ORDER BY sort DESC, id DESC LIMIT 50'
    );
    $stmt->execute([$viewerId]);
    $rows = $stmt->fetchAll();
    $list = [];
    foreach ($rows as $row) {
        $item = activity_public($row);
        if ($item['kind'] !== 'post') {
            $cnt = db()->prepare('SELECT COUNT(*) FROM activity_prizes WHERE activity_id = ?');
            $cnt->execute([(int)$row['id']]);
            $item['prize_count'] = (int)$cnt->fetchColumn();
        }
        $list[] = $item;
    }
    json_ok(['list' => $list]);
}

/** 我的奖品 / 抽奖记录：当前用户在所有活动里的中奖流水 */
function api_activity_records(): void
{
    $user = require_user();
    $uid = (int)$user['id'];
    $stmt = db()->prepare(
        'SELECT l.id, l.activity_id, l.prize_id, l.prize_name, l.kind, l.value, l.created_at,
                a.title AS activity_title, a.kind AS activity_kind
         FROM activity_logs l
         LEFT JOIN activities a ON a.id = l.activity_id
         WHERE l.user_id = ?
         ORDER BY l.id DESC
         LIMIT 200'
    );
    $stmt->execute([$uid]);
    $list = [];
    foreach ($stmt->fetchAll() as $r) {
        $kind = (string)$r['kind'];
        $value = (float)$r['value'];
        $valueText = '';
        if ($kind === 'coin' && $value > 0) {
            $valueText = '+' . (int)$value . ' 回生点';
        } elseif ($kind === 'balance' && $value > 0) {
            $valueText = '+￥' . number_format($value, 2, '.', '');
        } elseif ($kind === 'coupon') {
            $valueText = '优惠券';
        }
        $list[] = [
            'id' => (int)$r['id'],
            'activity_id' => (int)$r['activity_id'],
            'activity_title' => (string)($r['activity_title'] ?? ''),
            'activity_kind' => (string)($r['activity_kind'] ?? ''),
            'prize_name' => (string)$r['prize_name'],
            'kind' => $kind,
            'value' => $value,
            'value_text' => $valueText,
            'is_win' => in_array($kind, ['coin', 'balance', 'coupon'], true) && $r['prize_name'] !== '谢谢参与',
            'created_at' => (string)$r['created_at'],
        ];
    }
    $total = count($list);
    json_ok(['list' => $list, 'total' => $total]);
}

function api_activity_detail(int $id): void
{
    $stmt = db()->prepare('SELECT * FROM activities WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('活动不存在或已下线', 404, 404);
    }
    $viewer = current_user();
    if ((int)($row['audience_user_id'] ?? 0) > 0 && (int)$row['audience_user_id'] !== (int)($viewer['id'] ?? 0)) {
        json_fail('活动不存在或已下线', 404, 404);
    }

    $item = activity_public($row, true);
    $prizes = [];
    $pStmt = db()->prepare('SELECT * FROM activity_prizes WHERE activity_id = ? ORDER BY id ASC');
    $pStmt->execute([$id]);
    $i = 0;
    foreach ($pStmt->fetchAll() as $p) {
        $prizes[] = activity_prize_public($p, $i);
        $i++;
    }
    $item['prizes'] = $prizes;

    // 今天还能抽几次；per_day = 0 表示不限
    $left = -1;
    $user = current_user();
    if ($user) {
        $item['my_coin'] = (int)$user['coin'];
        if ((int)$row['per_day'] > 0) {
            $c = db()->prepare(
                'SELECT COUNT(*) FROM activity_logs WHERE activity_id = ? AND user_id = ? AND created_at >= CURDATE()'
            );
            $c->execute([$id, (int)$user['id']]);
            $left = max(0, (int)$row['per_day'] - (int)$c->fetchColumn());
        }
    }
    $item['left_today'] = $left;

    // 最近中奖的人，给页面一条滚动播报
    $w = db()->prepare(
        'SELECT l.prize_name, l.created_at, u.nickname, u.username, u.avatar
         FROM activity_logs l INNER JOIN users u ON u.id = l.user_id
         WHERE l.activity_id = ? AND l.kind <> "" ORDER BY l.id DESC LIMIT 12'
    );
    $w->execute([$id]);
    $winners = [];
    foreach ($w->fetchAll() as $wRow) {
        $winners[] = [
            'name' => $wRow['nickname'] ?: $wRow['username'],
            'avatar' => upload_url((string)$wRow['avatar']),
            'prize' => $wRow['prize_name'],
            'at' => $wRow['created_at'],
        ];
    }
    $item['winners'] = $winners;

    json_ok(['activity' => $item]);
}

/** 按权重抽一个还有库存的奖品，抽不到返回 null */
function activity_pick_prize(int $activityId): ?array
{
    $stmt = db()->prepare('SELECT * FROM activity_prizes WHERE activity_id = ? ORDER BY id ASC');
    $stmt->execute([$activityId]);
    $pool = [];
    $total = 0;
    foreach ($stmt->fetchAll() as $p) {
        $left = (int)$p['stock'] < 0 ? PHP_INT_MAX : (int)$p['stock'] - (int)$p['issued'];
        $weight = max(0, (int)$p['weight']);
        if ($left <= 0 || $weight <= 0) {
            continue;
        }
        $pool[] = $p;
        $total += $weight;
    }
    if ($total <= 0) {
        return null;
    }
    $hit = random_int(1, $total);
    $acc = 0;
    foreach ($pool as $p) {
        $acc += max(0, (int)$p['weight']);
        if ($hit <= $acc) {
            return $p;
        }
    }
    return $pool[count($pool) - 1];
}

function api_activity_draw(int $id): void
{
    $user = require_user();
    pay_guard($user);
    $uid = (int)$user['id'];

    $stmt = db()->prepare('SELECT * FROM activities WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $act = $stmt->fetch();
    if (!$act) {
        json_fail('活动不存在', 404, 404);
    }
    if ((int)($act['audience_user_id'] ?? 0) > 0 && (int)$act['audience_user_id'] !== $uid) {
        json_fail('活动不存在', 404, 404);
    }
    if ((string)$act['kind'] === 'post') {
        json_fail('这是图文活动，不需要抽奖');
    }
    if (!activity_live($act)) {
        json_fail('活动还没开始或已经结束');
    }

    $cost = max(0, (int)$act['cost_coin']);
    $perDay = max(0, (int)$act['per_day']);
    $pdo = db();
    $pdo->beginTransaction();
    try {
        // 锁用户行，扣点数 / 发奖励在同一把锁里完成
        $uStmt = $pdo->prepare('SELECT id, coin FROM users WHERE id = ? FOR UPDATE');
        $uStmt->execute([$uid]);
        $me = $uStmt->fetch();
        if (!$me) {
            throw new RuntimeException('账号不存在');
        }
        $coin = (int)$me['coin'];

        if ($perDay > 0) {
            $c = $pdo->prepare(
                'SELECT COUNT(*) FROM activity_logs WHERE activity_id = ? AND user_id = ? AND created_at >= CURDATE()'
            );
            $c->execute([$id, $uid]);
            if ((int)$c->fetchColumn() >= $perDay) {
                throw new RuntimeException('今天的次数已经用完了');
            }
        }
        if ($cost > 0) {
            if ($coin < $cost) {
                throw new RuntimeException('回生点不够，这次需要 ' . $cost . ' 点');
            }
            $coin -= $cost;
            $pdo->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$coin, $uid]);
            coin_log($uid, 'activity_draw', '参与活动《' . body_preview((string)$act['title'], 20) . '》', -$cost, $coin);
        }

        $prize = activity_pick_prize($id);
        $index = -1;
        $prizeName = '谢谢参与';
        $kind = 'none';
        $value = 0.0;

        if ($prize) {
            $prizeName = (string)$prize['name'];
            $kind = (string)$prize['kind'];
            $value = (float)$prize['value'];

            // 有库存的奖品先占坑，占不到就按没中奖算
            if ((int)$prize['stock'] >= 0) {
                $ok = $pdo->prepare(
                    'UPDATE activity_prizes SET issued = issued + 1 WHERE id = ? AND issued < stock'
                );
                $ok->execute([(int)$prize['id']]);
                if ($ok->rowCount() === 0) {
                    $kind = 'none';
                    $value = 0.0;
                    $prizeName = '谢谢参与';
                }
            } else {
                $pdo->prepare('UPDATE activity_prizes SET issued = issued + 1 WHERE id = ?')->execute([(int)$prize['id']]);
            }

            // 定位到前端要停的那个格子
            $idxStmt = $pdo->prepare('SELECT id FROM activity_prizes WHERE activity_id = ? ORDER BY id ASC');
            $idxStmt->execute([$id]);
            $pos = 0;
            foreach ($idxStmt->fetchAll() as $row) {
                if ((int)$row['id'] === (int)$prize['id']) {
                    $index = $pos;
                    break;
                }
                $pos++;
            }
        }

        $issuedText = '';
        if ($kind === 'coin' && $value > 0) {
            $coin += (int)$value;
            $pdo->prepare('UPDATE users SET coin = ? WHERE id = ?')->execute([$coin, $uid]);
            coin_log($uid, 'activity_win', '活动奖励：' . $prizeName, (int)$value, $coin);
            $issuedText = '回生点 +' . (int)$value;
        } elseif ($kind === 'balance' && $value > 0) {
            balance_change($uid, $value, 'activity_win', '活动奖励：' . $prizeName);
            $issuedText = '余额 +￥' . number_format($value, 2);
        } elseif ($kind === 'coupon' && (int)$prize['coupon_id'] > 0) {
            $ucId = coupon_issue((int)$prize['coupon_id'], $uid, 'activity');
            if ($ucId) {
                $issuedText = '优惠券已放进卡包';
            } else {
                $kind = 'none';
                $issuedText = '';
            }
        }

        $pdo->prepare(
            'INSERT INTO activity_logs (activity_id, user_id, prize_id, prize_name, kind, value, created_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())'
        )->execute([$id, $uid, (int)($prize['id'] ?? 0), $prizeName, $kind, $value]);

        $pdo->commit();

        $left = -1;
        if ($perDay > 0) {
            $c = $pdo->prepare(
                'SELECT COUNT(*) FROM activity_logs WHERE activity_id = ? AND user_id = ? AND created_at >= CURDATE()'
            );
            $c->execute([$id, $uid]);
            $left = max(0, $perDay - (int)$c->fetchColumn());
        }

        json_ok([
            'prize' => [
                'id' => (int)($prize['id'] ?? 0),
                'index' => $index,
                'name' => $prizeName,
                'kind' => $kind,
                'value' => number_format($value, 2, '.', ''),
                'text' => $issuedText,
            ],
            'left_today' => $left,
            'coin' => $coin,
        ], $issuedText !== '' ? '恭喜获得：' . $prizeName : '这次没中，再来一次');
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if ($e instanceof RuntimeException) {
            json_fail($e->getMessage());
        }
        json_fail('抽奖失败，请稍后再试');
    }
}
