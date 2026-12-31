# Echox 源码社区 · 项目交接文档

> 面向接手开发/运维的同学：本文覆盖产品结构、技术栈、本地开发、数据库、接口、APP、Web、后台、发布链路与部署运维。
> 配套文档：[虚拟主机部署方案](./deploy-virtual-host.md)

---

## 1. 项目概览

Echox 源码社区是一个「源码 / APP 安装包分享 + 积分 + 会员 + 商城 + 客服 IM」的社区产品，仓库 `dawgnation1986/echox-quan`，主分支 `main`。

| 端 | 形态 | 技术 | 目录 |
| --- | --- | --- | --- |
| Android APP | 主交付，APK | Expo SDK 54 / React Native 0.81 / React 19 | `app/` |
| Web 版 | 单文件 HTML（约 8 MB） | Expo Web 导出 + 内联打包 | `backend/web.html`（构建产物） |
| 接口服务 | PHP 无框架 API | PHP 8.2 + PDO + 轻量路由 | `backend/server/` |
| 管理后台 | Web 后台 | Laravel 12 + Blade | `backend/admin/` |
| 发布页 | 静态下载页 | 原生 HTML/CSS/JS | `backend/download/` |

当前仓库版本：`app.json` 中 `version=1.1.0`、`versionCode=2`。CI 构建时会临时改成 `1.1.<run_number>`、`versionCode=10100+run_number`，不写回仓库。

---

## 2. 技术栈

| 层 | 选型 |
| --- | --- |
| APP | Expo 54、React Native 0.81、React Navigation 7（Native Stack + Bottom Tabs）、Reanimated 4、AsyncStorage、expo-image / image-picker / document-picker / notifications / intent-launcher / file-system |
| Web | react-native-web、@expo/metro-runtime、Bootstrap 5（仅加载页） |
| 接口 | PHP 8.2、PDO MySQL、自写路由与 JSON 响应、Bearer Token、图形验证码 |
| 后台 | Laravel 12、Blade、Session 登录、权限组（`admin_roles`） |
| 数据库 | MySQL 5.7 / utf8mb4（本地实例端口 3307） |
| CI | GitHub Actions，push `app/**` 自动构建 APK 并发布 Release |
| 内网穿透 | cloudflared 快速隧道（开发调试用） |

---

## 3. 仓库结构

```text
Echox_Quan/
├─ app/                        # Expo APP 与 Web 共用代码
│  ├─ App.tsx                  # 根组件：Provider + 协议门 + 更新门 + 通知监听
│  ├─ index.ts                 # 入口
│  ├─ app.json                 # 应用名、包名、版本、权限、apiPort
│  ├─ metro.config.js          # 开发期把 /api、/uploads 代理到 127.0.0.1:8090
│  └─ src/
│     ├─ api.ts                # 接口封装、地址探测、Token、日志
│     ├─ auth.tsx              # 登录态 Context
│     ├─ theme.ts / themes.ts  # 设计变量与明暗主题
│     ├─ theme-mode.tsx        # 主题 Context
│     ├─ ui.tsx                # Btn / Press / Toast 等基础组件
│     ├─ update.tsx            # 检查更新、镜像、应用内下载与安装
│     ├─ notifications.tsx     # 未读通知监听
│     ├─ keyboard.ts           # 键盘相关工具
│     ├─ utils.ts              # 通用工具
│     ├─ navigation.tsx        # 路由与底部 Tab
│     └─ screens/              # 34 个业务页面
├─ backend/
│  ├─ router.php               # PHP 内置服务器入口（静态文件 + /api）
│  ├─ web.html                 # Web 单文件产物（gitignore）
│  ├─ server/                  # 接口源码
│  │  ├─ index.php             # 路由表
│  │  ├─ bootstrap.php         # 响应、鉴权、上传、配置等公共函数
│  │  ├─ config.php            # 数据库与应用配置
│  │  └─ api/                  # 按模块拆分的接口实现
│  ├─ database/                # schema.sql、upgrade_*.sql、seed.php
│  ├─ storage/                 # uploads/ 与 logs/
│  ├─ download/                # 发布页 index.html + icon.png
│  └─ admin/                   # Laravel 管理后台
├─ scripts/                    # 启动、构建、隧道脚本
├─ docs/                       # 项目文档
├─ .github/workflows/          # Android 发布流水线
├─ .secrets/                   # 本机密钥（gitignore）
└─ .mysql/                     # 本地 MySQL 数据目录（gitignore）
```

`.gitignore` 关键项：`node_modules/`、`app/dist-web/`、`backend/web.html`、`backend/admin/vendor/`、`backend/admin/.env`、`backend/storage/uploads/*`、`.secrets/`、`.mysql/`。

---

## 4. 系统架构

```text
Android APP ─┐
             ├─ HTTP /api/* ─→ PHP API（8090 / 生产站点）─→ MySQL
Web 单文件 ──┘                       ↑
                                     │ 同源 /api（web.html 与接口同一域名）
管理后台（Laravel）──────────────→ MySQL
      │
      └─ 修改 app_config / 审核内容 / 回复客服 / 版本发布

GitHub Actions ──构建 APK──→ GitHub Release
      │                          ↑
      └─ release-hook ──→ API、后台版本配置
```

### 4.1 APP 接口地址解析

`app/src/api.ts` 按优先级探测可用地址：

1. 用户保存的地址（`echox:api_base`）
2. 上次可用地址（`echox:api_base_last_good`）
3. `EXPO_PUBLIC_API_BASE` 环境变量（CI 构建时写入安装包）
4. 网页版当前页面 origin（`webBase()`，仅 Web）
5. Expo 调试主机（`guessBase()`，Metro 8081，由 `metro.config.js` 代理到 8090）
6. 局域网直连（`lanBase()`，`主机:8090`）
7. 兜底 `http://127.0.0.1:8090`

启动时请求 `/api/health`，探测成功的地址会被记住。设置页可手动修改服务器地址。

### 4.2 鉴权与请求约定

- 登录/注册成功后返回 token，客户端存 `echox:token`，请求头 `Authorization: Bearer <token>`。
- token 有效期由 `config.php` 的 `app.token_ttl` 控制（30 天），落在 `tokens` 表。
- 统一响应结构：

```json
{ "success": true, "code": 0, "message": "ok", "data": {} }
```

失败时 `success=false`、`code!=0`，HTTP 状态码按场景返回 400/401/403/404/500。

- 图形验证码：`POST /api/auth/captcha` 返回 `key` 与 base64 图片，注册/登录时携带。
- 上传：文件写入 `backend/storage/uploads/`，URL 映射为 `/uploads/...`；单文件上限由 `config.php` 的 `app.upload_max`（60 MB）与 PHP `upload_max_filesize` 共同决定。

---

## 5. 本地开发

### 5.1 环境依赖

- Windows + PowerShell 5
- Node.js 20（`app/` 使用 npm）
- PHP 8.2：`D:\phpstudy\phpstudy_pro\Extensions\php\php8.2.9nts\php.exe`
- MySQL 5.7：`D:\phpstudy\phpstudy_pro\Extensions\MySQL5.7.26\bin\mysqld.exe`
- Android 构建由 GitHub Actions 完成，本地不要求 Android SDK（真机调试用 Expo Go / 开发包）

### 5.2 启动顺序

```powershell
# 1. 数据库（127.0.0.1:3307，数据目录 .mysql\data）
powershell -ExecutionPolicy Bypass -File scripts\start-mysql.ps1

# 2. PHP 接口（0.0.0.0:8090）
powershell -ExecutionPolicy Bypass -File scripts\start-api.ps1

# 3. APP（固定隧道模式，扫码即可打开）
powershell -ExecutionPolicy Bypass -File scripts\start-app.ps1
# 或普通模式：cd app; npx expo start
```

管理后台本地启动：

```powershell
cd backend\admin
php artisan serve --host=0.0.0.0 --port=8091
```

后台 `.env` 中 `APP_URL=http://127.0.0.1:8091`，登录地址 `http://127.0.0.1:8091/admin/login`。

### 5.3 常用命令

| 目的 | 命令 |
| --- | --- |
| APP 类型检查 | `cd app; npm run typecheck` |
| 种子数据 | `php backend\database\seed.php` |
| 构建 Web 单文件 | `powershell -ExecutionPolicy Bypass -File scripts\build-web.ps1` |
| 仅重新内联 | `node scripts\web-single.mjs` |
| 启动 API 隧道 | `powershell -ExecutionPolicy Bypass -File scripts\start-tunnel.ps1` |
| 同时启动后台隧道 | 同上加 `-Admin`（8091） |

种子账号：`demo / demo123`（`seed.php` 创建，含演示源码、评论、订单等数据）。

### 5.4 本地端口

| 端口 | 服务 |
| --- | --- |
| 3307 | MySQL（项目自带实例） |
| 8081 | Metro（开发时 `/api`、`/uploads` 代理到 8090） |
| 8090 | PHP API + 发布页 + web.html |
| 8091 | Laravel 管理后台 |

---

## 6. 数据库

库名 `echox`，字符集 `utf8mb4`，共 33 张表。

### 6.1 表分组

| 领域 | 表 |
| --- | --- |
| 用户与鉴权 | `users`、`tokens`、`captchas`、`login_days`、`follows` |
| 内容 | `types`、`sources`、`comments`、`comment_likes`、`favorites`、`downloads`、`rewards`、`notes` |
| 社交与消息 | `direct_messages`、`messages`、`message_likes`、`notifications` |
| 交易 | `source_orders`、`orders`、`goods`、`coin_logs`、`recharge_packages`、`recharge_orders`、`addresses` |
| 客服 | `service_sessions`、`service_messages` |
| 站点 | `websites`、`announcements`、`feedbacks` |
| 后台 | `admin_users`、`admin_roles`、`admin_logs` |
| 配置 | `app_config`、`app_releases` |

### 6.2 关键字段

**users**：`username`、`password`（bcrypt）、`nickname`、`avatar`、`bio`、`coin`（回生点）、`heat`（热度）、`vip_level`、`vip_expire`、`sign_streak`、`last_signin`、`status`。

**sources**：发布者 `user_id`、分类 `type_id`、`kind`（`source` 源码 / `app` 安装包）、`title`、`cover`、`screens`、`price`（回生点）、`download_url`、`package_name`、`version`、`tags`、`status`、统计字段。

**source_orders**：源码购买订单，含 `price`、`vip_discount`，支付方式是回生点扣减。

**orders / goods**：商城实物订单与商品，`orders` 含收货信息、物流 `express_company` / `tracking_no`、状态。

**recharge_orders**：充值订单，`status=1` 表示已到账；VIP 成长值只统计已到账金额。**没有接真实支付网关**，由后台手动确认到账。

**service_sessions / service_messages**：客服会话与消息；后台「客服工作台」按会话回复。

**app_config**：键值配置，常用键：

```text
update_enabled / update_version_code / update_version_name / update_notes
update_apk_url / update_force / update_github_repo
mirror_enabled / mirror_urls
release_hook_token
agreement_version
service_title / service_desc / service_hours / service_qq / service_wechat
service_link / service_notice / service_user_id
api_base
```

### 6.3 SQL 与升级

- `schema.sql`：完整安装脚本（50 张表 + 初始配置/类型/角色/充值档/券/论坛节点与横幅），空库只跑它就装完。
- `upgrade_*.sql`：只给已有数据的老站升级用；`upgrade_20261212.sql` 起是通知、配置、客服、VIP、论坛、红包等按日期递增的增量脚本。
- 约定：改表结构要同时改 `schema.sql`（新装）并新增一份 `upgrade_YYYYMMDD_*.sql`（老站升级），再登记到 `schema_manifest.php`；所有升级脚本带存在性判断，可重复执行。
- 全新安装与老站升级流程见 [部署文档](./deploy-virtual-host.md)。

---

## 7. 接口清单

入口 `backend/server/index.php`，所有路径以 `/api` 为前缀（路由内部去掉前缀匹配）。下表省略 `/api` 前缀。

### 7.1 鉴权与系统

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查 |
| GET | `/` | 服务信息 |
| POST | `/auth/captcha` | 获取图形验证码 |
| POST | `/auth/register` | 注册 |
| POST | `/auth/login` | 登录 |
| POST | `/auth/logout` | 退出 |
| GET | `/auth/check` | 校验 token |
| GET | `/app/version` | APP 版本、镜像、协议版本 |
| POST | `/app/release-hook` | CI 发布回调（`X-Release-Token`） |

### 7.2 内容与互动

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/types` | 分类列表 |
| GET | `/announcements` | 公告 |
| GET | `/overview` | 首页聚合数据 |
| GET | `/sources` | 源码/APP 列表（分页、筛选） |
| POST | `/sources` | 发布 |
| GET | `/sources/{id}` | 详情 |
| POST | `/sources/{id}` | 编辑 |
| POST | `/sources/{id}/download` | 记录下载并返回地址 |
| GET/POST | `/sources/{id}/comments` | 评论列表 / 发表 |
| POST | `/sources/{id}/favorite` | 收藏切换 |
| POST | `/sources/{id}/reward` | 打赏 |
| GET | `/sources/{id}/rewards` | 打赏列表 |
| POST | `/sources/{id}/buy` | 购买源码（VIP 折扣） |
| POST | `/comments/{id}/like` | 评论点赞 |

### 7.3 个人中心

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/me` | 当前用户 |
| POST | `/me/update` | 修改资料 |
| POST | `/me/avatar` | 上传头像 |
| POST | `/me/password` | 修改密码 |
| POST | `/me/signin` | 签到（VIP 加成） |
| GET | `/vip` | VIP 成长值、等级、权益 |
| GET | `/me/sources` | 我的发布 |
| GET | `/me/favorites` | 我的收藏 |
| GET | `/me/orders` | 我的订单 |
| GET | `/orders/{id}` | 订单详情 |
| GET | `/me/coin-logs` | 回生点明细 |
| GET | `/me/downloads` | 下载记录 |
| GET | `/purchases` | 已购内容 |
| GET | `/notifications` | 通知列表 |
| GET | `/notifications/unread` | 未读数 |
| POST | `/notifications/read` | 标记已读 |
| POST | `/notifications/clear` | 清空 |

### 7.4 社区与用户

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/users/search` | 搜索用户 |
| GET | `/users/{id}` | 用户主页 |
| GET | `/users/{id}/profile` | 主页聚合 |
| GET | `/users/{id}/follows` | 关注/粉丝 |
| POST | `/users/{id}/follow` / `/unfollow` | 关注 / 取关 |
| GET | `/dm/conversations` | 私信会话 |
| GET | `/dm/{user_id}/messages` | 私信记录 |
| POST | `/dm/{user_id}/messages` | 发私信 |
| GET | `/rank/users` | 用户榜 |
| GET | `/rank/sources` | 内容榜 |
| GET | `/messages` / POST | 留言板 |
| POST | `/messages/{id}/like` | 留言点赞 |
| GET | `/websites` / POST | 站点导航 |
| POST | `/websites/{id}/click` | 点击统计 |
| POST | `/feedback` / GET | 反馈提交 / 我的反馈 |

### 7.5 客服、充值、商城

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/service` | 客服配置 |
| GET | `/service/sessions` | 我的客服会话 |
| POST | `/service/session` | 打开会话 |
| GET | `/service/session/{id}/messages` | 会话消息 |
| POST | `/service/session/{id}/message` | 发送消息 |
| POST | `/service/session/{id}/read` | 标记已读 |
| GET | `/recharge` | 充值配置与套餐 |
| GET/POST | `/recharge/orders` | 充值订单列表 / 创建 |
| GET | `/recharge/orders/{id}` | 订单详情 |
| POST | `/recharge/orders/{id}/cancel` | 取消 |
| GET | `/goods` / `/goods/{id}` | 商品列表 / 详情 |
| POST | `/goods/{id}/buy` | 购买（生成订单） |
| GET/POST | `/addresses` | 收货地址 |
| POST | `/addresses/{id}` / `/default` | 编辑 / 设默认 |

---

## 8. APP 端实现

### 8.1 根组件

`app/App.tsx` 的层级：

```text
SafeAreaProvider
└─ KeyboardProvider
   └─ ThemeProvider
      └─ AuthProvider
         └─ ToastProvider
            └─ AgreementGate      # 协议弹窗，未同意时不渲染主界面
               ├─ AppNavigator    # 路由
               ├─ UpdateGate      # 启动检查更新
               └─ NotificationWatcher  # 未读通知轮询
```

### 8.2 路由

底部三个 Tab：`Home`、`Publish`、`Profile`；其余为 Stack 页面。

页面分组（34 个）：

| 分组 | 页面 |
| --- | --- |
| 登录注册 | `AuthScreens`（Login / Register） |
| 首页与详情 | `HomeScreen`、`SourceDetailScreen`、`RankScreen`、`NotificationsScreen` |
| 发布 | `PublishScreen`、`MySourcesScreen` |
| 个人中心 | `ProfileScreen`、`EditProfileScreen`、`UserProfileScreen`、`SettingsScreen`、`VipScreen`、`CoinScreen`、`RechargeScreen`、`FollowsScreen`、`FavoritesScreen`、`DownloadsScreen`、`PurchasesScreen` |
| 商城交易 | `ShopScreen`、`CheckoutScreen`、`OrdersScreen`、`OrderDetailScreen`、`AddressesScreen`、`AddressEditScreen` |
| 社交与客服 | `ChatScreen`、`ConversationsScreen`、`DMScreen`、`CustomerServiceScreen`、`ServiceSessionsScreen` |
| 其他 | `WebsitesScreen`、`FeedbackScreen`、`LegalScreen`、`AgreementScreen`、`DebugScreen` |

### 8.3 关键业务

**协议版本控制**（`screens/AgreementScreen.tsx`）

- 本地键：`echox:agreed:version`（已同意版本）、`echox:agreement_version`（缓存的云端版本）。
- 启动拉取 `/api/app/version` 的 `agreement_version`，与已同意版本比较；一致则不弹。
- 因此「APP 升级」不会重复弹协议；只有云端协议版本调高、或删除重装（本地存储清空）才会再次弹出。
- 首页与协议正文由 `LegalScreen` / 云端配置提供。

**VIP 成长体系**（`backend/server/api/vip.php` + `screens/VipScreen.tsx`）

- 成长值 = 累计登录 30% + 累计充值 70%，满分 1000。
- 登录满 180 天得 300 分；累计充值满 1000 元得 700 分。
- 等级阈值：`[0, 20, 60, 120, 200, 300, 420, 560, 700, 850]`（下标即等级）。
- 权益：
  - 源码购买折扣：每级 2%，最高 18%；
  - 充值加赠：每级 1%，最高 9%；
  - 每日签到额外回生点：每级 2 点。
- 登录、注册、签到、充值到账时会同步 `users.vip_level`。

**检查更新**（`src/update.tsx`）

- 优先请求后台 `/api/app/version`，再请求 GitHub 最新 Release（`api.github.com/repos/{repo}/releases/latest`）。
- 版本号换算：`1.1.22 → 10122`，与 `versionCode` 取较大值比较。
- GitHub 版本更新时使用 Release 里的 APK 资产；后台可强制更新。
- 加速镜像为**前缀**：实际下载地址 = 镜像前缀 + 原始 APK 地址；内置 `ghproxy.net`、`gh-proxy.com`、`gh.llkk.cc`，支持用户自定义与直连。
- 应用内下载支持断点续传、保存到 Download、调起系统安装器；需 `REQUEST_INSTALL_PACKAGES` 权限。

**其他**

- 签到、打赏、购买、充值都走回生点或订单流程；充值到账由后台确认。
- 客服会话与私信分离：客服走 `service_*`，用户之间走 `direct_messages`。
- 主题支持明暗切换，颜色集中在 `theme.ts` / `themes.ts`。

---

## 9. Web 版（单文件）

### 9.1 构建链路

```text
app/ 源码
  │  npx expo export --platform web --output-dir dist-web
  ▼
app/dist-web/index.html + _expo/static/js/web/index-*.js + assets/*
  │  node scripts/web-single.mjs
  ▼
backend/web.html（约 8 MB，全部内联）
```

`scripts/web-single.mjs` 做的事：

1. 读取 `dist-web/index.html` 与唯一 JS bundle。
2. 把 `assets/` 下 25 个资源（图标、Ionicons 字体、导航图）替换为 base64 data URI。
3. 内联 Bootstrap 5 压缩样式（`scripts/vendor/bootstrap.min.css`）。
4. 插入加载页 `scripts/web-loading.html`（品牌卡片、三阶段进度、20 秒超时提示）。
5. 应用代码不再直接作为可执行脚本，而是存成 `type="text/plain"` 的 `#echox-bundle`；加载页渲染首帧后再注入执行，避免 8 MB 解析期间白屏。
6. 转义代码中出现的 `</script`，防止提前闭合。

### 9.2 接口同源

`api.ts` 的 `webBase()` 在 Web 环境取 `location.origin`，因此 `web.html` 部署在哪个域名，接口就请求该域名的 `/api/*`，不需要额外配置 CORS。

### 9.3 限制

- Web 端不支持 APK 安装、应用内更新、部分原生通知；控制台会出现 expo-notifications 的 Web 警告，属正常。
- 文件选择、图片上传走浏览器能力。
- `web.html` 是构建产物，Git 不跟踪；每次改 APP 代码后需要重新构建并上传。

---

## 10. 管理后台

### 10.1 技术结构

- Laravel 12 + Blade，Session 登录，入口 `backend/admin/public/index.php`。
- 登录地址 `/admin/login`，管理页统一 `/admin/*`，中间件 `AdminAuth`。
- 权限模型：`admin_users.role` → `admin_roles.code`，`admin_roles.permissions` 存模块 key；`AdminAuth::PERMISSION_MAP` 把路径映射到权限（users、sources、categories、comments、announcements、messages、feedbacks、service、goods、orders、recharge、releases、settings、admins、logs）。
- 角色不存在且角色为 `admin` 时按超级管理员放行（兼容未执行权限组 SQL 的旧库）。

### 10.2 功能模块

| 模块 | 路由 | 能力 |
| --- | --- | --- |
| 登录 | `/admin/login` | 账号密码、退出 |
| 仪表盘 | `/admin` | 数据概览 |
| 用户 | `/admin/users` | 搜索、编辑、封禁、改密、重置头像、发通知、加/扣回生点、删除、绑定客服 |
| 内容 | `/admin/sources` | 审核、编辑、上下架、删除 |
| 分类 | `/admin/categories` | 增删改、启用开关 |
| 评论 | `/admin/comments` | 隐藏、删除 |
| 公告/留言/反馈 | `/admin/announcements`、`/messages`、`/feedbacks` | 发布、删除、回复 |
| 客服 | `/admin/service` | 会话列表、实时消息、回复、客服账号管理 |
| 商城 | `/admin/goods`、`/admin/orders` | 商品维护、订单状态与物流 |
| 充值 | `/admin/recharge`、`/admin/recharge/orders` | 套餐、配置、手动确认到账/取消 |
| 版本发布 | `/admin/releases` | APK 版本记录 |
| 系统设置 | `/admin/settings` | 更新配置、镜像、协议版本、客服资料、发布回调密钥 |
| 管理员 | `/admin/admins`、`/admin/logs` | 管理员、角色权限、操作日志 |

### 10.3 安装向导

`backend/admin/public/install.php`：

- 单文件、不依赖 Laravel；检测 `.env` 是否存在，已安装则只读。
- 填写数据库与管理员账号后：生成 `.env`（含 `APP_URL`、`APP_KEY`、数据库配置）、空库时执行 `schema.sql`（已有 `users` 表则只跑 `upgrade_*.sql` 增量）、写入 `admin_users`、生成 `storage/installed.lock`。
- 读取 SQL 的路径是 `backend/database`（即 `admin` 的上一级），部署时必须保持同级。
- 安装完成后建议删除或改名，避免暴露安装入口。

---

## 11. 发布与更新链路

### 11.1 Android CI

`.github/workflows/android-release.yml`：

- 触发：push 到 `main` 且改动 `app/**`，或手动 `workflow_dispatch`。
- 版本：`1.1.<run_number>`，`versionCode = 10100 + run_number`，构建时写入 `app.json`，不提交。
- 流程：Node 20 + JDK 17 → `npm ci` → `expo prebuild --platform android` → `gradlew assembleRelease` → 上传 APK 到 GitHub Release（tag `v1.1.x`）。
- 可选回调：配置 `ECHOX_API_BASE` 与 `ECHOX_RELEASE_TOKEN` 后，调用 `/api/app/release-hook` 同步后台版本配置（`X-Release-Token` 必须与 `app_config.release_hook_token` 一致）。

### 11.2 APP 检查更新

1. 请求 `/api/app/version?version_code=<当前版本号>`。
2. 同时请求 GitHub 最新 Release，取较新的版本。
3. 有更新则弹出更新框：更新说明、镜像线路、直连、应用内下载/断点续传、安装。
4. 后台可设置强制更新；GitHub 版本优先，后台控制镜像与强制策略。

### 11.3 发布页

`backend/download/index.html`：

- 同时拉取 `/api/app/version` 与 GitHub 最新 Release，展示较新版本。
- 主按钮指向真实 APK；列出 3 条加速镜像（前缀 + APK 地址）。
- 「网页版体验」按钮先 `HEAD /web.html`，仅 404 时隐藏，网络异常不隐藏。
- 拉取失败时降级到 GitHub Releases 页面。

---

## 12. 配置与密钥

| 位置 | 内容 | 注意 |
| --- | --- | --- |
| `backend/server/config.php` | 数据库、token 有效期、上传上限 | 生产必须改数据库地址 |
| `backend/admin/.env` | `APP_KEY`、数据库、`APP_URL`、Session | 不能暴露；不提交 |
| `app_config` 表 | 更新、镜像、协议版本、客服资料 | 后台「系统设置」维护 |
| `.secrets/github_pat` | 本机 GitHub PAT | 不提交，交接时轮换 |
| GitHub Actions Secrets | `ECHOX_API_BASE`、`ECHOX_RELEASE_TOKEN` | 与后台一致 |
| `app.json` `extra.apiPort` | 局域网直连端口 8090 | 改端口时同步 |

生产环境建议：`APP_ENV=production`、`APP_DEBUG=false`、HTTPS、数据库账号最小权限、`release_hook_token` 使用随机长串。

---

## 13. 部署

生产部署按 [虚拟主机部署方案](./deploy-virtual-host.md) 执行，核心是：

- 主站：网站目录 `backend`，负责发布页、`/web.html`、`/api`、`/uploads`。
- 后台：网站目录 `backend/admin`，运行目录 `public`，`.env` 在文档根之外。
- 主站重写规则封掉 `/admin`、`/server`、`/database`、`/storage` 与点文件。

本地对外演示可启动 Cloudflare 快速隧道：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-tunnel.ps1
```

隧道域名每次重启都会变化，日志在 `.tools/cf-api.log`。

---

## 14. 运维与排障

### 14.1 日志位置

| 日志 | 路径 |
| --- | --- |
| API 业务日志 | `backend/storage/logs/` |
| 上传文件 | `backend/storage/uploads/` |
| 后台日志 | `backend/admin/storage/logs/` |
| 隧道日志 | `.tools/cf-api.log` |

### 14.2 常见问题

| 现象 | 排查 |
| --- | --- |
| 接口超时/一直转圈 | MySQL 是否启动（本地 3307）；PHP 内置服务器是单线程，慢查询会阻塞 |
| `/api/*` 404 | 生产重写规则未生效；本地检查 `metro.config.js` 代理与 8090 |
| 上传 404 | `storage/uploads` 权限；`/uploads` 映射规则 |
| 网页版停在加载页 | `web.html` 是否完整（约 8 MB）；CDN 是否改写 HTML；构建脚本是否最新 |
| 网页版白屏且控制台报语法错误 | 重新构建；确认 `web-single.mjs` 的转义逻辑未被改动 |
| 后台 500 | `vendor` 是否上传；`storage`、`bootstrap/cache` 是否可写；`APP_KEY` 是否为空 |
| 后台登录 419 | Session 目录不可写；`SESSION_DOMAIN` 配置 |
| `.env` 能被下载 | 后台运行目录必须指到 `public`，修正后更换数据库密码 |
| 隧道 429 | Cloudflare 快速隧道限流，等待后重试 |
| GitHub 检查更新失败 | GitHub API 限流或仓库私有；APP 会自动回退到后台版本接口 |

### 14.3 备份

必须备份：

1. MySQL：`mysqldump -h 127.0.0.1 -P 3307 -u echox -p echox > echox.sql`
2. `backend/storage/uploads/`（用户上传的源码包、图片）
3. `backend/admin/.env`
4. `backend/web.html` 不是源文件，丢失可重新构建，可不备份。

---

## 15. 交接清单

### 15.1 账号与权限

- [ ] GitHub 仓库 `dawgnation1986/echox-quan` 协作者权限
- [ ] GitHub Actions Secrets：`ECHOX_API_BASE`、`ECHOX_RELEASE_TOKEN`
- [ ] 服务器/虚拟主机面板账号（站点、数据库、SSL）
- [ ] 数据库账号与库名
- [ ] 管理后台超级管理员账号
- [ ] `.secrets/github_pat`（建议交接后立即轮换）
- [ ] Cloudflare 隧道（如仍在使用；快速隧道无需账号，域名会变）

### 15.2 需要轮换的密钥

- 数据库密码（`server/config.php`、`admin/.env`）
- `app_config.release_hook_token`
- GitHub PAT
- 后台管理员密码
- `APP_KEY` 仅在确认无人持有旧值时保留，否则更换会导致现有 Session 失效（用户需重新登录）

### 15.3 已知限制与待办

1. **无自动化测试**：目前只有 `npm run typecheck` 与手工验证；改动接口后需手工回归。
2. **无真实支付**：充值订单由后台手动确认到账，未接微信/支付宝。
3. **本地脚本硬编码 phpstudy 路径**：换机器需改 `scripts/*.ps1` 中的 PHP/MySQL 路径。
4. **Web 版为构建产物**：`backend/web.html` 不入库，发版需手动上传。
5. **后台安装向导 `install.php`**：上线后应删除或改名。
6. **iOS**：`app.json` 有配置但未构建验证。
7. **许可证/协议文本**：协议版本由 `app_config.agreement_version` 控制，修改协议内容时务必同时提升版本号。
8. **推送代理**：本机推送 GitHub 需要代理参数，命令为：

```powershell
git -c http.proxy=http://127.0.0.1:7897 -c http.sslBackend=openssl push origin HEAD
```

### 15.4 建议的接手顺序

1. 按第 5 节把本地环境跑起来，登录 `demo/demo123`，确认首页、详情、发布、个人中心。
2. 打开后台，逐模块点一遍，重点看「客服」「充值订单」「版本发布」「系统设置」。
3. 读 `backend/server/index.php` 路由表与 `app/src/api.ts`，建立接口与页面的对应关系。
4. 用 `scripts/build-web.ps1` 构建一次 Web 版，确认 `backend/web.html` 可打开。
5. 按部署文档在测试域名部署一次主站 + 后台，跑第 5 节验证清单。
6. 再动数据库与更新链路。

---

## 16. 文档索引

| 文档 | 说明 |
| --- | --- |
| `docs/project-handover.md` | 本文，项目全貌与交接 |
| `docs/deploy-virtual-host.md` | 虚拟主机部署：主站 + 后台双子域、重写规则、SQL 导入、验证清单 |

如后续新增模块，请同步更新本文第 6、7、10 节与部署文档的验证清单。

---

## 社区等级（2026-12-23，B 站 LV0–LV6 经验体系）

- 门槛与 B 站 1:1：LV0 注册会员；LV1 通过转正答题（社区规范 5 题）；LV2 200 / LV3 1500 / LV4 4500 / LV5 10800 / LV6 28800 经验。
- 经验来源（`backend/server/api/level.php`）：
  - 每日登录 +5、每日观看（首次浏览源码/帖子详情）+5、每日分享 +5（`POST /level/share`，源码详情分享按钮触发）；
  - 每日投币（给源码打赏回生点）每次 +10，每日最多 5 次 / 上限 50（`level_trigger_coin`）；
  - 首次绑定邮箱 +20：只认用户在等级中心主动点「绑定 / 确认绑定」（账号注册时已填邮箱的也需主动确认领取，不自动补发）；
  - 源码收到打赏：作者按 1 回生点 = 1 经验入账（`interact.php` 打赏接口内）。
- 数据真实性：所有账号初始 LV0 / 0 经验 / 未转正；迁移脚本不写初始经验、不自动转正老账号，查看等级页也不发放任何经验；任务「已完成」只来自 `level_exp_logs` 真实流水。升级后如需清理历史测试数据：`UPDATE users SET exp=0, level=0, level_verified=0; DELETE FROM level_exp_logs;`（已对线上与本地库执行）。
- 表：`users.exp / level / level_verified` + `level_exp_logs`（`upgrade_20261223_level.sql`，schema.sql 52 张表，manifest 已登记）。
- 接口：`GET /api/level`、`POST /api/level/verify`、`POST /api/level/share`、`POST /api/level/bind-email`；所有用户序列化带 `exp/level/level_label/level_title`。
- APP：`LevelBadge`（`app/assets/levels/badge_lv*.png` 84x42）接入 `UserBadges` 与「我的」昵称行；`LevelScreen` 等级中心（当前等级/门槛/每日任务/转正答题/绑定邮箱/最近经验/规则）；入口「我的 → 等级中心」，导航 `Level`；后台用户列表与详情新增等级/经验列。
- 后台：新增「用户等级」页 `/admin/levels`（`LevelController`，路由 `levels` / `levels.recalc`，视图 `admin/levels/index.blade.php`，左侧菜单「源码管理」组下）；展示注册/转正/累计经验/今日经验/等级分布、用户等级列表（可搜关键词/按等级/转正状态筛选）、最近 50 条经验流水，并支持「按真实经验重算等级」（只修正 `users.level`）。权限沿用 `users` 权限组。
- 说明：B 站绑手机/密保/实名一次性任务在 Echox 无对应功能未做；UP 主获币经验按实时入账（B 站为次月结算）；其余门槛与每日任务数值一致。

## Agent 页面改版（2026-12-28，对齐 WorkBuddy 手机版）

- `app/src/agent/screens/AgentScreen.tsx` 重构为三块：顶栏（左侧抽屉圆钮 / 标题 + 工作区副标题 / 新建 / 更多）、消息区（用户灰气泡 + 助手纯文本、思考折叠、步骤折叠行、产物文件 chip、复制/重试/分享操作行与 token 用量）、输入卡片（输入区 + 工具栏：运行设置、模型 pill、加号、发送/停止）。建议问题 chip 固定在输入框上方（最多 3 条）。
- 过渡动画：`SheetModal` 弹簧滑入滑出 + 遮罩淡入 + 内容切换 `FadeIn`；`DrawerModal` 弹簧左侧滑入；加号按钮在附件面板展开时旋转 45°；遮罩按压缩放沿用共享 `Press`。键盘统一走 `useKeyboardHeight()`，根容器 `paddingBottom: keyboardHeight`。
- 底部弹层：附件面板（拍照 / 照片视频 / 添加文件 + 技能插件 / 工作空间 / 本地终端 / SSH）、任务运行设置（工作空间 / 模型 / 权限模式）、选择模型（跨服务商内置模型清单 + 右上齿轮）、模型配置（思考强度 / 上下文窗口 / 终端 / 完整设置）、权限模式、思考强度、上下文窗口（含压缩 / 清空）、终端、工作空间、对话记录。
- 模型厂商 logo：`app/assets/models/*.png`（128px 透明底，23 个：deepseek/qwen/kimi/zhipu/openai/gemini/claude/anthropic/groq/ollama/openrouter/siliconflow/minimax/xai/doubao/hunyuan/baichuan/stepfun/mistral/meta/baidu/cohere/perplexity，由 `@lobehub/icons-static-svg` 与各厂官方素材按品牌色栅格化）；`app/src/agent/modelCatalog.ts` 导出 `logoForModel(provider, model)`（自定义模型按关键字匹配 Claude/Grok/Llama 等）与 `MODEL_PRESETS`。
- 跨服务商切换：`ModelConfig.providerKeys` 按服务商分别保存 API Key；选择模型面板里未配置 Key 的服务商显示橙色「未配置 Key」，切换后输入栏模型 pill 显示该厂 logo + 未配置提示点；`AgentSettingsScreen` 预设 chip 带 logo，切换服务商带出已存 Key，保存时同步 `providerKeys`。
- 左侧抽屉重排：工作区选择 / 新建任务 / 置顶（当前工作区文件夹 + 会话，仅当前会话显示删除）/ 最近（其他工作区会话）/ 分组（工作空间）/ 工具与设置（技能插件、本地终端、SSH 终端、Agent 设置），移除原底部图标栏。
- 实测：`npx tsc --noEmit` 通过；用 CDP（390×844）临时 web 预览走查聊天、抽屉滑入中间帧、附件面板、任务设置、选择模型（滚动 + 切换 gpt-4o-mini 后 `providerKeys.deepseek` 保留）、模型配置、思考强度、权限模式、工作空间、新建对话；验证后已恢复 Web 占位门并重建上传 `backend/web.html`。

### Agent 二次补充（2026-12-28 晚）

- **插话（不等本轮停）**：运行中在输入框输入文字时，发送键变为上箭头（空输入时才是停/方形按钮）；发送后消息进 `interjections` 队列，不打断当前模型请求，输入框上方出现「插话」队列条（点条可编辑、右侧 `…` 编辑/删除）。runner 在 `consumePendingUserMessages` 取走插话后调用 `restartAssistant()` 另起一条 assistant 气泡，对话顺序为：上一段回复 → 用户插话 → 新回复；若中止则取消未发送插话。
- **长按菜单**：`Press`（`shared/components/ui.tsx`）支持 `onLongPress`/`delayLongPress`；对话消息长按弹出 `PopoverMenu`（插话 / 编辑 / 删除，助手消息为 插话 / 复制 / 删除；编辑仅空闲时，删除需确认）；抽屉/历史会话长按弹出 置顶 / 重命名 / 删除任务，`AgentThread.pinned` 置顶排序，「置顶」独立分组；重命名用居中 `RenameDialog`。
- **工作区图标**：`store.ts` 新增 `loadWorkspaceIcons/saveWorkspaceIcons/WORKSPACE_ICONS`（62 个 Ionicons 内置图标，键 `echox:agent:ws_icons:v1`）；工作空间弹层每行加调色板按钮 → 网格图标选择器 `wsIcon` 弹层；抽屉顶部与分组使用自定义图标。
- **模型 Logo 补充**：`nanobanana.png`（Nano Banana，琥珀色香蕉）；`PROVIDERS` 新增 `anthropic`（Claude）与 `xai`（Grok）预设；`MODEL_PRESETS` 新增 Claude Sonnet 4.5 / Opus 4.1 / Haiku 3.5、Grok 4 / Grok 3 Mini、Nano Banana（`gemini-2.5-flash-image`，`label` 仅展示名），`logoForModel` 新增 `MODEL_OVERRIDES`（Nano Banana 优先于 Gemini 厂商图）。
- **Agent 设置页重排**（`AgentSettingsScreen.tsx`）：对齐 WorkBuddy「我的」分组卡片：圆形返回 + 居中标题、账号卡（`useAuth()` 头像/昵称/等级）、当前模型卡（Logo + 测试连接黑胶囊）、分组折叠列表（模型与对话：服务商与 API Key / 上下文窗口 / 思考强度 / 温度与输出 / 步数与轮数 / 系统提示词；工具与权限：操作审批 / 终端；后台与存储：后台保活 / 沙箱；技能插件、存储与下载目录入口；底部保存按钮）。根容器 `paddingBottom: useKeyboardHeight()`，键盘弹出时隐藏底部未保存条。
- 验证：tsc 0 错；CDP 390×844（临时 web 预览，已还原占位门）走查消息长按菜单/插话引用条/队列发送→消费后顺序正确/线程置顶·重命名/工作区图标选择并持久化/模型列表滚动查看 Nano Banana·Claude·Grok/设置页折叠；服务端 web.html 已重建上传。

## 语音消息（2026-12-28，微信式按住说话）

- 数据：`direct_messages` / `messages` / `service_messages` 新增 `voice` TEXT（JSON：`{path,duration}`，duration 1~60 秒）；升级脚本 `backend/database/upgrade_20261228_voice.sql`，已写入 `schema.sql` 并登记 `schema_manifest.php`（后台数据检查可补装）。
- 上传：`POST /api/upload/voice`（`api_upload_voice`，multipart 字段 `voice`，≤10MB，m4a/webm/ogg/mp3/aac/wav/amr/3gp，存 `storage/uploads/voice/`，由 `/uploads/voice/...` 静态访问；`router.php` 已补音频 MIME，nginx 按扩展名返回 audio/*）。
- 发送/读取：
  - `POST /api/dm/{id}/messages`、`POST /api/messages`、`POST /api/service/session/{id}/message`（`msg_type=voice`）均接受 `voice: {path,duration}`，落库 `type/msg_type='voice'`，`content` 为空；`content_voice_normalize/public/store` 负责清洗与输出 `{path,url,duration}`。
  - 私信列表、群聊列表、客服消息对象均带 `voice`；私信会话列表与客服 `last_message` 预览为 `[语音]`；私信发语音给对方是客服账号时经 `service_bridge_dm(..., $voice)` 桥接为客服语音消息。
- APP：
  - `app/src/shared/lib/voice.ts`：`uploadVoice(uri)`（Web 端把 `blob:` 录音转 Blob 追加文件名，原生走 `{uri,name,type}`）与 `formatVoiceSeconds`。
  - `MessageComposer`（variant="wechat"）新增 `onSendVoice`：左侧麦克风切换「按住 说话」/键盘；按住用 `PanResponder` 录音（`expo-audio` `useAudioRecorder(RecordingPresets.HIGH_QUALITY)`），上滑 >70px 进入取消区，松开 <0.8 秒提示「说话时间太短」，60 秒自动结束发送；录音时底部浮层显示脉冲麦克风/计时/提示；进入语音模式时预请求麦克风权限（Android `RECORD_AUDIO` 已在清单）。
  - `app/src/shared/components/voice-bubble.tsx`：气泡内喇叭 + 三条声波柱（播放时 `Animated` 跳动）+ 秒数（播放时显示当前秒）；`useAudioPlayer/useAudioPlayerStatus` 点播/再点停，模块级互斥同一时间只播一条；群聊长按可删除。
  - `DMScreen` / `ChatScreen` / `CustomerServiceScreen` 接入 `VoiceBubble` 与 `onSendVoice`；`Api.dmSend/sendMessage/sendServiceMessage` 增加 `voice` 参数，类型 `VoiceMessage/VoicePayload`。
- 后台客服工作台：`ServiceController` 解析 `voice` 生成 `voice_url/voice_sec`，`service.blade.php` 与轮询 HTML 用 `<audio controls>` 播放语音。
- 验证：`npx tsc --noEmit` 0 错；本地 curl 跑通上传/私信/群聊/客服收发；headless Chrome（fake media）走查 录音→发送→2″气泡→点播（显示当前秒）、上滑取消不产生消息、短按提示「说话时间太短」、切回键盘；`backend/web.html` 重建并上传线上，线上已执行语音字段升级 SQL。

## Agent 页面二次整改 + 聊天语音修复（2026-12-28 晚）

- **推荐问题一次性**：`AgentThread.suggestDismissed` 持久化；只在「全新对话（无消息）+ 已配置模型」时显示，带「可以试试」标题与关闭 ×（写入 thread 标记后本对话不再出现；发过消息同样消失）。
- **语音输入（Agent）**：输入栏心电图形按钮从「任务运行设置」改为「语音输入」；`app/src/agent/voice.ts`（`useAgentVoiceInput`）封装 `expo-speech-recognition@3.1.3`（SDK 54 对应版本，Android SpeechRecognizer / iOS SFSpeechRecognizer / Web SpeechRecognition），事件 `result / volumechange / error / end` 驱动 `off → ready → recording → recognizing → review` 状态机；`app/src/agent/components/voice-input.tsx` 提供 `VoiceHoldBar`（[键盘][按住 说话][+]）与 `VoiceOverlay`（录音态「请说话… / 松开发送 / 取消 / 编辑」+ 实时声波；审阅态识别文本 + 取消发送 / 发送，点文字进输入框编辑）。Android/iOS 权限文案在 `app.json` 的 `expo-speech-recognition` config plugin，`android.permissions` 显式加 `RECORD_AUDIO`。
- **任务运行设置移位**：加号附件面板顶部新增「任务运行设置」行（显示当前模型 · 权限模式），`sheet === 'task'` 支持返回上一级弹层。
- **拍照提速**：附件弹层先 `closeSheet()`，等 240ms 弹层完全卸载后再拉起系统界面；相机分支先用 `getCameraPermissionsAsync()` 检查已授权再直接 `launchCameraAsync`，不再每次等权限请求。
- **图片可点击查看**：待发送附件里的图片显示 56px 缩略图（右上 × 移除），已发送消息里的图片显示 96px 缩略图；点按统一打开 `app/src/agent/components/image-viewer.tsx`（全屏暗底、弹簧淡入、点图片 1x/1.8x 放大、点空白或右上关闭）。
- **模型列表只保留已配置**：新增 `SavedModel`（`app/src/agent/types.ts`）与 `echox:agent:models:v1` 持久化（`store.ts`：`useSavedModels / loadSavedModels / saveSavedModels / upsertSavedModel / savedModelId`）；首次升级自动把当前已配置模型迁入清单，`AgentSettingsScreen` 保存时同步。选择模型弹层只展示清单（+ 当前配置若未入清单），每行可移除；新增「添加模型」三步弹层（`sheet='addModel'`）：选厂商（内置 logo + 自动填官方 Base URL）→ 填 API Key / 可改中转地址（`guessProviderByUrl` 自动识别厂商）→ `fetchRemoteModels` 拉取模型列表或手动输入（`logoForModel` 自动匹配 logo）→ 保存后才入库并切换。
- **过渡动画**：消息气泡 `FadeIn`、推荐问题/附件 `FadeIn`、输入卡片/语音栏互相切换动画与语音栏滑入、语音全屏层淡入上滑 + 声波条动画、审阅/识别态切换 `FadeIn`、模型/添加模型步骤 `FadeIn`、设置页分组折叠 `Collapsible`（高度 + 透明度 250ms）与页面 `FadeIn`、底部 Tab 切换 `animation: 'fade'`、图片查看器弹入。
- **聊天语音长按修复**（`MessageComposer`）：录音按住条 PanResponder 改为捕获阶段接管（`onStartShouldSetPanResponderCapture/onMoveShouldSetPanResponderCapture`），按下立即进入「准备中」并显示浮层，麦克风权限缓存（`ensureMicPermission`，进入语音模式时预请求），录音前仅 iOS 设置 `allowsRecording`，Android 直接 prepare，减少按住到出状态之间的异步等待。

## 语音界面统一、无系统语音服务兜底、LiveKit 通话后端与 Go 面板（2026-12-28 晚 2）

- **聊天语音 UI 与 Agent 统一**：`app/src/shared/components/voice-input.tsx`（`VoiceHoldBar` 用 PanResponder 接管按住/松开；`VoiceOverlay` 通用化 `recording / processing / review`，支持 `processingLabel`、`onEdit` 可缺省）；新增 `app/src/shared/voice/voice-layer.tsx`（`showVoiceLayer / hideVoiceLayer / VoiceLayerHost`，App 根部挂载）；`MessageComposer` 的语音消息改为复用同一套整屏语音层：按住 →「语音输入 / 请说话... / 松开发送 / 取消 / 青色声波」→ 松开「正在发送…」→ 语音气泡。Agent 页面改用 shared 组件。
- **「一直正在打开麦克风」修复**：新增 `app/src/shared/voice/recorder.ts`（`useHoldRecorder`）：`getRecordingPermissionsAsync` 先查、`requestRecordingPermissionsAsync` 超时 15s 后回查真实授权状态、`prepareToRecordAsync` 超时 6s、prepare 异常先 `stop()` 复位再重试一次、开启 `isMeteringEnabled` 用 `getStatus().metering` 驱动声波；麦克风权限在进入语音模式时预先请求，不放在按住过程中。
- **Agent 语音兜底（无系统语音服务）**：`app/src/agent/voice.ts` 在 `isRecognitionAvailable()` 为 false 或系统识别报 `service-not-allowed / language-not-supported` 时自动切换为「录音 → `POST /api/voice/transcribe` → 文本 → 审阅」；系统识别还按着时出错会原地改用录音器继续这次说话。权限改为先 `getPermissionsAsync()` 再按需 `requestPermissionsAsync()`。
- **后端语音转写**：`backend/server/api/voice.php`（`POST /api/voice/transcribe`，字段 `audio`，需登录；`app_config.asr_engine`：`local` 默认 / `openai` 兼容 `/audio/transcriptions` / `tencent` 一句话识别）。本地引擎走 `127.0.0.1:7883` 的 Go 服务 `echox-asr`（`/opt/echox-rtc/asr/echox-asr`，systemd `echox-asr`；`/transcribe` `/convert` `/health`；ffmpeg 转 16k 单声道 wav + whisper-cli `-l zh --prompt 以下是普通话的句子，请使用简体中文。`；模型 `/opt/echox-rtc/whisper/models/ggml-tiny-q5_1.bin` 默认约 3~4 秒，`ggml-base-q5_1.bin` 约 8 秒更准；whisper.cpp 源码在 `/opt/echox-rtc/whisper/src/whisper.cpp`，二进制 `/opt/echox-rtc/whisper/bin/whisper-cli`）。宝塔 PHP 禁用了 `proc_open` 且有 `open_basedir`，所以本地识别必须走这个本机 HTTP 服务。
- **后台设置**：Laravel 后台「系统设置」新增「语音识别」「语音 / 视频通话（LiveKit 自建通道）」两张卡片（`asr_*`、`rtc_enabled / rtc_url / rtc_api_key / rtc_api_secret`）。
- **LiveKit 自建通道**（103.118.246.19）：`/opt/echox-rtc/bin/livekit-server` v1.14.1 + systemd `echox-livekit`；`/opt/echox-rtc/livekit.yaml`（port 7880、`rtc.tcp_port: 7881`、`rtc.udp_port: 7882`、`node_ip: 103.118.246.19`、`room.auto_create: true`、`empty_timeout: 300`，`keys` 里是 API Key/Secret）；ufw 放行 `7881/tcp`、`7882/udp`；nginx 站点 rewrite 增加 `location ^~ /rtc` → `127.0.0.1:7880`（WS upgrade，超时 3600s），经 Cloudflare `wss://app.miyuku.dpdns.org/rtc` 握手已实测 101；生产 `app_config` 已写入 `rtc_enabled=1`、`rtc_url=wss://app.miyuku.dpdns.org`、与 yaml 一致的 key/secret。
- **通话 API**：`backend/server/api/call.php` + 路由 `/call/config`、`/call/create`、`/call/incoming`、`/call/status`、`/call/accept`、`/call/decline`、`/call/cancel`、`/call/end`、`/call/history`；`calls` 表（`upgrade_20261229_calls.sql`、`schema.sql`、`schema_manifest.php` 已登记并在本地/线上执行）；LiveKit JWT（HS256，`sub=u<id>`，`video.roomJoin/room/canPublish/canSubscribe/canPublishData`）；响铃 45s 超时自动 `missed`，结束/拒接/取消/未接都会在双方私信写一条 `[语音通话]` / `[视频通话]` 记录；时长用 `TIMESTAMPDIFF` 在 MySQL 算（生产 MySQL `NOW()` 是 UTC，PHP 是 Asia/Shanghai，不要用 `strtotime` 相减）；生产 E2E 已用临时 token 实测 create → incoming → accept → status → end → history、decline、JWT 握手 101。
- **Go 管理面板**：`rtc-panel/`（`main.go`、`livekit.go`、`templates/*.html`、`static/{bootstrap.min.css,bootstrap.bundle.min.js,bootstrap-icons.css,panel.css,fonts/*}`，模板与静态资源 `go:embed`）；部署在 `/opt/echox-rtc/panel/echox-panel` + `config.json` + `panel.db`，systemd `echox-panel` 监听 `127.0.0.1:7886`，`base_path=/rtc-panel`；nginx `location ^~ /rtc-panel` → 7886 且仅 `myadmin.` 域名可访问，入口 `https://myadmin.miyuku.dpdns.org/rtc-panel/`（首次 `/setup` 创建管理员，当前已建 `admin`，密码部署时设定、请在「个人账号」中修改）；页面：仪表盘（房间/通话统计、服务与服务器状态）、通话记录（筛选/分页）、实时房间（结束房间、参与者、移出、静音/取消静音轨道）、服务管理（echox-livekit / echox-asr / nginx 的启动/重启/停止 + journalctl 日志）、语音识别（echox-asr 健康、模型列表、读写 app_config `asr_*`）、管理员（SQLite + bcrypt，新增/禁用/重置密码/删除）、操作日志、个人账号、面板设置。
- **验证**：`npx tsc --noEmit` 0 错；本地 curl 测 `/api/voice/transcribe` 识别中文准确；CDP `.cache/cdp-voice3.mjs` 走查聊天语音全屏层（按住出现「语音输入 / 请说话… / 松开发送 / 取消 / 声波」→ 松开生成 2″ 语音气泡；快速点按提示「说话时间太短」；无 console 错误）；`backend/web.html` 重建并经 SFTP 上传线上；Android Release run 67 成功，GitHub Release **v1.1.67**（`echox-1.1.67-10167.apk`，52.96MB）；面板全部页面本地与公网 curl 冒烟 200。
- **待做**：APP 端通话界面（安装 `@livekit/react-native`、`@livekit/react-native-webrtc`、`livekit-client`，`registerGlobals()`，`CallProvider` 轮询 `/call/incoming`，来电/拨号/通话中/视频浮层与私信、群聊入口；需要 prebuild 原生工程后重新 CI 构建 APK）。

## APP 端语音 / 视频通话（2026-12-29）

- **腾讯 TUICallKit 的 UI 不能单独用**：它的面板依赖闭源的 TRTC / IM SDK，所以通话界面是我们自己按微信蓝白风格写的（`app/src/shared/call/`），通道还是 LiveKit。
- **依赖**：`@livekit/react-native`（`registerGlobals()` 在模块加载时调一次）、`@livekit/react-native-webrtc`、`livekit-client`（仅 Web）；`app.json` 加了 `@livekit/react-native-expo-plugin`（`android.audioType=communication`）和 `CAMERA / MODIFY_AUDIO_SETTINGS / BLUETOOTH_CONNECT / WAKE_LOCK` 权限，iOS 补了相机/麦克风文案。
- **代码**（`app/src/shared/call/`）：`engine.ts` / `engine.web.ts`（权限、音频会话、扬声器切换，Web 空实现）、`call-video.tsx` / `call-video.web.tsx`（远端/本地画面）、`call-context.tsx`（`CallProvider` / `useCall`，来电轮询、拨号、接听、挂断、静音、免提、视频开关、房间事件）、`call-overlay.tsx`（`CallHost` 全屏浮层：来电/去电/语音通话/视频通话）、`call-member-sheet.tsx`（群聊选人弹层）。
- **入口**：私信页顶栏两个按钮（语音/视频）；群聊页顶栏电话按钮 → `CallMemberSheet`（`GET /api/call/members`）。
- **GET /api/call/members**：私信联系人（`direct_messages` 里的对端）+ 群聊最近发言人（`messages`）按最近互动排在前面，其余活跃用户兜底，不含自己，最多 40 人。
- **坑**：`CallProvider` 的 `helpers` 用 `useMemo(..., [])` 缓存，闭包里的 `uid` 永远是首次渲染的 0（登录状态异步恢复）→ `startCall` 一直弹「登录后才能通话」。已改成 `uidRef`。
- **实测**（本地 `php -S 127.0.0.1:8090` + 双 Chrome CDP `.cache/cdp-call1.mjs`）：A（demo）群聊发起语音 → 成员弹层出现阿特拉斯 → 去电界面 → B（atlas）来电弹层「邀请你进行语音通话」→ 接听 → 双方通话中（计时、静音/听筒/挂断）→ 挂断 → 双方回到空闲，记录 `已结束 outgoing=true duration=7s`。
- **构建结果**：GitHub Actions run 69 成功（2026-12-29 20:53），LiveKit / webrtc 原生模块编译通过，Release **v1.1.69**（`echox-1.1.69-10169.apk`，70.18MB，含 arm64-v8a + armeabi-v7a）。真机上还需实测麦克风/摄像头与扬声器切换。

## 微信式通话补齐（2026-12-29 晚）

- **来电铃声**：`app/assets/sounds/call_ring.wav`（脚本合成的两声提示音，循环）+ `app/src/shared/call/ringtone.ts`（expo-audio 播放，`startCallRing/stopCallRing`）；来电响铃、接听/拒绝/取消/挂断/结束都停。web 单文件会把 wav 内联成 base64。
- **视频来电三种选择**：视频来电底部是 拒绝 / 语音接听 / 接听；`POST /api/call/accept` 新增 `audio_only=1` → 服务端把 `calls.type` 改成 1；主叫端轮询到 `active` 时 type=1，会关摄像头并切语音界面（`beginActive` 里处理）。
- **翻转摄像头**：视频通话本地小窗左下角按钮；原生调 `mediaStreamTrack._switchCamera()`，Web 调 `LocalVideoTrack.restartTrack({facingMode})`；`state.facing` 控制本地小窗是否镜像。
- **最小化悬浮小窗**：通话中左上角 chevron 按钮（`minimize`/`restore`，`CallState.minimized`）；最小化后 `CallHost` 渲染右上角深色小卡片（头像或远端视频缩略 + 名字 + 计时 + 挂断），点卡片还原。只在 App 内悬浮，不是系统级悬浮窗。
- **保持屏幕常亮**：`EchoxNative.setKeepAwake(on)`（Android `FLAG_KEEP_SCREEN_ON`，Kotlin 模块里新增 Function），`engine.ts` 的 `setCallKeepAwake` 包一层、Web no-op；`CallProvider` 在 `phase !== 'idle'` 时打开。
- **响铃中主叫取消**：来电界面也开 `/call/status` 轮询（`startStatusPoll(id,'incoming')`，2.5s），主叫取消/超时后被叫立即停铃收起来电界面，提示「对方已取消」/「未接来电」。
- **实测**（`.cache/cdp-call2.mjs` 双 Chrome）：视频来电 3 按钮渲染 → 语音接听双方切语音（无摄像头按钮）→ 最小化出现小卡片、点开还原 → 挂断提示；视频接听双端视频（静音/关摄像头/翻转/最小化都在）→ 翻转点击、关摄像头切「开摄像头」；主叫取消后 2.6s 内被叫弹「对方已取消」且来电界面消失；`/call/history` 记录 type 1/2/1 正确；无 console 错误。
- **未做（微信有但这次没做）**：后台/锁屏来电（需推送/前台服务）、系统级悬浮窗（需悬浮窗权限）、距离感应熄屏、视频通话中切换语音、多人通话。

## 后台用户详情「身份组管理」（2026-12-29）

- 位置：Laravel 后台用户详情页（`resources/views/admin/users/show.blade.php`）左栏「余额调整」和「发送站内通知」之间，仅超级管理员可见（`$adminIsSuper`）。
- 交互：单选 普通用户（无后台入口）/ 各 `admin_roles` 权限组（显示 code 与权限项数），保存走 `POST /admin/users/{id}/identity`（`UserController::identity`，只有超管 `actorIsSuper` 可调）。
- 逻辑：选权限组 → 按 `user_id` 找绑定记录；没有就复用同名 `admin_users`（user_id 必须为 0）或新建；写入 `role=code, status=1, password=users.password, nickname`（复用 APP 密码 hash）。选普通用户 → 删掉绑定的 `admin_users` 记录。同步 `users.role`：超管组（permissions='*'）→ super，`ops` → admin，其它 → user。
- 保护：不能改自己当前登录后台账号绑定的身份组；不能取消最后一个超级管理员；同名后台账号已绑定别的用户时拒绝；原有 `blockedBySuper` 保留。
- 登录兼容：`AuthController::login` 的 APP 密码兜底放宽为「`backendRoleForUser !== null` 或 `admin_users` 已有该账号记录」，这样自定义权限组也能用 APP 密码登录后台，并在登录时把 `admin_users.password` 同步成 APP 最新 hash。
- 样式：`public/assets/admin.css` 新增 `.idg-grid / .idg-item / .idg-text / .idg-name / .idg-code / .idg-note / .idg-foot` 与 `.field-grow / .mt-10 / .mb-12`；show.blade.php 里的内联 `style="..."` 已全部清掉（grep 0）。
- 实测（本地 8091）：u17 啾啾 普通用户 → ops（admin_users 新增 role=ops，users.role=admin）→ admin（users.role=super）→ 普通用户（记录删除，role=user）；自己改自己被拦「不能修改自己当前登录账号的身份组」；临时自定义组 editor（comments）用 APP 密码登录成功、/admin/comments 200、/admin/users 403；改 APP 密码后登录自动同步 admin_users.password。已部署生产并 `view:clear`。
- 身份组保存成功会写一条站内通知（notifications，标题「身份组变更」，内容「你的身份组由 X 调整为 Y」 / 收回后台入口）；选择与当前相同的身份组时提示「身份组没有变化」不写通知、不记日志。

## 付费下载防盗链、商城事务、后台加固、通话与通知中心（2026-12-29 晚 3）

### B1 付费源码下载防转发
- `bootstrap.php` 新增 `source_file_sign($sid,$uid,$exp,$path)`（HMAC-SHA256，密钥由 pay_key + rtc_api_secret 派生，免加配置）与 `signed_source_file_url(..., $ttl=900)`（15 分钟）。
- `POST /sources/{id}/download` 文件型改为返回 `/api/files/source?sid&uid&exp&sig` 签名地址；链接型不变；返回带 `expires_in`。
- 新增 `api_source_file()`（`sources.php` + 路由 `GET /files/source`）：校验过期（403「下载链接已过期」）、HMAC（hash_equals）、二次核验购买/作者权限、realpath 限定在 `UPLOAD_PATH` 内后分块流式输出（Content-Disposition attachment，文件名 rawurlencode）。
- `source_public()` 详情的 `download_url` 不再给直链：未付费/未登录为 ''，有权限才给签名地址。
- 直连封堵：本地 `backend/router.php` 与生产 nginx rewrite 都加 `location ^~ /uploads/sources/ { return 403; }`（生产 rewrite 文件 `/www/server/panel/vhost/rewrite/app.echoxpro.cc.conf`，已备份 `.bak-20261229` 并 reload）；部署文档已补这条规则。
- 实测：demo 买过的 2 号签名下载 200 且大小一致；未购买的 atlas 下载 403、详情 download_url=''；匿名看付费详情 download_url=''；免费源码匿名可下；改签名 403、过期 403；直连 `/uploads/sources/...` 本地与生产均 403。

### B2 商城下单事务补强
- 检查发现 `api_goods_buy` 已有事务 + `FOR UPDATE` 锁用户 + 原子扣库存 + 优惠券 `status=0` 条件更新；这次把回生点/余额流水（`coin_logs` / `balance_logs`）也挪进同一事务（原先在 commit 后写、失败被吞），写不进去就整单回滚，不会扣了钱没流水。
- 实测：demo 买 6 号商品（150 回生点）→ 订单生成、库存 82→81、回生点 10657→10507、`coin_logs` 恰好一条 shop -150。

### B5 后台登录与敏感操作加固
- `AuthController::login`：同一账号+IP 连续失败 5 次锁 10 分钟（File Cache，key `admin_login_fail:sha1(username|ip)`），锁定期内即使密码正确也拒绝并提示剩余分钟；成功登录清计数；登录成功写入 `admin_last_active`。
- `AdminAuth`：空闲超过 120 分钟自动清会话并跳登录页提示「登录已超时」；每次请求刷新 `admin_last_active`。
- 用户详情「回生点调整 / 余额调整 / 身份组保存 / 重置密码 / 封禁解封」表单加 confirm 二次确认（删除本来就有）。
- 实测：本地连续错 5 次后提示锁定 10 分钟；用户详情确认弹窗 & 表单正常。

### A2 通话补齐（3 项，多人通话未做）
- **系统级悬浮窗**：`EchoxNative` 新增 `hasOverlayPermission / requestOverlayPermission / minimizeApp / showCallOverlay(name, video, elapsedSec) / hideCallOverlay`（WindowManager TYPE_APPLICATION_OVERLAY，深色胶囊显示「语音/视频通话 · 姓名 00:12」，点按启动主 Activity 回到 APP；`SYSTEM_ALERT_WINDOW` 已加 manifest）。通话中点最小化：有权限→显示悬浮窗并 `moveTaskToBack` 把 APP 退后台；没权限→打开系统授权页并提示；通话中切后台也会显示、回前台自动收起；挂断/结束时隐藏。Android 上未实测（需真机）。
- **贴耳熄屏**：`setProximityWake(on)` 用 `PROXIMITY_SCREEN_OFF_WAKE_LOCK`；`CallProvider` 在「语音通话且未开扬声器」时开启，其余关闭。
- **视频切语音**：后端 `POST /call/voice`（`api_call_voice`，active 时把 calls.type 改 1）；客户端 `switchToVoice()`；视频通话底部第 5 个按钮「切语音」；另一方 2.5s 轮询到 type=1 自动关摄像头切语音并 toast「已切换为语音通话」。
- **未做**：多人/群聊通话（需要 `call_participants` 表 + 群呼 API + 多人网格 UI，留作下一步）。

### A3 通知中心分类 Tab
- 后端 `GET /notifications` 支持 `category=all|interact|order|message|system`（`notify.php` 的 `notice_category_types`：互动=评论/回复/点赞/收藏/关注/打赏/论坛互动，订单=order/coin/red_packet/gift，私信=message/service，系统=其余），响应新增 `category` 与 `counts`（各分类未读数）。
- APP `NotificationsScreen`：顶部 5 个 Tab（全部/互动/订单/私信/系统）带未读角标，切换即按分类分页加载；保留「全部已读」「清空全部」；首页铃铛加 accessibilityLabel「消息通知」。
- 实测 CDP：5 个 Tab 显示/切换/分类结果正确（互动只出 forum_reply/comment/reward/favorite，订单出红包/礼物），全部已读后角标清零并 toast。

### 验证与部署
- `npx tsc --noEmit` 0 错；web 重建 11.0MB / gz 4.6MB 并上传；后端 6 个 PHP 文件 + 后台 3 个文件已上传生产并 `view:clear`；生产 nginx 禁 `/uploads/sources/` 已生效（403），`/api/files/source` 无签名 403。
- 待办：APP 改动（A2 悬浮窗/贴耳熄屏/切语音、A3 Tab、铃铛 label）会触发 CI 构建 APK；系统悬浮窗/距离感应要在安卓真机验证。

## 首页顶部切换条 / 左右滑动 / 默认社区 / Pro 底栏修复（2026-12-29 晚 4）
- **默认页**：`HomeScreen` 初始 `shell='community'`、`content='community'`，启动即社区（此前为源码）。
- **两层状态**：`shell`（外壳：头部标题 + 底部栏 + 调 `setHomeMode` 隐藏外层 Tab）与 `content`（内容区：源码 / 社区），互不绑定。
  - 顶部 Tab（新组件 `app/src/shared/components/HomeModeTabs.tsx`，标签「源码社区 | 社区」，蓝色下划线样式）只改 `content`，外壳底栏不变：社区外壳看源码内容时底部仍是 ForumTabBar（首页/节点/+/消息/我的）；源码外壳看社区内容时底部仍是源码底栏（主页/工具/发布/Agent/我的）。
  - 新组件放在两处：源码内容 `HomeScreen` 的 `topBar` 搜索框上方；社区内容 `ForumHomeTab` 的 ScrollView 顶部（`topTabs` prop，经 `CommunityScreen` 透传），位于搜索框/横幅上方。
  - 点 Logo（`品牌区 Press`，无障碍标签「切换完整页面」）仍切换整套页面：`shell` 与 `content` 一起切到目标默认（社区 ↔ 源码）。
  - 左右滑动：`layerWrap` 挂 `PanResponder`（`onMoveShouldSetPanResponder` 横向 dx>28 且 >1.6|dy|，松手 dx>56 向右=`content='source'`，dx<-56 向左=`content='community'`）；`layerWrap` 加 `touchAction:'pan-y'` 防止浏览器接管横向手势（Web 测试需要触摸模拟；桌面鼠标拖拽不触发，点 Tab 用）。社区内容右滑→源码内容、源码内容左滑→社区内容；外壳与底栏不变。
- **CommunityScreen** 改为受控：`tab / onTabChange / showBar / topTabs` props；`HomeScreen` 持有 `communityTab`，并在 `shell==='community'` 时自己渲染 `ForumTabBar`（底栏点击 首页/节点/消息/我的会切回社区内容对应 Tab）。
- **Pro 胶囊修复**（`.cache/call-shots/home5-pro.png`）：`ForumTabBar` pro 分支 `pill` 加 `overflow:'hidden'`、圆角 32、padding 4；`itemInner` 圆角 26、paddingVertical 8；active 背景不再撑出方形；搜索圆钮 58。
- **实测 CDP**（`.cache/cdp-home1.mjs` / `cdp-home2.mjs`，390×844）：默认社区带 Tab/社区底栏；点 Tab 切源码内容（搜索源码/公告/快捷入口/源码广场，底栏仍 首页/节点/+/消息/我的）；触摸右滑→源码内容、左滑→社区内容；点 Logo→完整源码页（头部 Echox 源码社区 + 源码底栏）；源码外壳点「社区」→社区内容 + 源码底栏；pro 皮肤底栏胶囊正常；无 console 错误。截图 `home1-default / home2-tab-source / home3-source-shell / home4-source-shell-community / home5-pro / home6-swipe-right / home7-swipe-left / home8-logo-source`。
- **构建与上线**：CI run 71（v1.1.71，付费下载/后台加固/通话切语音/通知分类）与 run 72（v1.1.72，首页切换条/左右滑动/Pro 胶囊）均成功出包；后端与后台文件已传生产。首页切换这版的 `backend/web.html` 本地已重建，但 22:24 起生产 SSH 拒连（无 banner），线上 web 尚未更新，待 SSH 恢复后重传。

## Agent 侧边栏分组折叠生效（2026-12-29 晚 5）
- `AgentScreen.tsx` 抽屉侧边栏的「置顶 / 最近 / 分组 / 工具与设置」原来只画了 chevron 没交互；新增 `collapsedSections` 状态 + `toggleSection` 与本地组件 `DrawerSection`（点分组标题整行切换，箭头 rotate -90deg，收起时不渲染子项），`accessibilityLabel` 为「折叠X / 展开X」。状态存在页面 state（退出 Agent 页后复位）。
- `npx tsc --noEmit` 0 错；Agent tab 在 Web 端是隐藏占位，没法用 CDP 截图验证，需装 APK 在安卓上看。
- 生产带宽只有 10MB：`web.html`（11MB）按用户要求暂缓上传，等空闲再补传；后端/后台/APK 不受影响。

## 功能开关（2026-12-29 晚 6）
- **后台页面**：菜单「设置 → 功能开关」`GET /admin/features`（`Admin/FeatureController`，权限沿用 `settings`，`AdminAuth` 的 `PERMISSION_MAP` 加 `'features' => 'settings'`）。搜索框 `#featSearch` 实时按名称/key/说明过滤卡片，无结果出空态；右上「全部开启」`POST /admin/features/reset` 清掉所有 `feature.%` 行。每个开关一行：名称 / key / 说明 / 已开启·已关闭文字 + 滑块（`POST /admin/features/save`，ajax 带 `X-Requested-With: XMLHttpRequest` 返回 `{ok,key,enabled,name}`，失败回滚状态并 toast；非 ajax 回跳带 flash）。写 `admin_logs`。
- **目录**：`FeatureController::catalog()` 共 65 个 key，8 组：首页与内容区（`home.source/community/banner/quick/rank/shop/activities/websites/chat`）、源码社区（`source.detail/publish/download/comment/favorite/balance_price/link/my`）、社区（`forum.nodes/compose/reply/like/dynamics/search/my`）、消息与通讯（`msg.notifications/notify_tabs/dm/voice/red_packet/gift`、`call.voice/video/member_picker/minimize/switch_voice/proximity/flip/ring`）、商城与钱包（`shop.goods/orders/coupons`、`wallet.coin/balance/recharge/privacy`）、账号与会员（`auth.register`、`user.edit_profile/security/vip/level/invite`）、工具与 Agent（`tools.menu/download/text/agent/agent_skills/ssh/terminal/express`）、服务与其他（`support.feedback/service/service_sessions`、`app.update`、`app.voice_asr`、`admin.panel`）。
- **存储**：`app_config` 里 `feature.<key>` = `'1' | '0'`；没写行 = 默认开启。新增/删 key 不需要改表。
- **公开接口**：`GET /api/features`（`backend/server/api/features.php`，无鉴权）只返回**显式设置过**的 key → `{"features":{"home.source":false,...}}`，空时 `{}`。
- **APP 侧**：`app/src/shared/lib/features.ts`（模块级 store + listeners，`loadFeatures(force)` / `isFeatureOn(key)` 未知 key 视为开 / `useFeature(key)` / `useFeatures()`）；`FeatureGate.tsx`：`FeatureBootstrap`（挂载 + 回前台时拉一次，挂在 `App.tsx`）、`UnavailablePane`（锁图标 + 「抱歉，该区暂未开放」+「管理员暂时关闭了这个区域，稍后再来看看」）、`FeatureUnavailableScreen`（路由级整页「抱歉，该功能暂未开放」+ 返回）、`withFeature(feature, Comp)`（WeakMap 缓存包装，防止重挂载）。
- **路由级**：`navigation.tsx` 里 Tab：`Tools→tools.menu`、`Publish→source.publish`、`Agent→tools.agent`；Stack 41 个屏按 key 包（源码详情/发帖/搜索/我的帖子/动态…、商城/订单/购物车、钱包/充值/回生点/券、通知/私信/礼物、安全/编辑资料/VIP/等级/邀请、活动/排行/客服/反馈、工具/下载/终端/SSH/Agent 设置/技能/文件等）。
- **首页两块**（`HomeScreen.tsx`）：`flags = useFeatures()`；`home.source` 关 → 源码内容的搜索/筛选/列表换成 `UnavailablePane`，顶部 Tab 仍显示，点/滑过去也是锁屏；`home.community` 关 → 社区内容换成（顶部 Tab + `UnavailablePane`），且启动时若社区关、源码开自动落到源码；`home.banner` / `home.quick` / `home.rank/shop/activities/websites/chat` 隐藏横幅、快捷入口与对应快捷卡；`shop.goods` 关隐藏右上商城入口，`msg.notifications` 关隐藏铃铛。点 Logo 切完整外壳：无论进哪边，目标区关着都提示「抱歉，该区暂未开放」，外壳的标题 + 底部栏按目标区切换（tab 栏也跟着换）。
- **其他页内**：`call.voice/video` 关 → 私信/群聊不出现通话按钮、`startCall` 直接 toast「抱歉，该功能暂未开放」、来电自动拒接；`call.ring` 关不响铃；`call.switch_voice/flip/minimize` 关 → 通话浮层对应按钮不渲染；`call.proximity` 关不贴耳熄屏；`msg.notify_tabs` 关 → 通知页不显示分类 Tab 并回「全部」。
- **实测（本地 CDP `.cache/cdp-feat.mjs` + SQL 改 `feature.%`）**：后台功能开关 65 项、搜索「源码」剩 10 项/2 组、乱串出空态；`home.source=0`：社区内容默认、Tab 切源码显示锁屏（社区底栏仍在）、Logo 切源码外壳显示锁屏（头部 tab 换成源码外壳 + 源码底栏）；`home.community=0`：自动落源码、Tab 切社区显示锁屏（源码底栏在）、Logo 切社区外壳显示锁屏（社区底栏在）；`forum.compose=0` 点发帖弹「抱歉，该功能暂未开放」；`msg.notify_tabs=0` 通知页分类 Tab 数 0。截图 `feat-admin-1/2`、`feat-gate-1..7`。测试完已清空本地 `feature.%`。`npx tsc --noEmit` 0 错。
- **已上线（2026-12-29 23:00）**：提交 `91b95c4` 已推 main；后端 `api/features.php` / `index.php`、后台 `FeatureController.php` / `features.blade.php` / `layout.blade.php` / `routes/admin.php` / `AdminAuth.php` / `admin.css` 单连接上传生产并 `view:clear`，`route:list` 有 3 条 features 路由；生产 `GET /api/features` 返回 `{"features":{}}`，`/admin/features` 未登录 302 登录页；重建的 `backend/web.html`（11.5MB）+ `.gz`（4.7MB，补上了之前 0 字节的 web.html）已传并校验大小一致。
- **CI**：run 73（Agent 折叠）排队时被取消；run 74（`91b95c4`，含 Agent 折叠 + 功能开关）成功出包 **v1.1.74**（`echox-1.1.74-10174.apk`，70.45MB）。


## 数字图形验证码 / 支付密码 / 微信式支付验证 / 输入框键盘跟随（2026-12-29 深夜-12-30 凌晨）
- **图形验证码改为 4 位纯数字**：`api_captcha`（`server/api/auth.php`）生成 `0-9` ×4 数字 SVG（108×42，噪点线 + 圆点 + 旋转数字），仍存 `captchas` 表 5 分钟有效、一次性。
- **登录也要图形验证码**：`api_login` 开头 `captcha_require()`（空账号/密码先提示「请输入账号和密码」，再校验验证码「图形验证码错误或已过期」）；`api_register` 照旧。APP `LoginScreen` 加图形验证码输入 + 图片点击刷新（失败自动刷新）；`auth.login(account, password, captchaKey, captchaCode)` / `Api.login` 带 `captcha_key,captcha_code`；`RegisterScreen` 提示改「输入右侧 4 位数字」+ 数字键盘。
- **支付密码**：`users.pay_password` VARCHAR(255)（hash，空串=未设置）；`schema.sql` 已加字段、新增 `upgrade_20261229_pay_password.sql`、`schema_manifest.php` 登记；`user_self()` 返回 `has_pay_password`（不返回 hash）。接口 `POST /api/me/pay-password`（`api_pay_password_set`：需登录密码验证，支付密码必须 `/^\d{6}$/`，已设置时提示「支付密码已修改」）。APP `SecurityScreen` 新增「支付密码」卡片（已设置/未设置 → 修改/去设置），新页面 `PayPasswordScreen`：登录密码 + 两组 6 位格子（点方格弹应用内数字键盘，不用系统键盘），`Api.setPayPassword`。
- **所有支付都要验证**：`auth.php` 新增 `pay_guard($user)` = `captcha_require()` + `pay_password_verify($user)`（支付密码设置了就必须输入并正确，没设置只验图形验证码）。已接入 8 个花钱接口：`api_source_buy`、`api_goods_buy`、`api_recharge_create`、`api_wallet_exchange`、`api_red_packet_create`、`api_gift_send`、`api_coupon_buy`、`api_activity_draw`。
- **微信支付风格支付验证弹层** `app/src/shared/components/PayAuth.tsx`：全局 `askPayAuth({ subject?, amount? })` + 根部挂载 `PayAuthHost`（App.tsx）。底部弹出：第一步「安全验证」看图输 4 位数字（图片可点重试）→ 已设置支付密码时第二步「请输入支付密码」显示金额（如 ￥1.00）、业务名、6 个圆点格子 + 数字键盘（1-9、0、⌫、左下空白），全部用 APP 自己的键盘、完全不唤起系统键盘；输满自动提交/进入下一步，输满 6 位返回 `{captcha_key, captcha_code, pay_password}` 给调用方；返回 null = 取消。回调写入 9 个支付入口：源码详情购买（subject 购买源码 + 价格）、结算页（商品名 + moneyText）、充值（账户充值 + ￥金额）、余额兑换（兑换回生点 + ￥金额）、群聊/私聊红包（发红包 + ￥金额；取消抛 silent 错误不弹 toast，`red-packet.tsx` catch 判断 `err.silent` 跳过提示）、送礼物（赠送礼物 + 价格）、优惠券购买、活动抽奖。相关接口方法（`buySource/buyGoods/createRecharge/exchange/sendRedPacket/sendGift/buyCoupon/activityDraw`）都加可选 `pay?: PayAuth` 参数拼进 body。
- **Agent 输入框跟随键盘**：`AgentScreen` 的 `SheetModal` 在独立 Modal 窗口里，根容器 paddingBottom 管不到 → 在 `SheetModal` 内用 `useKeyboardHeight()`：`maxHeight = min(0.88height, height - keyboardHeight - 36)`、`paddingBottom = keyboardHeight>0 ? keyboardHeight+10 : insets.bottom+12`（修「新建工作空间名称」「添加模型→配置接口 Base URL/API Key」「选择模型搜索/手填」）。`RenameDialog`（重命名任务）`dialogMask` 加 `paddingBottom: keyboardHeight`。
- **Agent 设置页「什么没干就提示保存」修复**：进页面自动 `loadModels(true)` 静默探测能力会改 `draft` 的 `contextWindow/capabilities` → `dirty` 变 true。新增 `baseline` 状态（与 `saved` 同步），静默探测（silent）同步改 `baseline`，`dirty = JSON.stringify(draft) !== JSON.stringify(baseline)`；`applyProbeCap` 统一处理。
- **验证**：
  - PHP lint 全部通过；本地 MySQL 跑 upgrade 成功（`users.pay_password` varchar(255)）。
  - API（php -r 脚本，本地 8090）：验证码 SVG 里数字与库里一致；登录错验证码拒绝、对验证码成功；`/me` has_pay_password false→设置（错登录密码/格式错均拒）→true；`/wallet/exchange` 无验证码拒 / 无支付密码拒 / 错支付密码拒 / 全对通过校验进入业务校验（单次兑换不少于 1.00 元）；验证码一次性；goods/source/recharge/coupon/redpackets/gifts/activity 全部无验证码拒。测试后清空 demo 支付密码与 captchas。
  - Web CDP（`.cache/cdp-pay.mjs`，390×844）：登录页显示「图形验证码」、解 SVG 数字填表提交登录成功进入「体验官」个人页；`payflow`：设支付密码→我的→明细进钱包→输入 1 元→确认兑换→弹「安全验证」4 格+数字键盘（`document.activeElement` 不是 INPUT，无系统键盘）→输图码→「请输入支付密码」¥1.00 + 兑换回生点 + 6 格键盘→错密码 000000 被拒（无兑换记录）→重来输 123456 → 兑换成功（流水「余额兑换 1.00 元 → 5 回生点」）。截图 `.cache/call-shots/pay-1..8*.png`（pay-5/6 为两步弹层样式）。`npx tsc --noEmit` 0 错；`backend/web.html` 已重建（11.0MB / gz 约 4.6MB）。
- **部署状态**：提交待推送；生产 SSH 在 00:40 左右又开始无 banner → 后端 11 个 PHP + 升级 SQL + web.html 暂未上传。注意后端与 `web.html` 必须一起上（旧 web 登录不带验证码，新后端会拒登录）。


### 补充（00:30–00:45）：支付验证码 APP 端显示修复 + 强制设置支付密码 + 修改需验证原密码
- **APP 支付验证码不显示原因**：`PayAuth.tsx` 用了 `react-native` 的 `Image` 展示 `data:image/svg+xml`，原生端不认 SVG；改 `expo-image` 的 `Image`（`contentFit="contain"`），与登录/注册页一致。
- **首次支付强制设置支付密码**：`PayAuthHost` 流程改为 安全验证（4 位数字图码）→ 未设置支付密码时「设置支付密码」6 位 → 「确认支付密码」6 位 → 两次一致调新接口 `POST /api/me/pay-password/init`（验图形验证码 + 6 位数字，已设置过直接拒）→ 成功后 `has_pay_password=true` → 自动换一张新验证码进入「请输入支付密码」→ 输入 6 位返回给支付接口验证通过。全程自绘数字键盘、无系统键盘；两次不一致提示「两次输入的支付密码不一致，请重新设置」。
- **修改支付密码要验证原密码**：`api_pay_password_set` 已设置过时必须带 `old_pay_password` 并校验（否则「请输入原支付密码」/「原支付密码不正确」），新旧不能相同；首次设置仍需登录密码。`PayPasswordScreen` 已设置状态显示「原支付密码 / 新支付密码 / 确认新支付密码」三组应用内键盘格子，不显示登录密码框。
- **实测**：本地 API（init 无验证码拒/成功/重复 init 拒；修改缺原密码拒/错原密码拒/新旧相同拒/正确成功）；CDP `cdp-pay.mjs force`：演示账号（无支付密码）兑换 1 元 → 安全验证 → 设置支付密码 → 确认 → 自动进入请输入支付密码 ¥1.00 → 输 123456 → 兑换成功（流水 +5，库里 pay_password 已写）。tsc 0 错。
- **上线波折**：00:30 SSH 断（banner 超时）期间先用 FTP 把后端传上去了，但 16MB 的 web.html 走 FTP 极慢（约 1KB/s）失败，导致生产出现「新后端 + 旧网页」登录被拒（旧网页不带验证码）——立刻用 git 38f0957 的旧版 10 个 PHP 回滚生产后端恢复旧行为（验证码 120 宽、登录不验图码）。之后 SSH 恢复但大文件直传多次 EOF；改用 **768KB 分片上传 + 远端 cat 合并 + mv 原子替换**（`.cache/upload_chunked.py`），58 秒传完 web.html(11,526,660) 与 web.html.gz(4,738,652)，再把新后端（auth/index/bootstrap + 8 个支付接口）全部补传并 `php -l` 通过。生产核验：验证码 SVG 宽 108 为 4 位数字；`/api/auth/login` 无验证码返回「图形验证码错误或已过期」；`/api/me/pay-password/init` 未登录 401；web.html 大小 11526660。
- **CI**：run 75（`ad3a74b`）成功出包 **v1.1.75**，但不含本轮 expo-image 修图码与强制设置；最新提交会触发下一版（v1.1.76）请以新包为准。


### 补充（01:00–01:15）：网页端支付验证与确认弹层叠层修复 + 安全检测提示
- **问题**：网页端在「确认购买 / 确认兑换」等确认弹窗里点确认后，`askPayAuth` 的 Modal 与底层确认弹窗同时开着；RN Web 下底层弹窗（先挂载的 portal）盖在支付验证上面，出现「安全验证键盘上面还浮着确认兑换框」。APP 端每个 Modal 是独立窗口、后开的在顶层，一般不会叠（但本次统一处理，两端都不依赖这个差异）。
- **修复**：进入支付验证前先收起底层弹窗，取消时再恢复：`SourceDetailScreen.confirmBuy`（`setBuyOpen(false)` → 取消后 `setBuyOpen(true)`）；`CheckoutScreen.doSubmit`（`setConfirmOpen(false)` → 取消或失败后 `setConfirmOpen(true)`）；`ChatScreen` / `DMScreen` 红包 `onSent` 里先 `setRedSendOpen(false)` 再 `askPayAuth`（取消抛 silent 错误不再提示）。礼物/券是页面层遮罩不是 RN Modal，不受影响。
- **安全检测提示**：`PayAuth` 顶部加一行检测结果：`apiBase()` 为 https（或本机 127.0.0.1/localhost 开发）→ 绿色「安全检测通过 · 加密连接 · 应用内安全键盘」；否则琥珀色「安全检测提醒：当前连接未加密，请注意支付环境」。
- **实测 CDP**：源码详情点「购买源码 · 18 回生点」→ 购买弹窗 → 点「确认购买」→ 只剩「安全验证」+ 安全检测通过（`confirmBuyStillShown=false`）→ 点 X 取消 → 确认弹窗恢复、验证码层消失；截图 `pay-14-buy-modal / pay-15-payauth-over / pay-16-after-cancel`。`npx tsc --noEmit` 0 错；web 重建 11,527,572 字节并补传生产。

- **最终上线**：最新 web.html(11,527,572) 与 gz 已分片传生产并核对；CI run 77（`ecf845a`）成功出包 **v1.1.77**（70.47MB，含 expo-image 图码修复、首次强制设支付密码、修改验原密码、叠层修复、安全检测）；v1.1.75/76 不含这些修复，以 v1.1.77 为准。


## 安全检测选型 / 内置收银台 / 插件商店（实验）/ 支付预检 / 我的页入口补齐（2026-12-30）
### 支付安全检测
- 选型结论（用户列的库：react-native-device-integrity、@expo/app-integrity、fortress、security-suite、rs-native-kit-security、jail-monkey、freeRASP、ssl-manager；非全免费的 freeRASP 按要求 pass）：
  - 本地信号检测：项目已有自己的 Kotlin 原生模块 `EchoxNative`，直接在模块内实现 `securityScan()`（不引入新依赖 / 不增加 CI 原生编译风险）：debugger（Debug.isDebuggerConnected/waitingForDebugger）、root（su 路径 + test-keys + /proc/mounts magisk/KernelSU/APatch）、root 管理应用（Magisk/SuperSU/KingRoot 等包名）、Frida（/proc/self/maps 关键字 + 127.0.0.1:27042 探测）、Xposed（XposedBridge 等类加载探测）、模拟器（FINGERPRINT/MODEL/HARDWARE/PRODUCT）、模拟定位（ALLOW_MOCK_LOCATION），另记录 developer_options / adb_enabled 仅作信息不算风险。任何异常一律返回 `unknown`（fail-closed，不会当 clean）。
  - JS `native.ts` 的 `scanDeviceSecurity()` 解析 JSON，Web 返回 unknown（web 分支 UI 单独处理）。
  - `PayAuth` 安全检测行改为真实结果：native clean + https → 绿色「安全检测通过 · 环境完整 · 加密连接 · 应用内安全键盘」；compromised → 红色「安全检测提醒：检测到 已 root / Frida 注入 / 模拟器 等，请确认支付环境安全」（只提醒不拦截，避免误伤开发机/模拟器；要强制拦截可后续加开关）；unknown → 琥珀「安全检测未完成…」；web 保持原 https/未加密两态。
  - 未接平台证明（Play Integrity / App Attest）：国内机型普遍无 GMS，Play Integrity 不可用；App Attest 仅 iOS 且项目目前只交付 Android；需要时再作为下一步。
- 真机效果需装新 APK 验证（本地只过了 tsc + CI 原生编译）；Web 上安全行为 web 分支（不含设备检测）。
### 充值内置收银台（不再跳外部浏览器）
- 新增 `shared/components/InAppWebView.tsx`（react-native-webview 已存在依赖；web 替身 `InAppWebView.web.tsx` 返回空 View 防 Web 构建引入原生模块）：`originWhitelist=['*']`、`mixedContentMode=always`、`domStorageEnabled`、`setSupportMultipleWindows=false`，`onShouldStartLoadWithRequest` 对非 http(s) 的 scheme（weixin/wechat/alipays/alipay/mqq/mqqapi/unionpay/bank scheme 等）调 `Linking.openURL` 拉起微信/支付宝等外部 App。
- 新增 `screens/wallet/PayCheckoutScreen.tsx`（路由 `PayCheckout`，参数 `{url, orderNo?, subject?}`，`withFeature('wallet.recharge')`）：内置顶部「收银台」+ 提示条 + WebView；web 端显示说明文案。
- `RechargeScreen` 的 `openCheckout` 改为 `navigation.navigate('PayCheckout', {url, orderNo, subject:'账户充值'})`，并异步 `waitPaid(orderNo)` 轮询到账；`retry` 同样走内置收银台。Web 仍 `PAY_SUPPORTED=false`（pay.web.ts 桩）。
### 支付验证：输错当场提示 + 不推进
- 后端 `auth.php` 新增：`captcha_peek()`（只校验不消费）、`api_captcha_verify()`（POST /auth/captcha/verify，错→「验证码错误」）、`api_pay_password_verify()`（POST /me/pay-password/verify，错→「支付密码错误」）；`index.php` 注册路由。
- `api.ts` 加 `verifyCaptcha(key, code)`、`verifyPayPassword(pwd)`。
- `PayAuth` 改造：4 位图码输满先 `verifyCaptcha` → 错：副标题变红「验证码错误，已刷新，请重新输入」+ 清空格子 + 换新图码 + 停在安全验证，不进支付密码；对：进 支付密码 / 首次强制设置。支付密码输满 6 位先 `verifyPayPassword` → 错：「支付密码错误」红字 + 清空 6 格 + 停在支付密码步骤重输（图码不消费可继续用）；对：resolve 给支付接口（接口侧 captcha_check 消费）。首次强制设置成功后回到安全验证用新图码再验，修复了此前设置完直接进支付密码但验证码为空的问题。
### 发红包余额不足 & 礼物留言键盘
- `red-packet.tsx`：红包金额 > 余额时输入框数字 + 大号 ¥ 金额变红（#e5484d），金额旁出现红字「余额不足」，底部提示变红「余额不足，可用余额 ¥X」。
- `GiftPickerScreen`：确认赠送弹层改为 `useKeyboardHeight()`，`paddingBottom = keyboardHeight>0 ? keyboardHeight+12 : insets.bottom+16`，留言输入框跟随键盘抬起。
### 插件商店（实验性，云端模块热加载）
- 后端：`plugins` 表（key/name/summary/description/category/icon/color/version/author/html/sort/status，html 为独立 HTML+JS 模块包）；`upgrade_20261230_plugins.sql` 建表 + INSERT IGNORE 4 个种子插件（番茄专注钟/JSON 格式化/随手便签/今天吃什么，纯离线自包含）；`schema.sql` 已加表、`schema_manifest.php` 登记；新增 `server/api/plugins.php`：`GET /api/plugins`（目录）、`GET /api/plugins/detail?key=`、`GET /api/plugins/bundle?key=`（返回 html；路由只能是数字占位，故用查询参数）；`FeatureController` 加 `tools.plugins`（第 66 个开关）。
- APP：`plugins/store.ts`（AsyncStorage `echox:plugins:installed:v1`：installPlugin 下载保存并默认启用、setPluginEnabled、removePlugin、useInstalledPlugins，跨页 listeners）；页面 `PluginStoreScreen`（插件商店/已安装两 tab、状态胶囊、下拉刷新、实验提示）、`PluginDetailScreen`（详情、下载并安装 / 打开插件 / 启用 / 停用 / 删除（Alert 确认）/ 有版本差异时可更新）、`PluginRunScreen`（`InAppWebView html` 直接渲染，右上刷新按钮只 remount WebView 重新加载=热重载，不提示重启；web 端提示仅支持 APP）。`InAppWebView` 支持 `html` 参数（`source={{html, baseUrl}}`）。
- 入口：设置 → 常用入口「插件商店（实验）」；工具页新增「插件商店」卡片；社区我的页也加了入口。路由 `PluginStore` / `PluginDetail{key}` / `PluginRun{key}` 包 `withFeature('tools.plugins')`。
### 我的页（社区外壳）补齐入口
- `ForumMineTab` 从 4 项扩到 17 项：我的帖子/动态/购买 + 我的源码、我的收藏、我的卡包、回生点商城、下载记录、收货地址、会员中心、等级中心、邀请好友、我的网站、排行榜、客服消息、私信、插件商店（实验）、安全中心、设置。
### 验证与上线
- 本地接口：/auth/captcha/verify 错→验证码错误、对→ok 且不消费（连续 verify 两次再 login 成功）；/me/pay-password/verify 错→支付密码错误、对→ok；init 后重复 init 拒；修改旧密码规则之前已验。插件 `/api/plugins` 4 条、`/api/plugins/bundle?key=notepad` 1762 字节。
- Web CDP（`.cache/cdp-pay.mjs`）：
  - `preverify`：输错图码 → `pay-20-captcha-wrong.png`（红字「验证码错误，已刷新，请重新输入」+ 新图码，仍安全验证、未进支付密码）；输对 → 支付密码 ¥1.00；输错 000000 → `pay-21-pwd-wrong.png`（红字「支付密码错误」，仍在支付密码页 6 空框）；输对 123456 → 弹层关闭支付成功。
  - `plugins`：工具页滚动到「插件商店」→ 商店列表 4 个插件 → 随手便签详情 → 下载并安装 → 详情变「已安装 · 已启用 / 打开插件 / 停用 / 删除」→ 打开插件在 web 端提示仅支持 APP。截图 `plugin-1..5*.png`。
  - 之前 `stack` 叠层测试继续通过；`npx tsc --noEmit` 0 错。
- 生产：上传 auth.php / index.php / api/plugins.php / upgrade SQL / schema.sql / schema_manifest / FeatureController，并在生产库执行升级（PLUGINS=4，pay_password 列存在）；生产 `/api/plugins` 返回 4 个插件、`/auth/captcha/verify` 返回验证码错误、`/me/pay-password/verify` 未登录 401；最新 web.html（11,552,484）与 gz 已分片上传。
- 待验证（需 APK）：Kotlin securityScan 在真机的检测结果、内置收银台 WebView 与拉起微信/支付宝、插件 WebView 运行与热重载、红包标红与礼物键盘跟随。

- **CI**：run 78（`5050e64`）成功出包 **v1.1.78**，含原生 securityScan、内置收银台 WebView、插件商店、支付预检、红包/键盘/我的页修复（真机项待安装后验收）。


### 补充（19:40）：后台插件商店管理页（`/admin/plugins`）
- 新增 `Admin/PluginController`（index / save / toggle / destroy）+ 视图 `admin/plugins.blade.php`，路由 4 条，`AdminAuth` 加 `'plugins' => 'settings'`（超管/有设置权限的管理员可见），侧边栏「设置」分组加「插件商店」入口；`admin.css` 追加 `.plugin-*` 样式（深色代码编辑区、预览 iframe、状态胶囊、文件选择按钮）。
- 页面功能：列表（图标名/简介/大小/排序/状态胶囊/上架·下架·删除二次确认）、新建/编辑表单（key、名称、版本、分类、作者、Ionicons 图标名、主题色、排序、状态、简介、详细说明、完整 HTML 代码框，支持「选择本地 HTML」直接读入、`填入示例模板` 计数器 demo、`预览效果` sandbox iframe 本地预览、字符/KB 统计），保存写 `admin_logs`；上架后 APP 插件商店刷新即可见，下架对已装用户无影响（App 下载走 bundle 接口，已装的是本机副本）。
- 实测本地 CDP（登录后台）：列表 4 个种子插件 → 新建 testwidget 成功（5 行）→ 下架 → 编辑回填 key/name/html 正确 → 改名保存 → 删除回到 4 行；截图 `plugin-admin-1-list/2-created/3-off/4-edit/5-deleted.png`。所有测试插件已删。
- 已上传生产 admin 6 个文件并 `view:clear`，`route:list` 有 4 条 admin/plugins 路由，生产 `/admin/plugins` 未登录 302 登录页。
### 插件语法（给用户说明）
- 单文件 HTML：HTML5 + 内联/外链 CSS + 原生浏览器 JS；不能用 TS/JSX/npm 依赖/React、不能调 APP 原生能力；`localStorage` 可用（WebView 开启 domStorage），可发公开 https 请求（CORS `*`，但拿不到 APP 登录态 token）；建议资源内联或 data URI，体积上限约 1MB；viewPort 用移动端 meta。运行环境 `InAppWebView html` 模式 `baseUrl=https://echox.local/`。


## TSX 云模块（小程序式）+ 工具页「我的模块」按最近使用排序（2026-12-30 晚）
### 思路落地（用户选定：TSX + 轻量运行时 / 本地编译后台上传 / 工具页启用+停用都显示 / 基础桥接）
- **插件 SDK（仓根 `plugin-sdk/`）**：
  - `runtime.js`（约 16KB，零依赖）：迷你 VDOM（`h` / `Fragment` / `useState` / `useEffect` / `useRef` / `useMemo` + 轻量 keyed diff、style 对象、onXxx 事件、value/checked 受控）+ `defineModule`（`{name, css, render}`）+ `mount` + 宿主桥接 `window.echox`（toast / copy / getUser / getTheme / close / setTitle；APP 内走 `ReactNativeWebView.postMessage`，浏览器预览时 toast/复制用本地模拟）。
  - `echox-plugin.d.ts`：TSX 类型声明（module '@echox/plugin' 导出 hooks/defineModule，JSX IntrinsicElements 放宽 any，window.echox 全局声明）。
  - `examples/todo.tsx`：TSX 示例「待办清单」（添加/勾选/筛选/删除/清理已完成/复制清单/localStorage 持久化/echox.toast/copy）。
- **构建脚本 `scripts/build-plugin.mjs`**：直接用 `app/node_modules/typescript`（5.9.3）`transpileModule`（target ES2019、CommonJS、jsx React + `jsxFactory:__echox.h`、`jsxFragmentFactory:__echox.Fragment`），零新依赖；把 runtime + 编译结果 + 基础样式拼成自包含 HTML；压缩 require 垫片（仅允许 `@echox/plugin`）；用法 `node scripts/build-plugin.mjs <entry.tsx> [--out x.html] [--title]`；语法错误带行列报错退出 1。示例产物约 25KB。
- **APP 侧**：
  - `plugins/store.ts`：`InstalledPlugin` 加 `last_used_at`；`touchPlugin(key)`（3s 节流）；`sortPluginsForTools(list)`：启用的在前、停用置后；同组按 `last_used_at` 倒序，没用过按 `installed_at` 倒序。
  - `InAppWebView` 新增 `injectedJavaScriptBeforeContentLoaded`（注入 `window.__ECHOX_USER__` 当前用户 id/nickname/username/avatar/vip_level 与 `window.__ECHOX_THEME__`）与 `onMessage` 回调。
  - `PluginRunScreen`：打开插件即 `touchPlugin`（工具页排序实时变化）；`onMessage` 处理基础桥接：toast → 宿主 `toast.show`；copy → `expo-clipboard` 写入 + toast「已复制」；close → 返回上一页；setTitle → 顶栏标题改掉（默认显示插件名 + 版本/作者）；刷新按钮仍只 remount WebView。
  - `ToolsScreen`：顶部新增「我的模块」区块（在「下载与本地目录」上方）：已下载模块直接列出，启用的图标彩色、显示「最近使用 · x 分钟前 / x 小时前 / 昨天…」或「尚未使用 · 点一下直接打开」，点击直达运行；停用的整行降透明度（opacity .58）+「已停用」标签 + 底部「点进去可重新启用或删除」，点击进详情页；右上「插件商店 / 管理」入口；空态引导去商店。样式放 StyleSheet（新增 entryRowDivider / moduleOff / moduleTitleRow / moduleTag / moduleTagText / recentUsedLabel）。
- **后台**：插件管理页说明补充 TSX 构建方式与 `window.echox` 桥接 API。
- **云端示例**：编译后的待办清单作为第 5 个插件发布到本地与生产 `plugins` 表（key=todo，「待办清单（TSX）」，25.9KB；生产 `/api/plugins` 返回 5 个）。
### 验证
- 无头 Chrome 直接打开编译产物（`.cache/cdp-tsx.mjs`）：首屏渲染、输入「写周报/买牛奶」点添加、计数变 1/2 项待完成、点击条目变划线完成、筛选已完成只剩「买牛奶」、刷新页面 localStorage 恢复「买牛奶,写周报」——全过；截图 `tsx-1-empty/2-two-items/3-toggled.png`。（修了一个运行时 bug：`rerender` 把 `patchNode` 返回的 DOM 当根 vnode 存了，第二帧起丢失 `_dom`；改为 `patchNode(old, next, dom); rootVNode = next;`。）
- Web CDP（`.cache/cdp-tools-plugins.mjs`）预置 3 个已装模块（todo 最近 5 分钟、notepad 2 小时、pomodoro 停用但 1 分钟前）→ 工具页顺序为 待办清单 → 随手便签 → 番茄专注钟（已停用置灰置后），文案「最近使用 · 5 分钟前 / 2 小时前」「已停用 · 点进去可重新启用或删除」，点待办清单进入运行页显示标题/版本/Web 端提示；截图 `tools-modules-1.png`。
- `npx tsc --noEmit` 0 错；`backend/web.html`（约 11.6MB）重建并分片上传生产；生产插件接口返回 5 个（含 todo 25.9KB）；后台插件页文案已上传并 view:clear。
### 待验证（需 APK）
- 真机 WebView 内 TSX 产物运行、`window.echox` 桥接（toast/复制/关闭/改标题/读取用户）、工具页「我的模块」最近使用排序刷新；CI 触发 v1.1.79。

### 插件模块改存公共目录 EchoxDownload/Plugins（2026-12-30 夜）
- `storage.ts`：新增 `PLUGINS_DIR='Plugins'`、`PLUGINS_PATH`，`ensurePrivateLayout()` 返回加 `plugins`；原生 `ensurePublicDirs` 目录清单加 `Plugins`；Agent / 下载设置 / 工具页目录说明同步补上 `Plugins/`。
- `plugins/store.ts` 重写：模块 HTML 落盘到 `/storage/emulated/0/Download/EchoxDownload/Plugins/<key>.html`（走 `nativeFs.writeText/readText/deletePath`，`pluginRelPath(key)` / `pluginFilePath(key)` 导出），AsyncStorage 只留元数据（`file_path` 有值时不再重复存 html）。
  - 安装写文件、删除删文件、更新覆盖文件；读取时从文件还原 html。
  - 旧版 AsyncStorage 里的 html 首次读取自动迁移到 `Plugins/`（需已授权公共目录）。
  - 公共目录文件被外部删除 → 自动按未安装处理；权限被收回时保留安装记录不误删；未授权安装 → 回退 AsyncStorage 兜底，授权后下次读取自动迁移。
- UI：插件商店提示、详情页说明与保存路径（`/storage/emulated/0/Download/EchoxDownload/Plugins/<key>.html`）、安装 toast（已存到 EchoxDownload/Plugins）、工具页「我的模块」下方路径提示、运行页文件缺失提示。
- 验证：`.cache/test-plugin-store.cjs` 用 TS 转译 + mock nativeFs/AsyncStorage 跑 8 个场景 21 条断言全过（未授权安装回退、授权迁移、安装落盘、重启从盘读取、更新保留状态、外部删文件清理、权限收回保留、删插件删文件）；`npx tsc --noEmit` 0 错；web 重建（11,558,648）并分片上传生产。

## 模块工坊（plugin-studio）+ MCP 工具 + 模块编写教程（2026-12-30 夜）
- **工具本体 `plugin-studio/`**（零 npm 依赖，纯 Node ESM）：`node plugin-studio/server.mjs` → `http://127.0.0.1:5190`（`--port` 可改，`ECHOX_STUDIO_PORT`）。
  - `compile.mjs`：与 `scripts/build-plugin.mjs` 同款产物（内联 runtime 17KB + 转译 JS 的单文件 HTML）；transpile 报语法错，另用 `ts.createLanguageService` 虚拟文件 + `plugin-sdk/echox-plugin.d.ts` + 追加全局 `JSX.IntrinsicElements` / `__echox` 声明做类型检查（`readTypecheckDts()`，Monaco extraLib 也用它）；错误带行/列，`ok` 要求零错误，语法错不产 HTML、类型错仍产 HTML 便于边改边预览。
  - `templates.mjs`：starter（随手记）/ todo（读 `plugin-sdk/examples/todo.tsx`）/ blank。
  - `projects.mjs`：`plugin-studio/projects/<key>/{main.tsx,plugin.json}`（元数据规则同 PluginController：key `/^[a-z0-9_-]{2,40}$/`、版本、颜色校验），`plugin-studio/dist/<key>.html`。
  - `publish.php`：读 plugin.json + dist HTML → upsert `plugins` 表 status=1（有 `server/config.php` 用生产库，否则本地 3307/echox），输出单行 JSON。
  - `server.mjs` 接口：`/api/health`、`/api/bootstrap`（模板 + monacoDts）、`/api/tutorial`、`/api/projects`、`/api/project?key=`、`/api/project/new|save|delete|export|publish`、`/api/compile`。
  - 前端 `public/{index.html,studio.css,studio.js}`（样式全部在 css，无内联）：三栏布局（侧边栏项目列表 / Monaco 编辑区 / 手机预览 + 输出面板）+ 教程抽屉 + 新建/插件信息/确认弹窗；Monaco 本地内置在 `public/vendor/monaco/vs/`（9.3MB：loader.js、editor.main.js/css、workerMain.js、language/typescript/tsMode.js + tsWorker.js、basic-languages/typescript；来源 npm monaco-editor 0.52.2 的 min/vs 子集，离线可用）；`require.config` 的 vs 路径必须带 `window.location.origin`（worker 由 blob 包装 importScripts，相对路径 fetch 会失败）；Monaco 自带诊断关闭，红波浪线统一用服务端编译错误 `setModelMarkers`；无 Monaco 时降级 textarea。预览 iframe `srcdoc` 注入 `__ECHOX_THEME__`/预览用户、捕获 error/console 回传输出面板；浅色/深色预览切换；2.5s 轮询外部修改自动同步（dirty 时不覆盖）；Ctrl+S 保存；导出同时触发浏览器下载。
- **MCP `plugin-studio/mcp-server.mjs`**（stdio JSON-RPC，零依赖）：initialize / ping / tools/list / tools/call；9 个工具：`plugin_list_templates`、`plugin_create_project`、`plugin_list_projects`、`plugin_read_project`、`plugin_write_source`（可带 meta 部分更新、write_dist）、`plugin_compile`（key/source、include_html、write_dist）、`plugin_publish`（编译不过拦截）、`plugin_tutorial`（topic 过滤）、`plugin_open_studio`（检测健康、未运行 detached spawn server.mjs）。已写入 `~/.workbuddy/mcp.json`（`echox-plugin-studio`: command node, args D:/Echox_Quan/plugin-studio/mcp-server.mjs），需用户在连接器管理点「信任」。
- **教程 `docs/plugin-development.md`**（约 11KB，13 节）：三条路径、第一个模块逐段讲解、项目文件与元数据表、TSX 语法边界、Hooks 规则、样式与适配、宿主桥接表、localStorage/网络、编译体积报错、发布（本地面板/后台 HTML）、常见坑 12 条、todo 示例讲解、速查与发布检查清单；工坊教程抽屉用自写轻量 md 渲染（标题/代码块/表格/列表/引用/行内格式）。
- **验证**：`compile.mjs` 三模板编译通过（starter 22.7KB / todo 26.5KB / blank 19.3KB），故意写类型错、未知导出均精确报行/列；API 全链路（建项目/编译/导出/发布本地库）通过；`.cache/cdp-studio.mjs` 32 项断言全过（Monaco 加载、`echox.toast` 悬停类型 `(property) toast: (text: string) => void` 证明本地 tsWorker + d.ts 生效、预览输入/添加/删除交互、写坏 JSX 报语法错误+1 个 marker+点错误跳行、改好自动刷新预览、保存落盘、新建项目 key 清洗与空白模板、切换项目、教程 9944 字/8 代码块/4 表格、插件信息弹窗、外部改磁盘文件自动同步预览、删除项目清理目录；console 无异常）；`.cache/test-mcp-studio.mjs` 22 项断言全过（9 工具 schema、建项目、读写、类型错误拦截、meta 更新、write_dist、compile、tutorial topic、publish 上架、open_studio 检测与 5198 自动拉起、非法 key/缺项目/未知方法错误分支）；测试产生的本地插件行（studio-demo/mcp-test）已从库中删除（本地 plugins 回到 5 条），测试项目已删，`plugin-studio/projects/haifenle` 是用户自己建的项目保持原样（main.tsx 恢复为空白模板内容）。
- `.gitignore` 加 `plugin-studio/projects/`、`plugin-studio/dist/`；Monaco vendor 入库。

## 3D 小游戏插件 + APP 一键授权 + 内置 Three.js + 加密导出（2026-12-30 深夜）
- **3D 小游戏 `neon-rush`（霓虹疾跑 3D）**：源码 `plugin-sdk/examples/neon-rush.tsx`（约 25KB，全新 TSX + Three.js，非拷贝开源项目），工坊新模板 `3d`（模板名「3D 小游戏 · 霓虹疾跑（Three.js）」，默认 `libs:['three']`）。
  - 玩法：3 车道霓虹跑酷，点屏幕左/右 36% 区域变道、中间跳跃（或左右滑动、键盘 ←→↑/空格、Enter 开始/重开）；橙色矮栏可跳、粉色高墙必换道、金色能量块 +25 分；速度随距离增长（15→38）；得分 = 距离 + 能量块×25；游戏结束镜头抖动后结算。
  - 画面：夜色网格地面（GridHelper 滚动）、紫护栏、两侧霓虹柱、远景落日圆盘、星空 Points、发光方块玩家（EdgesGeometry 描边 + 尾焰）、地面投影、雾、三向灯光；r149 `outputEncoding = sRGBEncoding`。
  - 实现要点：TSX 只做菜单/HUD/结算（低频 state），游戏循环放 `useEffect([])` 里自建 engine（THREE 场景/对象/`requestAnimationFrame`），HUD 分数 85ms 节流 setState；stage 容器 `id="nr-stage"`，canvas 由引擎手动 append。
  - 账号：`echox.authorize({reason})` 一键授权 → 昵称/头像字显示在 HUD 与菜单卡片，最高分按 `echox.neonrush.best.u<id>` 存 localStorage（游客 `guest`），授权成功时把游客最高分带入账号；退出账号清本地 user。localStorage：`echox.neonrush.user.v2`。
- **运行时修复（`plugin-sdk/runtime.js`）**：`patchChildren` 不再清掉容器尾部「非 vdom 节点」（原 `while(cursor) removeChild` 会把 Three.js 手动挂载的 canvas 在首次 setState 重渲染时删掉）；旧节点已由 prevList 单独移除，对所有现有插件行为无影响。新增 `bridge.authorize()`：postMessage `{type:'auth',requestId}` → 宿主回调 `window.__echoxAuthResolve(id, result)`；120s 超时；非宿主（浏览器预览）模拟成功返回 `__ECHOX_USER__` 或预览用户（id 10001）。`echox-plugin.d.ts` 补 `authorize` / `EchoxUser` / `AuthorizeResult`。
- **APP 宿主授权**：`InAppWebView.tsx` 改 `forwardRef` 暴露 `InAppWebViewHandle.injectJavaScript`（.web.tsx 同签名空实现）；`PluginRunScreen` 注入 `window.__ECHOX_HOST__=1`；`onMessage` 处理 `auth`：未登录回 `{ok:false,error:'not_logged_in'}` + toast；已登录且插件未授权过 → `Alert.alert('账号授权', …「插件名」申请使用你的账号：昵称（ID）… , 拒绝/一键授权)`；点一键授权写 AsyncStorage `echox:plugin:auth:v1`（key→时间戳），之后同一插件自动通过；`reply` 用 `webRef.injectJavaScript(window.__echoxAuthResolve(...))`。旧 APK 不识别 auth 消息（会等到 120s 超时），一键授权需安装含本次提交的新 APK。
- **内置库 libs（Three.js）**：`plugin-sdk/vendor/three.min.js`（npm three@0.149.0 的 build/three.min.js，608,081 字节，MIT，UMD 全局 THREE，入库）；`compile.mjs` 增 `BUILTIN_LIBS`/`readLib`/`buildHtml(..., libs)` 在 `#app` 后、runtime 前内联 `<script>three.min.js</script>`；`readTypecheckDts({libs})` 仅当 libs 含 three 时声明 `const THREE: any`；`projects.mjs` meta 增 `libs` 白名单 `['three']`；server `/api/compile` 收 `libs`；导出/发布/MCP 全部按 meta.libs 编译；工坊「插件信息」加勾选框「内置 Three.js（3D 游戏用，约 608KB）」。3D 模块编译产物 665,723 字节（< 1MB 后台限制）。
- **加密导出**：新 `plugin-studio/encrypt.mjs`：`encryptPluginHtml(html,{title})` → AES-256-GCM（PBKDF2-SHA256 12000 次，16B salt、12B iv、ciphertext+tag base64），口令每份随机 20 位字母数字、拆两半错位（(v+shift+i)&255）内嵌；产出壳 HTML（约 890KB）：检查 `window.__ECHOX_HOST__===1` 且 `window.ReactNativeWebView.postMessage` 存在 → 否则只显示「此模块为加密导出，仅限在 Echox APP 内运行」；通过则 WebCrypto 解密并 `document.open/write/close` 还原原插件 HTML 运行（保留 window 上的宿主注入）。`/api/project/export` 接受 `encrypted` → 写 `dist/<key>.enc.html`；工坊「导出 HTML」改为弹窗选普通 / 加密两种；MCP 新增 `plugin_export`（第 10 个工具）。
- **文档/教程**：`docs/plugin-development.md` 增 `libs` 元数据、`echox.authorize` 桥接与 7.1 授权流程、11 内置库与 Three.js 3D、12 加密导出、常见坑新增 4 条、第 14 节补 neon-rush 示例、速查加插件工具 10 个；`plugin-studio/README.md` 同步。
- **验证**：
  - 编译：neon-rush 带 three = ok，665,723B / JS 34.8KB / 0 errors；不带 three 报 52 个 `Cannot find name 'THREE'`（提示去勾 libs）。
  - 本地发布：`/api/project/publish` → 已上架「霓虹疾跑 3D」v1.0.0 id=10（本地 plugins 共 6 条，sort 0 置顶，html 665,723 字节）。
  - 生产发布：`.cache/publish_neon_prod.py` sftp 上传 665,723B → `/tmp` → 临时 PHP upsert 生产 `plugins`（id=6，len 665,723，status=1，总 6 条），临时文件已删；Cloudflare 隧道当时未开（api 1033），DB 核对通过。
  - `.cache/cdp-game.mjs`（headless Chrome + `--use-angle=swiftshader`）18 项断言全过：WebGL canvas 780×1688、像素可读、THREE 对象/echox.authorize 函数、游客按钮、点授权显示「预览用户」并写 localStorage、开始后 canvas 保留（验证 runtime 修复）、分数增长、撞障碍进结算、最高分写 `echox.neonrush.best.u10001`、再玩一次、加密 HTML 普通环境只显示锁且无明文（无 nr-stage）、注入 `__ECHOX_HOST__`+ReactNativeWebView 后自动解密出标题/canvas/echox；console 无异常。
  - `.cache/cdp-studio.mjs` 更新导出弹窗断言后 34 项全过；`.cache/test-mcp-studio.mjs` 更新为 10 工具 + 普通/加密导出断言后 25 项全过；`cd app && npx tsc --noEmit` 0 错；`backend/web.html` 重建（11,560,331 / gz 4,746,838）并分片上传生产。
  - 待真机验收：新 APK（含宿主 auth 消息 + `__ECHOX_HOST__` 注入）里的授权弹窗、游客/账号成绩、加密导出 HTML 在 APP WebView 内解密运行。

## Agent 运行中指示圈（2026-12-30 深夜）
- 需求：像 WorkBuddy 侧边栏那样，任务运行中时侧边栏任务行 / 退出后都要有转圈提示；原来 APP 只有输入框状态，侧边栏与外部无任何动效。
- `app/src/agent/components/running-spinner.tsx`（新）：`RunningSpinner({size,color})`，8 个渐隐圆点绕圈（Animated.loop rotate 880ms linear + useNativeDriver，圆点用 rotate+translateY 绝对定位，跨 Android / Web；accessible + accessibilityLabel「正在运行」）。
- `app/src/agent/running.ts`（新）：模块级运行状态 store（`setAgentRunning` / `useAgentRunning` / `isAgentRunning`），供底栏等全局位置订阅。
- `AgentScreen.tsx`：`running` 变化时 `useEffect` 同步 `setAgentRunning`（unmount 且 running 时复位）；顶栏标题旁加 `RunningSpinner size 13`（不展开抽屉也能看到在跑）；左侧抽屉「置顶」「最近」当前任务行在 `active && running` 时右侧显示 spinner（替换原来的删除垃圾桶，反正运行中也不让删）；「查看更多 → 对话记录」sheet 中当前运行行用 spinner 替换对勾；新增 `headTitleRow` / `drawerTaskSpinner` 样式。
- `navigation.tsx`：`TabBar` 顶部无条件调用 `useAgentRunning()`（在隐藏底栏的提前 return 之前，保证 hooks 顺序稳定）；Agent 图标外包 `tabIconWrap`，运行中右上角叠 `RunningSpinner size 9`（`tabRunningBadge`），离开 Agent 页后底栏 Agent 图标上也能看到圈。
- 验证：`npx tsc --noEmit` 0 错；`backend/web.html` 重建（11,562,335 / gz 4,747,337）并分片上传生产；用同参数 8 点圆环做了 HTML 模拟截图（`.cache/call-shots/spinner-preview.png`，浅色/深色/标题旁/9px 四种尺寸都清晰可辨）。Web 端 Agent 页是「仅 Android APP 可使用」占位，真实转圈动效需装新 APK 真机确认（CI 随本次提交出包）。

### 加密导出升级 v2：APP 原生解密（2026-12-30 深夜，回应"导出文件里怎么有解密密钥"）
- 问题：v1 加密把随机口令混淆嵌在壳 HTML 里、由 WebView 前端解密，拿到 HTML 的人/AI 能抠出口令直接解密（被用户实测破解）。
- 方案（v2，`plugin-studio/encrypt.mjs` 重写）：导出文件 = 静态锁页 + `<script id="echox-enc-payload" type="application/json">` 密文 payload（v/k/iter/salt/iv/data），**没有口令、密钥和解密代码**；AES-256-GCM 密钥 = PBKDF2-HMAC-SHA256(hostKey, 随机 salt, 20000 次)，hostKey = HMAC-SHA256(APP 内置材料, 'echox-plugin:'+keyId)，AAD = 'echox-enc:'+keyId（搬运到别的 key 解密失败）。随机盐/IV 每次导出都新生成。`decryptEncryptedHtml()` 作为 Node 参考实现供测试。
- APP 原生解密（Kotlin `EchoxNativeModule.kt`）：新增 `Function("decryptPluginHtml") { html -> ... }` → `decryptPluginHtmlInternal`（正则取 payload → pluginHostKeyInternal → 手写 `pbkdf2Sha256`（HMAC-SHA256 循环，避免不同 ROM 的 SecretKeyFactory 差异）→ `AES/GCM/NoPadding` + `GCMParameterSpec(128, iv)` + AAD → 返回 JSON `{ok, html}` 或 `{ok:false,error}`）；`pluginHostKeyInternal` 的 Function 导出已删，密钥材料只在原生内部用，不再注入 WebView。
- JS/APP：`native.ts` 去掉 `pluginHostKey`，新增 `decryptPluginHtmlIfEncrypted(html)`（不含 `echox-enc-payload` 原样返回；非 Android/旧包报"需要安装新版 Echox APP"；解析原生 JSON）；`PluginRunScreen` 加载插件后先走原生解密得到 `viewHtml`（或 `decryptError`），WebView 只拿到明文 HTML；移除 `__ECHOX_KEY__` 注入（仍保留 `__ECHOX_HOST__=1` 供环境判断）。旧 v1 加密文件作废，需重新导出。
- 验证：`.cache/cdp-game.mjs` 重写加密部分后 26 项断言全过：静态锁页文案（含"原生层"）、浏览器无 canvas 无明文；导出文件里无 `crypto.subtle/partA/__ECHOX_KEY__/fromCharCode`、无宿主密钥；payload 仅 v/k/iter/salt/iv/data；`decryptEncryptedHtml` 解出 649KB 完整 HTML 并能在浏览器跑出游戏画面；改 key 搬运解密失败（Unsupported state/authenticate）、篡改密文 GCM 失败；`.cache/test-mcp-studio.mjs` 25 项全过（加密导出壳不含明文/解密代码）。`npx tsc --noEmit` 0 错；web 重建并上传生产。新的 `neon-rush.enc.html`（889,189 字节）已导出并替换到 `D:/Download/neon-rush.enc.html`（旧 v1 文件被覆盖，旧文件本来就能被破解）。
- 安全边界（回复用户时说明）：账号授权弹窗与用户信息来自 APP 原生（Alert/Inject），但模块内部用 `echox.getUser()/localStorage` 做的任何"校验"都是客户端，能被伪造；需要可信校验的逻辑必须放服务端。原生解密挡住的是"只拿到导出文件"的人；拿到 APK 逆向原生层仍可能还原，客户端加密不是绝对 DRM。真机需装新 APK 验证 Kotlin 解密（CI 编译后）。

### 授权头像 & 游戏头像显示（2026-12-30 深夜）
- 现象：用户反馈一键授权后游戏拿到 id 但没显示头像。原因：`echox.authorize()` / `__ECHOX_USER__` 里其实已带 `avatar`（user_self 返回的是 upload_url 绝对地址），但 `neon-rush.tsx` 此前只用昵称首字画圆形占位，从没渲染 `avatar` 图片。
- 修：`plugin-sdk/examples/neon-rush.tsx` 用 `avatarUrl` 渲染 `<img class="nr-avatar-img" src={avatarUrl} onError={...}>`（HUD 用户胶囊 + 菜单账号卡两处），加载失败或为空回退昵称首字；`.nr-avatar/.nr-account-avatar` 加 overflow hidden、`.nr-avatar-img` object-fit cover。版本 1.0.1（本地 id=10、生产 id=6 均已更新，666,423 字节；加密导出 890,125B 覆盖到 D:/Download/neon-rush.enc.html）。
- 宿主：`PluginRunScreen` 新增 `normalizeAvatar(url)`：http(s)/data/blob 原样，`//` 补 https，其他按 `apiBase()` 拼成绝对地址；`me`（注入 `__ECHOX_USER__`）与 auth 回包的 `publicUser.avatar` 都过一遍（WebView baseUrl 是虚拟域名，相对路径头像加载不到）。
- 验证：cdp-game 增至 27 项断言全过（新增：带 data URI 头像的用户 reload 后菜单卡片 + HUD 胶囊都出现 `.nr-avatar-img` 且 naturalWidth>0；截图 game-2b-avatar.png 可见红色圆形头像）；其他 26 项仍过；`tsc --noEmit` 0 错；web 重建上传。

### 修「打开 Agent 就闪退」：TabBar hooks 顺序（2026-12-30 深夜）
- 现象：用户报打开 Agent 界面即闪退。原因：`app/src/shared/navigation.tsx` 的 `TabBar` 把 `useHomeMode()` 写在 `if (state.routes[state.index]?.name === 'Agent') return null;` 之后（8f0096a 引入 Agent 提前返回时留下）。`BottomTabView` 每次渲染都调用同一个 `TabBar` 实例，切到 Agent 时 hook 少调一个，React 19 抛 error #300，安卓 release 直接闪退。
- 修：`useHomeMode()` 提前到所有 return 之前，与 `useSafeAreaInsets/useTheme/useAgentRunning` 一起无条件调用，并加注释；`AgentScreen` 新增的 `setAgentRunning` effect 与子组件 hooks 已复查，均在 return 之前。
- 验证：`npx tsc --noEmit` 0 错；esm.sh React 19.1 最小复现确认该写法抛 #300、改后不抛；`backend/web.html` 重建并上传生产；真机需装本次提交构建的新 APK 确认（CI 触发）。

### 加密导出 v3：服务端派生密钥 + 设备 Keystore 包裹（在线授权，首次后离线可用）（2026-12-30 深夜）
- 回应「v2 主密钥硬编码在 APK 里，拆包能解所有导出文件」：改为服务端主密钥 + 每设备不可导出密钥。
- 服务端：`app_config.plugin_secret`（64 位 hex，首次用到时随机生成落库，仓库 SQL 不写死）；`backend/server/api/plugins.php` 新增 `plugin_server_secret()` / `plugin_content_key()` / `api_plugin_key()`，路由 `POST /api/plugins/key`（需登录）：校验插件在架、设备公钥（SPKI base64）——用 `openssl_public_encrypt(... OPENSSL_PKCS1_OAEP_PADDING)` 把内容密钥（`HMAC-SHA256(serverSecret, 'echox-plugin-v3:'+key+':'+ver)`，hex）包裹后返回 `{key, ver, uid, algo:'RSA-OAEP-SHA1', wrapped}`。生产已同步 `server/index.php`、`server/api/plugins.php`。
- 导出（`plugin-studio/encrypt.mjs` 重写 v3）：payload `{v:3,k,ver,iv,data}`（无 salt/iter，内容密钥直接做 AES-256 密钥），AAD `echox-enc-v3:<k>:<ver>`（绑定插件 + 版本，防换 key / 改版本 / 回放）；`plugin-studio/secret.php` 直连同库（有 `server/config.php` 用生产库，否则本地 3307）读/生成主密钥，工坊 `server.mjs` 与 MCP `mcp-server.mjs` 导出加密时调用（失败返回「读取服务端插件密钥失败」）；工坊导出弹窗文案更新。
- APP 原生（Kotlin `EchoxNativeModule.kt`）：**删除** v2 的 `pluginHostKeyInternal`（内置材料）/ `pbkdf2Sha256` / `decryptPluginHtml`，APK 里不再有可直接复用的主密钥。新增 AndroidKeyStore 设备密钥 `echox_plugin_device_key_v1`（RSA-2048，SHA1/SHA256，OAEP，不可导出）与 `AsyncFunction`：`pluginDevicePubKey`（SPKI base64）、`pluginUnwrapKey`（`RSA/ECB/OAEPPadding` + `OAEPParameterSpec("SHA-1","MGF1",MGF1ParameterSpec.SHA1,...)` → 32 字节 hex）、`decryptPluginHtmlWithKey`（v3 校验 → AES/GCM + AAD 解密）。旧 v2 payload 报「不支持的加密版本」。
- JS/APP：`native.ts` 去掉 `decryptPluginHtmlIfEncrypted`，新增 `hasPluginCrypto` / `nativePluginDevicePubKey` / `nativePluginUnwrapKey` / `nativeDecryptPluginHtmlWithKey` 与存储统计接口；新增 `app/src/plugins/unlock.ts`：`unlockPluginHtml(rawHtml)` —— 明文直接返回；v3 先查本机缓存 `echox:plugin:keycache:v1`（`{key@ver: {uid, wrapped}}`，只认当前账号）→ 本机 Keystore 解包解密（离线）；没有/失效则 `POST /plugins/key` 换包裹（需 token）→ 解包解密 → 写缓存；失败信息区分未登录/联网失败/旧版 v2/密钥失效。`PluginRunScreen` 改为异步解锁，加载态显示「正在验证模块授权…」。
- 已重导出 `neon-rush` v1.0.3（v3 加密，890,118B）：`dist/neon-rush.enc.html`、`D:/Download/neon-rush.enc.html`、本地 plugins 表（id=10）与生产 plugins 表（id=6）均已更新（生产用生产库的 plugin_secret 单独加密）。
- 验证（本机）：本地 API `POST /plugins/key`：登录 200 + `wrapped` 用 Node RSA-OAEP(SHA1) 私钥解出 32B 密钥且等于 HMAC 期望值；未登录 401；不存在插件 404；坏公钥 400；空版本按空版本派生；另一把私钥解不开。`encrypt.mjs` 往返、错误 secret / 改 ver / 改 k / 篡改密文全部拒绝、缺 secret 拒绝导出、导出文件无明文无主密钥。`tsc --noEmit` 0 错。**未真机验证**：Kotlin Keystore 生成/解包/解密与 PHP OAEP 的端到端（需装新 APK 后首次打开 neon-rush 试）。

### 设置里的「存储空间」页面 + 自动清理（2026-12-30 深夜）
- 用户反馈 APP 存储占了 2G+，要微信那种存储空间页（分类占用条 + 各类清理按钮 + 自动清理）。
- 原生（`EchoxNativeModule.kt`）：`AsyncFunction storageReport`：`StatFs` 全盘/剩余；`app`（cacheDir+externalCache、codeCache、app_webview 各缓存目录合计、app_webview 总大小、filesDir、databases、shared_prefs、APK）、`echox`（EchoxDownload 根、Source Code、Plugins、Agent、Agent/user 的字节数与文件数）；`AsyncFunction clearStorageCache`：清 cacheDir / codeCache / externalCacheDir 内容 + app_webview 下 `Default/Cache、Code Cache、HTTP Cache、GPUCache、Service Worker/CacheStorage、ScriptCache、GrShaderCache、ShaderCache、Dawn*Cache`（保留 Local Storage / cookies，避免丢插件本地记录与登录态），返回释放字节数。
- JS：`app/src/shared/lib/storage-usage.ts`：`loadStorageUsage()` 归并为 cache / source / plugins / agent / appData / required 六类 + 其他应用/剩余；`clearCacheNow()`（原生清 + 业务缓存 `clearDataCache` + 请求日志 + expo-image 内存/磁盘缓存）；`clearSourceArchives()` / `clearPluginModules()`（nativeFs 列目录逐个 `deletePath`）；自动清理设置 `echox:storage:autoclean:v1`（默认开、阈值 300MB，可选 100MB/300MB/500MB/1GB）+ `runAutoCleanIfNeeded()`（启动 3.5s 后统计，缓存 ≥ 阈值才清，只清缓存）；`App.tsx` 挂载时调用。
- 页面：`app/src/shared/screens/account/StorageScreen.tsx`（路由 `Storage`，`navigation.tsx` 注册；设置页「通用」里原「清理缓存」行改为「存储空间」入口，删掉旧的 clearCache/clearing）。顶部分类占比条（Echox 已用 indigo / 其他应用琥珀 / 剩余浅灰）+ 大号已用空间 + 占手机比例；卡片：缓存（网页缓存/图片临时文件明细，可清理）、下载的源码（数量，可清理）、插件模块（数量，可清理，提示需重新下载）、Agent 工作区（含 user 大小，管理跳 Agent）、应用数据、必要文件；底部自动清理开关 + 阈值 chips + 上次清理时间。清理均有确认弹窗；Web 端显示「由浏览器管理」提示。
- 验证：`tsc --noEmit` 0 错；Web 重建并上传生产；Kotlin 统计/清理逻辑未真机验证（需新 APK 在手机上打开设置 → 存储空间看实际占用与清理效果）。

### 应用数据细分管理：明细页 + 受保护锁定 + 密码校验的一键清理（2026-12-31 凌晨）
- 用户看到「应用数据 2.16G」，怀疑是 Agent 历史遗留/附属文件，要求可点进去细分展示与清理；登录数据、设置项不可清理；一键清理要输入密码 + 确认弹窗。
- 定位：8f0096a 之前应用把 EchoxDownload（Source Code / Agent 工作区）放在私有文档目录 `files/EchoxDownload`，迁移到公共目录后旧数据留在 filesDir；更新包 `echox-update-*.apk`、保存图片也写在 filesDir 根目录 —— 这是「应用数据」占大头的最大嫌疑。
- 原生 Kotlin（`EchoxNativeModule.kt`）：`storageReport` 的 app 增加 `filesItems`（filesDir 第一层子项 name/bytes/count/dir，按大小倒序）、`dbFiles`、`prefsFiles`；新增 `AsyncFunction("deleteAppDataItem")`：只允许删 filesDir 下第一层子项，拒绝含 `/ \ ..` 的名字、拒绝 `RKStorage / *.db / *.sqlite* / databases / shared_prefs` 受保护命名，校验 canonical 路径在 filesDir 内，返回 `{ok, freed, removed}`。
- JS：`storage-usage.ts` 新增 `AppDataItem`（label/kind/deletable/hint），`usage.appData` 带 `items / cleanableBytes / cleanableCount / protectedBytes`；文档目录项自动识别「旧版私有目录 EchoxDownload」「更新安装包（.apk）」「保存的图片」「应用私有目录/文件」，数据库（RKStorage = 登录态 + 设置 + Agent 对话 + 插件记录）与偏好设置全部 deletable:false；新增 `deleteAppDataFile(name)`（前端先挡受保护命名）。`native.ts` 加 `nativeDeleteAppDataItem` 与类型；`api.ts` 加 `Api.verifyPassword(password)` → `POST /me/verify-password`。
- 后端：`backend/server/api/auth.php` 新增 `api_verify_password()`（require_user + password_verify 登录密码，错密码延时 300ms；只校验不改数据），路由 `POST /me/verify-password`；已上传生产（server/index.php、server/api/auth.php、server/api/plugins.php）。
- 页面：新 `StorageAppDataScreen`（路由 `StorageAppData`，主存储页「应用数据」卡片按钮改「管理」进入）：顶部合计 + 可清理/受保护 chips + 文档目录/数据库/偏好设置明细；「可清理的私有文件」逐项列出（图标 + 名称 + 文件数 + 说明 + 大小 + 删除按钮，删除有确认弹窗）；「登录与设置（受保护）」带锁只展示；底部固定「一键清理（X）」→ 确认弹窗列出将清理项 → 「验证登录密码」弹窗（secure 输入）→ 通过后逐项删除并刷新、提示释放大小。
- 验证：`tsc --noEmit` 0 错；本地 `POST /me/verify-password`：无 token 401、正确密码 200、错密码 400「登录密码不正确」、空密码 400（临时账号已清）；生产同路由 401 生效；web 重建上传。原生明细与删除未真机验证（需新 APK 在 设置 → 存储空间 → 应用数据 查看）。

### 更新安装包改下到公共目录 EchoxDownload/Update（2026-12-31 凌晨）
- 用户发现「应用数据 2.1G」全是更新安装包：旧逻辑先下到应用私有 `files/echox-update-<code>.apk`，再通过 SAF 复制到系统 Download（>120MB 还不复制），私有目录放非敏感大文件且用户删不掉。要求：私有目录只放敏感数据，更新包直接下到公共下载目录，新建 `EchoxDownload/Update`。
- 原生（`EchoxNativeModule.kt`）：`ensurePublicDirs` 增加 `"Update"`；`storageReport` 的 echox 增加 `update` 目录统计；新增 `Function("installApkFromPath")` + `installApkFromPathInternal`：校验 .apk、路径必须在 EchoxDownload 公共目录 / filesDir / cacheDir 内，用 `androidx.core.content.FileProvider`（authority `${applicationId}.echox.fileprovider`）生成 content:// 并带 FLAG_GRANT_READ_URI_PERMISSION 调起系统安装器。模块新增 `AndroidManifest.xml` 的 provider 与 `res/xml/echox_public_paths.xml`（external-path Download/EchoxDownload/ + files/cache）。
- `storage.ts`：新增 `UPDATE_DIR='Update'` / `UPDATE_PATH`，`ensurePrivateLayout` 返回 update 并创建目录，README 说明补 Update。
- `update.tsx`：删掉 SAF 选目录 + 复制（ensureDownloadDir / exportApkToDownloads / DOWNLOAD_DIR_KEY）；下载目标改为 `file:///storage/emulated/0/Download/EchoxDownload/Update/Echox-<versionName>.apk`（无公共目录权限时打开授权页并提示，不再下私有），下载前 `ensureStorageLayout()`；旧版私有目录断点记录自动清掉重下；`installApk` 优先走原生 `nativeInstallApk(path)`，非公共路径才回退 expo getContentUriAsync。下载完成文案显示 `Download/EchoxDownload/Update/Echox-x.y.z.apk`。
- 存储页：`storage-usage.ts` 新增 `update` 分类与 `clearUpdatePackages()`、`cleanupLegacyPrivateApks()`；StorageScreen 新增「APP 更新安装包」卡片（数量 + 大小 + 清理确认）；`App.tsx` 启动 3.5s 后自动清掉旧版留在私有目录的 `*.apk`（不依赖自动清理开关）。ToolsScreen 文案补 Update。
- 验证：`tsc --noEmit` 0 错；web 重建上传。原生下载到公共目录 + FileProvider 安装需真机实测（装新 APK 后点检查更新，确认包落在 EchoxDownload/Update 且能拉起安装器；如提示目录权限/安装被拦截再排查）。

### 修安卓系统返回键异常：要按两次 / 直接回主页（2026-12-31 傍晚）
- 现象：用安卓手势 / 导航箭头返回时，有些页面要按两次，而且落回主页而不是上一页；点页面里的 UI 返回箭头正常。
- 原因 1（主因）：`CommunityScreen` 为了「论坛里返回先回社区首页 Tab」注册了全局 `BackHandler`，但 CommunityScreen 在 Home tab 里一直挂载；它用 `[active, currentTab]` 做依赖，每次切论坛 Tab 都重新注册监听（BackHandler 后注册的先触发），压在下面的栈页面（帖子 / 私信 / 搜索等）按系统返回时被它先吃掉：第一次只是把被遮住的论坛 Tab 悄悄切回「首页」（看起来没反应），第二次才 pop 栈，落回去自然就是社区首页而不是原来的消息页。修：`useIsFocused()` 守卫，只有社区容器真正在最上层（Home tab 聚焦、栈顶没有别的页面）才注册监听；并在社区首页时通过新 prop `onRootBack` 交给 HomeScreen 处理（社区外壳 → 退回源码社区外壳 / 社区内容 → 退回源码内容），不再直接退出 APP。
- 原因 2：底部 Tab 默认 `backBehavior='firstRoute'`：在非首页 Tab 根页面按系统返回会直接跳回主页 Tab，而不是上一个访问过的 Tab。修：`Tab.Navigator` 加 `backBehavior="history"`，按访问历史回上一个 Tab，没有历史才退出。
- 另：键盘弹出时第一次系统返回是收起键盘（Android 标准行为），和 UI 返回不同，属正常。
- 验证：`tsc --noEmit` 0 错；web 重建上传；真机需装新 APK（v1.1.90）验证：社区消息 Tab → 私信页 → 返回应一次回到消息 Tab；消息 Tab 根页返回回社区首页，再返回回源码社区外壳；首页 → 工具 → 我的 在 Tab 根页返回按历史回上一个 Tab。

### 二维码体系（我的二维码 / 扫一扫）+ 完整群聊（微信 UI + QQ 管理）+ 后台群聊管理（2026-12-31）
- **二维码**：新增 `expo-camera`（~17.0.10，`barcodeScannerTypes: qr`，app.json 加插件并 `recordAudioAndroid:false`）与 `qrcode-generator`（纯 JS + View 逐行绘制，无原生 SVG 依赖）。
  - `app/src/shared/lib/qr.ts`：统一 `echox://` 协议 —— `user/<id>` 身份码、`topic/<id>`、`node/<id>`、`group/<id>?code=xxx`、`source/<id>`、`activity/<id>`；`parseEchoxQr` 同时识别 http(s) 链接与文本。
  - `components/qr-code.tsx`（QrCode）+ `components/share-qr.tsx`（微信风格二维码名片弹层：头像 + 昵称 + 二维码 + 说明）。
  - `screens/QrScanScreen.tsx`（路由 `QrScan`）：相机扫码（权限引导、闪光灯、取景框），识别到 echox:// 目标直接跳转（用户→UserProfile、帖子→ForumTopic、节点→ForumNode、群→GroupJoin、源码→SourceDetail、活动→ActivityDetail）；网址/文本显示结果卡（打开/复制/继续扫描）；底部手动粘贴解析（Web 端也提示不支持相机并可用粘贴）。
  - 入口：我的页面右上角二维码图标 + 菜单「我的二维码」（ShareQrModal，`echox://user/<id>`）；首页签到左侧新增扫码按钮；群资料页「群二维码」（`echox://group/<id>?code=<invite_code>`，管理员可刷新使旧码失效）；首页快捷入口「群聊」与我的页「群聊」进 GroupListScreen。
- **群聊后端**：`backend/database/upgrade_20261231_groups.sql`（+ schema.sql 追加）新建 `chat_groups / chat_group_members / chat_group_messages / chat_group_files`，`app_config` 增 `group_file_quota_mb`(默认20) / `group_max_members`(默认200)；已在本地与生产库建表。
  - `backend/server/api/groups.php` + `index.php` 路由（20 个）：群列表、建群（可带 member_ids 拉人）、群详情、改群资料/公告/加入方式/附件上限（群主）、刷新邀请码、成员列表、拉人（管理员直入；普通成员按 join_mode 直入/审批）、预览（不泄露邀请码）、加入、消息列表/发送（禁言与全员禁言拦截）、文件上传（`save_upload('groups')`，单文件 ≤ 生效额度，常见类型白名单）、设/取消管理员（群主）、单人禁言（管理员，分钟数 0=解除，最长 30 天，管理员不可禁言其他管理员/群主）、全员禁言、移出、改群昵称、审批入群、退群（群主不可退）、解散（群主）。全部写 system 消息提示。
  - 本地 + 生产端到端测试通过：建群/列表/详情/发消息/入群/禁言拦截/解禁/设管理员/全员禁言下管理员可发/公告与额度（权限校验：管理员不能改额度、不能禁群主）/匿名预览不泄露邀请码/刷新邀请码/移出/群主不可退/解散；生产测试群与临时 token 已清。
- **群聊前端**（`app/src/forum/screens/groups/`，路由 `ChatGroups / CreateGroup / GroupChat / GroupInfo / GroupJoin`）：
  - GroupListScreen：群列表（群头像首字色块、名称、人数、静音标、最后消息、时间、未读）、+ 建群、扫一扫加入；5s 轮询。
  - CreateGroupScreen：群名称/介绍、加入方式三选、搜索用户多选拉人、创建后跳群聊。
  - GroupJoinScreen：扫码/预览群资料 + 加入（已加入→进入群聊、待审核提示、仅邀请无码提示）。
  - GroupChatScreen：微信风格气泡（群昵称 + 群主/管理员/已禁言标识、RichText 表情、图片、语音 VoiceBubble、文件卡片点击下载、system 居中提示）；`MessageComposer` 加 `onPickFile`（＋面板「文件」：expo-document-picker 选文件上传群附件，客户端先按群额度拦截）；2.5s 增量轮询 + 每 15s 全量刷新（后台删消息也能同步）；被禁言/全员禁言替换输入栏为提示条；顶栏「…」进群资料。
  - GroupInfoScreen（4s 轮询）：群头卡、群二维码（ShareQrModal + 刷新二维码）、群公告/群名称/我的群昵称编辑弹窗、加入方式、附件额度（群主可设 0-200，0=跟随全局）、全员禁言开关；成员列表「管理」模式内联：设/取消管理员（群主）、禁言（分钟弹窗，0=解除）、移出群聊；待审核入群申请 同意/拒绝；退出群聊 / 解散群聊（群主）。
- **后台管理**：`backend/admin/app/Http/Controllers/Admin/GroupController.php` + `routes/admin.php`（8 条路由）+ `views/admin/groups.blade.php`（总览统计、全局附件默认/上限与最大成员设置、搜索群、列表快捷全员禁言/解散恢复）+ `group-show.blade.php`（群公告/附件上限/全员禁言/解散恢复、成员表内联禁言(分钟)/移出/审批、最近消息删除、群文件列表）+ layout 侧栏「群聊管理」。
- **返回键**：用户反馈「不止社区，论坛页面也一样」——根因是同一处：`CommunityScreen` 的 BackHandler 在 Home tab 下常驻，压在帖子/私信等论坛 Stack 页面时抢走系统返回键。v1.1.90 已用 `useIsFocused` 只在社区容器位于最上层时注册监听 + `onRootBack` 交回源码社区，Tab 返回改 `backBehavior='history'`（论坛页面同属被抢的栈页面，一并通过）；本版继续保留。
- 验证：`tsc --noEmit` 0 错；web 重建上传（约 11.1MB）；生产后端/群聊接口实测通过；真机需装新 APK 验证相机扫码、群聊附件上传、后台管理实时同步（轮询 2.5-4s）。

### 扫码相册识别 + 微信式消息中心 + WebSocket 实时 + 群公告/群资料独立页（2026-12-31 晚）
- **扫一扫支持相册**：`QrScanScreen` 底部新增相册按钮：`expo-image-picker` 选图 → `expo-camera.scanFromURLAsync(uri, ['qr'])` 本地识别，识别到走同一 `handleCode`；无结果提示「图片里没有识别到二维码」；网页端提示不支持。
- **WebSocket 实时网关**（`backend/ws/server.php`，纯 PHP 8 CLI 单进程 `stream_select`，不需要 Node/扩展）：同端口 7890 处理 `GET /ws?token=`（升级，直连 MySQL 校验 token 换 uid）、`POST /emit`（`X-Echox-Ws-Secret`，密钥文件 `ws/ws-secret.txt` 与 PHP `ws_secret()` 共用）、`GET /health`；支持按 uid 集合推送与 broadcast、30s ping 心跳。`bootstrap.php` 新增 `ws_secret()/ws_emit()`（短超时 fire-and-forget）；`server/api/ws.php` 提供 `/api/ws/verify`；`groups.php`（消息/上传/加人/审批/角色/禁言/全员禁言/移出/昵称/退群/解散/更新/头像）、`social.php`（DM）、`misc.php`（公共群聊发送/点赞/删除）均调用 `ws_emit`。生产已部署：`ws/server.php`、systemd `echox-ws.service`（active）、nginx `/ws` 反向代理（rewrite 文件追加 location，已 reload）；生产 `wss://app.miyuku.dpdns.org/ws` 端到端验证收到 `ready` + `group_update`（测试群/token 已清）。
- **APP 实时客户端**：`shared/lib/realtime.ts`（`connectRealtime/disconnectRealtime/addRealtimeListener`，从 `apiBase()` 推导 ws/wss，2s→15s 重连、25s ping、token 变更自动重连）；`App.tsx` 加 `RealtimeGate`；`GroupChatScreen` / `GroupInfoScreen` / `GroupMembersScreen` / `GroupNoticeScreen` 监听 `group_update`；`DMScreen` 监听 `dm_update`；`ChatScreen` 监听 `public_update`；`MessagesScreen` 监听三类事件防抖刷新；轮询降级为 10-12s 兜底。
- **会话偏好**：新表 `conversation_prefs`（user/scene dm|group/target_id/pinned/muted/hidden/unread_mark/updated_at；本地+生产已建）+ `server/api/conversations.php`（GET/POST `/conversations/prefs`）+ `api.ts` 方法。
- **消息中心（微信风）**：新 `forum/screens/MessagesScreen.tsx`（路由 `Conversations` 改指向它；`ProfileScreen` 菜单「私信」→「消息」并加「添加朋友」）：顶部 标题消息 + 搜索图标（搜索框按会话名/关键字过滤，联系人页按昵称账号过滤）+ ➕（深色下拉：发起群聊/添加朋友/扫一扫，Animated 弹出）；Animated 下划线切换「消息 / 联系人」两页；消息页 = 公共群聊（常驻最顶、不可删除隐藏）+ 群聊 + 私信混合列表，置顶底色/置顶标签/免打扰图标/未读角标（免打扰只显红点），长按会话弹 Animated 菜单：标为未读(读)/置顶(取消置顶)/消息免打扰/删除该聊天（`hidden=1` 只隐藏会话形式，不删好友与群；有新消息时 updated_at 晚于偏好更新时间会自动重新出现；联系人/群聊入口仍可打开）；群聊头像支持群头像图片；联系人页：新的朋友 / 群聊 / 社区公共群聊 入口 + 联系人列表（关注+粉丝+最近私信对象合并）。
- **添加朋友页**：`groups/AddFriendScreen.tsx`：搜索账号/昵称/ID（防抖 420ms 调 `/users/search`）、扫一扫、我的二维码、群聊入口；底部展示我的二维码大图 + 「我的账号：username」。
- **发起群聊重做**：`CreateGroupScreen` 微信风（右上角完成、搜索、顶部「选择一个已有的群」、联系人勾选列表、本地+远程搜索合并），自动用前 3 位成员昵称命名（过长截断，默认「群聊」），创建后进群聊。
- **群资料/管理独立界面**：`GroupInfoScreen` 重写为微信「聊天信息」：成员宫格（前 15 个 + 添加 + 查看全部/管理入口）、群聊名称（→`GroupEditScreen`）、群二维码（ShareQrModal + 刷新）、群公告（→`GroupNoticeScreen`）、群头像（管理员/群主点击换头像：`POST /groups/{id}/avatar` 支持 jpg/png/webp ≤6MB，`api_group_avatar` + `Api.groupUploadAvatar`；群列表/消息页/群信息/二维码弹层均显示）、群附件额度只读「XX MB（后台统一设置）」、我在群里的昵称（→ GroupEdit）、消息免打扰/置顶聊天开关（会话偏好）、全员禁言开关、群成员管理入口、退出/解散。新增 `GroupEditScreen`（群名称/公告/群昵称/禁言分钟数独立编辑页，替代弹窗）、`GroupNoticeScreen`（群公告独立详情页，管理员右上角编辑）、`GroupMembersScreen`（设/取消管理员、禁言/解除、移出、入群审批）、`GroupAddMembersScreen`（拉人勾选页）。
- **群附件额度只允许管理后台**：`api_group_update` 收到 `file_quota_mb` 直接 403「群附件额度只允许在管理后台统一设置」；APP 端移除额度编辑，仅展示；后台仍可改全局默认（`group_file_quota_mb`）和本群上限。
- **群聊页**：顶部公告条（megaphone + 单行公告 + chevron，点击进 `GroupNotice`）；WS 实时 + 12s 兜底轮询；其余气泡/文件/禁言逻辑保留。
- **后台**：`GroupController` 各操作后 `emitGroup()` 直接调本机 WS `/emit` 广播 `group_update`（失败静默，APP 端仍有轮询），删除消息等 2.5s 内同步；已上传生产。
- 验证：`tsc --noEmit` 0 错；本地 PHP WS 网关 + 生产 wss 端到端通过；本地会话偏好/额度限制/头像缺文件报错测试通过；web 重建上传（约 11.2MB）。
