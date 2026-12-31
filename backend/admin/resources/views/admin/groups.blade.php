@extends('admin.layout')

@section('title', '群聊管理')
@section('subtitle', '后台实时管理群聊：全员禁言 / 解散恢复 / 成员禁言与移出 / 消息删除 / 附件额度')

@section('content')
    <div class="card">
        <div class="card-head">
            <h2>群聊总览</h2>
            <span class="hint">
                共 {{ $stats['total'] }} 个群 · 正常 <strong>{{ $stats['alive'] }}</strong> 个 ·
                在群成员 {{ $stats['members'] }} 人 · 消息 {{ $stats['messages'] }} 条
            </span>
        </div>
        <p class="muted">
            后台改动直接写库，APP 端群聊 2.5 秒增量轮询、群资料 4 秒轮询，即时同步；QQ 式管理能力：群主/管理员、单人禁言、全员禁言、移出成员、附件上传（额度可调）、群二维码邀请。
        </p>
        <form method="post" action="/admin/groups/settings" class="actions" style="align-items:flex-end;gap:12px;flex-wrap:wrap">
            @csrf
            <label>全局附件默认/上限（MB，1-200）<br>
                <input type="number" name="group_file_quota_mb" min="1" max="200" value="{{ $quota }}" style="width:110px">
            </label>
            <label>群最大成员数<br>
                <input type="number" name="group_max_members" min="2" max="2000" value="{{ $maxMembers }}" style="width:110px">
            </label>
            <button class="btn btn-sm" type="submit">保存全局设置</button>
            <span class="muted">群主在 APP 里设置的附件上限不会超过这个全局值（0 表示跟随全局）。</span>
        </form>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>群聊列表</h2>
            <form method="get" action="/admin/groups" class="actions" style="gap:8px">
                <input type="text" name="q" value="{{ $keyword }}" placeholder="搜群名 / 群号 / 群主用户名" style="width:220px">
                <button class="btn btn-light btn-sm" type="submit">搜索</button>
                @if ($keyword !== '')
                    <a class="btn btn-light btn-sm" href="/admin/groups">清空</a>
                @endif
            </form>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>#</th><th>群名</th><th>群主</th><th>成员</th><th>消息</th><th>加入方式</th>
                    <th>全员禁言</th><th>附件上限</th><th>状态</th><th>创建时间</th><th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $g)
                    <tr>
                        <td>{{ $g->id }}</td>
                        <td>
                            <div class="cell-title">{{ $g->name }}</div>
                            <div class="cell-sub">{{ \Illuminate\Support\Str::limit((string)$g->description, 36) }}</div>
                        </td>
                        <td>
                            {{ $g->owner_nickname ?: $g->owner_username ?: ('#' . $g->owner_id) }}
                            <div class="cell-sub">ID {{ $g->owner_id }}</div>
                        </td>
                        <td>{{ $g->member_count }}</td>
                        <td>{{ $g->message_count }}</td>
                        <td>{{ ['自由加入', '需审批', '仅邀请'][(int)$g->join_mode] ?? '自由加入' }}</td>
                        <td>
                            <span class="plugin-state {{ (int)$g->muted_all === 1 ? 'off' : 'on' }}">
                                {{ (int)$g->muted_all === 1 ? '已开启' : '未开启' }}
                            </span>
                        </td>
                        <td>{{ (int)$g->file_quota_mb > 0 ? $g->file_quota_mb . ' MB' : '跟随全局' }}</td>
                        <td>
                            <span class="plugin-state {{ (int)$g->status === 1 ? 'on' : 'off' }}">
                                {{ (int)$g->status === 1 ? '正常' : '已解散' }}
                            </span>
                        </td>
                        <td>{{ $g->created_at }}</td>
                        <td>
                            <div class="actions">
                                <a class="btn btn-light btn-sm" href="/admin/groups/{{ $g->id }}">管理</a>
                                <form method="post" action="/admin/groups/{{ $g->id }}/update"
                                      onsubmit="return confirm('确认{{ (int)$g->muted_all === 1 ? '关闭' : '开启' }}「{{ $g->name }}」的全员禁言？');">
                                    @csrf
                                    <input type="hidden" name="setting" value="mute_all">
                                    <input type="hidden" name="value" value="{{ (int)$g->muted_all === 1 ? 0 : 1 }}">
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$g->muted_all === 1 ? '解除禁言' : '全员禁言' }}</button>
                                </form>
                                <form method="post" action="/admin/groups/{{ $g->id }}/update"
                                      onsubmit="return confirm('确认{{ (int)$g->status === 1 ? '解散' : '恢复' }}群聊「{{ $g->name }}」？');">
                                    @csrf
                                    <input type="hidden" name="setting" value="status">
                                    <input type="hidden" name="value" value="{{ (int)$g->status === 1 ? 0 : 1 }}">
                                    <button class="btn btn-light btn-sm" type="submit">{{ (int)$g->status === 1 ? '解散' : '恢复' }}</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="11" class="muted">还没有群聊</td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
