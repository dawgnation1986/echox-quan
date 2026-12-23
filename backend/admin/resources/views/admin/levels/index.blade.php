@extends('admin.layout')

@section('title', '用户等级')
@section('subtitle', 'LV0–LV6 经验体系 · 等级分布、经验流水与重算')

@section('content')
    <style>
        .lv-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:14px}
        .lv-stat{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px}
        .lv-stat .num{font-size:22px;font-weight:800;color:var(--ink);line-height:1.1}
        .lv-stat .lbl{font-size:11.5px;color:var(--muted);margin-top:6px}
        .lv-dist{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:4px}
        .lv-chip{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;background:#f7f9fc;border:1px solid var(--line);border-radius:999px;padding:5px 11px;color:var(--muted)}
        .lv-chip b{color:var(--ink)}
        .lv-chip.on{border-color:#b9ceff;background:#eef4ff;color:var(--blue)}
        .lv-tip{font-size:11px;color:var(--faint);line-height:18px;margin-top:8px}
        .lv-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
        .lv-act{display:inline-block;font-size:11px;font-weight:700;padding:2px 6px;border-radius:5px;background:#eef4ff;color:var(--blue)}
    </style>

    <div class="lv-stats">
        <div class="lv-stat"><div class="num">{{ $stats['users'] }}</div><div class="lbl">注册用户</div></div>
        <div class="lv-stat"><div class="num">{{ $stats['verified'] }}</div><div class="lbl">已转正（LV1+）</div></div>
        <div class="lv-stat"><div class="num">{{ $stats['exp_total'] }}</div><div class="lbl">累计经验值</div></div>
        <div class="lv-stat"><div class="num">{{ $stats['today_exp'] }}</div><div class="lbl">今日发放经验（{{ $stats['today_logs'] }} 条）</div></div>
        <div class="lv-stat"><div class="num">{{ $stats['log_total'] }}</div><div class="lbl">经验流水总数</div></div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>等级分布</h2>
            <span class="hint">等级由真实经验计算，不预置初始经验</span>
        </div>
        <div class="lv-dist">
            @foreach ($levelDist as $lv => $count)
                <span class="lv-chip {{ (string)$level === (string)$lv ? 'on' : '' }}">
                    LV{{ $lv }} <b>{{ $count }}</b> 人
                </span>
            @endforeach
        </div>
        <div class="lv-tip">
            LV0 注册会员（0 经验）→ 转正答题成为 LV1 正式会员 → LV2 200 / LV3 1500 / LV4 4500 / LV5 10800 / LV6 28800 经验。<br>
            每日登录 +5、每日浏览源码或帖子 +5、每日分享 +5、每日投币（打赏）每次 +10（每日 5 次 / 上限 50）、首次主动绑定邮箱 +20，作品收到打赏按 1 回生点 = 1 经验入账。
        </div>
        <div style="margin-top:14px;">
            <form method="post" action="/admin/levels/recalc" class="lv-actions"
                  onsubmit="return confirm('按现有经验和转正状态重新计算所有用户的等级？只修正等级字段，不会发放经验。');">
                @csrf
                <button class="btn" type="submit">按真实经验重算等级</button>
                <span class="hint">仅当 exp 与 level 不一致时修正 level，不会增加或删除经验。</span>
            </form>
        </div>
    </div>

    <div class="card">
        <form class="filter-bar" method="get" action="/admin/levels">
            <div class="field">
                <label>关键词</label>
                <input type="text" name="q" value="{{ $keyword }}" placeholder="用户名 / 昵称 / 邮箱 / ID">
            </div>
            <div class="field" style="flex:0 1 140px;">
                <label>等级</label>
                <select name="level">
                    <option value="">全部</option>
                    @for ($i = 0; $i <= 6; $i++)
                        <option value="{{ $i }}" @selected((string)$level === (string)$i)>LV{{ $i }}</option>
                    @endfor
                </select>
            </div>
            <div class="field" style="flex:0 1 150px;">
                <label>转正状态</label>
                <select name="verified">
                    <option value="">全部</option>
                    <option value="1" @selected($verified === '1')>已转正</option>
                    <option value="0" @selected($verified === '0')>未转正（LV0）</option>
                </select>
            </div>
            <button class="btn" type="submit">筛选</button>
            <a class="btn btn-light" href="/admin/levels">重置</a>
        </form>

        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>用户</th>
                    <th>等级</th>
                    <th>经验值</th>
                    <th>转正状态</th>
                    <th>最近经验记录</th>
                    <th>账号状态</th>
                    <th>操作</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($rows as $row)
                    @php $rowLog = $lastLogs[$row->id] ?? null; @endphp
                    <tr>
                        <td>
                            <a class="cell-title" href="/admin/users/{{ $row->id }}">{{ $row->nickname ?: $row->username }}</a>
                            <div class="cell-sub">ID {{ $row->id }} · {{ $row->username }}{{ $row->email ? ' · ' . $row->email : '' }}</div>
                        </td>
                        <td class="nowrap">
                            <span class="badge {{ (int)$row->level >= 1 ? 'blue' : '' }}">LV{{ (int)($row->level ?? 0) }}</span>
                        </td>
                        <td class="nowrap">{{ (int)($row->exp ?? 0) }}</td>
                        <td class="nowrap">
                            @if ((int)($row->level_verified ?? 0) === 1)
                                <span class="badge green">已转正</span>
                            @else
                                <span class="badge">未转正</span>
                            @endif
                        </td>
                        <td>
                            @if ($rowLog)
                                <span class="lv-act">{{ $rowLog->action }}</span>
                                {{ $rowLog->amount > 0 ? '+' . $rowLog->amount : '0' }} · {{ $rowLog->day }}
                                <div class="cell-sub">{{ $rowLog->note }}</div>
                            @else
                                <span class="cell-sub">暂无记录</span>
                            @endif
                        </td>
                        <td class="nowrap">
                            @if ((int)$row->status === 1)
                                <span class="badge green">正常</span>
                            @else
                                <span class="badge red">封禁</span>
                            @endif
                        </td>
                        <td class="nowrap">
                            <a class="btn btn-light btn-sm" href="/admin/users/{{ $row->id }}">用户详情</a>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="7"><div class="empty">没有匹配的用户</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>

        <div class="pager">
            <div>共 {{ $pager['total'] }} 位用户 · 第 {{ $pager['page'] }} / {{ $pager['last'] }} 页</div>
            <div class="pages">
                @if ($pager['hasPrev'])
                    <a href="/admin/levels?page={{ $pager['page'] - 1 }}&q={{ urlencode($keyword) }}&level={{ urlencode((string)$level) }}&verified={{ urlencode((string)$verified) }}">上一页</a>
                @endif
                <span class="current">{{ $pager['page'] }}</span>
                @if ($pager['hasNext'])
                    <a href="/admin/levels?page={{ $pager['page'] + 1 }}&q={{ urlencode($keyword) }}&level={{ urlencode((string)$level) }}&verified={{ urlencode((string)$verified) }}">下一页</a>
                @endif
            </div>
        </div>
    </div>

    <div class="card">
        <div class="card-head">
            <h2>最近经验流水</h2>
            <span class="hint">最新 50 条真实经验变动记录</span>
        </div>
        <div class="table-wrap">
            <table>
                <thead>
                <tr>
                    <th>时间</th>
                    <th>用户</th>
                    <th>行为</th>
                    <th>经验</th>
                    <th>日期</th>
                    <th>说明</th>
                </tr>
                </thead>
                <tbody>
                @forelse ($logs as $log)
                    <tr>
                        <td class="nowrap muted">{{ $log->created_at }}</td>
                        <td class="nowrap">
                            <a class="cell-title" href="/admin/users/{{ $log->user_id }}">{{ $log->nickname ?: ($log->username ?: ('#' . $log->user_id)) }}</a>
                            <div class="cell-sub">ID {{ $log->user_id }}</div>
                        </td>
                        <td class="nowrap"><span class="lv-act">{{ $log->action }}</span></td>
                        <td class="nowrap">{{ $log->amount > 0 ? '+' . $log->amount : '0' }}</td>
                        <td class="nowrap muted">{{ $log->day }}</td>
                        <td>{{ $log->note }}</td>
                    </tr>
                @empty
                    <tr><td colspan="6"><div class="empty">还没有任何经验记录（所有用户均为 LV0 / 0 经验，等待真实行为产生）</div></td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
@endsection
