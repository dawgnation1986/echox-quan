@extends('admin.layout')

@section('title', '充值套餐')
@section('subtitle', '回生点套餐、兑换比例与支付方式配置')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>充值设置</h2>
            <span class="hint">待确认 {{ $pending }} 单 · 今日已到账 {{ $paidToday }} 单</span>
        </div>
        <form method="post" action="/admin/recharge/config">
            @csrf
            <div class="form-row">
                <div class="field" style="flex:0 1 150px;">
                    <label>充值开关</label>
                    <select name="recharge_enabled">
                        <option value="1" @selected($config['recharge_enabled'] === '1')>开启</option>
                        <option value="0" @selected($config['recharge_enabled'] !== '1')>关闭</option>
                    </select>
                </div>
                <div class="field" style="flex:0 1 150px;">
                    <label>自动到账（调试）</label>
                    <select name="recharge_auto_paid">
                        <option value="0" @selected($config['recharge_auto_paid'] !== '1')>关闭（人工确认）</option>
                        <option value="1" @selected($config['recharge_auto_paid'] === '1')>开启（下单即到账）</option>
                    </select>
                </div>
                <div class="field" style="flex:0 1 130px;">
                    <label>充值比例（1 元 = ? 点）</label>
                    <input type="number" name="recharge_ratio" value="{{ $config['recharge_ratio'] }}" min="1">
                </div>
                <div class="field" style="flex:0 1 150px;">
                    <label>兑换比例（1 元 = ? 点）</label>
                    <input type="number" name="wallet_exchange_ratio" value="{{ $config['wallet_exchange_ratio'] }}" min="1">
                </div>
                <div class="field f-md">
                    <label>余额兑换开关</label>
                    <select name="wallet_exchange_enabled">
                        <option value="1" @selected($config['wallet_exchange_enabled'] === '1')>开启</option>
                        <option value="0" @selected($config['wallet_exchange_enabled'] !== '1')>关闭</option>
                    </select>
                </div>
                <div class="field" style="flex:0 1 110px;">
                    <label>最低金额（元）</label>
                    <input type="number" name="recharge_min" value="{{ $config['recharge_min'] }}" min="1">
                </div>
                <div class="field" style="flex:0 1 110px;">
                    <label>最高金额（元）</label>
                    <input type="number" name="recharge_max" value="{{ $config['recharge_max'] }}" min="1">
                </div>
            </div>
            <div class="field">
                <label>充值说明（显示在 APP 充值页顶部）</label>
                <input type="text" name="recharge_note" value="{{ $config['recharge_note'] }}" placeholder="充值后回生点实时到账">
            </div>
            <div class="field">
                <label>支付方式（每行一个：标识|名称|说明）</label>
                <textarea name="recharge_methods" rows="3" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:12px;">{{ $config['recharge_methods'] }}</textarea>
            </div>
            <button class="btn" type="submit">保存设置</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>新增套餐</h2><span class="hint">价格单位：元</span></div>
        <form method="post" action="/admin/recharge/packages">
            @csrf
            <div class="form-row">
                <div class="field" style="flex:2 1 200px;">
                    <label>套餐名称</label>
                    <input type="text" name="title" placeholder="例如：600 回生点 / 余额 ￥30">
                </div>
                <div class="field f-md">
                    <label>到账类型</label>
                    <select name="credit_type">
                        <option value="coin">回生点</option>
                        <option value="balance">现金余额</option>
                    </select>
                </div>
                <div class="field" style="flex:0 1 120px;">
                    <label>回生点（余额套餐填 0）</label>
                    <input type="number" name="coin" value="100" min="0">
                </div>
                <div class="field" style="flex:0 1 110px;">
                    <label>赠送点数</label>
                    <input type="number" name="bonus" value="0" min="0">
                </div>
                <div class="field" style="flex:0 1 110px;">
                    <label>售价（元）</label>
                    <input type="number" name="price" value="6" min="0.01" step="0.01">
                </div>
            </div>
            <div class="form-row">
                <div class="field" style="flex:0 1 130px;">
                    <label>角标</label>
                    <input type="text" name="tag" placeholder="热销 / 超值">
                </div>
                <div class="field" style="flex:0 1 110px;">
                    <label>排序</label>
                    <input type="number" name="sort" value="0">
                </div>
                <div class="field" style="flex:0 1 130px;">
                    <label>推荐</label>
                    <select name="hot">
                        <option value="0">普通</option>
                        <option value="1">推荐</option>
                    </select>
                </div>
            </div>
            <button class="btn" type="submit">上架套餐</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>套餐列表</h2><span class="hint">共 {{ $rows->count() }} 个</span></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>套餐</th><th>回生点</th><th>赠送</th><th>售价</th><th>排序</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>
                            <div class="cell-title">{{ $row->title }}</div>
                            <div class="cell-sub">
                                @if (($row->credit_type ?? 'coin') === 'balance')
                                    <span class="badge blue">到账余额</span>
                                @else
                                    <span class="badge green">到账回生点</span>
                                @endif
                                @if (!empty($row->tag))
                                    <span class="badge amber">{{ $row->tag }}</span>
                                @endif
                                @if ((int)$row->hot === 1)
                                    <span class="badge blue">推荐</span>
                                @endif
                            </div>
                        </td>
                        <td>{{ $row->coin }}</td>
                        <td>{{ $row->bonus }}</td>
                        <td>￥{{ number_format((float)$row->price, 2) }}</td>
                        <td>{{ $row->sort }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">上架中</span>
                            @else
                                <span class="badge">已下架</span>
                            @endif
                        </td>
                        <td>
                            <form method="post" action="/admin/recharge/packages/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这个套餐？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="7" style="background:#fbfdff;padding:0 12px 12px;">
                            <details>
                                <summary style="cursor:pointer;font-size:11.5px;color:var(--blue);padding:6px 0;">编辑套餐</summary>
                                <form method="post" action="/admin/recharge/packages/{{ $row->id }}" style="padding-top:8px;">
                                    @csrf
                                    <div class="form-row">
                                        <div class="field" style="flex:2 1 200px;">
                                            <label>名称</label>
                                            <input type="text" name="title" value="{{ $row->title }}">
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>回生点</label>
                                            <input type="number" name="coin" value="{{ $row->coin }}" min="0">
                                        </div>
                                        <div class="field f-md">
                                            <label>到账类型</label>
                                            <select name="credit_type">
                                                <option value="coin" @selected(($row->credit_type ?? 'coin') === 'coin')>回生点</option>
                                                <option value="balance" @selected(($row->credit_type ?? 'coin') === 'balance')>现金余额</option>
                                            </select>
                                        </div>
                                        <div class="field" style="flex:0 1 100px;">
                                            <label>赠送</label>
                                            <input type="number" name="bonus" value="{{ $row->bonus }}" min="0">
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>售价（元）</label>
                                            <input type="number" name="price" value="{{ $row->price }}" min="0.01" step="0.01">
                                        </div>
                                    </div>
                                    <div class="form-row">
                                        <div class="field" style="flex:0 1 120px;">
                                            <label>角标</label>
                                            <input type="text" name="tag" value="{{ $row->tag }}">
                                        </div>
                                        <div class="field" style="flex:0 1 100px;">
                                            <label>排序</label>
                                            <input type="number" name="sort" value="{{ $row->sort }}">
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>推荐</label>
                                            <select name="hot">
                                                <option value="1" @selected((int)$row->hot === 1)>推荐</option>
                                                <option value="0" @selected((int)$row->hot === 0)>普通</option>
                                            </select>
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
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
                    <tr><td colspan="7"><div class="empty">还没有充值套餐，先在上方新增一个</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
