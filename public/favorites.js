const list = document.getElementById('fav-list');
const message = document.getElementById('fav-message');

renderNav(document.getElementById('auth-area'));

async function loadFavorites() {
  if (!getAuth()) {
    message.textContent = 'Увійдіть в акаунт на головній сторінці, щоб побачити вибране.';
    return;
  }
  let items;
  try {
    items = await api('/favorites');
  } catch (e) {
    message.textContent = e.message;
    return;
  }

  list.textContent = '';
  message.textContent = items.length === 0
    ? 'У вибраному поки порожньо. Натисніть ♡ на товарі, щоб додати його сюди.'
    : `Товарів у вибраному: ${items.length}`;

  // Усі товари тут у вибраному; після натискання на серце картка зникає зі списку
  const favIds = new Set(items.map((i) => i.id));
  items.forEach((item) => {
    const card = createItemCard(item, favIds, { onFavChange: () => loadFavorites() });
    list.append(card);
  });
}

loadFavorites();
