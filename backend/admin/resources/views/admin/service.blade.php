@extends('admin.layout')

@section('title', '客服工作台')
@section('subtitle', '按订单会话隔离 · 按订单号处理售后')

@section('content')
    <style>
        .svc-wrap{display:flex;gap:14px;height:calc(100vh - 156px);min-height:560px;align-items:stretch}
        .svc-sessions{width:290px;flex:0 0 290px;display:flex;flex-direction:column;padding:0;overflow:hidden}
        .svc-thread{flex:1;display:flex;flex-direction:column;padding:0;overflow:hidden;min-width:0}
        .svc-side{width:300px;flex:0 0 300px;padding:16px;overflow:auto}
        .svc-session-head{padding:12px 14px;border-bottom:1px solid var(--line)}
        .svc-session-head h2{font-size:13px;margin:0 0 8px}
        .svc-filter{display:flex;gap:6px}
        .svc-filter input{flex:1;height:32px;border:1px solid var(--line);border-radius:8px;padding:0 9px;font-size:12px}
        .svc-filter button{height:32px;padding:0 12px;border:0;border-radius:8px;background:var(--blue);color:#fff;font-size:12px;cursor:pointer}
        .svc-list{flex:1;overflow:auto}
        .svc-item{display:flex;gap:10px;padding:11px 13px;border-bottom:1px solid var(--line);text-decoration:none;color:inherit}
        .svc-item:hover{background:#f8fbff}
        .svc-item.active{background:#eef4ff;box-shadow:inset 3px 0 0 var(--blue)}
        .svc-avatar{width:36px;height:36px;border-radius:10px;background:#dbe7ff;color:#1d4ed8;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex:0 0 36px;overflow:hidden}
        .svc-avatar img{width:100%;height:100%;object-fit:cover}
        .svc-item-main{flex:1;min-width:0}
        .svc-item-top{display:flex;align-items:center;gap:6px}
        .svc-item-name{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .svc-item-time{margin-left:auto;font-size:10px;color:#94a3b8;white-space:nowrap}
        .svc-item-sub{font-size:11px;color:#64748b;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .svc-item-tag{font-size:10px;color:#1d4ed8;background:#eef4ff;padding:0 5px;border-radius:4px;white-space:nowrap}
        .svc-unread{min-width:17px;height:17px;border-radius:9px;background:#ef4444;color:#fff;font-size:10px;display:flex;align-items:center;justify-content:center;padding:0 5px}
        .svc-thread-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line);flex:0 0 auto}
        .svc-thread-title{font-size:13.5px;font-weight:700}
        .svc-thread-sub{font-size:11px;color:#94a3b8;margin-top:2px}
        .svc-order-chip{font-size:11px;color:#1d4ed8;background:#eef4ff;border-radius:6px;padding:3px 8px;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .svc-msgs{flex:1;overflow:auto;padding:16px;background:#f7faff;display:flex;flex-direction:column;gap:10px}
        .svc-msg{max-width:72%;font-size:12.5px;line-height:19px;padding:9px 12px;border-radius:10px;white-space:pre-wrap;word-break:break-word}
        .svc-msg.in{align-self:flex-start;background:#fff;border:1px solid #e6eefb;color:#0f172a;border-top-left-radius:3px}
        .svc-msg.out{align-self:flex-end;background:#2563eb;color:#fff;border-top-right-radius:3px}
        .svc-msg.order{align-self:flex-start;background:#fff;border:1px solid #bcd3ff;color:#0f172a;border-top-left-radius:3px;min-width:240px}
        .svc-msg.order .svc-msg-label{font-size:10px;color:#1d4ed8;font-weight:700;margin-bottom:4px}
        .svc-msg-meta{font-size:9.5px;color:#94a3b8;margin-top:3px;text-align:right}
        .svc-msg.out .svc-msg-meta{color:rgba(255,255,255,.72)}
        .svc-compose{flex:0 0 auto;border-top:1px solid var(--line);padding:10px 12px;background:#fff}
        .svc-quick{display:flex;gap:6px;margin-bottom:8px}
        .svc-quick form{display:inline;margin:0}
        .svc-quick button{font-size:11px;border:1px solid var(--line);background:#f8fbff;border-radius:6px;padding:4px 9px;cursor:pointer;color:#475569}
        .svc-quick button:hover{border-color:#bcd3ff;color:#1d4ed8}
        .svc-compose-row{display:flex;gap:8px;align-items:flex-end}
        .svc-compose textarea{flex:1;min-height:60px;max-height:130px;border:1px solid var(--line);border-radius:9px;padding:9px 11px;font-size:12.5px;resize:vertical;font-family:inherit}
        .svc-send{height:38px;padding:0 20px;border:0;border-radius:9px;background:var(--blue);color:#fff;font-size:12.5px;cursor:pointer;font-weight:600}
        .svc-side h3{font-size:12px;margin:0 0 9px;color:#0f172a}
        .svc-side .svc-block{border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:12px;background:#fff}
        .svc-kv{display:flex;gap:8px;font-size:11.5px;margin-bottom:7px;line-height:17px}
        .svc-kv b{flex:0 0 52px;color:#94a3b8;font-weight:500}
        .svc-kv span{flex:1;color:#334155;word-break:break-all}
        .svc-empty-thread{flex:1;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:12.5px;flex-direction:column;gap:8px}
        .svc-account{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px dashed var(--line);font-size:11.5px}
        .svc-account:last-child{border-bottom:0}
        .svc-account .cur{font-size:9.5px;color:#047857;background:#e7f7ee;border-radius:4px;padding:1px 5px}
        .svc-mini{font-size:11px;padding:3px 9px;border-radius:6px;border:1px solid var(--line);background:#fff;cursor:pointer}
        .svc-account-form{display:flex;flex-direction:column;gap:7px;margin-top:10px}
        .svc-account-form input{height:32px;border:1px solid var(--line);border-radius:8px;padding:0 9px;font-size:12px}
        .svc-account-form button{height:32px;border:0;border-radius:8px;background:#0f766e;color:#fff;font-size:12px;cursor:pointer}
        .svc-flash{font-size:11.5px;padding:8px 12px;border-radius:8px;margin-bottom:10px}
        .svc-flash.ok{background:#e7f7ee;color:#047857}
        .svc-flash.err{background:#fdecec;color:#b91c1c}
        @media (max-width: 1180px){
            .svc-side{display:none}
            .svc-sessions{width:250px;flex-basis:250px}
        }
        @media (max-width: 860px){
            .svc-wrap{flex-direction:column;height:auto}
            .svc-sessions{width:auto;flex-basis:auto;max-height:300px}
            .svc-thread{min-height:480px}
        }
    </style>

    <div class="svc-wrap">
        <aside class="card svc-sessions">
            <div class="svc-session-head">
                <h2>会话列表 <span class="muted">待回复 {{ $pendingCount }}</span></h2>
                <form class="svc-filter" method="get" action="/admin/service">
                    <input type="text" name="keyword" value="{{ $keyword }}" placeholder="用户 / 订单号">
                    <select name="status" style="height:32px;border:1px solid var(--line);border-radius:8px;font-size:11px;">
                        <option value="">全部</option>
                        <option value="pending" @selected($status === 'pending')>待回复</option>
                    </select>
                    <button type="submit">筛选</button>
                </form>
            </div>
            <div class="svc-list">
                @forelse ($sessions as $row)
                    <a class="svc-item {{ (int)$row->id === $sessionId ? 'active' : '' }}"
                       href="/admin/service?session={{ $row->id }}{{ $keyword !== '' ? '&keyword=' . urlencode($keyword) : '' }}{{ $status !== '' ? '&status=' . urlencode($status) : '' }}">
                        <div class="svc-avatar">
                            @if (!empty($row->avatar))
                                <img src="{{ $row->avatar }}" alt="">
                            @else
                                {{ mb_substr($row->nickname ?: $row->username ?: 'U', 0, 1) }}
                            @endif
                        </div>
                        <div class="svc-item-main">
                            <div class="svc-item-top">
                                <span class="svc-item-name">{{ $row->nickname ?: $row->username ?: ('用户#' . $row->user_id) }}</span>
                                @if ((int)$row->order_id > 0)
                                    <span class="svc-item-tag">订单</span>
                                @else
                                    <span class="svc-item-tag" style="background:#e7f7ee;color:#047857;">总对话</span>
                                @endif
                                @if ((int)$row->service_unread > 0)
                                    <span class="svc-unread">{{ $row->service_unread }}</span>
                                @endif
                                <span class="svc-item-time">{{ $row->last_at ? \Carbon\Carbon::parse($row->last_at)->format('m-d H:i') : '' }}</span>
                            </div>
                            <div class="svc-item-sub">{{ $row->title }} · {{ $row->last_message ?: '暂无消息' }}</div>
                        </div>
                    </a>
                @empty
                    <div class="empty" style="padding:30px 12px;">还没有客服会话</div>
                @endforelse
            </div>
        </aside>

        <section class="card svc-thread">
            @if (session('ok'))
                <div class="svc-flash ok" style="margin:10px 12px 0;">{{ session('ok') }}</div>
            @endif
            @if (session('err'))
                <div class="svc-flash err" style="margin:10px 12px 0;">{{ session('err') }}</div>
            @endif

            @if ($chatSession)
                <div class="svc-thread-head">
                    <div class="svc-avatar">
                        @if ($chatUser && !empty($chatUser->avatar))
                            <img src="{{ $chatUser->avatar }}" alt="">
                        @else
                            {{ mb_substr($chatUser->nickname ?? $chatUser->username ?? 'U', 0, 1) }}
                        @endif
                    </div>
                    <div style="min-width:0;">
                        <div class="svc-thread-title">{{ $chatUser->nickname ?? $chatUser->username ?? ('用户#' . $chatSession->user_id) }}</div>
                        <div class="svc-thread-sub">{{ $chatSession->title }} · 用户 ID {{ $chatSession->user_id }}</div>
                    </div>
                    @if ($order)
                        <div class="svc-order-chip" style="margin-left:auto;">订单号 {{ $order->order_no }}</div>
                    @else
                        <div class="svc-order-chip" style="margin-left:auto;background:#e7f7ee;color:#047857;">总对话</div>
                    @endif
                </div>

                <div class="svc-msgs" id="svcMsgs">
                    @forelse ($messages as $msg)
                        @php $mine = (int)$msg->from_id === (int)$serviceId; @endphp
                        <div class="svc-msg {{ $mine ? 'out' : 'in' }} {{ $msg->msg_type === 'order' ? 'order' : '' }}">
                            @if ($msg->msg_type === 'order')
                                <div class="svc-msg-label">订单信息</div>
                            @endif
                            {!! nl2br(e($msg->content)) !!}
                            <div class="svc-msg-meta">{{ \Carbon\Carbon::parse($msg->created_at)->format('m-d H:i') }}</div>
                        </div>
                    @empty
                        <div class="svc-empty-thread">
                            <div>还没有消息</div>
                            <div style="font-size:11px;">可以先发送订单信息，用户点开就能看到订单号与物流</div>
                        </div>
                    @endforelse
                </div>

                <div class="svc-compose">
                    <div class="svc-quick">
                        @if ($order)
                            <form method="post" action="/admin/service/reply">
                                @csrf
                                <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                                <input type="hidden" name="msg_type" value="order">
                                <button type="submit">一键发送订单信息</button>
                            </form>
                        @endif
                        <form method="post" action="/admin/service/reply">
                            @csrf
                            <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                            <input type="hidden" name="content" value="您好，已经收到您的问题，正在为您核实处理。">
                            <button type="submit">你好，正在处理</button>
                        </form>
                        <form method="post" action="/admin/service/reply">
                            @csrf
                            <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                            <input type="hidden" name="content" value="已经为您安排发货，物流单号会同步在订单里，请留意查收。">
                            <button type="submit">已安排发货</button>
                        </form>
                    </div>
                    <form method="post" action="/admin/service/reply" class="svc-compose-row">
                        @csrf
                        <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                        <textarea name="content" placeholder="输入回复内容，Ctrl+Enter 发送" required></textarea>
                        <button class="svc-send" type="submit">发送</button>
                    </form>
                </div>
            @else
                <div class="svc-empty-thread">
                    <div style="font-size:30px;">💬</div>
                    <div>从左侧选择一个会话开始回复</div>
                </div>
            @endif
        </section>

        <aside class="card svc-side">
            @if ($order)
                <div class="svc-block">
                    <h3>订单信息</h3>
                    <div class="svc-kv"><b>订单号</b><span>{{ $order->order_no }}</span></div>
                    <div class="svc-kv"><b>商品</b><span>{{ $order->goods_name }} x{{ $order->quantity }}</span></div>
                    <div class="svc-kv"><b>状态</b><span>{{ ['待发货','已发货','已完成','已取消'][(int)$order->status] ?? '待发货' }}</span></div>
                    <div class="svc-kv"><b>快递</b><span>{{ $order->express_company ?: '快递' }} {{ $order->tracking_no ?: '待发货' }}</span></div>
                    <div class="svc-kv"><b>金额</b><span>{{ (int)$order->amount }} 回生点</span></div>
                    <div class="svc-kv"><b>收货</b><span>{{ $order->contact }}</span></div>
                    <div class="svc-kv"><b>地址</b><span>{{ $order->address }}</span></div>
                    <a class="btn btn-sm btn-light" href="/admin/orders?keyword={{ urlencode($order->order_no) }}" style="margin-top:4px;">到订单管理处理</a>
                </div>
            @endif

            @if ($chatUser)
                <div class="svc-block">
                    <h3>用户信息</h3>
                    <div class="svc-kv"><b>昵称</b><span>{{ $chatUser->nickname ?: '-' }}</span></div>
                    <div class="svc-kv"><b>账号</b><span>{{ $chatUser->username }}</span></div>
                    <div class="svc-kv"><b>回生点</b><span>{{ (int)$chatUser->coin }}</span></div>
                    <div class="svc-kv"><b>注册</b><span>{{ $chatUser->created_at }}</span></div>
                </div>
            @endif

            <div class="svc-block">
                <h3>客服账号</h3>
                @forelse ($accounts as $acc)
                    <div class="svc-account">
                        <span>{{ $acc->nickname ?: $acc->username }}</span>
                        @if ((int)$acc->id === $serviceId)
                            <span class="cur">当前</span>
                        @else
                            <form method="post" action="/admin/service/account" style="margin-left:auto;">
                                @csrf
                                <input type="hidden" name="service_user_id" value="{{ $acc->id }}">
                                <button class="svc-mini" type="submit">设为当前</button>
                            </form>
                        @endif
                        @if (count($accounts) > 1)
                            <form method="post" action="/admin/service/accounts/{{ $acc->id }}/delete" onsubmit="return confirm('将该账号移出客服列表？');" style="margin-left:auto;">
                                @csrf
                                <button class="svc-mini" type="submit" style="color:#b91c1c;">移除</button>
                            </form>
                        @endif
                    </div>
                @empty
                    <div class="muted" style="font-size:11.5px;">还没有客服账号，先创建一个</div>
                @endforelse

                <form class="svc-account-form" method="post" action="/admin/service/accounts">
                    @csrf
                    <input type="text" name="username" placeholder="登录账号（字母开头 3-16 位）" required>
                    <input type="text" name="nickname" placeholder="客服昵称，如 Echox 小助手">
                    <input type="password" name="password" placeholder="登录密码（至少 6 位）" required>
                    <button type="submit">新增客服账号</button>
                </form>
                <div class="muted" style="font-size:10.5px;margin-top:8px;line-height:16px;">新账号可直接登录 APP 作为客服身份，也被用于后台回复时显示。</div>
            </div>
        </aside>
    </div>

    <script>
        (function () {
            var box = document.getElementById('svcMsgs');
            if (box) { box.scrollTop = box.scrollHeight; }
            document.querySelectorAll('.svc-compose textarea').forEach(function (ta) {
                ta.addEventListener('keydown', function (e) {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        ta.closest('form').submit();
                    }
                });
            });
        })();
    </script>
@endsection
