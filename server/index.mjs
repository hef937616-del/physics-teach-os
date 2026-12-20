import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, PROJECT_ROOT, UPLOADS_DIR, EXPORTS_DIR, INBOX_DIR } from './db.mjs';
import { getPrimaryLanIp } from './services/lan.mjs';

import systemRoutes from './routes/system.mjs';
import classesRoutes from './routes/classes.mjs';
import knowledgeRoutes from './routes/knowledge.mjs';
import examsRoutes from './routes/exams.mjs';
import analyticsRoutes from './routes/analytics.mjs';
import jobsRoutes from './routes/jobs.mjs';
import coursesRoutes from './routes/courses.mjs';
import exportsRoutes from './routes/exports.mjs';

// Initialize database eagerly on boot
getDb();

const app = express();
const PORT = Number(process.env.PORT || 3860);
const CLIENT_DIST = path.join(PROJECT_ROOT, 'dist', 'client');

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Static runtime assets
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/exports', express.static(EXPORTS_DIR));
app.use('/inbox-files', express.static(INBOX_DIR));

// API routes
app.use('/api/system', systemRoutes);
app.use('/api', classesRoutes);
app.use('/api', knowledgeRoutes);
app.use('/api', examsRoutes);
app.use('/api', analyticsRoutes);
app.use('/api', jobsRoutes);
app.use('/api', coursesRoutes);
app.use('/api', exportsRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'physics-teach-os', port: PORT });
});

// Serve built frontend in single-port production mode
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get(/^\/(?!api|uploads|exports|inbox-files).*/, (req, res) => {
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, _next) => {
  console.error('[API ERROR]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

app.listen(PORT, '0.0.0.0', () => {
  const lanIp = getPrimaryLanIp();
  console.log('');
  console.log('==============================================================');
  console.log('  Physics TeachOS（物理小班 & 1v1 诊断备课反馈系统）已启动');
  console.log(`  电脑工作台 : http://localhost:${PORT}`);
  console.log(`  手机扫码页 : http://${lanIp}:${PORT}/m`);
  console.log(`  离线收件箱 : ${INBOX_DIR}`);
  console.log('==============================================================');
  console.log('');
});
