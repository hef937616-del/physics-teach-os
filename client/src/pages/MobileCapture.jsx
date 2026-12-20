import React, { useEffect, useRef, useState } from 'react';
import {
  Camera, ImagePlus, CheckCircle2, Sparkles, Users, User, Plus,
  Send, ArrowLeft, ClipboardCheck, Loader2, Trash2
} from 'lucide-react';
import { api, compressImageForUpload } from '../lib/api.js';

export default function MobileCapture() {
  const [tab, setTab] = useState('capture'); // 'capture' | 'checkin'
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);

  // Capture flow state
  const [scopeType, setScopeType] = useState('class'); // 'class' | '1v1'
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selected1v1Id, setSelected1v1Id] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [creatingExam, setCreatingExam] = useState(false);
  const [newExamTitle, setNewExamTitle] = useState('');
  const [newExamType, setNewExamType] = useState('月考');

  const [photoRole, setPhotoRole] = useState('answer_sheet'); // 'paper_blank' | 'answer_sheet'
  const [activeStudentId, setActiveStudentId] = useState('');
  const [pendingFiles, setPendingFiles] = useState([]); // { file, previewUrl }
  const [uploading, setUploading] = useState(false);
  const [uploadedLog, setUploadedLog] = useState([]); // recent uploads in this session
  const [jobMessage, setJobMessage] = useState('');
  const [toast, setToast] = useState('');

  // Quick 15s check-in state
  const [checkinStudentId, setCheckinStudentId] = useState('');
  const [focusLevel, setFocusLevel] = useState('专注');
  const [masteryLevel, setMasteryLevel] = useState('基本掌握');
  const [homeworkDone, setHomeworkDone] = useState('已完成');
  const [quickNote, setQuickNote] = useState('');
  const [savingCheckin, setSavingCheckin] = useState(false);

  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const loadBase = async () => {
    setLoading(true);
    try {
      const [cls, stus, exs] = await Promise.all([
        api('/api/classes'),
        api('/api/students'),
        api('/api/exams')
      ]);
      setClasses(cls);
      setStudents(stus);
      setExams(exs);
      if (cls.length > 0 && !selectedClassId) {
        setSelectedClassId(String(cls[0].id));
        if (cls[0].students?.length > 0) setActiveStudentId(String(cls[0].students[0].id));
      }
      const oneOnOnes = stus.filter((s) => s.mode === 'one_on_one');
      if (oneOnOnes.length > 0 && !selected1v1Id) {
        setSelected1v1Id(String(oneOnOnes[0].id));
      }
      if (stus.length > 0 && !checkinStudentId) {
        setCheckinStudentId(String(stus[0].id));
      }
      if (exs.length > 0 && !selectedExamId) {
        setSelectedExamId(String(exs[0].id));
      }
    } catch (e) {
      showToast(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadBase(); }, []);

  const currentClass = classes.find((c) => String(c.id) === String(selectedClassId));
  const oneOnOneStudents = students.filter((s) => s.mode === 'one_on_one');
  const filteredExams = exams.filter((e) => {
    if (scopeType === 'class' && selectedClassId) return String(e.class_id) === String(selectedClassId);
    if (scopeType === '1v1' && selected1v1Id) return String(e.student_id) === String(selected1v1Id);
    return true;
  });

  useEffect(() => {
    if (scopeType === 'class' && currentClass?.students?.length > 0) {
      setActiveStudentId(String(currentClass.students[0].id));
    } else if (scopeType === '1v1' && selected1v1Id) {
      setActiveStudentId(String(selected1v1Id));
    }
  }, [scopeType, selectedClassId, selected1v1Id]);

  useEffect(() => {
    if (filteredExams.length > 0) {
      if (!filteredExams.some((e) => String(e.id) === String(selectedExamId))) {
        setSelectedExamId(String(filteredExams[0].id));
      }
    } else {
      setSelectedExamId('');
    }
  }, [scopeType, selectedClassId, selected1v1Id, exams]);

  const handleCreateExam = async () => {
    if (!newExamTitle.trim()) return showToast('请输入考试名称');
    try {
      const targetStu = oneOnOneStudents.find((s) => String(s.id) === String(selected1v1Id));
      const created = await api('/api/exams', {
        method: 'POST',
        body: {
          title: newExamTitle.trim(),
          stage: scopeType === 'class' ? (currentClass?.stage || 'senior') : (targetStu?.stage || 'junior'),
          exam_type: newExamType,
          class_id: scopeType === 'class' ? Number(selectedClassId) : null,
          student_id: scopeType === '1v1' ? Number(selected1v1Id) : null
        }
      });
      setNewExamTitle('');
      setCreatingExam(false);
      await loadBase();
      setSelectedExamId(String(created.id));
      showToast('考试已创建，可直接拍照上传');
    } catch (e) {
      showToast(e.message);
    }
  };

  const handleSelectFiles = async (e) => {
    const rawFiles = Array.from(e.target.files || []);
    if (rawFiles.length === 0) return;
    const processed = [];
    for (const f of rawFiles) {
      const comp = await compressImageForUpload(f);
      processed.push({ file: comp, previewUrl: URL.createObjectURL(comp) });
    }
    setPendingFiles((prev) => [...prev, ...processed]);
    e.target.value = '';
  };

  const removePending = (idx) => {
    setPendingFiles((prev) => {
      const next = [...prev];
      if (next[idx]?.previewUrl) URL.revokeObjectURL(next[idx].previewUrl);
      next.splice(idx, 1);
      return next;
    });
  };

  const handleUpload = async () => {
    if (!selectedExamId) return showToast('请先选择或新建一场考试');
    if (pendingFiles.length === 0) return showToast('请先拍摄或选择照片');
    if (photoRole === 'answer_sheet' && !activeStudentId) return showToast('请点选对应学生');

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image_role', photoRole);
      fd.append('captured_via', 'mobile');
      if (photoRole === 'answer_sheet') fd.append('student_id', activeStudentId);
      pendingFiles.forEach((p) => fd.append('files', p.file));

      const res = await api(`/api/exams/${selectedExamId}/images`, {
        method: 'POST',
        body: fd,
        isFormData: true
      });

      const stuName = photoRole === 'paper_blank'
        ? '空白原卷'
        : (students.find((s) => String(s.id) === String(activeStudentId))?.name || '学生答题卡');

      setUploadedLog((prev) => [{
        time: new Date().toTimeString().slice(0, 5),
        label: stuName,
        count: res.count,
        examId: selectedExamId
      }, ...prev]);

      pendingFiles.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPendingFiles([]);
      showToast(`已成功上传 ${res.count} 张（${stuName}）`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleQueueToAntigravity = async () => {
    if (!selectedExamId) return showToast('请先选择一场考试');
    try {
      const job = await api('/api/jobs', {
        method: 'POST',
        body: { exam_id: Number(selectedExamId), prompt_note: '手机端刚完成现场拍照采集，请直接读图诊断并写回系统' }
      });
      setJobMessage(`已入队：${job.job_code}！回到电脑端打开反重力即可一键分析。`);
      showToast(`已创建分析任务 ${job.job_code}`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSaveCheckin = async () => {
    if (!checkinStudentId) return showToast('请选择学生');
    setSavingCheckin(true);
    try {
      await api('/api/checkins', {
        method: 'POST',
        body: {
          student_id: Number(checkinStudentId),
          focus_level: focusLevel,
          mastery_level: masteryLevel,
          homework_done: homeworkDone,
          quick_note: quickNote.trim()
        }
      });
      setQuickNote('');
      showToast('课后速记已直存本地数据库 ✓');
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingCheckin(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-12 max-w-lg mx-auto">
      {/* Sticky mobile header */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white px-4 py-3.5 shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] text-indigo-300 font-medium">Physics TeachOS · 手机极速采集端</div>
            <h1 className="text-base font-bold tracking-tight">物理试卷拍照 & 课后速记</h1>
          </div>
          <a href="/" className="text-xs bg-white/10 hover:bg-white/20 px-2.5 py-1.5 rounded-lg flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />电脑端
          </a>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 bg-slate-800 p-1 rounded-xl">
          <button
            onClick={() => setTab('capture')}
            className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${tab === 'capture' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-300'}`}
          >
            <Camera className="w-4 h-4" />拍试卷 / 答题卡
          </button>
          <button
            onClick={() => setTab('checkin')}
            className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${tab === 'checkin' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-300'}`}
          >
            <ClipboardCheck className="w-4 h-4" />15秒课后速记
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-full shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-slate-500 text-sm">正在连接 Mac 本地数据库...</div>
      ) : tab === 'capture' ? (
        <div className="p-3.5 space-y-3.5">
          {/* Step 1: Class vs 1v1 */}
          <section className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 space-y-3">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">① 选择教学对象</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setScopeType('class')}
                className={`py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-1.5 ${scopeType === 'class' ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}
              >
                <Users className="w-4 h-4" />6人小班
              </button>
              <button
                onClick={() => setScopeType('1v1')}
                className={`py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-1.5 ${scopeType === '1v1' ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}
              >
                <User className="w-4 h-4" />1v1 学生
              </button>
            </div>

            {scopeType === 'class' ? (
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}（{c.stage === 'junior' ? '初中' : '高中'} · {c.students?.length || 0}人）</option>
                ))}
              </select>
            ) : (
              <select
                value={selected1v1Id}
                onChange={(e) => setSelected1v1Id(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
              >
                {oneOnOneStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}（{s.grade} · {s.stage === 'junior' ? '初中物理' : '高中物理'}）</option>
                ))}
              </select>
            )}
          </section>

          {/* Step 2: Select or quick-create exam */}
          <section className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">② 选择考试 / 新建考试</div>
              <button
                onClick={() => setCreatingExam(!creatingExam)}
                className="text-xs font-semibold text-indigo-600 flex items-center gap-0.5"
              >
                <Plus className="w-3.5 h-3.5" />{creatingExam ? '取消' : '快速新建'}
              </button>
            </div>

            {creatingExam ? (
              <div className="space-y-2 bg-indigo-50/60 p-3 rounded-xl border border-indigo-100">
                <input
                  value={newExamTitle}
                  onChange={(e) => setNewExamTitle(e.target.value)}
                  placeholder="例：高一12月牛顿定律周测"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <select value={newExamType} onChange={(e) => setNewExamType(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs">
                    {['周测', '月考', '期中', '期末', '专题诊断', '模拟考'].map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <button onClick={handleCreateExam} className="flex-1 bg-indigo-600 text-white rounded-lg text-xs font-semibold py-2">
                    创建并选中
                  </button>
                </div>
              </div>
            ) : (
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
              >
                {filteredExams.length === 0 && <option value="">暂无考试，请点击右上角快速新建</option>}
                {filteredExams.map((e) => (
                  <option key={e.id} value={e.id}>{e.exam_date} · {e.title}</option>
                ))}
              </select>
            )}
          </section>

          {/* Step 3: Tap Blank Paper OR specific student in the 6-student class */}
          <section className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 space-y-3">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">③ 正在拍谁的卷子？</div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setPhotoRole('paper_blank')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${photoRole === 'paper_blank' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'}`}
              >
                空白原卷（题目）
              </button>
              {scopeType === 'class'
                ? (currentClass?.students || []).map((st) => (
                    <button
                      key={st.id}
                      onClick={() => { setPhotoRole('answer_sheet'); setActiveStudentId(String(st.id)); }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${photoRole === 'answer_sheet' && String(activeStudentId) === String(st.id) ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-700 border-slate-200'}`}
                    >
                      {st.name}
                    </button>
                  ))
                : oneOnOneStudents.filter((s) => String(s.id) === String(selected1v1Id)).map((st) => (
                    <button
                      key={st.id}
                      onClick={() => { setPhotoRole('answer_sheet'); setActiveStudentId(String(st.id)); }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${photoRole === 'answer_sheet' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}
                    >
                      {st.name}（答题卡）
                    </button>
                  ))}
            </div>

            {/* Camera & Gallery Inputs */}
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={handleSelectFiles} />
            <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={handleSelectFiles} />

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => cameraRef.current?.click()}
                className="py-4 rounded-2xl bg-indigo-600 active:bg-indigo-700 text-white font-semibold text-sm flex flex-col items-center gap-1.5 shadow-sm"
              >
                <Camera className="w-6 h-6" />
                <span>拍照连拍</span>
              </button>
              <button
                onClick={() => galleryRef.current?.click()}
                className="py-4 rounded-2xl bg-slate-100 active:bg-slate-200 text-slate-800 font-semibold text-sm flex flex-col items-center gap-1.5 border border-slate-200"
              >
                <ImagePlus className="w-6 h-6 text-indigo-600" />
                <span>相册多选</span>
              </button>
            </div>

            {pendingFiles.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-500">待上传预览（{pendingFiles.length} 张）：</div>
                <div className="grid grid-cols-3 gap-2">
                  {pendingFiles.map((item, idx) => (
                    <div key={idx} className="relative rounded-xl overflow-hidden border border-slate-200 aspect-3/4 bg-slate-50">
                      <img src={item.previewUrl} alt="" className="w-full h-full object-cover" />
                      <button
                        onClick={() => removePending(idx)}
                        className="absolute top-1 right-1 bg-slate-900/70 text-white p-1 rounded-full"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={handleUpload}
                  disabled={uploading}
                  className="w-full py-3 rounded-xl bg-emerald-600 active:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />正在直传至 Mac...</> : <><Send className="w-4 h-4" />立即上传这 {pendingFiles.length} 张</>}
                </button>
              </div>
            )}
          </section>

          {/* Session Upload Log + One-Tap Queue to Antigravity */}
          <section className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span className="text-sm font-bold">拍完了？交给反重力分析</span>
              </div>
              {uploadedLog.length > 0 && <span className="text-[11px] bg-white/15 px-2 py-0.5 rounded-full">本次已传 {uploadedLog.reduce((a, b) => a + b.count, 0)} 张</span>}
            </div>
            {uploadedLog.length > 0 && (
              <div className="space-y-1 text-xs text-slate-300">
                {uploadedLog.slice(0, 5).map((l, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{l.time} 已传「{l.label}」{l.count} 张</span>
                  </div>
                ))}
              </div>
            )}
            <button
              onClick={handleQueueToAntigravity}
              className="w-full py-3 rounded-xl bg-amber-400 active:bg-amber-500 text-slate-950 font-bold text-sm"
            >
              加入「待反重力分析」队列
            </button>
            {jobMessage && <div className="text-xs text-emerald-300 bg-emerald-950/60 p-2.5 rounded-xl border border-emerald-700/50">{jobMessage}</div>}
          </section>
        </div>
      ) : (
        /* 15-Second Post-Class Quick Check-in */
        <div className="p-3.5 space-y-3.5">
          <section className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">选择学生</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {students.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setCheckinStudentId(String(st.id))}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${String(checkinStudentId) === String(st.id) ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}
                  >
                    {st.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">课堂专注度</label>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {['极佳', '专注', '略分心', '状态欠佳'].map((v) => (
                  <button
                    key={v}
                    onClick={() => setFocusLevel(v)}
                    className={`py-2 rounded-lg text-xs font-semibold border ${focusLevel === v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">本节内容掌握度</label>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {['完全掌握', '基本掌握', '仍需巩固', '未听懂'].map((v) => (
                  <button
                    key={v}
                    onClick={() => setMasteryLevel(v)}
                    className={`py-2 rounded-lg text-xs font-semibold border ${masteryLevel === v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">上次作业完成度</label>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {['高质量完成', '已完成', '部分完成', '未完成'].map((v) => (
                  <button
                    key={v}
                    onClick={() => setHomeworkDone(v)}
                    className={`py-2 rounded-lg text-xs font-semibold border ${homeworkDone === v ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'}`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">一句话速记（支持手机语音转文字）</label>
              <textarea
                rows={3}
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="例：倾斜传送带受力画图还有点慢，下节课前先抽查一道变式..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <button
              onClick={handleSaveCheckin}
              disabled={savingCheckin}
              className="w-full py-3.5 rounded-xl bg-indigo-600 active:bg-indigo-700 text-white font-bold text-sm"
            >
              {savingCheckin ? '保存中...' : '保存本节速记'}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
