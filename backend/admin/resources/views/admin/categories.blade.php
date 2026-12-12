@extends('admin.layout')

@section('title', '分类管理')
@section('subtitle', 'APP 发布页的可选分类，停用后不再下发')

@section('content')
    <div class="card">
        <div class="card-head"><h2>新增分类</h2><span class="hint">新增后 APP 发布页立即可选</span></div>
        <form method="post" action="/admin/categories">
            @csrf
            <div class="form-row">
                <div class="field" style="flex:2 1 240px;">
                    <label>分类名称</label>
                    <input type="text" name="name" placeholder="例如：插件" maxlength="32">
                </div>
                <div class="field" style="flex:0 1 130px;">
                    <label>排序（越小越靠前）</label>
                    <input type="number" name="sort" value="{{ (int)($rows->max('sort') ?? 0) + 1 }}">
                </div>
                <div class="field" style="flex:0 1 130px;">
                    <label>状态</label>
                    <select name="active">
                        <option value="1">启用</option>
                        <option value="0">停用</option>
                    </select>
                </div>
            </div>
            <button class="btn" type="submit">新增分类</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>分类列表</h2>
            <span class="hint">共 {{ $rows->count() }} 个 · 已被源码引用的分类不能删除</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>分类名称</th><th>排序</th><th>状态</th><th>被引用</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>
                            <input form="cat{{ $row->id }}" type="text" name="name" value="{{ $row->name }}" maxlength="32">
                            <div class="cell-sub">{{ $row->slug }}</div>
                        </td>
                        <td>
                            <input form="cat{{ $row->id }}" type="number" name="sort" value="{{ $row->sort }}" style="width:88px;">
                        </td>
                        <td>
                            <select form="cat{{ $row->id }}" name="active" style="width:96px;">
                                <option value="1" @selected((int)$row->active === 1)>启用</option>
                                <option value="0" @selected((int)$row->active === 0)>停用</option>
                            </select>
                        </td>
                        <td>
                            @if ((int)$row->source_count > 0)
                                <span class="badge blue">{{ $row->source_count }} 个源码</span>
                            @else
                                <span class="badge">暂无引用</span>
                            @endif
                        </td>
                        <td>
                            <div class="actions">
                                <form id="cat{{ $row->id }}" method="post" action="/admin/categories/{{ $row->id }}">
                                    @csrf
                                    <button class="btn btn-sm" type="submit">保存</button>
                                </form>
                                <form method="post" action="/admin/categories/{{ $row->id }}/toggle">
                                    @csrf
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->active === 1 ? '停用' : '启用' }}</button>
                                </form>
                                <form method="post" action="/admin/categories/{{ $row->id }}/delete" onsubmit="return confirm('确认删除分类「{{ $row->name }}」？');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="5"><div class="empty">还没有分类，先在上方新增一个</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
