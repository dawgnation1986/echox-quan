@extends('admin.layout')

@section('title', '论坛回复')
@section('subtitle', '论坛管理 · 回复（查看与删除）')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>回复列表</h2>
            <span class="hint">共 {{ $rows->count() }} 条（最多显示最近 120 条）</span>
        </div>
        <form method="get" action="/admin/forum/replies" class="forum-filter">
            <div class="field f-md">
                <label>关键词</label>
                <input type="text" name="q" value="{{ $keyword }}" placeholder="回复内容 / 帖子标题 / 昵称">
            </div>
            <div class="field f-120">
                <label>&nbsp;</label>
                <button class="btn" type="submit">搜索</button>
            </div>
            <div class="field f-120">
                <label>&nbsp;</label>
                <a class="btn btn-light" href="/admin/forum/replies">重置</a>
            </div>
        </form>
    </div>

    <div class="card">
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>ID</th>
                    <th>所属帖子</th>
                    <th>作者</th>
                    <th>回复内容</th>
                    <th>楼层</th>
                    <th>赞</th>
                    <th>时间</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>{{ $row->id }}</td>
                        <td class="forum-title-cell"><div class="cell-title">#{{ $row->topic_id }} {{ \Illuminate\Support\Str::limit($row->topic_title, 26) }}</div></td>
                        <td>{{ $row->nickname ?: $row->username }}<div class="forum-table-muted">{{ '@' . $row->username }}</div></td>
                        <td class="forum-title-cell"><div class="forum-table-muted">{{ \Illuminate\Support\Str::limit($row->content, 80) }}</div></td>
                        <td>#{{ $row->floor }}</td>
                        <td>{{ $row->likes_count }}</td>
                        <td class="forum-table-muted">{{ $row->created_at }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <form method="post" action="/admin/forum/replies/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这条回复？');">
                                    @csrf
                                    <button class="btn btn-danger btn-sm" type="submit">删除</button>
                                </form>
                            @else
                                <span class="forum-badge del">已删除</span>
                            @endif
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="8"><div class="empty">没有符合条件的回复</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
