@extends('admin.layout')

@section('title', '支付设置')
@section('subtitle', '易支付通道、回调地址与入账记录')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>通道状态</h2>
            <span class="pay-ready {{ $ready ? '' : 'off' }}">{{ $ready ? '配置完整，APP 可发起支付' : '配置不完整，APP 会退回人工通道' }}</span>
        </div>
        <div class="stat-grid">
            <div class="stat-item">
                <div class="stat-label">待支付</div>
                <div class="stat-value">{{ $stats['pending'] }}</div>
                <div class="stat-sub">超过 {{ $config['pay_expire_minutes'] }} 分钟自动关闭</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">今日到账</div>
                <div class="stat-value">{{ $stats['today'] }}</div>
                <div class="stat-sub">￥{{ number_format($stats['today_amount'], 2) }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">网关自动入账</div>
                <div class="stat-value">{{ $stats['epay'] }}</div>
                <div class="stat-sub">回调来自易支付</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">人工确认</div>
                <div class="stat-value">{{ $stats['manual'] }}</div>
                <div class="stat-sub">后台点击到账</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">已退款</div>
                <div class="stat-value">{{ $stats['refund'] }}</div>
                <div class="stat-sub">在充值订单页操作</div>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>易支付配置</h2>
            <span class="hint">密钥只保存在数据库，不会下发给 APP 或网页版</span>
        </div>
        <form method="post" action="/admin/pay">
            @csrf
            <div class="form-row">
                <div class="field f-md">
                    <label>支付开关</label>
                    <select name="pay_enabled">
                        <option value="1" @selected($config['pay_enabled'] === '1')>开启</option>
                        <option value="0" @selected($config['pay_enabled'] !== '1')>关闭</option>
                    </select>
                </div>
                <div class="field f-xl">
                    <label>对接地址（只填域名，不要带 /submit.php）</label>
                    <input type="text" name="pay_gateway" value="{{ $config['pay_gateway'] }}" placeholder="https://pay.example.com">
                </div>
                <div class="field f-md">
                    <label>用户 PID</label>
                    <input type="text" name="pay_pid" value="{{ $config['pay_pid'] }}" placeholder="纯数字">
                </div>
            </div>

            <div class="form-row">
                <div class="field f-xl">
                    <label>用户密钥（留空表示不修改）</label>
                    <input type="password" name="pay_key" value="" placeholder="{{ $config['key_ready'] ? '已保存：' . $config['key_masked'] : '尚未配置，请粘贴商户密钥' }}" autocomplete="new-password">
                </div>
                <div class="field f-xl">
                    <label>公网根地址（回调可达地址，不带末尾斜杠）</label>
                    <input type="text" name="pay_public_base" value="{{ $config['pay_public_base'] }}" placeholder="https://xxxx.trycloudflare.com">
                </div>
                <div class="field f-sm">
                    <label>订单超时（分钟）</label>
                    <input type="number" name="pay_expire_minutes" value="{{ $config['pay_expire_minutes'] }}" min="5" max="180">
                </div>
            </div>

            <div class="field">
                <label>支付渠道（每行一条：渠道标识|名称|说明，APP 按这里下发）</label>
                <textarea name="pay_types" rows="4">{{ $config['pay_types'] }}</textarea>
                <p class="muted">标识用易支付标准值：alipay / wxpay / qqpay / bank；填 manual 表示人工客服通道，不下发收银台。只留一条时 APP 会自动选中。</p>
            </div>

            <button class="btn" type="submit">保存支付设置</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>网关渠道探测</h2>
            <span class="hint">易支付没有渠道查询接口，用 0.01 试单判断</span>
        </div>
        <p class="muted">易支付没有「查询可用渠道」的接口，只能试单：依次对 支付宝 / 微信 / QQ 钱包 / 银行卡 / 京东 / 云闪付 各提交一笔 0.01 元订单，按返回区分三种结果——能打开收银台=已开通，提示「未配置该支付方式的通道」=网关支持但你没开，提示「支付方式不支持」=网关没这个渠道。试单不付款会自行过期，不会真正扣款。</p>
        <p class="muted">探测只把「已开通」写回上面的渠道配置；微信/QQ 显示「支持但未开通」时，去易支付商户后台把通道加上再来点一次。也可以直接在文本框里手写 <code>wxpay|微信支付|说明</code> 这样的行来手动配置。</p>
        <form method="post" action="/admin/pay/probe">
            @csrf
            <button class="btn" type="submit">探测并写回可用渠道</button>
        </form>

        @if (!empty($probe))
            <div class="section-title">上次探测结果</div>
            <div class="url-list">
                @foreach (($probe['available'] ?? []) as $type => $label)
                    <div class="url-row">
                        <span class="url-tag">{{ $type }}</span>
                        <span class="badge green">{{ $label }} 已开通</span>
                        <span class="cell-sub">已写回上方渠道配置，APP 立即可选</span>
                    </div>
                @endforeach
                @foreach (($probe['unopened'] ?? []) as $type => $meta)
                    <div class="url-row">
                        <span class="url-tag">{{ $type }}</span>
                        <span class="badge amber">{{ $meta[0] }} 支持但未开通</span>
                        <span class="cell-sub">去易支付商户后台「通道列表」添加该渠道，再探测一次</span>
                    </div>
                @endforeach
                @foreach (($probe['unsupported'] ?? []) as $type => $label)
                    <div class="url-row">
                        <span class="url-tag">{{ $type }}</span>
                        <span class="badge">{{ $label }} 网关不支持</span>
                        <span class="cell-sub">这个网关没有该支付方式，配置里填了也会失败</span>
                    </div>
                @endforeach
                @foreach (($probe['errors'] ?? []) as $type => $message)
                    <div class="url-row">
                        <span class="url-tag">{{ $type }}</span>
                        <span class="badge red">请求失败</span>
                        <span class="cell-sub">{{ $message }}</span>
                    </div>
                @endforeach
            </div>
        @endif
    </div>

    <div class="card">
        <div class="card-head">
            <h2>回调与跳转地址</h2>
            <span class="hint">配好公网地址后，把这段填进易支付商户后台</span>
        </div>
        <div class="url-list">
            <div class="url-row">
                <span class="url-tag">异步回调</span>
                <input class="url-input" type="text" value="{{ $urls['notify'] }}" readonly>
                <button class="btn btn-light btn-sm" type="button" data-copy="{{ $urls['notify'] }}">复制</button>
            </div>
            <div class="url-row">
                <span class="url-tag">同步返回</span>
                <input class="url-input" type="text" value="{{ $urls['return'] }}" readonly>
                <button class="btn btn-light btn-sm" type="button" data-copy="{{ $urls['return'] }}">复制</button>
            </div>
            <div class="url-row">
                <span class="url-tag">收银台</span>
                <input class="url-input" type="text" value="{{ $urls['submit'] }}" readonly>
                <button class="btn btn-light btn-sm" type="button" data-copy="{{ $urls['submit'] }}">复制</button>
            </div>
            <div class="url-row">
                <span class="url-tag">网关入口</span>
                <input class="url-input" type="text" value="{{ $urls['endpoint'] }}" readonly>
                <button class="btn btn-light btn-sm" type="button" data-copy="{{ $urls['endpoint'] }}">复制</button>
            </div>
        </div>
        <ul class="pay-hint-list">
            <li>回调必须是公网地址，网关从它自己的服务器发起请求；<code>127.0.0.1</code> 和局域网 IP 一定失败。</li>
            <li>套了 Cloudflare 时关掉 Bot Fight Mode，或给 <code>/api/pay/notify</code> 加 WAF 例外，否则回调会被 403。</li>
            <li>自检：在电脑上执行 <code>curl -i -X POST {{ $urls['notify'] }} -d "test=1"</code>，返回 200 且内容是 <code>fail</code> 就说明链路通（验签失败属正常）。</li>
            <li>到账只认异步回调。同步返回页只做展示，不加回生点，防止用户手动改地址白拿。</li>
        </ul>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>最近网关回调</h2>
            <span class="hint">共 {{ $recent->count() }} 条</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>订单号</th><th>用户</th><th>金额</th><th>渠道</th><th>网关流水号</th><th>状态</th><th>到账时间</th></tr>
                </thead>
                <tbody>
                @forelse ($recent as $row)
                    <tr>
                        <td class="mono">{{ $row->order_no }}</td>
                        <td>
                            <div>{{ $row->nickname ?: ($row->username ?: '用户 ' . $row->user_id) }}</div>
                            <div class="cell-sub">ID {{ $row->user_id }}</div>
                        </td>
                        <td>￥{{ number_format((float)$row->amount, 2) }}</td>
                        <td>{{ $row->pay_type ?: $row->pay_method }}</td>
                        <td class="mono">{{ $row->trade_no ?: '—' }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">已到账</span>
                            @elseif ((int)$row->status === 3)
                                <span class="badge">已退款</span>
                            @elseif ((int)$row->status === 0)
                                <span class="badge amber">待支付</span>
                            @else
                                <span class="badge">已取消</span>
                            @endif
                        </td>
                        <td class="muted nowrap">{{ $row->paid_at ?: '—' }}</td>
                    </tr>
                @empty
                    <tr><td colspan="7"><div class="empty">还没有来自网关的到账记录</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection

@push('scripts')
<script>
(function () {
    document.querySelectorAll('[data-copy]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var text = btn.getAttribute('data-copy') || '';
            if (!text) return;
            var done = function () {
                var old = btn.textContent;
                btn.textContent = '已复制';
                setTimeout(function () { btn.textContent = old; }, 1200);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(function () {});
                return;
            }
            var input = document.createElement('textarea');
            input.value = text;
            document.body.appendChild(input);
            input.select();
            try { document.execCommand('copy'); done(); } catch (e) {}
            document.body.removeChild(input);
        });
    });
})();
</script>
@endpush
