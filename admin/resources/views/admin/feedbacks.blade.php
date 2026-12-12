@extends('admin.layout')

@section('title', '用户反馈')
@section('subtitle', '回复后用户会收到站内通知')

@section('content')
    <div class="card">
        <form class="filter-bar" method="get" action="/admin/feedbacks">
            <div class="field" style="flex:0 1 160px;">
                <label>处理状态</label>
                <select name="status">
                    <option value="">全部</option>
                    <option value="0" @selected($status === '0')>待处理</option>
                    <option value="1" @selected($status === '1')>已回复</option>
                </select>
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/feedbacks">重置</a>
        </form>

        @forelse ($rows as $row)
            <div style="padding:14px 0;border-bottom:1px dashed #eef3fb;">
                <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                    <div>
                        <div class="cell-title">{{ $row->nickname ?: ($row->username ?: '匿名用户') }} · {{ $row->type }}</div>
                        <div class="cell-sub">{{ $row->created_at }} · 联系方式：{{ $row->contact ?: '未填写' }}</div>
                    </div>
                    @if ((int)$row->status === 0)
                        <span class="badge amber">待处理</span>
                    @else
                        <span class="badge green">已回复</span>
                    @endif
                </div>
                <div style="font-size:13px;color:var(--ink);margin:8px 0;">{{ $row->content }}</div>
                @if ($row->reply)
                    <div style="background:var(--blue-soft);border-radius:9px;padding:9px 12px;font-size:12.5px;color:var(--blue-dark);">
                        官方回复：{{ $row->reply }}
                    </div>
                @endif
                <form method="post" action="/admin/feedbacks/{{ $row->id }}/reply" style="margin-top:10px;">
                    @csrf
                    <div class="inline-form">
                        <div class="field" style="flex:1 1 320px;">
                            <label>回复内容</label>
                            <input type="text" name="reply" value="{{ $row->reply }}" placeholder="输入回复，发送后用户会收到通知">
                        </div>
                        <button class="btn btn-sm" type="submit">{{ $row->reply ? '更新回复' : '发送回复' }}</button>
                    </div>
                </form>
            </div>
        @empty
            <div class="empty">没有符合条件的反馈</div>
        @endforelse
    </div>
@endsection
