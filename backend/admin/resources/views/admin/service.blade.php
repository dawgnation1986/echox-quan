@extends('admin.layout')

@section('title', '客服工作台')
@section('subtitle', '按订单隔离会话 · 客服账号在「客服列表」里管理，可以直接登录后台')

@section('content')
    @php $canUsers = ($adminPermissions ?? '*') === '*' || in_array('users', (array)$adminPermissions, true); @endphp
    <style>
        .svc-shell{
            display:grid;grid-template-columns:292px minmax(0,1fr) 318px;
            height:calc(100vh - 132px);min-height:620px;background:#fff;
            border:1px solid var(--line);border-radius:14px;overflow:hidden;
            box-shadow:0 10px 30px rgba(15,23,42,.05);
        }
        .svc-listpane{display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid var(--line);background:#fbfcff}
        .svc-chatpane{display:flex;flex-direction:column;min-width:0;min-height:0;background:#f5f7fb}
        .svc-side{display:flex;flex-direction:column;min-width:0;min-height:0;border-left:1px solid var(--line);background:#fbfcff}

        /* 左侧会话列表 */
        .svc-pane-head{padding:14px 14px 10px;border-bottom:1px solid var(--line);background:#fff}
        .svc-pane-title{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;color:var(--ink)}
        .svc-pane-title .svc-dot{width:8px;height:8px;border-radius:50%;background:#22c55e}
        .svc-pend{margin-left:auto;font-size:10.5px;font-weight:700;color:#b91c1c;background:var(--red-soft);border-radius:999px;padding:2px 8px}
        .svc-pend.zero{color:var(--muted);background:#f1f5f9}
        .svc-search{position:relative;margin-top:10px}
        .svc-search input{
            width:100%;height:34px;border:1px solid var(--line);border-radius:9px;
            padding:0 11px 0 30px;font-size:12px;color:var(--ink);background:#f8fafc;outline:none;
        }
        .svc-search input:focus{border-color:#b9ceff;background:#fff;box-shadow:0 0 0 3px rgba(37,99,235,.08)}
        .svc-search .ico{position:absolute;left:10px;top:9px;font-size:12px;color:var(--faint)}
        .svc-tabs{display:flex;gap:6px;margin-top:10px}
        .svc-tabs a{
            flex:1;text-align:center;font-size:11.5px;padding:6px 0;border-radius:8px;
            color:var(--muted);text-decoration:none;background:#f1f5f9;
        }
        .svc-tabs a.on{background:var(--blue);color:#fff;font-weight:700}
        .svc-items{flex:1;overflow:auto;overscroll-behavior:contain}
        .svc-item{display:flex;gap:10px;padding:12px 14px;border-bottom:1px solid #eef2f8;text-decoration:none;color:inherit;position:relative}
        .svc-item:hover{background:#f2f6ff}
        .svc-item.active{background:#eaf1ff}
        .svc-item.active::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:3px;border-radius:0 3px 3px 0;background:var(--blue)}
        .svc-ava{
            width:38px;height:38px;flex:0 0 38px;border-radius:12px;overflow:hidden;
            display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;
            background:#dbe7ff;color:#1d4ed8;
        }
        .svc-ava img{width:100%;height:100%;object-fit:cover;display:block}
        .svc-ava.s{width:32px;height:32px;flex-basis:32px;border-radius:10px;font-size:12px}
        .svc-item-main{flex:1;min-width:0}
        .svc-item-top{display:flex;align-items:center;gap:6px}
        .svc-item-name{font-size:13px;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .svc-item-time{margin-left:auto;font-size:10px;color:var(--faint);white-space:nowrap}
        .svc-item-sub{margin-top:4px;font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .svc-tag{font-size:10px;line-height:1;padding:3px 5px;border-radius:4px;background:var(--blue-soft);color:#1d4ed8;white-space:nowrap}
        .svc-tag.general{background:var(--green-soft);color:var(--green)}
        .svc-unread{
            min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#ef4444;color:#fff;
            font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;
        }
        .svc-list-empty{padding:40px 16px;text-align:center;color:var(--faint);font-size:12px;line-height:20px}
        .svc-empty-mark{
            width:40px;height:40px;margin:0 auto 10px;border-radius:12px;background:#eef2f8;
            display:flex;align-items:center;justify-content:center;font-size:11px;color:#94a3b8;letter-spacing:1px;
        }

        /* 中间聊天区 */
        .svc-chat-head{
            display:flex;align-items:center;gap:10px;padding:12px 16px;
            border-bottom:1px solid var(--line);background:#fff;flex:0 0 auto;
        }
        .svc-chat-name{font-size:14px;font-weight:800;color:var(--ink)}
        .svc-chat-sub{font-size:11px;color:var(--faint);margin-top:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
        .svc-order-chip{
            display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#1d4ed8;
            background:var(--blue-soft);border-radius:6px;padding:4px 8px;max-width:260px;
            overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:none;
        }
        .svc-order-chip.general{background:var(--green-soft);color:var(--green)}
        .svc-head-actions{margin-left:auto;display:flex;align-items:center;gap:8px}
        .svc-icon-btn{
            width:32px;height:32px;border:1px solid var(--line);border-radius:9px;background:#fff;
            display:inline-flex;align-items:center;justify-content:center;color:var(--muted);
            cursor:pointer;text-decoration:none;font-size:14px;
        }
        .svc-icon-btn:hover{border-color:#b9ceff;color:var(--blue)}
        .svc-back{display:none;align-items:center;gap:4px;font-size:12px;color:var(--muted);text-decoration:none;margin-right:2px}

        .svc-msgs{flex:1;min-height:0;overflow:auto;padding:18px 20px 8px;display:flex;flex-direction:column;gap:14px;overscroll-behavior:contain}
        .svc-day{align-self:center;font-size:10.5px;color:var(--faint);background:#e9eef7;border-radius:999px;padding:3px 10px}
        .svc-msg{display:flex;gap:9px;align-items:flex-start;max-width:100%}
        .svc-msg.out{flex-direction:row-reverse}
        .svc-msg-body{max-width:min(72%,620px);display:flex;flex-direction:column;gap:4px;min-width:0}
        .svc-msg.out .svc-msg-body{align-items:flex-end}
        .svc-bubble{
            font-size:12.8px;line-height:20px;padding:10px 13px;border-radius:12px;
            white-space:pre-wrap;word-break:break-word;
        }
        .svc-msg.in .svc-bubble{background:#fff;border:1px solid #e8eef8;color:var(--ink);border-top-left-radius:4px}
        .svc-msg.out .svc-bubble{background:#3b82f6;color:#fff;border-top-right-radius:4px}
        .svc-bubble-voice{display:flex;align-items:center;gap:8px;padding:7px 10px}
        .svc-bubble-voice audio{height:32px;max-width:220px;display:block}
        .svc-voice-dur{font-size:11px;opacity:.85;white-space:nowrap}
        .svc-msg-time{font-size:9.5px;color:#a8b3c4}
        .svc-order-msg{
            background:#fff;border:1px solid #cfe0ff;border-radius:12px;padding:11px 13px;
            min-width:250px;max-width:100%;
        }
        .svc-order-msg .t{display:flex;align-items:center;gap:5px;font-size:10.5px;font-weight:800;color:#1d4ed8;margin-bottom:6px}
        .svc-order-msg .c{font-size:12px;line-height:19px;color:var(--ink);white-space:pre-wrap;word-break:break-word}
        .svc-msg-ava{width:34px;height:34px;flex:0 0 34px;border-radius:11px;overflow:hidden;background:#dbe7ff;color:#1d4ed8;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
        .svc-msg-ava img{width:100%;height:100%;object-fit:cover;display:block}
        .svc-chat-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:var(--faint);font-size:12.5px;text-align:center;padding:30px}
        .svc-chat-empty .big{font-size:30px}

        .svc-flash{font-size:12px;padding:9px 13px;border-radius:9px;margin:12px 16px 0}
        .svc-flash.ok{background:var(--green-soft);color:var(--green)}
        .svc-flash.err{background:var(--red-soft);color:#b91c1c}

        .svc-composer{flex:0 0 auto;border-top:1px solid var(--line);background:#fff;padding:10px 14px 12px}
        .svc-quick{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
        .svc-quick form{display:inline;margin:0}
        .svc-quick button{
            font-size:11.5px;border:1px solid var(--line);background:#f8fafc;border-radius:999px;
            padding:5px 11px;cursor:pointer;color:var(--body);
        }
        .svc-quick button:hover{border-color:#b9ceff;background:#eff5ff;color:#1d4ed8}
        .svc-inputrow{display:flex;gap:10px;align-items:flex-end}
        .svc-inputrow textarea{
            flex:1;min-height:58px;max-height:130px;border:1px solid var(--line);border-radius:11px;
            padding:10px 12px;font-size:12.8px;line-height:19px;font-family:inherit;resize:vertical;
            color:var(--ink);outline:none;background:#f8fafc;
        }
        .svc-inputrow textarea:focus{border-color:#b9ceff;background:#fff;box-shadow:0 0 0 3px rgba(37,99,235,.08)}
        .svc-send{
            height:40px;padding:0 22px;border:0;border-radius:11px;background:var(--blue);color:#fff;
            font-size:13px;font-weight:700;cursor:pointer;
        }
        .svc-send:hover{background:var(--blue-dark)}
        .svc-hint{font-size:10px;color:var(--faint);margin-top:6px}

        /* 右侧详情 */
        .svc-side-scroll{flex:1;overflow:auto;padding:14px}
        .svc-block{border:1px solid var(--line);border-radius:12px;background:#fff;padding:12px 13px;margin-bottom:12px}
        .svc-block-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:var(--ink);margin-bottom:10px}
        .svc-block-head .svc-tag{margin-left:auto}
        .svc-kv{display:flex;gap:10px;font-size:11.5px;line-height:18px;margin-bottom:7px}
        .svc-kv:last-of-type{margin-bottom:0}
        .svc-kv b{flex:0 0 52px;color:var(--faint);font-weight:500}
        .svc-kv span{flex:1;color:var(--body);word-break:break-all}
        .svc-kv span.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;color:var(--ink)}
        .svc-link-btn{
            display:flex;align-items:center;justify-content:center;gap:5px;width:100%;height:32px;margin-top:10px;
            border:1px solid var(--line);border-radius:9px;background:#f8fafc;color:var(--body);
            font-size:11.5px;text-decoration:none;
        }
        .svc-link-btn:hover{border-color:#b9ceff;color:#1d4ed8;background:#eff5ff}
        .svc-account{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px dashed #eef2f8;font-size:11.5px}
        .svc-account:last-of-type{border-bottom:0}
        .svc-account .cur{font-size:9.5px;color:var(--green);background:var(--green-soft);border-radius:4px;padding:1px 6px}
        .svc-account .svc-mini{margin-left:auto}
        .svc-mini{font-size:10.5px;padding:3px 9px;border-radius:6px;border:1px solid var(--line);background:#fff;cursor:pointer;color:var(--body);text-decoration:none}
        .svc-mini:hover{border-color:#b9ceff;color:#1d4ed8}
        .svc-mini.danger:hover{border-color:#fecaca;color:#b91c1c;background:#fef2f2}
        .svc-side-note{font-size:10.5px;line-height:17px;color:var(--faint);margin-top:8px}
        .svc-empty-block{font-size:11.5px;color:var(--faint);line-height:18px}

        @media (max-width: 1360px){
            .svc-shell{grid-template-columns:270px minmax(0,1fr) 290px}
        }
        @media (max-width: 1200px){
            .svc-side{display:none}
            .svc-shell{grid-template-columns:280px minmax(0,1fr)}
        }
        @media (max-width: 900px){
            .svc-shell{grid-template-columns:1fr;height:calc(100vh - 110px);height:calc(100dvh - 110px);min-height:0}
            .content:has(.svc-shell){display:flex;flex-direction:column;height:calc(100vh - 56px);height:calc(100dvh - 56px);padding-bottom:12px;overflow:hidden}
            .content:has(.svc-shell) .svc-shell{flex:1 1 auto;height:auto;min-height:0}
            .content:has(.svc-shell) .flash{flex:0 0 auto;margin-bottom:8px}
            .svc-listpane{border-right:0;min-height:0;height:100%}
            .svc-chatpane{display:none;min-height:0;height:100%}
            .svc-shell.has-chat .svc-listpane{display:none}
            .svc-shell.has-chat .svc-chatpane{display:flex}
            .svc-back{
                display:inline-flex;flex:0 0 auto;padding:6px 10px;margin-right:4px;
                border:1px solid var(--line);border-radius:8px;background:#fff;
                color:var(--body);font-size:12px;font-weight:600;
            }
            .svc-chat-head{padding:10px 12px}
            .svc-msg-body{max-width:82%}
            .svc-head-actions .svc-order-chip{display:none}
            .svc-composer{padding:8px 10px 10px}
            .svc-quick{overflow-x:auto;flex-wrap:nowrap;padding-bottom:2px}
            .svc-quick button{white-space:nowrap}
            /* 手机端输入框字号低于 16px 时 iOS 会自动放大整页，导致输入框被顶出屏幕 */
            .svc-inputrow textarea, .svc-search input{font-size:16px}
        }
    </style>

    <div class="svc-shell {{ $chatSession ? 'has-chat' : '' }}">
        <aside class="svc-listpane">
            <div class="svc-pane-head">
                <div class="svc-pane-title">
                    <span class="svc-dot"></span>客服会话
                    <span class="svc-pend {{ $pendingCount > 0 ? '' : 'zero' }}">{{ $pendingCount }} 待回复</span>
                </div>
                <form class="svc-search" method="get" action="/admin/service">
                    <svg class="ico" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                        <circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.2-3.2"></path>
                    </svg>
                    <input type="text" name="keyword" value="{{ $keyword }}" placeholder="搜索用户 / 订单号 / 内容">
                    @if ($status !== '')
                        <input type="hidden" name="status" value="{{ $status }}">
                    @endif
                </form>
                <div class="svc-tabs">
                    <a class="{{ $status === '' ? 'on' : '' }}" href="/admin/service{{ $keyword !== '' ? '?keyword=' . urlencode($keyword) : '' }}">全部会话</a>
                    <a class="{{ $status === 'pending' ? 'on' : '' }}" href="/admin/service?status=pending{{ $keyword !== '' ? '&keyword=' . urlencode($keyword) : '' }}">待回复</a>
                </div>
            </div>
            <div class="svc-items">
                @forelse ($sessions as $row)
                    <a class="svc-item {{ (int)$row->id === $sessionId ? 'active' : '' }}"
                       data-session="{{ $row->id }}"
                       href="/admin/service?session={{ $row->id }}{{ $keyword !== '' ? '&keyword=' . urlencode($keyword) : '' }}{{ $status !== '' ? '&status=' . urlencode($status) : '' }}">
                        <div class="svc-ava">
                            @if (!empty($row->avatar_url))
                                <img src="{{ $row->avatar_url }}" alt="">
                            @else
                                {{ mb_substr($row->nickname ?: $row->username ?: 'U', 0, 1) }}
                            @endif
                        </div>
                        <div class="svc-item-main">
                            <div class="svc-item-top">
                                <span class="svc-item-name">{{ $row->nickname ?: $row->username ?: ('用户#' . $row->user_id) }}</span>
                                <span class="svc-item-time">{{ $row->last_at ? \Carbon\Carbon::parse($row->last_at)->format('m-d H:i') : '' }}</span>
                            </div>
                            <div class="svc-item-sub">
                                @if ((int)$row->order_id > 0)
                                    <span class="svc-tag">订单</span>
                                @else
                                    <span class="svc-tag general">总对话</span>
                                @endif
                                {{ $row->last_message ?: ($row->title ?: '暂无消息') }}
                            </div>
                        </div>
                        @if ((int)$row->service_unread > 0)
                            <span class="svc-unread" style="align-self:center;">{{ $row->service_unread > 99 ? '99+' : $row->service_unread }}</span>
                        @endif
                    </a>
                @empty
                    <div class="svc-list-empty">
                        <div class="svc-empty-mark">暂无</div>
                        还没有客服会话<br>
                        <span style="font-size:11px;">用户在 APP 里发起咨询后会出现在这里</span>
                    </div>
                @endforelse
            </div>
        </aside>

        <section class="svc-chatpane">
            @if ($chatSession)
                @php
                    $userName = $chatUser->nickname ?? $chatUser->username ?? ('用户#' . $chatSession->user_id);
                @endphp
                <div class="svc-chat-head">
                    <a class="svc-back" href="/admin/service?view=list{{ $keyword !== '' ? '&keyword=' . urlencode($keyword) : '' }}{{ $status !== '' ? '&status=' . urlencode($status) : '' }}">返回列表</a>
                    <div class="svc-ava">
                        @if ($chatAvatar !== '')
                            <img src="{{ $chatAvatar }}" alt="">
                        @else
                            {{ mb_substr($userName, 0, 1) }}
                        @endif
                    </div>
                    <div style="min-width:0;">
                        <div class="svc-chat-name">{{ $userName }}</div>
                        <div class="svc-chat-sub">
                            <span>{{ $chatSession->title }}</span>
                            <span>·</span>
                            <span>用户 ID {{ $chatSession->user_id }}</span>
                            @if ($serviceUser)
                                <span>·</span>
                                <span id="svcAgent">当前接待 {{ $chatServiceName !== '' ? $chatServiceName : ($serviceUser->nickname ?: $serviceUser->username) }}</span>
                            @endif
                        </div>
                    </div>
                    <div class="svc-head-actions">
                        @if ($order)
                            <a class="svc-order-chip" href="/admin/orders?keyword={{ urlencode($order->order_no) }}" title="到订单管理">
                                订单 {{ $order->order_no }}
                            </a>
                        @else
                            <span class="svc-order-chip general">总对话 · 不关联订单</span>
                        @endif
                        <a class="svc-icon-btn" href="{{ request()->fullUrl() }}" title="刷新会话">⟳</a>
                    </div>
                </div>

                <div class="svc-msgs" id="svcMsgs" data-session="{{ $chatSession->id }}">
                    @php $lastDate = ''; @endphp
                    @forelse ($messages as $msg)
                        @php
                            $dt = \Carbon\Carbon::parse($msg->created_at);
                            $day = $dt->format('Y-m-d');
                            // 只要不是这条会话的用户发的，就一定是客服发的（中间换过接待员也算）
                            $mine = (int)$msg->from_id !== (int)$chatSession->user_id;
                            $sender = $senders[(int)$msg->from_id] ?? [];
                            $senderName = $sender['name'] ?? ($mine ? ($serviceUser->nickname ?? $serviceUser->username ?? '客服') : $userName);
                            $senderAvatar = $sender['avatar'] ?? '';
                        @endphp
                        @if ($day !== $lastDate)
                            <div class="svc-day" data-day="{{ $day }}">
                                {{ $dt->isToday() ? '今天' : ($dt->isYesterday() ? '昨天' : $dt->format('Y年m月d日')) }}
                            </div>
                            @php $lastDate = $day; @endphp
                        @endif
                        <div class="svc-msg {{ $mine ? 'out' : 'in' }}" data-id="{{ $msg->id }}">
                            <div class="svc-msg-ava">
                                @if ($mine)
                                    @if ($senderAvatar !== '')
                                        <img src="{{ $senderAvatar }}" alt="">
                                    @else
                                        {{ mb_substr($senderName, 0, 1) }}
                                    @endif
                                @else
                                    @if ($chatAvatar !== '')
                                        <img src="{{ $chatAvatar }}" alt="">
                                    @else
                                        {{ mb_substr($userName, 0, 1) }}
                                    @endif
                                @endif
                            </div>
                            <div class="svc-msg-body">
                                @if ($msg->msg_type === 'order')
                                    <div class="svc-order-msg">
                                        <div class="t">订单信息</div>
                                        <div class="c">{!! nl2br(e($msg->content)) !!}</div>
                                    </div>
                                @elseif (!empty($msg->voice_url))
                                    <div class="svc-bubble svc-bubble-voice">
                                        <audio controls preload="none" src="{{ $msg->voice_url }}"></audio>
                                        <span class="svc-voice-dur">{{ max(1, (int)($msg->voice_sec ?? 1)) }}″</span>
                                    </div>
                                @else
                                    <div class="svc-bubble">{!! nl2br(e($msg->content)) !!}</div>
                                @endif
                                <div class="svc-msg-time">{{ $dt->format('H:i') }}</div>
                            </div>
                        </div>
                    @empty
                        <div class="svc-chat-empty">
                            <div class="svc-empty-mark">暂无</div>
                            <div>还没有聊天记录</div>
                            <div style="font-size:11px;">可以直接回复，或者点下面「发送订单信息」把订单卡片发给用户</div>
                        </div>
                    @endforelse
                </div>

                <div class="svc-composer">
                    <div class="svc-quick">
                        @if ($order)
                            <form method="post" action="/admin/service/reply">
                                @csrf
                                <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                                <input type="hidden" name="msg_type" value="order">
                                <button type="submit">发送订单信息</button>
                            </form>
                        @endif
                        <form method="post" action="/admin/service/reply">
                            @csrf
                            <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                            <input type="hidden" name="content" value="您好，已经收到您的问题，正在为您核实处理，请稍等。">
                            <button type="submit">正在为您核实</button>
                        </form>
                        <form method="post" action="/admin/service/reply">
                            @csrf
                            <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                            <input type="hidden" name="content" value="已经为您安排发货，物流单号会同步在订单里，请留意查收。">
                            <button type="submit">已安排发货</button>
                        </form>
                    </div>
                    <form method="post" action="/admin/service/reply" class="svc-inputrow">
                        @csrf
                        <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                        <textarea name="content" placeholder="输入回复内容…（Ctrl + Enter 发送）" required></textarea>
                        <button class="svc-send" type="submit">发送</button>
                    </form>
                    <div class="svc-hint">回复会实时出现在用户 APP 的对应会话里，同时给用户发一条站内通知。</div>
                </div>
            @else
                <div class="svc-chat-empty">
                    <div class="svc-empty-mark">待选</div>
                    <div>从左侧选择一个会话开始回复</div>
                    <div style="font-size:11px;">每条订单会话相互隔离，用户点订单进入哪条会话，这里就只看到哪条</div>
                </div>
            @endif
        </section>

        <aside class="svc-side">
            <div class="svc-side-scroll">
                @if ($order)
                    <div class="svc-block">
                        <div class="svc-block-head">订单信息 <span class="svc-tag">订单号隔离</span></div>
                        <div class="svc-kv"><b>订单号</b><span class="mono">{{ $order->order_no }}</span></div>
                        <div class="svc-kv"><b>商品</b><span>{{ $order->goods_name }} ×{{ $order->quantity }}</span></div>
                        <div class="svc-kv"><b>状态</b><span>{{ ['待发货','已发货','已完成','已取消'][(int)$order->status] ?? '待发货' }}</span></div>
                        <div class="svc-kv"><b>快递</b><span>{{ $order->express_company ?: '快递' }} {{ $order->tracking_no ?: '待发货' }}</span></div>
                        <div class="svc-kv"><b>金额</b><span>{{ (int)$order->amount }} 回生点</span></div>
                        <div class="svc-kv"><b>收货人</b><span>{{ $order->contact }}</span></div>
                        <div class="svc-kv"><b>地址</b><span>{{ $order->address }}</span></div>
                        <a class="svc-link-btn" href="/admin/orders?keyword={{ urlencode($order->order_no) }}">到订单管理处理 →</a>
                    </div>
                @elseif ($chatSession)
                    <div class="svc-block">
                        <div class="svc-block-head">会话信息</div>
                        <div class="svc-empty-block">这是用户的「总对话」，不关联具体订单。订单相关的问题会让用户从订单页进入独立会话。</div>
                    </div>
                @endif

                @if ($chatUser)
                    <div class="svc-block">
                        <div class="svc-block-head">用户信息</div>
                        <div class="svc-kv"><b>昵称</b><span>{{ $chatUser->nickname ?: '-' }}</span></div>
                        <div class="svc-kv"><b>账号</b><span>{{ $chatUser->username }}</span></div>
                        <div class="svc-kv"><b>回生点</b><span>{{ (int)$chatUser->coin }}</span></div>
                        <div class="svc-kv"><b>注册</b><span>{{ $chatUser->created_at }}</span></div>
                        @if ($canUsers)
                        <a class="svc-link-btn" href="/admin/users/{{ $chatUser->id }}">查看用户资料 →</a>
                        @endif
                    </div>
                @endif

                <div class="svc-block">
                    @php $curAgentId = $chatSession ? (int)$chatServiceId : (int)$serviceId; @endphp
                    <div class="svc-block-head">接待客服
                        <span class="svc-tag">{{ $chatSession ? '只改本会话' : '默认接待' }}</span>
                    </div>
                    @forelse ($accounts as $acc)
                        <div class="svc-account">
                            <span>{{ $acc->nickname ?: $acc->username }}</span>
                            @if ((int)$acc->id === $curAgentId)
                                <span class="cur">{{ $chatSession ? '本会话接待' : '默认接待' }}</span>
                            @else
                                <form method="post" action="/admin/service/account" style="margin-left:auto;">
                                    @csrf
                                    <input type="hidden" name="service_user_id" value="{{ $acc->id }}">
                                    @if ($chatSession)
                                        <input type="hidden" name="session_id" value="{{ $chatSession->id }}">
                                    @endif
                                    <button class="svc-mini" type="submit">{{ $chatSession ? '接待本会话' : '设为默认' }}</button>
                                </form>
                            @endif
                            @if ($canUsers && count($accounts) > 1)
                                <form method="post" action="/admin/service/accounts/{{ $acc->id }}/delete"
                                      class="{{ (int)$acc->id === $curAgentId ? 'svc-mini' : '' }}"
                                      onsubmit="return confirm('把该账号移出客服列表？用户仍会保留。');"
                                      style="{{ (int)$acc->id === $curAgentId ? 'margin-left:auto;' : '' }}">
                                    @csrf
                                    <button class="svc-mini danger" type="submit">移除</button>
                                </form>
                            @endif
                        </div>
                    @empty
                        <div class="svc-empty-block">还没有客服账号，去「客服列表」新增一个。</div>
                    @endforelse
                    @if ($canUsers)
                    <a class="svc-link-btn" href="/admin/service/accounts">+ 管理客服账号 / 客服列表</a>
                    @endif
                    <div class="svc-side-note">打开某条会话时，「接待本会话」只改这一条会话的接待客服并给这位用户发一条交接提示；在会话列表页切换时改的是默认接待，只对之后新进来的会话生效。被切换到的客服会一直留在列表里，随时能切回。</div>
                </div>
            </div>
        </aside>
    </div>

    <script>
        (function () {
            var params = new URLSearchParams(window.location.search);
            // 手机端进入工作台先看会话列表，PC 端保持自动打开最近一条会话
            if (!params.has('session') && !params.has('view') && window.innerWidth <= 900) {
                params.set('view', 'list');
                window.location.replace(window.location.pathname + '?' + params.toString());
                return;
            }
            var box = document.getElementById('svcMsgs');
            if (box) { box.scrollTop = box.scrollHeight; }

            // 每 3 秒拉一次：有会话时追加新消息，列表页更新未读小红点
            var sessionId = box ? box.getAttribute('data-session') : '';
            var agentEl = document.getElementById('svcAgent');
            var lastId = 0;
            var lastDay = '';
            if (box) {
                box.querySelectorAll('.svc-msg[data-id]').forEach(function (el) {
                    lastId = Math.max(lastId, parseInt(el.getAttribute('data-id'), 10) || 0);
                });
                var days = box.querySelectorAll('.svc-day[data-day]');
                if (days.length) { lastDay = days[days.length - 1].getAttribute('data-day'); }
            }

            function nearBottom() {
                return !box || box.scrollHeight - box.scrollTop - box.clientHeight < 100;
            }
            function hintNewSession() {
                if (document.getElementById('svcNewHint')) { return; }
                var list = document.querySelector('.svc-items');
                if (!list) { return; }
                var hint = document.createElement('a');
                hint.id = 'svcNewHint';
                hint.href = window.location.href;
                hint.textContent = '有新会话，点击刷新';
                hint.style.cssText = 'display:block;margin:8px 12px;padding:7px 10px;border-radius:8px;background:#eef4ff;color:#1d4ed8;font-size:12px;font-weight:700;text-align:center;';
                list.parentNode.insertBefore(hint, list);
            }
                function paintUnread(map) {
                    Object.keys(map).forEach(function (id) {
                        var item = document.querySelector('.svc-item[data-session="' + id + '"]');
                        if (!item) { return; }
                        var badge = item.querySelector('.svc-unread');
                        var n = parseInt(map[id], 10) || 0;
                        if (n > 0) {
                            if (!badge) {
                                badge = document.createElement('span');
                                badge.className = 'svc-unread';
                                badge.style.alignSelf = 'center';
                                item.appendChild(badge);
                            }
                            badge.textContent = n > 99 ? '99+' : String(n);
                        } else if (badge) {
                            badge.parentNode.removeChild(badge);
                        }
                    });
                }
            function tick() {
                if (document.hidden) { return; }
                fetch('/admin/service/feed?session=' + encodeURIComponent(sessionId) + '&after_id=' + lastId, {
                    headers: { 'Accept': 'application/json' },
                    credentials: 'same-origin'
                }).then(function (r) { return r.json(); }).then(function (d) {
                    if (!d || !d.ok) { return; }
                    if (d.unread) {
                        paintUnread(d.unread);
                        if (!box) {
                            // 列表页：出现了页面上还没有的会话，提示刷新
                            var missing = Object.keys(d.unread).some(function (id) {
                                return !document.querySelector('.svc-item[data-session="' + id + '"]');
                            });
                            if (missing) { hintNewSession(); }
                        }
                    }
                    if (d.agent_name && agentEl) { agentEl.textContent = '当前接待 ' + d.agent_name; }
                    if (!box || !d.items || !d.items.length) { return; }
                    var stick = nearBottom();
                    d.items.forEach(function (it) {
                        if (it.day !== lastDay) {
                            var day = document.createElement('div');
                            day.className = 'svc-day';
                            day.setAttribute('data-day', it.day);
                            day.textContent = it.day_label;
                            box.appendChild(day);
                            lastDay = it.day;
                        }
                        var tmp = document.createElement('div');
                        tmp.innerHTML = it.html;
                        if (tmp.firstElementChild) { box.appendChild(tmp.firstElementChild); }
                        lastId = Math.max(lastId, it.id);
                    });
                    if (stick) { box.scrollTop = box.scrollHeight; }
                }).catch(function () {});
            }
            setInterval(tick, 3000);
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden) { tick(); }
            });
            document.querySelectorAll('.svc-inputrow textarea').forEach(function (ta) {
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
