@extends('admin.layout')

@section('title', '客服列表')
@section('subtitle', '管理客服账号 · 客服可直接用账号密码登录后台，只能进客服工作台 / 订单 / 用户相关页面')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>新增客服账号</h2>
            <span class="hint">账号同时是 APP 用户和后台客服，登录后台后只看到客服权限的菜单</span>
        </div>
        <form method="post" action="/admin/service/accounts">
            @csrf
            <div class="form-row">
                <div class="field">
                    <label>账号</label>
                    <input type="text" name="username" placeholder="字母开头，3-16 位" required>
                </div>
                <div class="field">
                    <label>昵称</label>
                    <input type="text" name="nickname" placeholder="用户和后台里显示的名字">
                </div>
                <div class="field">
                    <label>初始密码</label>
                    <input type="password" name="password" placeholder="至少 6 位" required>
                </div>
            </div>
            <button class="btn" type="submit">创建客服账号</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>添加已有用户</h2>
            <span class="hint">把 APP 里已有的账号设为客服，不用重新注册</span>
        </div>
        <form class="sa-attach-form" method="post" action="/admin/service/accounts/attach">
            @csrf
            <div class="field">
                <label>选择用户（可搜索昵称、用户名或 ID）</label>
                <div class="user-picker" data-multi="0">
                    <input type="hidden" name="user_ids" value="">
                    <div class="picker-chips" data-chips></div>
                    <button class="btn btn-light btn-sm" type="button" data-picker-open>选择用户</button>
                </div>
            </div>
            <button class="btn btn-light" type="submit">设为客服</button>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>客服账号</h2>
            <span class="hint">共 {{ count($accounts) }} 人</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>客服</th>
                    <th>接待状态</th>
                    <th>后台登录</th>
                    <th>最近登录</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($accounts as $acc)
                    <tr>
                        <td>
                            <div class="sa-user">
                                <div class="sa-ava">
                                    @if ($acc->avatar_url !== '')
                                        <img src="{{ $acc->avatar_url }}" alt="">
                                    @else
                                        <span>{{ mb_substr($acc->nickname, 0, 1) }}</span>
                                    @endif
                                </div>
                                <div class="sa-info">
                                    <div class="sa-name">{{ $acc->nickname }}</div>
                                    <div class="sa-sub">&#64;{{ $acc->username }} · ID {{ $acc->id }}</div>
                                </div>
                            </div>
                        </td>
                        <td>
                            @if ($acc->is_current)
                                <span class="sa-tag on">默认接待</span>
                            @else
                                <span class="sa-tag">可切换接待</span>
                            @endif
                        </td>
                        <td>
                            @if ($acc->backend_disabled)
                                <span class="sa-tag off">后台账号已停用</span>
                            @elseif ($acc->can_login)
                                <span class="sa-tag on">可登录后台</span>
                                <div class="sa-sub">
                                    权限组：{{ $acc->backend_role_name !== '' ? $acc->backend_role_name : '客服（首次登录自动开通）' }}
                                </div>
                            @else
                                <span class="sa-tag off">不可登录</span>
                            @endif
                        </td>
                        <td class="muted nowrap">{{ $acc->backend_last_login !== '' ? $acc->backend_last_login : '从未登录' }}</td>
                        <td>
                            <div class="sa-ops">
                                @if (!$acc->is_current)
                                    <form method="post" action="/admin/service/account">
                                        @csrf
                                        <input type="hidden" name="service_user_id" value="{{ $acc->id }}">
                                        <button class="btn btn-light btn-sm" type="submit">设为默认接待</button>
                                    </form>
                                @endif
                                <a class="btn btn-light btn-sm" href="/admin/users/{{ $acc->id }}">用户资料</a>
                                @if (count($accounts) > 1 || !$acc->is_current)
                                    <form method="post" action="/admin/service/accounts/{{ $acc->id }}/delete"
                                          onsubmit="return confirm('把「{{ $acc->nickname }}」移出客服列表？APP 用户会保留，后台登录权限同时收回。');">
                                        @csrf
                                        <button class="btn btn-danger btn-sm" type="submit">移出客服</button>
                                    </form>
                                @endif
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="5">
                            <div class="sa-empty">还没有客服账号，用上面的表单新建一个，或者把已有用户设为客服。</div>
                        </td>
                    </tr>
                @endforelse
                </tbody>
            </table>
        </div>
        <div class="sa-note">
            客服账号在后台登录页用这里的账号和密码登录，也可以在 APP「我的 → 管理后台」免密进入；登录后只开放数据概览、客服工作台、订单管理、用户管理。取消客服身份或移出列表后，后台登录权限一并收回，APP 账号本身不受影响。
        </div>
    </div>
@endsection
