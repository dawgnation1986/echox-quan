@extends('admin.layout')

@section('title', '充值订单')
@section('subtitle', '确认到账后自动加回生点并通知用户')

@section('content')
    @php
        $labels = [0 => ['待支付', 'amber'], 1 => ['已到账', 'green'], 2 => ['已取消', '']];
    @endphp

    <div class="card">
        <div class="card-head">
            <h2>充值订单</h2>
            <span class="hint">待确认 {{ $stats['pending'] }} 单 · 累计到账 {{ $stats['paid'] }} 单 · 流水 ￥{{ number_format($stats['amount'], 2) }}</span>
        </div>
        <form class="filter-bar" method="get" action="/admin/recharge/orders">
            <div class="field" style="flex:0 1 160px;">
                <label>状态</label>
                <select name="status">
                    <option value="">全部</option>
                    @foreach ($labels as $value => $meta)
                        <option value="{{ $value }}" @selected((string)$status === (string)$value)>{{ $meta[0] }}</option>
                    @endforeach
                </select>
            </div>
            <div class="field" style="flex:0 1 220px;">
                <label>订单号 / 用户</label>
                <input type="text" name="keyword" value="{{ $keyword }}" placeholder="输入订单号或用户名">
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/recharge/orders">重置</a>
        </form>

        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>订单号</th><th>用户</th><th>套餐</th><th>回生点</th><th>金额</th><th>支付方式</th><th>状态</th><th>时间</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td class="mono">{{ $row->order_no }}</td>
                        <td>
                            <div>{{ $row->nickname ?: ($row->username ?: '用户 ' . $row->user_id) }}</div>
                            <div class="cell-sub">ID {{ $row->user_id }}</div>
                        </td>
                        <td>{{ $row->title }}</td>
                        <td>
                            {{ $row->coin }}
                            @if ((int)$row->bonus > 0)
                                <span class="cell-sub">+{{ $row->bonus }} 赠送</span>
                            @endif
                        </td>
                        <td>￥{{ number_format((float)$row->amount, 2) }}</td>
                        <td>{{ $row->pay_method }}</td>
                        <td><span class="badge {{ $labels[(int)$row->status][1] ?? '' }}">{{ $labels[(int)$row->status][0] ?? '未知' }}</span></td>
                        <td class="muted nowrap">
                            {{ $row->created_at }}
                            @if (!empty($row->paid_at))
                                <div class="cell-sub">到账 {{ $row->paid_at }}</div>
                            @endif
                        </td>
                        <td>
                            @if ((int)$row->status === 0)
                                <form class="inline-form" method="post" action="/admin/recharge/orders/{{ $row->id }}/paid" onsubmit="return confirm('确认已收到这笔款项？确认后立即给用户加回生点。');">
                                    @csrf
                                    <div class="field" style="flex:0 1 130px;">
                                        <input type="text" name="remark" placeholder="备注（可选）">
                                    </div>
                                    <button class="btn btn-sm" type="submit">确认到账</button>
                                </form>
                                <form method="post" action="/admin/recharge/orders/{{ $row->id }}/cancel" onsubmit="return confirm('确认取消这笔充值订单？');" style="margin-top:6px;">
                                    @csrf
                                    <button class="btn btn-light btn-sm" type="submit">取消订单</button>
                                </form>
                            @else
                                <span class="muted">已处理</span>
                            @endif
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="9"><div class="empty">还没有充值订单</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
