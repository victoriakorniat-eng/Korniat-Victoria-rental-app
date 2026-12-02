const box = document.getElementById('item-box');
const itemId = Number(new URLSearchParams(location.search).get('id'));
let favIds = new Set();

renderNav(document.getElementById('auth-area'));

function renderItem(item) {
  document.title = item.title + ' — оренда дизайнерського одягу';
  box.textContent = '';

  const wrap = el('div', 'item-detail');

  if (item.image_url) {
    const img = el('img', 'detail-img');
    img.src = item.image_url;
    img.alt = item.title;
    wrap.append(img);
  }

  const info = el('div', 'detail-info');
  info.append(el('h2', '', item.title));
  info.append(el('p', 'muted', itemSummary(item)));
  const tags = createTags(item);
  if (tags) info.append(tags);
  info.append(el('p', '', item.description || 'Опису поки немає'));
  info.append(el('p', 'price', `${item.price_per_day} грн/день`));
  info.append(el('p', 'muted', `Застава: ${item.deposit} грн`));

  const today = todayString();
  const start = el('input');
  start.type = 'date';
  start.min = today;
  const end = el('input');
  end.type = 'date';
  end.min = today;
  // дати, обрані в каталозі («Підбір за подією і датами»), переходять сюди
  const q = new URLSearchParams(location.search);
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('from') || '')) start.value = q.get('from');
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('to') || '')) end.value = q.get('to');

  const rentBtn = el('button', '', 'Орендувати');
  rentBtn.onclick = () => rentItem(item.id, start.value, end.value);

  const favBtn = el('button', 'fav-wide');
  favBtn.type = 'button';
  const label = () => {
    const isFav = favIds.has(item.id);
    favBtn.textContent = isFav ? '♥ У вибраному' : '♡ Додати у вибране';
    favBtn.classList.toggle('active', isFav);
  };
  label();
  favBtn.onclick = async () => {
    await toggleFavorite(item.id, favIds);
    label();
  };

  const dates = el('div', 'detail-dates');
  dates.append(el('label', 'muted', 'Початок'), start, el('label', 'muted', 'Кінець'), end);
  info.append(dates, rentBtn, favBtn);

  wrap.append(info);
  box.append(wrap);
}

async function loadSimilar() {
  let items;
  try {
    items = await api(`/items/${itemId}/similar`);
  } catch {
    return;
  }
  if (items.length === 0) return; // блок лишається прихованим

  const list = document.getElementById('similar');
  list.textContent = '';
  items.forEach((i) => list.append(createItemCard(i, favIds)));
  document.getElementById('similar-section').hidden = false;
}

async function init() {
  if (!Number.isInteger(itemId) || itemId < 1) {
    box.textContent = 'Товар не знайдено';
    return;
  }
  try {
    const item = await api('/items/' + itemId);
    favIds = await loadFavoriteIds();
    renderItem(item);
    loadSimilar();
  } catch (e) {
    box.textContent = e.message;
  }
}

init();
