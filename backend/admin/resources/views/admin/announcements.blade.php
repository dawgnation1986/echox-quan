@extends('admin.layout')

@section('title', '公告管理')
@section('subtitle', '发布后立即展示在 APP 首页')

@section('content')
    <div class="detail-grid">
        <div class="card">
            <div class="card-head"><h2>发布新公告</h2></div>
            <form method="post" action="/admin/announcements">
                @csrf
                <div class="field">
                    <label>公告标题</label>
                    <input type="text" name="title" placeholder="例如：社区版本更新说明">
                </div>
                <div class="field">
                    <label>公告内容</label>
                    <textarea name="content" placeholder="支持纯文本，建议 100 字以内更易读"></textarea>
                </div>
                <div class="field" style="flex:0 1 160px;">
                    <label>级别</label>
                    <select name="level">
                        <option value="info">普通</option>
                        <option value="important">重要</option>
                        <option value="warning">警告</option>
                    </select>
                </div>
                <button class="btn" type="submit">发布公告</button>
            </form>
        </div>

        <div class="card">
            <div class="card-head"><h2>历史公告</h2><span class="hint">共 {{ $rows->count() }} 条</span></div>
            @forelse ($rows as $row)
                <div style="padding:12px 0;border-bottom:1px dashed #eef3fb;">
                    <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
                        <div>
                            <div class="cell-title">{{ $row->title }}</div>
                            <div class="cell-sub">{{ $row->created_at }} · {{ $row->level }}</div>
                        </div>
                        <form method="post" action="/admin/announcements/{{ $row->id }}/delete" onsubmit="return confirm('确认删除这条公告？');">
                            @csrf
                            <button class="btn btn-danger btn-sm" type="submit">删除</button>
                        </form>
                    </div>
                    <div style="font-size:12.5px;color:var(--body);margin-top:6px;">{{ $row->content }}</div>
                </div>
            @empty
                <div class="empty">还没有发布过公告</div>
            @endforelse
        </div>
    </div>
@endsection
