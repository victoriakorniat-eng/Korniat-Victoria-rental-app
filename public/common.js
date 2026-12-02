// Спільний код для всіх сторінок: запити до API, авторизація, картка товару, вибране
const API = '/api';

function getAuth() {
  return JSON.parse(localStorage.getItem('auth') || 'null');
}
function setAuth(data) {
  if (data) localStorage.setItem('auth', JSON.stringify(data));
  else localStorage.removeItem('auth');
}

async function api(path, options = {}) {
  const auth = getAuth();
  const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = 'Bearer ' + auth.token;
  const res = await fetch(API + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth) {
    // токен недійсний або прострочений: виходимо; на сторінці адміна — повертаємо на головну
    setAuth(null);
    if (location.pathname.endsWith('admin.html')) location.href = 'index.html';
  }
  if (!res.ok) throw new Error(data.error || 'Помилка сервера');
  return data;
}

// Сьогоднішня дата РРРР-ММ-ДД (щоб у календарі не можна було обрати минуле)
function todayString() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Створює елемент із текстом (textContent, а не innerHTML — захист від XSS)
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- Довідники (категорії, розміри, кольори, події) ----------
// Беремо з сервера, щоб списки були в одному місці (validators.js)
async function loadMeta() {
  return api('/items/meta');
}

// Додає варіанти в <select>, залишаючи перший (заголовний) пункт
function fillSelect(select, values) {
  values.forEach((v) => {
    const o = el('option', '', v);
    o.value = v;
    select.append(o);
  });
}

// ---------- Навігація у шапці (сторінки товару та вибраного) ----------
function renderNav(area) {
  const auth = getAuth();
  area.textContent = '';

  const catalog = el('a', 'link-btn', 'Каталог');
  catalog.href = 'index.html';
  area.append(catalog);

  if (!auth) {
    const login = el('a', 'link-btn', 'Увійти');
    login.href = 'index.html';
    area.append(login);
    return;
  }

  const fav = el('a', 'link-btn', 'Вибране');
  fav.href = 'favorites.html';
  area.append(fav);

  if (auth.user.role === 'admin') {
    const admin = el('a', 'link-btn', 'Адмін-панель');
    admin.href = 'admin.html';
    area.append(admin);
  }

  area.append(el('span', '', 'Привіт, ' + auth.user.name + ' '));
  const out = el('button', '', 'Вийти');
  out.onclick = () => {
    setAuth(null);
    location.reload();
  };
  area.append(out);
}

// ---------- Вибране ----------
// Множина id товарів, які є у вибраному поточного користувача (для гостя — порожня)
async function loadFavoriteIds() {
  if (!getAuth()) return new Set();
  try {
    const items = await api('/favorites');
    return new Set(items.map((i) => i.id));
  } catch {
    return new Set(); // напр. токен прострочений
  }
}

function setHeart(btn, isFav) {
  btn.textContent = isFav ? '♥' : '♡';
  btn.classList.toggle('active', isFav);
  btn.title = isFav ? 'Прибрати з вибраного' : 'Додати у вибране';
  btn.setAttribute('aria-label', btn.title);
}

// Додає або прибирає товар із вибраного; повертає новий стан (true — у вибраному)
async function toggleFavorite(itemId, favIds) {
  if (!getAuth()) {
    alert('Спочатку увійдіть в акаунт');
    return favIds.has(itemId);
  }
  try {
    if (favIds.has(itemId)) {
      await api('/favorites/' + itemId, { method: 'DELETE' });
      favIds.delete(itemId);
    } else {
      await api('/favorites/' + itemId, { method: 'POST' });
      favIds.add(itemId);
    }
  } catch (e) {
    alert(e.message);
  }
  return favIds.has(itemId);
}

// Кнопка-серце; onChange(isFav) викликається після зміни
function createHeart(itemId, favIds, onChange) {
  const btn = el('button', 'fav-btn');
  btn.type = 'button';
  setHeart(btn, favIds.has(itemId));
  btn.onclick = async () => {
    const isFav = await toggleFavorite(itemId, favIds);
    setHeart(btn, isFav);
    if (onChange) onChange(isFav);
  };
  return btn;
}

// ---------- Картка товару ----------
function itemSummary(item) {
  const parts = [item.designer, item.category, item.color, item.size && 'розмір ' + item.size];
  return parts.filter(Boolean).join(' · ');
}

// Мітки подій, для яких товар підходить (null, якщо подій немає)
function createTags(item) {
  if (!item.occasions || item.occasions.length === 0) return null;
  const box = el('p', 'tags');
  item.occasions.forEach((o) => box.append(el('span', 'tag', o)));
  return box;
}

// Спільна верхня частина картки: фото-посилання, серце, назва-посилання, дані, ціна.
// options.description — показати опис; options.onFavChange — реакція на зміну вибраного
function createItemCard(item, favIds, options = {}) {
  const card = el('div', 'card');
  const link = 'item.html?id=' + item.id;

  if (item.image_url) {
    const a = el('a', 'card-img-link');
    a.href = link;
    const img = el('img', 'card-img');
    img.src = item.image_url;
    img.alt = item.title;
    a.append(img);
    card.append(a);
  }
  card.append(createHeart(item.id, favIds, options.onFavChange));

  const title = el('h3');
  const titleLink = el('a', 'title-link', item.title);
  titleLink.href = link;
  title.append(titleLink);

  const info = el('p', 'muted', itemSummary(item));
  card.append(title, info);
  const tags = createTags(item);
  if (tags) card.append(tags);
  if (options.description) card.append(el('p', '', item.description || ''));
  card.append(el('p', '', `${item.price_per_day} грн/день, застава ${item.deposit} грн`));
  return card;
}

// ---------- Оренда ----------
// Створює оренду; повертає відповідь сервера або null, якщо користувач не увійшов / сталась помилка
async function rentItem(itemId, startDate, endDate) {
  if (!getAuth()) {
    alert('Спочатку увійдіть в акаунт');
    return null;
  }
  try {
    const r = await api('/rentals', {
      method: 'POST',
      body: JSON.stringify({ item_id: itemId, start_date: startDate, end_date: endDate }),
    });
    alert(`Оренду створено! Днів: ${r.days}, сума з заставою: ${r.total_price} грн`);
    return r;
  } catch (e) {
    alert(e.message);
    return null;
  }
}
