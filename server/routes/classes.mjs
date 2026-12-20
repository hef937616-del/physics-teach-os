import { Router } from 'express';
import { getDb, withTransaction } from '../db.mjs';

const router = Router();

// --- Classes (6-student small class) ---
router.get('/classes', (req, res) => {
  const db = getDb();
  const classes = db.prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id AND s.archived = 0) AS student_count,
           (SELECT COUNT(*) FROM exams e WHERE e.class_id = c.id) AS exam_count
    FROM classes c
    ORDER BY c.created_at DESC
  `).all();

  const studentsByClass = db.prepare(`
    SELECT id, name, grade, stage, class_id, target_score, current_level
    FROM students
    WHERE archived = 0 AND class_id IS NOT NULL
    ORDER BY id ASC
  `).all();

  const map = new Map();
  for (const s of studentsByClass) {
    if (!map.has(s.class_id)) map.set(s.class_id, []);
    map.get(s.class_id).push(s);
  }

  res.json(classes.map((c) => ({ ...c, students: map.get(c.id) || [] })));
});

router.post('/classes', (req, res) => {
  const db = getDb();
  const { name, stage = 'senior', grade = '高一', capacity = 6, schedule_note = '', description = '', initial_students = [] } = req.body || {};
  if (!name) return res.status(400).json({ error: '班级名称不能为空' });

  const result = withTransaction(db, () => {
    const r = db.prepare(`
      INSERT INTO classes (name, stage, grade, mode, capacity, schedule_note, description)
      VALUES (?, ?, ?, 'small_class', ?, ?, ?)
    `).run(name.trim(), stage, grade, Number(capacity || 6), schedule_note, description);
    const classId = Number(r.lastInsertRowid);

    if (Array.isArray(initial_students) && initial_students.length > 0) {
      const insStu = db.prepare(`
        INSERT INTO students (name, stage, grade, mode, class_id, target_score, current_level)
        VALUES (?, ?, ?, 'small_class', ?, ?, ?)
      `);
      for (const item of initial_students) {
        const sName = typeof item === 'string' ? item.trim() : (item?.name || '').trim();
        if (!sName) continue;
        insStu.run(sName, stage, grade, classId, Number(item?.target_score ?? 85), item?.current_level || '中等提分');
      }
    }
    return db.prepare('SELECT * FROM classes WHERE id = ?').get(classId);
  });

  res.status(201).json(result);
});

router.put('/classes/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { name, stage, grade, capacity, schedule_note, description } = req.body || {};
  db.prepare(`
    UPDATE classes SET
      name = COALESCE(?, name),
      stage = COALESCE(?, stage),
      grade = COALESCE(?, grade),
      capacity = COALESCE(?, capacity),
      schedule_note = COALESCE(?, schedule_note),
      description = COALESCE(?, description),
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(name ?? null, stage ?? null, grade ?? null, capacity ?? null, schedule_note ?? null, description ?? null, id);
  res.json(db.prepare('SELECT * FROM classes WHERE id = ?').get(id));
});

router.delete('/classes/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM classes WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// --- Students (both 6-student small class & 1v1) ---
router.get('/students', (req, res) => {
  const db = getDb();
  const { mode, stage, class_id } = req.query;
  const where = ['s.archived = 0'];
  const params = [];
  if (mode) { where.push('s.mode = ?'); params.push(mode); }
  if (stage) { where.push('s.stage = ?'); params.push(stage); }
  if (class_id) { where.push('s.class_id = ?'); params.push(Number(class_id)); }

  const rows = db.prepare(`
    SELECT s.*, c.name AS class_name,
           (SELECT COUNT(*) FROM exam_submissions es WHERE es.student_id = s.id) AS exam_count,
           (SELECT es.total_score FROM exam_submissions es JOIN exams e ON e.id = es.exam_id
            WHERE es.student_id = s.id AND es.total_score IS NOT NULL
            ORDER BY e.exam_date DESC, es.id DESC LIMIT 1) AS latest_score,
           (SELECT es.full_score FROM exam_submissions es JOIN exams e ON e.id = es.exam_id
            WHERE es.student_id = s.id AND es.total_score IS NOT NULL
            ORDER BY e.exam_date DESC, es.id DESC LIMIT 1) AS latest_full_score,
           (SELECT COUNT(*) FROM question_records qr WHERE qr.student_id = s.id AND qr.is_mistake = 1 AND qr.mastery_status != 'mastered') AS open_mistakes
    FROM students s
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE ${where.join(' AND ')}
    ORDER BY s.mode ASC, s.class_id ASC, s.id ASC
  `).all(...params);
  res.json(rows);
});

router.get('/students/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const student = db.prepare(`
    SELECT s.*, c.name AS class_name
    FROM students s
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE s.id = ?
  `).get(id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  res.json(student);
});

router.post('/students', (req, res) => {
  const db = getDb();
  const {
    name, stage = 'senior', grade = '高一', mode = 'one_on_one', class_id = null,
    school = '', target_score = 85, full_score = 100, current_level = '中等提分',
    parent_contact = '', learning_traits = '', notes = ''
  } = req.body || {};
  if (!name) return res.status(400).json({ error: '学生姓名不能为空' });

  const resolvedMode = class_id ? 'small_class' : mode;
  const r = db.prepare(`
    INSERT INTO students (name, stage, grade, mode, class_id, school, target_score, full_score, current_level, parent_contact, learning_traits, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    name.trim(), stage, grade, resolvedMode, class_id ? Number(class_id) : null,
    school, Number(target_score || 85), Number(full_score || 100), current_level,
    parent_contact, learning_traits, notes
  );
  res.status(201).json(db.prepare('SELECT * FROM students WHERE id = ?').get(Number(r.lastInsertRowid)));
});

router.put('/students/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const fields = ['name', 'stage', 'grade', 'mode', 'class_id', 'school', 'target_score', 'full_score', 'current_level', 'parent_contact', 'learning_traits', 'notes', 'archived'];
  const sets = [];
  const params = [];
  for (const f of fields) {
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, f)) {
      sets.push(`${f} = ?`);
      params.push(req.body[f]);
    }
  }
  if (sets.length > 0) {
    sets.push("updated_at = datetime('now', 'localtime')");
    params.push(id);
    db.prepare(`UPDATE students SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }
  res.json(db.prepare('SELECT * FROM students WHERE id = ?').get(id));
});

router.delete('/students/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM students WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

export default router;
