@extends('admin.layout')

@section('title', '更新与镜像')
@section('subtitle', '控制 APP 更新提示与国内加速下载线路')

@section('content')
    <div class="detail-grid">
        <form method="post" action="/admin/settings">
            @csrf
            <div class="card">
                <div class="card-head"><h2>更新配置</h2></div>
                <label class="check" style="margin-bottom:14px;">
                    <input type="checkbox" name="update_enabled" value="1" @checked($config['update_enabled'] === '1')>
                    开启 APP 更新提示
                </label>
                <div class="form-row">
                    <div class="field">
                        <label>最新版本号（数字）</label>
                        <input type="number" name="update_version_code" value="{{ $config['update_version_code'] }}" min="1">
                    </div>
                    <div class="field">
                        <label>最新版本名称</label>
                        <input type="text" name="update_version_name" value="{{ $config['update_version_name'] }}">
                    </div>
                </div>
                <div class="field">
                    <label>更新说明</label>
                    <textarea name="update_notes">{{ $config['update_notes'] }}</textarea>
                </div>
                <div class="field">
                    <label>APK 下载地址</label>
                    <input type="text" name="update_apk_url" value="{{ $config['update_apk_url'] }}" placeholder="https://github.com/.../app-release.apk">
                </div>
                <label class="check" style="margin-bottom:16px;">
                    <input type="checkbox" name="update_force" value="1" @checked($config['update_force'] === '1')>
                    强制更新
                </label>
                <div class="field">
                    <label>GitHub 仓库（APP 会优先读取这里的 Releases）</label>
                    <input type="text" name="update_github_repo" value="{{ $config['update_github_repo'] }}" placeholder="owner/repo">
                </div>
                <div class="field">
                    <label>协议版本（只有修改这里才会让用户重新确认协议）</label>
                    <input type="text" name="agreement_version" value="{{ $config['agreement_version'] }}" placeholder="1">
                    <div class="hint">修改协议内容后把版本号 +1，APP 下次启动会重新弹出协议页；APP 升级或普通重装不会重复弹出</div>
                </div>
                <p class="muted" style="line-height:1.7;">
                    APP 启动时优先检测 GitHub 最新 Release（tag 形如 v1.1.0，附件为 APK），
                    检测不到或新版本低于这里配置的版本时，再使用上面的后台更新配置。
                </p>

                <div class="section-title">加速镜像</div>
                <label class="check" style="margin-bottom:10px;">
                    <input type="checkbox" name="mirror_enabled" value="1" @checked($config['mirror_enabled'] === '1')>
                    在更新弹窗中展示镜像线路
                </label>
                <div class="field">
                    <label>镜像前缀（每行一个，用户也可以自己添加）</label>
                    <textarea name="mirror_urls" style="min-height:110px;" placeholder="https://ghproxy.net/">{{ $mirrorText }}</textarea>
                </div>
                <p class="muted" style="line-height:1.7;">
                    镜像只是给下载地址加前缀，例如 https://ghproxy.net/ + https://github.com/xxx/app.apk。
                    留空则只显示直连。
                </p>
                <div class="section-title">自动发布回调</div>
                <div class="field">
                    <label>发布密钥（GitHub Actions 构建完成后自动同步版本时使用）</label>
                    <input type="text" name="release_hook_token" value="{{ $config['release_hook_token'] }}" placeholder="留空则关闭自动同步">
                </div>
                <p class="muted" style="line-height:1.7;margin-bottom:16px;">
                    在仓库 Secrets 里配置 ECHOX_API_BASE（你的接口域名）和 ECHOX_RELEASE_TOKEN（与这里一致），
                    推送代码构建成功后会自动把新版本写入这里，APP 下次启动即可收到更新提示。
                </p>
                <button class="btn" type="submit">保存设置</button>
            </div>

            <div class="card">
                <div class="card-head">
                    <h2>接口服务</h2>
                    <span class="hint">头像与源码封面的图片来源</span>
                </div>
                <div class="field">
                    <label>接口地址</label>
                    <input type="text" name="api_base" value="{{ $config['api_base'] }}" placeholder="https://api.example.com">
                </div>
                <p class="muted" style="line-height:1.7;margin-bottom:16px;">
                    用于后台显示用户头像与源码封面，留空则回退到 ECHOX_API_BASE 或默认 http://127.0.0.1:8090。
                </p>
                <button class="btn" type="submit">保存接口地址</button>
            </div>

            <div class="card">
                <div class="card-head">
                    <h2>客服设置</h2>
                    <span class="hint">APP 订单详情与「联系客服」页面展示</span>
                </div>
                <div class="form-row">
                    <div class="field">
                        <label>客服名称</label>
                        <input type="text" name="service_title" value="{{ $config['service_title'] }}" placeholder="Echox 官方客服">
                    </div>
                    <div class="field">
                        <label>服务时间</label>
                        <input type="text" name="service_hours" value="{{ $config['service_hours'] }}" placeholder="每天 9:00 - 22:00">
                    </div>
                </div>
                <div class="field">
                    <label>客服说明</label>
                    <textarea name="service_desc" style="min-height:70px;">{{ $config['service_desc'] }}</textarea>
                </div>
                <div class="form-row">
                    <div class="field">
                        <label>客服 QQ</label>
                        <input type="text" name="service_qq" value="{{ $config['service_qq'] }}" placeholder="例如 123456789">
                    </div>
                    <div class="field">
                        <label>客服微信</label>
                        <input type="text" name="service_wechat" value="{{ $config['service_wechat'] }}" placeholder="例如 echox-service">
                    </div>
                </div>
                <div class="field">
                    <label>客服链接（可选，填写后 APP 优先打开）</label>
                    <input type="text" name="service_link" value="{{ $config['service_link'] }}" placeholder="https://...">
                </div>
                <div class="field">
                    <label>客服账号 ID（APP 在线客服用它收发私信）</label>
                    <input type="text" name="service_user_id" value="{{ $config['service_user_id'] }}" placeholder="例如 5">
                    <div class="hint">也可以在「客服工作台」直接选择账号</div>
                </div>
                <div class="field">
                    <label>选择订单页提示语</label>
                    <input type="text" name="service_notice" value="{{ $config['service_notice'] }}" placeholder="请选择需要咨询的订单，客服会按订单号为你处理">
                </div>
                <button class="btn" type="submit">保存全部设置</button>
            </div>

            <div class="card">
                <div class="card-head"><h2>源码交易抽成</h2><span class="hint">不开启则买家付多少、作者到账多少</span></div>
                <div class="field">
                    <label>平台抽成</label>
                    <label style="display:flex;align-items:center;gap:8px;">
                        <input type="checkbox" name="source_commission_enabled" value="1" @checked($config['source_commission_enabled'] === '1')>
                        <span>开启后每笔源码交易按比例抽成，抽成部分进平台，不进任何用户余额</span>
                    </label>
                </div>
                <div class="field">
                    <label>抽成比例（%）</label>
                    <input type="number" name="source_commission_percent" value="{{ $config['source_commission_percent'] }}" min="0" max="100" style="width:120px;">
                    <div class="hint">回生点成交和余额成交都按这个比例抽：如 10 表示 100 回生点成交作者到账 90、￥100 余额成交作者到账 ￥90，抽成部分不进任何用户；填 0 或关闭开关都不抽（已勾选但比例是 0 也等于不抽）</div>
                </div>
            </div>

            <div class="card">
                <div class="card-head"><h2>邀请奖励与签到奖励</h2><span class="hint">改完保存后 APP 和网页端下一次打开就按新值算</span></div>
                <div class="field">
                    <label>邀请奖励</label>
                    <label class="check">
                        <input type="checkbox" name="invite_enabled" value="1" @checked($config['invite_enabled'] === '1')>
                        <span>开启后好友注册填邀请码，邀请人和新用户双方都得回生点</span>
                    </label>
                </div>
                <div class="form-row">
                    <div class="field">
                        <label>邀请人奖励（回生点）</label>
                        <input type="number" name="invite_reward_inviter" value="{{ $config['invite_reward_inviter'] }}" min="0">
                        <div class="hint">每成功邀请 1 位好友注册，邀请人得到的回生点</div>
                    </div>
                    <div class="field">
                        <label>被邀请人奖励（回生点）</label>
                        <input type="number" name="invite_reward_invitee" value="{{ $config['invite_reward_invitee'] }}" min="0">
                        <div class="hint">新用户填邀请码注册时额外得到的回生点（在注册送的 100 点之外）</div>
                    </div>
                </div>
                <div class="form-row">
                    <div class="field">
                        <label>每日签到基础回生点</label>
                        <input type="number" name="signin_base" value="{{ $config['signin_base'] }}" min="0">
                        <div class="hint">每天签到保底得到的回生点；连续天数越多还会加（最多 +10），VIP 另有加成</div>
                    </div>
                    <div class="field">
                        <label>连签周期（天）</label>
                        <input type="number" name="signin_week_days" value="{{ $config['signin_week_days'] }}" min="2" max="30">
                        <div class="hint">「我的」页签到格显示的天数，连续签满这个周期发额外奖励</div>
                    </div>
                    <div class="field">
                        <label>连签周期额外奖励（回生点）</label>
                        <input type="number" name="signin_week_bonus" value="{{ $config['signin_week_bonus'] }}" min="0">
                        <div class="hint">连续签满一个周期额外加的回生点，填 0 表示没有额外奖励</div>
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-head"><h2>快递物流查询</h2><span class="hint">阿里云云市场「全球快递物流查询」</span></div>
                <div class="field">
                    <label>开启快递查询</label>
                    <label style="display:flex;align-items:center;gap:8px;">
                        <input type="checkbox" name="express_enabled" value="1" @checked($config['express_enabled'] === '1')>
                        <span>开启后 APP 订单详情与「快递查询」可以查物流</span>
                    </label>
                </div>
                <div class="field">
                    <label>AppCode（只存在数据库，不下发到客户端）</label>
                    <input type="text" name="express_appcode" value="{{ $config['express_appcode'] }}" placeholder="云市场控制台复制的 AppCode">
                    <div class="hint">试用套餐只有 100 次/月，订单查询结果会缓存 30 分钟，重复点同一单不扣次数</div>
                </div>
                <div class="form-row">
                    <div class="field f-xl">
                        <label>默认发货地（地图轨迹的出发地，省市区）</label>
                        <input type="text" name="express_from" value="{{ $config['express_from'] }}" placeholder="例如 浙江省金华市义乌市">
                    </div>
                    <div class="field f-md">
                        <label>默认物流服务</label>
                        <select name="express_prefer">
                            <option value="auto" @selected($config['express_prefer'] === 'auto')>自动（先文字查询，地图另点）</option>
                            <option value="map" @selected($config['express_prefer'] === 'map')>优先地图轨迹</option>
                            <option value="alt" @selected($config['express_prefer'] === 'alt')>优先备用查询</option>
                        </select>
                    </div>
                </div>
                <div class="form-block-title" style="margin-top:6px;">已开通的物流服务与额度</div>
                <table>
                    <thead><tr><th>服务</th><th>已用</th><th>总额度</th><th>剩余</th></tr></thead>
                    <tbody>
                    @foreach ($expressServices as $svc)
                        <tr>
                            <td>{{ $svc['name'] }}</td>
                            <td>{{ $svc['used'] }}</td>
                            <td><input type="number" name="express_quota_{{ $svc['key'] }}" value="{{ $svc['quota'] }}" min="0" style="width:96px;"></td>
                            <td>{{ max(0, $svc['quota'] - $svc['used']) }}</td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
                <div class="hint">已用次数是本项目实际调用上游的次数（缓存命中不计数），方便对照云市场控制台的剩余用量</div>
            </div>
            <div class="card">
                <div class="card-head"><h2>语音识别（语音转文字）</h2><span class="hint">没有系统语音服务的手机改用服务端转写</span></div>
                <div class="field">
                    <label>识别引擎</label>
                    <select name="asr_engine">
                        <option value="local" @selected($config['asr_engine'] === 'local')>本地 Whisper（服务器自建，免 Key）</option>
                        <option value="openai" @selected($config['asr_engine'] === 'openai')>OpenAI 兼容接口（OpenAI / Groq / 硅基流动等）</option>
                        <option value="tencent" @selected($config['asr_engine'] === 'tencent')>腾讯云一句话识别</option>
                    </select>
                    <div class="hint">APP 优先用手机系统语音识别；设备没有系统语音服务时会把录音上传到 /api/voice/transcribe 转写。这里决定服务端用哪个引擎</div>
                </div>
                <div class="form-row">
                    <div class="field f-xl">
                        <label>OpenAI 兼容接口地址</label>
                        <input type="text" name="asr_base_url" value="{{ $config['asr_base_url'] }}" placeholder="https://api.openai.com/v1">
                        <div class="hint">硅基流动 https://api.siliconflow.cn/v1（模型 FunAudioLLM/SenseVoiceSmall，免费）；Groq https://api.groq.com/openai/v1（whisper-large-v3-turbo）</div>
                    </div>
                    <div class="field f-md">
                        <label>模型</label>
                        <input type="text" name="asr_model" value="{{ $config['asr_model'] }}" placeholder="whisper-1">
                    </div>
                </div>
                <div class="field">
                    <label>API Key</label>
                    <input type="text" name="asr_api_key" value="{{ $config['asr_api_key'] }}" placeholder="sk-...">
                    <div class="hint">只保存在服务器数据库，不会下发给 APP</div>
                </div>
                <div class="form-row">
                    <div class="field f-xl">
                        <label>腾讯云 SecretId</label>
                        <input type="text" name="asr_tencent_secret_id" value="{{ $config['asr_tencent_secret_id'] }}" placeholder="AKID...">
                    </div>
                    <div class="field f-xl">
                        <label>腾讯云 SecretKey</label>
                        <input type="text" name="asr_tencent_secret_key" value="{{ $config['asr_tencent_secret_key'] }}" placeholder="只在服务器保存，不下发客户端">
                    </div>
                    <div class="field f-sm">
                        <label>地域</label>
                        <input type="text" name="asr_tencent_region" value="{{ $config['asr_tencent_region'] }}" placeholder="ap-shanghai">
                    </div>
                </div>
                <div class="hint">本地 Whisper 默认使用 /opt/echox-rtc/whisper/bin/whisper-cli 与 /opt/echox-rtc/whisper/models/ggml-tiny-q5_1.bin（约 3~4 秒出结果）；更准的 /opt/echox-rtc/whisper/models/ggml-base-q5_1.bin 也装好了，约 8 秒，改下面的模型路径即可切换。</div>
                <div class="field">
                    <label>本地模型路径（留空用默认）</label>
                    <input type="text" name="asr_local_model" value="{{ $config['asr_local_model'] }}" placeholder="/opt/echox-rtc/whisper/models/ggml-tiny-q5_1.bin">
                </div>
            </div>
            <div class="card">
                <div class="card-head"><h2>语音 / 视频通话（LiveKit 自建通道）</h2><span class="hint">APP 私信与群聊里的语音/视频通话</span></div>
                <div class="field">
                    <label>开启通话</label>
                    <label class="check">
                        <input type="checkbox" name="rtc_enabled" value="1" @checked($config['rtc_enabled'] === '1')>
                        <span>开启后 APP 私信页出现语音/视频通话入口（需先填好下面三项）</span>
                    </label>
                </div>
                <div class="field">
                    <label>信令地址（WSS）</label>
                    <input type="text" name="rtc_url" value="{{ $config['rtc_url'] }}" placeholder="wss://app.miyuku.dpdns.org">
                    <div class="hint">LiveKit 客户端连 <code>信令地址/rtc</code>（已由站点 nginx 反代到本机 7880）；媒体流走服务器 103.118.246.19 的 7881/TCP 与 7882/UDP，不经 Cloudflare</div>
                </div>
                <div class="form-row">
                    <div class="field f-xl">
                        <label>LiveKit API Key</label>
                        <input type="text" name="rtc_api_key" value="{{ $config['rtc_api_key'] }}" placeholder="LKA...">
                    </div>
                    <div class="field f-xl">
                        <label>LiveKit API Secret</label>
                        <input type="text" name="rtc_api_secret" value="{{ $config['rtc_api_secret'] }}" placeholder="与 /opt/echox-rtc/livekit.yaml 的 keys 对应">
                    </div>
                </div>
                <div class="hint">与服务器 <code>/opt/echox-rtc/livekit.yaml</code> 里的 <code>keys: &lt;key&gt;: &lt;secret&gt;</code> 保持一致；服务由 <code>systemctl status echox-livekit</code> 管理</div>
            </div>
        </form>

        <div class="card">
            <div class="card-head">
                <h2>数据检查</h2>
                <span class="hint">论坛 / 横幅 / 图片消息等升级表与字段</span>
            </div>
            <p class="muted data-check-desc">
                部署新版本后如果漏跑了 upgrade_*.sql，对应功能会报错。点「检查数据」可以看到哪些表、字段还没装，
                并在页面上直接补装（只执行缺失项对应的升级脚本，不会动已有数据）。
            </p>
            <div class="data-check-actions">
                <a class="btn btn-soft" href="/admin/settings/data-check">检查数据</a>
            </div>
        </div>

        <div class="card">
            <div class="card-head"><h2>部署信息</h2></div>
            <div class="kv"><span>后台目录</span><span class="mono">admin/</span></div>
            <div class="kv"><span>框架</span><span>Laravel {{ app()->version() }}</span></div>
            <div class="kv"><span>PHP</span><span>{{ PHP_VERSION }}</span></div>
            <div class="kv"><span>数据库</span><span>{{ config('database.connections.mysql.database') }}</span></div>
            <div class="kv"><span>运行环境</span><span>{{ app()->environment() }}</span></div>
            <div class="section-title">部署到服务器</div>
            <p class="muted" style="line-height:1.8;">
                1. 把整个 admin 文件夹上传到服务器，网站根目录指向 admin/public；<br>
                2. 修改 admin/.env 里的数据库地址、库名、账号密码，并把 APP_URL 改成你的域名；<br>
                3. 给 storage、bootstrap/cache 目录写权限；<br>
                4. APP 端把接口地址指向你的域名，后台就能直接管理全部数据。
            </p>
            <div class="section-title">安全提示</div>
            <p class="muted" style="line-height:1.8;">
                正式上线前请在「管理员」页面修改默认密码，并保持 APP_DEBUG=false。
            </p>
        </div>
    </div>
@endsection
