const express = require('express');
const db = require('../db');
const { auth, adminOnly } = require('../middleware/auth');
const {
  validateItem, validateRentalDates, CATEGORIES, SIZES, COLORS, OCCASIONS,
} = require('../validators');
const { toApi, occasionsToDb } = require('../itemModel');

const router = express.Router();

// Беремо параметр лише якщо це непорожній рядок (захист від ?category=a&category=b)
const str = (v) => (typeof v === 'string' && v !== '' ? v : null);

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

// Ціле число 1...1 000 000 з рядка запиту; fallback, якщо параметра немає; null, якщо некоректний
function positiveInt(value, fallback) {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= 1 && n <= 1000000 ? n : null;
}

// GET /api/items/meta — довідники для фільтрів і форм
router.get('/meta', (req, res) => {
  res.json({ categories: CATEGORIES, sizes: SIZES, colors: COLORS, occasions: OCCASIONS });
});

// Варіанти сортування (значення — готові фрагменти ORDER BY, зі списку, не від клієнта)
const SORTS = {
  newest: 'id DESC',
  price_asc: 'price_per_day ASC, id DESC',
  price_desc: 'price_per_day DESC, id DESC',
  color: "CASE WHEN color IS NULL OR color = '' THEN 1 ELSE 0 END, color ASC, id DESC",
};

// GET /api/items?search=сукня&category=Сукні&size=M&color=Чорний&designer=...&max_price=700
//     &sort=color&occasion=Весілля&available_from=2026-12-20&available_to=2026-12-22&page=1&limit=12
router.get('/', (req, res) => {
  const category = str(req.query.category);
  const size = str(req.query.size);
  const designer = str(req.query.designer);
  const color = str(req.query.color);
  const occasion = str(req.query.occasion);
  const from = str(req.query.available_from);
  const to = str(req.query.available_to);
  const sort = str(req.query.sort) || 'newest';
  const search = str(req.query.search);
  const { max_price } = req.query;

  const page = positiveInt(req.query.page, 1);
  const limit = positiveInt(req.query.limit, DEFAULT_LIMIT);
  if (page === null || limit === null || limit > MAX_LIMIT) {
    return res.status(400).json({
      error: `page і limit мають бути цілими числами від 1; limit не більше ${MAX_LIMIT}`,
    });
  }
  if (search && search.length > 100) {
    return res.status(400).json({ error: 'Пошуковий запит не довший за 100 символів' });
  }

  if (!SORTS[sort]) return res.status(400).json({ error: 'Невідомий спосіб сортування' });
  if (occasion && !OCCASIONS.includes(occasion)) {
    return res.status(400).json({ error: 'Невідома подія' });
  }
  // «Вільні на мої дати»: потрібні обидві дати, правила ті самі, що й для оренди
  if (from || to) {
    if (!from || !to) {
      return res.status(400).json({ error: 'Вкажіть обидві дати: available_from і available_to' });
    }
    const dateError = validateRentalDates(from, to);
    if (dateError) return res.status(400).json({ error: dateError });
  }

  let where = ' WHERE 1=1';
  const params = [];
  if (category) { where += ' AND category = ?'; params.push(category); }
  if (size) { where += ' AND size = ?'; params.push(size); }
  if (designer) { where += ' AND designer = ?'; params.push(designer); }
  if (color) { where += ' AND color = ?'; params.push(color); }
  if (occasion) { where += ' AND occasions LIKE ?'; params.push(`%,${occasion},%`); }
  if (from && to) {
    // виключаємо товари, у яких є нескасована оренда, що перетинається з обраним періодом
    where +=
      " AND NOT EXISTS (SELECT 1 FROM rentals r WHERE r.item_id = items.id" +
      " AND r.status != 'cancelled' AND r.start_date <= ? AND r.end_date >= ?)";
    params.push(to, from);
  }
  if (max_price !== undefined && max_price !== '') {
    const n = Number(max_price);
    if (!Number.isFinite(n)) {
      return res.status(400).json({ error: 'max_price має бути числом' });
    }
    where += ' AND price_per_day <= ?';
    params.push(n);
  }
  if (search) {
    // екрануємо \ % _ , щоб вони шукались як звичайні символи
    const pattern = '%' + search.trim().toLowerCase().replace(/[\\%_]/g, '\\$&') + '%';
    where +=
      " AND (lower_u(title) LIKE ? ESCAPE '\\' OR lower_u(designer) LIKE ? ESCAPE '\\')";
    params.push(pattern, pattern);
  }

  const total = db.prepare('SELECT COUNT(*) AS c FROM items' + where).get(...params).c;
  const items = db
    .prepare('SELECT * FROM items' + where + ' ORDER BY ' + SORTS[sort] + ' LIMIT ? OFFSET ?')
    .all(...params, limit, (page - 1) * limit)
    .map(toApi);

  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
});

// GET /api/items/:id
router.get('/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Товар не знайдено' });
  res.json(toApi(item));
});

// Кількість схожих товарів у відповіді
const SIMILAR_LIMIT = 4;

// GET /api/items/:id/similar
// Схожі товари: та сама категорія (3 бали), той самий дизайнер (2), той самий розмір (1);
// при однакових балах першими йдуть товари з найближчою ціною за день
router.get('/:id/similar', (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!item) return res.status(404).json({ error: 'Товар не знайдено' });

  const category = item.category || null;
  const designer = item.designer || null; // NULL ніколи не дорівнює іншому значенню
  const size = item.size || null;

  const rows = db
    .prepare(
      `SELECT *,
         (CASE WHEN category = ? THEN 3 ELSE 0 END
        + CASE WHEN designer = ? THEN 2 ELSE 0 END
        + CASE WHEN size = ? THEN 1 ELSE 0 END) AS score
       FROM items
       WHERE id <> ? AND (category = ? OR designer = ?)
       ORDER BY score DESC, ABS(price_per_day - ?) ASC, id DESC
       LIMIT ?`
    )
    .all(category, designer, size, item.id, category, designer, item.price_per_day, SIMILAR_LIMIT);

  res.json(rows.map(({ score, ...rest }) => toApi(rest)));
});

// POST /api/items  (тільки адмін)
router.post('/', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  const error = validateItem(b);
  if (error) return res.status(400).json({ error });

  const result = db
    .prepare(
      'INSERT INTO items (title, designer, category, size, description, price_per_day, deposit, image_url, color, occasions) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(b.title.trim(), b.designer || '', b.category, b.size, b.description || '', b.price_per_day, b.deposit ?? 0, b.image_url || '', b.color || '', occasionsToDb(b.occasions));
  res.status(201).json({ id: result.lastInsertRowid });
});

// PUT /api/items/:id  (тільки адмін)
router.put('/:id', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  const error = validateItem(b);
  if (error) return res.status(400).json({ error });

  const result = db
    .prepare(
      'UPDATE items SET title=?, designer=?, category=?, size=?, description=?, price_per_day=?, deposit=?, image_url=?, color=?, occasions=? WHERE id=?'
    )
    .run(b.title.trim(), b.designer || '', b.category, b.size, b.description || '', b.price_per_day, b.deposit ?? 0, b.image_url || '', b.color || '', occasionsToDb(b.occasions), req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Товар не знайдено' });
  res.json({ ok: true });
});

// DELETE /api/items/:id  (тільки адмін)
router.delete('/:id', auth, adminOnly, (req, res) => {
  const used = db
    .prepare('SELECT COUNT(*) AS c FROM rentals WHERE item_id = ?')
    .get(req.params.id).c;
  if (used > 0) {
    return res.status(409).json({ error: 'Не можна видалити товар, який має оренди' });
  }
  const result = db.prepare('DELETE FROM items WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Товар не знайдено' });
  res.json({ ok: true });
});

module.exports = router;