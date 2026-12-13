@extends('admin.layout')

@section('title', '客服工作台')
@section('subtitle', '查看用户咨询会话并直接回复')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>客服账号</h2>
            <span class="hint">APP「联系客服」会以该账号收发私信</span>
        </div>
        @if ($serviceUser)
            <div class="kv">
                <span>当前客服</span>
                <span>#{{ $serviceUser->id }} {{ $serviceUser->nickname ?: $serviceUser->username }}</span>
            </div>
        @else
            <div class="empty">还没有可用的客服账号，请先选择一个用户</div>
        @endif
        <form method="post" action="/admin/service/account" class="inline-form" style="margin-top:12px;">
            @csrf
            <div class="field" style="flex:1 1 260px;">
                <label>选择客服账号</label>
                <select name="service_user_id">
                    @foreach ($accounts as $account)
                        <option value="{{ $account->id }}" @selected($serviceId === (int)$account->id)>
                            #{{ $account->id }} {{ $account->nickname ?: $account->username }}
                        </option>
                    @endforeach
                </select>
            </div>
            <button class="btn btn-sm" type="submit">保存客服账号</button>
        </form>
        <div class="hint" style="margin-top:8px;">用户端会看到该账号的头像与昵称，建议使用官方运营账号。</div>
    </div>

    @if ($chatUser)
        <div class="card">
            <div class="card-head">
                <h2>与 {{ $chatUser->nickname ?: $chatUser->username }} 的会话</h2>
                <a class="btn btn-light btn-sm" href="/admin/service">返回会话列表</a>
            </div>
            <div class="kv"><span>用户</span><span>#{{ $chatUser->id }} {{ $chatUser->nickname ?: $chatUser->username }}（&#64;{{ $chatUser->username }}）</span></div>
            <div class="kv"><span>热度 / 回生点</span><span>{{ $chatUser->heat }} / {{ $chatUser->coin }}</span></div>
            @if ($chatUser->bio)
                <div class="kv"><span>简介</span><span>{{ $chatUser->bio }}</span></div>
            @endif
            <div style="max-height:460px;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:6px 0;">
                @forelse ($messages as $message)
                    @php($mine = (int)$message->from_id === $serviceId)
                    <div style="display:flex;justify-content:{{ $mine ? 'flex-end' : 'flex-start' }};">
                        <div style="max-width:76%;background:{{ $mine ? 'var(--blue-dark)' : 'var(--blue-soft)' }};color:{{ $mine ? '#fff' : 'var(--ink)' }};padding:9px 12px;border-radius:12px;font-size:13px;line-height:1.5;white-space:pre-wrap;">
                            {{ $message->content }}
                            <div style="font-size:10px;opacity:.65;margin-top:4px;">{{ $message->created_at }}</div>
                        </div>
                    </div>
                @empty
                    <div class="empty">还没有聊天记录，发送第一条回复吧</div>
                @endforelse
            </div>
            <form method="post" action="/admin/service/reply" style="margin-top:12px;">
                @csrf
                <input type="hidden" name="user_id" value="{{ $chatUser->id }}">
                <div class="field">
                    <label>回复内容</label>
                    <textarea name="content" style="min-height:80px;" placeholder="输入回复内容，用户 APP 内会立即收到"></textarea>
                </div>
                <button class="btn" type="submit">发送回复</button>
            </form>
        </div>
    @else
        <div class="card">
            <div class="card-head">
                <h2>用户咨询会话</h2>
                <span class="hint">共 {{ count($rows) }} 个会话</span>
            </div>
            @forelse ($rows as $row)
                <a href="/admin/service?user={{ $row->id }}" style="display:block;padding:12px 0;border-bottom:1px dashed #eef3fb;color:inherit;text-decoration:none;">
                    <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;">
                        <div class="cell-title">{{ $row->nickname ?: $row->username }} · #{{ $row->id }}</div>
                        <div style="display:flex;gap:8px;align-items:center;">
                            @if ((int)$row->unread > 0)
                                <span class="badge amber">{{ $row->unread }} 条未读</span>
                            @endif
                            <span class="cell-sub">{{ $row->created_at }}</span>
                        </div>
                    </div>
                    <div class="cell-sub" style="margin-top:5px;">
                        {{ (int)$row->from_id === $serviceId ? '客服：' : '' }}{{ \Illuminate\Support\Str::limit((string)$row->last_message, 80) }}
                    </div>
                </a>
            @empty
                <div class="empty">还没有用户发起客服咨询。用户在 APP 内联系客服后会出现在这里。</div>
            @endforelse
        </div>
    @endif
@endsection
