import { Router } from 'express';
import { getDb, safeJsonParse } from '../db.mjs';
import { buildWechatFeedbackText } from '../services/analysis-importer.mjs';
import { exportLessonPdf, exportFeedbackAssets } from '../services/exporter.mjs';

const router = Router();

// --- Feedback Reports CRUD & Exports ---
router.get('/feedbacks', (req, res) => {
  const db = getDb();
  const { student_id } = req.query;
  const where = student_id ? 'WHERE fr.student_id = ?' : '';
  const params = student_id ? [Number(student_id)] : [];

  const rows = db.prepare(`
    SELECT fr.*, s.name AS student_name, s.grade, s.stage, c.name AS class_name,
           e.title AS exam_title, sub.total_score, sub.full_score
    FROM feedback_reports fr
    JOIN students s ON s.id = fr.student_id
    LEFT JOIN classes c ON c.id = s.class_id
    LEFT JOIN exams e ON e.id = fr.exam_id
    LEFT JOIN exam_submissions sub ON sub.exam_id = fr.exam_id AND sub.student_id = fr.student_id
    ${where}
    ORDER BY fr.created_at DESC
    LIMIT 60
  `).all(...params).map((r) => ({
    ...r,
    highlights: safeJsonParse(r.highlights, []),
    issues: safeJsonParse(r.issues, []),
    next_plan: safeJsonParse(r.next_plan, []),
    homework_tasks: safeJsonParse(r.homework_tasks, []),
    pdf_url: r.pdf_path ? `/exports/${encodeURIComponent(r.pdf_path)}` : '',
    png_url: r.png_path ? `/exports/${encodeURIComponent(r.png_path)}` : ''
  }));
  res.json(rows);
});

router.post('/feedbacks', (req, res) => {
  const db = getDb();
  const {
    student_id, exam_id = null, lesson_id = null, title,
    highlights = [], issues = [], next_plan = [], homework_tasks = [], wechat_text = ''
  } = req.body || {};
  if (!student_id) return res.status(400).json({ error: 'student_id is required' });

  const student = db.prepare('SELECT name FROM students WHERE id = ?').get(Number(student_id));
  const exam = exam_id ? db.prepare('SELECT title, full_score FROM exams WHERE id = ?').get(Number(exam_id)) : null;
  const sub = (exam_id && student_id)
    ? db.prepare('SELECT total_score, full_score FROM exam_submissions WHERE exam_id = ? AND student_id = ?').get(Number(exam_id), Number(student_id))
    : null;

  const finalText = wechat_text || buildWechatFeedbackText({
    studentName: student?.name || '同学',
    examTitle: exam?.title || '',
    totalScore: sub?.total_score,
    fullScore: sub?.full_score || exam?.full_score,
    highlights,
    issues,
    nextPlan: next_plan,
    homeworkTasks: homework_tasks
  });

  const r = db.prepare(`
    INSERT INTO feedback_reports (student_id, exam_id, lesson_id, title, highlights, issues, next_plan, homework_tasks, wechat_text)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    Number(student_id), exam_id ? Number(exam_id) : null, lesson_id ? Number(lesson_id) : null,
    title || `${exam?.title || '阶段学习'} · 反馈单`,
    JSON.stringify(highlights), JSON.stringify(issues), JSON.stringify(next_plan), JSON.stringify(homework_tasks),
    finalText
  );

  const row = db.prepare('SELECT * FROM feedback_reports WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({
    ...row,
    highlights: safeJsonParse(row.highlights, []),
    issues: safeJsonParse(row.issues, []),
    next_plan: safeJsonParse(row.next_plan, []),
    homework_tasks: safeJsonParse(row.homework_tasks, [])
  });
});

// Auto-draft a feedback report from a student's real diagnostic data
router.post('/feedbacks/auto-draft', (req, res) => {
  const db = getDb();
  const { student_id, exam_id = null } = req.body || {};
  if (!student_id) return res.status(400).json({ error: 'student_id is required' });

  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(Number(student_id));
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const sub = exam_id
    ? db.prepare(`
        SELECT es.*, e.title AS exam_title FROM exam_submissions es JOIN exams e ON e.id = es.exam_id
        WHERE es.student_id = ? AND es.exam_id = ?
      `).get(Number(student_id), Number(exam_id))
    : db.prepare(`
        SELECT es.*, e.title AS exam_title FROM exam_submissions es JOIN exams e ON e.id = es.exam_id
        WHERE es.student_id = ? ORDER BY e.exam_date DESC LIMIT 1
      `).get(Number(student_id));

  const weakMistakes = db.prepare(`
    SELECT kn.name AS topic, ec.label AS cause, GROUP_CONCAT(qr.q_no, '、') AS qnos, MAX(qr.diagnosis) AS detail
    FROM question_records qr
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.student_id = ? ${sub ? 'AND qr.exam_id = ?' : ''} AND qr.is_mistake = 1
    GROUP BY qr.knowledge_code, qr.error_cause_code
    LIMIT 4
  `).all(...(sub ? [Number(student_id), sub.exam_id] : [Number(student_id)]));

  const upcomingLessons = db.prepare(`
    SELECT l.lesson_no, l.title, l.objectives
    FROM lessons l
    JOIN course_plans cp ON cp.id = l.course_plan_id
    WHERE (cp.student_id = ? OR cp.class_id = ?) AND l.status IN ('planned', 'prepared')
    ORDER BY l.lesson_no ASC
    LIMIT 3
  `).all(student.id, student.class_id || -1);

  const highlights = safeJsonParse(sub?.strengths, []);
  if (highlights.length === 0) {
    highlights.push('基础题作答态度端正，常规公式应用已有起色。');
  }
  const issues = weakMistakes.map((w) => ({
    topic: w.topic || '重点失分题型',
    cause: w.cause || '模型/方法待强化',
    detail: w.detail || `涉及第 ${w.qnos} 题，需要重新梳理受力/过程拆解步骤。`
  }));
  const next_plan = upcomingLessons.length > 0
    ? upcomingLessons.map((l) => `第 ${l.lesson_no} 讲《${l.title}》：${l.objectives || '专题突破与变式过关'}`)
    : ['下节课先逐题复盘本次高频失分点，再配 2–3 道同类变式题当堂验收。'];
  const homework_tasks = [
    '用红笔规范订正本次错题，写出完整受力图/过程分析后再对照答案',
    '完成下发的针对性变式巩固练习，下节课前拍照上传复核'
  ];

  const wechat_text = buildWechatFeedbackText({
    studentName: student.name,
    examTitle: sub?.exam_title || '近期阶段评估',
    totalScore: sub?.total_score,
    fullScore: sub?.full_score,
    highlights,
    issues,
    nextPlan: next_plan,
    homeworkTasks: homework_tasks
  });

  res.json({
    student_id: student.id,
    exam_id: sub?.exam_id || null,
    title: `${sub?.exam_title || '阶段学情'} · 诊断反馈`,
    highlights,
    issues,
    next_plan,
    homework_tasks,
    wechat_text
  });
});

router.put('/feedbacks/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { title, highlights, issues, next_plan, homework_tasks, wechat_text } = req.body || {};
  db.prepare(`
    UPDATE feedback_reports SET
      title = COALESCE(?, title),
      highlights = COALESCE(?, highlights),
      issues = COALESCE(?, issues),
      next_plan = COALESCE(?, next_plan),
      homework_tasks = COALESCE(?, homework_tasks),
      wechat_text = COALESCE(?, wechat_text)
    WHERE id = ?
  `).run(
    title ?? null,
    highlights ? JSON.stringify(highlights) : null,
    issues ? JSON.stringify(issues) : null,
    next_plan ? JSON.stringify(next_plan) : null,
    homework_tasks ? JSON.stringify(homework_tasks) : null,
    wechat_text ?? null,
    id
  );
  const row = db.prepare('SELECT * FROM feedback_reports WHERE id = ?').get(id);
  res.json({
    ...row,
    highlights: safeJsonParse(row.highlights, []),
    issues: safeJsonParse(row.issues, []),
    next_plan: safeJsonParse(row.next_plan, []),
    homework_tasks: safeJsonParse(row.homework_tasks, []),
    pdf_url: row.pdf_path ? `/exports/${encodeURIComponent(row.pdf_path)}` : '',
    png_url: row.png_path ? `/exports/${encodeURIComponent(row.png_path)}` : ''
  });
});

router.delete('/feedbacks/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM feedback_reports WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Generate Mobile Vertical Long Image PNG + A4 PDF for Feedback Report
router.post('/exports/feedback/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const out = await exportFeedbackAssets(db, Number(req.params.id));
    res.json({ ok: true, ...out });
  } catch (err) {
    next(err);
  }
});

// Generate A4 Lesson Handout PDF (student | teacher | both)
router.post('/exports/lesson/:id/pdf', async (req, res, next) => {
  try {
    const db = getDb();
    const lessonId = Number(req.params.id);
    const mode = req.body?.mode || 'both';
    const out = {};
    if (mode === 'student' || mode === 'both') {
      out.student = await exportLessonPdf(db, lessonId, 'student');
    }
    if (mode === 'teacher' || mode === 'both') {
      out.teacher = await exportLessonPdf(db, lessonId, 'teacher');
    }
    res.json({ ok: true, ...out });
  } catch (err) {
    next(err);
  }
});

// Generate one-click Antigravity prompt to link with physics-handout-publisher
router.get('/exports/lesson/:id/publisher-prompt', (req, res) => {
  const db = getDb();
  const lesson = db.prepare(`
    SELECT l.*, cp.title AS plan_title, cp.stage, c.name AS class_name, s.name AS student_name
    FROM lessons l
    JOIN course_plans cp ON cp.id = l.course_plan_id
    LEFT JOIN classes c ON c.id = cp.class_id
    LEFT JOIN students s ON s.id = cp.student_id
    WHERE l.id = ?
  `).get(Number(req.params.id));
  if (!lesson) return res.status(404).json({ error: 'Lesson not found' });

  const targetCodes = safeJsonParse(lesson.target_knowledge_codes, []);
  const kNodes = targetCodes.length > 0
    ? db.prepare(`SELECT code, name FROM knowledge_nodes WHERE code IN (${targetCodes.map(() => '?').join(',')})`).all(...targetCodes)
    : [];
  const scope = lesson.class_name || lesson.student_name || '物理辅导';
  const stageText = lesson.stage === 'junior' ? '初中物理' : '高中物理';

  const prompt = [
    `请结合 teachos-analyst 与 physics-handout-publisher 技能，为本地 Physics TeachOS 的课时 #${lesson.id}（${stageText} · ${scope} · 第${lesson.lesson_no}讲《${lesson.title}》）制作出版级双版物理讲义（学生版 + 教师版 A4 PDF，宋体 + 离线 KaTeX + 纯黑白矢量情景图）。`,
    kNodes.length > 0 ? `核心知识点：${kNodes.map((k) => `${k.name}(${k.code})`).join('、')}。` : '',
    lesson.objectives ? `教学目标：${lesson.objectives}` : '',
    `请先调用 teachos-cli lesson-spec --lesson ${lesson.id} 读取该课时的备课框架与关联学生错题，再按出版级规范选题/编变式、验算、出图、渲染双版 PDF，并将成品路径通过 teachos-cli link-handout 回挂到课时 #${lesson.id}。`
  ].filter(Boolean).join('\n');

  res.json({ lesson_id: lesson.id, prompt });
});

export default router;
