const request = require('supertest');
const { setup, validItem, auth } = require('./helpers');

let ctx;
beforeAll(async () => {
  ctx = await setup();
});

const createItem = async (overrides = {}) => {
  const res = await request(ctx.app)
    .post('/api/items')
    .set(auth(ctx.adminToken))
    .send({ ...validItem, ...overrides });
  return res.body.id;
};

describe('Вибране', () => {
  test('[ФВ-18] без токена -> 401 для всіх маршрутів', async () => {
    expect((await request(ctx.app).get('/api/favorites')).status).toBe(401);
    expect((await request(ctx.app).post(`/api/favorites/${ctx.itemId}`)).status).toBe(401);
    expect((await request(ctx.app).delete(`/api/favorites/${ctx.itemId}`)).status).toBe(401);
  });

  test('[ФВ-18] спочатку вибране порожнє', async () => {
    const res = await request(ctx.app).get('/api/favorites').set(auth(ctx.clientToken));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('[ФВ-18] додавання: 201, повторне додавання: 200 без дубліката', async () => {
    const first = await request(ctx.app)
      .post(`/api/favorites/${ctx.itemId}`)
      .set(auth(ctx.clientToken));
    expect(first.status).toBe(201);

    const again = await request(ctx.app)
      .post(`/api/favorites/${ctx.itemId}`)
      .set(auth(ctx.clientToken));
    expect(again.status).toBe(200);

    const list = await request(ctx.app).get('/api/favorites').set(auth(ctx.clientToken));
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(ctx.itemId);
    expect(list.body[0].title).toBe(validItem.title);
  });

  test('[ФВ-18] вибране окреме для кожного користувача', async () => {
    const res = await request(ctx.app).get('/api/favorites').set(auth(ctx.client2Token));
    expect(res.body).toEqual([]);
  });

  test('[ФВ-18] неіснуючий товар -> 404, некоректний id -> 400', async () => {
    const notFound = await request(ctx.app).post('/api/favorites/99999').set(auth(ctx.clientToken));
    expect(notFound.status).toBe(404);
    const bad = await request(ctx.app).post('/api/favorites/abc').set(auth(ctx.clientToken));
    expect(bad.status).toBe(400);
    const badDel = await request(ctx.app).delete('/api/favorites/0').set(auth(ctx.clientToken));
    expect(badDel.status).toBe(400);
  });

  test('[ФВ-18] нові товари у вибраному показуються першими', async () => {
    const second = await createItem({ title: 'Друга сукня' });
    await request(ctx.app).post(`/api/favorites/${second}`).set(auth(ctx.clientToken));
    const list = await request(ctx.app).get('/api/favorites').set(auth(ctx.clientToken));
    expect(list.body.map((i) => i.id)).toEqual([second, ctx.itemId]);
  });

  test('[ФВ-18] видалення з вибраного: 200, повторне: 404', async () => {
    const del = await request(ctx.app)
      .delete(`/api/favorites/${ctx.itemId}`)
      .set(auth(ctx.clientToken));
    expect(del.status).toBe(200);
    const again = await request(ctx.app)
      .delete(`/api/favorites/${ctx.itemId}`)
      .set(auth(ctx.clientToken));
    expect(again.status).toBe(404);
  });

  test('[ФВ-09] видалення товару адміністратором прибирає його з вибраного', async () => {
    const id = await createItem({ title: 'Тимчасовий товар' });
    await request(ctx.app).post(`/api/favorites/${id}`).set(auth(ctx.client2Token));

    const del = await request(ctx.app).delete(`/api/items/${id}`).set(auth(ctx.adminToken));
    expect(del.status).toBe(200);

    const list = await request(ctx.app).get('/api/favorites').set(auth(ctx.client2Token));
    expect(list.body).toEqual([]);
  });
});

describe('Схожі товари', () => {
  let a, b, e;
  beforeAll(async () => {
    a = await createItem({ title: 'A', designer: 'Atelier', category: 'Сукні', size: 'M', price_per_day: 500 });
    b = await createItem({ title: 'B', designer: 'Atelier', category: 'Сукні', size: 'S', price_per_day: 520 });
    await createItem({ title: 'C', designer: 'Other', category: 'Сукні', size: 'M', price_per_day: 900 });
    await createItem({ title: 'D', designer: 'Atelier', category: 'Піджаки', size: 'M', price_per_day: 500 });
    e = await createItem({ title: 'E', designer: 'Solo', category: 'Верхній одяг', size: 'L', price_per_day: 500 });
  });

  const similar = (id) => request(ctx.app).get(`/api/items/${id}/similar`);

  test('[ФВ-19] неіснуючий товар -> 404', async () => {
    expect((await similar(99999)).status).toBe(404);
  });

  test('[ФВ-19] не містить сам товар, першим іде найбільш схожий', async () => {
    const res = await similar(a);
    expect(res.status).toBe(200);
    expect(res.body.map((i) => i.id)).not.toContain(a);
    expect(res.body[0].id).toBe(b); // та сама категорія і дизайнер
  });

  test('[ФВ-19] товари інших категорій і дизайнерів не потрапляють у список', async () => {
    const res = await similar(a);
    const ids = res.body.map((i) => i.id);
    expect(ids).not.toContain(e);
    // кожен схожий товар збігається з a за категорією або дизайнером
    res.body.forEach((i) => {
      expect(i.category === 'Сукні' || i.designer === 'Atelier').toBe(true);
    });
  });

  test('[ФВ-19] у відповіді немає службового поля score', async () => {
    const res = await similar(a);
    expect(res.body[0]).not.toHaveProperty('score');
    expect(res.body[0]).toHaveProperty('title');
  });

  test('[ФВ-19] товар без схожих -> порожній масив', async () => {
    const res = await similar(e);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('[ФВ-19] не більше 4 товарів', async () => {
    for (let i = 0; i < 6; i++) {
      await createItem({ title: `Сукня ${i}`, designer: `D${i}`, category: 'Сукні' });
    }
    const res = await similar(a);
    expect(res.body).toHaveLength(4);
  });
});
