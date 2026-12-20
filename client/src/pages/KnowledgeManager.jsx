import React, { useEffect, useState } from 'react';
import { BookMarked, Plus, Trash2, Tag } from 'lucide-react';
import { api } from '../lib/api.js';

export default function KnowledgeManager() {
  const [stage, setStage] = useState('senior');
  const [tree, setTree] = useState([]);
  const [causes, setCauses] = useState([]);
  const [newNode, setNewNode] = useState({ parent_id: '', name: '', book: '' });

  const load = async (st = stage) => {
    const [kRes, cRes] = await Promise.all([
      api(`/api/knowledge?stage=${st}`),
      api('/api/error-causes')
    ]);
    setTree(kRes.tree);
    setCauses(cRes);
  };

  useEffect(() => { load(stage).catch(() => {}); }, [stage]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newNode.name.trim()) return;
    const parent = tree.find((p) => String(p.id) === String(newNode.parent_id));
    await api('/api/knowledge', {
      method: 'POST',
      body: {
        stage,
        parent_id: newNode.parent_id ? Number(newNode.parent_id) : null,
        book: parent?.book || newNode.book || '自定义专题',
        name: newNode.name.trim()
      }
    });
    setNewNode({ parent_id: '', name: '', book: '' });
    load(stage);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 p-1 rounded-xl">
          <button
            onClick={() => setStage('senior')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold ${stage === 'senior' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}
          >
            高中物理知识树（人教版）
          </button>
          <button
            onClick={() => setStage('junior')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold ${stage === 'junior' ? 'bg-teal-600 text-white' : 'text-slate-600'}`}
          >
            初中物理知识树（人教版）
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2 text-xs">
          <select value={newNode.parent_id} onChange={(e) => setNewNode({ ...newNode, parent_id: e.target.value })} className="border border-slate-300 rounded-xl px-2.5 py-2 bg-white">
            <option value="">作为新的一级章节</option>
            {tree.map((p) => <option key={p.id} value={p.id}>挂在：{p.name}</option>)}
          </select>
          <input
            value={newNode.name}
            onChange={(e) => setNewNode({ ...newNode, name: e.target.value })}
            placeholder="新增自定义知识点/压轴模型名..."
            className="border border-slate-300 rounded-xl px-3 py-2 w-60 bg-white"
          />
          <button type="submit" className="px-3.5 py-2 rounded-xl bg-slate-900 text-white font-semibold flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />添加
          </button>
        </form>
      </div>

      {/* Knowledge Tree Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tree.map((ch) => (
          <div key={ch.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">{ch.book}</span>
                <span className="font-mono text-[11px] text-slate-400">{ch.code}</span>
              </div>
              {!ch.is_builtin && (
                <button onClick={async () => { await api(`/api/knowledge/${ch.id}`, { method: 'DELETE' }); load(stage); }} className="text-slate-400 hover:text-rose-600">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <BookMarked className="w-4 h-4 text-indigo-600" />{ch.name}
            </h3>
            <div className="space-y-1.5 pt-1">
              {ch.children.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between text-xs bg-slate-50 px-2.5 py-1.5 rounded-lg">
                  <span className="text-slate-800"><span className="font-mono text-[10px] text-slate-400 mr-1.5">{sub.code}</span>{sub.name}</span>
                  {!sub.is_builtin && (
                    <button onClick={async () => { await api(`/api/knowledge/${sub.id}`, { method: 'DELETE' }); load(stage); }} className="text-slate-400 hover:text-rose-600">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Standard Error Causes Reference */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-indigo-600" />
          <h3 className="font-bold text-sm text-slate-900">标准化错因归类库（反重力分析与手工标注共用）</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {causes.map((c) => (
            <div key={c.code} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white px-2 py-0.5 rounded" style={{ backgroundColor: c.color }}>{c.label}</span>
                <span className="text-[10px] text-slate-400 font-mono">{c.code}</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed pt-1">{c.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
