import React, { useEffect, useState } from 'react';
import {
  Users, FileText, Sparkles, AlertTriangle, FolderInput, Copy, Check,
  Calendar, Smartphone, ArrowRight, Upload, CheckCircle2
} from 'lucide-react';
import { api, copyText } from '../lib/api.js';

export default function Dashboard({ onNavigate, onOpenQr }) {
  const [data, setData] = useState(null);
  const [accessInfo, setAccessInfo] = useState(null);
  const [exams, setExams] = useState([]);
  const [students, setStudents] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [assignState, setAssignState] = useState({}); // { fileName: { exam_id, student_id, image_role } }
  const [msg, setMsg] = useState('');

  const load = async () => {
    const [dash, acc, exs, stus] = await Promise.all([
      api('/api/system/dashboard'),
      api('/api/system/access-info'),
      api('/api/exams'),
      api('/api/students')
    ]);
    setData(dash);
    setAccessInfo(acc);
    setExams(exs);
    setStudents(stus);
  };

  useEffect(() => { load().catch(() => {}); }, []);

  const handleCopyPrompt = async (job) => {
    const prompt = [
      `请启用 teachos-analyst 技能，处理本地 Physics TeachOS 分析任务 ${job.job_code}。`,
      `目标：${job.class_name ? `6人小班「${job.class_name}」` : (job.student_name ? `1v1学生「${job.student_name}」` : '本次考试')} — ${job.exam_title || ''}。`,
      `请拉取任务包读图完成逐题得分/错因/知识点映射、针对性课程设计规划与家长反馈草稿，并通过 teachos-cli 校验写回本地数据库。`
    ].join('\n');
    await copyText(prompt);
    setCopiedId(job.job_code);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleAssignInbox = async (fileName) => {
    const cfg = assignState[fileName] || {};
    const examId = cfg.exam_id || exams[0]?.id;
    if (!examId) return setMsg('请先新建一场考试再归档图片');
    await api('/api/system/inbox/assign', {
      method: 'POST',
      body: {
        fileName,
        exam_id: Number(examId),
        student_id: cfg.student_id ? Number(cfg.student_id) : null,
        image_role: cfg.image_role || (cfg.student_id ? 'answer_sheet' : 'paper_blank')
      }
    });
    setMsg(`已归档 ${fileName} 到考试 #${examId}`);
    setTimeout(() => setMsg(''), 2500);
    load();
  };

  if (!data) {
    return <div className="p-8 text-slate-500 text-sm">正在加载教研工作台...</div>;
  }

  const { stats, pendingJobs, upcomingLessons, recentCheckins, inboxFiles } = data;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-xl text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />{msg}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div onClick={() => onNavigate('classes')} className="cursor-pointer bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:border-indigo-300 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">在读学生（小班 + 1v1）</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center"><Users className="w-4 h-4" /></div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">{stats.studentCount}</span>
            <span className="text-xs text-slate-500">{stats.classCount}个小班({stats.smallClassStudents}人) · {stats.oneOnOneStudents}位1v1</span>
          </div>
        </div>

        <div onClick={() => onNavigate('exams')} className="cursor-pointer bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:border-amber-300 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">待反重力分析任务</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><Sparkles className="w-4 h-4" /></div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">{stats.pendingJobCount}</span>
            <span className="text-xs text-slate-500">累计建档考试 {stats.examCount} 场</span>
          </div>
        </div>

        <div onClick={() => onNavigate('classes')} className="cursor-pointer bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:border-rose-300 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">未销号错题（待巩固闭环）</span>
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"><AlertTriangle className="w-4 h-4" /></div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-rose-600">{stats.openMistakes}</span>
            <span className="text-xs text-slate-500">需二刷变式验收后销号</span>
          </div>
        </div>

        <div onClick={onOpenQr} className="cursor-pointer bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl p-5 shadow-xs hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-200">手机端直连采集</span>
            <Smartphone className="w-4 h-4 text-amber-300" />
          </div>
          <div className="mt-2 text-base font-bold">扫码拍试卷 & 答题卡</div>
          <div className="mt-1 text-[11px] text-indigo-200 truncate">{accessInfo?.mobileUrl || '获取局域网地址中...'}</div>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 columns: Antigravity Queue + Upcoming Lessons */}
        <div className="lg:col-span-2 space-y-6">
          {/* Antigravity Analysis Queue */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                <h2 className="font-bold text-slate-900">反重力（Antigravity）待分析队列</h2>
              </div>
              <button onClick={() => onNavigate('exams')} className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1">
                去考试中心管理 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingJobs.length === 0 ? (
              <div className="bg-slate-50 rounded-xl p-5 text-sm text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-dashed border-slate-200">
                <div>
                  <div className="font-semibold text-slate-800">当前无排队任务</div>
                  <p className="text-xs text-slate-500 mt-0.5">手机扫码拍完试卷和答题卡并点击「加入待分析队列」，或去考试中心发起反重力分析。</p>
                </div>
                <button onClick={onOpenQr} className="shrink-0 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700">
                  打开手机扫码入口
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {pendingJobs.map((job) => (
                  <div key={job.id} className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">{job.job_code}</span>
                        <span className="font-semibold text-slate-900 text-sm">{job.exam_title}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {job.class_name || job.student_name || '待诊断'} · 已上传 {job.image_count} 张原图 · {job.created_at}
                      </div>
                    </div>
                    <button
                      onClick={() => handleCopyPrompt(job)}
                      className="shrink-0 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
                    >
                      {copiedId === job.job_code ? <><Check className="w-3.5 h-3.5 text-emerald-400" />已复制给反重力</> : <><Copy className="w-3.5 h-3.5" />复制反重力分析指令</>}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Upcoming Targeted Lessons */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600" />
                <h2 className="font-bold text-slate-900">近期针对性备课安排</h2>
              </div>
              <button onClick={() => onNavigate('courses')} className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1">
                进入备课工作台 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {upcomingLessons.length === 0 ? (
              <div className="text-sm text-slate-500 py-4 text-center">暂无待上课程安排</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingLessons.map((l) => (
                  <div
                    key={l.id}
                    onClick={() => onNavigate('courses', { planId: l.plan_id, lessonId: l.id })}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg cursor-pointer transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">第 {l.lesson_no} 讲</span>
                        <span className="font-semibold text-sm text-slate-900 truncate">{l.title}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {l.class_name || l.student_name} · {l.plan_title}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-medium text-slate-700">{l.scheduled_date || '待定日期'}</div>
                      <span className={`inline-block mt-0.5 text-[11px] px-2 py-0.5 rounded-full ${l.status === 'prepared' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {l.status === 'prepared' ? '已备好课' : '待备课'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Offline Inbox Quick Assign */}
          {inboxFiles.length > 0 && (
            <section className="bg-white rounded-2xl border border-amber-200 shadow-xs p-5">
              <div className="flex items-center gap-2 mb-3">
                <FolderInput className="w-5 h-5 text-amber-600" />
                <h2 className="font-bold text-slate-900">离线收件箱待归档照片（{inboxFiles.length} 张）</h2>
              </div>
              <div className="space-y-3">
                {inboxFiles.map((f) => {
                  const cfg = assignState[f.name] || {};
                  return (
                    <div key={f.name} className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <img src={f.url} alt="" className="w-14 h-14 object-cover rounded-lg border border-slate-200" />
                      <div className="flex-1 min-w-[180px] space-y-1.5">
                        <div className="text-xs font-semibold text-slate-800 truncate">{f.name}</div>
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={cfg.exam_id || exams[0]?.id || ''}
                            onChange={(e) => setAssignState((p) => ({ ...p, [f.name]: { ...cfg, exam_id: e.target.value } }))}
                            className="text-xs border border-slate-300 rounded-lg px-2 py-1 bg-white"
                          >
                            {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                          </select>
                          <select
                            value={cfg.student_id || ''}
                            onChange={(e) => setAssignState((p) => ({ ...p, [f.name]: { ...cfg, student_id: e.target.value } }))}
                            className="text-xs border border-slate-300 rounded-lg px-2 py-1 bg-white"
                          >
                            <option value="">空白原卷</option>
                            {students.map((st) => <option key={st.id} value={st.id}>{st.name}（答题卡）</option>)}
                          </select>
                        </div>
                      </div>
                      <button
                        onClick={() => handleAssignInbox(f.name)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 flex items-center gap-1"
                      >
                        <Upload className="w-3.5 h-3.5" />一键归档
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right column: Mobile QR Quick Card + Recent Mobile Checkins */}
        <div className="space-y-6">
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 text-center">
            <h3 className="font-bold text-slate-900 text-sm">手机扫码 · 现场采集入口</h3>
            <p className="text-xs text-slate-500 mt-1">微信或手机相机扫码，直接连拍试卷与答题卡</p>
            <div className="my-3 flex justify-center">
              {accessInfo?.qrDataUrl ? (
                <img src={accessInfo.qrDataUrl} alt="手机扫码二维码" className="w-40 h-40 rounded-xl border border-slate-200 p-1.5" />
              ) : (
                <div className="w-40 h-40 rounded-xl bg-slate-100 animate-pulse" />
              )}
            </div>
            <div className="text-[11px] font-mono text-slate-600 bg-slate-50 rounded-lg py-1.5 px-2 truncate">
              {accessInfo?.mobileUrl}
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <h3 className="font-bold text-slate-900 text-sm mb-3">近期手机课后速记</h3>
            {recentCheckins.length === 0 ? (
              <p className="text-xs text-slate-500">暂无课堂速记，下课后可在手机端 15 秒记录。</p>
            ) : (
              <div className="space-y-2.5">
                {recentCheckins.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-slate-900">{c.student_name} <span className="text-slate-400 font-normal">· {c.grade}</span></span>
                      <span className="text-[11px] text-slate-400">{c.checkin_date}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">{c.focus_level}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{c.mastery_level}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">{c.homework_done}</span>
                    </div>
                    {c.quick_note && <p className="text-xs text-slate-600 leading-relaxed pt-0.5">{c.quick_note}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
