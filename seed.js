const bcrypt = require('bcryptjs');
const db = require('./db');
const { occasionsToDb } = require('./itemModel');

const adminHash = bcrypt.hashSync('admin123', 10)
db.prepare(
  "INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')"
).run('Адміністратор', 'admin@example.com', adminHash);

const count = db.prepare('SELECT COUNT(*) AS c FROM items').get().c;
if (count === 0) {
  const insert = db.prepare(
    'INSERT INTO items (title, designer, category, size, description, price_per_day, deposit, image_url, color, occasions) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const ev = (...list) => occasionsToDb(list);
  insert.run('Вечірня сукня «Аврора»', 'Atelier One', 'Сукні', 'M', 'Довга шовкова сукня для урочистих подій', 800, 3000, '', 'Червоний', ev('Випускний', 'Весілля', 'Вечірка'));
  insert.run('Піджак oversize', 'Studio Nord', 'Піджаки', 'S', 'Вовняний піджак вільного крою', 400, 1500, '', 'Чорний', ev('Корпоратив', 'Ділова зустріч'));
  insert.run('Коктейльна сукня «Іскра»', 'Atelier One', 'Сукні', 'S', 'Коротка сукня з паєтками', 600, 2000, '', 'Золотий', ev('Вечірка', 'Корпоратив', 'Фотосесія'));
  insert.run('Пальто класичне', 'Maison Lviv', 'Верхній одяг', 'L', 'Кашемірове пальто бежевого кольору', 700, 2500, '', 'Бежевий', ev('Фотосесія', 'Ділова зустріч'));
  insert.run('Шовкова блузка «Перлина»', 'Studio Nord', 'Блузки', 'M', 'Блузка з прямим кроєм і перлинними ґудзиками', 300, 1000, '', 'Білий', ev('Ділова зустріч', 'Корпоратив'));
  insert.run('Костюм «Лофт»', 'Maison Lviv', 'Костюми', 'M', 'Брючний костюм з легкої вовни', 900, 3500, '', 'Синій', ev('Ділова зустріч', 'Корпоратив', 'Весілля'));
  insert.run('Спідниця-плісе «Хвиля»', 'Atelier One', 'Спідниці', 'S', 'Довга спідниця-плісе', 350, 1200, '', 'Зелений', ev('Фотосесія', 'Вечірка'));
  insert.run('Комбінезон «Ніч»', 'Studio Nord', 'Комбінезони', 'L', 'Вечірній комбінезон із відкритою спиною', 650, 2200, '', 'Чорний', ev('Вечірка', 'Випускний'));
  insert.run('Клатч із кристалами', 'Maison Lviv', 'Аксесуари', 'XS', 'Вечірня сумочка-клатч', 200, 800, '', 'Сріблястий', ev('Весілля', 'Випускний', 'Вечірка'));
}

console.log('Тестові дані додано');