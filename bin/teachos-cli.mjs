#!/usr/bin/env node
/**
 * Physics TeachOS — Antigravity Direct Bridge CLI
 *
 * Commands:
 *   queue                                         List pending analysis jobs & unqueued exams with images
 *   bundle --job <JOB_CODE> [--out <file.json>]   Export complete context bundle (images, history, knowledge tree)
 *   import-analysis --file <res.json> [--job <C>] Validate & write Antigravity analysis JSON into SQLite
 *   lesson-spec --lesson <ID>                     Export full lesson prep spec + linked student mistakes for handout publisher
 *   link-handout --lesson <ID> [--student <pdf>] [--teacher <pdf>]  Copy & attach generated PDFs to a lesson
 *   seed-demo [--force]                           Seed realistic 6-student senior + 1v1 junior physics demo dataset
 */
import fs from 'node:fs';
import path from 'node:path';
import { getDb, EXPORTS_DIR, DB_PATH, safeJsonParse } from '../server/db.mjs';
import { buildJobBundle } from '../server/routes/jobs.mjs';
import { importAnalysisPayload } from '../server/services/analysis-importer.mjs';
import { seedRealisticPhysicsDemo } from '../server/seed/demo-data.mjs';

function parseFlags(args) {
  const flags = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      flags._.push(a);
    }
  }
  return flags;
}

const [, , cmd, ...rest] = process.argv;
const flags = parseFlags(rest);

async function main() {
  const db = getDb();

  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log(`Physics TeachOS CLI (DB: ${DB_PATH})

Commands:
  queue                                           查看所有待反重力分析任务及新上传图片考试
  bundle --job <JOB_CODE> [--out <file.json>]     拉取任务完整上下文包（含原图绝对路径、物理知识点树、学生历史画像）
  import-analysis --file <res.json> [--job <C>]   将反重力分析结果 JSON 校验并写回本地 SQLite
  lesson-spec --lesson <ID>                       导出单节备课详情与关联错题（用于联动 physics-handout-publisher）
  link-handout --lesson <ID> --student <p> --teacher <p>  将出版级讲义 PDF 回挂到对应课时
  seed-demo [--force]                             灌入逼真的 6人高中物理小班 + 初三1v1 演示数据`);
    return;
  }

  if (cmd === 'queue') {
    const pendingJobs = db.prepare(`
      SELECT aj.job_code, aj.job_type, aj.status, aj.exam_id, e.title AS exam_title, e.stage,
             c.name AS class_name, s.name AS student_name, aj.prompt_note, aj.created_at,
             (SELECT COUNT(*) FROM uploaded_images ui WHERE ui.exam_id = aj.exam_id) AS image_count
      FROM analysis_jobs aj
      LEFT JOIN exams e ON e.id = aj.exam_id
      LEFT JOIN classes c ON c.id = aj.class_id
      LEFT JOIN students s ON s.id = aj.student_id
      WHERE aj.status IN ('pending', 'in_progress')
      ORDER BY aj.created_at DESC
    `).all();

    const unqueuedExams = db.prepare(`
      SELECT e.id AS exam_id, e.title, e.stage, e.exam_date, c.name AS class_name, s.name AS student_name,
             COUNT(ui.id) AS image_count
      FROM exams e
      JOIN uploaded_images ui ON ui.exam_id = e.id
      LEFT JOIN classes c ON c.id = e.class_id
      LEFT JOIN students s ON s.id = e.student_id
      WHERE NOT EXISTS (SELECT 1 FROM analysis_jobs aj WHERE aj.exam_id = e.id AND aj.status IN ('pending', 'in_progress', 'completed'))
      GROUP BY e.id
      ORDER BY e.exam_date DESC
    `).all();

    console.log(JSON.stringify({ db_path: DB_PATH, pending_jobs: pendingJobs, unqueued_exams_with_images: unqueuedExams }, null, 2));
    return;
  }

  if (cmd === 'bundle') {
    const jobCode = flags.job;
    if (!jobCode) throw new Error('Missing --job <JOB_CODE>');
    const bundle = buildJobBundle(db, jobCode);
    if (!bundle) throw new Error(`Job not found: ${jobCode}`);
    const out = JSON.stringify(bundle, null, 2);
    if (flags.out) {
      fs.writeFileSync(flags.out, out, 'utf8');
      console.log(`Bundle written to ${flags.out}`);
    } else {
      console.log(out);
    }
    return;
  }

  if (cmd === 'import-analysis') {
    const file = flags.file;
    if (!file) throw new Error('Missing --file <result.json>');
    const raw = fs.readFileSync(file, 'utf8');
    const payload = JSON.parse(raw);
    const result = importAnalysisPayload(db, payload, flags.job || payload.job_code || null);
    console.log(JSON.stringify({ ok: true, ...result }, null, 2));
    return;
  }

  if (cmd === 'lesson-spec') {
    const lessonId = Number(flags.lesson);
    if (!lessonId) throw new Error('Missing --lesson <ID>');
    const lesson = db.prepare(`
      SELECT l.*, cp.title AS plan_title, cp.stage, cp.class_id, cp.student_id, c.name AS class_name, s.name AS student_name
      FROM lessons l
      JOIN course_plans cp ON cp.id = l.course_plan_id
      LEFT JOIN classes c ON c.id = cp.class_id
      LEFT JOIN students s ON s.id = cp.student_id
      WHERE l.id = ?
    `).get(lessonId);
    if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);

    const targetCodes = safeJsonParse(lesson.target_knowledge_codes, []);
    const knowledgeNodes = targetCodes.length > 0
      ? db.prepare(`SELECT code, book, name FROM knowledge_nodes WHERE code IN (${targetCodes.map(() => '?').join(',')})`).all(...targetCodes)
      : [];

    const studentFilter = lesson.class_id
      ? 's.class_id = ?'
      : (lesson.student_id ? 's.id = ?' : '1=0');
    const filterArg = lesson.class_id || lesson.student_id || 0;

    const relatedMistakes = targetCodes.length > 0
      ? db.prepare(`
          SELECT qr.id, qr.q_no, s.name AS student_name, qr.knowledge_code, kn.name AS knowledge_name,
                 ec.label AS error_cause, qr.diagnosis, e.title AS exam_title
          FROM question_records qr
          JOIN students s ON s.id = qr.student_id
          JOIN exams e ON e.id = qr.exam_id
          LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
          LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
          WHERE ${studentFilter} AND qr.is_mistake = 1
            AND qr.knowledge_code IN (${targetCodes.map(() => '?').join(',')})
          ORDER BY e.exam_date DESC
        `).all(filterArg, ...targetCodes)
      : [];

    console.log(JSON.stringify({
      lesson: {
        ...lesson,
        target_knowledge_codes: targetCodes,
        individual_notes: safeJsonParse(lesson.individual_notes, []),
        content_blocks: safeJsonParse(lesson.content_blocks, [])
      },
      knowledge_nodes: knowledgeNodes,
      related_student_mistakes: relatedMistakes
    }, null, 2));
    return;
  }

  if (cmd === 'link-handout') {
    const lessonId = Number(flags.lesson);
    if (!lessonId) throw new Error('Missing --lesson <ID>');
    const copyIntoExports = (srcPath, tag) => {
      if (!srcPath) return null;
      if (!fs.existsSync(srcPath)) throw new Error(`File not found: ${srcPath}`);
      const base = path.basename(srcPath);
      const destName = `Lesson_${lessonId}_${tag}_${base}`;
      const destPath = path.join(EXPORTS_DIR, destName);
      if (path.resolve(srcPath) !== path.resolve(destPath)) {
        fs.copyFileSync(srcPath, destPath);
      }
      return destName;
    };
    const stuName = copyIntoExports(flags.student, '学生版');
    const teaName = copyIntoExports(flags.teacher, '教师版');
    if (stuName) db.prepare('UPDATE lessons SET handout_student_pdf = ? WHERE id = ?').run(stuName, lessonId);
    if (teaName) db.prepare('UPDATE lessons SET handout_teacher_pdf = ? WHERE id = ?').run(teaName, lessonId);
    console.log(JSON.stringify({ ok: true, lesson_id: lessonId, student_pdf: stuName, teacher_pdf: teaName }, null, 2));
    return;
  }

  if (cmd === 'seed-demo') {
    if (flags.force) {
      db.exec(`
        DELETE FROM feedback_reports;
        DELETE FROM class_checkins;
        DELETE FROM analysis_jobs;
        DELETE FROM uploaded_images;
        DELETE FROM question_records;
        DELETE FROM exam_submissions;
        DELETE FROM exam_questions;
        DELETE FROM lessons;
        DELETE FROM course_plans;
        DELETE FROM exams;
        DELETE FROM students;
        DELETE FROM classes;
      `);
    }
    const res = seedRealisticPhysicsDemo(db);
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error('[teachos-cli ERROR]', err.message);
  process.exit(1);
});
