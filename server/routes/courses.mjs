import { Router } from 'express';
import { getDb, withTransaction, safeJsonParse } from '../db.mjs';

const router = Router();

router.get('/course-plans', (req, res) => {
  const db = getDb();
  const { class_id, student_id } = req.query;
  const where = ['1=1'];
  const params = [];
  if (class_id) { where.push('cp.class_id = ?'); params.push(Number(class_id)); }
  if (student_id) { where.push('cp.student_id = ?'); params.push(Number(student_id)); }

  const plans = db.prepare(`
    SELECT cp.*, c.name AS class_name, s.name AS student_name, e.title AS source_exam_title,
           (SELECT COUNT(*) FROM lessons l WHERE l.course_plan_id = cp.id) AS lesson_count,
           (SELECT COUNT(*) FROM lessons l WHERE l.course_plan_id = cp.id AND l.status IN ('taught', 'followed_up')) AS done_count
    FROM course_plans cp
    LEFT JOIN classes c ON c.id = cp.class_id
    LEFT JOIN students s ON s.id = cp.student_id
    LEFT JOIN exams e ON e.id = cp.source_exam_id
    WHERE ${where.join(' AND ')}
    ORDER BY cp.created_at DESC
  `).all(...params);
  res.json(plans);
});

router.get('/course-plans/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const plan = db.prepare(`
    SELECT cp.*, c.name AS class_name, s.name AS student_name, e.title AS source_exam_title
    FROM course_plans cp
    LEFT JOIN classes c ON c.id = cp.class_id
    LEFT JOIN students s ON s.id = cp.student_id
    LEFT JOIN exams e ON e.id = cp.source_exam_id
    WHERE cp.id = ?
  `).get(id);
  if (!plan) return res.status(404).json({ error: 'Course plan not found' });

  const lessons = db.prepare(`
    SELECT * FROM lessons WHERE course_plan_id = ? ORDER BY lesson_no ASC, id ASC
  `).all(id).map((l) => ({
    ...l,
    target_knowledge_codes: safeJsonParse(l.target_knowledge_codes, []),
    linked_mistake_ids: safeJsonParse(l.linked_mistake_ids, []),
    individual_notes: safeJsonParse(l.individual_notes, []),
    content_blocks: safeJsonParse(l.content_blocks, [])
  }));

  // Also fetch open mistakes for this class or student so teacher sees them directly in prep workbench side panel!
  let openMistakes = [];
  if (plan.class_id) {
    openMistakes = db.prepare(`
      SELECT qr.id, qr.q_no, qr.student_id, s.name AS student_name, qr.knowledge_code, kn.name AS knowledge_name,
             ec.label AS error_cause_label, qr.diagnosis, qr.mastery_status, e.title AS exam_title
      FROM question_records qr
      JOIN students s ON s.id = qr.student_id
      JOIN exams e ON e.id = qr.exam_id
      LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
      LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
      WHERE s.class_id = ? AND qr.is_mistake = 1 AND qr.mastery_status != 'mastered'
      ORDER BY e.exam_date DESC, qr.id ASC
      LIMIT 40
    `).all(plan.class_id);
  } else if (plan.student_id) {
    openMistakes = db.prepare(`
      SELECT qr.id, qr.q_no, qr.student_id, s.name AS student_name, qr.knowledge_code, kn.name AS knowledge_name,
             ec.label AS error_cause_label, qr.diagnosis, qr.mastery_status, e.title AS exam_title
      FROM question_records qr
      JOIN students s ON s.id = qr.student_id
      JOIN exams e ON e.id = qr.exam_id
      LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
      LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
      WHERE qr.student_id = ? AND qr.is_mistake = 1 AND qr.mastery_status != 'mastered'
      ORDER BY e.exam_date DESC, qr.id ASC
      LIMIT 40
    `).all(plan.student_id);
  }

  const members = plan.class_id
    ? db.prepare('SELECT id, name, current_level FROM students WHERE class_id = ? AND archived = 0 ORDER BY id ASC').all(plan.class_id)
    : (plan.student_id ? db.prepare('SELECT id, name, current_level FROM students WHERE id = ?').all(plan.student_id) : []);

  res.json({ plan, lessons, open_mistakes: openMistakes, members });
});

router.post('/course-plans', (req, res) => {
  const db = getDb();
  const {
    title, stage = 'senior', class_id = null, student_id = null,
    source_exam_id = null, goal_summary = '', total_sessions = 4, auto_from_weakness = false
  } = req.body || {};
  if (!title) return res.status(400).json({ error: '课程计划名称不能为空' });

  const plan = withTransaction(db, () => {
    const r = db.prepare(`
      INSERT INTO course_plans (title, stage, class_id, student_id, source_exam_id, goal_summary, total_sessions, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
    `).run(title.trim(), stage, class_id ? Number(class_id) : null, student_id ? Number(student_id) : null, source_exam_id ? Number(source_exam_id) : null, goal_summary, Number(total_sessions || 4));
    const planId = Number(r.lastInsertRowid);

    if (auto_from_weakness) {
      // Automatically pull top weak knowledge nodes from exam / class / student!
      let weakRows = [];
      if (source_exam_id) {
        weakRows = db.prepare(`
          SELECT qr.knowledge_code, kn.name, COUNT(*) AS attempts, SUM(qr.is_mistake) AS mistakes
          FROM question_records qr
          JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
          WHERE qr.exam_id = ? AND qr.is_mistake = 1
          GROUP BY qr.knowledge_code
          ORDER BY mistakes DESC
          LIMIT ?
        `).all(Number(source_exam_id), Number(total_sessions || 4));
      } else if (class_id) {
        weakRows = db.prepare(`
          SELECT qr.knowledge_code, kn.name, COUNT(*) AS attempts, SUM(qr.is_mistake) AS mistakes
          FROM question_records qr
          JOIN students s ON s.id = qr.student_id
          JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
          WHERE s.class_id = ? AND qr.is_mistake = 1 AND qr.mastery_status != 'mastered'
          GROUP BY qr.knowledge_code
          ORDER BY mistakes DESC
          LIMIT ?
        `).all(Number(class_id), Number(total_sessions || 4));
      } else if (student_id) {
        weakRows = db.prepare(`
          SELECT qr.knowledge_code, kn.name, COUNT(*) AS attempts, SUM(qr.is_mistake) AS mistakes
          FROM question_records qr
          JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
          WHERE qr.student_id = ? AND qr.is_mistake = 1 AND qr.mastery_status != 'mastered'
          GROUP BY qr.knowledge_code
          ORDER BY mistakes DESC
          LIMIT ?
        `).all(Number(student_id), Number(total_sessions || 4));
      }

      const insLesson = db.prepare(`
        INSERT INTO lessons (course_plan_id, lesson_no, title, phase, target_knowledge_codes, objectives, status)
        VALUES (?, ?, ?, ?, ?, ?, 'planned')
      `);
      weakRows.forEach((w, idx) => {
        const phase = idx < 2 ? '短期抢分' : (idx < 4 ? '中期补弱' : '长期拔高');
        insLesson.run(
          planId,
          idx + 1,
          `${w.name}专项突破`,
          phase,
          JSON.stringify([w.knowledge_code]),
          `针对历史累计 ${w.mistakes} 次失分，建立标准物理建模流程并完成 2 轮变式过关。`
        );
      });
    }

    return db.prepare('SELECT * FROM course_plans WHERE id = ?').get(planId);
  });

  res.status(201).json(plan);
});

router.delete('/course-plans/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM course_plans WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Add lesson to course plan
router.post('/course-plans/:id/lessons', (req, res) => {
  const db = getDb();
  const planId = Number(req.params.id);
  const maxNo = db.prepare('SELECT COALESCE(MAX(lesson_no), 0) AS m FROM lessons WHERE course_plan_id = ?').get(planId).m;
  const {
    title = `第 ${maxNo + 1} 讲`,
    phase = '中期补弱',
    scheduled_date = '',
    duration_min = 120,
    target_knowledge_codes = [],
    objectives = '',
    common_focus = '',
    individual_notes = [],
    content_blocks = [],
    homework = ''
  } = req.body || {};

  const r = db.prepare(`
    INSERT INTO lessons (
      course_plan_id, lesson_no, title, phase, scheduled_date, duration_min, status,
      target_knowledge_codes, objectives, common_focus, individual_notes, content_blocks, homework
    ) VALUES (?, ?, ?, ?, ?, ?, 'planned', ?, ?, ?, ?, ?, ?)
  `).run(
    planId, maxNo + 1, title, phase, scheduled_date, Number(duration_min || 120),
    JSON.stringify(target_knowledge_codes), objectives, common_focus,
    JSON.stringify(individual_notes), JSON.stringify(content_blocks), homework
  );
  const created = db.prepare('SELECT * FROM lessons WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({
    ...created,
    target_knowledge_codes: safeJsonParse(created.target_knowledge_codes, []),
    linked_mistake_ids: safeJsonParse(created.linked_mistake_ids, []),
    individual_notes: safeJsonParse(created.individual_notes, []),
    content_blocks: safeJsonParse(created.content_blocks, [])
  });
});

// Reorder lessons inside a plan
router.put('/course-plans/:id/reorder', (req, res) => {
  const db = getDb();
  const planId = Number(req.params.id);
  const { lesson_ids = [] } = req.body || {};
  withTransaction(db, () => {
    const upd = db.prepare('UPDATE lessons SET lesson_no = ? WHERE id = ? AND course_plan_id = ?');
    lesson_ids.forEach((lid, idx) => upd.run(idx + 1, Number(lid), planId));
  });
  res.json({ ok: true });
});

// Update single lesson prep content
router.put('/lessons/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const jsonFields = new Set(['target_knowledge_codes', 'linked_mistake_ids', 'individual_notes', 'content_blocks']);
  const allowed = [
    'lesson_no', 'title', 'phase', 'scheduled_date', 'duration_min', 'status',
    'target_knowledge_codes', 'linked_mistake_ids', 'objectives', 'common_focus',
    'individual_notes', 'content_blocks', 'homework', 'post_class_note',
    'handout_student_pdf', 'handout_teacher_pdf'
  ];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, key)) {
      sets.push(`${key} = ?`);
      params.push(jsonFields.has(key) ? JSON.stringify(req.body[key] ?? []) : req.body[key]);
    }
  }
  if (sets.length > 0) {
    sets.push("updated_at = datetime('now', 'localtime')");
    params.push(id);
    db.prepare(`UPDATE lessons SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }
  const updated = db.prepare('SELECT * FROM lessons WHERE id = ?').get(id);
  res.json({
    ...updated,
    target_knowledge_codes: safeJsonParse(updated.target_knowledge_codes, []),
    linked_mistake_ids: safeJsonParse(updated.linked_mistake_ids, []),
    individual_notes: safeJsonParse(updated.individual_notes, []),
    content_blocks: safeJsonParse(updated.content_blocks, [])
  });
});

router.delete('/lessons/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM lessons WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Quick 15-second mobile post-class check-in!
router.get('/checkins', (req, res) => {
  const db = getDb();
  const { student_id, lesson_id } = req.query;
  const where = ['1=1'];
  const params = [];
  if (student_id) { where.push('cc.student_id = ?'); params.push(Number(student_id)); }
  if (lesson_id) { where.push('cc.lesson_id = ?'); params.push(Number(lesson_id)); }
  const rows = db.prepare(`
    SELECT cc.*, s.name AS student_name, s.grade, l.title AS lesson_title
    FROM class_checkins cc
    JOIN students s ON s.id = cc.student_id
    LEFT JOIN lessons l ON l.id = cc.lesson_id
    WHERE ${where.join(' AND ')}
    ORDER BY cc.created_at DESC
    LIMIT 50
  `).all(...params);
  res.json(rows);
});

router.post('/checkins', (req, res) => {
  const db = getDb();
  const {
    lesson_id = null, student_id, checkin_date = new Date().toISOString().slice(0, 10),
    focus_level = '专注', mastery_level = '基本掌握', homework_done = '已完成', quick_note = ''
  } = req.body || {};
  if (!student_id) return res.status(400).json({ error: 'student_id is required' });

  const r = db.prepare(`
    INSERT INTO class_checkins (lesson_id, student_id, checkin_date, focus_level, mastery_level, homework_done, quick_note)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(lesson_id ? Number(lesson_id) : null, Number(student_id), checkin_date, focus_level, mastery_level, homework_done, quick_note);

  res.status(201).json(db.prepare('SELECT * FROM class_checkins WHERE id = ?').get(Number(r.lastInsertRowid)));
});

export default router;
