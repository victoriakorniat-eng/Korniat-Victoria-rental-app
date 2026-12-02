const express = require('express');
const db = require('../db');
const { auth } = require('../middleware/auth');
const { toApi } = require('../itemModel');

const router = express.Router();

// Усі маршрути вибраного потребують входу
router.use(auth);

// Ідентифікатор товару з адреси: лише ціле додатне число
function parseItemId(value) {
  return /^\d{1,9}$/.test(value) && Number(value) >= 1 ? Number(value) : null;
}

// GET /api/favorites — вибрані товари поточного користувача (нові першими)
router.get('/', (req, res) => {
  const items = db
    .prepare(
      `SELECT items.* FROM favorites
       JOIN items ON items.id = favorites.item_id
       WHERE favorites.user_id = ?
       ORDER BY favorites.added_at DESC, favorites.rowid DESC`
    )
    .all(req.user.id);
  res.json(items.map(toApi));
});

// POST /api/favorites/:itemId — додати товар у вибране (повторне додавання безпечне)
router.post('/:itemId', (req, res) => {
  const itemId = parseItemId(req.params.itemId);
  if (itemId === null) return res.status(400).json({ error: 'Некоректний ідентифікатор товару' });

  const item = db.prepare('SELECT id FROM items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'Товар не знайдено' });

  const result = db
    .prepare('INSERT OR IGNORE INTO favorites (user_id, item_id) VALUES (?, ?)')
    .run(req.user.id, itemId);
  // 201 — додано вперше, 200 — уже було у вибраному
  res.status(result.changes > 0 ? 201 : 200).json({ ok: true });
});

// DELETE /api/favorites/:itemId — прибрати товар із вибраного
router.delete('/:itemId', (req, res) => {
  const itemId = parseItemId(req.params.itemId);
  if (itemId === null) return res.status(400).json({ error: 'Некоректний ідентифікатор товару' });

  const result = db
    .prepare('DELETE FROM favorites WHERE user_id = ? AND item_id = ?')
    .run(req.user.id, itemId);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Цього товару немає у вибраному' });
  }
  res.json({ ok: true });
});

module.exports = router;
