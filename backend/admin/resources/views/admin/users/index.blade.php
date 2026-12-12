@extends('admin.layout')

@section('title', '用户管理')
@section('subtitle', '查询资料、调整回生点、封禁与重置密码')

@section('content')
    <div class="card">
        <form class="filter-bar" method="get" action="/admin/users">
            <div class="field">
                <label>关键词</label>
                <input type="text" name="q" value="{{ $keyword }}" placeholder="用户名 / 昵称 / 邮箱 / ID">
            </div>
            <div class="field" style="flex:0 1 140px;">
                <label>状态</label>
                <select name="status">
                    <option value="">全部</option>
                    <option value="1" @selected($status === '1')>正常</option>
                    <option value="0" @selected($status === '0')>封禁</option>
                </select>
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/users">重置</a>
        </form>

        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>头像</th>
                    <th>用户</th>
                    <th>回生点</th>
                    <th>人气</th>
                    <th>VIP</th>
                    <th>源码</th>
                    <th>状态</th>
                    <th>注册时间</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>
                            @if (!empty($avatarUrls[$row->id]))
                                <img class="avatar-sm" src="{{ $avatarUrls[$row->id] }}" alt="{{ $row->nickname ?: $row->username }} 的头像" loading="lazy">
                            @else
                                <span class="avatar-sm" aria-hidden="true">{{ mb_substr($row->nickname ?: $row->username, 0, 1) }}</span>
                            @endif
                        </td>
                        <td>
                            <a class="cell-title" href="/admin/users/{{ $row->id }}">{{ $row->nickname ?: $row->username }}</a>
                            <div class="cell-sub">ID {{ $row->id }} · {{ $row->username }}</div>
                        </td>
                        <td>{{ $row->coin }}</td>
                        <td>{{ $row->heat }}</td>
                        <td>{{ (int)$row->vip_level > 0 ? 'VIP' . $row->vip_level : '—' }}</td>
                        <td>{{ $sourceCounts[$row->id] ?? 0 }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">正常</span>
                            @else
                                <span class="badge red">封禁</span>
                            @endif
                        </td>
                        <td class="nowrap muted">{{ $row->created_at }}</td>
                        <td>
                            <div class="actions">
                                <a class="btn btn-light btn-sm" href="/admin/users/{{ $row->id }}">管理</a>
                                <form method="post" action="/admin/users/{{ $row->id }}/ban" onsubmit="return confirm('确认{{ (int)$row->status === 1 ? '封禁' : '解封' }}该用户？');">
                                    @csrf
                                    <button class="btn btn-sm {{ (int)$row->status === 1 ? 'btn-danger' : 'btn-soft' }}" type="submit">
                                        {{ (int)$row->status === 1 ? '封禁' : '解封' }}
                                    </button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="9"><div class="empty">没有匹配的用户</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>

        <div class="pager">
            <div>共 {{ $pager['total'] }} 位用户 · 第 {{ $pager['page'] }} / {{ $pager['last'] }} 页</div>
            <div class="pages">
                @if ($pager['hasPrev'])
                    <a href="/admin/users?page={{ $pager['page'] - 1 }}&q={{ urlencode($keyword) }}&status={{ $status }}">上一页</a>
                @endif
                <span class="current">{{ $pager['page'] }}</span>
                @if ($pager['hasNext'])
                    <a href="/admin/users?page={{ $pager['page'] + 1 }}&q={{ urlencode($keyword) }}&status={{ $status }}">下一页</a>
                @endif
            </div>
        </div>
    </div>
@endsection
