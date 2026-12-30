# Echox 模块工坊（plugin-studio）

Echox 插件商店的本地开发工具：用 TSX 写模块，左边编辑、右边实时编译预览，满意后导出单文件 HTML 或一键发布到插件商店。
完整写法看教程 **[docs/plugin-development.md](../docs/plugin-development.md)**（工坊里点「编写教程」也能直接看）。

## 启动

```
node plugin-studio/server.mjs          # http://127.0.0.1:5190
node plugin-studio/server.mjs --port 5200
```

- 编辑器核心：本地内置的 Monaco（`public/vendor/monaco`，约 9.3MB，离线可用，不联网）
- 实时预览：手机尺寸 iframe，保存/切换项目自动编译；改代码 550ms 防抖后自动重编译
- 错误提示：语法错误 / 类型错误列在输出面板，点一下跳到编辑器对应行；编辑器里标红
- 项目文件：`plugin-studio/projects/<key>/main.tsx` + `plugin.json`（用户自己的项目，已被 .gitignore 忽略）
- 编译产物：`plugin-studio/dist/<key>.html`

## 功能

| 功能 | 入口 / 接口 |
| --- | --- |
| 新建 / 切换 / 删除项目 | 侧边栏 + 「新建项目」「插件信息」 |
| 编译 + 预览 | 输入时自动；`POST /api/compile` |
| 导出 HTML（普通 / 加密） | 「导出 HTML」弹窗选普通或加密 → `POST /api/project/export`（`encrypted: true` 产出 `<key>.enc.html`：AES-256-GCM，密钥由 APP 原生 Kotlin 层用内置材料按插件 key 派生（HMAC + PBKDF2，AAD 绑定 keyId）；导出文件里只有密文 + 静态锁页，没有口令 / 密钥 / 解密代码，浏览器打开只会看到锁页，APP 原生解密后才把明文 HTML 交给 WebView） |
| 内置库（Three.js） | 插件信息勾选「内置 Three.js」→ `plugin.json` 的 `libs: ["three"]`，编译时内联 `plugin-sdk/vendor/three.min.js`（608KB） |
| 发布到本地插件商店 | 「发布到插件商店」→ `POST /api/project/publish` → `publish.php` 写 plugins 表并上架 |
| 外部修改自动同步 | 每 2.5s 轮询，MCP 改了源码/元数据后工坊自动刷新（当前无未保存修改时） |
| 编写教程 | 「编写教程」抽屉，渲染 `docs/plugin-development.md` |

## MCP 工具（echox-plugin-studio）

已写入 `~/.workbuddy/mcp.json`（首次使用需在 WorkBuddy 连接器管理里点「信任」）：

```json
"echox-plugin-studio": {
  "command": "node",
  "args": ["D:/Echox_Quan/plugin-studio/mcp-server.mjs"]
}
```

共 10 个工具：`plugin_list_templates`、`plugin_create_project`、`plugin_list_projects`、`plugin_read_project`、`plugin_write_source`、`plugin_compile`、`plugin_export`（普通 / 加密导出）、`plugin_publish`、`plugin_tutorial`、`plugin_open_studio`。
写模块的标准顺序：`plugin_tutorial` 看教程 → `plugin_create_project` 建项目 → `plugin_write_source` 写/改源码（返回编译错误）→ `plugin_compile` 确认无错 → `plugin_publish` 发布（或让用户 `plugin_open_studio` 打开网页自己改）。

## 目录

```
plugin-studio/
  server.mjs        本地 HTTP 服务（零依赖）
  mcp-server.mjs    MCP stdio 服务（零依赖）
  compile.mjs       TSX 编译 + 类型检查 + 内置库内联 → 单文件 HTML（server / MCP 共用）
  encrypt.mjs       加密导出：AES-256-GCM 加密 + 仅 Echox APP 宿主内解密的壳 HTML
  projects.mjs      项目文件读写
  templates.mjs     内置模板（starter / todo / blank）
  publish.php       写 plugins 表并上架（默认本地库，服务器上自动用生产配置）
  public/           页面（index.html / studio.css / studio.js）+ vendor/monaco
  projects/         用户项目（gitignore）
  dist/             编译产物（gitignore）
```

## 测试

- `node .cache/cdp-studio.mjs`：无头 Chrome 走完整流程（Monaco 加载、TS 类型提示、预览交互、写坏源码报错+标红、修好实时刷新、保存、新建项目、切换、教程、插件信息、外部同步、删除项目），断言全过。
- `node .cache/test-mcp-studio.mjs`：MCP 协议全流程（initialize/tools/list/10 个工具/导出/加密导出/错误分支），断言全过。
- `node .cache/cdp-game.mjs`：示例 3D 小游戏（neon-rush）全流程 + 加密导出两种环境（普通环境锁住 / 带 Echox 宿主标记自动解密运行），18 项断言全过。
