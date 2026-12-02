const STATUS_LABELS = {
  created: 'Створена',
  confirmed: 'Підтверджена',
  issued: 'Видана',
  returned: 'Повернена',
  cancelled: 'Скасована',
};

function renderAuthArea() {
  const area = document.getElementById('auth-area');
  const forms = document.getElementById('auth-forms');
  const mySection = document.getElementById('my-rentals-section');
  const auth = getAuth();
  area.textContent = '';
  if (auth) {
    const span = document.createElement('span');
    span.textContent = 'Привіт, ' + auth.user.name + ' ';
    const out = document.createElement('button');
    out.textContent = 'Вийти';
    out.onclick = () => { setAuth(null); renderAuthArea(); loadCatalog(currentPage); };
    const fav = document.createElement('a');
    fav.href = 'favorites.html';
    fav.textContent = 'Вибране';
    fav.className = 'link-btn';
    area.append(fav);
    if (auth.user.role === 'admin') {
      const link = document.createElement('a');
      link.href = 'admin.html';
      link.textContent = 'Адмін-панель';
      link.className = 'link-btn';
      area.append(link);
    }
    area.append(span, out);
    forms.hidden = true;
    mySection.hidden = false;
    loadMyRentals();
  } else {
    forms.hidden = false;
    mySection.hidden = true;
  }
}

document.getElementById('btn-login').onclick = async () => {
  const msg = document.getElementById('auth-message');
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      }),
    });
    setAuth(data);
    msg.textContent = '';
    renderAuthArea();
    loadCatalog(currentPage);
  } catch (e) {
    msg.textContent = e.message;
  }
};

document.getElementById('btn-register').onclick = async () => {
  const msg = document.getElementById('auth-message');
  try {
    await api('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('name').value,
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      }),
    });
    msg.textContent = 'Реєстрація успішна, тепер увійдіть';
  } catch (e) {
    msg.textContent = e.message;
  }
};

const PAGE_SIZE = 8;
let currentPage = 1;

function renderPagination(data) {
  const box = document.getElementById('pagination');
  box.textContent = '';
  if (data.pages <= 1) return;

  const prev = document.createElement('button');
  prev.textContent = '← Назад';
  prev.disabled = data.page <= 1;
  prev.onclick = () => loadCatalog(data.page - 1);

  const info = document.createElement('span');
  info.textContent = ` Сторінка ${data.page} з ${data.pages} (знайдено: ${data.total}) `;

  const next = document.createElement('button');
  next.textContent = 'Далі →';
  next.disabled = data.page >= data.pages;
  next.onclick = () => loadCatalog(data.page + 1);

  box.append(prev, info, next);
}

async function loadCatalog(page = 1) {
  currentPage = page;
  const params = new URLSearchParams();
  const search = document.getElementById('f-search').value.trim();
  const category = document.getElementById('f-category').value;
  const size = document.getElementById('f-size').value;
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  if (size) params.set('size', size);
  const color = document.getElementById('f-color').value;
  const occasion = document.getElementById('f-occasion').value;
  const from = document.getElementById('f-from').value;
  const to = document.getElementById('f-to').value;
  if (color) params.set('color', color);
  if (occasion) params.set('occasion', occasion);
  if (from && to) {
    params.set('available_from', from);
    params.set('available_to', to);
  } else if (from || to) {
    document.getElementById('catalog').textContent = 'Оберіть обидві дати: початок і кінець';
    document.getElementById('pagination').textContent = '';
    return;
  }
  params.set('sort', document.getElementById('f-sort').value);
  params.set('page', page);
  params.set('limit', PAGE_SIZE);

  const box = document.getElementById('catalog');
  let data;
  try {
    data = await api('/items?' + params.toString());
  } catch (e) {
    box.textContent = e.message;
    return;
  }

  box.textContent = '';
  renderPagination(data);
  if (data.items.length === 0) {
    box.textContent = 'Нічого не знайдено';
    return;
  }

  const today = todayString();
  const favIds = await loadFavoriteIds();

  // обрані в підборі дати передаємо на сторінку товару
  const datesQuery = from && to ? `&from=${from}&to=${to}` : '';

  data.items.forEach((item) => {
    // фото, серце, назва-посилання, дані й ціна — спільна картка з common.js
    const card = createItemCard(item, favIds, { description: true });

    const start = document.createElement('input');
    start.type = 'date';
    start.min = today;
    start.value = from;
    const end = document.createElement('input');
    end.type = 'date';
    end.min = today;
    end.value = to;

    const btn = document.createElement('button');
    btn.textContent = 'Орендувати';
    btn.onclick = async () => {
      const r = await rentItem(item.id, start.value, end.value);
      if (r) loadMyRentals();
    };

    card.querySelectorAll('a[href^="item.html"]').forEach((a) => { a.href += datesQuery; });
    card.append(start, end, btn);
    box.append(card);
  });
}

async function cancelRental(id) {
  if (!confirm('Скасувати цю оренду?')) return;
  try {
    await api(`/rentals/${id}/cancel`, { method: 'PATCH' });
    loadMyRentals();
  } catch (e) {
    alert(e.message);
  }
}

async function loadMyRentals() {
  const box = document.getElementById('my-rentals');
  box.textContent = '';
  try {
    const rentals = await api('/rentals/my');
    if (rentals.length === 0) {
      box.textContent = 'Оренд поки немає';
      return;
    }
    rentals.forEach((r) => {
      const div = document.createElement('div');
      div.className = 'rental';

      const text = document.createElement('span');
      text.textContent =
        `${r.title}: ${r.start_date} — ${r.end_date}, ${r.total_price} грн, ` +
        `статус: ${STATUS_LABELS[r.status] || r.status} `;
      div.append(text);

      // Скасувати можна лише до видачі
      if (r.status === 'created' || r.status === 'confirmed') {
        const btn = document.createElement('button');
        btn.textContent = 'Скасувати';
        btn.className = 'danger';
        btn.onclick = () => cancelRental(r.id);
        div.append(btn);
      }
      box.append(div);
    });
  } catch (e) {
    box.textContent = e.message;
  }
}

document.getElementById('btn-filter').onclick = () => loadCatalog(1);

document.getElementById('btn-reset').onclick = () => {
  document.getElementById('f-search').value = '';
  document.getElementById('f-category').value = '';
  document.getElementById('f-size').value = '';
  ['f-color', 'f-occasion', 'f-from', 'f-to'].forEach((id) => { document.getElementById(id).value = ''; });
  document.getElementById('f-sort').value = 'newest';
  loadCatalog(1);
};

document.getElementById('f-search').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadCatalog(1);
});

async function init() {
  renderAuthArea();
  try {
    const meta = await loadMeta();
    fillSelect(document.getElementById('f-category'), meta.categories);
    fillSelect(document.getElementById('f-size'), meta.sizes);
    fillSelect(document.getElementById('f-color'), meta.colors);
    fillSelect(document.getElementById('f-occasion'), meta.occasions);
    const t = todayString();
    document.getElementById('f-from').min = t;
    document.getElementById('f-to').min = t;
  } catch (e) {
    document.getElementById('catalog').textContent = e.message;
    return;
  }
  loadCatalog();
}
init();