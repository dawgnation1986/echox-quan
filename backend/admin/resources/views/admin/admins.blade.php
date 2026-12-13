@extends('admin.layout')

@section('title', '管理员与权限组')
@section('subtitle', '新增后台账号、分配权限组、控制可访问的菜单')

@section('content')
    <style>
        .perm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:6px 14px;margin-top:10px}
        .perm-item{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--body);padding:5px 0}
        .perm-item input{width:14px;height:14px;accent-color:#2563eb}
        .role-card{border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:12px;background:#fff}
        .role-head{display:flex;align-items:center;gap:8px}
        .role-name{font-size:13px;font-weight:800;color:var(--ink)}
        .role-code{font-size:10.5px;color:var(--faint);background:#f1f5f9;border-radius:5px;padding:2px 6px}
        .role-actions{margin-left:auto;display:flex;gap:8px;align-items:center}
        .role-note{font-size:10.5px;color:var(--faint);line-height:17px;margin-top:6px}
        .role-form-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end}
        .role-form-row label{display:block;font-size:11px;color:var(--muted);margin-bottom:5px}
        .role-form-row input{width:100%;height:34px;border:1px solid var(--line);border-radius:9px;padding:0 10px;font-size:12.5px;background:#fff;outline:none}
        .role-form-row input:focus{border-color:#b9ceff;box-shadow:0 0 0 3px rgba(37,99,235,.08)}
        .role-divider{border-top:1px dashed #e5ebf5;margin:12px 0}
    </style>

    <div class="card">
        <div class="card-head"><h2>新增管理员</h2><span class="hint">账号只用于登录后台，与 APP 普通用户互不影响</span></div>
        <form method="post" action="/admin/admins">
            @csrf
            <div class="form-row">
                <div class="field">
                    <label>账号</label>
                    <input type="text" name="username" placeholder="至少 3 位">
                </div>
                <div class="field">
                    <label>昵称</label>
                    <input type="text" name="nickname" placeholder="用于日志展示">
                </div>
                <div class="field">
                    <label>初始密码</label>
                    <input type="password" name="password" placeholder="至少 6 位">
                </div>
                <div class="field">
                    <label>权限组</label>
                    <select name="role">
                        @foreach ($roles as $role)
                            <option value="{{ $role->code }}" {{ $role->code === 'service' ? 'selected' : '' }}>
                                {{ $role->name }}
                            </option>
                        @endforeach
                    </select>
                </div>
            </div>
            <button class="btn" type="submit">添加管理员</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>权限组</h2>
            <span class="hint">勾选该权限组可以访问的后台菜单，未勾选的菜单会隐藏并拒绝访问</span>
        </div>

        @foreach ($roles as $role)
            <div class="role-card">
                <div class="role-head">
                    <span class="role-name">{{ $role->name }}</span>
                    <span class="role-code">{{ $role->code }}</span>
                    @if ($role->code === 'admin')
                        <span class="badge blue">全部权限</span>
                    @endif
                    <div class="role-actions">
                        @if ($role->code !== 'admin')
                            <form method="post" action="/admin/roles/{{ $role->id }}/delete" onsubmit="return confirm('删除该权限组？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        @endif
                    </div>
                </div>
                @if ($role->code === 'admin')
                    <div class="role-note">超级管理员固定拥有全部权限，不能修改。</div>
                @else
                    <form method="post" action="/admin/roles/{{ $role->id }}">
                        @csrf
                        @php
                            $has = array_filter(array_map('trim', explode(',', (string)$role->permissions)));
                        @endphp
                        <div class="perm-grid">
                            @foreach ($catalog as $key => $label)
                                <label class="perm-item">
                                    <input type="checkbox" name="permissions[]" value="{{ $key }}" {{ in_array($key, $has, true) ? 'checked' : '' }}>
                                    {{ $label }}
                                </label>
                            @endforeach
                        </div>
                        <div class="role-divider"></div>
                        <button class="btn btn-light btn-sm" type="submit">保存「{{ $role->name }}」权限</button>
                    </form>
                @endif
            </div>
        @endforeach

        <div class="card-head" style="margin-top:6px;"><h2>新建权限组</h2></div>
        <form method="post" action="/admin/roles">
            @csrf
            <div class="role-form-row">
                <div>
                    <label>名称</label>
                    <input type="text" name="name" placeholder="如 内容审核">
                </div>
                <div>
                    <label>标识（英文）</label>
                    <input type="text" name="code" placeholder="如 editor">
                </div>
            </div>
            <div class="perm-grid">
                @foreach ($catalog as $key => $label)
                    <label class="perm-item">
                        <input type="checkbox" name="permissions[]" value="{{ $key }}">
                        {{ $label }}
                    </label>
                @endforeach
            </div>
            <div class="role-divider"></div>
            <button class="btn" type="submit">创建权限组</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>管理员列表</h2><span class="hint">共 {{ $rows->count() }} 人</span></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>账号</th><th>昵称</th><th>权限组</th><th>最近登录</th><th>创建时间</th><th>重置密码</th><th>操作</th></tr></thead>
                <tbody>
                @foreach ($rows as $row)
                    <tr>
                        <td class="cell-title">{{ $row->username }}</td>
                        <td>{{ $row->nickname }}</td>
                        <td>
                            <form class="inline-form" method="post" action="/admin/admins/{{ $row->id }}/role">
                                @csrf
                                <select name="role" style="height:32px;border:1px solid var(--line);border-radius:8px;font-size:12px;padding:0 8px;">
                                    @foreach ($roles as $role)
                                        <option value="{{ $role->code }}" {{ $row->role === $role->code ? 'selected' : '' }}>{{ $role->name }}</option>
                                    @endforeach
                                </select>
                                <button class="btn btn-light btn-sm" type="submit">保存</button>
                            </form>
                        </td>
                        <td class="muted nowrap">{{ $row->last_login ?: '从未登录' }}</td>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                        <td>
                            <form class="inline-form" method="post" action="/admin/admins/{{ $row->id }}/password">
                                @csrf
                                <div class="field" style="flex:0 1 130px;">
                                    <input type="password" name="password" placeholder="新密码">
                                </div>
                                <button class="btn btn-light btn-sm" type="submit">修改</button>
                            </form>
                        </td>
                        <td>
                            <form method="post" action="/admin/admins/{{ $row->id }}/delete" onsubmit="return confirm('确认删除该管理员？');">
                                @csrf
                                <button class="btn btn-danger btn-sm" type="submit">删除</button>
                            </form>
                        </td>
                    </tr>
                @endforeach
                </tbody>
            </table>
        </div>
    </div>
@endsection
