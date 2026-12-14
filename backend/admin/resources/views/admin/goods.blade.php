@extends('admin.layout')

@section('title', '商城商品')
@section('subtitle', '上架、编辑与库存管理')

@section('content')
    <div class="card">
        <div class="card-head"><h2>新增商品</h2></div>
        <form method="post" action="/admin/goods">
            @csrf
            <div class="form-row">
                <div class="field" style="flex:2 1 240px;">
                    <label>商品名称</label>
                    <input type="text" name="name" placeholder="例如：回生点礼包 1000">
                </div>
                <div class="field f-md">
                    <label>定价方式</label>
                    <select name="price_currency">
                        <option value="coin">回生点</option>
                        <option value="balance">余额（元）</option>
                    </select>
                </div>
                <div class="field" style="flex:0 1 130px;">
                    <label>回生点价格</label>
                    <input type="number" name="price" value="0" min="0">
                </div>
                <div class="field" style="flex:0 1 130px;">
                    <label>余额价格（元）</label>
                    <input type="number" name="price_balance" value="0" min="0" step="0.01">
                </div>
                <div class="field" style="flex:0 1 120px;">
                    <label>库存</label>
                    <input type="number" name="stock" value="100" min="0">
                </div>
                <div class="field" style="flex:0 1 120px;">
                    <label>分类</label>
                    <input type="text" name="category" value="虚拟">
                </div>
            </div>
            <div class="field">
                <label>商品描述</label>
                <input type="text" name="description" placeholder="一句话说明商品内容">
            </div>
            <div class="field">
                <label>封面图地址（可留空）</label>
                <input type="text" name="cover" placeholder="https://...">
            </div>
            <button class="btn" type="submit">上架商品</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>商品列表</h2><span class="hint">共 {{ $rows->count() }} 件</span></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>商品</th><th>分类</th><th>价格</th><th>库存</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>
                            <div class="cell-title">{{ $row->name }}</div>
                            <div class="cell-sub">{{ mb_substr((string)$row->description, 0, 40) ?: '暂无描述' }}</div>
                        </td>
                        <td>{{ $row->category }}</td>
                        <td>
                            @if (($row->price_currency ?? 'coin') === 'balance')
                                ￥{{ number_format((float)$row->price_balance, 2) }}
                            @else
                                {{ $row->price }}
                            @endif
                        </td>
                        <td>{{ $row->stock }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">在售</span>
                            @else
                                <span class="badge">已下架</span>
                            @endif
                        </td>
                        <td>
                            <form method="post" action="/admin/goods/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这个商品？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="6" style="background:#fbfdff;padding:0 12px 12px;">
                            <details>
                                <summary style="cursor:pointer;font-size:11.5px;color:var(--blue);padding:6px 0;">编辑商品</summary>
                                <form method="post" action="/admin/goods/{{ $row->id }}" style="padding-top:8px;">
                                    @csrf
                                    <div class="form-row">
                                        <div class="field" style="flex:2 1 220px;">
                                            <label>名称</label>
                                            <input type="text" name="name" value="{{ $row->name }}">
                                        </div>
                                        <div class="field f-md">
                                            <label>定价方式</label>
                                            <select name="price_currency">
                                                <option value="coin" @selected(($row->price_currency ?? 'coin') === 'coin')>回生点</option>
                                                <option value="balance" @selected(($row->price_currency ?? 'coin') === 'balance')>余额（元）</option>
                                            </select>
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>回生点价格</label>
                                            <input type="number" name="price" value="{{ $row->price }}" min="0">
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>余额价格</label>
                                            <input type="number" name="price_balance" value="{{ $row->price_balance ?? 0 }}" min="0" step="0.01">
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>库存</label>
                                            <input type="number" name="stock" value="{{ $row->stock }}" min="0">
                                        </div>
                                        <div class="field" style="flex:0 1 110px;">
                                            <label>分类</label>
                                            <input type="text" name="category" value="{{ $row->category }}">
                                        </div>
                                        <div class="field" style="flex:0 1 120px;">
                                            <label>状态</label>
                                            <select name="status">
                                                <option value="1" @selected((int)$row->status === 1)>在售</option>
                                                <option value="0" @selected((int)$row->status === 0)>下架</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div class="field">
                                        <label>描述</label>
                                        <input type="text" name="description" value="{{ $row->description }}">
                                    </div>
                                    <div class="field">
                                        <label>封面地址</label>
                                        <input type="text" name="cover" value="{{ $row->cover }}">
                                    </div>
                                    <button class="btn btn-sm" type="submit">保存修改</button>
                                </form>
                            </details>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="6"><div class="empty">还没有商品，先在上方新增一个</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
