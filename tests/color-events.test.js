const request = require('supertest');
const { setup, validItem, auth, futureDate } = require('./helpers');

let ctx;
let redDress; // червона сукня для весілля
let blackJacket; // чорний піджак для корпоративу
let beigeCoat; // бежеве пальто без подій і без кольору в іншому товарі

beforeAll(async () => {
  ctx = await setup();
  const create = async (b) =>
    (await request(ctx.app).post('/api/items').set(auth(ctx.adminToken)).send({ ...validItem, ...b })).body.id;
  redDress = await create({ title: 'Червона', color: 'Червоний', occasions: ['Весілля', 'Випускний'], price_per_day: 900 });
  blackJacket = await create({ title: 'Чорний піджак', category: 'Піджаки', color: 'Чорний', occasions: ['Корпоратив'], price_per_day: 300 });
  beigeCoat = await create({ title: 'Бежеве пальто', category: 'Верхній одяг', color: 'Бежевий', price_per_day: 600 });
});

const list = (query) => request(ctx.app).get('/api/items' + query);
const titles = (res) => res.body.items.map((i) => i.title);

describe('Довідники та нові категорії', () => {
  test('[ФВ-20] GET /api/items/meta повертає категорії, розміри, кольори й події', async () => {
    const res = await request(ctx.app).get('/api/items/meta');
    expect(res.status).toBe(200);
    expect(res.body.categories).toEqual(expect.arrayContaining(['Сукні', 'Блузки', 'Аксесуари']));
    expect(res.body.sizes).toContain('XL');
    expect(res.body.colors).toContain('Чорний');
    expect(res.body.occasions).toContain('Весілля');
  });

  test('[ФВ-20] нова категорія та розмір XL приймаються', async () => {
    const res = await request(ctx.app)
      .post('/api/items')
      .set(auth(ctx.adminToken))
      .send({ ...validItem, category: 'Аксесуари', size: 'XL' });
    expect(res.status).toBe(201);
  });

  test('[ФВ-20] невідомий колір або подія -> 400', async () => {
    const a = await request(ctx.app).post('/api/items').set(auth(ctx.adminToken)).send({ ...validItem, color: 'Прозорий' });
    expect(a.status).toBe(400);
    const b = await request(ctx.app).post('/api/items').set(auth(ctx.adminToken)).send({ ...validItem, occasions: ['Похорон'] });
    expect(b.status).toBe(400);
    const c = await request(ctx.app).post('/api/items').set(auth(ctx.adminToken)).send({ ...validItem, occasions: 'Весілля' });
    expect(c.status).toBe(400);
  });

  test('[ФВ-20] колір і події повертаються у відповіді; без них — порожні значення', async () => {
    const res = await request(ctx.app).get('/api/items/' + redDress);
    expect(res.body.color).toBe('Червоний');
    expect(res.body.occasions).toEqual(['Весілля', 'Випускний']);
    const old = await request(ctx.app).get('/api/items/' + ctx.itemId);
    expect(old.body.color).toBe('');
    expect(old.body.occasions).toEqual([]);
  });

  test('[ФВ-20] PUT оновлює колір і події', async () => {
    const res = await request(ctx.app)
      .put('/api/items/' + beigeCoat)
      .set(auth(ctx.adminToken))
      .send({ ...validItem, title: 'Бежеве пальто', category: 'Верхній одяг', color: 'Бежевий', occasions: ['Фотосесія'], price_per_day: 600 });
    expect(res.status).toBe(200);
    const got = await request(ctx.app).get('/api/items/' + beigeCoat);
    expect(got.body.occasions).toEqual(['Фотосесія']);
  });
});

describe('Фільтр і сортування за кольором', () => {
  test('[ФВ-20] фільтр color', async () => {
    const res = await list('?color=' + encodeURIComponent('Чорний'));
    expect(titles(res)).toEqual(['Чорний піджак']);
  });

  test('[ФВ-20] sort=color: за алфавітом, товари без кольору в кінці', async () => {
    const res = await list('?sort=color&limit=100');
    const colors = res.body.items.map((i) => i.color);
    const filled = colors.filter(Boolean);
    expect(filled).toEqual([...filled].sort((a, b) => a.localeCompare(b, 'uk')));
    expect(colors.slice(colors.length - colors.filter((c) => !c).length).every((c) => c === '')).toBe(true);
  });

  test('[ФВ-20] sort=price_asc / price_desc', async () => {
    const asc = (await list('?sort=price_asc&limit=100')).body.items.map((i) => i.price_per_day);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = (await list('?sort=price_desc&limit=100')).body.items.map((i) => i.price_per_day);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
  });

  test('[ФВ-20] невідоме сортування -> 400', async () => {
    expect((await list('?sort=drop')).status).toBe(400);
  });
});

describe('Підбір за подією і датами', () => {
  test('[ФВ-21] фільтр occasion', async () => {
    const res = await list('?occasion=' + encodeURIComponent('Весілля'));
    expect(titles(res)).toEqual(['Червона']);
  });

  test('[ФВ-21] невідома подія -> 400', async () => {
    expect((await list('?occasion=' + encodeURIComponent('Похорон'))).status).toBe(400);
  });

  test('[ФВ-21] лише одна дата або некоректні дати -> 400', async () => {
    expect((await list('?available_from=' + futureDate(5))).status).toBe(400);
    expect((await list(`?available_from=${futureDate(9)}&available_to=${futureDate(5)}`)).status).toBe(400);
    expect((await list('?available_from=abc&available_to=def')).status).toBe(400);
  });

  test('[ФВ-21] заброньований товар зникає з підбору на зайняті дати, на інші дати лишається', async () => {
    const rent = await request(ctx.app)
      .post('/api/rentals')
      .set(auth(ctx.clientToken))
      .send({ item_id: redDress, start_date: futureDate(10), end_date: futureDate(12) });
    expect(rent.status).toBe(201);

    const busy = await list(`?available_from=${futureDate(11)}&available_to=${futureDate(13)}`);
    expect(titles(busy)).not.toContain('Червона');
    expect(titles(busy)).toContain('Чорний піджак');

    const free = await list(`?available_from=${futureDate(13)}&available_to=${futureDate(14)}`);
    expect(titles(free)).toContain('Червона');
  });

  test('[ФВ-21] подія + дати разом; скасована оренда звільняє дати', async () => {
    const q = `?occasion=${encodeURIComponent('Весілля')}&available_from=${futureDate(10)}&available_to=${futureDate(10)}`;
    expect((await list(q)).body.total).toBe(0);

    const mine = await request(ctx.app).get('/api/rentals/my').set(auth(ctx.clientToken));
    const rentalId = mine.body.find((r) => r.item_id === redDress || r.title === 'Червона').id;
    await request(ctx.app).patch(`/api/rentals/${rentalId}/cancel`).set(auth(ctx.clientToken));

    expect(titles(await list(q))).toEqual(['Червона']);
  });

  test('[ФВ-21] вибране та схожі товари теж повертають масив подій', async () => {
    await request(ctx.app).post('/api/favorites/' + redDress).set(auth(ctx.clientToken));
    const fav = await request(ctx.app).get('/api/favorites').set(auth(ctx.clientToken));
    expect(fav.body[0].occasions).toEqual(['Весілля', 'Випускний']);
    const sim = await request(ctx.app).get(`/api/items/${redDress}/similar`);
    expect(Array.isArray(sim.body[0].occasions)).toBe(true);
  });
});
