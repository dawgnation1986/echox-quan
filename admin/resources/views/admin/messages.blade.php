@extends('admin.layout')

@section('title', '群聊消息')
@section('subtitle', '以官方身份发布群聊消息，或清理违规内容')

@section('content')
    <div class="card">
        <div class="card-head"><h2>官方发言</h2><span class="hint">消息会立即出现在 APP 群聊里</span></div>
        <form method="post" action="/admin/messages">
            @csrf
            <div class="field">
                <label>消息内容</label>
                <textarea name="content" placeholder="以「官方」身份发送一条群聊消息"></textarea>
            </div>
            <button class="btn" type="submit">发送消息</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>最近消息</h2><span class="hint">最多显示 120 条</span></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th style="width:70px;">ID</th><th>发送者</th><th>内容</th><th>时间</th><th style="width:80px;">操作</th></tr></thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td class="muted">{{ $row->id }}</td>
                        <td>
                            @if ((int)$row->user_id === 0)
                                <span class="badge blue">官方</span>
                            @else
                                {{ $row->nickname ?: ($row->username ?: '用户 ' . $row->user_id) }}
                            @endif
                        </td>
                        <td>{{ $row->content }}</td>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                        <td>
                            <form method="post" action="/admin/messages/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这条消息？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="5"><div class="empty">还没有群聊消息</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
