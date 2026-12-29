<?php
/**
 * 源码相关接口
 */

function source_list_query(string $where, array $params, string $order, int $limit = 0, int $offset = 0): array
{
    $viewerId = current_user()['id'] ?? 0;
    $sql = 'SELECT s.*, t.name AS type_name,
                u.id AS author_id, u.username AS author_username, u.nickname AS author_nickname,
                u.avatar AS author_avatar, u.heat AS author_heat, u.vip_level AS author_vip,
                u.level AS author_level, u.exp AS author_exp,
                (SELECT COUNT(*) FROM favorites f WHERE f.source_id = s.id AND f.user_id = ' . (int)$viewerId . ') AS favorited
            FROM sources s
            LEFT JOIN types t ON t.id = s.type_id
            LEFT JOIN users u ON u.id = s.user_id
            WHERE ' . $where . ' ORDER BY ' . $order;
    if ($limit > 0) {
        $sql .= ' LIMIT ' . (int)$offset . ',' . (int)$limit;
    }
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchAll();
}

function source_count(string $where, array $params): int
{
    $stmt = db()->prepare('SELECT COUNT(*) AS c FROM sources s WHERE ' . $where);
    $stmt->execute($params);
    return (int)$stmt->fetch()['c'];
}

function api_source_list(): void
{
    [$page, $per, $offset] = page_meta();
    $where = ['s.status = 1'];
    $params = [];

    $type = (string)input('type');
    if ($type !== '' && $type !== 'all') {
        if (ctype_digit($type)) {
            $where[] = 's.type_id = ?';
            $params[] = (int)$type;
        } else {
            $where[] = 's.type_id = (SELECT id FROM types WHERE slug = ? LIMIT 1)';
            $params[] = $type;
        }
    }
    $keyword = (string)input('keyword');
    if ($keyword !== '') {
        $where[] = '(s.title LIKE ? OR s.intro LIKE ? OR s.tags LIKE ?)';
        $like = '%' . $keyword . '%';
        array_push($params, $like, $like, $like);
    }
    $userId = int_input('user_id');
    if ($userId > 0) {
        $where[] = 's.user_id = ?';
        $params[] = $userId;
    }
    $sort = (string)input('sort', 'new');
    $orders = [
        'new' => 's.created_at DESC, s.id DESC',
        'hot' => 's.download_count DESC, s.id DESC',
        'fav' => 's.favorite_count DESC, s.id DESC',
        'price' => 's.price ASC, s.id DESC',
    ];
    $order = $orders[$sort] ?? $orders['new'];
    $whereSql = implode(' AND ', $where);

    $rows = source_list_query($whereSql, $params, $order, $per, $offset);
    $total = source_count($whereSql, $params);
    json_ok([
        'list' => array_map(fn($r) => source_public($r), $rows),
        'page' => $page,
        'per' => $per,
        'total' => $total,
        'has_more' => $offset + count($rows) < $total,
    ]);
}

function api_source_detail(int $id): void
{
    db()->prepare('UPDATE sources SET view_count = view_count + 1 WHERE id = ?')->execute([$id]);
    $rows = source_list_query('s.id = ? AND s.status = 1', [$id], 's.id DESC', 1);
    if (!$rows) {
        json_fail('源码不存在或已下架', 404, 404);
    }
    $viewer = current_user();
    $viewerId = (int)($viewer['id'] ?? 0);
    $isOwner = $viewerId > 0 && $viewerId === (int)$rows[0]['user_id'];
    if ($viewerId > 0) {
        try {
            level_trigger_daily($viewerId, 'watch', 5, '每日浏览社区内容');
        } catch (Throwable $e) {
            // 等级模块异常不影响详情访问
        }
    }
    $item = source_public($rows[0], true);
    $item['is_owner'] = $isOwner;
    $item['purchased'] = $isOwner || source_paid_by($viewerId, $id);
    // 平台抽成比例：后台开启才返回；为 0 / 未开启时 APP 不展示
    $commissionRate = app_config('source_commission_enabled', '0') === '1'
        ? max(0, min(100, (float)app_config('source_commission_percent', '0')))
        : 0;
    $item['commission_percent'] = $commissionRate > 0 ? $commissionRate : 0;
    $vipDiscount = vip_discount_percent((int)($viewer['vip_level'] ?? 0));
    if ($item['price_currency'] === 'balance') {
        // 余额是现金，不参与 VIP 折扣
        $item['vip_discount'] = 0;
        $item['vip_price'] = (float)$item['price_balance'];
    } else {
        $item['vip_discount'] = (int)$item['price'] > 0 ? $vipDiscount : 0;
        $item['vip_price'] = $item['vip_discount'] > 0
            ? max(1, (int)floor((int)$item['price'] * (100 - $vipDiscount) / 100))
            : (int)$item['price'];
    }
    json_ok(['source' => $item]);
}

/** 用户是否已购买某个付费源码 */
function source_paid_by(int $userId, int $sourceId): bool
{
    if ($userId <= 0 || $sourceId <= 0) {
        return false;
    }
    $stmt = db()->prepare('SELECT id FROM source_orders WHERE user_id = ? AND source_id = ? LIMIT 1');
    $stmt->execute([$userId, $sourceId]);
    return (bool)$stmt->fetch();
}

function api_source_create(): void
{
    $user = require_user();
    $title = (string)input('title');
    if (mb_strlen($title) < 2) {
        json_fail('请填写源码名称（至少 2 个字）');
    }
    $typeId = int_input('type_id');
    if ($typeId <= 0) {
        json_fail('请选择分类');
    }
    $kind = (string)input('kind', 'source') === 'app' ? 'app' : 'source';
    // 交付方式：file=上传压缩包/APK；link=填写外部链接（需发布者确认来源可信）
    $delivery = (string)input('delivery', 'file') === 'link' ? 'link' : 'file';
    $filePath = '';
    $fileName = '';
    $fileSize = 0;
    $linkUrl = '';
    $linkTrusted = 0;
    if ($delivery === 'link') {
        $linkUrl = trim((string)input('link_url'));
        if ($linkUrl === '') {
            json_fail('请填写下载链接');
        }
        if (mb_strlen($linkUrl) > 500) {
            json_fail('链接过长，最多 500 个字符');
        }
        $parts = parse_url($linkUrl);
        $scheme = strtolower((string)($parts['scheme'] ?? ''));
        if (!in_array($scheme, ['http', 'https'], true) || empty($parts['host'])) {
            json_fail('链接需以 http:// 或 https:// 开头');
        }
        if ((string)input('link_trusted') !== '1') {
            json_fail('请先确认该链接来源可信、且你拥有合法分享权利');
        }
        $fileName = (string)($parts['host'] ?? '外部链接');
        $linkTrusted = 1;
    } else {
        if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
            json_fail($kind === 'app' ? '请上传 APP 安装包（.apk）' : '请上传源码压缩包');
        }
        $fileExt = strtolower(pathinfo((string)$_FILES['file']['name'], PATHINFO_EXTENSION));
        if ($kind === 'app' && $fileExt !== 'apk') {
            json_fail('APP 类型只支持 .apk 安装包');
        }
        if ($kind === 'source' && $fileExt === 'apk') {
            json_fail('APK 安装包请把发布类型切换为 APP');
        }
        $filePath = save_upload($_FILES['file'], 'sources', ['zip', 'rar', '7z', 'tar', 'gz', 'txt', 'pdf', 'apk']);
        $fileName = (string)$_FILES['file']['name'];
        $fileSize = (int)$_FILES['file']['size'];
    }
    $coverPath = '';
    if (isset($_FILES['cover']) && $_FILES['cover']['error'] === UPLOAD_ERR_OK) {
        $coverPath = save_upload($_FILES['cover'], 'covers', ['jpg', 'jpeg', 'png', 'webp'], 8 * 1024 * 1024);
    } else {
        $coverPath = make_gradient_cover($title, (int)$user['id']);
    }
    $screens = [];
    if (!empty($_FILES['screenshots']) && is_array($_FILES['screenshots']['name'])) {
        $count = count($_FILES['screenshots']['name']);
        for ($i = 0; $i < min($count, 5); $i++) {
            if ($_FILES['screenshots']['error'][$i] === UPLOAD_ERR_OK) {
                $screens[] = save_upload([
                    'name' => $_FILES['screenshots']['name'][$i],
                    'tmp_name' => $_FILES['screenshots']['tmp_name'][$i],
                    'size' => $_FILES['screenshots']['size'][$i],
                    'error' => $_FILES['screenshots']['error'][$i],
                ], 'screens', ['jpg', 'jpeg', 'png', 'webp'], 8 * 1024 * 1024);
            }
        }
    }
    $priceCurrency = (string)input('price_currency', 'coin') === 'balance' ? 'balance' : 'coin';
    $priceCoin = $priceCurrency === 'coin' ? max(0, int_input('price')) : 0;
    $priceBalance = $priceCurrency === 'balance' ? round(max(0, (float)input('price_balance')), 2) : 0;
    if ($priceCurrency === 'balance' && $priceBalance <= 0) {
        $priceBalance = 0;
        $priceCurrency = 'coin';
    }
    $stmt = db()->prepare(
        'INSERT INTO sources (user_id, type_id, kind, title, pkg, version, intro, detail, cover, screenshots, file_path, file_name, file_size, link_url, link_trusted, price, price_currency, price_balance, tags, status, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,NOW())'
    );
    $stmt->execute([
        (int)$user['id'],
        $typeId,
        $kind,
        mb_substr($title, 0, 60),
        mb_substr((string)input('pkg'), 0, 100),
        mb_substr((string)input('version', '1.0.0'), 0, 20),
        mb_substr((string)input('intro'), 0, 180),
        (string)input('detail'),
        $coverPath,
        json_encode($screens, JSON_UNESCAPED_SLASHES),
        $filePath,
        $fileName,
        $fileSize,
        $linkUrl,
        $linkTrusted,
        $priceCoin,
        $priceCurrency,
        $priceBalance,
        mb_substr((string)input('tags'), 0, 100),
    ]);
    // 必须先取 id：后面的 UPDATE 会重置 lastInsertId
    $newSourceId = (int)db()->lastInsertId();
    db()->prepare('UPDATE users SET heat = heat + 5 WHERE id = ?')->execute([(int)$user['id']]);
    json_ok(['id' => $newSourceId], '发布成功，已进入源码广场');
}

function api_source_update(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT * FROM sources WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('源码不存在', 404, 404);
    }
    if ((int)$row['user_id'] !== (int)$user['id']) {
        json_fail('只能编辑自己发布的源码', 403, 403);
    }
    $priceCurrency = (string)input('price_currency', $row['price_currency'] ?? 'coin') === 'balance' ? 'balance' : 'coin';
    $priceCoin = $priceCurrency === 'coin' ? max(0, int_input('price', (int)$row['price'])) : 0;
    $priceBalance = $priceCurrency === 'balance'
        ? round(max(0, (float)input('price_balance', $row['price_balance'] ?? 0)), 2)
        : 0;
    db()->prepare(
        'UPDATE sources SET title=?, intro=?, detail=?, type_id=?, version=?, tags=?, price=?, price_currency=?, price_balance=?, updated_at=NOW() WHERE id=?'
    )->execute([
        mb_substr((string)input('title', $row['title']), 0, 60),
        mb_substr((string)input('intro', $row['intro']), 0, 180),
        (string)input('detail', $row['detail']),
        int_input('type_id', (int)$row['type_id']),
        mb_substr((string)input('version', $row['version']), 0, 20),
        mb_substr((string)input('tags', $row['tags']), 0, 100),
        $priceCoin,
        $priceCurrency,
        $priceBalance,
        $id,
    ]);
    json_ok(null, '已保存修改');
}

function api_source_delete(int $id): void
{
    $user = require_user();
    $stmt = db()->prepare('SELECT user_id FROM sources WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('源码不存在', 404, 404);
    }
    if ((int)$row['user_id'] !== (int)$user['id'] && (int)$user['vip_level'] < 9) {
        json_fail('没有删除权限', 403, 403);
    }
    db()->prepare('DELETE FROM sources WHERE id = ?')->execute([$id]);
    json_ok(null, '已删除');
}

function api_source_download(int $id): void
{
    $stmt = db()->prepare('SELECT * FROM sources WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        json_fail('源码不存在', 404, 404);
    }
    $user = current_user();
    $viewerId = (int)($user['id'] ?? 0);
    $isBalance = ($row['price_currency'] ?? 'coin') === 'balance';
    $needPay = $isBalance ? (float)$row['price_balance'] > 0 : (int)$row['price'] > 0;
    if ($needPay && $viewerId !== (int)$row['user_id'] && !source_paid_by($viewerId, $id)) {
        json_fail('请先购买该源码', 403, 403);
    }
    db()->prepare('UPDATE sources SET download_count = download_count + 1 WHERE id = ?')->execute([$id]);
    db()->prepare('INSERT INTO downloads (user_id, source_id, created_at) VALUES (?, ?, NOW())')
        ->execute([(int)($user['id'] ?? 0), $id]);
    if ($user) {
        db()->prepare('UPDATE users SET heat = heat + 1 WHERE id = ?')->execute([(int)$row['user_id']]);
    }
    $linkUrl = trim((string)($row['link_url'] ?? ''));
    $filePath = ltrim((string)($row['file_path'] ?? ''), '/');
    // 文件型源码下发 15 分钟有效的签名地址，不再暴露 /uploads 直链
    $url = $linkUrl !== '' ? $linkUrl : signed_source_file_url($id, $filePath, $viewerId);
    json_ok([
        'url' => $url,
        'file_name' => $row['file_name'] ?: ($row['title'] . '.zip'),
        'downloads' => (int)$row['download_count'] + 1,
        'delivery' => $linkUrl !== '' ? 'link' : 'file',
        'expires_in' => $linkUrl !== '' ? 0 : 900,
    ], '开始下载');
}

/**
 * GET /files/source?sid&uid&exp&sig：校验签名后流式输出源码包（不需要登录态，签名本身即凭证）
 * 签名过期 / 被改动 / 无购买权限一律拒绝；文件放在 storage/uploads 下，nginx 已禁止直连 /uploads/sources/。
 */
function api_source_file(): void
{
    $sid = int_input('sid');
    $uid = int_input('uid');
    $exp = int_input('exp');
    $sig = (string)input('sig', '');
    if ($sid <= 0 || $exp <= 0 || $sig === '') {
        json_fail('下载链接无效', 403, 403);
    }
    if ($exp < time()) {
        json_fail('下载链接已过期，请回到详情页重新点击下载', 403, 403);
    }
    $stmt = db()->prepare('SELECT * FROM sources WHERE id = ? AND status = 1 LIMIT 1');
    $stmt->execute([$sid]);
    $row = $stmt->fetch();
    $filePath = $row ? ltrim((string)($row['file_path'] ?? ''), '/') : '';
    if (!$row || $filePath === '') {
        json_fail('源码不存在', 404, 404);
    }
    $expect = source_file_sign($sid, $uid, $exp, $filePath);
    if (!hash_equals($expect, $sig)) {
        json_fail('下载链接无效', 403, 403);
    }
    // 二次核验权限：签名里的用户必须有购买/作者权限
    $isBalance = ($row['price_currency'] ?? 'coin') === 'balance';
    $needPay = $isBalance ? (float)($row['price_balance'] ?? 0) > 0 : (int)($row['price'] ?? 0) > 0;
    if ($needPay && $uid !== (int)$row['user_id'] && !source_paid_by($uid, $sid)) {
        json_fail('请先购买该源码', 403, 403);
    }
    $base = realpath(UPLOAD_PATH);
    $real = realpath(UPLOAD_PATH . '/' . $filePath);
    if (!$base || !$real || strpos($real, $base . DIRECTORY_SEPARATOR) !== 0 || !is_file($real)) {
        json_fail('文件不存在或已删除', 404, 404);
    }
    $name = trim((string)($row['file_name'] ?? '')) ?: (basename($real));
    while (ob_get_level() > 0) {
        @ob_end_clean();
    }
    $mime = 'application/octet-stream';
    $ext = strtolower(pathinfo($real, PATHINFO_EXTENSION));
    if ($ext === 'txt') {
        $mime = 'text/plain; charset=utf-8';
    } elseif ($ext === 'pdf') {
        $mime = 'application/pdf';
    }
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($real));
    header('Content-Disposition: attachment; filename="' . rawurlencode($name) . '"; filename*=UTF-8\'\'' . rawurlencode($name));
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    $fp = fopen($real, 'rb');
    if ($fp) {
        while (!feof($fp)) {
            echo fread($fp, 262144);
            @flush();
        }
        fclose($fp);
    }
    exit;
}

function api_source_types(): void
{
    $rows = db()->query('SELECT * FROM types ORDER BY sort ASC, id ASC')->fetchAll();
    $types = [['id' => 0, 'name' => '全部', 'slug' => 'all', 'color' => '#0f172a']];
    foreach ($rows as $r) {
        // 后台停用的分类不再下发给 APP；旧库没有 active 列时按启用处理
        if (isset($r['active']) && (int)$r['active'] === 0) {
            continue;
        }
        $types[] = [
            'id' => (int)$r['id'],
            'name' => $r['name'],
            'slug' => $r['slug'],
            'color' => $r['color'],
        ];
    }
    json_ok(['list' => $types]);
}

/** 发布页用的平台抽成，跟购买弹层同一份后台配置；没开启或比例为 0 时返回 0 */
function api_source_publish_config(): void
{
    $enabled = app_config('source_commission_enabled', '0') === '1';
    $rate = $enabled ? max(0, min(100, (float)app_config('source_commission_percent', '0'))) : 0;
    json_ok(['commission_percent' => $rate]);
}

function api_announcements(): void
{
    $rows = db()->query('SELECT id, title, content, level, created_at FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 5')->fetchAll();
    json_ok(['list' => $rows]);
}

/** 生成 3:4 渐变封面（无图上传时使用） */
function make_gradient_cover(string $title, int $seed = 0): string
{
    if (!function_exists('imagecreatetruecolor')) {
        return '';
    }
    $w = 720;
    $h = 960;
    $img = imagecreatetruecolor($w, $h);
    $palettes = [
        [[37, 99, 235], [129, 140, 248]],
        [[14, 165, 233], [56, 189, 248]],
        [[99, 102, 241], [236, 72, 153]],
        [[16, 185, 129], [59, 130, 246]],
        [[249, 115, 22], [236, 72, 153]],
        [[30, 64, 175], [6, 182, 212]],
    ];
    $pick = $palettes[($seed + crc32($title)) % count($palettes)];
    [$c1, $c2] = $pick;
    for ($y = 0; $y < $h; $y++) {
        $t = $y / $h;
        $r = (int)($c1[0] + ($c2[0] - $c1[0]) * $t);
        $g = (int)($c1[1] + ($c2[1] - $c1[1]) * $t);
        $b = (int)($c1[2] + ($c2[2] - $c1[2]) * $t);
        imageline($img, 0, $y, $w, $y, imagecolorallocate($img, $r, $g, $b));
    }
    $glow = imagecolorallocatealpha($img, 255, 255, 255, 110);
    imagefilledellipse($img, (int)($w * 0.78), (int)($h * 0.18), 420, 420, $glow);
    imagefilledellipse($img, (int)($w * 0.2), (int)($h * 0.8), 520, 520, $glow);

    $white = imagecolorallocate($img, 255, 255, 255);
    $soft = imagecolorallocatealpha($img, 255, 255, 255, 70);
    imagefilledrectangle($img, 48, 48, $w - 48, $h - 48, $soft);
    imagerectangle($img, 48, 48, $w - 48, $h - 48, $white);
    $text = mb_substr($title, 0, 8, 'UTF-8');
    $ascii = preg_replace('/[^\x20-\x7E]/', '', $text);
    if ($ascii !== '') {
        imagestring($img, 5, (int)($w / 2 - strlen($ascii) * 4.5), (int)($h / 2), strtoupper($ascii), $white);
    }
    $dir = UPLOAD_PATH . '/covers';
    if (!is_dir($dir)) {
        @mkdir($dir, 0777, true);
    }
    $rel = 'covers/' . date('YmdHis') . '_' . bin2hex(random_bytes(3)) . '.jpg';
    imagejpeg($img, UPLOAD_PATH . '/' . $rel, 86);
    imagedestroy($img);
    return $rel;
}
