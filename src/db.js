import { parseExtras, serializeExtras } from './calc';
import * as SQLite from 'expo-sqlite';
import DEFAULT_DB from './defaultDatabase.json';

let _db = null;

export async function getDb() {
  if (_db) return _db;
  _db = await SQLite.openDatabaseAsync('pruvodka.db');
  await initDb(_db);
  return _db;
}

async function initDb(db) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS abs_edges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL,
      customer TEXT DEFAULT '',
      is_profi INTEGER DEFAULT 0,
      note TEXT DEFAULT '',
      sheet_type TEXT DEFAULT 'ldtd',
      charge_cuts INTEGER DEFAULT 0,
      charge_gluing INTEGER DEFAULT 0,
      status TEXT DEFAULT 'open',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      row_index INTEGER DEFAULT 0,
      mat_name TEXT DEFAULT '',
      mat_code TEXT DEFAULT '',
      edge_name TEXT DEFAULT '',
      edge_code TEXT DEFAULT '',
      quantity INTEGER DEFAULT 1,
      dim_a INTEGER DEFAULT 0,
      dim_b INTEGER DEFAULT 0,
      edge_sides TEXT DEFAULT '',
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  // Migrace: přidej sloupce pokud chybí (pro existující DB)
  try { await db.execAsync('ALTER TABLE orders ADD COLUMN sheet_type TEXT DEFAULT "ldtd"'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE orders ADD COLUMN charge_cuts INTEGER DEFAULT 0'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE orders ADD COLUMN charge_gluing INTEGER DEFAULT 0'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE orders ADD COLUMN is_profi INTEGER DEFAULT 0'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE order_rows ADD COLUMN amount TEXT DEFAULT ""'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE order_rows ADD COLUMN note TEXT DEFAULT ""'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE order_rows ADD COLUMN kind TEXT DEFAULT ""'); } catch(e) {}
  try { await db.execAsync('ALTER TABLE order_rows ADD COLUMN extras TEXT DEFAULT ""'); } catch(e) {}
  for (const t of ['materials', 'abs_edges', 'products']) {
    try { await db.execAsync(`ALTER TABLE ${t} ADD COLUMN pos INTEGER`); } catch(e) {}
    try { await db.execAsync(`UPDATE ${t} SET pos = id WHERE pos IS NULL`); } catch(e) {}
  }

  // Výchozí databáze (z PC verze) při prvním spuštění / prázdné databázi
  try {
    const m = await db.getFirstAsync('SELECT COUNT(*) AS c FROM materials');
    const e = await db.getFirstAsync('SELECT COUNT(*) AS c FROM abs_edges');
    const p = await db.getFirstAsync('SELECT COUNT(*) AS c FROM products');
    if (m.c === 0 && e.c === 0 && p.c === 0) await seedDefaults(db);
  } catch (err) {}
  try { await db.execAsync('CREATE TABLE IF NOT EXISTS order_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, row_index INTEGER DEFAULT 0, mat_name TEXT DEFAULT "", mat_code TEXT DEFAULT "", edge_name TEXT DEFAULT "", edge_code TEXT DEFAULT "", quantity INTEGER DEFAULT 1, dim_a INTEGER DEFAULT 0, dim_b INTEGER DEFAULT 0, edge_sides TEXT DEFAULT "", FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE)'); } catch(e) {}
}

// ---- SEARCH ALL (autocomplete) ----
export async function searchMaterials(search = '', limit = 40) {
  const db = await getDb();
  const like = `%${search}%`;
  return db.getAllAsync(
    'SELECT id, name, code FROM materials WHERE name LIKE ? OR code LIKE ? ORDER BY pos, id LIMIT ?',
    [like, like, limit]
  );
}

/** Výrobky (pracovní desky, parapety, zástěny, lišty) – tabulka products jako v PC verzi */
export async function searchProducts(search = '', limit = 60) {
  const db = await getDb();
  const like = `%${search}%`;
  return db.getAllAsync(
    'SELECT id, name, code FROM products WHERE name LIKE ? OR code LIKE ? ORDER BY pos, id LIMIT ?',
    [like, like, limit]
  );
}

export async function searchEdges(search = '', limit = 40) {
  const db = await getDb();
  const like = `%${search}%`;
  return db.getAllAsync(
    'SELECT id, name, code FROM abs_edges WHERE name LIKE ? OR code LIKE ? ORDER BY pos, id LIMIT ?',
    [like, like, limit]
  );
}

/** Najde hranu podle dekoru materiálu – extrahuje klíčová slova z názvu materiálu */
export async function searchEdgeByDecor(matName = '') {
  if (!matName) return null;
  const db = await getDb();
  // Zkus celý název, pak první dvě slova, pak první slovo
  const words = matName.trim().split(/\s+/);
  const queries = [
    matName,
    words.slice(0, 2).join(' '),
    words[0],
  ].filter((v, i, a) => a.indexOf(v) === i); // deduplicate

  for (const q of queries) {
    if (!q || q.length < 3) continue;
    const like = `%${q}%`;
    const rows = await db.getAllAsync(
      'SELECT id, name, code FROM abs_edges WHERE name LIKE ? ORDER BY name LIMIT 1',
      [like]
    );
    if (rows.length > 0) return rows[0];
  }
  return null;
}

export async function searchAll(search = '') {
  const db = await getDb();
  const like = `%${search}%`;
  const materials = await db.getAllAsync(
    "SELECT id, name, code, 'material' as item_type FROM materials WHERE name LIKE ? OR code LIKE ? ORDER BY name LIMIT 50",
    [like, like]
  );
  const edges = await db.getAllAsync(
    "SELECT id, name, code, 'abs_edge' as item_type FROM abs_edges WHERE name LIKE ? OR code LIKE ? ORDER BY name LIMIT 30",
    [like, like]
  );
  const prods = await db.getAllAsync(
    "SELECT id, name, code, 'product' as item_type FROM products WHERE name LIKE ? OR code LIKE ? ORDER BY name LIMIT 50",
    [like, like]
  );
  return { materials, edges, products: prods };
}

// ---- ORDERS ----
export async function getOrders() {
  const db = await getDb();
  return db.getAllAsync(`
    SELECT o.*,
      (SELECT COUNT(*) FROM order_rows r WHERE r.order_id = o.id) AS row_count,
      (SELECT group_concat(DISTINCT COALESCE(NULLIF(r.kind, ''), o.sheet_type)) FROM order_rows r WHERE r.order_id = o.id) AS kinds,
      (SELECT ROUND(SUM(r.dim_a * r.dim_b * r.quantity) / 1000000.0, 2) FROM order_rows r
        WHERE r.order_id = o.id AND COALESCE(NULLIF(r.kind, ''), o.sheet_type) IN ('ldtd', 'osb')) AS m2
    FROM orders o ORDER BY o.created_at DESC, o.id DESC`);
}

/** Zkopíruje průvodku (včetně řádků) pod novým číslem */
export async function duplicateOrder(id) {
  const db = await getDb();
  const o = await getOrder(id);
  if (!o) return null;
  const number = await getNextOrderNumber();
  const newId = await saveOrder({
    order_number: number, customer: o.customer, is_profi: o.is_profi,
    sheet_type: o.sheet_type, charge_cuts: 0, charge_gluing: 0, status: 'open',
  });
  await saveOrderRows(newId, o.rows);
  return newId;
}

export async function getOrder(id) {
  const db = await getDb();
  const order = await db.getFirstAsync('SELECT * FROM orders WHERE id = ?', id);
  if (!order) return null;
  order.rows = await db.getAllAsync(
    'SELECT * FROM order_rows WHERE order_id = ? ORDER BY row_index',
    id
  );
  return order;
}

export async function saveOrder(order) {
  const db = await getDb();
  if (order.id) {
    await db.runAsync(
      'UPDATE orders SET order_number=?, customer=?, is_profi=?, note=?, sheet_type=?, charge_cuts=?, charge_gluing=?, status=? WHERE id=?',
      order.order_number,
      order.customer || '',
      order.is_profi ? 1 : 0,
      order.note || '',
      order.sheet_type || 'ldtd',
      order.charge_cuts ? 1 : 0,
      order.charge_gluing ? 1 : 0,
      order.status || 'open',
      order.id
    );
    return order.id;
  }
  const result = await db.runAsync(
    'INSERT INTO orders (order_number, customer, is_profi, note, sheet_type, charge_cuts, charge_gluing, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    order.order_number,
    order.customer || '',
    order.is_profi ? 1 : 0,
    order.note || '',
    order.sheet_type || 'ldtd',
    order.charge_cuts ? 1 : 0,
    order.charge_gluing ? 1 : 0,
    order.status || 'open'
  );
  return result.lastInsertRowId;
}

export { parseExtras, serializeExtras };

export async function saveOrderRows(orderId, rows) {
  const db = await getDb();
  await db.runAsync('DELETE FROM order_rows WHERE order_id = ?', orderId);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    await db.runAsync(
      'INSERT INTO order_rows (order_id, row_index, mat_name, mat_code, edge_name, edge_code, quantity, dim_a, dim_b, edge_sides, amount, note, kind, extras) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      orderId,
      i,
      r.mat_name || '',
      r.mat_code || '',
      r.edge_name || '',
      r.edge_code || '',
      r.quantity || 1,
      r.dim_a || 0,
      r.dim_b || 0,
      r.edge_sides || '',
      r.amount || '',
      r.note || '',
      r.kind || '',
      serializeExtras(r.extras)
    );
  }
}

export async function deleteOrder(id) {
  const db = await getDb();
  await db.runAsync('DELETE FROM orders WHERE id = ?', id);
}

export async function getNextOrderNumber() {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT order_number FROM orders ORDER BY id DESC LIMIT 1');
  if (!row) return 'PRU-0001';
  const match = row.order_number.match(/(\d+)$/);
  if (!match) return 'PRU-0001';
  const next = parseInt(match[1]) + 1;
  return `PRU-${String(next).padStart(4, '0')}`;
}

// ---- SETTINGS ----
export async function getSetting(key, defaultValue = null) {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT value FROM settings WHERE key = ?', key);
  return row ? row.value : defaultValue;
}

export async function setSetting(key, value) {
  const db = await getDb();
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, String(value));
}

// ---- EXPORT / IMPORT ----
export async function exportAll() {
  const db = await getDb();
  const materialsRows = await db.getAllAsync('SELECT * FROM materials ORDER BY pos, id');
  const edgesRows = await db.getAllAsync('SELECT * FROM abs_edges ORDER BY pos, id');
  const productsRows = await db.getAllAsync('SELECT * FROM products ORDER BY pos, id');
  const orders = await db.getAllAsync('SELECT * FROM orders');
  const orderRows = await db.getAllAsync('SELECT * FROM order_rows ORDER BY order_id, row_index');

  const materials = {};
  materialsRows.forEach(r => { materials[r.name] = r.code; });
  const absEdges = {};
  edgesRows.forEach(r => { absEdges[r.name] = r.code; });
  const products = {};
  productsRows.forEach(r => { products[r.name] = r.code; });

  return {
    materials,
    absEdges,
    products,
    orders,
    orderRows,
    exportedAt: new Date().toISOString(),
    version: 'android-2.0',
  };
}

export async function importAll(data) {
  const db = await getDb();

  if (data.materials && typeof data.materials === 'object' && !Array.isArray(data.materials)) {
    await db.execAsync('DELETE FROM materials');
    for (const [name, code] of Object.entries(data.materials)) {
      await db.runAsync('INSERT OR IGNORE INTO materials (name, code) VALUES (?, ?)', name, String(code));
    }
  }
  if (data.absEdges && typeof data.absEdges === 'object' && !Array.isArray(data.absEdges)) {
    await db.execAsync('DELETE FROM abs_edges');
    for (const [name, code] of Object.entries(data.absEdges)) {
      await db.runAsync('INSERT OR IGNORE INTO abs_edges (name, code) VALUES (?, ?)', name, String(code));
    }
  }
  if (data.products && typeof data.products === 'object' && !Array.isArray(data.products)) {
    await db.execAsync('DELETE FROM products');
    for (const [name, code] of Object.entries(data.products)) {
      await db.runAsync('INSERT OR IGNORE INTO products (name, code) VALUES (?, ?)', name, String(code));
    }
  }

  for (const t of ['materials', 'abs_edges', 'products']) {
    await db.execAsync(`UPDATE ${t} SET pos = id`);
  }

  if (data.orders && Array.isArray(data.orders)) {
    await db.execAsync('DELETE FROM order_rows; DELETE FROM orders;');
    for (const o of data.orders) {
      await db.runAsync(
        'INSERT INTO orders (id, order_number, customer, is_profi, note, sheet_type, charge_cuts, charge_gluing, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        o.id, o.order_number, o.customer || '', o.is_profi || 0, o.note || '',
        o.sheet_type || 'ldtd', o.charge_cuts || 0, o.charge_gluing || 0,
        o.status || 'open', o.created_at
      );
    }
    const rows = data.orderRows || data.order_items || [];
    for (const r of rows) {
      await db.runAsync(
        'INSERT INTO order_rows (id, order_id, row_index, mat_name, mat_code, edge_name, edge_code, quantity, dim_a, dim_b, edge_sides, amount, note, kind, extras) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        r.id, r.order_id, r.row_index || 0,
        r.mat_name || r.name || '', r.mat_code || r.code || '',
        r.edge_name || '', r.edge_code || '',
        r.quantity || 1, r.dim_a || 0, r.dim_b || 0, r.edge_sides || '',
        r.amount || '', r.note || '', r.kind || '', serializeExtras(r.extras)
      );
    }
  }
}

export async function getDbStats() {
  const db = await getDb();
  const materials = await db.getFirstAsync('SELECT COUNT(*) as cnt FROM materials');
  const edges = await db.getFirstAsync('SELECT COUNT(*) as cnt FROM abs_edges');
  const products = await db.getFirstAsync('SELECT COUNT(*) as cnt FROM products');
  const orders = await db.getFirstAsync('SELECT COUNT(*) as cnt FROM orders');
  return {
    materials: materials.cnt,
    absEdges: edges.cnt,
    products: products.cnt,
    orders: orders.cnt,
  };
}


// ---- EDITOR ZDROJŮ DAT (materiály / ABS hrany / výrobky) ----
const SOURCE_TABLES = ['materials', 'abs_edges', 'products'];
const tbl = t => { if (!SOURCE_TABLES.includes(t)) throw new Error('Neplatná tabulka'); return t; };

export async function listSource(table, search = '') {
  const db = await getDb();
  const like = `%${search}%`;
  return db.getAllAsync(
    `SELECT id, name, code FROM ${tbl(table)} WHERE name LIKE ? OR code LIKE ? ORDER BY pos, id`,
    [like, like]
  );
}

export async function addSourceItem(table, name, code) {
  const db = await getDb();
  const row = await db.getFirstAsync(`SELECT COALESCE(MAX(pos), 0) + 1 AS p FROM ${tbl(table)}`);
  await db.runAsync(
    `INSERT OR REPLACE INTO ${tbl(table)} (name, code, pos) VALUES (?, ?, ?)`,
    name.trim(), String(code).trim(), row.p
  );
}

export async function updateSourceItem(table, id, name, code) {
  const db = await getDb();
  await db.runAsync(
    `UPDATE ${tbl(table)} SET name = ?, code = ? WHERE id = ?`,
    name.trim(), String(code).trim(), id
  );
}

export async function deleteSourceItem(table, id) {
  const db = await getDb();
  await db.runAsync(`DELETE FROM ${tbl(table)} WHERE id = ?`, id);
}

/** Posun položky nahoru (-1) / dolů (+1) v pořadí (pořadí = pořadí v nabídce a v exportu) */
export async function moveSourceItem(table, id, dir) {
  const db = await getDb();
  const all = await db.getAllAsync(`SELECT id FROM ${tbl(table)} ORDER BY pos, id`);
  const i = all.findIndex(r => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  for (let k = 0; k < all.length; k++) {
    await db.runAsync(`UPDATE ${tbl(table)} SET pos = ? WHERE id = ?`, k + 1, all[k].id);
  }
}

export async function sortSourceAZ(table) {
  const db = await getDb();
  const all = await db.getAllAsync(`SELECT id, name FROM ${tbl(table)}`);
  all.sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  for (let k = 0; k < all.length; k++) {
    await db.runAsync(`UPDATE ${tbl(table)} SET pos = ? WHERE id = ?`, k + 1, all[k].id);
  }
}


// ---- VÝCHOZÍ DATABÁZE (přibalená v aplikaci) ----
async function seedDefaults(db) {
  const sets = [
    ['materials', DEFAULT_DB.materials],
    ['abs_edges', DEFAULT_DB.absEdges],
    ['products', DEFAULT_DB.products],
  ];
  for (const [table, obj] of sets) {
    let pos = 1;
    for (const [name, code] of Object.entries(obj || {})) {
      await db.runAsync(
        `INSERT OR IGNORE INTO ${table} (name, code, pos) VALUES (?, ?, ?)`,
        name, String(code), pos++
      );
    }
  }
}

/** Obnoví materiály, hrany a produkty na výchozí hodnoty (průvodky zůstanou) */
export async function resetToDefaults() {
  const db = await getDb();
  await db.execAsync('DELETE FROM materials; DELETE FROM abs_edges; DELETE FROM products;');
  await seedDefaults(db);
}
