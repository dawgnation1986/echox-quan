@extends('admin.layout')

@section('title', '数据概览')
@section('subtitle', '社区运行状态一览')

@section('content')
    <div class="stat-grid">
        <div class="stat accent">
            <div class="label">注册用户</div>
            <div class="value">{{ $stats['users'] }}</div>
            <div class="delta">今日新增 {{ $stats['today_users'] }}</div>
        </div>
        <div class="stat">
            <div class="label">源码总数</div>
            <div class="value">{{ $stats['sources'] }}</div>
            <div class="delta">今日新增 {{ $stats['today_sources'] }}</div>
        </div>
        <div class="stat">
            <div class="label">评论总数</div>
            <div class="value">{{ $stats['comments'] }}</div>
            <div class="delta">社区互动</div>
        </div>
        <div class="stat">
            <div class="label">待审核源码</div>
            <div class="value">{{ $stats['pending_sources'] }}</div>
            <div class="delta">状态为下架 / 待审</div>
        </div>
        <div class="stat">
            <div class="label">待处理反馈</div>
            <div class="value">{{ $stats['feedbacks'] }}</div>
            <div class="delta">未回复的用户反馈</div>
        </div>
        <div class="stat">
            <div class="label">商城订单</div>
            <div class="value">{{ $stats['orders'] }}</div>
            <div class="delta">累计下单数</div>
        </div>
    </div>

    <div class="detail-grid">
        <div>
            <div class="card">
                <div class="card-head">
                    <h2>最新源码</h2>
                    <a href="/admin/sources" class="hint">进入源码管理</a>
                </div>
                <div class="table-wrap">
                    <table>
                        <thead>
                        <tr><th>标题</th><th>作者</th><th>状态</th><th>时间</th></tr>
                        </thead>
                        <tbody>
                        @forelse ($recentSources as $row)
                            <tr>
                                <td>
                                    <a class="cell-title" href="/admin/sources?q={{ $row->id }}">{{ $row->title }}</a>
                                    <div class="cell-sub">{{ $row->type_name ?? '未分类' }}</div>
                                </td>
                                <td>{{ $row->author_nickname ?: ($row->author_username ?: '未知') }}</td>
                                <td>
                                    @if ((int)$row->status === 1)
                                        <span class="badge green">已上架</span>
                                    @else
                                        <span class="badge amber">已下架</span>
                                    @endif
                                </td>
                                <td class="nowrap muted">{{ $row->created_at }}</td>
                            </tr>
                        @empty
                            <tr><td colspan="4"><div class="empty">还没有源码</div></td></tr>
                        @endforelse
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="card">
                <div class="card-head">
                    <h2>最新注册用户</h2>
                    <a href="/admin/users" class="hint">进入用户管理</a>
                </div>
                <div class="table-wrap">
                    <table>
                        <thead>
                        <tr><th>用户</th><th>回生点</th><th>人气</th><th>状态</th><th>注册时间</th></tr>
                        </thead>
                        <tbody>
                        @foreach ($recentUsers as $row)
                            <tr>
                                <td>
                                    <a class="cell-title" href="/admin/users/{{ $row->id }}">{{ $row->nickname ?: $row->username }}</a>
                                    <div class="cell-sub">ID {{ $row->id }} · {{ $row->username }}</div>
                                </td>
                                <td>{{ $row->coin }}</td>
                                <td>{{ $row->heat }}</td>
                                <td>
                                    @if ((int)$row->status === 1)
                                        <span class="badge green">正常</span>
                                    @else
                                        <span class="badge red">封禁</span>
                                    @endif
                                </td>
                                <td class="nowrap muted">{{ $row->created_at }}</td>
                            </tr>
                        @endforeach
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-head">
                <h2>最近操作</h2>
                <a href="/admin/logs" class="hint">全部日志</a>
            </div>
            @forelse ($recentLogs as $log)
                <div class="kv">
                    <span>{{ $log->admin_name }} · {{ $log->action }}</span>
                    <span class="muted">{{ $log->created_at }}</span>
                </div>
            @empty
                <div class="empty">暂无操作记录</div>
            @endforelse
        </div>
    </div>
@endsection
