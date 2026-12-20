import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, TrendingUp, AlertCircle, CheckCircle2, Clock, RefreshCw,
  FileOutput, BookOpen, Flame, Sparkles
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { api } from '../lib/api.js';
import MathText from '../components/MathText.jsx';

const MASTERY_META = {
  pending: { label: '待讲解', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  taught: { label: '已讲待练', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  retest_needed: { label: '待二刷验收', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  mastered: { label: '已销号掌握', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
};

export default function StudentDetail({ studentId, onBack, onNavigate }) {
  const [data, setData] = useState(null);
  const [filterStatus, setFilterStatus] = useState('open'); // 'open' | 'all' | 'mastered'
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api(`/api/analytics/student/${studentId}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (studentId) load(); }, [studentId]);

  const updateMastery = async (recordId, nextStatus) => {
    await api(`/api/question-records/${recordId}`, {
      method: 'PATCH',
      body: { mastery_status: nextStatus }
    });
    load();
  };

  if (loading || !data) {
    return <div className="p-8 text-sm text-slate-500">正在加载学生多维学情画像...</div>;
  }

  const { student, score_trend, knowledge_heatmap, error_cause_stats, mistakes, mastery_counts, stale_review_alerts, checkins, course_plans } = data;
  const totalCauses = error_cause_stats.reduce((a, b) => a + b.count, 0) || 1;
  const latestExam = score_trend[score_trend.length - 1];

  const visibleMistakes = mistakes.filter((m) => {
    if (filterStatus === 'open') return m.mastery_status !== 'mastered';
    if (filterStatus === 'mastered') return m.mastery_status === 'mastered';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <button onClick={onBack} className="text-xs text-slate-500 hover:text-indigo-600 flex items-center gap-1 mb-1">
            <ArrowLeft className="w-3.5 h-3.5" />返回学生与小班列表
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">{student.name}</h1>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${student.stage === 'senior' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700'}`}>
              {student.stage === 'senior' ? '高中物理' : '初中物理'} · {student.grade}
            </span>
            <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-md">
              {student.class_name || '1v1 定制轨道'}
            </span>
            <span className="text-xs bg-amber-50 text-amber-800 px-2.5 py-0.5 rounded-md">{student.current_level}</span>
          </div>
          {student.learning_traits && (
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">{student.learning_traits}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="text-right mr-2">
            <div className="text-[11px] text-slate-500">最近得分 / 目标</div>
            <div className="text-xl font-bold text-slate-900">
              {latestExam?.total_score ?? '--'} <span className="text-xs font-normal text-slate-400">/ 目标 {student.target_score}</span>
            </div>
          </div>
          <button
            onClick={() => onNavigate('feedback', { studentId: student.id, autoDraft: true })}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <FileOutput className="w-4 h-4" />一键生成家长反馈
          </button>
          {course_plans[0] && (
            <button
              onClick={() => onNavigate('courses', { planId: course_plans[0].id })}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4" />查看提分课程规划
            </button>
          )}
        </div>
      </div>

      {/* Stale Review Alert Banner */}
      {stale_review_alerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-amber-950">建议下节课顺手抽查二刷（{stale_review_alerts.length} 个已讲未销号项）</div>
              <div className="text-xs text-amber-800 mt-0.5">
                {stale_review_alerts.map((a) => `${a.knowledge_name || '错题'}(${a.exam_title} Q${a.q_no})`).join(' · ')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Row 1: Score Trend + Error Cause Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-slate-900">历次考试得分趋势</h2>
            </div>
            <span className="text-xs text-slate-500">虚线为阶段目标分 ({student.target_score}分)</span>
          </div>
          {score_trend.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-slate-400">暂无考试得分记录</div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={score_trend} margin={{ top: 10, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="exam_date" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, Math.max(100, student.full_score || 100)]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(val) => [`${val} 分`, '得分']}
                    labelFormatter={(lbl, payload) => payload?.[0]?.payload?.title || lbl}
                  />
                  <ReferenceLine y={student.target_score} stroke="#10b981" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="total_score" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 5, fill: '#4f46e5' }} activeDot={{ r: 7 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          {latestExam?.ai_summary && (
            <div className="mt-4 p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 text-xs text-slate-700 leading-relaxed">
              <span className="font-bold text-indigo-900 mr-1.5">最近一次综合诊断：</span>
              <MathText text={latestExam.ai_summary} className="inline" />
            </div>
          )}
        </section>

        {/* Error Cause Breakdown */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
          <div className="flex items-center gap-2 mb-4">
            <AlertCircle className="w-5 h-5 text-rose-600" />
            <h2 className="font-bold text-slate-900">高频失分原因解剖</h2>
          </div>
          {error_cause_stats.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">暂无错因统计</div>
          ) : (
            <div className="space-y-3">
              {error_cause_stats.map((ec) => {
                const pct = Math.round((ec.count / totalCauses) * 100);
                return (
                  <div key={ec.code}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-800">{ec.label}</span>
                      <span className="text-slate-500">{ec.count} 次 ({pct}%)</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: ec.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Mastery summary pills */}
          <div className="mt-6 pt-4 border-t border-slate-100 grid grid-cols-2 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-rose-50">
              <div className="text-lg font-bold text-rose-700">{mastery_counts.pending}</div>
              <div className="text-[11px] text-rose-600">待讲解</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50">
              <div className="text-lg font-bold text-amber-800">{mastery_counts.taught + mastery_counts.retest_needed}</div>
              <div className="text-[11px] text-amber-700">已讲/待二刷</div>
            </div>
            <div className="col-span-2 p-2.5 rounded-xl bg-emerald-50 flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold text-emerald-800">累计已销号掌握错题：{mastery_counts.mastered} 题</span>
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Knowledge Weakness Heatmap */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-500" />
            <h2 className="font-bold text-slate-900">物理知识点薄弱热力图（跨考试动态聚合）</h2>
          </div>
          <span className="text-xs text-slate-500">按得分率从低到高排序，红色优先进备课</span>
        </div>

        {knowledge_heatmap.length === 0 ? (
          <div className="text-sm text-slate-400 py-6 text-center">暂无知识点统计</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {knowledge_heatmap.map((k) => {
              const rate = Number(k.score_rate ?? 0);
              const tone = rate < 50
                ? { bg: 'bg-rose-50/70 border-rose-200', bar: 'bg-rose-500', text: 'text-rose-700' }
                : rate < 80
                  ? { bg: 'bg-amber-50/70 border-amber-200', bar: 'bg-amber-500', text: 'text-amber-800' }
                  : { bg: 'bg-emerald-50/50 border-emerald-200', bar: 'bg-emerald-500', text: 'text-emerald-700' };
              return (
                <div key={k.code} className={`p-3.5 rounded-xl border ${tone.bg}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500">{k.book} · {k.code}</div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5 leading-snug">{k.name}</div>
                    </div>
                    <div className={`text-sm font-extrabold shrink-0 ${tone.text}`}>{rate}%</div>
                  </div>
                  <div className="mt-2 h-1.5 bg-white/80 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.max(4, rate)}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span>共考 {k.total_questions} 题 · 错 {k.mistake_count} 题</span>
                    {k.open_mistakes > 0 && <span className="text-rose-600 font-semibold">待销号 {k.open_mistakes}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Row 3: Mistake Elimination State Machine */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-indigo-600" />
            <h2 className="font-bold text-slate-900">错题消灭闭环台账（点击按钮直接流转状态）</h2>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
            {[
              { id: 'open', label: `待攻克 (${mistakes.length - mastery_counts.mastered})` },
              { id: 'mastered', label: `已销号 (${mastery_counts.mastered})` },
              { id: 'all', label: `全部 (${mistakes.length})` }
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setFilterStatus(t.id)}
                className={`px-3 py-1 rounded-md font-semibold ${filterStatus === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {visibleMistakes.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">当前筛选下没有错题记录</div>
        ) : (
          <div className="space-y-3">
            {visibleMistakes.map((m) => (
              <div key={m.id} className="p-4 rounded-xl border border-slate-200/90 hover:border-slate-300 transition flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold bg-slate-900 text-white px-2 py-0.5 rounded">Q{m.q_no}</span>
                    <span className="text-xs font-semibold text-slate-700">{m.exam_title}（{m.exam_date}）</span>
                    <span className="text-xs text-rose-600 font-bold">得 {m.earned_score} / {m.full_score} 分</span>
                    {m.knowledge_name && <span className="text-[11px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">{m.knowledge_name}</span>}
                    {m.error_cause_label && (
                      <span className="text-[11px] text-white px-2 py-0.5 rounded font-medium" style={{ backgroundColor: m.error_cause_color || '#64748b' }}>
                        {m.error_cause_label}
                      </span>
                    )}
                  </div>
                  {m.diagnosis && <MathText text={m.diagnosis} className="text-xs text-slate-700 leading-relaxed pt-0.5" />}
                </div>

                {/* 4-state transition pills */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {Object.entries(MASTERY_META).map(([key, meta]) => {
                    const active = m.mastery_status === key;
                    return (
                      <button
                        key={key}
                        onClick={() => updateMastery(m.id, key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${active ? `${meta.cls} ring-2 ring-offset-1 ring-slate-300` : 'bg-white text-slate-400 border-slate-200 hover:text-slate-700'}`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
