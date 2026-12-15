@extends('admin.layout')

@section('title', '优惠券')
@section('subtitle', '积分券与余额券分开管理，可发放给单个、多选或全体用户')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>券概况</h2>
            <span class="hint">已发放 {{ $stats['issued'] }} 张 · 已核销 {{ $stats['used'] }} 张</span>
        </div>
        <div class="stat-grid">
            <div class="stat-item">
                <div class="stat-label">在架券</div>
                <div class="stat-value">{{ $stats['active'] }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">已发出</div>
                <div class="stat-value">{{ $stats['issued'] }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">已使用</div>
                <div class="stat-value">{{ $stats['used'] }}</div>
            </div>
            <div class="stat-item">
                <div class="stat-label">可购买券</div>
                <div class="stat-value">{{ $stats['purchasable'] }}</div>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head"><h2>新建优惠券</h2><span class="hint">折扣率填 90 表示 9 折；立减额按券的币种计</span></div>
        <form method="post" action="/admin/coupons">
            @csrf
            <div class="form-row">
                <div class="field f-xl">
                    <label>券名称</label>
                    <input type="text" name="title" placeholder="例如：源码 9 折券">
                </div>
                <div class="field f-md">
                    <label>适用范围</label>
                    <select name="scope">
                        <option value="all">源码与商城通用</option>
                        <option value="source">仅源码</option>
                        <option value="goods">仅商城</option>
                    </select>
                </div>
                <div class="field f-md">
                    <label>券币种</label>
                    <select name="currency">
                        <option value="coin">积分券（抵回生点）</option>
                        <option value="balance">余额券（抵现金）</option>
                    </select>
                </div>
                <div class="field f-md">
                    <label>类型</label>
                    <select name="kind">
                        <option value="cash">立减</option>
                        <option value="discount">折扣</option>
                    </select>
                </div>
                <div class="field f-sm">
                    <label>面额 / 折扣</label>
                    <input type="number" name="value" value="5" step="0.01" min="0">
                </div>
                <div class="field f-sm">
                    <label>门槛</label>
                    <input type="number" name="min_amount" value="0" step="0.01" min="0">
                </div>
            </div>
            <div class="form-row">
                <div class="field f-sm">
                    <label>发行上限（0 不限）</label>
                    <input type="number" name="total" value="0" min="0">
                </div>
                <div class="field f-sm">
                    <label>每人限领</label>
                    <input type="number" name="per_user" value="1" min="1">
                </div>
                <div class="field f-md">
                    <label>截止日期</label>
                    <input type="date" name="end_at">
                </div>
                <div class="field f-sm">
                    <label>可购买</label>
                    <select name="purchasable">
                        <option value="0">否（发放用）</option>
                        <option value="1">是（卡包可买）</option>
                    </select>
                </div>
                <div class="field f-sm">
                    <label>售价</label>
                    <input type="number" name="price" value="0" step="0.01" min="0">
                </div>
                <div class="field f-md">
                    <label>售价币种</label>
                    <select name="buy_currency">
                        <option value="coin">回生点</option>
                        <option value="balance">余额</option>
                    </select>
                </div>
                <div class="field f-sm">
                    <label>状态</label>
                    <select name="status">
                        <option value="1">上架</option>
                        <option value="0">下架</option>
                    </select>
                </div>
            </div>
            <button class="btn" type="submit">创建优惠券</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>发放优惠券</h2><span class="hint">多选用户用逗号或换行分隔用户 ID</span></div>
        <form method="post" action="/admin/coupons/grant">
            @csrf
            <div class="form-row">
                <div class="field f-xl">
                    <label>选择优惠券</label>
                    <select name="coupon_id">
                        @foreach ($rows as $row)
                            <option value="{{ $row->id }}">#{{ $row->id }} {{ $row->title }}（{{ $row->currency === 'balance' ? '余额券' : '积分券' }}）</option>
                        @endforeach
                    </select>
                </div>
                <div class="field f-md">
                    <label>发放对象</label>
                    <select name="target" data-target-select>
                        <option value="ids">指定用户</option>
                        <option value="all">全体用户</option>
                    </select>
                </div>
                <div class="field f-xl">
                    <label>选择用户（可搜索、多选）</label>
                    <div data-target-picker>
                        <div class="user-picker" data-multi="1">
                            <input type="hidden" name="user_ids" value="">
                            <div class="picker-chips" data-chips></div>
                            <button class="btn btn-light btn-sm" type="button" data-picker-open>选择用户</button>
                        </div>
                    </div>
                </div>
            </div>
            <button class="btn" type="submit">发放</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>券列表</h2><span class="hint">共 {{ $rows->count() }} 张模板</span></div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>#</th><th>名称</th><th>范围</th><th>币种</th><th>优惠</th><th>门槛</th><th>发放/上限</th><th>可购买</th><th>状态</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>{{ $row->id }}</td>
                        <td>
                            <div class="cell-title">{{ $row->title }}</div>
                            <div class="cell-sub">
                                {{ $row->kind === 'discount' ? '折扣券' : '立减券' }}
                                · 每人限领 {{ $row->per_user }}
                                @if (!empty($row->end_at)) · 至 {{ $row->end_at }} @endif
                            </div>
                        </td>
                        <td>{{ ['source' => '源码', 'goods' => '商城', 'all' => '通用'][$row->scope] ?? '通用' }}</td>
                        <td>{{ $row->currency === 'balance' ? '余额' : '回生点' }}</td>
                        <td>
                            @if ($row->kind === 'discount')
                                {{ rtrim(rtrim(number_format((float)$row->value / 10, 2, '.', ''), '0'), '.') }} 折
                            @else
                                {{ $row->currency === 'balance' ? '￥' . number_format((float)$row->value, 2) : (int)$row->value . ' 点' }}
                            @endif
                        </td>
                        <td>{{ (float)$row->min_amount > 0 ? rtrim(rtrim(number_format((float)$row->min_amount, 2, '.', ''), '0'), '.') : '无' }}</td>
                        <td>{{ $row->issued }} / {{ (int)$row->total > 0 ? $row->total : '不限' }}</td>
                        <td>
                            @if ((int)$row->purchasable === 1)
                                <span class="badge blue">￥{{ number_format((float)$row->price, 2) }}</span>
                            @else
                                <span class="muted">否</span>
                            @endif
                        </td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">上架</span>
                            @else
                                <span class="badge">下架</span>
                            @endif
                        </td>
                        <td>
                            <div class="actions">
                                <form class="inline-form" method="post" action="/admin/coupons/{{ $row->id }}/toggle">
                                    @csrf
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->status === 1 ? '下架' : '上架' }}</button>
                                </form>
                                <form class="inline-form" method="post" action="/admin/coupons/{{ $row->id }}/delete" onsubmit="return confirm('删除这张券？已发到用户卡包里的会保留。');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="10">
                            <details>
                                <summary class="cell-link">编辑这张券</summary>
                                <form method="post" action="/admin/coupons/{{ $row->id }}">
                                    @csrf
                                    <div class="form-row">
                                        <div class="field f-xl">
                                            <label>名称</label>
                                            <input type="text" name="title" value="{{ $row->title }}">
                                        </div>
                                        <div class="field f-md">
                                            <label>范围</label>
                                            <select name="scope">
                                                <option value="all" @selected($row->scope === 'all')>通用</option>
                                                <option value="source" @selected($row->scope === 'source')>仅源码</option>
                                                <option value="goods" @selected($row->scope === 'goods')>仅商城</option>
                                            </select>
                                        </div>
                                        <div class="field f-md">
                                            <label>币种</label>
                                            <select name="currency">
                                                <option value="coin" @selected($row->currency === 'coin')>积分券</option>
                                                <option value="balance" @selected($row->currency === 'balance')>余额券</option>
                                            </select>
                                        </div>
                                        <div class="field f-md">
                                            <label>类型</label>
                                            <select name="kind">
                                                <option value="cash" @selected($row->kind === 'cash')>立减</option>
                                                <option value="discount" @selected($row->kind === 'discount')>折扣</option>
                                            </select>
                                        </div>
                                        <div class="field f-sm">
                                            <label>面额/折扣</label>
                                            <input type="number" name="value" value="{{ $row->value }}" step="0.01" min="0">
                                        </div>
                                        <div class="field f-sm">
                                            <label>门槛</label>
                                            <input type="number" name="min_amount" value="{{ $row->min_amount }}" step="0.01" min="0">
                                        </div>
                                    </div>
                                    <div class="form-row">
                                        <div class="field f-sm">
                                            <label>上限</label>
                                            <input type="number" name="total" value="{{ $row->total }}" min="0">
                                        </div>
                                        <div class="field f-sm">
                                            <label>限领</label>
                                            <input type="number" name="per_user" value="{{ $row->per_user }}" min="1">
                                        </div>
                                        <div class="field f-sm">
                                            <label>可购买</label>
                                            <select name="purchasable">
                                                <option value="0" @selected((int)$row->purchasable === 0)>否</option>
                                                <option value="1" @selected((int)$row->purchasable === 1)>是</option>
                                            </select>
                                        </div>
                                        <div class="field f-sm">
                                            <label>售价</label>
                                            <input type="number" name="price" value="{{ $row->price }}" step="0.01" min="0">
                                        </div>
                                        <div class="field f-md">
                                            <label>售价币种</label>
                                            <select name="buy_currency">
                                                <option value="coin" @selected($row->buy_currency === 'coin')>回生点</option>
                                                <option value="balance" @selected($row->buy_currency === 'balance')>余额</option>
                                            </select>
                                        </div>
                                        <div class="field f-sm">
                                            <label>状态</label>
                                            <select name="status">
                                                <option value="1" @selected((int)$row->status === 1)>上架</option>
                                                <option value="0" @selected((int)$row->status === 0)>下架</option>
                                            </select>
                                        </div>
                                    </div>
                                    <button class="btn btn-sm" type="submit">保存修改</button>
                                </form>
                            </details>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="10"><div class="empty">还没有优惠券，先在上方创建一张</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
