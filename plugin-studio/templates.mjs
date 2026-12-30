/**
 * 新建项目时的内置模板：每个模板返回 { source, meta }，meta 里是建议的插件元数据。
 */
import fs from 'node:fs';
import path from 'node:path';
import { SDK_DIR } from './compile.mjs';

const STARTER = `import { defineModule, useEffect, useState } from '@echox/plugin';

/** 入门模板：一条随手记。改这里的文字、样式和逻辑，右边会实时预览。 */
type Note = { id: number; text: string; at: number };

const STORE = 'echox.starter.notes.v1';

export default defineModule({
  name: '我的模块',
  css: \`
    .st-wrap { padding: 20px 16px 32px; display: flex; flex-direction: column; gap: 14px; }
    .st-title { font-size: 20px; font-weight: 800; letter-spacing: -.2px; }
    .st-sub { font-size: 12px; color: #6b7280; line-height: 1.6; margin-top: 4px; }
    .st-row { display: flex; gap: 8px; }
    .st-input { flex: 1; height: 44px; border: 1px solid #e2e8f2; border-radius: 12px; padding: 0 13px; font-size: 14px; outline: none; background: #fff; color: #111827; }
    .st-input:focus { border-color: #93b4f7; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
    .st-btn { height: 44px; padding: 0 16px; border: 0; border-radius: 12px; background: #111827; color: #fff; font-size: 13.5px; font-weight: 700; }
    .st-btn:active { opacity: .8; }
    .st-list { display: flex; flex-direction: column; gap: 8px; }
    .st-item { display: flex; align-items: center; gap: 10px; padding: 12px 13px; border-radius: 13px; background: #fff; border: 1px solid #eef1f6; }
    .st-text { flex: 1; font-size: 14px; line-height: 1.5; word-break: break-word; }
    .st-time { font-size: 10.5px; color: #9ca3af; }
    .st-del { border: 0; background: transparent; color: #cbd5e1; font-size: 16px; padding: 2px 4px; }
    .st-empty { padding: 22px 0; text-align: center; font-size: 12.5px; color: #9ca3af; }
  \`,
  render() {
    const [draft, setDraft] = useState('');
    const [notes, setNotes] = useState<Note[]>(() => {
      try {
        const raw = window.localStorage.getItem(STORE);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? (parsed as Note[]) : [];
      } catch {
        return [];
      }
    });

    useEffect(() => {
      try {
        window.localStorage.setItem(STORE, JSON.stringify(notes));
      } catch {
        // localStorage 不可用时忽略
      }
    }, [notes]);

    const add = () => {
      const text = draft.trim();
      if (!text) {
        echox.toast('先写点内容再添加');
        return;
      }
      setNotes([{ id: Date.now(), text, at: Date.now() }, ...notes]);
      setDraft('');
      echox.toast('已记下来');
    };

    const remove = (id: number) => setNotes(notes.filter((n) => n.id !== id));

    return (
      <div class="st-wrap">
        <div>
          <div class="st-title">我的模块</div>
          <div class="st-sub">在左边改 main.tsx，右边实时预览；满意后点「导出 HTML」或「发布」。</div>
        </div>
        <div class="st-row">
          <input
            class="st-input"
            value={draft}
            placeholder="写点什么…"
            onInput={(e: any) => setDraft(e.target.value)}
            onKeyDown={(e: any) => {
              if (e.key === 'Enter') add();
            }}
          />
          <button class="st-btn" onClick={add}>添加</button>
        </div>
        <div class="st-list">
          {notes.length ? (
            notes.map((n) => (
              <div class="st-item" key={n.id}>
                <span class="st-text">{n.text}</span>
                <span class="st-time">{new Date(n.at).toLocaleString()}</span>
                <button class="st-del" onClick={() => remove(n.id)}>×</button>
              </div>
            ))
          ) : (
            <div class="st-empty">还没有内容，先添加一条试试</div>
          )}
        </div>
      </div>
    );
  },
});
`;

const BLANK = `import { defineModule } from '@echox/plugin';

/** 空白模块：最小可运行骨架。 */
export default defineModule({
  name: '新模块',
  css: \`
    .page { padding: 20px 16px; display: flex; flex-direction: column; gap: 8px; }
    .title { font-size: 20px; font-weight: 800; }
    .sub { font-size: 12px; color: #6b7280; }
  \`,
  render() {
    return (
      <div class="page">
        <div class="title">新模块</div>
        <div class="sub">从这里开始写你的界面和逻辑。</div>
      </div>
    );
  },
});
`;

export const TEMPLATE_LIST = [
  { id: 'starter', name: '入门模板 · 随手记', desc: '输入框 + 列表 + localStorage + toast，演示常用写法', icon: 'sparkles-outline' },
  { id: 'todo', name: '完整示例 · 待办清单', desc: 'useState / useEffect / useMemo、筛选、复制、本地保存', icon: 'checkbox-outline' },
  { id: '3d', name: '3D 小游戏 · 霓虹疾跑（Three.js）', desc: 'TSX + Three.js 跑酷，含 APP 一键授权账号；自动启用内置 Three.js', icon: 'game-controller-outline' },
  { id: 'blank', name: '空白模块', desc: '最小可运行骨架，只留标题和说明', icon: 'document-outline' },
];

export function getTemplate(id) {
  if (id === '3d') {
    const gamePath = path.join(SDK_DIR, 'examples', 'neon-rush.tsx');
    const source = fs.readFileSync(gamePath, 'utf8');
    return {
      source,
      meta: {
        name: '霓虹疾跑 3D',
        summary: 'Three.js 写的 3D 霓虹跑酷：变道、跳跃、吃能量块，APP 一键授权后把最高分存到账号。',
        description: '全程 TypeScript + Three.js 的 3D 小游戏模板。内联 Three.js（全局 THREE），支持触屏左右变道 / 中间跳跃，登录用 echox.authorize() 走 APP 一键授权，成绩按账号存在本机。',
        category: '游戏',
        icon: 'game-controller-outline',
        color: '#7c3aed',
        libs: ['three'],
      },
    };
  }
  if (id === 'blank') {
    return { source: BLANK, meta: { name: '新模块', summary: '', description: '', category: '工具', icon: 'extension-puzzle-outline', color: '#2563eb' } };
  }
  if (id === 'todo') {
    const todoPath = path.join(SDK_DIR, 'examples', 'todo.tsx');
    const source = fs.readFileSync(todoPath, 'utf8');
    return {
      source,
      meta: {
        name: '待办清单',
        summary: '用 TSX + 轻量运行时写的待办清单：添加 / 完成 / 筛选 / 本地保存。',
        description: '完整示例模块：演示 useState / useEffect / useMemo、列表渲染与 key、本地持久化、window.echox.toast / copy 桥接。',
        category: '效率',
        icon: 'checkbox-outline',
        color: '#2563eb',
      },
    };
  }
  return {
    source: STARTER,
    meta: {
      name: '我的模块',
      summary: '刚用模块工坊创建的新模块。',
      description: '入门模板：一条随手记，演示输入框、列表、localStorage 和 echox.toast。',
      category: '工具',
      icon: 'extension-puzzle-outline',
      color: '#2563eb',
    },
  };
}
