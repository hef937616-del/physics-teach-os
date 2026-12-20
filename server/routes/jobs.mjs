import { Router } from 'express';
import path from 'node:path';
import { getDb, UPLOADS_DIR, PROJECT_ROOT, safeJsonParse } from '../db.mjs';
import { importAnalysisPayload } from '../services/analysis-importer.mjs';

const router = Router();

export function buildJobBundle(db, jobCode) {
  const job = db.prepare(`
    SELECT aj.*, e.title AS exam_title, e.stage AS exam_stage, e.exam_type, e.exam_date, e.full_score AS exam_full_score,
           c.name AS class_name, c.grade AS class_grade, s.name AS student_name
    FROM analysis_jobs aj
    LEFT JOIN exams e ON e.id = aj.exam_id
    LEFT JOIN classes c ON c.id = aj.class_id
    LEFT JOIN students s ON s.id = aj.student_id
    WHERE aj.job_code = ?
  `).get(jobCode);

  if (!job) return null;

  const stage = job.exam_stage || 'senior';
  const students = job.class_id
    ? db.prepare('SELECT id, name, grade, stage, target_score, current_level, learning_traits FROM students WHERE class_id = ? AND archived = 0 ORDER BY id ASC').all(job.class_id)
    : (job.student_id
      ? db.prepare('SELECT id, name, grade, stage, target_score, current_level, learning_traits FROM students WHERE id = ?').all(job.student_id)
      : db.prepare(`
          SELECT DISTINCT s.id, s.name, s.grade, s.stage, s.target_score, s.current_level, s.learning_traits
          FROM exam_submissions es JOIN students s ON s.id = es.student_id
          WHERE es.exam_id = ?
        `).all(job.exam_id));

  // Fetch historical weak knowledge points per student for contextual diagnosis
  const studentProfiles = students.map((st) => {
    const historyWeak = db.prepare(`
      SELECT qr.knowledge_code, kn.name, COUNT(*) AS total, SUM(qr.is_mistake) AS mistakes
      FROM question_records qr
      JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
      WHERE qr.student_id = ? AND qr.is_mistake = 1 AND qr.mastery_status != 'mastered'
      GROUP BY qr.knowledge_code
      ORDER BY mistakes DESC
      LIMIT 5
    `).all(st.id);
    return { ...st, open_weak_topics: historyWeak };
  });

  const existingQuestions = job.exam_id
    ? db.prepare('SELECT q_no, q_type, full_score, knowledge_code, topic_label, difficulty, standard_answer FROM exam_questions WHERE exam_id = ? ORDER BY sort_order ASC').all(job.exam_id)
    : [];

  const images = job.exam_id
    ? db.prepare(`
        SELECT ui.id, ui.student_id, s.name AS student_name, ui.image_role, ui.file_path, ui.page_order, ui.caption
        FROM uploaded_images ui
        LEFT JOIN students s ON s.id = ui.student_id
        WHERE ui.exam_id = ?
        ORDER BY ui.image_role ASC, ui.student_id ASC, ui.page_order ASC
      `).all(job.exam_id).map((img) => ({
        ...img,
        abs_path: path.join(UPLOADS_DIR, img.file_path)
      }))
    : [];

  const knowledgeNodes = db.prepare(`
    SELECT code, book, level, name FROM knowledge_nodes WHERE stage = ? ORDER BY level ASC, sort_order ASC, id ASC
  `).all(stage);

  const errorCauses = db.prepare('SELECT code, label, category, description FROM error_causes ORDER BY sort_order ASC').all();

  return {
    job: {
      job_code: job.job_code,
      job_type: job.job_type,
      status: job.status,
      exam_id: job.exam_id,
      exam_title: job.exam_title,
      stage,
      exam_type: job.exam_type,
      exam_date: job.exam_date,
      full_score: job.exam_full_score,
      class_id: job.class_id,
      class_name: job.class_name,
      student_id: job.student_id,
      student_name: job.student_name,
      prompt_note: job.prompt_note
    },
    students: studentProfiles,
    existing_questions: existingQuestions,
    images,
    valid_knowledge_codes: knowledgeNodes.filter((n) => n.level === 2),
    valid_error_causes: errorCauses,
    import_command: `node ${path.join(PROJECT_ROOT, 'bin/teachos-cli.mjs')} import-analysis --job ${job.job_code} --file <result.json>`
  };
}

export function buildAntigravityPrompt(job) {
  const scope = job.class_name
    ? `6人小班「${job.class_name}」`
    : (job.student_name ? `1v1学生「${job.student_name}」` : '本次考试');
  return [
    `请启用 teachos-analyst 技能，处理本地 Physics TeachOS 分析任务 ${job.job_code}。`,
    `目标：${scope} — ${job.exam_title || '待诊断考试'}。`,
    job.prompt_note ? `补充要求：${job.prompt_note}` : '',
    `请拉取任务包读取所有上传的试卷与答题卡原图，完成逐题得分/错因/物理知识点映射${job.class_name ? '（含6人共性错题与个性错题拆解）' : ''}、后续针对性课程设计规划与每位学生的家长反馈草稿，并通过 teachos-cli 校验写回本地数据库。`
  ].filter(Boolean).join('\n');
}

router.get('/jobs', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT aj.*, e.title AS exam_title, c.name AS class_name, s.name AS student_name,
           (SELECT COUNT(*) FROM uploaded_images ui WHERE ui.exam_id = aj.exam_id) AS image_count
    FROM analysis_jobs aj
    LEFT JOIN exams e ON e.id = aj.exam_id
    LEFT JOIN classes c ON c.id = aj.class_id
    LEFT JOIN students s ON s.id = aj.student_id
    ORDER BY aj.created_at DESC
    LIMIT 50
  `).all().map((j) => ({
    ...j,
    antigravity_prompt: buildAntigravityPrompt(j)
  }));
  res.json(rows);
});

function getNextJobSequence(db, datePart) {
  const prefix = `JOB-${datePart}-`;
  const rows = db.prepare('SELECT job_code FROM analysis_jobs WHERE job_code LIKE ?').all(`${prefix}%`);
  let maxSeq = 0;
  for (const row of rows) {
    const suffix = String(row.job_code || '').slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const num = Number(suffix);
      if (num > maxSeq) maxSeq = num;
    }
  }
  return maxSeq + 1;
}

router.post('/jobs', (req, res) => {
  const db = getDb();
  const { exam_id, job_type = 'exam_analysis', prompt_note = '' } = req.body || {};
  if (!exam_id) return res.status(400).json({ error: 'exam_id is required' });

  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(Number(exam_id));
  if (!exam) return res.status(404).json({ error: 'Exam not found' });

  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let seq = getNextJobSequence(db, datePart);
  let jobCode = '';
  const insJob = db.prepare(`
    INSERT INTO analysis_jobs (job_code, job_type, exam_id, class_id, student_id, status, prompt_note)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `);

  for (let attempt = 0; attempt < 20; attempt += 1) {
    jobCode = `JOB-${datePart}-${String(seq).padStart(3, '0')}`;
    try {
      insJob.run(jobCode, job_type, exam.id, exam.class_id, exam.student_id, prompt_note);
      break;
    } catch (err) {
      if (String(err?.message || '').includes('UNIQUE') && attempt < 19) {
        seq += 1;
        continue;
      }
      throw err;
    }
  }

  db.prepare("UPDATE exam_submissions SET status = 'pending_analysis' WHERE exam_id = ? AND status = 'captured'").run(exam.id);

  const created = db.prepare(`
    SELECT aj.*, e.title AS exam_title, c.name AS class_name, s.name AS student_name
    FROM analysis_jobs aj
    LEFT JOIN exams e ON e.id = aj.exam_id
    LEFT JOIN classes c ON c.id = aj.class_id
    LEFT JOIN students s ON s.id = aj.student_id
    WHERE aj.job_code = ?
  `).get(jobCode);

  res.status(201).json({
    ...created,
    antigravity_prompt: buildAntigravityPrompt(created)
  });
});

router.get('/jobs/:jobCode/bundle', (req, res) => {
  const db = getDb();
  const bundle = buildJobBundle(db, req.params.jobCode);
  if (!bundle) return res.status(404).json({ error: 'Job not found' });
  res.json(bundle);
});

router.post('/jobs/:jobCode/import', (req, res, next) => {
  try {
    const db = getDb();
    const result = importAnalysisPayload(db, req.body, req.params.jobCode);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/jobs/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM analysis_jobs WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

export default router;
