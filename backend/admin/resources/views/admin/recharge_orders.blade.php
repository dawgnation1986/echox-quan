@extends('admin.layout')

@section('title', '充值订单')
@section('subtitle', '网关回调和人工确认都会在这里留痕，退款只做账务冲正')

@section('content')
    @php
        $labels = [
            0 => ['待支付', 'amber'],
            1 => ['已到账', 'green'],
            2 => ['已取消', ''],
            3 => ['已退款', 'red'],
        ];
        $sourceLabels = ['epay' => '网关回调', 'manual' => '人工确认', 'auto' => '调试自动'];
    @endphp

    <div class="card">
        <div class="card-head">
            <h2>充值订单</h2>
            <span class="hint">待支付 {{ $stats['pending'] }} 单 · 累计到账 {{ $stats['paid'] }} 单 · 流水 ￥{{ number_format($stats['amount'], 2) }}</span>
        </div>
        <div class="stat-grid">
            <div class="stat-item">
                <div class="stat-label">今日到账金额</div>
                <div class="stat-value">￥{{ number_format($stats['today_amount'], 2) }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">待支付</div>
                <div class="stat-value">{{ $stats['pending'] }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">已退款</div>
                <div class="stat-value">{{ $stats['refund'] }}</div>
                <div class="stat-sub">￥{{ number_format($stats['refund_amount'], 2) }}</div>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head"><h2>筛选</h2><span class="hint">共 {{ $pager['total'] }} 单</span></div>
        <form class="filter-bar" method="get" action="/admin/recharge/orders">
            <div class="field f-md">
                <label>状态</label>
                <select name="status">
                    <option value="">全部</option>
                    @foreach ($labels as $value => $meta)
                        <option value="{{ $value }}" @selected((string)$status === (string)$value)>{{ $meta[0] }}</option>
                    @endforeach
                </select>
            </div>
            <div class="field f-md">
                <label>到账来源</label>
                <select name="source">
                    <option value="">全部</option>
                    <option value="epay" @selected($source === 'epay')>网关回调</option>
                    <option value="manual" @selected($source === 'manual')>人工确认</option>
                </select>
            </div>
            <div class="field f-lg">
                <label>订单号 / 流水号 / 用户</label>
                <input type="text" name="keyword" value="{{ $keyword }}" placeholder="输入订单号或用户名">
            </div>
            <div class="field f-md">
                <label>起始日期</label>
                <input type="date" name="from" value="{{ $from }}">
            </div>
            <div class="field f-md">
                <label>截止日期</label>
                <input type="date" name="to" value="{{ $to }}">
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/recharge/orders">重置</a>
        </form>
    </div>

    <div class="card">
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>订单号</th><th>用户</th><th>内容</th><th>金额</th>
                    <th>渠道</th><th>来源</th><th>网关流水号</th><th>状态</th><th>时间</th><th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td class="mono">{{ $row->order_no }}</td>
                        <td>
                            <div>{{ $row->nickname ?: ($row->username ?: '用户 ' . $row->user_id) }}</div>
                            <div class="cell-sub">ID {{ $row->user_id }}</div>
                        </td>
                        <td>
                            {{ $row->title }}
                            @if (($row->credit_type ?? 'coin') === 'balance')
                                <div class="cell-sub">到账 ￥{{ number_format((float)$row->amount + (float)$row->bonus, 2) }} 余额@if ((int)$row->bonus > 0) · 赠 ￥{{ number_format((float)$row->bonus, 2) }}@endif</div>
                            @else
                                <div class="cell-sub">{{ $row->coin }} 点@if ((int)$row->bonus > 0) · 赠 {{ $row->bonus }} 点@endif</div>
                            @endif
                        </td>
                        <td>￥{{ number_format((float)$row->amount, 2) }}</td>
                        <td>{{ $row->pay_type ?: $row->pay_method }}</td>
                        <td>
                            <span class="badge {{ ($row->pay_source ?? '') === 'epay' ? 'blue' : '' }}">
                                {{ $sourceLabels[$row->pay_source] ?? '未标记' }}
                            </span>
                        </td>
                        <td class="mono">{{ $row->trade_no ?: '—' }}</td>
                        <td>
                            <span class="badge {{ $labels[(int)$row->status][1] ?? '' }}">{{ $labels[(int)$row->status][0] ?? '未知' }}</span>
                            @if ((int)$row->refund_status === 1 && !empty($row->refund_reason))
                                <div class="cell-sub">{{ $row->refund_reason }}</div>
                            @endif
                        </td>
                        <td class="muted nowrap">
                            {{ $row->created_at }}
                            @if (!empty($row->paid_at))
                                <div class="cell-sub">到账 {{ $row->paid_at }}</div>
                            @endif
                        </td>
                        <td>
                            @if ((int)$row->status === 0)
                                <form class="inline-form" method="post" action="/admin/recharge/orders/{{ $row->id }}/paid" onsubmit="return confirm('确认已收到这笔款项？确认后立即给用户加好对应余额或回生点。');">
                                    @csrf
                                    <div class="field f-md">
                                        <input type="text" name="remark" placeholder="备注（可选）">
                                    </div>
                                    <button class="btn btn-sm" type="submit">确认到账</button>
                                </form>
                                <form method="post" action="/admin/recharge/orders/{{ $row->id }}/cancel" onsubmit="return confirm('确认取消这笔充值订单？');">
                                    @csrf
                                    <button class="btn btn-light btn-sm" type="submit">取消订单</button>
                                </form>
                            @elseif ((int)$row->status === 1)
                                <details class="refund-box">
                                    <summary>退款冲正</summary>
                                    <form method="post" action="/admin/recharge/orders/{{ $row->id }}/refund" onsubmit="return confirm('退款会扣回已到账的余额或回生点，确认继续？');">
                                        @csrf
                                        <div class="field f-lg">
                                            <input type="text" name="reason" placeholder="退款原因（必填）">
                                        </div>
                                        <button class="btn btn-danger btn-sm" type="submit">确认冲正</button>
                                    </form>
                                    <p class="cell-sub">只扣回站点侧已到账的余额或回生点；实际款项请在易支付商户后台手动退款。</p>
                                </details>
                            @elseif ((int)$row->status === 3)
                                <span class="muted">已退款</span>
                                @if (!empty($row->refund_at))
                                    <div class="cell-sub">{{ $row->refund_at }}</div>
                                @endif
                            @else
                                <span class="muted">已关闭</span>
                            @endif
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="10"><div class="empty">没有匹配的充值订单</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>

        @if ($pager['last'] > 1)
            <div class="pager">
                <div>第 {{ $pager['page'] }} / {{ $pager['last'] }} 页 · 共 {{ $pager['total'] }} 单</div>
                <div class="pages">
                    @if ($pager['hasPrev'])
                        <a href="/admin/recharge/orders?page={{ $pager['page'] - 1 }}&status={{ $status }}&source={{ $source }}&keyword={{ urlencode($keyword) }}&from={{ $from }}&to={{ $to }}">上一页</a>
                    @endif
                    <span class="current">{{ $pager['page'] }}</span>
                    @if ($pager['hasNext'])
                        <a href="/admin/recharge/orders?page={{ $pager['page'] + 1 }}&status={{ $status }}&source={{ $source }}&keyword={{ urlencode($keyword) }}&from={{ $from }}&to={{ $to }}">下一页</a>
                    @endif
                </div>
            </div>
        @endif
    </div>
@endsection
