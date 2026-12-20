import { withTransaction, safeJsonParse } from '../db.mjs';

export function buildWechatFeedbackText({
  studentName,
  examTitle,
  totalScore,
  fullScore,
  highlights = [],
  issues = [],
  nextPlan = [],
  homeworkTasks = []
}) {
  const lines = [];
  lines.push(`【物理学习诊断与课堂反馈｜${studentName}】`);
  if (examTitle) {
    const scorePart = totalScore != null && fullScore ? `（得分：${totalScore} / ${fullScore}）` : '';
    lines.push(`本次评估：${examTitle}${scorePart}`);
  }
  lines.push('');

  if (highlights.length > 0) {
    lines.push('一、本次亮点与进步');
    highlights.forEach((h, i) => lines.push(`${i + 1}. ${h}`));
    lines.push('');
  }

  if (issues.length > 0) {
    lines.push('二、核心失分点与原因定位');
    issues.forEach((item, i) => {
      if (typeof item === 'string') {
        lines.push(`${i + 1}. ${item}`);
      } else {
        const causeStr = item.cause ? `【${item.cause}】` : '';
        lines.push(`${i + 1}. ${item.topic || '薄弱点'}${causeStr}：${item.detail || ''}`);
      }
    });
    lines.push('');
  }

  if (nextPlan.length > 0) {
    lines.push('三、接下来针对性课程安排');
    nextPlan.forEach((p, i) => lines.push(`${i + 1}. ${p}`));
    lines.push('');
  }

  if (homeworkTasks.length > 0) {
    lines.push('四、本周课后巩固任务');
    homeworkTasks.forEach((t, i) => lines.push(`□ ${t}`));
    lines.push('');
  }

  lines.push('如有任何疑问或近期校内新考卷，欢迎随时发我一起跟进。');
  return lines.join('\n').trim();
}

/**
 * Validates and transactionally imports structured Antigravity analysis JSON into SQLite.
 * Supports:
 * - exam_questions (template upsert)
 * - submissions[] (per-student total_score, summary, strengths, weaknesses, next_focus, records[])
 * - course_plan (optional roadmap + lessons[] for small class or 1v1)
 * - feedbacks[] (optional per-student feedback report drafts)
 */
export function importAnalysisPayload(db, payload, jobCode = null) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Analysis payload must be a JSON object.');
  }

  const examId = Number(payload.exam_id);
  if (!examId) {
    throw new Error('Missing required numeric field: exam_id');
  }
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(examId);
  if (!exam) {
    throw new Error(`Exam not found: exam_id=${examId}`);
  }

  const validKnowledge = new Set(
    db.prepare('SELECT code FROM knowledge_nodes').all().map((r) => r.code)
  );
  const validCauses = new Set(
    db.prepare('SELECT code FROM error_causes').all().map((r) => r.code)
  );

  const stats = {
    exam_id: examId,
    questions_upserted: 0,
    submissions_updated: 0,
    records_inserted: 0,
    course_plan_id: null,
    lessons_created: 0,
    feedbacks_created: 0,
    feedbacks_updated: 0,
    warnings: []
  };

  return withTransaction(db, () => {
    // 1. Upsert exam_questions template if provided
    const qIdByNo = new Map();
    const existingQs = db.prepare('SELECT id, q_no FROM exam_questions WHERE exam_id = ?').all(examId);
    for (const q of existingQs) qIdByNo.set(String(q.q_no), q.id);

    if (Array.isArray(payload.exam_questions)) {
      const upsertQ = db.prepare(`
        INSERT INTO exam_questions (
          exam_id, q_no, sort_order, q_type, full_score, knowledge_code, topic_label, difficulty, stem_summary, standard_answer
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(exam_id, q_no) DO UPDATE SET
          sort_order = excluded.sort_order,
          q_type = excluded.q_type,
          full_score = excluded.full_score,
          knowledge_code = COALESCE(excluded.knowledge_code, exam_questions.knowledge_code),
          topic_label = CASE WHEN excluded.topic_label != '' THEN excluded.topic_label ELSE exam_questions.topic_label END,
          difficulty = excluded.difficulty,
          stem_summary = CASE WHEN excluded.stem_summary != '' THEN excluded.stem_summary ELSE exam_questions.stem_summary END,
          standard_answer = CASE WHEN excluded.standard_answer != '' THEN excluded.standard_answer ELSE exam_questions.standard_answer END
      `);

      payload.exam_questions.forEach((q, idx) => {
        const qNo = String(q.q_no ?? idx + 1);
        let kCode = q.knowledge_code || null;
        if (kCode && !validKnowledge.has(kCode)) {
          stats.warnings.push(`Unknown knowledge_code "${kCode}" on Q${qNo}; stored as null.`);
          kCode = null;
        }
        upsertQ.run(
          examId,
          qNo,
          Number(q.sort_order ?? idx + 1),
          q.q_type || '单选题',
          Number(q.full_score ?? 4),
          kCode,
          q.topic_label || '',
          q.difficulty || '中档',
          q.stem_summary || '',
          q.standard_answer || ''
        );
        const row = db.prepare('SELECT id FROM exam_questions WHERE exam_id = ? AND q_no = ?').get(examId, qNo);
        if (row) qIdByNo.set(qNo, row.id);
        stats.questions_upserted += 1;
      });
    }

    // 2. Import per-student submissions & question_records
    if (Array.isArray(payload.submissions)) {
      const findStudentById = db.prepare('SELECT id, name, class_id, stage FROM students WHERE id = ?');
      const findStudentsByNameInClass = db.prepare(
        'SELECT id, name, class_id, stage FROM students WHERE name = ? AND class_id = ? AND archived = 0'
      );
      const findStudentsByNameInStage = db.prepare(
        'SELECT id, name, class_id, stage FROM students WHERE name = ? AND stage = ? AND archived = 0'
      );
      const findStudentByExamOwner = db.prepare(
        'SELECT id, name, class_id, stage FROM students WHERE id = ? AND name = ? AND archived = 0'
      );

      for (const sub of payload.submissions) {
        let student = sub.student_id ? findStudentById.get(Number(sub.student_id)) : null;
        if (!student && sub.student_name) {
          const trimmedName = String(sub.student_name).trim();
          if (trimmedName) {
            let candidates = [];
            if (exam.class_id != null) {
              candidates = findStudentsByNameInClass.all(trimmedName, exam.class_id);
              if (candidates.length === 0) {
                stats.warnings.push(`Skipped student "${trimmedName}": not found in exam class_id=${exam.class_id}.`);
                continue;
              }
            } else if (exam.student_id != null) {
              const owner = findStudentByExamOwner.get(exam.student_id, trimmedName);
              candidates = owner ? [owner] : findStudentsByNameInStage.all(trimmedName, exam.stage);
            } else {
              candidates = findStudentsByNameInStage.all(trimmedName, exam.stage);
            }

            if (candidates.length > 1) {
              stats.warnings.push(
                `Ambiguous student_name "${trimmedName}" matched ${candidates.length} students (ids: ${candidates.map((c) => c.id).join(', ')}); skipped to prevent mismatch. Please specify student_id.`
              );
              continue;
            }
            student = candidates[0] || null;
          }
        }
        if (!student) {
          stats.warnings.push(`Skipped unknown student: ${sub.student_id || sub.student_name}`);
          continue;
        }

        const records = Array.isArray(sub.records) ? sub.records : [];
        let computedTotal = sub.total_score != null ? Number(sub.total_score) : null;
        if (computedTotal == null && records.length > 0) {
          computedTotal = records.reduce((acc, r) => acc + Number(r.earned_score ?? 0), 0);
        }

        // Upsert submission
        let subRow = db.prepare('SELECT id FROM exam_submissions WHERE exam_id = ? AND student_id = ?').get(examId, student.id);
        if (!subRow) {
          const insSub = db.prepare(`
            INSERT INTO exam_submissions (
              exam_id, student_id, total_score, full_score, status, ai_summary, strengths, weaknesses, next_focus, updated_at
            ) VALUES (?, ?, ?, ?, 'analyzed', ?, ?, ?, ?, datetime('now', 'localtime'))
          `);
          const res = insSub.run(
            examId,
            student.id,
            computedTotal,
            Number(sub.full_score ?? exam.full_score),
            sub.ai_summary || '',
            JSON.stringify(Array.isArray(sub.strengths) ? sub.strengths : []),
            JSON.stringify(Array.isArray(sub.weaknesses) ? sub.weaknesses : []),
            sub.next_focus || ''
          );
          subRow = { id: Number(res.lastInsertRowid) };
        } else {
          db.prepare(`
            UPDATE exam_submissions SET
              total_score = COALESCE(?, total_score),
              full_score = ?,
              status = 'analyzed',
              ai_summary = CASE WHEN ? != '' THEN ? ELSE ai_summary END,
              strengths = ?,
              weaknesses = ?,
              next_focus = CASE WHEN ? != '' THEN ? ELSE next_focus END,
              updated_at = datetime('now', 'localtime')
            WHERE id = ?
          `).run(
            computedTotal,
            Number(sub.full_score ?? exam.full_score),
            sub.ai_summary || '',
            sub.ai_summary || '',
            JSON.stringify(Array.isArray(sub.strengths) ? sub.strengths : []),
            JSON.stringify(Array.isArray(sub.weaknesses) ? sub.weaknesses : []),
            sub.next_focus || '',
            sub.next_focus || '',
            subRow.id
          );
        }

        // Replace question_records for this submission cleanly (preserving mastery status if re-importing)
        const prevMastery = new Map();
        const oldRecs = db.prepare('SELECT q_no, mastery_status FROM question_records WHERE submission_id = ?').all(subRow.id);
        for (const r of oldRecs) prevMastery.set(String(r.q_no), r.mastery_status);

        if (records.length > 0) {
          db.prepare('DELETE FROM question_records WHERE submission_id = ?').run(subRow.id);
          const insRec = db.prepare(`
            INSERT INTO question_records (
              submission_id, exam_id, student_id, question_id, q_no, q_type, full_score, earned_score,
              is_mistake, knowledge_code, error_cause_code, student_answer, diagnosis, correction_note, mastery_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);

          for (const r of records) {
            const qNo = String(r.q_no);
            const qId = qIdByNo.get(qNo) || null;
            const qMeta = qId ? db.prepare('SELECT q_type, full_score, knowledge_code FROM exam_questions WHERE id = ?').get(qId) : null;
            const fullS = Number(r.full_score ?? qMeta?.full_score ?? 4);
            const earnedS = Number(r.earned_score ?? 0);
            const isMistake = r.is_mistake != null ? (r.is_mistake ? 1 : 0) : (earnedS < fullS ? 1 : 0);

            let kCode = r.knowledge_code || qMeta?.knowledge_code || null;
            if (kCode && !validKnowledge.has(kCode)) {
              stats.warnings.push(`Unknown knowledge_code "${kCode}" for ${student.name} Q${qNo}`);
              kCode = null;
            }
            let cCode = r.error_cause_code || null;
            if (cCode && !validCauses.has(cCode)) {
              stats.warnings.push(`Unknown error_cause_code "${cCode}" for ${student.name} Q${qNo}`);
              cCode = null;
            }
            const mastery = r.mastery_status || prevMastery.get(qNo) || (isMistake ? 'pending' : 'mastered');

            insRec.run(
              subRow.id,
              examId,
              student.id,
              qId,
              qNo,
              r.q_type || qMeta?.q_type || '单选题',
              fullS,
              earnedS,
              isMistake,
              kCode,
              isMistake ? cCode : null,
              r.student_answer || '',
              r.diagnosis || '',
              r.correction_note || '',
              mastery
            );
            stats.records_inserted += 1;
          }
        }
        stats.submissions_updated += 1;

        // Auto-create feedback report if embedded on submission
        if (sub.feedback && typeof sub.feedback === 'object') {
          const fb = sub.feedback;
          const highlights = Array.isArray(fb.highlights) ? fb.highlights : safeJsonParse(JSON.stringify(sub.strengths || []), []);
          const issues = Array.isArray(fb.issues) ? fb.issues : [];
          const nextPlan = Array.isArray(fb.next_plan) ? fb.next_plan : [];
          const homeworkTasks = Array.isArray(fb.homework_tasks) ? fb.homework_tasks : [];
          const wechatText = fb.wechat_text || buildWechatFeedbackText({
            studentName: student.name,
            examTitle: exam.title,
            totalScore: computedTotal,
            fullScore: Number(sub.full_score ?? exam.full_score),
            highlights,
            issues,
            nextPlan,
            homeworkTasks
          });

          const existingFeedback = db.prepare(`
            SELECT id FROM feedback_reports
            WHERE student_id = ? AND exam_id = ?
            ORDER BY id DESC LIMIT 1
          `).get(student.id, examId);

          if (existingFeedback) {
            db.prepare(`
              UPDATE feedback_reports SET
                title = ?,
                highlights = ?,
                issues = ?,
                next_plan = ?,
                homework_tasks = ?,
                wechat_text = ?
              WHERE id = ?
            `).run(
              fb.title || `${exam.title} · 学情反馈`,
              JSON.stringify(highlights),
              JSON.stringify(issues),
              JSON.stringify(nextPlan),
              JSON.stringify(homeworkTasks),
              wechatText,
              existingFeedback.id
            );
            stats.feedbacks_updated += 1;
          } else {
            db.prepare(`
              INSERT INTO feedback_reports (
                student_id, exam_id, title, highlights, issues, next_plan, homework_tasks, wechat_text
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              student.id,
              examId,
              fb.title || `${exam.title} · 学情反馈`,
              JSON.stringify(highlights),
              JSON.stringify(issues),
              JSON.stringify(nextPlan),
              JSON.stringify(homeworkTasks),
              wechatText
            );
            stats.feedbacks_created += 1;
          }
        }
      }
    }

    // 3. Optional course_plan & lessons creation
    if (payload.course_plan && typeof payload.course_plan === 'object') {
      const cp = payload.course_plan;
      const lessons = Array.isArray(cp.lessons) ? cp.lessons : [];
      const insPlan = db.prepare(`
        INSERT INTO course_plans (title, stage, class_id, student_id, source_exam_id, goal_summary, total_sessions, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
      `);
      const planRes = insPlan.run(
        cp.title || `${exam.title} · 针对性提分规划`,
        cp.stage || exam.stage,
        cp.class_id ?? exam.class_id ?? null,
        cp.student_id ?? exam.student_id ?? null,
        examId,
        cp.goal_summary || '',
        Number(cp.total_sessions ?? (lessons.length || 4))
      );
      const planId = Number(planRes.lastInsertRowid);
      stats.course_plan_id = planId;

      const insLesson = db.prepare(`
        INSERT INTO lessons (
          course_plan_id, lesson_no, title, phase, scheduled_date, duration_min, status,
          target_knowledge_codes, objectives, common_focus, individual_notes, content_blocks, homework
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      lessons.forEach((ls, idx) => {
        const kCodes = (Array.isArray(ls.target_knowledge_codes) ? ls.target_knowledge_codes : [])
          .filter((c) => validKnowledge.has(c));
        insLesson.run(
          planId,
          Number(ls.lesson_no ?? idx + 1),
          ls.title || `第 ${idx + 1} 讲`,
          ls.phase || '中期补弱',
          ls.scheduled_date || '',
          Number(ls.duration_min ?? 120),
          ls.status || 'planned',
          JSON.stringify(kCodes),
          ls.objectives || '',
          ls.common_focus || '',
          JSON.stringify(Array.isArray(ls.individual_notes) ? ls.individual_notes : []),
          JSON.stringify(Array.isArray(ls.content_blocks) ? ls.content_blocks : []),
          ls.homework || ''
        );
        stats.lessons_created += 1;
      });
    }

    // 4. Mark analysis_job completed if jobCode provided
    const targetJobCode = jobCode || payload.job_code;
    if (targetJobCode) {
      db.prepare(`
        UPDATE analysis_jobs SET
          status = 'completed',
          result_summary = ?,
          raw_result_json = ?,
          completed_at = datetime('now', 'localtime')
        WHERE job_code = ?
      `).run(
        payload.result_summary || `已导入 ${stats.submissions_updated} 份答卷、${stats.records_inserted} 条逐题诊断`,
        JSON.stringify(payload),
        targetJobCode
      );
    }

    return stats;
  });
}
