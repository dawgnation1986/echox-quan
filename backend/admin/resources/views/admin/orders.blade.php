@extends('admin.layout')

@section('title', '订单管理')
@section('subtitle', '发货、完成与取消，状态变更会通知用户')

@section('content')
    @php
        $labels = [0 => ['待发货', 'amber'], 1 => ['已发货', 'blue'], 2 => ['已完成', 'green'], 3 => ['已取消', '']];
    @endphp

    <div class="card">
        <form class="filter-bar" method="get" action="/admin/orders">
            <div class="field f-md">
                <label>订单状态</label>
                <select name="status">
                    <option value="">全部</option>
                    @foreach ($labels as $value => $meta)
                        <option value="{{ $value }}" @selected((string)$status === (string)$value)>{{ $meta[0] }}</option>
                    @endforeach
                </select>
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/orders">重置</a>
        </form>

        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>订单号</th><th>商品</th><th>下单用户</th><th>金额</th><th>收货信息</th><th>状态</th><th>时间</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td class="mono">{{ $row->order_no }}</td>
                        <td>
                            <div class="cell-title">{{ $row->goods_name }}</div>
                            <div class="cell-sub">数量 {{ $row->quantity }}</div>
                        </td>
                        <td>{{ $row->nickname ?: ($row->username ?: '用户 ' . $row->user_id) }}</td>
                        <td>
                            @if (($row->price_currency ?? 'balance') === 'coin')
                                <div>{{ rtrim(rtrim(number_format((float)$row->amount, 2), '0'), '.') }} 点</div>
                            @else
                                <div>￥{{ number_format((float)$row->amount_balance, 2) }}</div>
                            @endif
                            <div class="cell-sub">
                                {{ ($row->price_currency ?? 'balance') === 'coin' ? '回生点' : '余额' }} × {{ $row->quantity }}
                                @if ((float)($row->coupon_discount ?? 0) > 0)
                                    · 券抵 {{ ($row->price_currency ?? 'balance') === 'coin' ? rtrim(rtrim(number_format((float)$row->coupon_discount, 2), '0'), '.') . ' 点' : '￥' . number_format((float)$row->coupon_discount, 2) }}
                                @endif
                            </div>
                        </td>
                        <td class="cell-contact">
                            <div class="cell-sub">{{ $row->contact ?: '—' }}</div>
                            <div class="cell-sub">{{ $row->address ?: '—' }}</div>
                            @if (!empty($row->tracking_no))
                                <div class="cell-sub">物流：{{ $row->express_company }} {{ $row->tracking_no }}</div>
                                <div class="express-box" data-express="{{ $row->id }}">
                                    <button class="btn btn-light btn-sm" type="button" data-express-open>查看物流</button>
                                    <div class="express-body"></div>
                                </div>
                            @endif
                        </td>
                        <td>
                            <span class="badge {{ $labels[(int)$row->status][1] ?? '' }}">{{ $labels[(int)$row->status][0] ?? '未知' }}</span>
                        </td>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                        <td>
                            <form class="inline-form" method="post" action="/admin/orders/{{ $row->id }}/status">
                                @csrf
                                <div class="field f-sm">
                                    <select name="status">
                                        @foreach ($labels as $value => $meta)
                                            <option value="{{ $value }}" @selected((int)$row->status === $value)>{{ $meta[0] }}</option>
                                        @endforeach
                                    </select>
                                </div>
                                <div class="field f-sm">
                                    <input type="text" name="express_company" value="{{ $row->express_company }}" placeholder="快递公司">
                                </div>
                                <div class="field f-md">
                                    <input type="text" name="tracking_no" value="{{ $row->tracking_no }}" placeholder="运单号">
                                </div>
                                <button class="btn btn-sm" type="submit">保存</button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="8"><div class="empty">没有符合条件的订单</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
