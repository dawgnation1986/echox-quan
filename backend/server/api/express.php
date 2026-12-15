<?php
/**
 * 快递物流查询。
 *
 * 走阿里云云市场「全球快递物流查询」（商品 cmapi023201）：
 *   GET https://wdexpress.market.alicloudapi.com/gxali?n=运单号[:手机后四位]&t=快递公司编码
 *   Header: Authorization: APPCODE <AppCode>
 *
 * 备用通道是同卖家的另一个商品「全国快递物流查询」（cmapi021863）：
 *   GET https://wuliu.market.alicloudapi.com/kdi?no=&type=   （参数名是 type，返回 result.list）
 * 主通道额度用完/报错时自动切到备用，两家合计是两份试用额度。
 * AppCode 是账号级的，两个商品共用同一个。
 *
 * 试用套餐只有 100 次/月，所以每个单号都缓存：查询成功缓存 30 分钟，失败只缓存 5 分钟，
 * 反复点进同一个订单不会重复扣次数。AppCode 只存在数据库，不下发到客户端。
 */

function express_companies(): array
{
    return [
        ['code' => 'SF', 'name' => '顺丰速运'],
        ['code' => 'ZTO', 'name' => '中通快递'],
        ['code' => 'YTO', 'name' => '圆通速递'],
        ['code' => 'STO', 'name' => '申通快递'],
        ['code' => 'YD', 'name' => '韵达速递'],
        ['code' => 'JITU', 'name' => '极兔速递'],
        ['code' => 'HTKY', 'name' => '百世快递'],
        ['code' => 'EMS', 'name' => 'EMS 邮政速递'],
        ['code' => 'YZPY', 'name' => '邮政平邮/小包'],
        ['code' => 'JD', 'name' => '京东快递'],
        ['code' => 'DBL', 'name' => '德邦快递'],
        ['code' => 'FWSY', 'name' => '丰网速运'],
        ['code' => 'UC', 'name' => '优速快递'],
        ['code' => 'DHL', 'name' => 'DHL'],
        ['code' => 'FEDEX', 'name' => 'FedEx 联邦'],
        ['code' => 'UPS', 'name' => 'UPS'],
    ];
}

function express_state_text(int $state): string
{
    $map = [
        -1 => '单号或快递公司有误',
        0 => '暂无轨迹',
        1 => '已揽收',
        2 => '运输途中',
        3 => '已签收',
        4 => '问题件',
        5 => '疑难件',
        6 => '退件签收',
    ];
    return $map[$state] ?? '状态未知';
}

/** 顺丰、中通、丰网要带收/寄件人手机号后四位才能查 */
function express_needs_phone(string $company): bool
{
    return in_array(strtoupper($company), ['SF', 'ZTO', 'FWSY'], true);
}

/** 调阿里云接口，返回整理后的结构；失败返回 ['error' => 原因] */
function express_query(string $no, string $company, string $phone4): array
{
    $appcode = trim(app_config('express_appcode', ''));
    if ($appcode === '') {
        return ['error' => '物流查询还没配置 AppCode，请到后台「更新与镜像」里填写'];
    }
    $n = $no;
    if ($phone4 !== '' && preg_match('/^\d{4}$/', $phone4)) {
        $n .= ':' . $phone4;
    }
    $url = 'https://wdexpress.market.alicloudapi.com/gxali?n=' . rawurlencode($n);
    if ($company !== '') {
        $url .= '&t=' . rawurlencode(strtoupper($company));
    }

    $body = null;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_HTTPHEADER => ['Authorization: APPCODE ' . $appcode],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
            CURLOPT_USERAGENT => 'Echox/1.0',
        ]);
        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);
        if ($body === false) {
            return ['error' => '物流接口连不上：' . $curlErr];
        }
        if ($status !== 200) {
            $hint = ['403' => '套餐用量可能用完了（试用户只有 100 次）', '429' => '查询太频繁，稍后再试', '400' => '单号或快递公司参数有误'][(string)$status] ?? ('状态码 ' . $status);
            return ['error' => '物流接口返回异常：' . $hint];
        }
    } else {
        $ctx = stream_context_create(['http' => [
            'header' => "Authorization: APPCODE {$appcode}\r\n",
            'timeout' => 12,
            'ignore_errors' => true,
        ]]);
        $body = @file_get_contents($url, false, $ctx);
        if ($body === false) {
            return ['error' => '物流接口连不上，请稍后再试'];
        }
    }

    $json = json_decode((string)$body, true);
    if (!is_array($json)) {
        return ['error' => '物流接口返回的内容看不懂，稍后再试'];
    }
    $success = ($json['Success'] ?? false) === true || strtolower((string)($json['Success'] ?? '')) === 'true';
    $state = (int)($json['State'] ?? 0);
    if (!$success) {
        return ['error' => (string)($json['Reason'] ?? '没查到物流信息'), 'state' => $state];
    }

    $traces = [];
    foreach ((array)($json['Traces'] ?? []) as $one) {
        $station = trim((string)($one['AcceptStation'] ?? ''));
        $time = trim((string)($one['AcceptTime'] ?? ''));
        if ($station !== '') {
            $traces[] = ['time' => $time, 'station' => $station];
        }
    }

    $result = [
        'no' => (string)($json['OrderCode'] ?? $json['LogisticCode'] ?? $no),
        'company' => (string)($json['ShipperCode'] ?? $company),
        'company_name' => (string)($json['Name'] ?? ''),
        'logo' => (string)($json['Logo'] ?? ''),
        'website' => (string)($json['Site'] ?? ''),
        'phone' => (string)($json['Phone'] ?? ''),
        'state' => $state,
        'state_text' => express_state_text($state),
        'courier' => (string)($json['Courier'] ?? ''),
        'courier_phone' => (string)($json['CourierPhone'] ?? ''),
        'take_time' => (string)($json['takeTime'] ?? ''),
        'updated_at' => (string)($json['updateTime'] ?? ($traces[0]['time'] ?? '')),
        'traces' => $traces,
    ];
    if (!$traces && $state !== 3) {
        $result['state_text'] = '暂无轨迹';
    }
    $result['channel'] = 'main';
    return ['ok' => $result];
}

/**
 * 把中文公司名或任一侧的编码统一成主通道（cmapi023201）的编码。
 * 传不认识的就直接留空，让接口自动识别。
 */
function express_code(string $raw): string
{
    $raw = trim($raw);
    if ($raw === '') {
        return '';
    }
    $upper = strtoupper($raw);
    if (preg_match('/^[A-Z0-9_]{2,14}$/', $upper)) {
        // 备用通道的编码反向映射回主通道
        $back = ['SFEXPRESS' => 'SF', 'CHINAPOST' => 'YZPY', 'YUNDA' => 'YD', 'DEPPON' => 'DBL', 'UC56' => 'UC'];
        return $back[$upper] ?? $upper;
    }
    $map = [
        '顺丰' => 'SF', '中通' => 'ZTO', '圆通' => 'YTO', '申通' => 'STO', '韵达' => 'YD',
        '百世' => 'HTKY', '汇通' => 'HTKY', '极兔' => 'JITU', '邮政' => 'YZPY', '平邮' => 'YZPY',
        '包裹' => 'YZPY', 'ems' => 'EMS', '京东' => 'JD', '德邦' => 'DBL', '丰网' => 'FWSY',
        '优速' => 'UC', '天天' => 'HHTT', '宅急送' => 'ZJS', '跨越' => 'KYSY', '安能' => 'ANE',
    ];
    $hay = mb_strtolower($raw);
    foreach ($map as $name => $code) {
        if (mb_strpos($hay, $name) !== false) {
            return $code;
        }
    }
    return '';
}

/** 主通道编码 → 备用通道编码 */
function express_code_alt(string $code): string
{
    $map = [
        'SF' => 'SFEXPRESS', 'YZPY' => 'CHINAPOST', 'YD' => 'YUNDA', 'DBL' => 'DEPPON', 'UC' => 'UC56',
        'JITU' => 'JTSD', 'FWSY' => 'SFEXPRESS',
    ];
    return $map[strtoupper($code)] ?? strtoupper($code);
}

/** 备用通道状态码映射成主通道的 1..6 / 0 */
function express_state_from_alt(int $deliverystatus): int
{
    $map = [0 => 1, 1 => 2, 2 => 2, 3 => 3, 4 => 4, 5 => 5, 6 => 6];
    return $map[$deliverystatus] ?? 0;
}

/**
 * 备用通道：全国快递物流查询 cmapi021863
 * GET https://wuliu.market.alicloudapi.com/kdi?no=单号[:后四位]&type=编码
 * 返回 {status:"0", msg:"ok", result:{number,type,expName,deliverystatus,list:[{time,status}],...}}
 */
function express_query_alt(string $no, string $company, string $phone4): array
{
    $appcode = trim(app_config('express_appcode', ''));
    if ($appcode === '') {
        return ['error' => '物流查询还没配置 AppCode'];
    }
    $n = $no;
    if ($phone4 !== '' && preg_match('/^\d{4}$/', $phone4)) {
        $n .= ':' . $phone4;
    }
    $url = 'https://wuliu.market.alicloudapi.com/kdi?no=' . rawurlencode($n);
    $altCode = $company !== '' ? express_code_alt($company) : '';
    if ($altCode !== '') {
        $url .= '&type=' . rawurlencode(strtolower($altCode));
    }

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_HTTPHEADER => ['Authorization: APPCODE ' . $appcode],
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_SSL_VERIFYHOST => 0,
        CURLOPT_USERAGENT => 'Echox/1.0',
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false) {
        return ['error' => '备用物流接口连不上'];
    }
    if ($status !== 200) {
        return ['error' => '备用物流接口返回 ' . $status];
    }
    $json = json_decode((string)$body, true);
    if (!is_array($json)) {
        return ['error' => '备用物流接口返回的内容看不懂'];
    }
    $code = (string)($json['status'] ?? '');
    if ($code !== '0') {
        $reasons = [
            '201' => '快递单号错误',
            '203' => '快递公司不存在',
            '204' => '快递公司识别失败，请手动选择快递公司',
            '205' => '没有物流信息，单号可能有误',
            '207' => '该单号需要指定快递公司才能查',
        ];
        return ['error' => $reasons[$code] ?? ('查询失败（' . $code . '）')];
    }
    $res = (array)($json['result'] ?? []);
    $delivery = (int)($res['deliverystatus'] ?? 0);
    $state = express_state_from_alt($delivery);
    $traces = [];
    foreach ((array)($res['list'] ?? []) as $one) {
        $station = trim((string)($one['status'] ?? $one['context'] ?? ''));
        $time = trim((string)($one['time'] ?? $one['ftime'] ?? ''));
        if ($station !== '') {
            $traces[] = ['time' => $time, 'station' => $station];
        }
    }
    return ['ok' => [
        'no' => (string)($res['number'] ?? $no),
        'company' => express_code((string)($res['type'] ?? $company)) ?: (string)($res['type'] ?? ''),
        'company_name' => (string)($res['expName'] ?? ''),
        'logo' => '',
        'website' => (string)($res['expSite'] ?? ''),
        'phone' => (string)($res['expPhone'] ?? ''),
        'state' => $state,
        'state_text' => express_state_text($state),
        'courier' => '',
        'courier_phone' => '',
        'take_time' => '',
        'updated_at' => $traces[0]['time'] ?? '',
        'traces' => $traces,
        'channel' => 'alt',
    ]];
}

/** 从缓存里取；命中返回 payload，否则 null */
function express_cache_get(string $no, string $company): ?array
{
    $stmt = db()->prepare('SELECT ok, payload, fetched_at FROM express_cache WHERE no = ? AND company = ? LIMIT 1');
    $stmt->execute([$no, strtoupper($company)]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    $ttl = (int)$row['ok'] === 1 ? 1800 : 300;
    if (strtotime((string)$row['fetched_at']) < time() - $ttl) {
        return null;
    }
    $payload = json_decode((string)$row['payload'], true);
    return is_array($payload) ? $payload : null;
}

function express_cache_put(string $no, string $company, bool $ok, array $payload): void
{
    $stmt = db()->prepare(
        'INSERT INTO express_cache (no, company, ok, payload, fetched_at) VALUES (?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE ok = VALUES(ok), payload = VALUES(payload), fetched_at = NOW()'
    );
    $stmt->execute([$no, strtoupper($company), $ok ? 1 : 0, json_encode($payload, JSON_UNESCAPED_UNICODE)]);
}

/** 允许后台用内部密钥调用（订单页看物流），其余要求登录 */
function express_allow(): bool
{
    $key = trim((string)($_SERVER['HTTP_X_ADMIN_KEY'] ?? ''));
    if ($key !== '') {
        $expect = trim(app_config('admin_api_key', ''));
        if ($expect !== '' && hash_equals($expect, $key)) {
            return true;
        }
    }
    if (current_user()) {
        return true;
    }
    require_user();
    return true;
}

function api_express_companies(): void
{
    json_ok(['list' => express_companies()]);
}

/**
 * 查询物流：GET /api/express/track?no=&company=&phone=
 * phone 只需后四位，顺丰/中通/丰网这类必须带。
 */
function api_express_track(): void
{
    express_allow();
    if (app_config('express_enabled', '0') !== '1') {
        json_fail('物流查询暂未开启');
    }

    $no = preg_replace('/\s+/', '', (string)input('no'));
    $company = express_code((string)input('company'));
    $phone = preg_replace('/\D+/', '', (string)input('phone'));
    $phone4 = strlen($phone) >= 4 ? substr($phone, -4) : $phone;
    if ($no === '' || !preg_match('/^[A-Za-z0-9-]{6,32}$/', $no)) {
        json_fail('请输入正确的运单号');
    }
    if ($company !== '' && express_needs_phone($company) && strlen($phone4) !== 4) {
        json_fail('顺丰、中通、丰网的单号需要填写收件人或寄件人手机号后四位');
    }

    $cacheKeyCompany = $company;
    $cached = express_cache_get($no, $cacheKeyCompany);
    if ($cached !== null) {
        if (isset($cached['error'])) {
            json_fail((string)$cached['error']);
        }
        $cached['cached'] = true;
        json_ok($cached);
    }

    $res = express_query($no, $company, $phone4);
    // 主通道报错（额度用完、超时、网关异常）时走备用商品；「单号有误」这种业务错误不浪费备用次数
    $canFallback = isset($res['error'])
        && !in_array(trim((string)$res['error']), ['单号或快递公司有误'], true)
        && stripos((string)$res['error'], '单号') === false
        && stripos((string)$res['error'], '快递公司') === false;
    if ($canFallback && app_config('express_fallback', '1') === '1') {
        $alt = express_query_alt($no, $company, $phone4);
        if (!isset($alt['error'])) {
            $payload = $alt['ok'];
            express_cache_put($no, $cacheKeyCompany, true, $payload);
            $payload['cached'] = false;
            json_ok($payload);
        }
        // 备用也失败时，优先返回备用给出的具体原因
        $res = $alt;
    }
    if (isset($res['error'])) {
        express_cache_put($no, $cacheKeyCompany, false, ['error' => $res['error']]);
        json_fail((string)$res['error']);
    }
    $payload = $res['ok'];
    express_cache_put($no, $cacheKeyCompany, true, $payload);
    $payload['cached'] = false;
    json_ok($payload);
}
