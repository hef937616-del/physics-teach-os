import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, UPLOADS_DIR, withTransaction, safeJsonParse } from '../db.mjs';

const router = Router();

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
]);
const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);
const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif'
};

function resolveExamUploadDir(rawId) {
  const idStr = String(rawId ?? '').trim();
  if (!POSITIVE_INT_RE.test(idStr)) return null;
  const uploadsRoot = path.resolve(UPLOADS_DIR);
  const targetDir = path.resolve(uploadsRoot, `exam_${idStr}`);
  if (targetDir === uploadsRoot || !targetDir.startsWith(`${uploadsRoot}${path.sep}`)) {
    return null;
  }
  return targetDir;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = resolveExamUploadDir(req.params.id);
    if (!dir) {
      return cb(Object.assign(new Error('无效的考试 ID'), { status: 400 }));
    }
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = ALLOWED_IMAGE_EXTS.has(rawExt) ? rawExt : (MIME_TO_EXT[mime] || '.jpg');
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2, 7)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024, files: 30 },
  fileFilter(req, file, cb) {
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mimeOk = ALLOWED_IMAGE_MIMES.has(mime);
    const extOk = !ext || ALLOWED_IMAGE_EXTS.has(ext);
    if (!mimeOk || !extOk) {
      return cb(Object.assign(new Error('仅支持上传 JPG、PNG、WEBP、HEIC 或 HEIF 图片文件'), { status: 400 }));
    }
    cb(null, true);
  }
});

function validateExamBeforeUpload(req, res, next) {
  const idStr = String(req.params.id ?? '').trim();
  if (!POSITIVE_INT_RE.test(idStr)) {
    return res.status(400).json({ error: '无效的考试 ID，必须为正整数' });
  }
  const db = getDb();
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(Number(idStr));
  if (!exam) return res.status(404).json({ error: 'Exam not found' });
  req.examRow = exam;
  next();
}

function handleUploadArray(req, res, next) {
  upload.array('files', 30)(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `文件上传失败：${err.message}` });
    }
    return res.status(err.status || 400).json({ error: err.message || '非法上传文件' });
  });
}

router.get('/exams', (req, res) => {
  const db = getDb();
  const { stage, class_id, student_id } = req.query;
  const where = ['1=1'];
  const params = [];
  if (stage) { where.push('e.stage = ?'); params.push(stage); }
  if (class_id) { where.push('e.class_id = ?'); params.push(Number(class_id)); }
  if (student_id) {
    where.push('(e.student_id = ? OR EXISTS (SELECT 1 FROM exam_submissions es WHERE es.exam_id = e.id AND es.student_id = ?))');
    params.push(Number(student_id), Number(student_id));
  }

  const rows = db.prepare(`
    SELECT e.*, c.name AS class_name, s.name AS student_name,
           (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.id) AS question_count,
           (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id) AS submission_count,
           (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id AND es.status IN ('analyzed', 'reviewed')) AS analyzed_count,
           (SELECT COUNT(*) FROM uploaded_images ui WHERE ui.exam_id = e.id) AS image_count,
           (SELECT AVG(es.total_score) FROM exam_submissions es WHERE es.exam_id = e.id AND es.total_score IS NOT NULL) AS avg_score
    FROM exams e
    LEFT JOIN classes c ON c.id = e.class_id
    LEFT JOIN students s ON s.id = e.student_id
    WHERE ${where.join(' AND ')}
    ORDER BY e.exam_date DESC, e.id DESC
  `).all(...params);
  res.json(rows);
});

router.post('/exams', (req, res) => {
  const db = getDb();
  const {
    title, stage = 'senior', exam_type = '月考',
    exam_date = new Date().toISOString().slice(0, 10),
    full_score = 100, class_id = null, student_id = null, notes = '',
    auto_create_submissions = true
  } = req.body || {};

  if (!title) return res.status(400).json({ error: '考试名称不能为空' });

  const exam = withTransaction(db, () => {
    const r = db.prepare(`
      INSERT INTO exams (title, stage, exam_type, exam_date, full_score, class_id, student_id, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title.trim(), stage, exam_type, exam_date, Number(full_score || 100), class_id ? Number(class_id) : null, student_id ? Number(student_id) : null, notes);
    const examId = Number(r.lastInsertRowid);

    if (auto_create_submissions) {
      const insSub = db.prepare('INSERT OR IGNORE INTO exam_submissions (exam_id, student_id, full_score, status) VALUES (?, ?, ?, ?)');
      if (class_id) {
        const members = db.prepare('SELECT id FROM students WHERE class_id = ? AND archived = 0').all(Number(class_id));
        for (const m of members) insSub.run(examId, m.id, Number(full_score || 100), 'captured');
      } else if (student_id) {
        insSub.run(examId, Number(student_id), Number(full_score || 100), 'captured');
      }
    }
    return db.prepare('SELECT * FROM exams WHERE id = ?').get(examId);
  });

  res.status(201).json(exam);
});

router.get('/exams/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const exam = db.prepare(`
    SELECT e.*, c.name AS class_name, s.name AS student_name
    FROM exams e
    LEFT JOIN classes c ON c.id = e.class_id
    LEFT JOIN students s ON s.id = e.student_id
    WHERE e.id = ?
  `).get(id);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });

  const questions = db.prepare(`
    SELECT eq.*, kn.name AS knowledge_name
    FROM exam_questions eq
    LEFT JOIN knowledge_nodes kn ON kn.code = eq.knowledge_code
    WHERE eq.exam_id = ?
    ORDER BY eq.sort_order ASC, eq.id ASC
  `).all(id);

  const submissions = db.prepare(`
    SELECT es.*, s.name AS student_name, s.grade, s.target_score, s.current_level
    FROM exam_submissions es
    JOIN students s ON s.id = es.student_id
    WHERE es.exam_id = ?
    ORDER BY es.total_score DESC NULLS LAST, s.id ASC
  `).all(id).map((sub) => ({
    ...sub,
    strengths: safeJsonParse(sub.strengths, []),
    weaknesses: safeJsonParse(sub.weaknesses, [])
  }));

  const images = db.prepare(`
    SELECT ui.*, s.name AS student_name
    FROM uploaded_images ui
    LEFT JOIN students s ON s.id = ui.student_id
    WHERE ui.exam_id = ?
    ORDER BY ui.image_role ASC, ui.student_id ASC, ui.page_order ASC, ui.id ASC
  `).all(id).map((img) => ({ ...img, url: `/uploads/${img.file_path}` }));

  const records = db.prepare(`
    SELECT qr.*, kn.name AS knowledge_name, ec.label AS error_cause_label, ec.color AS error_cause_color, s.name AS student_name
    FROM question_records qr
    JOIN students s ON s.id = qr.student_id
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.exam_id = ?
    ORDER BY qr.student_id ASC, qr.id ASC
  `).all(id);

  const jobs = db.prepare('SELECT * FROM analysis_jobs WHERE exam_id = ? ORDER BY created_at DESC').all(id);

  res.json({ exam, questions, submissions, images, records, jobs });
});

router.delete('/exams/:id', (req, res) => {
  const idStr = String(req.params.id ?? '').trim();
  if (!POSITIVE_INT_RE.test(idStr)) {
    return res.status(400).json({ error: '无效的考试 ID' });
  }
  const db = getDb();
  const examDir = resolveExamUploadDir(idStr);
  db.prepare('DELETE FROM exams WHERE id = ?').run(Number(idStr));
  if (examDir && fs.existsSync(examDir)) {
    fs.rmSync(examDir, { recursive: true, force: true });
  }
  res.json({ ok: true });
});

// Batch upsert exam question template (reusable for 6 students!)
router.put('/exams/:id/questions', (req, res) => {
  const db = getDb();
  const examId = Number(req.params.id);
  const { questions = [] } = req.body || {};

  withTransaction(db, () => {
    const upsert = db.prepare(`
      INSERT INTO exam_questions (exam_id, q_no, sort_order, q_type, full_score, knowledge_code, topic_label, difficulty, stem_summary, standard_answer)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(exam_id, q_no) DO UPDATE SET
        sort_order = excluded.sort_order,
        q_type = excluded.q_type,
        full_score = excluded.full_score,
        knowledge_code = excluded.knowledge_code,
        topic_label = excluded.topic_label,
        difficulty = excluded.difficulty,
        stem_summary = excluded.stem_summary,
        standard_answer = excluded.standard_answer
    `);
    questions.forEach((q, idx) => {
      if (!q.q_no) return;
      upsert.run(
        examId,
        String(q.q_no).trim(),
        Number(q.sort_order ?? idx + 1),
        q.q_type || '单选题',
        Number(q.full_score ?? 4),
        q.knowledge_code || null,
        q.topic_label || '',
        q.difficulty || '中档',
        q.stem_summary || '',
        q.standard_answer || ''
      );
    });
  });

  const saved = db.prepare('SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC').all(examId);
  res.json({ questions: saved });
});

// Upload exam paper or student answer sheet photos (from Mobile /m or Desktop!)
router.post('/exams/:id/images', validateExamBeforeUpload, handleUploadArray, (req, res) => {
  const db = getDb();
  const exam = req.examRow;
  const examId = exam.id;

  const studentId = req.body?.student_id ? Number(req.body.student_id) : null;
  const imageRole = req.body?.image_role || (studentId ? 'answer_sheet' : 'paper_blank');
  const caption = req.body?.caption || '';
  const capturedVia = req.body?.captured_via || 'mobile';

  let submissionId = null;
  if (studentId) {
    let sub = db.prepare('SELECT id FROM exam_submissions WHERE exam_id = ? AND student_id = ?').get(examId, studentId);
    if (!sub) {
      const r = db.prepare('INSERT INTO exam_submissions (exam_id, student_id, full_score, status) VALUES (?, ?, ?, ?)').run(
        examId, studentId, exam.full_score, 'captured'
      );
      submissionId = Number(r.lastInsertRowid);
    } else {
      submissionId = sub.id;
    }
  }

  let maxOrder = db.prepare('SELECT COALESCE(MAX(page_order), 0) AS m FROM uploaded_images WHERE exam_id = ?').get(examId).m;
  const ins = db.prepare(`
    INSERT INTO uploaded_images (exam_id, submission_id, student_id, image_role, file_path, original_name, page_order, caption, captured_via)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const created = [];
  for (const file of req.files || []) {
    maxOrder += 1;
    const relPath = path.join(`exam_${examId}`, file.filename);
    const r = ins.run(examId, submissionId, studentId, imageRole, relPath, file.originalname || file.filename, maxOrder, caption, capturedVia);
    created.push({
      id: Number(r.lastInsertRowid),
      exam_id: examId,
      student_id: studentId,
      image_role: imageRole,
      file_path: relPath,
      url: `/uploads/${relPath}`
    });
  }

  res.status(201).json({ uploaded: created, count: created.length });
});

router.delete('/images/:imageId', (req, res) => {
  const db = getDb();
  const id = Number(req.params.imageId);
  const row = db.prepare('SELECT file_path FROM uploaded_images WHERE id = ?').get(id);
  if (row) {
    const abs = path.join(UPLOADS_DIR, row.file_path);
    if (fs.existsSync(abs)) {
      try { fs.unlinkSync(abs); } catch (_) {}
    }
    db.prepare('DELETE FROM uploaded_images WHERE id = ?').run(id);
  }
  res.json({ ok: true });
});

// Fast manual score/mistake entry or manual override for a single student submission
router.put('/exams/:id/submissions/:studentId/records', (req, res) => {
  const db = getDb();
  const examId = Number(req.params.id);
  const studentId = Number(req.params.studentId);
  const { records = [], ai_summary, next_focus } = req.body || {};

  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(examId);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });

  const result = withTransaction(db, () => {
    let sub = db.prepare('SELECT id FROM exam_submissions WHERE exam_id = ? AND student_id = ?').get(examId, studentId);
    if (!sub) {
      const r = db.prepare('INSERT INTO exam_submissions (exam_id, student_id, full_score, status) VALUES (?, ?, ?, ?)').run(
        examId, studentId, exam.full_score, 'reviewed'
      );
      sub = { id: Number(r.lastInsertRowid) };
    }

    let totalEarned = 0;
    db.prepare('DELETE FROM question_records WHERE submission_id = ?').run(sub.id);
    const ins = db.prepare(`
      INSERT INTO question_records (
        submission_id, exam_id, student_id, question_id, q_no, q_type, full_score, earned_score,
        is_mistake, knowledge_code, error_cause_code, student_answer, diagnosis, correction_note, mastery_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const r of records) {
      const fullS = Number(r.full_score ?? 4);
      const earnedS = Number(r.earned_score ?? 0);
      totalEarned += earnedS;
      const isMistake = r.is_mistake != null ? (r.is_mistake ? 1 : 0) : (earnedS < fullS ? 1 : 0);
      ins.run(
        sub.id, examId, studentId, r.question_id || null, String(r.q_no), r.q_type || '单选题',
        fullS, earnedS, isMistake, r.knowledge_code || null, isMistake ? (r.error_cause_code || null) : null,
        r.student_answer || '', r.diagnosis || '', r.correction_note || '',
        r.mastery_status || (isMistake ? 'pending' : 'mastered')
      );
    }

    db.prepare(`
      UPDATE exam_submissions SET
        total_score = ?,
        status = 'reviewed',
        ai_summary = COALESCE(?, ai_summary),
        next_focus = COALESCE(?, next_focus),
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(totalEarned, ai_summary ?? null, next_focus ?? null, sub.id);

    return { submission_id: sub.id, total_score: totalEarned, count: records.length };
  });

  res.json(result);
});

export default router;
