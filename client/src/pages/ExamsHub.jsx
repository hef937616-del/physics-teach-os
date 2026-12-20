import React, { useEffect, useState } from 'react';
import {
  Plus, Sparkles, Copy, Check, Upload, Grid3X3, Image as ImageIcon,
  FileSpreadsheet, Edit3, Trash2, AlertTriangle, UserCheck, X
} from 'lucide-react';
import { api, copyText, compressImageForUpload } from '../lib/api.js';
import MathText from '../components/MathText.jsx';

export default function ExamsHub({ initialFilter, onSelectStudent, onNavigate }) {
  const [exams, setExams] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [knowledgeFlat, setKnowledgeFlat] = useState([]);
  const [errorCauses, setErrorCauses] = useState([]);

  const [selectedExamId, setSelectedExamId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [matrix, setMatrix] = useState(null);
  const [subTab, setSubTab] = useState('matrix'); // 'matrix' | 'images' | 'template' | 'manual'

  const [showNewExam, setShowNewExam] = useState(false);
  const [newExam, setNewExam] = useState({
    title: '', stage: 'senior', exam_type: '月考',
    exam_date: new Date().toISOString().slice(0, 10), full_score: 100,
    scope: 'class', class_id: '', student_id: '', notes: ''
  });

  // Antigravity bridge modal state
  const [agyModal, setAgyModal] = useState(null); // { job_code, antigravity_prompt }
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importStatus, setImportStatus] = useState('');

  // Cell edit modal (click any cell in the 6-student comparison matrix!)
  const [editingCell, setEditingCell] = useState(null);
  // Lightbox image
  const [lightboxUrl, setLightboxUrl] = useState(null);
  // Desktop image upload
  const [uploadTargetStu, setUploadTargetStu] = useState('');
  const [uploading, setUploading] = useState(false);
  // Template editor rows
  const [templateRows, setTemplateRows] = useState([]);
  // Manual student score editor
  const [manualStuId, setManualStuId] = useState('');
  const [manualRecs, setManualRecs] = useState([]);
  const [toast, setToast] = useState('');

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  const loadList = async () => {
    const [exs, cls, stus, kRes, causes] = await Promise.all([
      api('/api/exams'),
      api('/api/classes'),
      api('/api/students'),
      api('/api/knowledge'),
      api('/api/error-causes')
    ]);
    setExams(exs);
    setClasses(cls);
    setStudents(stus);
    setKnowledgeFlat(kRes.flat.filter((n) => n.level === 2));
    setErrorCauses(causes);
    if (!selectedExamId && exs.length > 0) {
      const preferred = initialFilter?.classId
        ? exs.find((e) => e.class_id === initialFilter.classId)
        : exs[0];
      setSelectedExamId((preferred || exs[0]).id);
    }
  };

  const loadExamDetail = async (id) => {
    if (!id) return;
    const [d, m] = await Promise.all([
      api(`/api/exams/${id}`),
      api(`/api/analytics/exam/${id}/matrix`)
    ]);
    setDetail(d);
    setMatrix(m);
    setTemplateRows(d.questions.map((q) => ({ ...q })));
    if (d.submissions.length > 0 && !manualStuId) {
      setManualStuId(String(d.submissions[0].student_id));
    }
  };

  useEffect(() => { loadList().catch(() => {}); }, []);
  useEffect(() => { if (selectedExamId) loadExamDetail(selectedExamId).catch(() => {}); }, [selectedExamId]);

  useEffect(() => {
    if (!detail || !manualStuId) return;
    const stuId = Number(manualStuId);
    const existing = detail.records.filter((r) => r.student_id === stuId);
    const byQ = new Map(existing.map((r) => [String(r.q_no), r]));
    const rows = (detail.questions.length > 0 ? detail.questions : existing).map((q) => {
      const r = byQ.get(String(q.q_no));
      return {
        question_id: q.id || r?.question_id || null,
        q_no: q.q_no,
        q_type: q.q_type || r?.q_type || '单选题',
        full_score: q.full_score,
        earned_score: r ? r.earned_score : q.full_score,
        knowledge_code: r?.knowledge_code || q.knowledge_code || '',
        error_cause_code: r?.error_cause_code || '',
        diagnosis: r?.diagnosis || '',
        mastery_status: r?.mastery_status || 'pending'
      };
    });
    setManualRecs(rows);
  }, [detail, manualStuId]);

  const handleCreateExam = async (e) => {
    e.preventDefault();
    const created = await api('/api/exams', {
      method: 'POST',
      body: {
        title: newExam.title,
        stage: newExam.stage,
        exam_type: newExam.exam_type,
        exam_date: newExam.exam_date,
        full_score: Number(newExam.full_score || 100),
        class_id: newExam.scope === 'class' && newExam.class_id ? Number(newExam.class_id) : null,
        student_id: newExam.scope === '1v1' && newExam.student_id ? Number(newExam.student_id) : null,
        notes: newExam.notes
      }
    });
    setShowNewExam(false);
    setNewExam((p) => ({ ...p, title: '', notes: '' }));
    await loadList();
    setSelectedExamId(created.id);
    showToast('新考试已创建');
  };

  const handleTriggerAntigravityJob = async () => {
    if (!selectedExamId) return;
    const job = await api('/api/jobs', {
      method: 'POST',
      body: { exam_id: selectedExamId, prompt_note: '请读图完成逐题诊断、错因归类、后续课程设计与家长反馈' }
    });
    setAgyModal(job);
    setImportStatus('');
    setImportJsonText('');
    loadExamDetail(selectedExamId);
  };

  const handleImportJson = async () => {
    if (!importJsonText.trim()) return;
    try {
      const parsed = JSON.parse(importJsonText);
      const jobCode = agyModal?.job_code || parsed.job_code || 'MANUAL';
      const res = await api(`/api/jobs/${encodeURIComponent(jobCode)}/import`, {
        method: 'POST',
        body: { ...parsed, exam_id: parsed.exam_id || selectedExamId }
      });
      setImportStatus(`导入成功！更新 ${res.submissions_updated} 份答卷、${res.records_inserted} 条题目记录${res.lessons_created ? `、生成 ${res.lessons_created} 节针对性课程` : ''}。`);
      loadExamDetail(selectedExamId);
    } catch (err) {
      setImportStatus(`导入失败：${err.message}`);
    }
  };

  const handleDesktopUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !selectedExamId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('captured_via', 'desktop');
      fd.append('image_role', uploadTargetStu ? 'answer_sheet' : 'paper_blank');
      if (uploadTargetStu) fd.append('student_id', uploadTargetStu);
      for (const f of files) {
        fd.append('files', await compressImageForUpload(f));
      }
      await api(`/api/exams/${selectedExamId}/images`, { method: 'POST', body: fd, isFormData: true });
      showToast(`已上传 ${files.length} 张原图`);
      loadExamDetail(selectedExamId);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveTemplate = async () => {
    await api(`/api/exams/${selectedExamId}/questions`, {
      method: 'PUT',
      body: { questions: templateRows }
    });
    showToast('试卷模板已保存，全班复用生效');
    loadExamDetail(selectedExamId);
  };

  const handleSaveManualRecords = async () => {
    if (!manualStuId) return;
    await api(`/api/exams/${selectedExamId}/submissions/${manualStuId}/records`, {
      method: 'PUT',
      body: { records: manualRecs }
    });
    showToast('学生得分与错因已更新');
    loadExamDetail(selectedExamId);
  };

  const handleSaveCellEdit = async () => {
    if (!editingCell?.record_id) return;
    await api(`/api/question-records/${editingCell.record_id}`, {
      method: 'PATCH',
      body: {
        earned_score: Number(editingCell.earned_score),
        is_mistake: Number(editingCell.earned_score) < Number(editingCell.full_score) ? 1 : 0,
        error_cause_code: editingCell.error_cause_code || null,
        diagnosis: editingCell.diagnosis || '',
        mastery_status: editingCell.mastery_status
      }
    });
    setEditingCell(null);
    showToast('单题诊断已微调');
    loadExamDetail(selectedExamId);
  };

  const stageKnowledge = knowledgeFlat.filter((k) => !detail?.exam?.stage || k.stage === detail.exam.stage);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {toast && (
        <div className="fixed top-5 right-6 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* Left Sidebar: Exam List */}
      <aside className="lg:col-span-3 space-y-3">
        <button
          onClick={() => setShowNewExam(true)}
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs"
        >
          <Plus className="w-4 h-4" />新建考试 / 诊断卷
        </button>

        <div className="space-y-2">
          {exams.map((ex) => {
            const active = ex.id === selectedExamId;
            return (
              <div
                key={ex.id}
                onClick={() => { setSelectedExamId(ex.id); setManualStuId(''); }}
                className={`p-3.5 rounded-2xl border cursor-pointer transition ${active ? 'bg-white border-indigo-500 ring-2 ring-indigo-100 shadow-xs' : 'bg-white/80 border-slate-200 hover:border-slate-300'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${ex.stage === 'senior' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700'}`}>
                    {ex.stage === 'senior' ? '高中' : '初中'} · {ex.exam_type}
                  </span>
                  <span className="text-[11px] text-slate-400">{ex.exam_date}</span>
                </div>
                <div className="font-bold text-sm text-slate-900 mt-1.5 leading-snug">{ex.title}</div>
                <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                  <span>{ex.class_name || ex.student_name || '未绑定'}</span>
                  <span>{ex.avg_score != null ? `均分 ${Math.round(ex.avg_score * 10) / 10}` : `${ex.image_count}张图`}</span>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:col-span-9 space-y-4">
        {!detail ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-400">
            请在左侧选择一场考试，或点击「新建考试」开始采集与分析。
          </div>
        ) : (
          <>
            {/* Exam Header & Antigravity Action Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                      {detail.exam.class_name ? `6人小班：${detail.exam.class_name}` : `1v1：${detail.exam.student_name || '个人'}`}
                    </span>
                    <span className="text-xs text-slate-500">{detail.exam.exam_date} · 满分 {detail.exam.full_score} 分</span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 mt-1">{detail.exam.title}</h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleTriggerAntigravityJob}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-slate-900 to-indigo-900 hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />交给反重力分析 / 导入结果
                  </button>
                  <button
                    onClick={() => onNavigate('courses')}
                    className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold"
                  >
                    去针对性备课 →
                  </button>
                </div>
              </div>

              {/* Sub Tabs */}
              <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                {[
                  { id: 'matrix', label: detail.exam.class_id ? '6人小班考情矩阵（共性/个性）' : '考情逐题诊断矩阵', icon: Grid3X3 },
                  { id: 'images', label: `原卷与答题卡图库 (${detail.images.length})`, icon: ImageIcon },
                  { id: 'template', label: `试卷模板 (${detail.questions.length}题)`, icon: FileSpreadsheet },
                  { id: 'manual', label: '快速手动录分/微调', icon: Edit3 }
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setSubTab(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${subTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                    >
                      <Icon className="w-3.5 h-3.5" />{t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* TAB 1: 6-Student Comparison Matrix */}
            {subTab === 'matrix' && matrix && (
              <div className="space-y-4">
                {/* Auto-Split: Common Mistakes vs Individual Mistakes */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-rose-900">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        全班共性痛点（建议小班统一主讲）
                      </div>
                      <span className="text-[11px] bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full font-semibold">{matrix.common_questions.length} 题</span>
                    </div>
                    {matrix.common_questions.length === 0 ? (
                      <div className="text-xs text-rose-700/70">暂无达到共性阈值的翻车题。</div>
                    ) : (
                      <div className="space-y-2">
                        {matrix.common_questions.map((q) => (
                          <div key={q.q_no} className="bg-white/90 rounded-xl p-2.5 border border-rose-100 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold text-slate-900">第 {q.q_no} 题 · {q.knowledge_name}</span>
                              <span className="font-bold text-rose-600 shrink-0 whitespace-nowrap">{q.mistake_count}/{matrix.student_count} 人错 · 均分率 {q.avg_rate}%</span>
                            </div>
                            {q.top_causes.length > 0 && (
                              <div className="text-[11px] text-slate-500 mt-1">
                                高频错因：{q.top_causes.map((c) => `${c.label}(${c.count})`).join('、')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
                        <UserCheck className="w-4 h-4 text-amber-600" />
                        个人特性错题（建议课后分层点拨）
                      </div>
                      <span className="text-[11px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full font-semibold">{matrix.individual_questions.length} 题</span>
                    </div>
                    {matrix.individual_questions.length === 0 ? (
                      <div className="text-xs text-amber-800/70">暂无零星个性错题。</div>
                    ) : (
                      <div className="space-y-2">
                        {matrix.individual_questions.map((q) => (
                          <div key={q.q_no} className="bg-white/90 rounded-xl p-2.5 border border-amber-100 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold text-slate-900">第 {q.q_no} 题 · {q.knowledge_name}</span>
                              <span className="text-amber-800 font-semibold shrink-0 whitespace-nowrap">{q.mistake_count} 人错</span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-1">
                              涉及学生：{q.missed_by.map((m) => `${m.student_name}(${m.error_cause_label || '失分'})`).join('、')}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Full Interactive Heatmap Matrix Table */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                    <div className="text-sm font-bold text-slate-900">逐题得分热力矩阵（点击任意格子可查看/微调诊断）</div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300 inline-block" />满分</span>
                      <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-300 inline-block" />部分扣分</span>
                      <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded bg-rose-100 border border-rose-300 inline-block" />严重失分/0分</span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="text-left px-4 py-2.5 font-bold text-slate-700 sticky left-0 bg-slate-50 min-w-[100px]">学生</th>
                          <th className="px-3 py-2.5 font-bold text-slate-700 text-center">总分</th>
                          {matrix.questions.map((q) => (
                            <th key={q.q_no} className="px-2.5 py-2 text-center min-w-[68px]" title={`${q.knowledge_name}（满分${q.full_score}）`}>
                              <div className="font-bold text-slate-900">Q{q.q_no}</div>
                              <div className={`text-[10px] font-medium ${q.category === 'common' ? 'text-rose-600' : 'text-slate-400'}`}>
                                {q.category === 'common' ? '共性' : `${q.full_score}分`}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {matrix.rows.map((row) => (
                          <tr key={row.student_id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-bold text-indigo-700 hover:underline cursor-pointer sticky left-0 bg-white" onClick={() => onSelectStudent(row.student_id)}>
                              {row.student_name}
                            </td>
                            <td className="px-3 py-2.5 text-center font-extrabold text-slate-900">
                              {row.total_score ?? '--'}
                            </td>
                            {row.cells.map((c) => {
                              if (c.status === 'empty') {
                                return <td key={c.q_no} className="px-2 py-2 text-center text-slate-300">-</td>;
                              }
                              const cls = !c.is_mistake
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : c.ratio >= 0.5
                                  ? 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                                  : 'bg-rose-100 text-rose-800 hover:bg-rose-200 font-bold';
                              return (
                                <td key={c.q_no} className="p-1 text-center">
                                  <button
                                    onClick={() => setEditingCell({ ...c, student_name: row.student_name })}
                                    className={`w-full py-1.5 px-1 rounded-lg transition ${cls}`}
                                    title={c.diagnosis || '点击查看/修改'}
                                  >
                                    <div>{c.earned_score}/{c.full_score}</div>
                                    {c.error_cause_label && <div className="text-[9px] truncate opacity-80">{c.error_cause_label}</div>}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Images Gallery & Desktop Upload */}
            {subTab === 'images' && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="text-sm font-bold text-slate-900">试卷原卷与学生答题卡照片（供反重力直接读图）</div>
                  <div className="flex items-center gap-2">
                    <select value={uploadTargetStu} onChange={(e) => setUploadTargetStu(e.target.value)} className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white">
                      <option value="">上传为空白原卷</option>
                      {detail.submissions.map((s) => <option key={s.student_id} value={s.student_id}>{s.student_name} 答题卡</option>)}
                    </select>
                    <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />{uploading ? '上传中...' : '电脑批量上传'}
                      <input type="file" accept="image/*" multiple className="hidden" onChange={handleDesktopUpload} />
                    </label>
                  </div>
                </div>

                {detail.images.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    暂无照片。可以用手机扫码直连拍照，或点击右上角从电脑上传。
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {detail.images.map((img) => (
                      <div key={img.id} className="group border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                        <img
                          src={img.url}
                          alt=""
                          onClick={() => setLightboxUrl(img.url)}
                          className="w-full h-44 object-cover cursor-zoom-in"
                        />
                        <div className="p-2 flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-700 truncate">
                            {img.image_role === 'paper_blank' ? '空白原卷' : `${img.student_name || '学生'} 答题卡`}
                          </span>
                          <button
                            onClick={async () => { await api(`/api/images/${img.id}`, { method: 'DELETE' }); loadExamDetail(selectedExamId); }}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Reusable Exam Question Template */}
            {subTab === 'template' && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-slate-900">可复用试卷模板（一套卷子建一次，6人小班共享）</div>
                    <p className="text-xs text-slate-500">也可以不手填——上传原卷后让反重力分析自动填充本表。</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setTemplateRows((r) => [...r, { q_no: String(r.length + 1), q_type: '单选题', full_score: 6, knowledge_code: '', topic_label: '', difficulty: '中档' }])}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
                    >
                      + 加一题
                    </button>
                    <button onClick={handleSaveTemplate} className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">
                      保存模板
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 text-left">
                        <th className="py-2 pr-2 w-16">题号</th>
                        <th className="py-2 pr-2 w-24">题型</th>
                        <th className="py-2 pr-2 w-16">满分</th>
                        <th className="py-2 pr-2">绑定物理知识点</th>
                        <th className="py-2">考点/模型简称</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {templateRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-2">
                            <input value={row.q_no} onChange={(e) => { const n = [...templateRows]; n[idx].q_no = e.target.value; setTemplateRows(n); }} className="w-full border border-slate-200 rounded px-2 py-1" />
                          </td>
                          <td className="py-1.5 pr-2">
                            <select value={row.q_type} onChange={(e) => { const n = [...templateRows]; n[idx].q_type = e.target.value; setTemplateRows(n); }} className="w-full border border-slate-200 rounded px-1.5 py-1 bg-white">
                              {['单选题', '多选题', '填空题', '实验题', '计算题', '作图题'].map((t) => <option key={t}>{t}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 pr-2">
                            <input type="number" value={row.full_score} onChange={(e) => { const n = [...templateRows]; n[idx].full_score = Number(e.target.value); setTemplateRows(n); }} className="w-full border border-slate-200 rounded px-2 py-1" />
                          </td>
                          <td className="py-1.5 pr-2">
                            <select value={row.knowledge_code || ''} onChange={(e) => { const n = [...templateRows]; n[idx].knowledge_code = e.target.value; setTemplateRows(n); }} className="w-full border border-slate-200 rounded px-2 py-1 bg-white">
                              <option value="">-- 选择标准知识点 --</option>
                              {stageKnowledge.map((k) => <option key={k.code} value={k.code}>[{k.book}] {k.name}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5">
                            <input value={row.topic_label || ''} onChange={(e) => { const n = [...templateRows]; n[idx].topic_label = e.target.value; setTemplateRows(n); }} className="w-full border border-slate-200 rounded px-2 py-1" placeholder="如：倾斜传送带共速判据" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: Fast Manual Score Entry / Override */}
            {subTab === 'manual' && (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-600">选择学生：</span>
                    {detail.submissions.map((s) => (
                      <button
                        key={s.student_id}
                        onClick={() => setManualStuId(String(s.student_id))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${String(manualStuId) === String(s.student_id) ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}
                      >
                        {s.student_name}
                      </button>
                    ))}
                  </div>
                  <button onClick={handleSaveManualRecords} className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
                    保存该生得分（总计 {manualRecs.reduce((a, r) => a + Number(r.earned_score || 0), 0)} 分）
                  </button>
                </div>

                <div className="space-y-2">
                  {manualRecs.map((r, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                      <div className="col-span-1 font-bold text-slate-800">Q{r.q_no}</div>
                      <div className="col-span-2 flex items-center gap-1">
                        <input
                          type="number"
                          value={r.earned_score}
                          max={r.full_score}
                          min={0}
                          onChange={(e) => { const n = [...manualRecs]; n[idx].earned_score = Number(e.target.value); setManualRecs(n); }}
                          className="w-14 border border-slate-300 rounded px-1.5 py-1 bg-white font-bold"
                        />
                        <span className="text-slate-400">/ {r.full_score}</span>
                      </div>
                      <div className="col-span-3">
                        <select
                          value={r.error_cause_code || ''}
                          onChange={(e) => { const n = [...manualRecs]; n[idx].error_cause_code = e.target.value; setManualRecs(n); }}
                          className="w-full border border-slate-200 rounded px-2 py-1 bg-white"
                        >
                          <option value="">无错因（满分）</option>
                          {errorCauses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                        </select>
                      </div>
                      <div className="col-span-6">
                        <input
                          value={r.diagnosis || ''}
                          onChange={(e) => { const n = [...manualRecs]; n[idx].diagnosis = e.target.value; setManualRecs(n); }}
                          placeholder="一句话写明具体错因或卡壳点..."
                          className="w-full border border-slate-200 rounded px-2.5 py-1 bg-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal: Antigravity Direct Analysis Bridge */}
      {agyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setAgyModal(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-lg text-slate-900">反重力直连分析桥接（{agyModal.job_code}）</h3>
              </div>
              <button onClick={() => setAgyModal(null)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-bold text-indigo-900">方式一（最推荐）：把下面指令发给反重力，它会自动看图分析并直接写回本系统</div>
              <pre className="text-xs bg-white border border-indigo-100 rounded-lg p-3 whitespace-pre-wrap text-slate-800 font-sans leading-relaxed">{agyModal.antigravity_prompt}</pre>
              <button
                onClick={async () => { await copyText(agyModal.antigravity_prompt); setCopiedPrompt(true); setTimeout(() => setCopiedPrompt(false), 1800); }}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                {copiedPrompt ? <><Check className="w-3.5 h-3.5" />已复制！直接粘贴到 Antigravity 对话框</> : <><Copy className="w-3.5 h-3.5" />一键复制反重力分析指令</>}
              </button>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-2">
              <div className="text-xs font-bold text-slate-700">方式二（手动粘贴导入）：也可以把反重力输出的 JSON 粘贴到下方直接导入</div>
              <textarea
                rows={6}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder='{"exam_id": 2, "submissions": [...]}'
                className="w-full font-mono text-xs border border-slate-300 rounded-xl p-3"
              />
              {importStatus && <div className="text-xs font-semibold text-indigo-700 bg-indigo-50 p-2.5 rounded-lg">{importStatus}</div>}
              <div className="flex justify-end gap-2">
                <button onClick={() => setAgyModal(null)} className="px-4 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-100">关闭</button>
                <button onClick={handleImportJson} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800">校验并导入数据库</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cell Quick Edit */}
      {editingCell && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setEditingCell(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">{editingCell.student_name} · 第 {editingCell.q_no} 题诊断微调</h3>
              <button onClick={() => setEditingCell(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">得分（满分 {editingCell.full_score}）</label>
                <input type="number" value={editingCell.earned_score} onChange={(e) => setEditingCell({ ...editingCell, earned_score: e.target.value })} className="w-full border border-slate-300 rounded-lg px-2.5 py-2" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">标准化错因</label>
                <select value={editingCell.error_cause_code || ''} onChange={(e) => setEditingCell({ ...editingCell, error_cause_code: e.target.value })} className="w-full border border-slate-300 rounded-lg px-2 py-2 bg-white">
                  <option value="">无错因</option>
                  {errorCauses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select>
              </div>
            </div>
            <div className="text-xs">
              <label className="block text-slate-600 font-semibold mb-1">诊断说明（支持 $LaTeX$ 公式）</label>
              <textarea rows={3} value={editingCell.diagnosis || ''} onChange={(e) => setEditingCell({ ...editingCell, diagnosis: e.target.value })} className="w-full border border-slate-300 rounded-lg p-2.5" />
            </div>
            <div className="text-xs">
              <label className="block text-slate-600 font-semibold mb-1">错题消灭状态</label>
              <select value={editingCell.mastery_status} onChange={(e) => setEditingCell({ ...editingCell, mastery_status: e.target.value })} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
                <option value="pending">待讲解</option>
                <option value="taught">已讲待练</option>
                <option value="retest_needed">待二刷验收</option>
                <option value="mastered">已销号掌握</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setEditingCell(null)} className="px-3.5 py-1.5 rounded-lg text-xs text-slate-600">取消</button>
              <button onClick={handleSaveCellEdit} className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold">保存修改</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Exam */}
      {showNewExam && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setShowNewExam(false)}>
          <form onSubmit={handleCreateExam} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-sm">
            <h3 className="font-bold text-lg text-slate-900">新建考试 / 诊断卷</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">考试名称 *</label>
                <input required value={newExam.title} onChange={(e) => setNewExam({ ...newExam, title: e.target.value })} placeholder="例：高一1月期末全真模拟" className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">学段</label>
                  <select value={newExam.stage} onChange={(e) => setNewExam({ ...newExam, stage: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2 bg-white">
                    <option value="senior">高中物理</option>
                    <option value="junior">初中物理</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">类型</label>
                  <select value={newExam.exam_type} onChange={(e) => setNewExam({ ...newExam, exam_type: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2 bg-white">
                    {['月考', '周测', '期中', '期末', '专题诊断', '模拟考'].map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">满分</label>
                  <input type="number" value={newExam.full_score} onChange={(e) => setNewExam({ ...newExam, full_score: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">考试日期</label>
                  <input type="date" value={newExam.exam_date} onChange={(e) => setNewExam({ ...newExam, exam_date: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2.5 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">适用范围</label>
                  <select value={newExam.scope} onChange={(e) => setNewExam({ ...newExam, scope: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2.5 py-2 bg-white">
                    <option value="class">6人小班同卷</option>
                    <option value="1v1">1v1 个人考试</option>
                  </select>
                </div>
              </div>
              {newExam.scope === 'class' ? (
                <select required value={newExam.class_id} onChange={(e) => setNewExam({ ...newExam, class_id: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                  <option value="">-- 选择所属 6人小班 --</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              ) : (
                <select required value={newExam.student_id} onChange={(e) => setNewExam({ ...newExam, student_id: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                  <option value="">-- 选择 1v1 学生 --</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.name}（{s.grade}）</option>)}
                </select>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewExam(false)} className="px-4 py-2 rounded-xl text-xs text-slate-600">取消</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">创建考试</button>
            </div>
          </form>
        </div>
      )}

      {/* Lightbox */}
      {lightboxUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="" className="max-h-[90vh] max-w-[92vw] rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  );
}
