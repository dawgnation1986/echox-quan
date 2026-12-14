<?php
/**
 * 易支付（彩虹易支付标准接口）接入
 *
 * 链路：
 *   ① POST /api/recharge/orders 建单（status=0）
 *   ② APP 打开 /api/pay/submit?order_no=..&t=.. → 隐藏表单自动 POST 网关收银台
 *   ③ 网关异步 POST /api/pay/notify → 验签 + 核金额 + 幂等入账（唯一可信到账依据）
 *   ④ 浏览器回跳 /api/pay/return → 只展示状态，不加点
 *   ⑤ APP 轮询 /api/pay/status 刷新余额
 *
 * 安全：密钥只存在于服务端 app_config，任何接口都不返回；Web 版另有构建期剔除。
 */

/** 读取支付配置 */
function pay_config(): array
{
    return [
        'enabled' => app_config('pay_enabled', '1') === '1',
        'gateway' => rtrim(app_config('pay_gateway', ''), '/'),
        'pid' => trim(app_config('pay_pid', '')),
        'key' => trim(app_config('pay_key', '')),
        'public_base' => rtrim(trim(app_config('pay_public_base', '')), '/'),
        'expire' => max(5, (int)app_config('pay_expire_minutes', '30')),
    ];
}

/** 后端下发渠道：每行「type|名称|说明」 */
function pay_channels(): array
{
    $raw = trim(app_config('pay_types', ''));
    if ($raw === '') {
        return [];
    }
    $list = [];
    foreach (preg_split('/\r\n|\r|\n/', $raw) as $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }
        $parts = array_map('trim', explode('|', $line));
        $key = preg_replace('/[^a-z0-9_]/i', '', $parts[0] ?? '');
        if ($key === '') {
            continue;
        }
        $list[] = [
            'key' => $key,
            'label' => mb_substr($parts[1] ?? $key, 0, 20),
            'desc' => mb_substr($parts[2] ?? '', 0, 80),
        ];
    }
    return $list;
}

/** 支付可用（开关 + 三个必填项） */
function pay_ready(): bool
{
    $cfg = pay_config();
    return $cfg['enabled'] && $cfg['gateway'] !== '' && $cfg['pid'] !== '' && $cfg['key'] !== ''
        && $cfg['gateway'] !== 'https://pay.cyru.cn/submit.php';
}

/** 公网根地址：优先后台配置，其次当前请求的转发头 */
function pay_public_base(): string
{
    $cfg = pay_config();
    if ($cfg['public_base'] !== '') {
        return $cfg['public_base'];
    }
    return base_url();
}

function pay_notify_url(): string
{
    return pay_public_base() . '/api/pay/notify';
}

function pay_return_url(): string
{
    return pay_public_base() . '/api/pay/return';
}

/**
 * 易支付 MD5 签名
 * 规则：ksort → 去 sign/sign_type → 跳过空值 → k=v&k=v → 末尾直接拼密钥 → md5 小写
 */
function pay_sign(array $params, string $key): string
{
    ksort($params);
    unset($params['sign'], $params['sign_type']);
    $pairs = [];
    foreach ($params as $k => $v) {
        if ($v === '' || $v === null) {
            continue;
        }
        $pairs[] = $k . '=' . $v;
    }
    return md5(implode('&', $pairs) . $key);
}

/** 验签：hash_equals 防时序攻击 */
function pay_verify(array $post, string $key): bool
{
    if ($key === '' || empty($post['sign'])) {
        return false;
    }
    $calc = pay_sign($post, $key);
    return hash_equals($calc, strtolower((string)$post['sign']));
}

/** 收银台地址（防止有人把 /submit.php 写进配置） */
function pay_submit_endpoint(string $gateway): string
{
    return rtrim($gateway, '/') . '/submit.php';
}

/** 订单跳转令牌：让收银台链接不可猜（不参与签名，仅防遍历） */
function pay_order_token(string $orderNo): string
{
    $cfg = pay_config();
    return substr(md5($orderNo . '|' . $cfg['key']), 0, 16);
}

function pay_token_ok(string $orderNo, string $token): bool
{
    return $orderNo !== '' && $token !== '' && hash_equals(pay_order_token($orderNo), $token);
}

/** 待支付订单超时自动关闭，避免长期挂单被回调激活 */
function pay_expire_orders(): void
{
    $cfg = pay_config();
    try {
        db()->prepare(
            'UPDATE recharge_orders SET status = 2, remark = ?
             WHERE status = 0 AND created_at < DATE_SUB(NOW(), INTERVAL ? MINUTE)'
        )->execute(['超时未支付，已自动关闭', $cfg['expire']]);
    } catch (Throwable $ex) {
        log_line('pay expire fail: ' . $ex->getMessage());
    }
}

/** 取订单（含用户信息），不存在返回 null */
function pay_find_order(string $orderNo): ?array
{
    $stmt = db()->prepare('SELECT * FROM recharge_orders WHERE order_no = ? LIMIT 1');
    $stmt->execute([$orderNo]);
    $row = $stmt->fetch();
    return $row ?: null;
}

/**
 * 到账核心（幂等）
 * 返回 [ok => bool, code => string]
 *   already : 已到账，直接算成功（网关重发）
 *   bad_money : 回调金额与订单不符
 *   not_found / closed
 */
function pay_mark_paid(string $orderNo, array $post = [], string $source = 'epay'): array
{
    $order = pay_find_order($orderNo);
    if (!$order) {
        return ['ok' => false, 'code' => 'not_found'];
    }
    $status = (int)$order['status'];
    if ($status === 1 || $status === 3) {
        return ['ok' => true, 'code' => 'already'];
    }
    if ($status !== 0) {
        return ['ok' => false, 'code' => 'closed'];
    }
    if (isset($post['money']) && $post['money'] !== '') {
        if (abs((float)$post['money'] - (float)$order['amount']) > 0.009) {
            log_line('pay money mismatch: ' . $orderNo . ' post=' . $post['money'] . ' db=' . $order['amount']);
            return ['ok' => false, 'code' => 'bad_money'];
        }
    }

    $credited = recharge_credit((int)$order['id'], 0, '易支付回调自动到账', [
        'pay_type' => (string)($post['type'] ?? $order['pay_method']),
        'trade_no' => mb_substr((string)($post['trade_no'] ?? ''), 0, 64),
        'notify_raw' => json_encode($post, JSON_UNESCAPED_UNICODE),
        'pay_source' => $source,
    ]);

    return $credited
        ? ['ok' => true, 'code' => 'ok']
        : ['ok' => false, 'code' => 'race'];
}

/* ------------------------------------------------------------------ 接口 */

/** 渠道下发：APP 充值页按这里渲染，可能只有一条 */
function api_pay_channels(): void
{
    $cfg = pay_config();
    json_ok([
        'enabled' => pay_ready(),
        'channels' => pay_ready() ? pay_channels() : [],
        'expire_minutes' => $cfg['expire'],
    ]);
}

/** 收银台中转页（浏览器/WebView 打开）：渲染隐藏表单自动提交网关 */
function api_pay_submit(): void
{
    $orderNo = (string)input('order_no');
    $token = (string)input('t');
    $order = pay_find_order($orderNo);
    if (!$order || !pay_token_ok($orderNo, $token)) {
        pay_render_page('支付链接无效', '订单不存在，或链接已过期', '请回到 APP 重新发起充值。', false);
        return;
    }
    pay_expire_orders();
    $order = pay_find_order($orderNo) ?: $order;
    if ((int)$order['status'] !== 0) {
        pay_render_page(
            (int)$order['status'] === 1 ? '订单已支付' : '订单已关闭',
            (int)$order['status'] === 1 ? '这笔充值已经到账，无需重复支付' : '该订单已取消或超时，请重新下单',
            '',
            false
        );
        return;
    }
    $cfg = pay_config();
    if (!$cfg['enabled'] || $cfg['gateway'] === '' || $cfg['pid'] === '' || $cfg['key'] === '') {
        pay_render_page('支付暂不可用', '管理员尚未完成支付配置', '请稍后再试，或联系客服人工充值。', false);
        return;
    }
    $type = (string)$order['pay_method'];
    if (!preg_grep('/^' . preg_quote($type, '/') . '$/', array_column(pay_channels(), 'key'))) {
        if ($type !== 'manual') {
            pay_render_page('支付方式不可用', '该渠道已被管理员关闭', '请回到 APP 重新选择支付方式。', false);
            return;
        }
    }
    if ($type === 'manual') {
        pay_render_page('请联系客服完成支付', '当前订单使用人工通道', '联系客服并提供订单号 ' . $orderNo . '，确认后回生点会自动到账。', false);
        return;
    }

    $money = number_format((float)$order['amount'], 2, '.', '');
    $params = [
        'pid' => $cfg['pid'],
        'type' => $type,
        'out_trade_no' => $orderNo,
        'notify_url' => pay_notify_url(),
        'return_url' => pay_return_url() . '?out_trade_no=' . urlencode($orderNo) . '&t=' . $token,
        'name' => mb_substr('回生点充值 ' . ((int)$order['coin'] + (int)$order['bonus']) . ' 点', 0, 40),
        'money' => $money,
    ];
    $params['sign'] = pay_sign($params, $cfg['key']);
    $params['sign_type'] = 'MD5';

    pay_render_page(
        '正在前往收银台',
        '应付 ￥' . $money . ' · 订单 ' . $orderNo,
        '请稍候，页面会自动跳转。若长时间没有反应，点击下方按钮。',
        true,
        pay_submit_endpoint($cfg['gateway']),
        $params
    );
}

/** 异步回调：唯一可信到账依据 */
function api_pay_notify(): void
{
    header('Content-Type: text/plain; charset=utf-8');
    $params = $_POST ?: $_GET;
    if (!$params) {
        $raw = file_get_contents('php://input');
        $json = json_decode((string)$raw, true);
        if (is_array($json)) {
            $params = $json;
        }
    }
    // 原始报文落盘，出问题直接看文件
    $dir = ROOT_PATH . '/storage/logs';
    if (!is_dir($dir)) {
        @mkdir($dir, 0777, true);
    }
    @file_put_contents(
        $dir . '/pay-notify.log',
        '[' . date('Y-m-d H:i:s') . '] ' . json_encode([
            'ip' => $_SERVER['REMOTE_ADDR'] ?? '',
            'method' => $_SERVER['REQUEST_METHOD'] ?? '',
            'params' => $params,
        ], JSON_UNESCAPED_UNICODE) . PHP_EOL,
        FILE_APPEND
    );

    $cfg = pay_config();
    if ($cfg['key'] === '') {
        echo 'fail';
        return;
    }
    if (!pay_verify($params, $cfg['key'])) {
        echo 'fail';
        return;
    }
    $orderNo = (string)($params['out_trade_no'] ?? '');
    if ($orderNo === '') {
        echo 'fail';
        return;
    }
    $tradeStatus = strtoupper((string)($params['trade_status'] ?? 'TRADE_SUCCESS'));
    if ($tradeStatus !== 'TRADE_SUCCESS' && $tradeStatus !== 'SUCCESS') {
        // 非成功状态也回 success，否则网关会一直重发
        echo 'success';
        return;
    }
    $res = pay_mark_paid($orderNo, $params, 'epay');
    echo $res['ok'] ? 'success' : 'fail';
}

/** 同步回跳页：只展示，不加点 */
function api_pay_return(): void
{
    $orderNo = (string)input('out_trade_no');
    $token = (string)input('t');
    if ($orderNo === '' || !pay_token_ok($orderNo, $token)) {
        pay_render_page('无法确认订单', '回跳链接缺少必要参数', '请回到 APP 查看充值记录。', false);
        return;
    }
    $order = pay_find_order($orderNo);
    if (!$order) {
        pay_render_page('找不到这笔订单', $orderNo, '请回到 APP 查看充值记录。', false);
        return;
    }
    $status = (int)$order['status'];
    if ($status === 1) {
        $total = (int)$order['coin'] + (int)$order['bonus'];
        pay_render_page('支付成功', number_format((float)$order['amount'], 2) . ' 元已支付', $total . ' 回生点已到账，返回 APP 即可看到最新余额。', false);
    } elseif ($status === 3) {
        pay_render_page('订单已退款', $orderNo, '该笔充值已原路退款，如有疑问请联系客服。', false);
    } elseif ($status === 0) {
        pay_render_page('正在确认支付结果', '网关回调可能稍有延迟', '通常几秒内到账。请返回 APP 刷新，余额会随回调更新。', false);
    } else {
        pay_render_page('订单已关闭', $orderNo, '请回到 APP 重新发起充值。', false);
    }
}

/** APP 轮询到账状态 */
function api_pay_status(): void
{
    $user = require_user();
    $orderNo = (string)input('order_no');
    pay_expire_orders();
    $order = pay_find_order($orderNo);
    if (!$order || (int)$order['user_id'] !== (int)$user['id']) {
        json_fail('订单不存在', 404, 404);
    }
    $fresh = db()->prepare('SELECT coin FROM users WHERE id = ? LIMIT 1');
    $fresh->execute([(int)$user['id']]);
    json_ok([
        'order' => recharge_order_public($order),
        'coin' => (int)($fresh->fetch()['coin'] ?? 0),
    ]);
}

/** 待支付订单重新获取收银台地址（用户关掉浏览器后再付一次） */
function api_pay_rebuild(): void
{
    $user = require_user();
    $orderNo = (string)input('order_no');
    pay_expire_orders();
    $order = pay_find_order($orderNo);
    if (!$order || (int)$order['user_id'] !== (int)$user['id']) {
        json_fail('订单不存在', 404, 404);
    }
    if ((int)$order['status'] !== 0) {
        json_fail('该订单已处理，请重新下单');
    }
    if (!recharge_is_gateway_method((string)$order['pay_method'])) {
        json_fail('这是人工通道订单，请联系客服');
    }
    json_ok([
        'pay_url' => pay_public_base()
            . '/api/pay/submit?order_no=' . urlencode($orderNo)
            . '&t=' . pay_order_token($orderNo),
    ]);
}

/**
 * 极简收银页（服务端渲染，样式在 /pay-assets/pay.css）
 * $params 非空时渲染自动提交表单。
 */
function pay_render_page(string $title, string $line1, string $line2, bool $auto, string $action = '', array $params = []): void
{
    header('Content-Type: text/html; charset=utf-8');
    $e = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    echo '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        . '<title>' . $e($title) . '</title>'
        . '<link rel="stylesheet" href="/pay-assets/pay.css">'
        . '</head><body><main class="pay-card">'
        . '<div class="pay-badge">ECHOX</div>'
        . '<h1>' . $e($title) . '</h1>'
        . '<p class="pay-main">' . $e($line1) . '</p>';
    if ($line2 !== '') {
        echo '<p class="pay-sub">' . $e($line2) . '</p>';
    }
    if ($auto) {
        echo '<div class="pay-dots"><span></span><span></span><span></span></div>';
        echo '<form id="payForm" method="post" action="' . $e($action) . '">';
        foreach ($params as $k => $v) {
            echo '<input type="hidden" name="' . $e($k) . '" value="' . $e($v) . '">';
        }
        echo '<button class="pay-btn" type="submit">立即前往支付</button></form>';
        echo '<script>document.getElementById("payForm").submit();</script>';
    }
    echo '</main></body></html>';
    exit;
}
