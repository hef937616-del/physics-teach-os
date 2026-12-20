import { Router } from 'express';
import { getDb } from '../db.mjs';

const router = Router();

router.get('/knowledge', (req, res) => {
  const db = getDb();
  const { stage } = req.query;
  const rows = stage
    ? db.prepare('SELECT * FROM knowledge_nodes WHERE stage = ? ORDER BY level ASC, sort_order ASC, id ASC').all(stage)
    : db.prepare('SELECT * FROM knowledge_nodes ORDER BY stage ASC, level ASC, sort_order ASC, id ASC').all();

  const parents = rows.filter((r) => r.level === 1).map((p) => ({ ...p, children: [] }));
  const parentMap = new Map(parents.map((p) => [p.id, p]));
  for (const r of rows) {
    if (r.level === 2 && parentMap.has(r.parent_id)) {
      parentMap.get(r.parent_id).children.push(r);
    }
  }
  res.json({ tree: parents, flat: rows });
});

router.post('/knowledge', (req, res) => {
  const db = getDb();
  const { code, stage = 'senior', book = '自定义专题', parent_id = null, name } = req.body || {};
  if (!name) return res.status(400).json({ error: '知识点名称不能为空' });

  const level = parent_id ? 2 : 1;
  let finalCode = (code || '').trim();
  if (!finalCode) {
    const prefix = stage === 'junior' ? 'JH-C' : 'SH-C';
    finalCode = `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM knowledge_nodes WHERE stage = ? AND level = ?').get(stage, level).m;
  const r = db.prepare(`
    INSERT INTO knowledge_nodes (code, stage, book, parent_id, level, name, sort_order, is_builtin)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
  `).run(finalCode, stage, book, parent_id ? Number(parent_id) : null, level, name.trim(), maxOrder + 1);

  res.status(201).json(db.prepare('SELECT * FROM knowledge_nodes WHERE id = ?').get(Number(r.lastInsertRowid)));
});

router.put('/knowledge/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { name, book } = req.body || {};
  db.prepare('UPDATE knowledge_nodes SET name = COALESCE(?, name), book = COALESCE(?, book) WHERE id = ?').run(name ?? null, book ?? null, id);
  res.json(db.prepare('SELECT * FROM knowledge_nodes WHERE id = ?').get(id));
});

router.delete('/knowledge/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM knowledge_nodes WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.get('/error-causes', (req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM error_causes ORDER BY sort_order ASC').all());
});

export default router;
