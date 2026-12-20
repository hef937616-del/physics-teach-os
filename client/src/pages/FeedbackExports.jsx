import React, { useEffect, useState } from 'react';
import {
  Wand2, Copy, Check, Image as ImageIcon, FileDown, Save, Plus, Trash2,
  ExternalLink, Loader2, MessageSquareText
} from 'lucide-react';
import { api, copyText } from '../lib/api.js';

export default function FeedbackExports({ initialTarget }) {
  const [students, setStudents] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState(initialTarget?.studentId ? String(initialTarget.studentId) : '');
  const [activeId, setActiveId] = useState(null);
  const [form, setForm] = useState(null);

  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [copiedWechat, setCopiedWechat] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  const load = async () => {
    const [stus, fbs] = await Promise.all([api('/api/students'), api('/api/feedbacks')]);
    setStudents(stus);
    setFeedbacks(fbs);
    if (!selectedStudentId && stus.length > 0) setSelectedStudentId(String(stus[0].id));
    if (!activeId && fbs.length > 0 && !initialTarget?.autoDraft) {
      setActiveId(fbs[0].id);
      setForm({ ...fbs[0] });
    }
  };

  useEffect(() => { load().catch(() => {}); }, []);

  useEffect(() => {
    if (initialTarget?.autoDraft && initialTarget?.studentId) {
      handleAutoDraft(initialTarget.studentId);
    }
  }, [initialTarget]);

  const handleAutoDraft = async (stuId = selectedStudentId) => {
    if (!stuId) return;
    const draft = await api('/api/feedbacks/auto-draft', {
      method: 'POST',
      body: { student_id: Number(stuId) }
    });
    const created = await api('/api/feedbacks', { method: 'POST', body: draft });
    await load();
    setActiveId(created.id);
    setForm({ ...created });
    showToast('已按该生最新诊断数据自动起草反馈单');
  };

  const handleSave = async () => {
    if (!form?.id) return;
    setSaving(true);
    try {
      const updated = await api(`/api/feedbacks/${form.id}`, { method: 'PUT', body: form });
      setForm(updated);
      await load();
      showToast('反馈单已保存');
    } finally {
      setSaving(false);
    }
  };

  const handleRenderAssets = async () => {
    if (!form?.id) return;
    setRendering(true);
    try {
      await handleSave();
      const res = await api(`/api/exports/feedback/${form.id}`, { method: 'POST' });
      setForm((f) => ({ ...f, png_url: res.pngUrl, pdf_url: res.pdfUrl, png_path: res.pngFileName, pdf_path: res.pdfFileName }));
      await load();
      showToast('手机竖版反馈长图 PNG + A4 报告 PDF 已生成！');
    } catch (err) {
      showToast(`生成失败：${err.message}`);
    } finally {
      setRendering(false);
    }
  };

  const handleCopyWechat = async () => {
    if (!form?.wechat_text) return;
    await copyText(form.wechat_text);
    setCopiedWechat(true);
    setTimeout(() => setCopiedWechat(false), 1800);
    showToast('微信家长反馈文案已复制，直接粘贴发送');
  };

  const filteredFeedbacks = selectedStudentId
    ? feedbacks.filter((f) => String(f.student_id) === String(selectedStudentId))
    : feedbacks;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {toast && (
        <div className="fixed top-5 right-6 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* Left Sidebar: Student Filter + Draft Button + History */}
      <aside className="lg:col-span-3 space-y-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5 shadow-xs">
          <label className="text-xs font-bold text-slate-500">选择学生</label>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs bg-white font-semibold"
          >
            <option value="">全部学生</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>{s.name}（{s.grade} · {s.class_name || '1v1'}）</option>
            ))}
          </select>
          <button
            onClick={() => handleAutoDraft(selectedStudentId || students[0]?.id)}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Wand2 className="w-3.5 h-3.5" />按最新诊断自动起草反馈
          </button>
        </div>

        <div className="space-y-2">
          {filteredFeedbacks.map((fb) => {
            const active = fb.id === activeId;
            return (
              <div
                key={fb.id}
                onClick={() => { setActiveId(fb.id); setForm({ ...fb }); }}
                className={`p-3.5 rounded-2xl border cursor-pointer transition ${active ? 'bg-white border-indigo-500 ring-2 ring-indigo-100 shadow-xs' : 'bg-white/80 border-slate-200 hover:border-slate-300'}`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-indigo-700">{fb.student_name}</span>
                  <span className="text-slate-400">{(fb.created_at || '').slice(0, 10)}</span>
                </div>
                <div className="font-semibold text-xs text-slate-900 mt-1">{fb.title}</div>
                <div className="mt-1.5 flex gap-1.5">
                  {fb.png_url && <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded">已有长图</span>}
                  {fb.pdf_url && <span className="text-[10px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">已有PDF</span>}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Editor + Preview/Export */}
      <div className="lg:col-span-9">
        {!form ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-400">
            选择左侧已有反馈单，或点击「按最新诊断自动起草反馈」快速生成。
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Structured Editor */}
            <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-bold text-base text-slate-900">反馈内容精修（{form.student_name}）</h2>
                <button onClick={handleSave} disabled={saving} className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold flex items-center gap-1">
                  <Save className="w-3.5 h-3.5" />{saving ? '保存中...' : '保存修改'}
                </button>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">反馈标题</label>
                <input value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold" />
              </div>

              {/* Highlights */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-emerald-800">一、本次亮点与进步（每行一条）</label>
                </div>
                <textarea
                  rows={3}
                  value={(form.highlights || []).join('\n')}
                  onChange={(e) => setForm({ ...form, highlights: e.target.value.split('\n').filter((x) => x.trim() !== '') })}
                  className="w-full border border-emerald-200 bg-emerald-50/20 rounded-xl p-2.5 leading-relaxed"
                />
              </div>

              {/* Core Issues */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-rose-800">二、核心失分点与原因定位</label>
                  <button
                    onClick={() => setForm({ ...form, issues: [...(form.issues || []), { topic: '', cause: '', detail: '' }] })}
                    className="text-indigo-600 font-semibold flex items-center gap-0.5"
                  >
                    <Plus className="w-3.5 h-3.5" />加一条
                  </button>
                </div>
                {(form.issues || []).map((it, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-rose-50/40 border border-rose-200/80 space-y-1.5">
                    <div className="flex gap-2">
                      <input
                        value={typeof it === 'string' ? it : (it.topic || '')}
                        onChange={(e) => {
                          const next = [...form.issues];
                          next[idx] = typeof it === 'string' ? { topic: e.target.value, cause: '', detail: '' } : { ...it, topic: e.target.value };
                          setForm({ ...form, issues: next });
                        }}
                        placeholder="失分知识点/模块"
                        className="flex-1 bg-white border border-rose-200 rounded-lg px-2 py-1 font-semibold"
                      />
                      <input
                        value={typeof it === 'string' ? '' : (it.cause || '')}
                        onChange={(e) => {
                          const next = [...form.issues];
                          next[idx] = { ...(typeof it === 'string' ? { topic: it, detail: '' } : it), cause: e.target.value };
                          setForm({ ...form, issues: next });
                        }}
                        placeholder="错因标签"
                        className="w-28 bg-white border border-rose-200 rounded-lg px-2 py-1"
                      />
                      <button onClick={() => setForm({ ...form, issues: form.issues.filter((_, i) => i !== idx) })} className="text-slate-400 hover:text-rose-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={typeof it === 'string' ? '' : (it.detail || '')}
                      onChange={(e) => {
                        const next = [...form.issues];
                        next[idx] = { ...(typeof it === 'string' ? { topic: it, cause: '' } : it), detail: e.target.value };
                        setForm({ ...form, issues: next });
                      }}
                      placeholder="具体题号诊断与突破方法..."
                      className="w-full bg-white border border-rose-200 rounded-lg p-2"
                    />
                  </div>
                ))}
              </div>

              {/* Next Plan */}
              <div>
                <label className="block font-semibold text-indigo-900 mb-1">三、接下来针对性课程安排（每行一条）</label>
                <textarea
                  rows={3}
                  value={(form.next_plan || []).join('\n')}
                  onChange={(e) => setForm({ ...form, next_plan: e.target.value.split('\n').filter((x) => x.trim() !== '') })}
                  className="w-full border border-indigo-200 bg-indigo-50/20 rounded-xl p-2.5 leading-relaxed"
                />
              </div>

              {/* Homework */}
              <div>
                <label className="block font-semibold text-amber-900 mb-1">四、本周课后巩固清单（每行一条）</label>
                <textarea
                  rows={2}
                  value={(form.homework_tasks || []).join('\n')}
                  onChange={(e) => setForm({ ...form, homework_tasks: e.target.value.split('\n').filter((x) => x.trim() !== '') })}
                  className="w-full border border-amber-200 bg-amber-50/20 rounded-xl p-2.5 leading-relaxed"
                />
              </div>
            </div>

            {/* Right: Tri-Format Delivery (WeChat Copy + Mobile Long Image PNG + A4 PDF) */}
            <div className="xl:col-span-5 space-y-4">
              {/* WeChat Copy Card */}
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-sm text-slate-900">
                    <MessageSquareText className="w-4 h-4 text-emerald-600" />
                    微信家长反馈文案
                  </div>
                  <button onClick={handleCopyWechat} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1">
                    {copiedWechat ? <><Check className="w-3.5 h-3.5" />已复制</> : <><Copy className="w-3.5 h-3.5" />一键复制</>}
                  </button>
                </div>
                <textarea
                  rows={10}
                  value={form.wechat_text || ''}
                  onChange={(e) => setForm({ ...form, wechat_text: e.target.value })}
                  className="w-full text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3 font-sans"
                />
              </section>

              {/* Visual Long Image PNG + A4 PDF Card */}
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-sm text-slate-900">手机竖版长图 & A4 诊断报告</div>
                </div>
                <button
                  onClick={handleRenderAssets}
                  disabled={rendering}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  {rendering ? <><Loader2 className="w-4 h-4 animate-spin" />正在高清渲染 PNG 与 PDF...</> : <><ImageIcon className="w-4 h-4" />一键生成手机长图 (PNG) + A4 报告 (PDF)</>}
                </button>

                {(form.png_url || form.pdf_url) && (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="flex gap-2">
                      {form.png_url && (
                        <a href={form.png_url} target="_blank" rel="noreferrer" className="flex-1 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1">
                          <ExternalLink className="w-3.5 h-3.5" />打开高清长图 PNG
                        </a>
                      )}
                      {form.pdf_url && (
                        <a href={form.pdf_url} target="_blank" rel="noreferrer" className="flex-1 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center justify-center gap-1">
                          <FileDown className="w-3.5 h-3.5" />打开 A4 报告 PDF
                        </a>
                      )}
                    </div>
                    {form.png_url && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden max-h-96 overflow-y-auto bg-slate-100">
                        <img src={`${form.png_url}?t=${Date.now()}`} alt="家长反馈长图预览" className="w-full h-auto" />
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
