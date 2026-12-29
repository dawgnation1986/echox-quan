@extends('admin.layout')

@section('title', '用户详情')
@section('subtitle', 'ID '.$user->id.' · '.$user->username)

@section('content')
    <div class="card profile-card">
        @if ($avatarUrl !== '')
            <a class="profile-avatar" href="{{ $avatarUrl }}" target="_blank" rel="noopener" title="在新标签页查看原图">
                <img src="{{ $avatarUrl }}" alt="{{ $user->nickname ?: $user->username }} 的头像">
            </a>
        @else
            <span class="profile-avatar" aria-hidden="true">{{ mb_substr($user->nickname ?: $user->username, 0, 1) }}</span>
        @endif
        <div class="profile-meta">
            <div class="profile-name">{{ $user->nickname ?: $user->username }}</div>
            <div class="profile-sub">账号 {{ $user->username }} · ID {{ $user->id }}</div>
            <div>
                @if ((int)$user->status === 1)
                    <span class="badge green">正常</span>
                @else
                    <span class="badge red">封禁</span>
                @endif
                @if ((int)$user->vip_level > 0)
                    <span class="badge blue">VIP{{ $user->vip_level }}</span>
                @endif
                <span class="badge">LV{{ (int)($user->level ?? 0) }} · {{ (int)($user->exp ?? 0) }} 经验</span>
                @if ($avatarUrl === '')
                    <span class="badge">未上传头像</span>
                @endif
            </div>
        </div>
        <div class="profile-actions">
            <form method="post" action="/admin/users/{{ $user->id }}/avatar"
                  onsubmit="return confirm('确认重置该用户头像？用户需要重新上传。');">
                @csrf
                <button class="btn btn-light btn-sm" type="submit">重置头像</button>
            </form>
        </div>
    </div>

    <div class="detail-grid">
        <div>
            <div class="card">
                <div class="card-head">
                    <h2>资料编辑</h2>
                    <a href="/admin/users" class="hint">返回用户列表</a>
                </div>
                <form method="post" action="/admin/users/{{ $user->id }}">
                    @csrf
                    <div class="form-row">
                        <div class="field">
                            <label>昵称</label>
                            <input type="text" name="nickname" value="{{ $user->nickname }}">
                        </div>
                        <div class="field">
                            <label>邮箱</label>
                            <input type="email" name="email" value="{{ $user->email }}">
                        </div>
                    </div>
                    <div class="field">
                        <label>个人简介</label>
                        <input type="text" name="bio" value="{{ $user->bio }}">
                    </div>
                    <div class="form-row">
                        <div class="field">
                            <label>回生点</label>
                            <input type="number" name="coin" value="{{ $user->coin }}">
                        </div>
                        <div class="field">
                            <label>人气值</label>
                            <input type="number" name="heat" value="{{ $user->heat }}">
                        </div>
                        <div class="field">
                            <label>VIP 等级</label>
                            <input type="number" name="vip_level" value="{{ $user->vip_level }}" min="0" max="9">
                        </div>
                        <div class="field">
                            <label>账号状态</label>
                            <select name="status">
                                <option value="1" @selected((int)$user->status === 1)>正常</option>
                                <option value="0" @selected((int)$user->status === 0)>封禁</option>
                            </select>
                        </div>
                    </div>
                    <button class="btn" type="submit">保存资料</button>
                </form>
            </div>

            <div class="card">
                <div class="card-head">
                    <h2>回生点调整</h2>
                    <span class="hint">当前余额 {{ $user->coin }}</span>
                </div>
                <form class="inline-form" method="post" action="/admin/users/{{ $user->id }}/coin" onsubmit="return confirm('确认调整该用户的回生点？提交后会立即生效并通知用户。');">
                    @csrf
                    <div class="field">
                        <label>增减数量</label>
                        <input type="number" name="delta" placeholder="正数增加 / 负数扣减">
                    </div>
                    <div class="field field-grow">
                        <label>调整原因</label>
                        <input type="text" name="reason" placeholder="例如：活动奖励 / 违规扣除">
                    </div>
                    <button class="btn" type="submit">提交调整</button>
                </form>
                <p class="muted mt-10">调整后会自动给该用户发送一条站内通知，余额最低为 0。</p>
            </div>

            <div class="card">
                <div class="card-head">
                    <h2>余额调整</h2>
                    <span class="hint">当前 ￥{{ number_format((float)($user->balance ?? 0), 2) }}</span>
                </div>
                <form class="inline-form" method="post" action="/admin/users/{{ $user->id }}/balance" onsubmit="return confirm('确认调整该用户的现金余额？提交后会立即生效并通知用户。');">
                    @csrf
                    <div class="field">
                        <label>调整金额（元）</label>
                        <input type="number" name="delta" step="0.01" placeholder="正数增加 / 负数扣减">
                    </div>
                    <div class="field f-lg">
                        <label>调整原因</label>
                        <input type="text" name="reason" placeholder="例如：线下转账 / 售后退款">
                    </div>
                    <button class="btn" type="submit">提交调整</button>
                </form>
                <p class="muted">余额与回生点分开记账，调整会写入余额流水并通知用户。</p>
            </div>

            @if (!empty($adminIsSuper))
                <div class="card" id="identity-group">
                    <div class="card-head">
                        <h2>身份组管理</h2>
                        <span class="hint">当前：{{ $identityName }} · <a href="/admin/admins">管理权限组</a></span>
                    </div>
                    <form method="post" action="/admin/users/{{ $user->id }}/identity" onsubmit="return confirm('确认调整该用户的身份组？保存后立即生效。');">
                        @csrf
                        <div class="idg-grid">
                            <label class="idg-item {{ $identityCode === '' ? 'is-active' : '' }}">
                                <input type="radio" name="identity_group" value="" @checked($identityCode === '')>
                                <span class="idg-text">
                                    <span class="idg-name">普通用户</span>
                                    <span class="idg-note">没有后台入口，只能在 APP 里使用</span>
                                </span>
                            </label>
                            @foreach ($identityRoles as $role)
                                @php
                                    $isSuperRole = trim((string)$role->permissions) === '*';
                                    $permCount = $isSuperRole ? 0 : count(array_filter(array_map('trim', explode(',', (string)$role->permissions))));
                                @endphp
                                <label class="idg-item {{ $identityCode === $role->code ? 'is-active' : '' }}">
                                    <input type="radio" name="identity_group" value="{{ $role->code }}" @checked($identityCode === $role->code)>
                                    <span class="idg-text">
                                        <span class="idg-name">
                                            {{ $role->name }}
                                            <span class="idg-code">{{ $role->code }}</span>
                                        </span>
                                        <span class="idg-note">
                                            @if ($isSuperRole)
                                                后台全部权限（超级管理员）
                                            @else
                                                后台菜单 {{ $permCount }} 项 · 用 APP 账号密码登录后台
                                            @endif
                                        </span>
                                    </span>
                                </label>
                            @endforeach
                        </div>
                        <div class="idg-foot">
                            <button class="btn" type="submit">保存身份组</button>
                            <span class="hint">保存后立即生效：可随时在这里变更，不用再去权限组里单独建管理员</span>
                        </div>
                    </form>
                </div>
            @endif

            <div class="card">
                <div class="card-head">
                    <h2>发送站内通知</h2>
                    <span class="hint">会出现在 APP 消息通知里</span>
                </div>
                <form method="post" action="/admin/users/{{ $user->id }}/notify">
                    @csrf
                    <div class="field">
                        <label>标题</label>
                        <input type="text" name="title" placeholder="例如：你的作品被推荐到首页">
                    </div>
                    <div class="field">
                        <label>内容</label>
                        <textarea name="content" placeholder="通知正文，可留空"></textarea>
                    </div>
                    <button class="btn btn-soft" type="submit">发送通知</button>
                </form>
            </div>
        </div>

        <div>
            <div class="card">
                <div class="card-head"><h2>账号概况</h2></div>
                <div class="kv"><span>用户 ID</span><span>{{ $user->id }}</span></div>
                <div class="kv"><span>账号</span><span>{{ $user->username }}</span></div>
                <div class="kv"><span>邮箱</span><span>{{ $user->email ?: '未填写' }}</span></div>
                <div class="kv"><span>状态</span>
                    <span>
                        @if ((int)$user->status === 1)
                            <span class="badge green">正常</span>
                        @else
                            <span class="badge red">封禁</span>
                        @endif
                    </span>
                </div>
                <div class="kv"><span>回生点</span><span>{{ $user->coin }}</span></div>
                <div class="kv"><span>热度</span><span>{{ $user->heat }}</span></div>
                <div class="kv"><span>VIP 等级</span><span>{{ (int)$user->vip_level > 0 ? 'VIP' . $user->vip_level : '普通用户' }}</span></div>
                <div class="kv"><span>连续签到</span><span>{{ $user->sign_streak }} 天</span></div>
                <div class="kv"><span>注册时间</span><span>{{ $user->created_at }}</span></div>

                <div class="section-title">内容统计</div>
                <div class="kv"><span>发布源码</span><span>{{ $stat['sources'] }}</span></div>
                <div class="kv"><span>评论</span><span>{{ $stat['comments'] }}</span></div>
                <div class="kv"><span>收藏</span><span>{{ $stat['favorites'] }}</span></div>
                <div class="kv"><span>订单</span><span>{{ $stat['orders'] }}</span></div>
                <div class="kv"><span>笔记</span><span>{{ $stat['notes'] }}</span></div>
                <div class="kv"><span>未读通知</span><span>{{ $stat['unread'] }}</span></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <h2>余额与充值</h2>
                    <a class="hint" href="/admin/recharge/orders?keyword={{ urlencode($user->username) }}">查看充值订单</a>
                </div>
                <div class="stat-grid">
                    <div class="stat-item">
                        <div class="stat-label">现金余额</div>
                        <div class="stat-value">￥{{ number_format((float)($user->balance ?? 0), 2) }}</div>
                        <div class="stat-sub">可用于余额定价的内容</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-label">回生点</div>
                        <div class="stat-value">{{ number_format($wallet['coin']) }}</div>
                        <div class="stat-sub">签到 / 兑换 / 打赏</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-label">累计充值</div>
                        <div class="stat-value">￥{{ number_format($wallet['recharged'], 2) }}</div>
                        <div class="stat-sub">{{ $wallet['recharge_count'] }} 笔已到账</div>
                    </div>
                </div>
                <div class="kv"><span>最近到账</span><span>{{ $wallet['last_paid_at'] ?: '暂无' }}</span></div>
                <div class="kv"><span>累计退款</span><span>￥{{ number_format($wallet['refund_amount'], 2) }}</span></div>

                <div class="section-title">最近充值</div>
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>订单号</th><th>金额</th><th>状态</th><th>时间</th></tr></thead>
                        <tbody>
                        @forelse ($recharges as $row)
                            <tr>
                                <td class="mono">{{ $row->order_no }}</td>
                                <td>￥{{ number_format((float)$row->amount, 2) }}</td>
                                <td>
                                    @php $st = (int)$row->status; @endphp
                                    @if ($st === 1)
                                        <span class="badge green">已到账</span>
                                    @elseif ($st === 3)
                                        <span class="badge red">已退款</span>
                                    @elseif ($st === 0)
                                        <span class="badge amber">待支付</span>
                                    @else
                                        <span class="badge">已取消</span>
                                    @endif
                                </td>
                                <td class="muted nowrap">{{ $row->created_at }}</td>
                            </tr>
                        @empty
                            <tr><td colspan="4"><div class="empty">还没有充值记录</div></td></tr>
                        @endforelse
                        </tbody>
                    </table>
                </div>

                <div class="section-title">最近回生点流水</div>
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>说明</th><th>变动</th><th>余额</th><th>时间</th></tr></thead>
                        <tbody>
                        @forelse ($coinLogs as $log)
                            <tr>
                                <td class="cell-title">{{ $log->title }}</td>
                                <td>
                                    @if ((int)$log->amount >= 0)
                                        <span class="badge green">+{{ $log->amount }}</span>
                                    @else
                                        <span class="badge red">{{ $log->amount }}</span>
                                    @endif
                                </td>
                                <td>{{ $log->balance }}</td>
                                <td class="muted nowrap">{{ $log->created_at }}</td>
                            </tr>
                        @empty
                            <tr><td colspan="4"><div class="empty">还没有流水</div></td></tr>
                        @endforelse
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="card">
                <div class="card-head"><h2>账号操作</h2></div>
                <form class="mb-12" method="post" action="/admin/users/{{ $user->id }}/password" onsubmit="return confirm('确认重置该用户的登录密码？重置后该用户会被强制下线。');">
                    @csrf
                    <div class="field">
                        <label>重置登录密码</label>
                        <input type="text" name="password" placeholder="留空则重置为 123456">
                    </div>
                    <button class="btn btn-light btn-sm" type="submit">重置密码并踢下线</button>
                </form>
                <form class="mb-12" method="post" action="/admin/users/{{ $user->id }}/ban" onsubmit="return confirm('确认切换该用户的封禁状态？');">
                    @csrf
                    <button class="btn btn-sm {{ (int)$user->status === 1 ? 'btn-danger' : 'btn-soft' }}" type="submit">
                        {{ (int)$user->status === 1 ? '封禁该账号' : '解除封禁' }}
                    </button>
                </form>
                <form method="post" action="/admin/users/{{ $user->id }}/delete"
                      onsubmit="return confirm('删除后该用户的源码、评论、收藏、笔记都会一并清除，且无法恢复，确认删除？');">
                    @csrf
                    <button class="btn btn-danger btn-sm" type="submit">删除用户及全部内容</button>
                </form>
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head"><h2>最近源码</h2></div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>标题</th><th>下载</th><th>浏览</th><th>状态</th><th>发布时间</th></tr></thead>
                <tbody>
                @forelse ($sources as $row)
                    <tr>
                        <td class="cell-title">{{ $row->title }}</td>
                        <td>{{ $row->download_count }}</td>
                        <td>{{ $row->view_count }}</td>
                        <td>
                            @if ((int)$row->status === 1)
                                <span class="badge green">已上架</span>
                            @else
                                <span class="badge amber">已下架</span>
                            @endif
                        </td>
                        <td class="muted nowrap">{{ $row->created_at }}</td>
                    </tr>
                @empty
                    <tr><td colspan="5"><div class="empty">还没有发布源码</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
