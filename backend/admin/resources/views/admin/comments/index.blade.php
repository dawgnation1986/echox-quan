@extends('admin.layout')

@section('title', '评论管理')
@section('subtitle', '隐藏或删除不当评论')

@section('content')
    <div class="card">
        <form class="filter-bar" method="get" action="/admin/comments">
            <div class="field">
                <label>关键词</label>
                <input type="text" name="q" value="{{ $keyword }}" placeholder="评论内容 / 用户名 / ID">
            </div>
            <button class="btn" type="submit">搜索</button>
            <a class="btn btn-light" href="/admin/comments">重置</a>
        </form>

        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>评论内容</th><th>所属源码</th><th>评论人</th><th>点赞</th><th>状态</th><th>时间</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td style="max-width:340px;">
                            <div class="cell-title" style="font-weight:500;">{{ mb_substr($row->content, 0, 80) }}</div>
                            <div class="cell-sub">ID {{ $row->id }}{{ (int)$row->parent_id > 0 ? ' · 回复 #' . $row->parent_id : '' }}</div>
                        </td>
                        <td>{{ $row->source_title ?: '已删除' }}</td>
                        <td>{{ $row->nickname ?: ($row->username ?: '匿名') }}</td>
                        <td>{{ $row->like_count }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">正常</span>
                            @else
                                <span class="badge amber">已隐藏</span>
                            @endif
                        </td>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                        <td>
                            <div class="actions">
                                <form method="post" action="/admin/comments/{{ $row->id }}/toggle">
                                    @csrf
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$row->status === 1 ? '隐藏' : '恢复' }}</button>
                                </form>
                                <form method="post" action="/admin/comments/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这条评论？');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="7"><div class="empty">没有匹配的评论</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>

        <div class="pager">
            <div>共 {{ $pager['total'] }} 条 · 第 {{ $pager['page'] }} / {{ $pager['last'] }} 页</div>
            <div class="pages">
                @if ($pager['hasPrev'])
                    <a href="/admin/comments?page={{ $pager['page'] - 1 }}&q={{ urlencode($keyword) }}">上一页</a>
                @endif
                <span class="current">{{ $pager['page'] }}</span>
                @if ($pager['hasNext'])
                    <a href="/admin/comments?page={{ $pager['page'] + 1 }}&q={{ urlencode($keyword) }}">下一页</a>
                @endif
            </div>
        </div>
    </div>
@endsection
