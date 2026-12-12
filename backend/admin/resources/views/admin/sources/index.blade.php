@extends('admin.layout')

@section('title', '源码管理')
@section('subtitle', '审核上架、编辑资料与删除违规内容')

@section('content')
    <div class="card">
        <form class="filter-bar" method="get" action="/admin/sources">
            <div class="field">
                <label>关键词</label>
                <input type="text" name="q" value="{{ $keyword }}" placeholder="标题 / 包名 / ID">
            </div>
            <div class="field" style="flex:0 1 140px;">
                <label>状态</label>
                <select name="status">
                    <option value="">全部</option>
                    <option value="1" @selected($status === '1')>已上架</option>
                    <option value="0" @selected($status === '0')>已下架</option>
                </select>
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/sources">重置</a>
        </form>

        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>源码</th>
                    <th>作者</th>
                    <th>分类</th>
                    <th>下载</th>
                    <th>价格</th>
                    <th>状态</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>
                            <div class="cell-title">{{ $row->title }}</div>
                            <div class="cell-sub">ID {{ $row->id }} · {{ $row->pkg }} · v{{ $row->version }}</div>
                        </td>
                        <td>{{ $row->author_nickname ?: ($row->author_username ?: '未知') }}</td>
                        <td>{{ $row->type_name ?: '未分类' }}</td>
                        <td>{{ $row->download_count }}</td>
                        <td>{{ (int)$row->price > 0 ? $row->price . ' 回生点' : '免费' }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">已上架</span>
                            @else
                                <span class="badge amber">已下架</span>
                            @endif
                        </td>
                        <td>
                            <div class="actions">
                                <form method="post" action="/admin/sources/{{ $row->id }}/toggle">
                                    @csrf
                                    <button class="btn btn-sm {{ (int)$row->status === 1 ? 'btn-light' : 'btn-soft' }}" type="submit">
                                        {{ (int)$row->status === 1 ? '下架' : '上架' }}
                                    </button>
                                </form>
                                <form method="post" action="/admin/sources/{{ $row->id }}/delete" onsubmit="return confirm('删除后源码与评论、收藏记录会一起清除，确认删除？');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="7" style="background:#fbfdff;padding:0 12px 12px;">
                            <details>
                                <summary style="cursor:pointer;font-size:11.5px;color:var(--blue);padding:6px 0;">编辑这条源码</summary>
                                <form method="post" action="/admin/sources/{{ $row->id }}" style="padding-top:8px;">
                                    @csrf
                                    <div class="form-row">
                                        <div class="field" style="flex:2 1 280px;">
                                            <label>标题</label>
                                            <input type="text" name="title" value="{{ $row->title }}">
                                        </div>
                                        <div class="field" style="flex:0 1 130px;">
                                            <label>版本号</label>
                                            <input type="text" name="version" value="{{ $row->version }}">
                                        </div>
                                        <div class="field" style="flex:0 1 150px;">
                                            <label>分类</label>
                                            <select name="type_id">
                                                @foreach ($types as $type)
                                                    <option value="{{ $type->id }}" @selected((int)$row->type_id === (int)$type->id)>{{ $type->name }}</option>
                                                @endforeach
                                            </select>
                                        </div>
                                        <div class="field" style="flex:0 1 130px;">
                                            <label>价格（回生点）</label>
                                            <input type="number" name="price" value="{{ $row->price }}" min="0">
                                        </div>
                                        <div class="field" style="flex:0 1 130px;">
                                            <label>状态</label>
                                            <select name="status">
                                                <option value="1" @selected((int)$row->status === 1)>上架</option>
                                                <option value="0" @selected((int)$row->status === 0)>下架</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div class="field">
                                        <label>简介</label>
                                        <input type="text" name="intro" value="{{ $row->intro }}">
                                    </div>
                                    <button class="btn btn-sm" type="submit">保存修改</button>
                                </form>
                            </details>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="7"><div class="empty">没有匹配的源码</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>

        <div class="pager">
            <div>共 {{ $pager['total'] }} 条 · 第 {{ $pager['page'] }} / {{ $pager['last'] }} 页</div>
            <div class="pages">
                @if ($pager['hasPrev'])
                    <a href="/admin/sources?page={{ $pager['page'] - 1 }}&q={{ urlencode($keyword) }}&status={{ $status }}">上一页</a>
                @endif
                <span class="current">{{ $pager['page'] }}</span>
                @if ($pager['hasNext'])
                    <a href="/admin/sources?page={{ $pager['page'] + 1 }}&q={{ urlencode($keyword) }}&status={{ $status }}">下一页</a>
                @endif
            </div>
        </div>
    </div>
@endsection
