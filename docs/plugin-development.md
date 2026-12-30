# Echox 模块开发教程（TSX 插件）

Echox 的「插件商店」里的东西本质上是 **云端下发的单文件 HTML**，由 APP 内置 WebView 直接加载运行，不用发版、不用重启。
你不需要手写 HTML/CSS/JS —— 用 **TSX** 写界面和逻辑，模块工坊（或命令行）会把它编译成自包含的单文件 HTML 再发布。

> 这套运行时是 Echox 自己写的轻量实现（约 17KB，零依赖），不是 React。语法和写法与 React 函数组件非常像，但只有下面文档里列出的能力，不要引入 react、antd 之类的第三方包。

---

## 1. 先看三条使用路径

| 你想做的事 | 用哪个 |
| --- | --- |
| 图形界面写代码、实时预览、一键发布 | 模块工坊：`node plugin-studio/server.mjs` → 打开 `http://127.0.0.1:5190` |
| 让 AI 帮你写 / 改 / 发布 | MCP 工具：`echox-plugin-studio`（`plugin_tutorial`、`plugin_write_source`、`plugin_publish` 等） |
| 命令行编译单个 TSX 文件 | `node scripts/build-plugin.mjs plugin-sdk/examples/todo.tsx --out out.html` |

模块工坊自带本地内置的 Monaco 编辑器（VS Code 的编辑核心），支持 TSX 高亮、`@echox/plugin` 类型提示与补全、左侧改代码右侧手机尺寸实时预览、错误列表点击跳行。

---

## 2. 第一个模块：从模板开始

在模块工坊点「新建项目」，填一个项目标识（例如 `water-tracker`，只能小写字母、数字、下划线、短横线，2-40 位），选「入门模板 · 随手记」，创建后得到 `main.tsx`：

```tsx
import { defineModule, useEffect, useState } from '@echox/plugin';

type Note = { id: number; text: string; at: number };
const STORE = 'echox.starter.notes.v1';

export default defineModule({
  // 模块名（也用于顶部标题，除非调用 echox.setTitle 改掉）
  name: '我的模块',
  // 全局 CSS 字符串，挂载时注入页面 <head>，类名建议加自己的前缀避免冲突
  css: `
    .st-wrap { padding: 20px 16px 32px; display: flex; flex-direction: column; gap: 14px; }
    .st-title { font-size: 20px; font-weight: 800; }
    .st-input { height: 44px; border: 1px solid #e2e8f2; border-radius: 12px; padding: 0 13px; }
  `,
  render() {
    const [draft, setDraft] = useState('');
    const [notes, setNotes] = useState<Note[]>([]);

    useEffect(() => {
      try {
        const raw = window.localStorage.getItem(STORE);
        if (raw) setNotes(JSON.parse(raw));
      } catch (e) {
        // 读不到就当空列表
      }
    }, []);

    const add = () => {
      const text = draft.trim();
      if (!text) {
        echox.toast('先写点内容再添加');
        return;
      }
      setNotes([{ id: Date.now(), text, at: Date.now() }, ...notes]);
      setDraft('');
    };

    return (
      <div class="st-wrap">
        <div class="st-title">我的模块</div>
        <input
          class="st-input"
          value={draft}
          placeholder="写点什么…"
          onInput={(e: any) => setDraft(e.target.value)}
        />
        <button onClick={add}>添加</button>
        {notes.map((n) => (
          <div key={n.id}>{n.text}</div>
        ))}
      </div>
    );
  },
});
```

几个要点：

- **入口**：`export default defineModule({ name, css, render })`，`render` 返回界面。
- **编译后没有 JSX**：`<div>` 会变成 `__echox.h('div', ...)`，这个全局变量由运行时提供，写代码时照着模板用就行。
- **状态变了自动重渲染**：调用 `setState` 之后整个 `render` 重新执行，diff 只更新变化的节点。
- **不加任何 import 也能用桥接**：全局 `echox` 就是宿主桥接对象（`window.echox`）。

---

## 3. 项目文件结构与元数据

模块工坊的一个项目长这样：

```
plugin-studio/projects/<key>/
  main.tsx        TSX 源码（你写的部分）
  plugin.json     插件信息（名称、版本、图标、颜色、分类…）
plugin-studio/dist/<key>.html    编译后的单文件模块（导出 / 发布时生成）
```

`plugin.json` 字段（后台插件商店里能填的都在这里）：

| 字段 | 说明 | 默认 / 规则 |
| --- | --- | --- |
| key | 唯一标识，也在 `plugin.json` 里 | 小写字母、数字、下划线、短横线，2-40 位 |
| name | 显示名称 | ≤ 60 字 |
| summary | 一句话简介（列表里显示） | ≤ 160 字 |
| description | 详细说明（详情页显示） | 纯文本，可多行 |
| category | 分类 | 默认「工具」，≤ 20 字 |
| icon | Ionicons 图标名，例如 `checkbox-outline`、`calculator-outline` | 默认 `extension-puzzle-outline` |
| color | 图标主题色 | `#RRGGBB`，默认 `#2563eb` |
| version | 版本号 | 数字和点，例如 `1.0.0`；发新版改它 |
| author | 作者署名 | 默认 `Echox Lab` |
| sort | 商店排序 | 0-9999，越小越靠前 |

---

## 4. TSX 语法规则

写法和 React 函数组件几乎一样，但记住这些边界：

- 只允许 `import ... from '@echox/plugin'`，引入其他模块在运行时会直接报错。
- 支持的 JSX 写法：
  - 标签名小写：`div`、`span`、`button`、`input`、`textarea`、`select`、`option`、`label`、`ul`、`li`、`svg` 等标准 HTML 标签。
  - 属性：`class` 和 `className` 都可以（编译后都变成 class）；`htmlFor` → for；`value`、`checked`、`disabled`、`placeholder`、`type` 等常规属性。
  - 事件：`onClick`、`onInput`、`onChange`、`onKeyDown`、`onKeyUp`、`onFocus`、`onBlur`、`onSubmit`、`onDoubleClick` 等以 `on` + 大写字母开头的属性，会绑定成 DOM 事件。
  - `style` 支持对象：`{ color: '#111', fontSize: 14, padding: '10px 12px' }`；数字会自动补 `px`（`opacity`、`zIndex`、`fontWeight`、`lineHeight`、`flex` 等无单位属性除外）。也可以直接写字符串。
- 列表渲染要加 `key`：`items.map(x => <li key={x.id}>{x.text}</li>)`，否则增删时可能复用错节点。
- 组件：可以写自己的函数组件 `function Row(props) { return <div>{props.label}</div>; }` 然后在 JSX 里用 `<Row label="x" />`；组件 props 里拿到的是 JSX 属性对象。
- Fragment：`<>...</>` 或 `<Fragment>...</Fragment>`。
- 受控输入框：`value={x}` + `onInput={(e) => setX(e.target.value)}`；不要用 `defaultValue` 期望它跟着状态走。
- 不要用 `dangerouslySetInnerHTML`、ref 转发、Context、Portals 这些 React 高级特性（没有实现）。
- TypeScript 只用来写类型，编译时会被擦除；类型错误会在模块工坊里红字提示，但能预览，真正发布前要清零。

---

## 5. Hooks：useState / useEffect / useRef / useMemo

| Hook | 用法 | 说明 |
| --- | --- | --- |
| `useState(初始值)` | `const [v, setV] = useState(0)` | 初始值可以是值或函数 `() => 初始值`（懒初始化，适合读 localStorage）；`setV` 接受新值或 `(prev) => next` |
| `useEffect(fn, deps?)` | `useEffect(() => { ...; return () => cleanup(); }, [deps])` | 渲染提交后执行；deps 变化才重跑；返回函数作为清理（定时器、监听器） |
| `useRef(初始值)` | `const timer = useRef<any>(null)` | 返回 `{ current }`，改它不会触发重渲染；适合存定时器 id、上一帧的值 |
| `useMemo(fn, deps)` | `const done = useMemo(() => items.filter(x => x.done), [items])` | 依赖不变就复用结果，适合派生数据 |
| `Fragment` | `<>...</>` | 多个根节点 |

规则（和 React 一样）：

1. **Hooks 只能在 `render` 函数体或自定义组件函数体内调用**，不能写在 `if`、`for`、事件回调里。`render` 里每次调用顺序必须一致。
2. `useEffect` 的依赖数组长度和顺序保持一致；不传 deps 每次渲染后都跑；传 `[]` 只跑一次（挂载后）。
3. 定时器一定要在 `useEffect` 里返回清理函数：

```tsx
useEffect(() => {
  const id = setInterval(() => setNow(Date.now()), 1000);
  return () => clearInterval(id);
}, []);
```

4. 在 `useEffect` 里 `setState` 异步更新是正常的，不会死循环；但如果依赖数组里放了自己每次都会新建的对象/数组，会无限重跑，注意保持引用稳定或对比具体字段。

---

## 6. 样式与适配

- 样式统一写在 `defineModule({ css: \`...\` })` 里，纯 CSS 字符串，挂载时注入 `<head>`。
- **类名前缀**：所有插件样式在同一页面里，给类名加模块前缀（`st-`、`td-`）避免和别的样式冲突。
- **移动端尺寸**：APP 里运行宽度约 360-390px，设计按 390 宽来做；内容超出靠页面滚动（WebView 自带滚动）。
- **安全区**：如果页面贴着底部放固定操作栏，用 `padding-bottom: max(16px, env(safe-area-inset-bottom))` 留出底部安全区。
- **主题**：`echox.getTheme()` 返回 `'light'` 或 `'dark'`（APP 当前注入的是 light）。想要深色适配可以在 render 里读它，或者给根节点加不同类名：

```tsx
const dark = echox.getTheme() === 'dark';
return <div class={dark ? 'page dark' : 'page'}>...</div>;
```

- 图片、字体不要引外链大文件；图标优先用文字/emoji/内联 SVG。外链图片在 WebView 里可以加载，但需要 https 且离线不可用。
- 字体栈参考：`font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;`。

---

## 7. 宿主桥接：window.echox

模块运行在 WebView 里没有原生能力，需要宿主帮忙的事情走 `echox`：

| 方法 | 作用 | 备注 |
| --- | --- | --- |
| `echox.toast(text)` | 弹一条宿主 toast | 最长 200 字；浏览器直接预览时由运行时本地弹出 |
| `echox.copy(text)` | 复制到系统剪贴板 | 宿主复制后会再提示「已复制」；最长 4000 字 |
| `echox.getUser()` | 当前登录用户 | `{ id, nickname, username, avatar, vip_level }`，未登录为 `null` |
| `echox.getTheme()` | 宿主深浅色 | `'light'` / `'dark'` |
| `echox.close()` | 关闭当前插件页面 | 等同点返回 |
| `echox.setTitle(title)` | 改顶部标题 | 最多 20 个字；不传则显示插件名 |

示例：

```tsx
const me = echox.getUser();
if (!me) {
  echox.toast('登录后才能同步哦');
}

const onCopy = () => {
  echox.copy('清单：\n' + items.map((x) => '· ' + x).join('\n'));
};

echox.setTitle('喝水打卡');
```

原理：APP 里 `echox.xxx` 通过 `window.ReactNativeWebView.postMessage({ type, ... })` 通知宿主处理；模块工坊的预览环境没有宿主，`toast` 用本地模拟，`getUser()` 返回一个预览用户（`预览用户 / id 10001`），`getTheme()` 跟随预览页右上角的浅色/深色开关。

> 不要在模块里直接调用 `ReactNativeWebView.postMessage` 发自定义消息，宿主目前只识别 toast / copy / close / setTitle 这几种类型。

---

## 8. 数据存储与网络

- **本地存储用 `localStorage`**：WebView 内持久化，卸载重装 APP 或清数据才会丢。key 建议带模块前缀，如 `echox.todo.v1`。存对象用 `JSON.stringify`，读的时候 `try/catch` 兜底：

```tsx
const load = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (e) {
    return fallback;
  }
};
```

- **网络请求**：可以用 `fetch` 请求公开的 https 接口，但受 WebView 跨域策略限制（跨域接口需要服务端允许 CORS），且插件内没有登录态 token 可直接用。纯工具类模块建议做成离线自包含。
- **没有原生能力**：不能调相机、文件系统、蓝牙、定位；需要这些能力的想法目前不适合做成 TSX 模块。

---

## 9. 编译、体积与报错

- 编译做的事：TypeScript 去类型 → JSX 转成 `__echox.h(...)` 调用 → 把模块 JS 和 `plugin-sdk/runtime.js`（约 17KB）内联进一个 HTML。
- 典型模块产物 19-27KB；后台限制单个模块 HTML ≤ 1MB，超过会保存失败。
- 模块工坊里有两种错误，输出面板会列出并标行号，点一下跳到对应位置：
  - **语法错误**（`语法错误：...`）：TSX 写坏了，无法编译，不刷新预览。
  - **类型错误**（`类型错误：...`）：类型对不上、引用了不存在的导出等。仍然会生成预览方便你边改边看，但**发布 / 导出会被拦住**，要先把错误清零。
- 运行时错误（比如 `undefined.foo`、组件渲染抛异常）会出现在预览的「编译与运行输出」里；`console.error` / `console.warn` 也会被收集到那里。
- 真机调试：在 APP 插件商店下载后打开即可运行；运行页右上角刷新按钮只重新挂载 WebView（热重载），不会重启 APP。

---

## 10. 发布

### 方式 A：模块工坊一键发布（写本地插件库）

点右上角「发布到插件商店」：自动编译 → 写到 `plugin-studio/dist/<key>.html` → 运行 `plugin-studio/publish.php` → 向 `plugins` 表 INSERT / UPDATE，并置 `status=1`（立即上架）。已存在同 key 就是更新版本。

也可以在 MCP 里让 AI 调用 `plugin_publish`，或手动执行：

```
node plugin-studio/server.mjs
php plugin-studio/publish.php <key>
```

发布脚本默认连接本地开发库（127.0.0.1:3307 / echox）；把项目放到宝塔生产服务器上时，如果存在 `server/config.php` 会自动改连生产库。

### 方式 B：导出 HTML 后台上架（线上生产）

1. 模块工坊点「导出 HTML」或在「插件信息」里改好元数据，得到 `plugin-studio/dist/<key>.html`。
2. 打开后台「设置 → 插件商店」，新建（或编辑已有）插件，填 key、名称、版本等信息，点「选择本地 HTML」选中刚导出的文件，保存并上架。
3. 后台也可以直接粘贴 HTML、填示例模板、在本地预览。

### 更新已发布的模块

- 改 `main.tsx` → 把 `plugin.json` 的 `version` 加一（例如 `1.0.0` → `1.1.0`）→ 重新发布。
- 后台列表会显示「有新版本可更新」；用户打开插件详情点「更新到 vX」即可，已安装用户的启用状态保留。
- APP 里的插件商店是云端目录，发布 / 上下架后 APP 刷新就能看到；下架不影响已经下载到本机的模块。

---

## 11. 常见坑清单

1. **Hooks 写在条件里**：`if (x) { const [a] = useState(0); }` 会出问题，移到 `render` 顶层。
2. **列表没加 key**：增删列表项时界面错位；用稳定 id（`Date.now()` 生成的 id 在插入时可行，编辑已有项要考虑唯一性）。
3. **受控输入框不更新**：写了 `value={x}` 却只绑 `onChange` 也能触发；但没写 `value` 就不是受控的，状态会被输入框自己覆盖。
4. **`useEffect` 依赖写错**：依赖数组里放每次新建的对象会导致无限执行；什么都不发改成 `[]` 才是只执行一次。
5. **定时器没清理**：页面关闭或依赖变化时没有 `clearInterval`，会泄漏并报错；务必 return 清理函数。
6. **类名太通用**：`.card`、`.title`、`.row` 这类短类名很容易和其他样式撞车，统一加模块前缀。
7. **引入外部包**：`import dayjs from 'dayjs'` 编译不报错，运行时直接抛「TSX 插件不支持引入外部模块」。
8. **类型错误直接发布**：发布前把输出面板里的错误清掉；`any` 可以用在事件参数上（`(e: any)`）。
9. **localStorage 数据没兜底**：JSON 解析失败或旧版本数据字段变了导致白屏，读写都包 `try/catch` 并给默认值。
10. **模块太大**：内联 base64 图片或大段 JSON 很容易超过 1MB 上限，尽量用代码/emoji/SVG 绘制。
11. **`window.alert` / `confirm`**：WebView 里样式很丑且可能被拦截，提示统一用 `echox.toast`，确认用页面内自定义弹层。
12. **页面底部被遮挡**：固定底栏记得留 `env(safe-area-inset-bottom)`。

---

## 12. 完整示例：待办清单（todo.tsx）

完整源码在 `plugin-sdk/examples/todo.tsx`（约 7KB），模块工坊新建项目选「完整示例 · 待办清单」可直接打开。它演示了：

- `useState` 懒初始化：首次渲染从 `localStorage` 读待办列表；
- `useEffect`：列表变化时写回 `localStorage`；
- `useMemo`：按筛选条件（全部 / 进行中 / 已完成）派生展示列表、统计未完成数；
- 受控输入框 + 回车添加；列表渲染加 `key`；筛选 tab 点击切换类名；
- `echox.toast` 提示、`echox.copy` 复制清单文本；
- 样式集中写在 `css` 字符串里，类名统一 `td-` 前缀。

读懂它之后，改一改文案、换一换颜色、加一个「置顶」字段，就是你的新模块了。

---

## 13. 速查表与发布前检查

```
# 命令行编译（不打开网页也行）
node scripts/build-plugin.mjs plugin-sdk/examples/todo.tsx --out .cache/plugins/todo.html --title 待办清单

# 模块工坊（Monaco 编辑器 + 实时编译预览）
node plugin-studio/server.mjs            # http://127.0.0.1:5190

# MCP 工具入口（已配置到 ~/.workbuddy/mcp.json 的 echox-plugin-studio）
node plugin-studio/mcp-server.mjs
```

MCP 工具一览：`plugin_list_templates`、`plugin_create_project`、`plugin_list_projects`、`plugin_read_project`、`plugin_write_source`、`plugin_compile`、`plugin_publish`、`plugin_tutorial`、`plugin_open_studio`。

发布前检查：

- [ ] 模块工坊输出面板 0 个语法 / 类型错误，预览里点一遍主要流程没有报错
- [ ] `plugin.json` 的 name、summary、version、icon、color 都填好了
- [ ] 预览里 `echox.toast`、`echox.copy` 等桥接调用符合预期
- [ ] 产物大小远小于 1MB（工坊顶部会显示 KB 数）
- [ ] 新版本发布前改过 version
- [ ] 真机上到插件商店下载后能正常运行（工坊预览通过不等于真机一定过，涉及 Android WebView 差异时以真机为准）
