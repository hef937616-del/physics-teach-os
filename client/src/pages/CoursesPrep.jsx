import React, { useEffect, useState } from 'react';
import {
  Plus, ArrowUp, ArrowDown, Save, FileDown, Sparkles, Copy, Check,
  BookOpen, Eye, Edit3, Trash2, AlertTriangle, ExternalLink, Loader2
} from 'lucide-react';
import { api, copyText } from '../lib/api.js';
import MathText from '../components/MathText.jsx';

const PHASE_COLOR = {
  '短期抢分': 'bg-rose-50 text-rose-700 border-rose-200',
  '中期补弱': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  '长期拔高': 'bg-violet-50 text-violet-700 border-violet-200',
  '综合模考': 'bg-emerald-50 text-emerald-700 border-emerald-200'
};

export default function CoursesPrep({ initialTarget }) {
  const [plans, setPlans] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [knowledgeFlat, setKnowledgeFlat] = useState([]);

  const [selectedPlanId, setSelectedPlanId] = useState(initialTarget?.planId || null);
  const [planDetail, setPlanDetail] = useState(null);
  const [selectedLessonId, setSelectedLessonId] = useState(initialTarget?.lessonId || null);
  const [lessonForm, setLessonForm] = useState(null);
  const [previewMode, setPreviewMode] = useState(false);

  const [showNewPlan, setShowNewPlan] = useState(false);
  const [newPlan, setNewPlan] = useState({
    title: '', stage: 'senior', scope: 'class', class_id: '', student_id: '',
    goal_summary: '', total_sessions: 4, auto_from_weakness: true
  });

  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [copiedPub, setCopiedPub] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const loadPlans = async () => {
    const [pls, cls, stus, kRes] = await Promise.all([
      api('/api/course-plans'),
      api('/api/classes'),
      api('/api/students'),
      api('/api/knowledge')
    ]);
    setPlans(pls);
    setClasses(cls);
    setStudents(stus);
    setKnowledgeFlat(kRes.flat.filter((n) => n.level === 2));
    if (!selectedPlanId && pls.length > 0) setSelectedPlanId(pls[0].id);
  };

  const loadPlanDetail = async (pid) => {
    if (!pid) return;
    const d = await api(`/api/course-plans/${pid}`);
    setPlanDetail(d);
    if (d.lessons.length > 0) {
      const target = d.lessons.find((l) => l.id === selectedLessonId) || d.lessons[0];
      setSelectedLessonId(target.id);
      setLessonForm({ ...target });
    } else {
      setSelectedLessonId(null);
      setLessonForm(null);
    }
  };

  useEffect(() => { loadPlans().catch(() => {}); }, []);
  useEffect(() => { if (selectedPlanId) loadPlanDetail(selectedPlanId).catch(() => {}); }, [selectedPlanId]);

  const selectLesson = (lesson) => {
    setSelectedLessonId(lesson.id);
    setLessonForm({ ...lesson });
  };

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    const created = await api('/api/course-plans', {
      method: 'POST',
      body: {
        title: newPlan.title,
        stage: newPlan.stage,
        class_id: newPlan.scope === 'class' && newPlan.class_id ? Number(newPlan.class_id) : null,
        student_id: newPlan.scope === '1v1' && newPlan.student_id ? Number(newPlan.student_id) : null,
        goal_summary: newPlan.goal_summary,
        total_sessions: Number(newPlan.total_sessions || 4),
        auto_from_weakness: newPlan.auto_from_weakness
      }
    });
    setShowNewPlan(false);
    setNewPlan((p) => ({ ...p, title: '', goal_summary: '' }));
    await loadPlans();
    setSelectedPlanId(created.id);
    showToast('课程规划已创建');
  };

  const handleAddLesson = async () => {
    if (!selectedPlanId) return;
    const created = await api(`/api/course-plans/${selectedPlanId}/lessons`, {
      method: 'POST',
      body: { title: '新专题课时', phase: '中期补弱' }
    });
    await loadPlanDetail(selectedPlanId);
    selectLesson(created);
  };

  const handleReorder = async (index, dir) => {
    if (!planDetail) return;
    const arr = [...planDetail.lessons];
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= arr.length) return;
    [arr[index], arr[targetIdx]] = [arr[targetIdx], arr[index]];
    await api(`/api/course-plans/${selectedPlanId}/reorder`, {
      method: 'PUT',
      body: { lesson_ids: arr.map((l) => l.id) }
    });
    loadPlanDetail(selectedPlanId);
  };

  const handleSaveLesson = async () => {
    if (!lessonForm) return;
    setSaving(true);
    try {
      const updated = await api(`/api/lessons/${lessonForm.id}`, {
        method: 'PUT',
        body: lessonForm
      });
      setLessonForm(updated);
      loadPlanDetail(selectedPlanId);
      showToast('本节备课内容已保存');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async (mode) => {
    if (!lessonForm) return;
    setExportingPdf(true);
    try {
      await handleSaveLesson();
      const res = await api(`/api/exports/lesson/${lessonForm.id}/pdf`, {
        method: 'POST',
        body: { mode }
      });
      await loadPlanDetail(selectedPlanId);
      const url = res.student?.publicUrl || res.teacher?.publicUrl;
      showToast(mode === 'both' ? '学生版 & 教师版 A4 PDF 已生成！' : 'A4 PDF 已生成！');
      if (url) window.open(url, '_blank');
    } catch (err) {
      showToast(`导出失败：${err.message}`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopyPublisherPrompt = async () => {
    if (!lessonForm) return;
    const res = await api(`/api/exports/lesson/${lessonForm.id}/publisher-prompt`);
    await copyText(res.prompt);
    setCopiedPub(true);
    setTimeout(() => setCopiedPub(false), 2000);
    showToast('已复制出版级讲义联动指令，粘贴到反重力即可生成带纯黑白 SVG 情景图的双版 PDF');
  };

  const addBlock = (type) => {
    setLessonForm((f) => ({
      ...f,
      content_blocks: [
        ...(f.content_blocks || []),
        { id: `b_${Date.now()}`, type, title: '', stem: '', solution: '', teacher_tip: '' }
      ]
    }));
  };

  const updateBlock = (idx, key, val) => {
    setLessonForm((f) => {
      const blocks = [...(f.content_blocks || [])];
      blocks[idx] = { ...blocks[idx], [key]: val };
      return { ...f, content_blocks: blocks };
    });
  };

  const removeBlock = (idx) => {
    setLessonForm((f) => ({
      ...f,
      content_blocks: (f.content_blocks || []).filter((_, i) => i !== idx)
    }));
  };

  const toggleKnowledgeCode = (code) => {
    setLessonForm((f) => {
      const set = new Set(f.target_knowledge_codes || []);
      if (set.has(code)) set.delete(code);
      else set.add(code);
      return { ...f, target_knowledge_codes: [...set] };
    });
  };

  const kNameByCode = new Map(knowledgeFlat.map((k) => [k.code, k.name]));
  const stageKnowledge = knowledgeFlat.filter((k) => !planDetail?.plan?.stage || k.stage === planDetail.plan.stage);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed top-5 right-6 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-xl shadow-lg max-w-md">
          {toast}
        </div>
      )}

      {/* Top Plan Selector Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500">当前课程路线：</span>
          {plans.map((p) => (
            <button
              key={p.id}
              onClick={() => { setSelectedPlanId(p.id); setSelectedLessonId(null); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${p.id === selectedPlanId ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'}`}
            >
              {p.title}（{p.done_count}/{p.lesson_count}讲）
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowNewPlan(true)}
          className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />新建课程规划
        </button>
      </div>

      {!planDetail ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-400">
          暂无课程规划，点击右上角「新建课程规划」可按薄弱知识点自动生成多课时路线图。
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Multi-Lesson Roadmap + Historical Open Mistakes Reference */}
          <div className="lg:col-span-4 space-y-4">
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                    {planDetail.plan.class_name || planDetail.plan.student_name || '通用计划'}
                  </span>
                  <h2 className="font-bold text-sm text-slate-900 mt-1">{planDetail.plan.title}</h2>
                </div>
                <button onClick={handleAddLesson} className="text-xs font-semibold text-indigo-600 hover:bg-indigo-50 px-2 py-1 rounded-lg flex items-center gap-0.5 shrink-0">
                  <Plus className="w-3.5 h-3.5" />加课时
                </button>
              </div>
              {planDetail.plan.goal_summary && (
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded-xl">{planDetail.plan.goal_summary}</p>
              )}

              <div className="space-y-2">
                {planDetail.lessons.map((ls, idx) => {
                  const active = ls.id === selectedLessonId;
                  return (
                    <div
                      key={ls.id}
                      onClick={() => selectLesson(ls)}
                      className={`p-3 rounded-xl border cursor-pointer transition ${active ? 'border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-slate-300 bg-white'}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-slate-900">第 {ls.lesson_no} 讲</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${PHASE_COLOR[ls.phase] || 'bg-slate-50 text-slate-600'}`}>
                            {ls.phase}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                          <button onClick={() => handleReorder(idx, -1)} className="p-1 text-slate-400 hover:text-slate-700" title="前移"><ArrowUp className="w-3 h-3" /></button>
                          <button onClick={() => handleReorder(idx, 1)} className="p-1 text-slate-400 hover:text-slate-700" title="后移"><ArrowDown className="w-3 h-3" /></button>
                        </div>
                      </div>
                      <div className="font-semibold text-xs text-slate-900 mt-1">{ls.title}</div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {(ls.target_knowledge_codes || []).map((c) => (
                          <span key={c} className="text-[10px] bg-white border border-slate-200 text-slate-600 px-1.5 py-0.5 rounded">
                            {kNameByCode.get(c) || c}
                          </span>
                        ))}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span>{ls.scheduled_date || '待排期'}</span>
                        <span>{ls.status === 'taught' ? '已授课' : ls.status === 'prepared' ? '已备课' : '规划中'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Open Mistakes Reference Side Panel */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                备课参考：当前未销号错题（{planDetail.open_mistakes.length}）
              </div>
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {planDetail.open_mistakes.slice(0, 15).map((m) => (
                  <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">{m.student_name} · Q{m.q_no}</span>
                      <span className="text-rose-600 font-semibold">{m.error_cause_label || '错题'}</span>
                    </div>
                    <div className="text-indigo-700 font-medium">{m.knowledge_name}</div>
                    {m.diagnosis && <MathText text={m.diagnosis} className="text-slate-600 leading-snug" />}
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Column: Single-Lesson Prep Workbench */}
          <div className="lg:col-span-8">
            {!lessonForm ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-400">请选择左侧某一讲开始备课</div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-5">
                {/* Workbench Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-indigo-600" />
                    <h3 className="font-bold text-base text-slate-900">第 {lessonForm.lesson_no} 讲备课工作台</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setPreviewMode(!previewMode)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1"
                    >
                      {previewMode ? <><Edit3 className="w-3.5 h-3.5" />切换编辑</> : <><Eye className="w-3.5 h-3.5" />KaTeX 公式预览</>}
                    </button>
                    <button
                      onClick={handleSaveLesson}
                      disabled={saving}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <Save className="w-3.5 h-3.5" />{saving ? '保存中...' : '保存备课'}
                    </button>
                    <button
                      onClick={() => handleExportPdf('both')}
                      disabled={exportingPdf}
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                      导出学生/教师双版 A4 PDF
                    </button>
                  </div>
                </div>

                {/* Linked Exported PDFs + Physics Handout Publisher Handoff */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-slate-600">已生成讲义：</span>
                    {lessonForm.handout_student_pdf ? (
                      <a href={`/exports/${encodeURIComponent(lessonForm.handout_student_pdf)}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline font-semibold flex items-center gap-1">
                        学生版 PDF <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : <span className="text-slate-400">学生版未生成</span>}
                    {lessonForm.handout_teacher_pdf ? (
                      <a href={`/exports/${encodeURIComponent(lessonForm.handout_teacher_pdf)}`} target="_blank" rel="noreferrer" className="text-rose-700 hover:underline font-semibold flex items-center gap-1">
                        教师版 PDF <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : <span className="text-slate-400">教师版未生成</span>}
                  </div>

                  <button
                    onClick={handleCopyPublisherPrompt}
                    className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-semibold flex items-center gap-1"
                  >
                    {copiedPub ? <><Check className="w-3.5 h-3.5" />已复制给反重力</> : <><Sparkles className="w-3.5 h-3.5" />联动出版级讲义工坊（带纯黑白 SVG 图）</>}
                  </button>
                </div>

                {previewMode ? (
                  /* Publication-style Live Preview with Offline KaTeX */
                  <div className="font-print border border-slate-200 rounded-xl p-6 space-y-5 bg-white">
                    <div className="border-t-2 border-b border-slate-900 py-3 text-center">
                      <h2 className="text-xl font-bold">第 {lessonForm.lesson_no} 讲　{lessonForm.title}</h2>
                      <div className="text-xs text-slate-600 mt-1">{planDetail.plan.title} · {lessonForm.phase} · {lessonForm.scheduled_date || '待定'}</div>
                    </div>
                    {lessonForm.objectives && (
                      <div>
                        <div className="font-sans font-bold text-sm text-indigo-950 border-l-4 border-indigo-900 pl-2 mb-1">教学目标</div>
                        <MathText text={lessonForm.objectives} className="text-sm leading-7" />
                      </div>
                    )}
                    {lessonForm.common_focus && (
                      <div>
                        <div className="font-sans font-bold text-sm text-indigo-950 border-l-4 border-indigo-900 pl-2 mb-1">核心模型与方法梳理</div>
                        <MathText text={lessonForm.common_focus} className="text-sm leading-7" />
                      </div>
                    )}
                    {(lessonForm.content_blocks || []).map((b, i) => (
                      <div key={b.id || i} className="border-b border-dashed border-slate-300 pb-4">
                        <div className="font-sans font-bold text-sm mb-1">{i + 1}. 【{b.type === 'method' ? '方法' : b.type === 'example' ? '典例' : b.type === 'variant' ? '变式' : '作业'}】{b.title}</div>
                        <MathText text={b.stem} className="text-sm leading-7" />
                        {b.solution && (
                          <div className="mt-2 pl-3 border-l-2 border-rose-700 bg-slate-50 p-2 text-xs leading-6">
                            <span className="font-sans font-bold text-rose-800">【规范解析】</span>
                            <MathText text={b.solution} className="inline" />
                          </div>
                        )}
                      </div>
                    ))}
                    {lessonForm.homework && (
                      <div>
                        <div className="font-sans font-bold text-sm text-indigo-950 border-l-4 border-indigo-900 pl-2 mb-1">课后巩固作业</div>
                        <MathText text={lessonForm.homework} className="text-sm leading-7" />
                      </div>
                    )}
                  </div>
                ) : (
                  /* Structured Editor */
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <label className="block font-semibold text-slate-600 mb-1">课时标题</label>
                        <input value={lessonForm.title} onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">阶段定位</label>
                        <select value={lessonForm.phase} onChange={(e) => setLessonForm({ ...lessonForm, phase: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2 bg-white">
                          {['短期抢分', '中期补弱', '长期拔高', '综合模考'].map((p) => <option key={p}>{p}</option>)}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">上课日期</label>
                        <input type="date" value={lessonForm.scheduled_date || ''} onChange={(e) => setLessonForm({ ...lessonForm, scheduled_date: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">备课状态</label>
                        <select value={lessonForm.status} onChange={(e) => setLessonForm({ ...lessonForm, status: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2 bg-white">
                          <option value="planned">规划中</option>
                          <option value="prepared">已备好课</option>
                          <option value="taught">已授课</option>
                          <option value="followed_up">已反馈闭环</option>
                        </select>
                      </div>
                    </div>

                    {/* Bound Knowledge Nodes */}
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">绑定攻克知识点</label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {(lessonForm.target_knowledge_codes || []).map((code) => (
                          <span key={code} onClick={() => toggleKnowledgeCode(code)} className="cursor-pointer bg-indigo-50 text-indigo-800 border border-indigo-200 px-2.5 py-1 rounded-lg font-semibold">
                            {kNameByCode.get(code) || code} ×
                          </span>
                        ))}
                      </div>
                      <select
                        value=""
                        onChange={(e) => { if (e.target.value) toggleKnowledgeCode(e.target.value); }}
                        className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-xs"
                      >
                        <option value="">+ 添加关联物理知识点...</option>
                        {stageKnowledge.map((k) => <option key={k.code} value={k.code}>[{k.book}] {k.name}</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">教学与过关目标（支持 $LaTeX$）</label>
                      <textarea rows={2} value={lessonForm.objectives || ''} onChange={(e) => setLessonForm({ ...lessonForm, objectives: e.target.value })} className="w-full border border-slate-300 rounded-xl p-2.5 leading-relaxed" />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">核心模型方法 / 小班共性精讲要点（支持 $LaTeX$ 公式与 **加粗**）</label>
                      <textarea rows={4} value={lessonForm.common_focus || ''} onChange={(e) => setLessonForm({ ...lessonForm, common_focus: e.target.value })} className="w-full border border-slate-300 rounded-xl p-2.5 leading-relaxed font-mono" />
                    </div>

                    {/* 6-Student Differentiation Notes */}
                    {planDetail.members.length > 1 && (
                      <div className="bg-amber-50/50 border border-amber-200/80 rounded-xl p-3.5 space-y-2">
                        <div className="font-bold text-amber-950">小班分层跟进备忘（仅导出至教师版 PDF）</div>
                        {planDetail.members.map((stu) => {
                          const existing = (lessonForm.individual_notes || []).find((n) => Number(n.student_id) === stu.id);
                          return (
                            <div key={stu.id} className="flex items-center gap-2">
                              <span className="w-16 font-bold text-slate-800 shrink-0">{stu.name}</span>
                              <input
                                value={existing?.focus || ''}
                                onChange={(e) => {
                                  const next = [...(lessonForm.individual_notes || []).filter((n) => Number(n.student_id) !== stu.id)];
                                  if (e.target.value) next.push({ student_id: stu.id, student_name: stu.name, focus: e.target.value });
                                  setLessonForm({ ...lessonForm, individual_notes: next });
                                }}
                                placeholder={`针对 ${stu.name} 的课堂提问或分层加练...`}
                                className="flex-1 bg-white border border-amber-200 rounded-lg px-2.5 py-1.5"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Structured Content Blocks (Methods / Examples / Variants) */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">课堂讲义模块（典例、变式与解析 — 导出学生版会自动隐藏解析并留白）</span>
                        <div className="flex gap-1.5">
                          {[
                            { t: 'method', l: '+ 方法块' },
                            { t: 'example', l: '+ 典例' },
                            { t: 'variant', l: '+ 变式题' }
                          ].map((b) => (
                            <button key={b.t} onClick={() => addBlock(b.t)} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100">
                              {b.l}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(lessonForm.content_blocks || []).map((b, idx) => (
                        <div key={b.id || idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                          <div className="flex items-center gap-2">
                            <select value={b.type} onChange={(e) => updateBlock(idx, 'type', e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1 bg-white font-semibold">
                              <option value="method">核心方法</option>
                              <option value="example">典例精析</option>
                              <option value="variant">变式训练</option>
                              <option value="homework">课后作业</option>
                            </select>
                            <input value={b.title || ''} onChange={(e) => updateBlock(idx, 'title', e.target.value)} placeholder="模块/题目标题" className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1 bg-white font-semibold" />
                            <button onClick={() => removeBlock(idx)} className="p-1 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                          </div>
                          <textarea rows={3} value={b.stem || ''} onChange={(e) => updateBlock(idx, 'stem', e.target.value)} placeholder="题干或方法正文（支持 LaTeX，如 $F = ma$）" className="w-full border border-slate-300 rounded-lg p-2 bg-white font-mono" />
                          <textarea rows={2} value={b.solution || ''} onChange={(e) => updateBlock(idx, 'solution', e.target.value)} placeholder="【仅教师版】规范解析与答案..." className="w-full border border-rose-200 rounded-lg p-2 bg-white font-mono" />
                          <input value={b.teacher_tip || ''} onChange={(e) => updateBlock(idx, 'teacher_tip', e.target.value)} placeholder="【仅教师版】课堂防坑提醒 / 点名提问建议..." className="w-full border border-indigo-200 rounded-lg px-2.5 py-1.5 bg-white" />
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">课后巩固与分层作业</label>
                      <textarea rows={2} value={lessonForm.homework || ''} onChange={(e) => setLessonForm({ ...lessonForm, homework: e.target.value })} className="w-full border border-slate-300 rounded-xl p-2.5" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: New Course Plan */}
      {showNewPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setShowNewPlan(false)}>
          <form onSubmit={handleCreatePlan} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-sm">
            <h3 className="font-bold text-lg text-slate-900">新建针对性课程规划</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">规划名称 *</label>
                <input required value={newPlan.title} onChange={(e) => setNewPlan({ ...newPlan, title: e.target.value })} placeholder="例：寒假力学/电学专项提分（6讲）" className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">学段</label>
                  <select value={newPlan.stage} onChange={(e) => setNewPlan({ ...newPlan, stage: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2 bg-white">
                    <option value="senior">高中物理</option>
                    <option value="junior">初中物理</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">对象</label>
                  <select value={newPlan.scope} onChange={(e) => setNewPlan({ ...newPlan, scope: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2 bg-white">
                    <option value="class">6人小班</option>
                    <option value="1v1">1v1学生</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">规划讲数</label>
                  <input type="number" min={1} max={20} value={newPlan.total_sessions} onChange={(e) => setNewPlan({ ...newPlan, total_sessions: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2" />
                </div>
              </div>
              {newPlan.scope === 'class' ? (
                <select required value={newPlan.class_id} onChange={(e) => setNewPlan({ ...newPlan, class_id: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                  <option value="">-- 选择 6人小班 --</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ) : (
                <select required value={newPlan.student_id} onChange={(e) => setNewPlan({ ...newPlan, student_id: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                  <option value="">-- 选择 1v1 学生 --</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.name}（{s.grade}）</option>)}
                </select>
              )}
              <label className="flex items-center gap-2 text-xs font-semibold text-indigo-800 bg-indigo-50 p-3 rounded-xl cursor-pointer">
                <input type="checkbox" checked={newPlan.auto_from_weakness} onChange={(e) => setNewPlan({ ...newPlan, auto_from_weakness: e.target.checked })} />
                自动按该班/该生历史薄弱知识点排行生成初始课纲
              </label>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">阶段总目标</label>
                <textarea rows={2} value={newPlan.goal_summary} onChange={(e) => setNewPlan({ ...newPlan, goal_summary: e.target.value })} className="w-full border border-slate-300 rounded-xl p-2.5" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewPlan(false)} className="px-4 py-2 rounded-xl text-xs text-slate-600">取消</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">生成规划</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
