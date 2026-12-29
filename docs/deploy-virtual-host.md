# Echox 虚拟主机部署方案（主站 + 后台双子域）

> 适用场景：只有一台虚拟主机、一个 MySQL，不想为管理后台单独买服务器。
> 做法：同一个主机账号下绑定两个站点（主域名 + 后台子域名），分别指向同一份源码里的两个目录，后台 `.env` 天然位于文档根之外。

## 1. 架构

| 站点 | 域名示例 | 网站目录 | 运行目录 |
| --- | --- | --- | --- |
| 主站 | `https://api.example.com` | `backend` | `/`（根） |
| 后台 | `https://admin.example.com` | `backend/admin` | `/public` |

请求走向：

```text
主域名 /                 → backend/download/index.html   （发布页）
主域名 /web.html         → backend/web.html              （网页版单文件，约 8 MB）
主域名 /api/*            → backend/server/index.php      （接口）
主域名 /uploads/*        → backend/storage/uploads/*     （头像、源码包）
主域名 /server/*         → 403
主域名 /database/*       → 403
主域名 /storage/*        → 403
主域名 /admin/*          → 404（后台只走子域名）

后台域名 /               → backend/admin/public/index.php（Laravel）
后台域名 /admin/login    → 后台登录
后台域名 /.env           → 404（在文档根之外）
```

关键点：`backend/admin/.env`、`vendor/`、`storage/` 都在 `backend/admin/public` 的上一级，Web 服务器看不到。

---

## 2. 上传前准备

### 2.1 需要上传（主站目录 `backend`）

| 路径 | 说明 |
| --- | --- |
| `backend/web.html` | 网页版单文件，约 8 MB。构建产物，被 `.gitignore` 忽略，必须手动上传 |
| `backend/download/` | 发布页 `index.html` 与 `icon.png` |
| `backend/server/` | 接口源码 |
| `backend/storage/uploads/` | 上传目录，需可写 |
| `backend/storage/logs/` | 日志目录，需可写 |
| `backend/database/` | SQL 脚本（被重写规则禁止外部访问） |
| `backend/router.php` | 本地 `php -S` 用，虚拟主机不需要执行，可留可删 |
| `backend/admin/` | 整个后台目录（含 `vendor/`、`public/assets/`） |

### 2.2 不需要上传

`app/`、`scripts/`、`node_modules/`、`.tools/`、`app/dist-web/`。

### 2.3 两个容易漏的文件

- `backend/web.html`：Git 不跟踪，重新构建命令见第 7 节。
- `backend/admin/vendor/`：Git 不跟踪。服务器能跑 Composer 就在服务器执行 `composer install --no-dev --optimize-autoloader`；不能跑就把本地 `vendor` 打包上传（小文件多，建议 zip 上传后解压）。

### 2.4 不要上传本机的 `.env`

`backend/admin/.env` 保存本机数据库密码与 `APP_KEY`。首次部署请在服务器上由安装向导生成，不要把本机文件直接传上去。

---

## 3. 主站配置

### 3.1 PHP 环境

- PHP 8.2（最低 8.1），扩展：`pdo_mysql`、`mbstring`、`fileinfo`、`openssl`、`curl`、`json`、`gd`（可选，图片处理）。
- 参数建议：
  - `upload_max_filesize = 64M`
  - `post_max_size = 64M`
  - `max_execution_time = 120`
  - `memory_limit = 256M`
- Nginx 站点额外加：`client_max_body_size 64m;`

### 3.2 数据库

1. 在主机面板创建数据库与账号，字符集选 `utf8mb4`。
2. 修改 `backend/server/config.php`：

```php
'db' => [
    'host' => 'localhost',   // 虚拟主机一般就是 localhost
    'port' => 3306,          // 不是本地的 3307
    'name' => '你的库名',
    'user' => '你的库账号',
    'pass' => '你的库密码',
    'charset' => 'utf8mb4',
],
```

3. 建表方式（二选一）：

**推荐：浏览器打开后台安装向导** `https://admin.example.com/install.php`，填数据库与管理员账号。空库时向导只执行 `schema.sql`（已含全部 50 张表、字段与初始数据，一次到位，不再补跑 upgrade 脚本）；检测到已有 `users` 表时只跑 `backend/database/` 下的增量 `upgrade_*.sql`（重复对象自动跳过，不覆盖数据）。装完把 `public/install.php` 删掉。

**手动（phpMyAdmin 导入）**：空库只导入 `schema.sql` 即可（完整 50 张表 + 初始数据，不再需要再导 `upgrade_*.sql`）；它带 DROP TABLE，**已有数据的库千万别再跑**。已有数据的站点升级只导入本次新增的 `backend/database/upgrade_*.sql`；`upgrade_20261217_chat_images.sql` 依赖 `forum_replies`，如提示表不存在放到 `upgrade_20261217_forum*.sql` 之后再导一次即可。

注意：

- `schema.sql` 现在是完整安装脚本：50 张表（含 `app_config`、通知、论坛社区、红包、双币种钱包等）以及初始配置、类型、角色、充值档、券、论坛节点与横幅，空库跑完即用。
- 改表结构的约定：先改 `schema.sql`（新装全量），同时新增一份 `upgrade_YYYYMMDD_说明.sql`（只给已有数据的老站升级用），并在 `schema_manifest.php` 登记新表/字段。
- 如果库名不叫 `echox` 也没关系：`schema.sql` 不带 `CREATE DATABASE`/`USE`，直接导入你选的库即可。
- 老站升级后，登录后台进 **设置 → 数据检查**，能看到哪些升级表/字段还没装；缺了直接点「一键补装缺失的升级」，只跑缺失项对应的脚本，不会动已有数据。

### 3.3 重写规则

#### Apache（把 `.htaccess` 放在 `backend` 根目录）

```apache
DirectoryIndex index.html

<IfModule mod_rewrite.c>
RewriteEngine On
RewriteBase /

# 根路径打开发布页
RewriteRule ^$ download/index.html [L]

# 接口
RewriteRule ^api(/.*)?$ server/index.php [L,QSA]

# 上传文件
RewriteRule ^uploads/(.*)$ storage/uploads/$1 [L]

# 后台只走子域名；源码、数据、日志目录禁止直接访问
RewriteCond %{THE_REQUEST} \s/+admin(/|\s) [NC,OR]
RewriteCond %{THE_REQUEST} \s/+server(/|\s) [NC,OR]
RewriteCond %{THE_REQUEST} \s/+database(/|\s) [NC,OR]
RewriteCond %{THE_REQUEST} \s/+storage(/|\s) [NC]
RewriteRule ^ - [F,L]
</IfModule>

# 禁止访问 .env、.git、.user.ini 等点文件
<FilesMatch "^\.">
  <IfModule mod_authz_core.c>
    Require all denied
  </IfModule>
</FilesMatch>
```

#### Nginx（粘贴到站点「伪静态」）

```nginx
# 根路径打开发布页
location = / {
    rewrite ^ /download/index.html last;
}

# 接口入口
location /api/ {
    rewrite ^ /server/index.php last;
}

# 上传文件，路径换成站点真实绝对路径
location /uploads/ {
    alias /www/wwwroot/echox/backend/storage/uploads/;
}

# 后台只走子域名
location ^~ /admin/ {
    return 404;
}

# 只允许接口入口，其余源码 404
location ~ ^/server/(?!index\.php) {
    return 404;
}

# 数据与日志目录
location ~ ^/(database|storage)/ {
    return 404;
}

# 点文件保护
location ~ /\.(?!well-known) {
    return 404;
}
```

> 主站的 `web.html` 是 8 MB 静态文件，Nginx 可开启 `gzip on; gzip_types text/html text/javascript application/javascript;` 降低传输量。

### 3.4 目录权限

- Linux 面板：所有者 `www`（或 `nginx`/`apache`，按主机而定），目录 `755`，`storage/uploads` 与 `storage/logs` 设为 `775`。
- Windows 主机：给 `IIS_IUSRS` 或应用池账号「修改」权限。

---

## 4. 后台站点配置

### 4.1 站点指向

- 网站目录：`backend/admin`
- 运行目录：`/public`

这样 Laravel 需要的 `../vendor`、`../storage` 都在站点目录内，而 `.env` 仍不在文档根里。

> 如果面板的「防跨站攻击 / open_basedir」只允许访问运行目录，需要把它放宽到 `backend/admin`，否则 Laravel 读不到 `vendor` 与 `storage`，会直接 500。

### 4.2 首次安装

1. 确认 `backend/admin/.env` 不存在（若上传了本机文件，先备份后删除）。
2. 确认 `backend/database/` 与 `admin` 同级（安装向导按 `../database` 读取 SQL）。
3. 浏览器打开：

```text
https://admin.example.com/install.php
```

4. 填写数据库地址、库名、账号密码、管理员用户名与密码。
5. 安装向导会：
   - 生成 `backend/admin/.env`（含 `APP_URL`、`APP_KEY`、数据库配置）
   - 空库时执行 `schema.sql`（完整 50 张表与初始数据，一次到位）
   - 写入管理员账号到 `admin_users`
   - 生成 `storage/installed.lock`
6. 安装完成后登录：

```text
https://admin.example.com/admin/login
```

7. 空库安装到第 5 步已经齐了，不用再导 `upgrade_*.sql`；只有已有数据的老站升级时才按需导入，或在后台「数据检查」里补装。
8. 装好后建议删除或改名 `public/install.php`，避免暴露安装入口。

### 4.3 `.env` 检查

确认 `backend/admin/.env` 至少包含：

```ini
APP_ENV=production
APP_DEBUG=false
APP_URL=https://admin.example.com

DB_CONNECTION=mysql
DB_HOST=localhost
DB_PORT=3306
DB_DATABASE=你的库名
DB_USERNAME=你的库账号
DB_PASSWORD=你的库密码
```

并在部署完成后验证：

```bash
curl -I https://admin.example.com/.env
```

必须返回 403 或 404。若返回 200，说明运行目录指错了，立即修正并更换数据库密码。

---

## 5. 部署验证清单

```bash
# 发布页
curl -I https://api.example.com/
# 期望：200，Content-Type: text/html

# 网页版单文件
curl -I https://api.example.com/web.html
# 期望：200，长度约 8 MB

# 接口
curl -s "https://api.example.com/api/app/version?version_code=0"
# 期望：JSON，包含 latest_code / mirrors / agreement_version

# 源码与数据不可访问
curl -I https://api.example.com/server/config.php     # 403
curl -I https://api.example.com/database/schema.sql   # 403
curl -I https://api.example.com/storage/logs/         # 403/404

# 后台隔离
curl -I https://api.example.com/admin/                # 404
curl -I https://admin.example.com/.env                # 403/404
curl -I https://admin.example.com/admin/login         # 200
```

浏览器再确认：

1. 主域名打开是发布页，版本号、APK 下载、镜像列表正常。
2. 点「网页版体验」进入 `/web.html`，加载页走完出现协议弹窗，同意后进入首页。
3. 网页版注册/登录、签到、消息等功能可用（接口走同源 `/api`）。
4. 后台能登录，用户、内容、充值、设置页面正常。

---

## 6. 常用面板配置示例（宝塔）

**主站**

- 网站目录：`/www/wwwroot/echox/backend`
- 运行目录：`/`
- PHP：8.2
- 伪静态：粘贴 3.3 的 Nginx 规则

**后台**

- 网站目录：`/www/wwwroot/echox/backend/admin`
- 运行目录：`/public`
- PHP：8.2
- 伪静态：使用面板自带的 Laravel 规则（`try_files $uri $uri/ /index.php?$query_string;`）

两个站点使用同一个数据库账号，不需要重复建库。

---

## 7. 后续更新流程

| 更新内容 | 操作 |
| --- | --- |
| 网页版 | 本地执行 `powershell -ExecutionPolicy Bypass -File scripts\build-web.ps1`，上传新的 `backend/web.html`，浏览器强刷 |
| 接口 | 上传 `backend/server/` 中改动的文件 |
| 发布页 | 上传 `backend/download/index.html` |
| 后台代码 | 上传 `backend/admin/` 中改动的文件；若 `composer.json` 变了，重新 `composer install` |
| 数据库 | 老站升级：导入新的 `backend/database/upgrade_*.sql`（或后台「数据检查」一键补装）；新装直接用最新的 `schema.sql` |
| 后台页面不更新 | 删除 `backend/admin/storage/framework/views/*.php` 缓存 |

---

## 8. 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `/api/*` 返回 404 | 重写未生效 | Apache 确认 `AllowOverride All`；Nginx 确认伪静态已保存并重载 |
| 首页 403 或目录列表 | 没有默认页且规则未命中 | 检查 `RewriteRule ^$` 或 `location = /` 是否存在 |
| 接口 500 | 数据库配置错误或缺少 `pdo_mysql` | 核对 `server/config.php`，确认扩展已启用 |
| 上传文件 404 | `/uploads` 映射缺失或目录不可写 | 检查重写/alias 与 `storage/uploads` 权限 |
| 后台 500 | `vendor` 未上传、`storage` 不可写、`APP_KEY` 为空 | 补 `vendor`、给 `storage` 与 `bootstrap/cache` 写权限、重新生成 `.env` |
| 后台登录 419 | session 目录不可写 | 检查 `backend/admin/storage/framework/sessions` 权限 |
| 网页版一直停在加载页 | `web.html` 未上传完整，或被 CDN 改写 | 确认文件约 8 MB；CDN 关闭 HTML 改写或对 `/web.html` 直连 |
| `.env` 能被下载 | 后台运行目录指到了 `admin` 而不是 `admin/public` | 修正运行目录，并更换数据库密码 |
| 后台报 open_basedir 限制 | 防跨站只允许 `public` | 把 open_basedir 放宽到 `backend/admin` 或关闭防跨站 |

---

## 附录 A：面板无法设置「运行目录」时的兜底（仅 Apache）

若主机只允许指定一个网站根目录、不能选 `public`，可在 `backend/admin/` 下放 `.htaccess`，把所有请求转发进 `public`：

```apache
RewriteEngine On
RewriteRule ^(.*)$ public/$1 [L]

<FilesMatch "^\.">
  <IfModule mod_authz_core.c>
    Require all denied
  </IfModule>
</FilesMatch>
```

Nginx 没有 `.htaccess`，必须使用面板的「运行目录」或独立子域名站点，不要把 Laravel 的 `public` 内容硬搬到根目录（`public/index.php` 里的 `__DIR__.'/../vendor/autoload.php'` 会失效）。

---

## 9. 单站点根目录部署（主站 + 后台共用同一目录，实测方案）

当宝塔面板里主域名与 `myadmin` 子域名指向同一个网站目录 `backend` 时（没有单独的「运行目录」可设），用根目录的统一入口 `backend/index.php` 按 Host 分发：

- `myadmin.*` 子域名 → 交给 `admin/public/index.php`（Laravel 后台）
- 主域名 `/api/*` → 交给 `server/index.php`
- 主域名 `/` → 输出 `download/index.html` 发布页
- 其它路径 → 404

### 9.1 需要上传到站点根目录的文件

`index.php`、`index.html`（= `download/index.html`）、`web.html`、`download/`、`server/`、`database/`、`storage/`、`admin/`（含 `vendor/`、`admin/.env`）。
`server/config.php` 改成生产库信息；`admin/.env` 至少包含 `APP_URL=https://myadmin.域名`、`ECHOX_API_BASE=https://主域名`、`DB_*`、`APP_KEY`、`SESSION_DRIVER=file`、`CACHE_STORE=file`。

### 9.2 Nginx 伪静态（宝塔：网站 → 设置 → 伪静态，整段粘贴保存）

```nginx
# 统一入口：静态文件直出，其余交给根目录 index.php
location / {
    try_files $uri $uri/ /index.php?$query_string;
}

# 上传文件
location ^~ /uploads/ {
    alias /www/wwwroot/app.echoxpro.cc/storage/uploads/;
}

# 后台静态资源（admin/public/assets）
location ^~ /assets/ {
    root /www/wwwroot/app.echoxpro.cc/admin/public;
    expires 7d;
}

# 后台目录只允许 myadmin 子域走统一入口，禁止直接读文件
location ^~ /admin/ {
    if ($host !~* ^myadmin\.) { return 404; }
    rewrite ^ /index.php last;
}

# 源码 / 数据 / 日志禁止外网直接访问
location ^~ /server/   { return 404; }
location ^~ /database/ { return 404; }
location ^~ /storage/  { return 404; }
```

保存后验证：

```bash
curl -s https://app.域名/api/health                       # {"success":true,...}
curl -I https://app.域名/                                  # 200（发布页）
curl -I https://myadmin.域名/admin/login                   # 200（后台登录页）
curl -I https://myadmin.域名/assets/admin.css              # 200
curl -sI https://app.域名/server/config.php                # 404
curl -sI https://app.域名/database/schema.sql              # 404
```

> 未配置伪静态前，也可以用 `/index.php/api/health`、`https://myadmin.域名/index.php/admin/login` 临时访问；客户端与后台登录后的跳转默认走干净路径，因此伪静态必须配置。

> 源码包目录 `/uploads/sources/` 必须禁止直连（付费下载走 `/api/files/source` 短期签名地址）：

```nginx
location ^~ /uploads/sources/ { return 403; }
```
