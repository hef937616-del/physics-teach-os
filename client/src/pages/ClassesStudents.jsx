import React, { useEffect, useState } from 'react';
import { Users, UserPlus, Plus, GraduationCap, ChevronRight, Trash2, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';

export default function ClassesStudents({ onSelectStudent, onNavigate }) {
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [stageFilter, setStageFilter] = useState('all'); // 'all' | 'senior' | 'junior'

  const [showNewClass, setShowNewClass] = useState(false);
  const [classForm, setClassForm] = useState({
    name: '', stage: 'senior', grade: '高一', capacity: 6, schedule_note: '', description: '', namesText: ''
  });

  const [showNewStudent, setShowNewStudent] = useState(false);
  const [stuForm, setStuForm] = useState({
    name: '', stage: 'junior', grade: '初三', mode: 'one_on_one', class_id: '',
    school: '', target_score: 85, current_level: '中等提分', learning_traits: ''
  });

  const load = async () => {
    const [cls, stus] = await Promise.all([api('/api/classes'), api('/api/students')]);
    setClasses(cls);
    setStudents(stus);
  };

  useEffect(() => { load().catch(() => {}); }, []);

  const handleCreateClass = async (e) => {
    e.preventDefault();
    const initial_students = classForm.namesText
      .split(/[,，、\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    await api('/api/classes', {
      method: 'POST',
      body: { ...classForm, initial_students }
    });
    setClassForm({ name: '', stage: 'senior', grade: '高一', capacity: 6, schedule_note: '', description: '', namesText: '' });
    setShowNewClass(false);
    load();
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    await api('/api/students', {
      method: 'POST',
      body: {
        ...stuForm,
        class_id: stuForm.mode === 'small_class' && stuForm.class_id ? Number(stuForm.class_id) : null
      }
    });
    setStuForm({ name: '', stage: 'junior', grade: '初三', mode: 'one_on_one', class_id: '', school: '', target_score: 85, current_level: '中等提分', learning_traits: '' });
    setShowNewStudent(false);
    load();
  };

  const handleDeleteClass = async (id, name) => {
    if (!confirm(`确定删除小班「${name}」吗？（学生档案会保留，仅解除班级关联）`)) return;
    await api(`/api/classes/${id}`, { method: 'DELETE' });
    load();
  };

  const filteredClasses = classes.filter((c) => stageFilter === 'all' || c.stage === stageFilter);
  const oneOnOnes = students.filter((s) => s.mode === 'one_on_one' && (stageFilter === 'all' || s.stage === stageFilter));

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 p-1 rounded-xl">
          {[
            { id: 'all', label: '全部学段' },
            { id: 'senior', label: '高中物理' },
            { id: 'junior', label: '初中物理' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setStageFilter(t.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${stageFilter === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setShowNewClass(true)}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />新建 6人小班
          </button>
          <button
            onClick={() => { setStuForm((f) => ({ ...f, mode: 'one_on_one', class_id: '' })); setShowNewStudent(true); }}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4 text-indigo-600" />新增 1v1 / 小班学生
          </button>
        </div>
      </div>

      {/* Section 1: 6-Student Small Classes */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-indigo-600" />
          <h2 className="font-bold text-slate-900">6人小班管理（{filteredClasses.length}）</h2>
        </div>

        {filteredClasses.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            暂无小班记录，点击右上角「新建 6人小班」即可一次批量建班并录入最多 6 位学生。
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {filteredClasses.map((cls) => {
              const members = students.filter((s) => s.class_id === cls.id);
              return (
                <div key={cls.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${cls.stage === 'senior' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700'}`}>
                          {cls.stage === 'senior' ? '高中物理' : '初中物理'} · {cls.grade}
                        </span>
                        <span className="text-xs text-slate-500">{members.length} / {cls.capacity} 人</span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-base mt-1">{cls.name}</h3>
                      {cls.schedule_note && <div className="text-xs text-slate-500 mt-0.5">{cls.schedule_note}</div>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onNavigate('exams', { classId: cls.id })}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-semibold text-slate-700"
                      >
                        考情矩阵
                      </button>
                      <button
                        onClick={() => { setStuForm((f) => ({ ...f, mode: 'small_class', class_id: String(cls.id), stage: cls.stage, grade: cls.grade })); setShowNewStudent(true); }}
                        className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                        title="加学生进此小班"
                      >
                        <UserPlus className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDeleteClass(cls.id, cls.name)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {cls.description && <p className="text-xs text-slate-600 leading-relaxed">{cls.description}</p>}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {members.map((st) => (
                      <div
                        key={st.id}
                        onClick={() => onSelectStudent(st.id)}
                        className="group p-3 rounded-xl border border-slate-200/90 hover:border-indigo-400 hover:bg-indigo-50/30 cursor-pointer transition flex items-center justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm text-slate-900">{st.name}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{st.current_level}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            最近：{st.latest_score != null ? <strong className="text-slate-800">{st.latest_score}分</strong> : '待考'} · 目标 {st.target_score} · 错题 <span className={st.open_mistakes > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600'}>{st.open_mistakes}</span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: 1v1 Students */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-teal-600" />
          <h2 className="font-bold text-slate-900">1v1 专属定制学生（{oneOnOnes.length}）</h2>
        </div>

        {oneOnOnes.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            暂无 1v1 学生档案。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {oneOnOnes.map((st) => (
              <div
                key={st.id}
                onClick={() => onSelectStudent(st.id)}
                className="group bg-white rounded-2xl border border-slate-200/80 hover:border-teal-400 shadow-xs p-5 cursor-pointer transition space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${st.stage === 'senior' ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700'}`}>
                        {st.stage === 'senior' ? '高中物理' : '初中物理'} · {st.grade}
                      </span>
                      <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{st.current_level}</span>
                    </div>
                    <h3 className="font-bold text-slate-900 text-base mt-1.5">{st.name} <span className="text-xs font-normal text-slate-400">{st.school}</span></h3>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-teal-600" />
                </div>

                {st.learning_traits && <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{st.learning_traits}</p>}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span>最近成绩：<strong className="text-slate-900 text-sm">{st.latest_score != null ? `${st.latest_score}/${st.latest_full_score || 100}` : '待录'}</strong></span>
                  <span>目标 <strong>{st.target_score}</strong></span>
                  <span className={st.open_mistakes > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600'}>待销号错题 {st.open_mistakes}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal: Create 6-student class */}
      {showNewClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setShowNewClass(false)}>
          <form onSubmit={handleCreateClass} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-lg text-slate-900">新建 6人小班</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">班级名称 *</label>
                <input required value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} placeholder="例：高二电磁学周末冲刺班（6人）" className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">学段</label>
                  <select value={classForm.stage} onChange={(e) => setClassForm({ ...classForm, stage: e.target.value, grade: e.target.value === 'junior' ? '初三' : '高一' })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                    <option value="senior">高中物理</option>
                    <option value="junior">初中物理</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">年级</label>
                  <input value={classForm.grade} onChange={(e) => setClassForm({ ...classForm, grade: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">常规上课时间</label>
                <input value={classForm.schedule_note} onChange={(e) => setClassForm({ ...classForm, schedule_note: e.target.value })} placeholder="例：每周日下午 14:00-16:00" className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">一键批量导入学生姓名（逗号或换行隔开，最多6人）</label>
                <textarea rows={2} value={classForm.namesText} onChange={(e) => setClassForm({ ...classForm, namesText: e.target.value })} placeholder="张三、李四、王五、赵六..." className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewClass(false)} className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100">取消</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">创建小班</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create Student */}
      {showNewStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setShowNewStudent(false)}>
          <form onSubmit={handleCreateStudent} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-lg text-slate-900">新增学生档案</h3>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">姓名 *</label>
                  <input required value={stuForm.name} onChange={(e) => setStuForm({ ...stuForm, name: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">学校</label>
                  <input value={stuForm.school} onChange={(e) => setStuForm({ ...stuForm, school: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">学段</label>
                  <select value={stuForm.stage} onChange={(e) => setStuForm({ ...stuForm, stage: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2.5 py-2 bg-white">
                    <option value="senior">高中物理</option>
                    <option value="junior">初中物理</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">年级</label>
                  <input value={stuForm.grade} onChange={(e) => setStuForm({ ...stuForm, grade: e.target.value })} className="w-full border border-slate-300 rounded-xl px-2.5 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">目标分数</label>
                  <input type="number" value={stuForm.target_score} onChange={(e) => setStuForm({ ...stuForm, target_score: Number(e.target.value) })} className="w-full border border-slate-300 rounded-xl px-2.5 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">班型</label>
                  <select value={stuForm.mode} onChange={(e) => setStuForm({ ...stuForm, mode: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                    <option value="one_on_one">1v1 专属定制</option>
                    <option value="small_class">加入 6人小班</option>
                  </select>
                </div>
                {stuForm.mode === 'small_class' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">所属小班</label>
                    <select value={stuForm.class_id} onChange={(e) => setStuForm({ ...stuForm, class_id: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white">
                      <option value="">选择班级</option>
                      {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">学习特点与薄弱习惯备注</label>
                <textarea rows={2} value={stuForm.learning_traits} onChange={(e) => setStuForm({ ...stuForm, learning_traits: e.target.value })} placeholder="例：基础概念牢，审题较急易漏隐含条件..." className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewStudent(false)} className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100">取消</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">保存学生</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
