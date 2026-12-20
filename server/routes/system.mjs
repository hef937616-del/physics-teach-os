import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, INBOX_DIR, UPLOADS_DIR } from '../db.mjs';
import { getMobileAccessInfo } from '../services/lan.mjs';

const router = Router();
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.gif']);

router.get('/access-info', async (req, res, next) => {
  try {
    const port = Number(process.env.PORT || 3860);
    const info = await getMobileAccessInfo(port);
    res.json(info);
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard', (req, res) => {
  const db = getDb();
  const classCount = db.prepare('SELECT COUNT(*) AS c FROM classes').get().c;
  const studentCount = db.prepare('SELECT COUNT(*) AS c FROM students WHERE archived = 0').get().c;
  const smallClassStudents = db.prepare("SELECT COUNT(*) AS c FROM students WHERE archived = 0 AND mode = 'small_class'").get().c;
  const oneOnOneStudents = db.prepare("SELECT COUNT(*) AS c FROM students WHERE archived = 0 AND mode = 'one_on_one'").get().c;
  const examCount = db.prepare('SELECT COUNT(*) AS c FROM exams').get().c;
  const pendingJobs = db.prepare(`
    SELECT aj.*, e.title AS exam_title, c.name AS class_name, s.name AS student_name,
           (SELECT COUNT(*) FROM uploaded_images ui WHERE ui.exam_id = aj.exam_id) AS image_count
    FROM analysis_jobs aj
    LEFT JOIN exams e ON e.id = aj.exam_id
    LEFT JOIN classes c ON c.id = aj.class_id
    LEFT JOIN students s ON s.id = aj.student_id
    WHERE aj.status IN ('pending', 'in_progress')
    ORDER BY aj.created_at DESC
  `).all();
  const openMistakes = db.prepare("SELECT COUNT(*) AS c FROM question_records WHERE is_mistake = 1 AND mastery_status != 'mastered'").get().c;
  const upcomingLessons = db.prepare(`
    SELECT l.id, l.lesson_no, l.title, l.phase, l.scheduled_date, l.status,
           cp.id AS plan_id, cp.title AS plan_title, c.name AS class_name, s.name AS student_name
    FROM lessons l
    JOIN course_plans cp ON cp.id = l.course_plan_id
    LEFT JOIN classes c ON c.id = cp.class_id
    LEFT JOIN students s ON s.id = cp.student_id
    WHERE l.status IN ('planned', 'prepared')
    ORDER BY CASE WHEN l.scheduled_date = '' THEN '9999-12-31' ELSE l.scheduled_date END ASC, l.lesson_no ASC
    LIMIT 6
  `).all();
  const recentCheckins = db.prepare(`
    SELECT cc.*, s.name AS student_name, s.grade, l.title AS lesson_title
    FROM class_checkins cc
    JOIN students s ON s.id = cc.student_id
    LEFT JOIN lessons l ON l.id = cc.lesson_id
    ORDER BY cc.created_at DESC
    LIMIT 6
  `).all();

  const inboxFiles = listInboxFiles();

  res.json({
    stats: {
      classCount,
      studentCount,
      smallClassStudents,
      oneOnOneStudents,
      examCount,
      pendingJobCount: pendingJobs.length,
      openMistakes,
      inboxCount: inboxFiles.length
    },
    pendingJobs,
    upcomingLessons,
    recentCheckins,
    inboxFiles
  });
});

function listInboxFiles() {
  if (!fs.existsSync(INBOX_DIR)) return [];
  return fs.readdirSync(INBOX_DIR)
    .filter((f) => !f.startsWith('.') && IMAGE_EXTS.has(path.extname(f).toLowerCase()))
    .map((f) => {
      const full = path.join(INBOX_DIR, f);
      const stat = fs.statSync(full);
      return {
        name: f,
        size: stat.size,
        mtime: stat.mtime.toISOString(),
        url: `/inbox-files/${encodeURIComponent(f)}`
      };
    })
    .sort((a, b) => b.mtime.localeCompare(a.mtime));
}

router.get('/inbox', (req, res) => {
  res.json({ files: listInboxFiles(), inboxDir: INBOX_DIR });
});

router.post('/inbox/assign', (req, res) => {
  const db = getDb();
  const { fileName, exam_id, student_id, image_role = 'answer_sheet', caption = '' } = req.body || {};
  if (!fileName || !exam_id) {
    return res.status(400).json({ error: 'fileName and exam_id are required' });
  }
  const safeName = path.basename(fileName);
  const src = path.join(INBOX_DIR, safeName);
  if (!fs.existsSync(src)) {
    return res.status(404).json({ error: 'Inbox file not found' });
  }

  const examDir = path.join(UPLOADS_DIR, `exam_${exam_id}`);
  fs.mkdirSync(examDir, { recursive: true });
  const ext = path.extname(safeName) || '.jpg';
  const destName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}${ext}`;
  const destAbs = path.join(examDir, destName);
  const relPath = path.join(`exam_${exam_id}`, destName);
  fs.renameSync(src, destAbs);

  let submissionId = null;
  if (student_id) {
    let sub = db.prepare('SELECT id FROM exam_submissions WHERE exam_id = ? AND student_id = ?').get(exam_id, student_id);
    if (!sub) {
      const exam = db.prepare('SELECT full_score FROM exams WHERE id = ?').get(exam_id);
      const r = db.prepare('INSERT INTO exam_submissions (exam_id, student_id, full_score, status) VALUES (?, ?, ?, ?)').run(
        exam_id, student_id, exam?.full_score ?? 100, 'captured'
      );
      submissionId = Number(r.lastInsertRowid);
    } else {
      submissionId = sub.id;
    }
  }

  const maxOrder = db.prepare('SELECT COALESCE(MAX(page_order), 0) AS m FROM uploaded_images WHERE exam_id = ?').get(exam_id).m;
  const ins = db.prepare(`
    INSERT INTO uploaded_images (exam_id, submission_id, student_id, image_role, file_path, original_name, page_order, caption, captured_via)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'inbox')
  `).run(exam_id, submissionId, student_id || null, image_role, relPath, safeName, maxOrder + 1, caption);

  res.json({ id: Number(ins.lastInsertRowid), file_path: relPath, url: `/uploads/${relPath}` });
});

export default router;
