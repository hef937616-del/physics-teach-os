import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHYSICS_KNOWLEDGE_TREE, STANDARD_ERROR_CAUSES } from './seed/physics-knowledge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(PROJECT_ROOT, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const INBOX_DIR = path.join(DATA_DIR, 'inbox');
export const EXPORTS_DIR = path.join(DATA_DIR, 'exports');
export const DB_PATH = process.env.TEACHOS_DB_PATH || path.join(DATA_DIR, 'teachos.db');

for (const dir of [DATA_DIR, UPLOADS_DIR, INBOX_DIR, EXPORTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

let _db = null;

export function getDb() {
  if (_db) return _db;
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDefaults(db);
  _db = db;
  return db;
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw err;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('junior', 'senior')),
      grade TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'small_class' CHECK(mode IN ('small_class', 'one_on_one')),
      capacity INTEGER NOT NULL DEFAULT 6,
      schedule_note TEXT DEFAULT '',
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('junior', 'senior')),
      grade TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('small_class', 'one_on_one')),
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      school TEXT DEFAULT '',
      target_score REAL DEFAULT 85,
      full_score REAL DEFAULT 100,
      current_level TEXT DEFAULT '中等提分',
      parent_contact TEXT DEFAULT '',
      learning_traits TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS knowledge_nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('junior', 'senior')),
      book TEXT NOT NULL,
      parent_id INTEGER REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
      level INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_builtin INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS error_causes (
      code TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('knowledge', 'method', 'habit')),
      color TEXT NOT NULL,
      description TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('junior', 'senior')),
      exam_type TEXT NOT NULL DEFAULT '月考',
      exam_date TEXT NOT NULL,
      full_score REAL NOT NULL DEFAULT 100,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      q_no TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      q_type TEXT NOT NULL DEFAULT '单选题',
      full_score REAL NOT NULL DEFAULT 4,
      knowledge_code TEXT REFERENCES knowledge_nodes(code) ON DELETE SET NULL,
      topic_label TEXT DEFAULT '',
      difficulty TEXT DEFAULT '中档',
      stem_summary TEXT DEFAULT '',
      standard_answer TEXT DEFAULT '',
      UNIQUE(exam_id, q_no)
    );

    CREATE TABLE IF NOT EXISTS exam_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      total_score REAL,
      full_score REAL NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'captured' CHECK(status IN ('captured', 'pending_analysis', 'analyzed', 'reviewed')),
      ai_summary TEXT DEFAULT '',
      strengths TEXT NOT NULL DEFAULT '[]',
      weaknesses TEXT NOT NULL DEFAULT '[]',
      next_focus TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      UNIQUE(exam_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS course_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('junior', 'senior')),
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
      source_exam_id INTEGER REFERENCES exams(id) ON DELETE SET NULL,
      goal_summary TEXT DEFAULT '',
      total_sessions INTEGER NOT NULL DEFAULT 6,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft', 'active', 'completed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_plan_id INTEGER NOT NULL REFERENCES course_plans(id) ON DELETE CASCADE,
      lesson_no INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      phase TEXT NOT NULL DEFAULT '中期补弱',
      scheduled_date TEXT DEFAULT '',
      duration_min INTEGER NOT NULL DEFAULT 120,
      status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned', 'prepared', 'taught', 'followed_up')),
      target_knowledge_codes TEXT NOT NULL DEFAULT '[]',
      linked_mistake_ids TEXT NOT NULL DEFAULT '[]',
      objectives TEXT DEFAULT '',
      common_focus TEXT DEFAULT '',
      individual_notes TEXT NOT NULL DEFAULT '[]',
      content_blocks TEXT NOT NULL DEFAULT '[]',
      homework TEXT DEFAULT '',
      post_class_note TEXT DEFAULT '',
      handout_student_pdf TEXT DEFAULT '',
      handout_teacher_pdf TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS uploaded_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER REFERENCES exams(id) ON DELETE CASCADE,
      submission_id INTEGER REFERENCES exam_submissions(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
      image_role TEXT NOT NULL DEFAULT 'answer_sheet' CHECK(image_role IN ('paper_blank', 'answer_sheet', 'mistake_crop', 'board_note', 'inbox')),
      file_path TEXT NOT NULL,
      original_name TEXT DEFAULT '',
      page_order INTEGER NOT NULL DEFAULT 1,
      caption TEXT DEFAULT '',
      captured_via TEXT NOT NULL DEFAULT 'mobile',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS question_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER NOT NULL REFERENCES exam_submissions(id) ON DELETE CASCADE,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      question_id INTEGER REFERENCES exam_questions(id) ON DELETE SET NULL,
      q_no TEXT NOT NULL,
      q_type TEXT NOT NULL DEFAULT '单选题',
      full_score REAL NOT NULL DEFAULT 4,
      earned_score REAL NOT NULL DEFAULT 0,
      is_mistake INTEGER NOT NULL DEFAULT 0,
      knowledge_code TEXT REFERENCES knowledge_nodes(code) ON DELETE SET NULL,
      error_cause_code TEXT REFERENCES error_causes(code) ON DELETE SET NULL,
      student_answer TEXT DEFAULT '',
      diagnosis TEXT DEFAULT '',
      correction_note TEXT DEFAULT '',
      mastery_status TEXT NOT NULL DEFAULT 'pending' CHECK(mastery_status IN ('pending', 'taught', 'retest_needed', 'mastered')),
      last_reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS analysis_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_code TEXT UNIQUE NOT NULL,
      job_type TEXT NOT NULL DEFAULT 'exam_analysis' CHECK(job_type IN ('exam_analysis', 'course_design', 'handout_prep')),
      exam_id INTEGER REFERENCES exams(id) ON DELETE CASCADE,
      class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'completed', 'failed')),
      prompt_note TEXT DEFAULT '',
      result_summary TEXT DEFAULT '',
      raw_result_json TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS class_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      checkin_date TEXT NOT NULL DEFAULT (date('now', 'localtime')),
      focus_level TEXT NOT NULL DEFAULT '专注',
      mastery_level TEXT NOT NULL DEFAULT '基本掌握',
      homework_done TEXT NOT NULL DEFAULT '已完成',
      quick_note TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS feedback_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      exam_id INTEGER REFERENCES exams(id) ON DELETE SET NULL,
      lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      highlights TEXT NOT NULL DEFAULT '[]',
      issues TEXT NOT NULL DEFAULT '[]',
      next_plan TEXT NOT NULL DEFAULT '[]',
      homework_tasks TEXT NOT NULL DEFAULT '[]',
      wechat_text TEXT DEFAULT '',
      pdf_path TEXT DEFAULT '',
      png_path TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
    CREATE INDEX IF NOT EXISTS idx_qr_student ON question_records(student_id);
    CREATE INDEX IF NOT EXISTS idx_qr_exam ON question_records(exam_id);
    CREATE INDEX IF NOT EXISTS idx_qr_knowledge ON question_records(knowledge_code);
    CREATE INDEX IF NOT EXISTS idx_qr_mastery ON question_records(mastery_status);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON analysis_jobs(status);
  `);
}

function seedDefaults(db) {
  const existingCauses = db.prepare('SELECT COUNT(*) AS cnt FROM error_causes').get().cnt;
  if (existingCauses === 0) {
    const insCause = db.prepare(`
      INSERT INTO error_causes (code, label, category, color, description, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const c of STANDARD_ERROR_CAUSES) {
      insCause.run(c.code, c.label, c.category, c.color, c.description, c.sort_order);
    }
  }

  const existingNodes = db.prepare('SELECT COUNT(*) AS cnt FROM knowledge_nodes').get().cnt;
  if (existingNodes === 0) {
    const insParent = db.prepare(`
      INSERT INTO knowledge_nodes (code, stage, book, parent_id, level, name, sort_order, is_builtin)
      VALUES (?, ?, ?, NULL, 1, ?, ?, 1)
    `);
    const insChild = db.prepare(`
      INSERT INTO knowledge_nodes (code, stage, book, parent_id, level, name, sort_order, is_builtin)
      VALUES (?, ?, ?, ?, 2, ?, ?, 1)
    `);
    withTransaction(db, () => {
      PHYSICS_KNOWLEDGE_TREE.forEach((chapter, idx) => {
        const res = insParent.run(chapter.code, chapter.stage, chapter.book, chapter.name, idx + 1);
        const parentId = Number(res.lastInsertRowid);
        chapter.children.forEach((child, cIdx) => {
          insChild.run(child.code, chapter.stage, chapter.book, parentId, child.name, cIdx + 1);
        });
      });
    });
  }
}

export function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}
