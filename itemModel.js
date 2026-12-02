// Перетворення між рядком у БД і JSON для клієнта.
// Події зберігаються як ",Весілля,Випускний," (коми з обох боків — для простого пошуку LIKE),
// а клієнт отримує і надсилає масив.
function toApi(row) {
  if (!row) return row;
  return {
    ...row,
    color: row.color || '',
    occasions: (row.occasions || '').split(',').filter(Boolean),
  };
}

function occasionsToDb(list) {
  return Array.isArray(list) && list.length ? ',' + [...new Set(list)].join(',') + ',' : '';
}

module.exports = { toApi, occasionsToDb };
