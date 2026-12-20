import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { EXPORTS_DIR, safeJsonParse } from '../db.mjs';

const require = createRequire(import.meta.url);
const katex = require('katex');

const KATEX_DIST = path.dirname(require.resolve('katex/dist/katex.min.css'));
const KATEX_CSS = fs.readFileSync(path.join(KATEX_DIST, 'katex.min.css'), 'utf8')
  .replace(/url\(fonts\//g, `url(file://${path.join(KATEX_DIST, 'fonts')}/`);

function loadPlaywright() {
  const candidates = [
    'playwright',
    path.join(os.homedir(), '.npm-global/lib/node_modules/playwright')
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch (_) {}
  }
  throw new Error(
    '未检测到 Playwright 依赖（导出 PDF 与手机长图需要 Playwright）。请在项目目录运行 `npm install playwright && npx playwright install chromium` 后重试。'
  );
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderMathHtml(str) {
  if (!str) return '';
  let s = escapeHtml(str);
  // Restore simple markdown bold
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  // Block math $$...$$
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
    const unescaped = tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    return katex.renderToString(unescaped.trim(), { displayMode: true, throwOnError: false });
  });
  // Inline math $...$
  s = s.replace(/\$([^$\n]+?)\$/g, (_, tex) => {
    const unescaped = tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    return katex.renderToString(unescaped.trim(), { displayMode: false, throwOnError: false });
  });
  // Newlines to <br>
  s = s.replace(/\n/g, '<br/>');
  return s;
}

function sanitizeFileName(str) {
  return String(str || 'export').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60);
}

async function withPage(fn, contextOpts = {}) {
  const { chromium } = loadPlaywright();
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (err) {
    const rawMsg = err?.message || String(err);
    throw new Error(
      `未能启动 Chromium 浏览器（导出 PDF/长图依赖 Playwright Chromium）。请先运行 \`npx playwright install chromium\` 安装浏览器内核。原始错误：${rawMsg}`
    );
  }
  try {
    const context = await browser.newContext(contextOpts);
    const page = await context.newPage();
    return await fn(page);
  } finally {
    await browser.close();
  }
}

/**
 * Publication-grade Songti SC + Times New Roman + offline KaTeX Lesson Handout PDF
 * mode: 'student' | 'teacher'
 */
export async function exportLessonPdf(db, lessonId, mode = 'student') {
  const lesson = db.prepare(`
    SELECT l.*, cp.title AS plan_title, cp.stage, c.name AS class_name, s.name AS student_name
    FROM lessons l
    JOIN course_plans cp ON cp.id = l.course_plan_id
    LEFT JOIN classes c ON c.id = cp.class_id
    LEFT JOIN students s ON s.id = cp.student_id
    WHERE l.id = ?
  `).get(lessonId);

  if (!lesson) throw new Error(`Lesson ${lessonId} not found`);

  const targetCodes = safeJsonParse(lesson.target_knowledge_codes, []);
  const kNodes = targetCodes.length > 0
    ? db.prepare(`SELECT code, name FROM knowledge_nodes WHERE code IN (${targetCodes.map(() => '?').join(',')})`).all(...targetCodes)
    : [];
  const blocks = safeJsonParse(lesson.content_blocks, []);
  const individualNotes = safeJsonParse(lesson.individual_notes, []);
  const isTeacher = mode === 'teacher';
  const stageLabel = lesson.stage === 'junior' ? '初中物理' : '高中物理';
  const targetLabel = lesson.class_name || lesson.student_name || '个性化辅导';

  const blockTypeMap = {
    method: '核心方法与模型精讲',
    example: '典例精析',
    variant: '针对性变式训练',
    homework: '课后巩固作业',
    note: '要点补充'
  };

  const blocksHtml = blocks.map((b, idx) => {
    const typeLabel = blockTypeMap[b.type] || '课堂内容';
    const isQuestion = b.type === 'example' || b.type === 'variant' || b.type === 'homework';
    const blankArea = !isTeacher && isQuestion
      ? `<div class="answer-space"></div>`
      : '';
    const teacherBlock = isTeacher && (b.solution || b.teacher_tip)
      ? `<div class="teacher-box">
           ${b.solution ? `<div class="t-row"><span class="t-tag">【规范解析】</span>${renderMathHtml(b.solution)}</div>` : ''}
           ${b.teacher_tip ? `<div class="t-row t-tip"><span class="t-tag">【课堂点拨与防坑】</span>${renderMathHtml(b.teacher_tip)}</div>` : ''}
         </div>`
      : '';

    return `
      <section class="content-block">
        <div class="block-head">
          <span class="block-index">${idx + 1}.</span>
          <span class="block-badge">${escapeHtml(typeLabel)}</span>
          <span class="block-title">${renderMathHtml(b.title || '')}</span>
        </div>
        <div class="block-body">${renderMathHtml(b.stem || '')}</div>
        ${blankArea}
        ${teacherBlock}
      </section>
    `;
  }).join('\n');

  const indivHtml = isTeacher && individualNotes.length > 0
    ? `<section class="diff-section">
         <div class="sec-bar">小班分层跟进备忘（仅教师版可见）</div>
         <table class="diff-table">
           <thead><tr><th style="width:90px;">学生</th><th>课堂重点关注与个别点拨</th></tr></thead>
           <tbody>
             ${individualNotes.map((n) => `<tr><td><strong>${escapeHtml(n.student_name || '')}</strong></td><td>${renderMathHtml(n.focus || '')}</td></tr>`).join('')}
           </tbody>
         </table>
       </section>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
${KATEX_CSS}
@page {
  size: A4 portrait;
  margin: 18mm 16mm 18mm 16mm;
}
body {
  font-family: "Times New Roman", "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", "Source Han Serif SC", serif;
  font-size: 10.5pt;
  line-height: 1.72;
  color: #111111;
  margin: 0;
  padding: 0;
}
.header-wrap {
  border-top: 2.2pt solid #111111;
  border-bottom: 0.8pt solid #111111;
  padding: 10px 0 9px 0;
  margin-bottom: 14px;
}
.header-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-family: "Heiti SC", "STHeiti", "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  font-size: 9pt;
  color: #334155;
  margin-bottom: 4px;
}
.edition-tag {
  font-weight: 700;
  color: ${isTeacher ? '#991b1b' : '#1e3a5f'};
}
h1.doc-title {
  margin: 2px 0 4px 0;
  font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  font-size: 16pt;
  font-weight: 700;
  text-align: center;
  color: #000000;
  letter-spacing: 0.5px;
}
.doc-sub {
  text-align: center;
  font-size: 9.5pt;
  color: #333333;
}
.student-line {
  display: flex;
  justify-content: space-between;
  font-size: 9.5pt;
  margin: 8px 0 12px 0;
  padding-bottom: 6px;
  border-bottom: 0.6pt dashed #94a3b8;
}
.sec-bar {
  font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  font-size: 11pt;
  font-weight: 700;
  color: #0f294a;
  border-left: 3.5pt solid #1e3a8a;
  padding-left: 8px;
  margin: 14px 0 8px 0;
}
.meta-text {
  margin: 4px 0 8px 0;
}
.k-pill {
  display: inline-block;
  border: 0.6pt solid #334155;
  padding: 1px 7px;
  margin: 2px 6px 2px 0;
  font-size: 9pt;
}
.content-block {
  padding: 8px 0 10px 0;
  border-bottom: 0.6pt dashed #cbd5e1;
  page-break-inside: avoid;
}
.block-head {
  margin-bottom: 4px;
}
.block-index {
  font-weight: 700;
  margin-right: 4px;
}
.block-badge {
  font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  font-size: 9pt;
  font-weight: 700;
  color: #1e3a8a;
  margin-right: 6px;
}
.block-title {
  font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  font-weight: 700;
  font-size: 10.5pt;
}
.block-body {
  text-align: justify;
  margin-top: 3px;
  line-height: 2.0;
}
.answer-space {
  height: 78px;
  margin-top: 8px;
}
.teacher-box {
  margin-top: 8px;
  padding: 7px 10px;
  border-left: 2.2pt solid #991b1b;
  background: #fafafa;
  font-size: 9.8pt;
  line-height: 2.15;
}
.t-row {
  margin: 3px 0;
}
.t-tag {
  font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  font-weight: 700;
  color: #991b1b;
}
.t-tip .t-tag {
  color: #1e3a8a;
}
.diff-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 9.5pt;
}
.diff-table th, .diff-table td {
  border: 0.6pt solid #64748b;
  padding: 5px 8px;
  text-align: left;
}
.diff-table th {
  background: #f1f5f9;
  font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
}
.homework-box {
  margin-top: 10px;
  padding-top: 6px;
}
</style>
</head>
<body>
  <div class="header-wrap">
    <div class="header-top">
      <span>${escapeHtml(stageLabel)} · ${escapeHtml(targetLabel)} · ${escapeHtml(lesson.phase)}</span>
      <span class="edition-tag">${isTeacher ? '【教师审阅与备课版】' : '【学生实战学习版】'}</span>
    </div>
    <h1 class="doc-title">第 ${lesson.lesson_no} 讲　${escapeHtml(lesson.title)}</h1>
    <div class="doc-sub">课程计划：${escapeHtml(lesson.plan_title)}${lesson.scheduled_date ? `　｜　日期：${escapeHtml(lesson.scheduled_date)}` : ''}</div>
  </div>

  ${!isTeacher ? `<div class="student-line"><span>姓名：______________</span><span>班级：${escapeHtml(targetLabel)}</span><span>课堂复盘打分：______</span></div>` : ''}

  ${kNodes.length > 0 ? `
    <div class="sec-bar">本讲核心攻克知识点</div>
    <div class="meta-text">${kNodes.map((k) => `<span class="k-pill">${escapeHtml(k.name)}</span>`).join('')}</div>
  ` : ''}

  ${lesson.objectives ? `
    <div class="sec-bar">教学与提分目标</div>
    <div class="meta-text">${renderMathHtml(lesson.objectives)}</div>
  ` : ''}

  ${lesson.common_focus ? `
    <div class="sec-bar">${isTeacher ? '核心模型方法与共性痛点精讲' : '核心方法与解题模型梳理'}</div>
    <div class="meta-text">${renderMathHtml(lesson.common_focus)}</div>
  ` : ''}

  ${indivHtml}

  ${blocks.length > 0 ? `<div class="sec-bar">典例精析与针对性变式</div>${blocksHtml}` : ''}

  ${lesson.homework ? `
    <div class="homework-box">
      <div class="sec-bar">课后巩固与复测任务</div>
      <div class="meta-text">${renderMathHtml(lesson.homework)}</div>
    </div>
  ` : ''}
</body>
</html>`;

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = isTeacher ? '教师版' : '学生版';
  const fileName = `Lesson_${lesson.id}_第${lesson.lesson_no}讲_${sanitizeFileName(lesson.title)}_${suffix}_${stamp}.pdf`;
  const outPath = path.join(EXPORTS_DIR, fileName);

  await withPage(async (page) => {
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.pdf({
      path: outPath,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `<div style="width:100%;font-size:8pt;font-family:'Times New Roman','Songti SC','STSong','SimSun','Noto Serif CJK SC',serif;color:#555;text-align:center;padding:0 16mm;">
        <span>${escapeHtml(lesson.title)}（${suffix}） — 第 <span class="pageNumber"></span> 页 / 共 <span class="totalPages"></span> 页</span>
      </div>`
    });
  });

  // Link back to lesson record
  if (isTeacher) {
    db.prepare(`UPDATE lessons SET handout_teacher_pdf = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(fileName, lesson.id);
  } else {
    db.prepare(`UPDATE lessons SET handout_student_pdf = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(fileName, lesson.id);
  }

  return { fileName, filePath: outPath, publicUrl: `/exports/${encodeURIComponent(fileName)}` };
}

/**
 * Render Mobile Vertical Parent Feedback Long Image (PNG @ 2x retina, 430px viewport)
 * and/or A4 Diagnostic PDF for a feedback report
 */
export async function exportFeedbackAssets(db, reportId) {
  const report = db.prepare(`
    SELECT fr.*, s.name AS student_name, s.grade, s.stage, s.school, s.target_score,
           c.name AS class_name, e.title AS exam_title, e.exam_date,
           sub.total_score, sub.full_score
    FROM feedback_reports fr
    JOIN students s ON s.id = fr.student_id
    LEFT JOIN classes c ON c.id = s.class_id
    LEFT JOIN exams e ON e.id = fr.exam_id
    LEFT JOIN exam_submissions sub ON sub.exam_id = fr.exam_id AND sub.student_id = fr.student_id
    WHERE fr.id = ?
  `).get(reportId);

  if (!report) throw new Error(`Feedback report ${reportId} not found`);

  const highlights = safeJsonParse(report.highlights, []);
  const issues = safeJsonParse(report.issues, []);
  const nextPlan = safeJsonParse(report.next_plan, []);
  const homeworkTasks = safeJsonParse(report.homework_tasks, []);

  // Fetch student's weak knowledge summary for visual bar chart inside long image
  const weakNodes = db.prepare(`
    SELECT kn.name, COUNT(*) AS total_q, SUM(qr.is_mistake) AS mistakes,
           ROUND(SUM(qr.earned_score) * 100.0 / NULLIF(SUM(qr.full_score), 0), 1) AS rate
    FROM question_records qr
    JOIN knowledge_nodes kn ON kn.code = qr.knowledge_code
    WHERE qr.student_id = ?
    GROUP BY qr.knowledge_code
    HAVING mistakes > 0
    ORDER BY rate ASC, mistakes DESC
    LIMIT 5
  `).all(report.student_id);

  const stageLabel = report.stage === 'junior' ? '初中物理' : '高中物理';
  const scoreHtml = report.total_score != null
    ? `<div class="score-pill">
         <div class="score-label">本次成绩</div>
         <div class="score-val">${report.total_score}<span> / ${report.full_score || 100}</span></div>
         ${report.target_score ? `<div class="score-target">阶段目标：${report.target_score} 分</div>` : ''}
       </div>`
    : '';

  const weakBarsHtml = weakNodes.length > 0
    ? `<div class="card">
         <div class="card-title"><span class="dot red"></span>当前物理薄弱模块得分率</div>
         ${weakNodes.map((w) => {
           const pct = Math.max(0, Math.min(100, Number(w.rate ?? 0)));
           const barColor = pct < 50 ? '#dc2626' : pct < 75 ? '#d97706' : '#0d9488';
           return `<div class="bar-item">
             <div class="bar-top"><span>${escapeHtml(w.name)}</span><strong style="color:${barColor}">${pct}%（错${w.mistakes}题）</strong></div>
             <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${barColor};"></div></div>
           </div>`;
         }).join('')}
       </div>`
    : '';

  const mobileHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
${KATEX_CSS}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 0;
  width: 430px;
  background: #f1f5f9;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Songti SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  color: #0f172a;
}
.wrap {
  padding: 16px;
}
.hero {
  background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
  color: #ffffff;
  border-radius: 16px;
  padding: 20px 18px;
  margin-bottom: 14px;
  position: relative;
}
.hero-badge {
  display: inline-block;
  font-size: 11px;
  background: rgba(255,255,255,0.16);
  padding: 3px 10px;
  border-radius: 999px;
  margin-bottom: 8px;
}
.hero h1 {
  margin: 0 0 6px 0;
  font-size: 20px;
  line-height: 1.3;
}
.hero-meta {
  font-size: 12px;
  color: #cbd5e1;
}
.score-pill {
  margin-top: 14px;
  background: rgba(255,255,255,0.12);
  border: 1px solid rgba(255,255,255,0.18);
  border-radius: 12px;
  padding: 10px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.score-label { font-size: 12px; color: #e2e8f0; }
.score-val { font-size: 24px; font-weight: 800; color: #fde047; }
.score-val span { font-size: 13px; color: #cbd5e1; font-weight: 400; }
.score-target { font-size: 11px; color: #bfdbfe; }
.card {
  background: #ffffff;
  border-radius: 14px;
  padding: 15px 16px;
  margin-bottom: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
}
.card-title {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 7px;
}
.dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; }
.dot.green { background: #10b981; }
.dot.red { background: #ef4444; }
.dot.blue { background: #2563eb; }
.dot.amber { background: #f59e0b; }
ul.clean-list {
  margin: 0;
  padding-left: 16px;
  font-size: 13px;
  line-height: 1.65;
  color: #334155;
}
ul.clean-list li { margin-bottom: 5px; }
.issue-box {
  background: #fef2f2;
  border-left: 3px solid #dc2626;
  padding: 8px 10px;
  border-radius: 6px;
  margin-bottom: 8px;
  font-size: 12.5px;
  line-height: 1.55;
}
.issue-top { font-weight: 700; color: #991b1b; margin-bottom: 2px; }
.cause-tag {
  display: inline-block;
  font-size: 10.5px;
  background: #fee2e2;
  color: #b91c1c;
  padding: 1px 6px;
  border-radius: 4px;
  margin-left: 6px;
}
.bar-item { margin-bottom: 10px; }
.bar-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 12px; margin-bottom: 4px; color: #334155; }
.bar-top strong { white-space: nowrap; flex-shrink: 0; }
.bar-track { height: 7px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
.bar-fill { height: 100%; border-radius: 999px; }
.plan-step {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-bottom: 7px;
  font-size: 13px;
  line-height: 1.55;
}
.step-num {
  min-width: 20px;
  height: 20px;
  border-radius: 999px;
  background: #dbeafe;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 2px;
}
.hw-item {
  font-size: 12.5px;
  line-height: 1.6;
  padding: 5px 8px;
  background: #fffbeb;
  border-radius: 6px;
  margin-bottom: 6px;
  color: #78350f;
}
.footer {
  text-align: center;
  font-size: 11px;
  color: #94a3b8;
  padding: 6px 0 4px 0;
}
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div class="hero-badge">${escapeHtml(stageLabel)} · 专属学情反馈单</div>
    <h1>${escapeHtml(report.student_name)}｜${escapeHtml(report.title)}</h1>
    <div class="hero-meta">${escapeHtml(report.grade)}${report.class_name ? ` · ${escapeHtml(report.class_name)}` : ' · 1v1 定制辅导'} · ${escapeHtml((report.created_at || '').slice(0, 10))}</div>
    ${scoreHtml}
  </div>

  ${highlights.length > 0 ? `
  <div class="card">
    <div class="card-title"><span class="dot green"></span>一、本次亮点与进步</div>
    <ul class="clean-list">${highlights.map((h) => `<li>${renderMathHtml(h)}</li>`).join('')}</ul>
  </div>` : ''}

  ${weakBarsHtml}

  ${issues.length > 0 ? `
  <div class="card">
    <div class="card-title"><span class="dot red"></span>二、核心失分点与原因诊断</div>
    ${issues.map((item) => {
      if (typeof item === 'string') return `<div class="issue-box">${renderMathHtml(item)}</div>`;
      return `<div class="issue-box">
        <div class="issue-top">${escapeHtml(item.topic || '关键薄弱点')}${item.cause ? `<span class="cause-tag">${escapeHtml(item.cause)}</span>` : ''}</div>
        <div>${renderMathHtml(item.detail || '')}</div>
      </div>`;
    }).join('')}
  </div>` : ''}

  ${nextPlan.length > 0 ? `
  <div class="card">
    <div class="card-title"><span class="dot blue"></span>三、下阶段针对性课程路线</div>
    ${nextPlan.map((p, i) => `<div class="plan-step"><div class="step-num">${i + 1}</div><div>${renderMathHtml(p)}</div></div>`).join('')}
  </div>` : ''}

  ${homeworkTasks.length > 0 ? `
  <div class="card">
    <div class="card-title"><span class="dot amber"></span>四、本周课后巩固清单</div>
    ${homeworkTasks.map((t) => `<div class="hw-item">☐ ${renderMathHtml(t)}</div>`).join('')}
  </div>` : ''}

  <div class="footer">Physics TeachOS · 物理精准诊断与靶向备课系统</div>
</div>
</body>
</html>`;

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const baseName = `Feedback_${report.id}_${sanitizeFileName(report.student_name)}_${stamp}`;
  const pngFileName = `${baseName}_长图.png`;
  const pdfFileName = `${baseName}_A4报告.pdf`;
  const pngPath = path.join(EXPORTS_DIR, pngFileName);
  const pdfPath = path.join(EXPORTS_DIR, pdfFileName);

  // Also build crisp A4 print version HTML
  const a4Html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
${KATEX_CSS}
@page { size: A4 portrait; margin: 18mm 16mm; }
body { font-family: "Times New Roman", "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", "Source Han Serif SC", serif; font-size: 10.5pt; line-height: 1.7; color: #111; margin: 0; }
.head { border-top: 2.2pt solid #111; border-bottom: 0.8pt solid #111; padding: 10px 0; margin-bottom: 14px; }
h1 { margin: 2px 0; text-align: center; font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; font-size: 16pt; }
.meta { text-align: center; font-size: 9.5pt; color: #334155; }
.sec { font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; font-size: 11pt; font-weight: 700; color: #0f294a; border-left: 3.5pt solid #1e3a8a; padding-left: 8px; margin: 14px 0 8px 0; }
ul { margin: 4px 0 8px 0; padding-left: 20px; }
table { width: 100%; border-collapse: collapse; margin: 6px 0 10px 0; font-size: 9.8pt; }
th, td { border: 0.6pt solid #475569; padding: 5px 8px; text-align: left; }
th { background: #f1f5f9; font-family: "Heiti SC", "STHeiti", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; }
</style>
</head>
<body>
  <div class="head">
    <h1>${escapeHtml(report.student_name)} — ${escapeHtml(report.title)}</h1>
    <div class="meta">${escapeHtml(stageLabel)} · ${escapeHtml(report.grade)}${report.class_name ? ` · ${escapeHtml(report.class_name)}` : ' · 1v1'}${report.total_score != null ? ` ｜ 本次得分：${report.total_score} / ${report.full_score || 100}` : ''} ｜ 生成日期：${escapeHtml((report.created_at || '').slice(0, 10))}</div>
  </div>
  ${highlights.length > 0 ? `<div class="sec">一、本次亮点与进步</div><ul>${highlights.map((h) => `<li>${renderMathHtml(h)}</li>`).join('')}</ul>` : ''}
  ${weakNodes.length > 0 ? `
    <div class="sec">二、物理知识模块得分率统计</div>
    <table><thead><tr><th>知识点模块</th><th>涉及题数</th><th>错题数</th><th>得分率</th></tr></thead><tbody>
    ${weakNodes.map((w) => `<tr><td>${escapeHtml(w.name)}</td><td>${w.total_q}</td><td>${w.mistakes}</td><td><strong>${w.rate}%</strong></td></tr>`).join('')}
    </tbody></table>` : ''}
  ${issues.length > 0 ? `
    <div class="sec">三、核心失分点与错因剖析</div>
    <table><thead><tr><th style="width:24%;">失分模块</th><th style="width:18%;">核心错因</th><th>具体诊断与突破口</th></tr></thead><tbody>
    ${issues.map((it) => typeof it === 'string'
      ? `<tr><td colspan="3">${renderMathHtml(it)}</td></tr>`
      : `<tr><td>${escapeHtml(it.topic || '')}</td><td>${escapeHtml(it.cause || '')}</td><td>${renderMathHtml(it.detail || '')}</td></tr>`).join('')}
    </tbody></table>` : ''}
  ${nextPlan.length > 0 ? `<div class="sec">四、后续针对性课程路线规划</div><ul>${nextPlan.map((p) => `<li>${renderMathHtml(p)}</li>`).join('')}</ul>` : ''}
  ${homeworkTasks.length > 0 ? `<div class="sec">五、本周课后巩固任务</div><ul>${homeworkTasks.map((t) => `<li>☐ ${renderMathHtml(t)}</li>`).join('')}</ul>` : ''}
</body>
</html>`;

  await withPage(async (page) => {
    // 1. Mobile Vertical Long Image PNG @ 2x retina
    await page.setContent(mobileHtml, { waitUntil: 'networkidle' });
    const bodyHeight = await page.evaluate(() => document.body.scrollHeight);
    await page.setViewportSize({ width: 430, height: Math.max(600, bodyHeight) });
    await page.screenshot({ path: pngPath, fullPage: true });

    // 2. A4 Print PDF
    await page.setContent(a4Html, { waitUntil: 'networkidle' });
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      printBackground: true
    });
  }, { deviceScaleFactor: 2, viewport: { width: 430, height: 800 } });

  db.prepare('UPDATE feedback_reports SET png_path = ?, pdf_path = ? WHERE id = ?').run(pngFileName, pdfFileName, reportId);

  return {
    pngFileName,
    pngUrl: `/exports/${encodeURIComponent(pngFileName)}`,
    pdfFileName,
    pdfUrl: `/exports/${encodeURIComponent(pdfFileName)}`
  };
}
