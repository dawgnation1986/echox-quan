/// <reference path="../echox-plugin.d.ts" />
import { defineModule, useEffect, useMemo, useState } from '@echox/plugin';

type Todo = { id: number; text: string; done: boolean; at: number };
type Filter = 'all' | 'active' | 'done';
const STORE = 'echox.ts.todo.v1';

export default defineModule({
  name: '待办清单',
  css: `
    .td-wrap { padding: 18px 16px 28px; max-width: 560px; margin: 0 auto; }
    .td-head { display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: 14px; }
    .td-title { font-size: 21px; font-weight: 800; letter-spacing: -0.3px; }
    .td-date { font-size: 11px; color: #6b7280; margin-top: 4px; }
    .td-count { font-size: 12px; color: #2563eb; font-weight: 700; background: #eef4ff; padding: 5px 10px; border-radius: 999px; }
    .td-add { display: flex; gap: 8px; margin-bottom: 12px; }
    .td-add input { flex: 1; height: 46px; border: 1px solid #e2e8f2; border-radius: 13px; padding: 0 14px; font-size: 14px; background: #fff; color: #111827; outline: none; }
    .td-add input:focus { border-color: #93b4f7; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
    .td-add button { height: 46px; padding: 0 18px; border: 0; border-radius: 13px; background: #111827; color: #fff; font-size: 14px; font-weight: 700; }
    .td-add button:active { opacity: .8; }
    .td-tabs { display: flex; gap: 6px; margin-bottom: 10px; }
    .td-tab { padding: 7px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #6b7280; background: #fff; border: 1px solid #e5e9f2; }
    .td-tab.on { background: #2563eb; border-color: #2563eb; color: #fff; }
    .td-card { background: #fff; border-radius: 16px; box-shadow: 0 4px 18px rgba(15,23,42,.06); overflow: hidden; }
    .td-item { display: flex; align-items: center; gap: 10px; padding: 13px 14px; border-bottom: 1px solid #f0f2f6; }
    .td-item:last-child { border-bottom: 0; }
    .td-check { width: 22px; height: 22px; border-radius: 7px; border: 1.5px solid #cbd5e1; display: flex; align-items: center; justify-content: center; flex: 0 0 auto; font-size: 13px; color: #fff; }
    .td-check.done { background: #2563eb; border-color: #2563eb; }
    .td-text { flex: 1; font-size: 14px; line-height: 1.5; word-break: break-word; }
    .td-text.done { color: #9ca3af; text-decoration: line-through; }
    .td-del { border: 0; background: transparent; color: #cbd5e1; font-size: 16px; padding: 4px 6px; }
    .td-empty { padding: 34px 12px; text-align: center; color: #9ca3af; font-size: 12.5px; }
    .td-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; font-size: 11.5px; color: #6b7280; }
    .td-link { color: #2563eb; font-weight: 700; }
  `,
  render() {
    const [text, setText] = useState('');
    const [todos, setTodos] = useState<Todo[]>(() => {
      try {
        const raw = window.localStorage.getItem(STORE);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? (parsed as Todo[]) : [];
      } catch {
        return [];
      }
    });
    const [filter, setFilter] = useState<Filter>('all');

    useEffect(() => {
      try {
        window.localStorage.setItem(STORE, JSON.stringify(todos));
      } catch {
        // 本地存储不可用时忽略
      }
    }, [todos]);

    const activeCount = useMemo(() => todos.filter((t) => !t.done).length, [todos]);
    const shown = useMemo(() => {
      if (filter === 'active') return todos.filter((t) => !t.done);
      if (filter === 'done') return todos.filter((t) => t.done);
      return todos;
    }, [todos, filter]);

    const add = () => {
      const value = text.trim();
      if (!value) {
        window.echox.toast('先写点要做的事');
        return;
      }
      const item: Todo = { id: Date.now(), text: value.slice(0, 80), done: false, at: Date.now() };
      setTodos([item, ...todos]);
      setText('');
      window.echox.toast('已添加');
    };

    const toggle = (id: number) => {
      setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
    };

    const remove = (id: number) => {
      setTodos(todos.filter((t) => t.id !== id));
      window.echox.toast('已删除');
    };

    const clearDone = () => {
      const doneCount = todos.filter((t) => t.done).length;
      if (!doneCount) return;
      setTodos(todos.filter((t) => !t.done));
      window.echox.toast(`清理了 ${doneCount} 条已完成`);
    };

    const copySummary = () => {
      const lines = todos.map((t) => `${t.done ? '[x]' : '[ ]'} ${t.text}`);
      window.echox.copy(lines.join('\n') || '暂无待办');
    };

    return (
      <div className="td-wrap">
        <div className="td-head">
          <div>
            <div className="td-title">待办清单</div>
            <div className="td-date">TSX 示例模块 · 数据存在本机 localStorage</div>
          </div>
          <div className="td-count">{activeCount} 项待完成</div>
        </div>

        <div className="td-add">
          <input
            value={text}
            placeholder="今天要做什么？"
            maxLength={80}
            onInput={(e: any) => setText(e.target.value)}
            onKeyDown={(e: any) => {
              if (e.key === 'Enter') add();
            }}
          />
          <button type="button" onClick={add}>
            添加
          </button>
        </div>

        <div className="td-tabs">
          {(
            [
              ['all', `全部 ${todos.length}`],
              ['active', `未完成 ${activeCount}`],
              ['done', `已完成 ${todos.length - activeCount}`],
            ] as [Filter, string][]
          ).map(([key, label]) => (
            <div key={key} className={`td-tab ${filter === key ? 'on' : ''}`} onClick={() => setFilter(key)}>
              {label}
            </div>
          ))}
        </div>

        <div className="td-card">
          {shown.length === 0 ? (
            <div className="td-empty">{filter === 'active' ? '没有未完成的待办，歇会儿' : filter === 'done' ? '还没有完成的事项' : '还没有待办，先添加一条'}</div>
          ) : (
            shown.map((item) => (
              <div key={item.id} className="td-item">
                <div className={`td-check ${item.done ? 'done' : ''}`} onClick={() => toggle(item.id)}>
                  {item.done ? '✓' : ''}
                </div>
                <div className={`td-text ${item.done ? 'done' : ''}`} onClick={() => toggle(item.id)}>
                  {item.text}
                </div>
                <button type="button" className="td-del" onClick={() => remove(item.id)}>
                  ✕
                </button>
              </div>
            ))
          )}
        </div>

        <div className="td-foot">
          <span>
            <span className="td-link" onClick={copySummary}>
              复制清单
            </span>
            <span className="td-link" onClick={clearDone}>
              {'  ·  清理已完成'}
            </span>
          </span>
          <span>Echox TSX 插件示例</span>
        </div>
      </div>
    );
  },
});
