<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * 支付设置：易支付通道配置、回调地址、最近回调记录
 */
class PayController extends Controller
{
    use AdminOps;

    /** 易支付标准渠道（type 取值） */
    public const CHANNEL_KEYS = ['alipay', 'wxpay', 'qqpay', 'bank', 'jdpay', 'manual'];

    public function index(Request $request)
    {
        $key = $this->configGet('pay_key', '');
        $config = [
            'pay_enabled' => $this->configGet('pay_enabled', '1'),
            'pay_gateway' => $this->configGet('pay_gateway', ''),
            'pay_pid' => $this->configGet('pay_pid', ''),
            'pay_types' => $this->configGet('pay_types', "alipay|支付宝|扫码或跳转支付宝完成支付\nwxpay|微信支付|微信内打开或扫码支付"),
            'pay_public_base' => $this->configGet('pay_public_base', ''),
            'pay_expire_minutes' => $this->configGet('pay_expire_minutes', '30'),
            'key_masked' => $this->mask($key),
            'key_ready' => $key !== '',
        ];

        $probe = session('pay_probe', null);

        $gateway = rtrim(trim($config['pay_gateway']), '/');
        $base = rtrim(trim($config['pay_public_base']), '/');
        $urls = [
            'notify' => ($base !== '' ? $base : '（未配置公网地址）') . '/api/pay/notify',
            'return' => ($base !== '' ? $base : '（未配置公网地址）') . '/api/pay/return',
            'submit' => ($base !== '' ? $base : '（未配置公网地址）') . '/api/pay/submit',
            'endpoint' => $gateway === '' ? '—' : $gateway . '/submit.php',
        ];

        $ready = $config['pay_enabled'] === '1' && $gateway !== '' && $config['pay_pid'] !== '' && $key !== ''
            && $base !== '';

        $stats = [
            'pending' => DB::table('recharge_orders')->where('status', 0)->count(),
            'today' => DB::table('recharge_orders')->where('status', 1)
                ->whereDate('paid_at', now()->toDateString())->count(),
            'today_amount' => (float)DB::table('recharge_orders')->where('status', 1)
                ->whereDate('paid_at', now()->toDateString())->sum('amount'),
            'epay' => DB::table('recharge_orders')->where('pay_source', 'epay')->count(),
            'manual' => DB::table('recharge_orders')->where('status', 1)->where('pay_source', '!=', 'epay')->count(),
            'refund' => DB::table('recharge_orders')->where('status', 3)->count(),
        ];

        $recent = DB::table('recharge_orders')
            ->leftJoin('users', 'users.id', '=', 'recharge_orders.user_id')
            ->select('recharge_orders.*', 'users.nickname', 'users.username')
            ->where('recharge_orders.pay_source', 'epay')
            ->orderByDesc('recharge_orders.id')
            ->limit(10)
            ->get();

        return view('admin.pay', compact('config', 'urls', 'ready', 'stats', 'recent', 'probe'));
    }

    /**
     * 探测网关实际开通的渠道。
     *
     * 易支付没有「查询可用渠道」的接口，只能对每个渠道发一笔 0.01 的签名请求：
     * 返回「未配置该支付方式的通道」= 商户没开这个渠道，其余（收银台 HTML）视为可用。
     * 探测会在网关留下一笔待支付订单，金额 0.01，不付款会自行过期。
     */
    public function probe(Request $request)
    {
        $gateway = rtrim(trim($this->configGet('pay_gateway', '')), '/');
        $pid = trim($this->configGet('pay_pid', ''));
        $key = trim($this->configGet('pay_key', ''));
        if ($gateway === '' || $pid === '' || $key === '') {
            return back()->with('err', '先把网关、PID、密钥填完整再探测');
        }

        // 彩虹易支付只有有限的 type 取值，逐个试单能区分三类状态：
        //   302/收银台 HTML   → 已开通
        //   未配置该支付方式的通道 → 网关支持，商户没开
        //   支付方式不支持     → 网关根本没这个渠道
        $known = [
            'alipay' => '支付宝',
            'wxpay' => '微信支付',
            'qqpay' => 'QQ 钱包',
            'bank' => '银行卡',
            'jdpay' => '京东支付',
            'unionpay' => '云闪付',
        ];
        $endpoint = $gateway . '/submit.php';
        $available = [];
        $unopened = [];
        $unsupported = [];
        $errors = [];

        foreach ($known as $type => $label) {
            $params = [
                'pid' => $pid,
                'type' => $type,
                'out_trade_no' => 'PROBE' . date('YmdHis') . random_int(100, 999),
                'notify_url' => rtrim($this->configGet('pay_public_base', ''), '/') . '/api/pay/notify',
                'return_url' => rtrim($this->configGet('pay_public_base', ''), '/') . '/api/pay/return',
                'name' => '渠道探测',
                'money' => '0.01',
            ];
            $params['sign'] = $this->gatewaySign($params, $key);
            $params['sign_type'] = 'MD5';

            $send = function () use ($endpoint, $params) {
                try {
                    return Http::asForm()->timeout(15)->connectTimeout(8)->post($endpoint, $params);
                } catch (\Throwable $e) {
                    // Windows 下 PHP 常缺 CA 证书，探测是只读判断，允许不校验证书兜底一次
                    return Http::asForm()->withOptions(['verify' => false])
                        ->timeout(15)->connectTimeout(8)->post($endpoint, $params);
                }
            };

            try {
                $response = $send();
                $status = $response->status();
                $body = trim((string)$response->body());
                if ($status >= 300 && $status < 400) {
                    $available[$type] = $label;
                } elseif (str_contains($body, '未配置该支付方式')) {
                    // 网关认这个 type，但这个商户没开通
                    $unopened[$type] = [$label, mb_substr($body, 0, 60)];
                } elseif (str_contains($body, '支付方式不支持') || str_contains($body, '不支持的支付方式')) {
                    $unsupported[$type] = $label;
                } elseif (str_contains($body, '签名') || str_contains($body, '缺少必要参数')) {
                    $errors[$type] = $label . '：' . mb_substr($body, 0, 60);
                } else {
                    $available[$type] = $label;
                }
            } catch (\Throwable $e) {
                $errors[$type] = $label . '：' . mb_substr($e->getMessage(), 0, 60);
            }
        }

        $this->logAction($request, '探测支付渠道', '可用 ' . implode(',', array_keys($available)));

        $payload = [
            'available' => $available,
            'unopened' => $unopened,
            'unsupported' => $unsupported,
            'errors' => $errors,
        ];

        if (!$available) {
            $detail = [];
            foreach ($unopened as $meta) {
                $detail[] = $meta[0] . ' 支持但未开通';
            }
            foreach ($errors as $message) {
                $detail[] = $message;
            }
            return back()->with('err', '网关侧没有可用渠道：' . ($detail ? implode('；', $detail) : '全部请求失败'))
                ->with('pay_probe', $payload);
        }

        // 只把已开通的写回配置；文案沿用现有设置
        $lines = [];
        foreach ($available as $type => $label) {
            $desc = $type === 'alipay' ? '扫码或跳转支付宝完成支付'
                : ($type === 'wxpay' ? '微信内打开或扫码支付'
                    : ($type === 'qqpay' ? 'QQ 内打开或扫码支付' : $label . '支付'));
            $lines[] = $type . '|' . $label . '|' . $desc;
        }
        $this->configSet('pay_types', implode("\n", $lines));

        $hint = '探测完成：' . implode('、', $available) . ' 可用，已写回渠道配置';
        if ($unopened) {
            $hint .= '；' . implode('、', array_map(fn($v) => $v[0], $unopened)) . ' 网关支持但未开通，去商户后台开完再探测一次';
        }

        return back()->with('ok', $hint)->with('pay_probe', $payload);
    }

    /** 与 API 端一致的易支付签名 */
    private function gatewaySign(array $params, string $key): string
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

    public function save(Request $request)
    {
        $gateway = trim((string)$request->input('pay_gateway', ''));
        if ($gateway !== '') {
            if (!preg_match('#^https?://#i', $gateway)) {
                return back()->with('err', '网关地址需要以 http:// 或 https:// 开头');
            }
            // 文档里最常见的坑：把 /submit.php 写进配置，代码再拼一次会 404
            $gateway = rtrim($gateway, '/');
            if (preg_match('#/submit\.php$#i', $gateway)) {
                $gateway = preg_replace('#/submit\.php$#i', '', $gateway);
            }
        }

        $pid = trim((string)$request->input('pay_pid', ''));
        if ($pid !== '' && !ctype_digit($pid)) {
            return back()->with('err', '商户 PID 应该是纯数字');
        }

        $base = rtrim(trim((string)$request->input('pay_public_base', '')), '/');
        if ($base !== '' && !preg_match('#^https?://#i', $base)) {
            return back()->with('err', '公网地址需要以 http:// 或 https:// 开头');
        }

        $expire = (int)$request->input('pay_expire_minutes', 30);
        if ($expire < 5 || $expire > 180) {
            return back()->with('err', '订单超时时间需要在 5 - 180 分钟之间');
        }

        // 渠道：每行 type|名称|说明，type 只允许字母数字下划线
        $lines = [];
        foreach (preg_split('/\r\n|\r|\n/', (string)$request->input('pay_types', '')) as $line) {
            $line = trim($line);
            if ($line === '') {
                continue;
            }
            $parts = array_map('trim', explode('|', $line));
            $type = preg_replace('/[^a-z0-9_]/i', '', strtolower($parts[0] ?? ''));
            if ($type === '') {
                continue;
            }
            $lines[] = $type . '|' . ($parts[1] ?? $type) . '|' . ($parts[2] ?? '');
        }
        if (!$lines) {
            return back()->with('err', '至少保留一条支付渠道，否则 APP 充值页没有可选项');
        }

        $this->configSet('pay_enabled', $request->boolean('pay_enabled') ? '1' : '0');
        $this->configSet('pay_gateway', $gateway);
        $this->configSet('pay_pid', $pid);
        $this->configSet('pay_public_base', $base);
        $this->configSet('pay_expire_minutes', (string)$expire);
        $this->configSet('pay_types', implode("\n", $lines));

        // 密钥留空表示不修改，避免每次保存都要求重新粘贴
        $newKey = trim((string)$request->input('pay_key', ''));
        if ($newKey !== '') {
            if (strlen($newKey) < 16) {
                return back()->with('err', '商户密钥看起来太短，请核对后台复制的是「用户密钥」');
            }
            $this->configSet('pay_key', $newKey);
        }

        $this->logAction($request, '修改支付设置', $gateway . ' · PID ' . $pid . ' · 渠道 ' . count($lines) . ' 条');
        return back()->with('ok', '支付设置已保存，APP 充值页立即生效');
    }

    private function mask(string $value): string
    {
        $len = strlen($value);
        if ($len === 0) {
            return '';
        }
        if ($len <= 8) {
            return str_repeat('•', $len);
        }
        return substr($value, 0, 4) . str_repeat('•', 8) . substr($value, -4);
    }
}
