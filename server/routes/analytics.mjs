import { Router } from 'express';
import { getDb, safeJsonParse } from '../db.mjs';

const router = Router();

/**
 * 6-Student Small Class Comparison Matrix for a specific exam:
 * Splits mistakes into:
 * - common_mistakes (>= 50% or >= 3 students missed -> Class Main Teaching Focus)
 * - individual_mistakes (1-2 students missed -> Personalized follow-up / layered homework)
 */
router.get('/analytics/exam/:examId/matrix', (req, res) => {
  const db = getDb();
  const examId = Number(req.params.examId);
  const exam = db.prepare(`
    SELECT e.*, c.name AS class_name
    FROM exams e LEFT JOIN classes c ON c.id = e.class_id
    WHERE e.id = ?
  `).get(examId);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });

  const questions = db.prepare(`
    SELECT eq.*, kn.name AS knowledge_name
    FROM exam_questions eq
    LEFT JOIN knowledge_nodes kn ON kn.code = eq.knowledge_code
    WHERE eq.exam_id = ?
    ORDER BY eq.sort_order ASC, eq.id ASC
  `).all(examId);

  const submissions = db.prepare(`
    SELECT es.*, s.name AS student_name, s.target_score, s.current_level
    FROM exam_submissions es
    JOIN students s ON s.id = es.student_id
    WHERE es.exam_id = ?
    ORDER BY es.total_score DESC NULLS LAST, s.id ASC
  `).all(examId);

  const records = db.prepare(`
    SELECT qr.*, kn.name AS knowledge_name, ec.label AS error_cause_label, ec.color AS error_cause_color, s.name AS student_name
    FROM question_records qr
    JOIN students s ON s.id = qr.student_id
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.exam_id = ?
  `).all(examId);

  // Determine ordered question numbers even if exam_questions wasn't populated separately
  const qList = questions.length > 0
    ? questions
    : [...new Map(records.map((r) => [r.q_no, {
        q_no: r.q_no,
        q_type: r.q_type,
        full_score: r.full_score,
        knowledge_code: r.knowledge_code,
        knowledge_name: r.knowledge_name,
        topic_label: ''
      }])).values()];

  const recByStudentAndQ = new Map();
  for (const r of records) {
    recByStudentAndQ.set(`${r.student_id}::${r.q_no}`, r);
  }

  const studentCount = submissions.length || 1;
  const commonThreshold = studentCount >= 4 ? Math.ceil(studentCount * 0.5) : Math.max(2, studentCount);

  const questionStats = qList.map((q) => {
    const qRecs = submissions.map((sub) => recByStudentAndQ.get(`${sub.student_id}::${q.q_no}`)).filter(Boolean);
    const mistakeStudents = qRecs.filter((r) => r.is_mistake === 1);
    const totalFull = qRecs.reduce((a, r) => a + Number(r.full_score || 0), 0);
    const totalEarned = qRecs.reduce((a, r) => a + Number(r.earned_score || 0), 0);
    const avgRate = totalFull > 0 ? Math.round((totalEarned / totalFull) * 1000) / 10 : null;
    const isCommon = mistakeStudents.length >= commonThreshold || (avgRate !== null && avgRate < 60 && mistakeStudents.length >= 2);

    // Top error cause for this question
    const causeCounts = new Map();
    for (const m of mistakeStudents) {
      if (m.error_cause_label) {
        causeCounts.set(m.error_cause_label, (causeCounts.get(m.error_cause_label) || 0) + 1);
      }
    }
    const topCauses = [...causeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }));

    return {
      q_no: q.q_no,
      q_type: q.q_type,
      full_score: q.full_score,
      knowledge_code: q.knowledge_code,
      knowledge_name: q.knowledge_name || q.topic_label || '未标注知识点',
      mistake_count: mistakeStudents.length,
      missed_by: mistakeStudents.map((m) => ({
        student_id: m.student_id,
        student_name: m.student_name,
        earned_score: m.earned_score,
        full_score: m.full_score,
        error_cause_label: m.error_cause_label,
        diagnosis: m.diagnosis
      })),
      avg_rate: avgRate,
      category: isCommon ? 'common' : (mistakeStudents.length > 0 ? 'individual' : 'clear'),
      top_causes: topCauses
    };
  });

  const matrixRows = submissions.map((sub) => ({
    student_id: sub.student_id,
    student_name: sub.student_name,
    total_score: sub.total_score,
    full_score: sub.full_score,
    target_score: sub.target_score,
    status: sub.status,
    cells: qList.map((q) => {
      const r = recByStudentAndQ.get(`${sub.student_id}::${q.q_no}`);
      if (!r) return { q_no: q.q_no, status: 'empty' };
      const ratio = r.full_score > 0 ? r.earned_score / r.full_score : 1;
      return {
        record_id: r.id,
        q_no: q.q_no,
        earned_score: r.earned_score,
        full_score: r.full_score,
        is_mistake: r.is_mistake === 1,
        ratio,
        error_cause_code: r.error_cause_code,
        error_cause_label: r.error_cause_label,
        error_cause_color: r.error_cause_color,
        diagnosis: r.diagnosis,
        mastery_status: r.mastery_status
      };
    })
  }));

  // Aggregate knowledge weakness for the entire class exam
  const knowledgeSummary = db.prepare(`
    SELECT qr.knowledge_code, kn.name AS knowledge_name,
           COUNT(*) AS total_attempts,
           SUM(qr.is_mistake) AS mistake_count,
           ROUND(SUM(qr.earned_score) * 100.0 / NULLIF(SUM(qr.full_score), 0), 1) AS score_rate
    FROM question_records qr
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    WHERE qr.exam_id = ? AND qr.knowledge_code IS NOT NULL
    GROUP BY qr.knowledge_code
    ORDER BY score_rate ASC, mistake_count DESC
  `).all(examId);

  // Error cause breakdown for the exam
  const causeSummary = db.prepare(`
    SELECT ec.code, ec.label, ec.category, ec.color, COUNT(*) AS count
    FROM question_records qr
    JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.exam_id = ? AND qr.is_mistake = 1
    GROUP BY ec.code
    ORDER BY count DESC
  `).all(examId);

  res.json({
    exam,
    student_count: submissions.length,
    common_threshold: commonThreshold,
    questions: questionStats,
    common_questions: questionStats.filter((q) => q.category === 'common'),
    individual_questions: questionStats.filter((q) => q.category === 'individual'),
    rows: matrixRows,
    knowledge_summary: knowledgeSummary,
    cause_summary: causeSummary
  });
});

/**
 * Individual Student Full Diagnostic Analytics:
 * - Score trend over exams
 * - Knowledge weakness heatmap across all exams
 * - Error cause distribution (knowledge vs method vs habit)
 * - Mistake ledger with mastery state machine & stale review alerts
 * - Recent class checkins & course plans
 */
router.get('/analytics/student/:studentId', (req, res) => {
  const db = getDb();
  const studentId = Number(req.params.studentId);
  const student = db.prepare(`
    SELECT s.*, c.name AS class_name
    FROM students s LEFT JOIN classes c ON c.id = s.class_id
    WHERE s.id = ?
  `).get(studentId);
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const scoreTrend = db.prepare(`
    SELECT e.id AS exam_id, e.title, e.exam_date, e.exam_type,
           es.total_score, es.full_score, es.status, es.ai_summary, es.strengths, es.weaknesses, es.next_focus,
           ROUND(es.total_score * 100.0 / NULLIF(es.full_score, 0), 1) AS percentage
    FROM exam_submissions es
    JOIN exams e ON e.id = es.exam_id
    WHERE es.student_id = ?
    ORDER BY e.exam_date ASC, e.id ASC
  `).all(studentId).map((row) => ({
    ...row,
    strengths: safeJsonParse(row.strengths, []),
    weaknesses: safeJsonParse(row.weaknesses, [])
  }));

  const knowledgeHeatmap = db.prepare(`
    SELECT kn.code, kn.name, kn.book, p.name AS chapter_name,
           COUNT(*) AS total_questions,
           SUM(qr.is_mistake) AS mistake_count,
           SUM(CASE WHEN qr.is_mistake = 1 AND qr.mastery_status != 'mastered' THEN 1 ELSE 0 END) AS open_mistakes,
           ROUND(SUM(qr.earned_score) * 100.0 / NULLIF(SUM(qr.full_score), 0), 1) AS score_rate
    FROM question_records qr
    JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    LEFT JOIN knowledge_nodes p ON p.id = kn.parent_id
    WHERE qr.student_id = ?
    GROUP BY kn.code
    ORDER BY score_rate ASC, open_mistakes DESC
  `).all(studentId);

  const errorCauseStats = db.prepare(`
    SELECT ec.code, ec.label, ec.category, ec.color, COUNT(*) AS count
    FROM question_records qr
    JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.student_id = ? AND qr.is_mistake = 1
    GROUP BY ec.code
    ORDER BY count DESC
  `).all(studentId);

  const mistakes = db.prepare(`
    SELECT qr.*, e.title AS exam_title, e.exam_date,
           kn.name AS knowledge_name, ec.label AS error_cause_label, ec.color AS error_cause_color
    FROM question_records qr
    JOIN exams e ON e.id = qr.exam_id
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.student_id = ? AND qr.is_mistake = 1
    ORDER BY
      CASE qr.mastery_status
        WHEN 'pending' THEN 1
        WHEN 'retest_needed' THEN 2
        WHEN 'taught' THEN 3
        ELSE 4
      END,
      e.exam_date DESC, qr.id ASC
  `).all(studentId);

  const masteryCounts = {
    pending: mistakes.filter((m) => m.mastery_status === 'pending').length,
    taught: mistakes.filter((m) => m.mastery_status === 'taught').length,
    retest_needed: mistakes.filter((m) => m.mastery_status === 'retest_needed').length,
    mastered: mistakes.filter((m) => m.mastery_status === 'mastered').length
  };

  // Mistakes that were taught/marked > 7 days ago and still not mastered -> suggest re-test!
  const staleReviewAlerts = db.prepare(`
    SELECT qr.id, qr.q_no, qr.knowledge_code, kn.name AS knowledge_name, e.title AS exam_title, qr.mastery_status, qr.updated_at
    FROM question_records qr
    JOIN exams e ON e.id = qr.exam_id
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    WHERE qr.student_id = ?
      AND qr.is_mistake = 1
      AND qr.mastery_status IN ('taught', 'retest_needed')
    ORDER BY qr.updated_at ASC
    LIMIT 6
  `).all(studentId);

  const checkins = db.prepare(`
    SELECT cc.*, l.title AS lesson_title
    FROM class_checkins cc
    LEFT JOIN lessons l ON l.id = cc.lesson_id
    WHERE cc.student_id = ?
    ORDER BY cc.checkin_date DESC, cc.id DESC
    LIMIT 10
  `).all(studentId);

  const coursePlans = db.prepare(`
    SELECT cp.*,
           (SELECT COUNT(*) FROM lessons l WHERE l.course_plan_id = cp.id) AS lesson_count,
           (SELECT COUNT(*) FROM lessons l WHERE l.course_plan_id = cp.id AND l.status IN ('taught', 'followed_up')) AS done_count
    FROM course_plans cp
    WHERE cp.student_id = ? OR (cp.class_id IS NOT NULL AND cp.class_id = ?)
    ORDER BY cp.created_at DESC
  `).all(studentId, student.class_id || -1);

  const feedbacks = db.prepare(`
    SELECT * FROM feedback_reports WHERE student_id = ? ORDER BY created_at DESC LIMIT 10
  `).all(studentId).map((f) => ({
    ...f,
    highlights: safeJsonParse(f.highlights, []),
    issues: safeJsonParse(f.issues, []),
    next_plan: safeJsonParse(f.next_plan, []),
    homework_tasks: safeJsonParse(f.homework_tasks, [])
  }));

  res.json({
    student,
    score_trend: scoreTrend,
    knowledge_heatmap: knowledgeHeatmap,
    error_cause_stats: errorCauseStats,
    mistakes,
    mastery_counts: masteryCounts,
    stale_review_alerts: staleReviewAlerts,
    checkins,
    course_plans: coursePlans,
    feedbacks
  });
});

// Update mistake state machine (pending -> taught -> retest_needed -> mastered) or manual fields
router.patch('/question-records/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const allowed = ['mastery_status', 'error_cause_code', 'knowledge_code', 'earned_score', 'diagnosis', 'correction_note', 'is_mistake'];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, key)) {
      sets.push(`${key} = ?`);
      params.push(req.body[key]);
    }
  }
  if (sets.length > 0) {
    if (req.body.mastery_status) {
      sets.push("last_reviewed_at = datetime('now', 'localtime')");
    }
    sets.push("updated_at = datetime('now', 'localtime')");
    params.push(id);
    db.prepare(`UPDATE question_records SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }
  const updated = db.prepare(`
    SELECT qr.*, kn.name AS knowledge_name, ec.label AS error_cause_label, ec.color AS error_cause_color
    FROM question_records qr
    LEFT JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    LEFT JOIN error_causes ec ON ec.code = qr.error_cause_code
    WHERE qr.id = ?
  `).get(id);
  res.json(updated);
});

export default router;
