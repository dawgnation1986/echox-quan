@extends('admin.layout')

@section('title', '用户管理')
@section('subtitle', '查询资料、调整回生点、封禁与重置密码')

@section('content')
    <style>
        .kf-card{margin-bottom:14px;padding:0;overflow:hidden}
        .kf-card summary{display:flex;align-items:center;gap:10px;padding:14px 16px;cursor:pointer;list-style:none}
        .kf-card summary::-webkit-details-marker{display:none}
        .kf-card summary .kf-title{font-size:13px;font-weight:800;color:var(--ink)}
        .kf-card summary .kf-hint{font-size:11px;color:var(--faint)}
        .kf-card summary .kf-action{margin-left:auto;font-size:11.5px;color:var(--blue);font-weight:700}
        .kf-body{border-top:1px solid var(--line);padding:14px 16px 16px;background:#fbfcff}
        .kf-current{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
        .kf-chip{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;background:#fff;border:1px solid var(--line);border-radius:999px;padding:5px 11px}
        .kf-chip.cur{border-color:#a7f3d0;background:var(--green-soft);color:var(--green);font-weight:700}
        .kf-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;align-items:end}
        .kf-form label{display:block;font-size:11px;color:var(--muted);margin-bottom:5px}
        .kf-form input{width:100%;height:34px;border:1px solid var(--line);border-radius:9px;padding:0 10px;font-size:12.5px;background:#fff;outline:none}
        .kf-form input:focus{border-color:#b9ceff;box-shadow:0 0 0 3px rgba(37,99,235,.08)}
        .kf-form button{height:34px;border:0;border-radius:9px;background:var(--blue);color:#fff;font-size:12.5px;font-weight:700;cursor:pointer}
        .kf-tip{font-size:10.5px;color:var(--faint);line-height:17px;margin-top:10px}
        .kf-badge{display:inline-block;margin-left:6px;font-size:9.5px;line-height:1;padding:3px 5px;border-radius:4px;background:#e7f6f2;color:var(--green);font-weight:700;vertical-align:middle}
    </style>

    <div class="card kf-card">
        <details>
            <summary>
                <span class="kf-title">创建普通用户</span>
                <span class="kf-hint">后台直接开通一个 APP 账号</span>
                <span class="kf-action">+ 展开创建</span>
            </summary>
            <div class="kf-body">
                <form class="kf-form" method="post" action="/admin/users">
                    @csrf
                    <div>
                        <label>登录账号</label>
                        <input type="text" name="username" placeholder="字母开头 3-16 位" required>
                    </div>
                    <div>
                        <label>昵称</label>
                        <input type="text" name="nickname" placeholder="默认与账号相同">
                    </div>
                    <div>
                        <label>初始密码</label>
                        <input type="password" name="password" placeholder="至少 6 位" required>
                    </div>
                    <div>
                        <label>初始回生点</label>
                        <input type="number" name="coin" value="0" min="0">
                    </div>
                    <div>
                        <button type="submit">创建用户</button>
                    </div>
                </form>
                <div class="kf-tip">创建后即可在 APP 用该账号密码登录；调整资料、回生点、重置密码、封禁、发通知请点列表里的「管理」。</div>
            </div>
        </details>
    </div>

    <div class="card kf-card">
        <details {{ $serviceIds ? '' : 'open' }}>
            <summary>
                <span class="kf-title">客服账号</span>
                <span class="kf-hint">{{ $serviceIds ? ('已配置 ' . count($serviceIds) . ' 个客服账号') : '还没有客服账号' }}</span>
                <span class="kf-action">+ 创建客服账号 / 查看客服</span>
            </summary>
            <div class="kf-body">
                <div class="kf-current">
                    @forelse ($serviceAccounts as $acc)
                        <span class="kf-chip {{ (int)$acc->id === (int)$currentServiceId ? 'cur' : '' }}">
                            {{ $acc->nickname ?: $acc->username }}
                            <span style="color:var(--faint);">#{{ $acc->id }}</span>
                            @if ((int)$acc->id === (int)$currentServiceId)
                                当前接待
                            @endif
                        </span>
                    @empty
                        <span style="font-size:11.5px;color:var(--faint);">创建后可在「客服工作台」右侧切换当前接待账号。</span>
                    @endforelse
                </div>
                <form class="kf-form" method="post" action="/admin/service/accounts">
                    @csrf
                    <div>
                        <label>登录账号</label>
                        <input type="text" name="username" placeholder="字母开头 3-16 位" required>
                    </div>
                    <div>
                        <label>客服昵称</label>
                        <input type="text" name="nickname" placeholder="如 Echox 小助手">
                    </div>
                    <div>
                        <label>登录密码</label>
                        <input type="password" name="password" placeholder="至少 6 位" required>
                    </div>
                    <div>
                        <button type="submit">创建客服账号</button>
                    </div>
                </form>
                <div class="kf-tip">创建后就是一个普通用户账号，可直接登录 APP 作为客服身份；在「客服工作台」可把它设为当前接待，前台客服回复会以该账号展示。</div>
            </div>
        </details>
    </div>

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
                    <th>等级</th>
                    <th>身份</th>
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
                            @if (in_array((int)$row->id, $serviceIds, true))
                                <span class="kf-badge">{{ (int)$row->id === (int)$currentServiceId ? '客服·当前' : '客服' }}</span>
                            @endif
                            @if (($row->role ?? 'user') === 'super')
                                <span class="role-badge super">超级管理员</span>
                            @elseif (($row->role ?? 'user') === 'admin')
                                <span class="role-badge admin">管理员</span>
                            @endif
                            <div class="cell-sub">ID {{ $row->id }} · {{ $row->username }}</div>
                        </td>
                        <td>{{ $row->coin }}</td>
                        <td>{{ $row->heat }}</td>
                        <td>{{ (int)$row->vip_level > 0 ? 'VIP' . $row->vip_level : '—' }}</td>
                        <td>
                            LV{{ (int)($row->level ?? 0) }}
                            <div class="cell-sub">{{ (int)($row->exp ?? 0) }} 经验</div>
                        </td>
                        <td>
                            @if (($row->role ?? 'user') === 'super')
                                <span class="role-badge super">超级管理员</span>
                            @elseif (($row->role ?? 'user') === 'admin')
                                <span class="role-badge admin">管理员</span>
                            @else
                                <span class="cell-sub">普通用户</span>
                            @endif
                        </td>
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
                                @if (in_array((int)$row->id, $serviceIds, true))
                                    <form method="post" action="/admin/users/{{ $row->id }}/service/remove" onsubmit="return confirm('取消该用户的客服身份？');">
                                        @csrf
                                        <button class="btn btn-light btn-sm" type="submit">取消客服</button>
                                    </form>
                                @else
                                    <form method="post" action="/admin/users/{{ $row->id }}/service" onsubmit="return confirm('把该用户设为客服账号？');">
                                        @csrf
                                        <button class="btn btn-light btn-sm" type="submit">设为客服</button>
                                    </form>
                                @endif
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
