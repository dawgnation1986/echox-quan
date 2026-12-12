@extends('admin.layout')

@section('title', '管理员')
@section('subtitle', '后台账号与密码管理')

@section('content')
    <div class="card">
        <div class="card-head"><h2>新增管理员</h2></div>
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
            </div>
            <button class="btn" type="submit">添加管理员</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head"><h2>管理员列表</h2><span class="hint">共 {{ $rows->count() }} 人</span></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>账号</th><th>昵称</th><th>角色</th><th>最近登录</th><th>创建时间</th><th>重置密码</th><th>操作</th></tr></thead>
                <tbody>
                @foreach ($rows as $row)
                    <tr>
                        <td class="cell-title">{{ $row->username }}</td>
                        <td>{{ $row->nickname }}</td>
                        <td><span class="badge blue">{{ $row->role }}</span></td>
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
