# 支付与余额体系说明

> 作者：Rain（独立开发者）
> 适用范围：Echox 源码社区（APP / Web / PHP 接口 / Laravel 后台）
> 最后更新：2026-12-14

---

## 1. 这次加了什么

| 能力 | 位置 | 说明 |
| --- | --- | --- |
| 易支付接入 | `backend/server/api/pay.php` | 彩虹易支付标准接口，纯 MD5 签名，无 SDK |
| 渠道下发 | `GET /api/pay/channels`、`GET /api/recharge` | 后端决定可选项，可能只有一条 |
| 现金余额 | `users.balance` + `balance_logs` | 与回生点分开记账 |
| 余额兑换回生点 | `POST /api/wallet/exchange` | 1 元 = `recharge_ratio` 点，VIP 有加成 |
| 双币种定价 | `sources.price_currency` / `price_balance` | 发布时可选「回生点」或「余额（元）」 |
| 后台支付设置 | `/admin/pay` | 网关、PID、密钥、渠道、回调地址 |
| 后台渠道探测 | `/admin/pay/probe` | 用 0.01 试单判断网关实际开了哪些渠道 |
| 后台余额管理 | `/admin/users/{id}` | 余额调整 + 余额流水 + 最近充值 |
| 订单全面化 | `/admin/recharge/orders` | 状态/来源/日期/关键字筛选、分页、退款冲正 |

---

## 2. 支付链路

```
① APP 选套餐 → POST /api/recharge/orders
     建单（status=0），网关渠道会返回 pay_url
② APP 打开 pay_url → /api/pay/submit?order_no=..&t=..
     服务端渲染隐藏表单，自动 POST 到 {网关}/submit.php
③ 用户在收银台付款
④ 网关异步 POST /api/pay/notify
     验签 → 核金额 → 幂等入账（唯一可信到账依据）
⑤ 浏览器回跳 /api/pay/return?out_trade_no=..&t=..
     只展示状态，不加钱
⑥ APP 回到前台轮询 /api/pay/status
     拿到 status=1 后刷新余额
```

### 三条硬规则

1. **只有 ④ 能加钱。** 回跳页可以被用户手动改地址访问，不能做任何业务。
2. **④ 必须幂等。** 网关会重复发通知，入账锚点是 `UPDATE ... WHERE id=? AND status=0` 的 `rowCount`。
3. **金额必须比对。** 回调里的 `money` 与订单 `amount` 相差超过 0.009 直接判失败，防止「付 1 分钱回调 100 元订单」。

### 签名

```
ksort(参数) → 去掉 sign/sign_type → 跳过空值
→ k=v&k=v 拼接 → 末尾直接拼商户密钥 → md5 小写
```

密钥**直接拼接**，不是 `&key=`；`money` 要两位小数字符串（`number_format($v, 2, '.', '')`）。

---

## 3. 配置（后台「支付设置」）

| 键 | 含义 | 注意 |
| --- | --- | --- |
| `pay_enabled` | 支付总开关 | 关掉后 APP 退回人工通道 |
| `pay_gateway` | 网关域名 | **只填域名**，写 `/submit.php` 会变成 `submit.php/submit.php` 直接 404 |
| `pay_pid` | 商户 PID | 纯数字 |
| `pay_key` | 商户密钥 | 只存数据库，任何接口都不返回；后台留空表示不修改 |
| `pay_types` | 渠道列表 | 每行 `type|名称|说明`，APP 按此渲染 |
| `pay_public_base` | 公网根地址 | 回调必须公网可达，测试期用 Cloudflare 隧道域名 |
| `pay_expire_minutes` | 订单超时 | 超时自动关单，避免挂单被迟到的回调激活 |

> 密钥不写进仓库里的任何 SQL / 文档，只存在于数据库。换环境时在后台重新粘贴一次。

---

## 4. 渠道为什么要「探测」

易支付没有「查询商户可用渠道」的接口：`api.php` 只认 `act=order`，其它 act 一律返回「操作类型错误」。

所以后台的「探测并写回可用渠道」是这么做的：对 `alipay / wxpay / qqpay / bank` 各发一笔 **0.01 元签名试单**：

- 返回 `302`（跳收银台）→ 该渠道已开通；
- 返回 `未配置该支付方式的通道` / `支付方式不支持` → 未开通，剔除；
- 超时或异常 → 记为请求失败，不改配置。

探测会在网关留下 0.01 的待支付订单，不付款会自行过期。**只在商户后台改过通道后点一次即可**，不要挂轮询。

### 当前实测（2026-12-14）

| 渠道 | 结果 |
| --- | --- |
| alipay | 已开通（302 跳收银台） |
| wxpay | 未配置该支付方式的通道 |
| qqpay | 未配置该支付方式的通道 |
| bank | 支付方式不支持 |

因此 `pay_types` 目前只有支付宝一条，APP 会自动选中，不显示多余选项。

---

## 5. 余额与回生点

两套账，互不覆盖：

| 账户 | 字段 | 流水表 | 来源 | 用途 |
| --- | --- | --- | --- | --- |
| 现金余额 | `users.balance`（DECIMAL） | `balance_logs` | 余额充值、后台调整 | 购买按余额定价的内容 |
| 回生点 | `users.coin`（INT） | `coin_logs` | 签到、充值、兑换、打赏 | 购买按回生点定价的内容、商城兑换 |

### 充值到账类型

`recharge_packages.credit_type` 决定套餐给什么：

- `coin`：按套餐 `coin + bonus` 发回生点，VIP 每级加赠 1%（最高 9%）；
- `balance`：按套餐售价 1:1 发余额，**不加赠**（现金不打折）。

自定义金额时由 `credit_type` 参数决定，规则同上。

### 兑换

`POST /api/wallet/exchange { amount }`

- 扣余额、加回生点，两步在同一个事务里，`SELECT ... FOR UPDATE` 锁用户行；
- 点数 = `floor(金额 × recharge_ratio)`，再叠加 VIP 加赠百分比；
- 写两条流水（余额 -、回生点 +）并发站内通知；
- 最低兑换额由 `wallet_exchange_min` 控制。

### 购买

`POST /api/sources/{id}/buy` 按 `sources.price_currency` 分支：

- `coin`：VIP 折扣生效，扣回生点；
- `balance`：现金不参与 VIP 折扣，扣余额；
- 两条路径都在事务内锁用户行，订单写 `source_orders.price_currency / price_balance`。

---

## 6. Web 版为什么没有支付

网页版是公网单文件（`backend/web.html`），任何人下载后都能读代码。所以支付入口只保留界面：

- `app/src/pay.ts`：原生实现（打开收银台、查单、重建收银台）；
- `app/src/pay.web.ts`：Web 替身，所有方法直接抛 `WEB_PAY_DISABLED`，**不引用请求层、不拼收银台地址**；
- Metro 在 web 平台按 `.web.ts` 优先解析，因此 web 产物里根本没有支付端点。

构建脚本还有一道闸（`scripts/web-single.mjs`）：产物里一旦出现 `/pay/submit`、`/pay/notify`、`submit.php`、`trade_status` 等字面量，先剔除再复查，复查不过直接中断构建。

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-web.ps1
```

构建输出会打印三段体积（应用代码 / 加载壳 / gzip）。当前产物 8.0 MB，gzip 后 3.2 MB（省 60%），同时生成 `backend/web.html.gz` 供 nginx `gzip_static` 直接命中。

> 注意：`web.html` 是构建产物，不入库。改完 APP 代码必须重新构建再上传。

---

## 7. 回调部署要点

1. **必须公网可达。** 网关从它自己的服务器发起请求，`127.0.0.1`、局域网 IP 一定失败。
2. **Cloudflare 要放行。** 关掉 Bot Fight Mode，或给 `/api/pay/notify` 加 WAF 例外，否则回调 403、用户付了钱不到账。
3. **自检命令**（在自己电脑执行）：

```bash
curl -i -X POST https://你的域名/api/pay/notify -d "test=1"
```

期望 `200` + 正文 `fail`（验签失败是正常的，说明链路通了）；超时或 403 都是没通。

4. **测试期隧道**：`scripts/start-tunnel.ps1` 启动 Cloudflare 快速隧道，域名形如
   `https://xxxx.trycloudflare.com`，**每次重启都会变**，变了要同步改 `pay_public_base`。

---

## 8. 接口变更

### 新增

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/pay/channels` | 否 | 下发可用渠道 |
| GET | `/api/pay/submit` | 否（带令牌） | 收银台中转页 |
| POST/GET | `/api/pay/notify` | 否（验签） | 异步回调，返回纯文本 success/fail |
| GET | `/api/pay/return` | 否（带令牌） | 同步回跳展示页 |
| GET | `/api/pay/status` | 是 | 轮询单笔订单状态 |
| POST | `/api/pay/rebuild` | 是 | 待支付订单重新取收银台地址 |
| GET | `/api/wallet` | 是 | 余额、回生点、兑换配置、双份流水 |
| POST | `/api/wallet/exchange` | 是 | 余额兑换回生点 |

### 变更

- `POST /api/recharge/orders` 入参新增 `credit_type`，返回新增 `pay_url`；
- `GET /api/recharge` 返回新增 `pay_enabled`、`pay_expire_minutes`、`exchange_enabled`、`exchange_min`；
- 套餐/订单返回新增 `credit_type`、`balance_amount`、`pay_type`、`trade_no`、`pay_source`、退款字段；
- `POST /api/sources` 入参新增 `price_currency`、`price_balance`；
- `GET /api/sources/{id}` 返回新增 `price_currency`、`price_balance`；
- `POST /api/sources/{id}/buy` 返回新增 `currency`、`balance`；
- 用户对象新增 `balance`（数字）与 `cash`（两位小数字符串）。

### 数据表

```text
users                + balance DECIMAL(10,2)
sources              + price_currency VARCHAR(8) / price_balance DECIMAL(10,2)
recharge_packages    + credit_type VARCHAR(8)
recharge_orders      + credit_type / balance_amount / pay_type / trade_no
                       notify_raw / pay_source / refund_status / refund_at / refund_reason
source_orders        + price_currency / price_balance
balance_logs         新表（余额流水）
```

升级脚本（可重复执行）：

```bash
mysql -h127.0.0.1 -P3307 -uechox -p echox < backend/database/upgrade_20261214_pay.sql
mysql -h127.0.0.1 -P3307 -uechox -p echox < backend/database/upgrade_20261214_wallet.sql
```

---

## 9. 实测记录（2026-12-14）

| 场景 | 结果 |
| --- | --- |
| 合法回调 | 返回 `success`，订单 status=1，余额/回生点到账 |
| 同一回调重发 3 次 | 每次 `success`，只加一次钱 |
| 伪造签名 `sign=0000...` | 返回 `fail`，不加钱 |
| 余额充值 ￥10 → 兑换 ￥2 | 余额 10.00 → 8.00，回生点 +10 |
| 余额定价源码 ￥1.50 | 余额 0 时报「还差 ￥1.50」；充 ￥2 后购买成功，余 ￥0.50，两条流水正确 |
| 公网回调自检 | `200` + `fail`（链路通） |

---

## 10. 已知限制

1. **网关只开了支付宝。** 微信/QQ 当前返回「未配置该支付方式的通道」，需要在易支付商户后台开通后重新探测。
2. **退款只做账务冲正。** 后台「退款冲正」扣回已发的余额/回生点并标记 `status=3`，**实际款项要自己在易支付商户后台退**，网关没有开放退款接口。
3. **网页版不能支付。** 这是刻意设计，Web 只作浏览与预览。
4. **隧道域名会变。** 关机重启后 `pay_public_base` 要重新填，否则回调打不进来。
5. **无异步队列。** 入账在回调请求内同步完成，量大时需要拆队列。
6. **余额不支持提现。** 目前只有充值、消费、兑换三条路径。

---

## 11. 交接清单

- [ ] 易支付商户后台：PID `265710`，确认「用户密钥」与后台支付设置一致
- [ ] 商户后台已开通的渠道与实际 `pay_types` 一致（改过就点一次探测）
- [ ] `pay_public_base` 指向当前可用的公网域名（或隧道域名）
- [ ] 网关后台配置的回调地址 = `{pay_public_base}/api/pay/notify`
- [ ] Cloudflare / WAF 已放行 `/api/pay/notify`
- [ ] 数据库已执行两份升级脚本
- [ ] `backend/storage/logs` 与 `pay-notify.log` 可写

---

## 12. 补充：商品余额定价、兑换比例、品牌开屏（2026-12-14 晚）

### 商品也能用余额买

`goods` 增加 `price_currency`（`coin` / `balance`）与 `price_balance`，后台「商城商品」新增/编辑时可选定价方式：
回生点价格与余额价格两个输入框，填哪个看币种。

`POST /api/goods/{id}/buy` 按币种分支：余额订单写 `orders.price_currency / price_balance / amount_balance`，
`amount` 保持 0（那是回生点字段）。整段在事务里 `FOR UPDATE` 锁用户行，并且库存用
`UPDATE ... WHERE stock >= ?` 条件扣减，避免超卖。

订单列表与详情统一用 `amount_text` 展示（`￥39.90` 或 `150 回生点`），旧订单也能正常显示。

### 兑换比例可单独调

`app_config.wallet_exchange_ratio`：余额 → 回生点的比例，**不复用充值比例**。
后台「充值套餐」页有「充值比例 / 兑换比例 / 余额兑换开关」三项，留空或 0 时退回充值比例。

### 品牌开屏

图标与字标都从 `Echo源码网.jpg` 切出来（PHP GD 一次性脚本，脚本留在 `.cache/make-logo.php`）：

| 文件 | 用途 |
| --- | --- |
| `app/assets/icon.png` | 应用图标 1024 |
| `app/assets/adaptive-icon.png` | Android 自适应前景 1024（白底） |
| `app/assets/splash-icon.png` | 原生启动图 512 |
| `app/assets/logo-mark.png` | 开屏动效里的图标 512 |
| `app/assets/logo-wordmark.png` | 开屏动效里的 EchoX 字标 |

动效：图标从 -150° 旋转归位并放大到 1（900ms），340ms 后字标从右侧 46px 滑入（620ms），
2500ms 后整体淡出 320ms。

- 原生：`app/src/splash.tsx`，改 `SPLASH_TOTAL_MS` 就是改开屏停留时间；
- Web：`scripts/web-loading.html`，对应常量 `MIN_SPLASH_MS`；
- `app/src/splash.web.tsx` 是 Web 替身，避免 logo 图片被打进 web 包。

底部文字「源码社区」是开屏的收尾，不需要可以直接删掉那行 `<Text>` / `<p>`。

## 13. 优惠券、卡包、带附件的通知（2026-12-14 深夜）

### 两套账，两套券

优惠券按币种分家：`coupons.currency` 为 `coin` 的抵回生点，为 `balance` 的抵余额。两者不通用 ——
源码券不能拿去结商城订单，反过来也一样。券的定价口径本来就不同，混用迟早算错账。

`kind` 决定怎么算：`cash` 立减（`value` 记面额），`discount` 折扣（`value` 填 90 就是 9 折）。
另有门槛 `threshold`、发行上限 `total`、每人限领 `per_user`、截止 `expire_at`、
能不能买（`purchasable` + `price` / `price_currency`）。

下单时 `coupon_find_usable()` 校验：归属、未使用、没过期、币种对得上、范围对得上
（`source` / `goods` / `all`）、订单金额过门槛。抵扣额由 `coupon_discount_amount()` 算完再和剩余金额取小，
避免折扣券把订单抵成负数。

### 卡包

用户手里的券在 `user_coupons`。APP「卡包」页两个 Tab：我的券 / 可购买。
我的券按可用、已用、过期分；可购买的券直接下单（余额或回生点付），付完进卡包。
个人主页「卡包」菜单带角标，数字是未使用券张数。

### 通知带附件

`notifications` 新增 `attach_type`（`coin` / `balance` / `coupon` / `text`）、`attach_value`、
`attach_coupon`、`attach_text`、`claimed`、`claim_at`。

点开通知详情看到附件卡片，点「领取」才真正到账。`POST /api/notifications/claim`：
带 `id` 领单条，`id=0` 是一键领取全部。领取在事务里用 `UPDATE ... WHERE claimed = 0` 抢行，
并发点两次也只到账一次。

后台「通知群发」发给单个、多选（逗号或换行分隔用户 ID）或全体，附件四选一。
全体按 500 行一批插入，单次上限 5000 人。

### 开屏 2.5 秒

`SPLASH_TOTAL_MS = 2500`（`app/src/splash.tsx`），Web 侧 `MIN_SPLASH_MS` 同步。
上面第 12 节写的 1600ms 已过期。

### 这轮顺手修的

- 用户详情副标题写成 `@section('subtitle', 'ID {{ $user->id }} …')`。Blade 不解析行内字符串里的 `{{ }}`，
  页面上直接把 PHP 源码显示出来了。改成字符串拼接。
- 后台订单列表金额直接输出 `amount`，余额订单显示成 0。改按 `price_currency` 分支取
  `amount` / `amount_balance`，并带上「回生点 × 1 · 券抵 240 点」。
- 充值订单「内容」列同理，余额到账要看 `amount`。
- 订单页残留的 5 处 `style="..."` 换成 `f-sm` / `f-md` / `cell-contact`，样式回到 `admin.css`。

### 实测

| 场景 | 结果 |
| --- | --- |
| 源码券 9 折（30 点） | 25 点，抵扣 3 |
| 商城券 8 折（1200 点） | 960 点，抵扣 240，券 `status=1` |
| 通知领取 | 「领取成功：回生点 +100，优惠券 x1」 |
| web 单文件 | 8.55 MB，gzip 3.66 MB |

`pay/submit`、`pay/notify`、`submit.php`、`pay/status`、`pay/return` 在产物里各 0 处。

## 14. 角色、活动中心与图文通知（2026-12-15）

### 账户身份

`users.role`：`user` / `admin` / `super`。站里第一个注册的账号写成 `super`，之后只有超管能改别人的身份。
`admin_users.user_id` 把后台账号绑回 APP 账户，这样管理员不用再记一套后台密码。

后台侧：
- 权限组 permissions 为 `*` 的算超管。支付设置、更新与镜像、管理员与权限组、版本发布、操作日志
  这五个模块只对超管开放 —— 菜单不显示，直接敲 URL 也会 403（`AdminAuth::SUPER_ONLY`）。
- 普通管理员动不了超管账户：改资料、加减回生点/余额、封禁、重置密码都被拦；超管账号不能删。
- APP 里 VIP 旁边多一枚身份徽标：管理员金色、超管红色。

### APP 内置后台

个人页对管理员/超管显示「管理后台」，用 `react-native-webview` 打开，不再跳外部浏览器。
进之前先调 `POST /api/admin/sso` 拿一张 5 分钟、一次性的票据，
后台 `GET /admin/sso?token=` 兑换成会话；票据在事务外抢行 `used=0 → 1`，重放无效。
后台地址存在 `app_config.admin_url`，首次访问后台时会自动记下当前域名，也能在「更新与镜像」里改。

### 活动中心

首页快捷入口的「下载记录」换成了「活动」。活动四种形态：

| kind | 形态 | 说明 |
| --- | --- | --- |
| post | 图文活动 | 正文 + 配图，跟帖子一样看 |
| wheel | 大转盘 | 奖品围成一圈，停在中奖的那格 |
| egg | 砸金蛋 | 九宫格，砸中哪个都一样，结果由服务端定 |
| lotto | 抽签 | 签筒，本质同抽奖 |

后三种共用 `activity_prizes`（权重 + 库存）和 `POST /api/activities/{id}/draw`：
抽奖在事务里判次数、扣回生点、选奖品、发奖，权重越大越容易中，库存 -1 不限。
前端传什么 index 都不参与判定，服务端返回中奖位置让动画停过去。
后台「活动中心」可以建活动、配奖品、看最近中奖记录；封面和配图都能直接上传（配图最多 9 张），
创建后还能点「编辑活动详情」改副标题、正文、配图、次数和时间。

### 通知支持图片

`notifications.images` 存 JSON 数组，图片落在 `storage/uploads/notices/`，跟 APP 上传同一个目录。
后台群发表单多了配图上传（最多 6 张）；APP 列表显示缩略图，详情页按原图比例铺开。

### 这轮踩到的坑

- `balance_change()` 内部自己 `beginTransaction()`，在抽奖事务里调用会抛「已有活动事务」，
  异常被 catch 吞掉，奖品直接没入账。改成外层有事务就跟着走，不再嵌套 begin。
- `php artisan serve` 在重启后的机器上起不来（`Failed to listen`），改用
  `cd public && php -S 127.0.0.1:8091 ../vendor/.../server.php`，注意必须在 public 目录下跑，
  否则内置服务器的工作目录不对，路由脚本找不到 `index.php`。
- 走隧道时 Laravel 只看到 http，登录后 302 会跳回 http。`AppServiceProvider` 里按
  `X-Forwarded-Proto` / `CF-Visitor` 强制 https。
- 通知详情原来是弹窗，异步拉详情回来时如果你已经点了「查看关联内容」，
  `setDetail` 又把弹窗顶出来。现在详情是独立页 `NoticeDetail`，请求不再回写列表页状态。

