@extends('admin.layout')

@section('title', '群聊详情 · ' . $group->name)
@section('subtitle', '成员管理 / 禁言 / 移出 / 消息删除 / 公告与附件额度（改动即时生效）')

@section('content')
    <div style="margin-bottom:10px">
        <a class="btn btn-light btn-sm" href="/admin/groups">← 返回群聊列表</a>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>{{ $group->name }}（#{{ $group->id }}）</h2>
            <span class="hint">
                群主：{{ $group->owner_nickname ?: $group->owner_username ?: ('#' . $group->owner_id) }} ·
                {{ (int)$group->status === 1 ? '正常' : '已解散' }} ·
                加入方式：{{ ['自由加入', '需审批', '仅邀请'][(int)$group->join_mode] ?? '自由加入' }}
            </span>
        </div>
        <div class="actions" style="flex-wrap:wrap;gap:10px">
            <form method="post" action="/admin/groups/{{ $group->id }}/update" class="actions" style="gap:8px">
                @csrf
                <input type="hidden" name="setting" value="mute_all">
                <input type="hidden" name="value" value="{{ (int)$group->muted_all === 1 ? 0 : 1 }}">
                <button class="btn btn-sm" type="submit">{{ (int)$group->muted_all === 1 ? '关闭全员禁言' : '开启全员禁言' }}</button>
            </form>
            <form method="post" action="/admin/groups/{{ $group->id }}/update" class="actions" style="gap:8px">
                @csrf
                <input type="hidden" name="setting" value="status">
                <input type="hidden" name="value" value="{{ (int)$group->status === 1 ? 0 : 1 }}">
                <button class="btn btn-sm btn-light" type="submit"
                        onclick="return confirm('确认{{ (int)$group->status === 1 ? '解散' : '恢复' }}这个群？');">
                    {{ (int)$group->status === 1 ? '解散群聊' : '恢复群聊' }}
                </button>
            </form>
        </div>
        <form method="post" action="/admin/groups/{{ $group->id }}/update" style="margin-top:14px">
            @csrf
            <input type="hidden" name="setting" value="notice">
            <label>群公告（最多 500 字）</label>
            <textarea name="value" rows="3" style="width:100%;margin-top:6px">{{ $group->notice }}</textarea>
            <button class="btn btn-sm" type="submit" style="margin-top:8px">保存群公告</button>
        </form>
        <form method="post" action="/admin/groups/{{ $group->id }}/update" class="actions" style="margin-top:12px;gap:8px;align-items:flex-end">
            @csrf
            <input type="hidden" name="setting" value="quota">
            <label>本群附件上限（MB，0=跟随全局 {{ $quota }}MB）<br>
                <input type="number" name="value" min="0" max="{{ $quota }}" value="{{ (int)$group->file_quota_mb }}" style="width:110px">
            </label>
            <button class="btn btn-sm" type="submit">保存附件上限</button>
        </form>
        <p class="muted" style="margin-top:10px">群号：{{ $group->id }} · 邀请码：<code>{{ $group->invite_code }}</code> · 创建于 {{ $group->created_at }}</p>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>群成员（{{ $members->where('status', 1)->count() }} 在群）</h2>
            <span class="hint">群主/管理员可在 APP 内管理；这里可直接禁言、移出、审批</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr><th>用户</th><th>角色</th><th>群昵称</th><th>状态</th><th>禁言至</th><th>操作</th></tr>
                </thead>
                <tbody>
                @forelse ($members as $m)
                    <tr>
                        <td>
                            <div class="cell-title">{{ $m->nickname ?: $m->username }}</div>
                            <div class="cell-sub">@ {{ $m->username }} · ID {{ $m->user_id }}</div>
                        </td>
                        <td>
                            @if ((int)$m->role === 2) 群主
                            @elseif ((int)$m->role === 1) 管理员
                            @else 成员
                            @endif
                        </td>
                        <td>{{ $m->group_nickname ?? '' }}</td>
                        <td>
                            @if ((int)$m->status === 2)
                                待审核
                            @elseif ((int)$m->status === 1)
                                在群
                            @else
                                已退群/移出
                            @endif
                        </td>
                        <td>{{ $m->muted_until ?: '-' }}</td>
                        <td>
                            @if ((int)$m->status === 2)
                                <div class="actions">
                                    <form method="post" action="/admin/groups/{{ $group->id }}/approve">
                                        @csrf
                                        <input type="hidden" name="user_id" value="{{ $m->user_id }}">
                                        <input type="hidden" name="action" value="approve">
                                        <button class="btn btn-sm" type="submit">同意</button>
                                    </form>
                                    <form method="post" action="/admin/groups/{{ $group->id }}/approve">
                                        @csrf
                                        <input type="hidden" name="user_id" value="{{ $m->user_id }}">
                                        <input type="hidden" name="action" value="reject">
                                        <button class="btn btn-light btn-sm" type="submit">拒绝</button>
                                    </form>
                                </div>
                            @elseif ((int)$m->status === 1 && (int)$m->role !== 2)
                                <div class="actions">
                                    <form method="post" action="/admin/groups/{{ $group->id }}/mute-member" class="actions" style="gap:6px">
                                        @csrf
                                        <input type="hidden" name="user_id" value="{{ $m->user_id }}">
                                        <input type="number" name="minutes" min="0" max="43200" value="60" style="width:80px" title="分钟数，0=解除">
                                        <button class="btn btn-light btn-sm" type="submit">禁言</button>
                                    </form>
                                    <form method="post" action="/admin/groups/{{ $group->id }}/remove-member"
                                          onsubmit="return confirm('确认把该成员移出群聊？');">
                                        @csrf
                                        <input type="hidden" name="user_id" value="{{ $m->user_id }}">
                                        <button class="btn btn-light btn-sm" type="submit">移出</button>
                                    </form>
                                </div>
                            @else
                                <span class="muted">-</span>
                            @endif
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="6" class="muted">暂无成员</td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>最近消息（{{ $messages->count() }} 条）</h2>
            <span class="hint">删除后成员端 15 秒内同步消失</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>#</th><th>发送者</th><th>类型</th><th>内容</th><th>时间</th><th>操作</th></tr></thead>
                <tbody>
                @forelse ($messages as $msg)
                    <tr>
                        <td>{{ $msg->id }}</td>
                        <td>{{ $msg->user_id ? ($msg->nickname ?: $msg->username ?: ('#' . $msg->user_id)) : '系统' }}</td>
                        <td>{{ $msg->type }}</td>
                        <td>{{ \Illuminate\Support\Str::limit((string)$msg->content, 80) }}</td>
                        <td>{{ $msg->created_at }}</td>
                        <td>
                            <form method="post" action="/admin/groups/{{ $group->id }}/messages/{{ $msg->id }}/delete"
                                  onsubmit="return confirm('确认删除这条消息？');">
                                @csrf
                                <button class="btn btn-light btn-sm" type="submit">删除</button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="6" class="muted">暂无消息</td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>群文件（{{ $files->count() }} 个）</h2>
            <span class="hint">附件保存在 uploads/groups/</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>#</th><th>文件名</th><th>上传者</th><th>大小</th><th>时间</th></tr></thead>
                <tbody>
                @forelse ($files as $f)
                    <tr>
                        <td>{{ $f->id }}</td>
                        <td>{{ $f->name }}</td>
                        <td>{{ $f->nickname ?: $f->username ?: ('#' . $f->user_id) }}</td>
                        <td>{{ number_format(((int)$f->size) / 1024 / 1024, 2) }} MB</td>
                        <td>{{ $f->created_at }}</td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="muted">暂无文件</td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
