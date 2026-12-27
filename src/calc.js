/**
 * calc.js – čistá logika bez závislostí na Reactu (testovatelná v Node)
 * výpočty m² / bm a slučování QR kódů pro pokladnu
 */

export const SHEET_LABELS = {
  ldtd:  'LDTD s ABS hranou',
  osb:   'OSB / DTD / HDF',
  desky: 'Pracovní desky & parapety',
  kusy:  'Celé kusy',
};

export const kindOf = (r, order = {}) => r.kind || order.sheet_type || 'ldtd';

/** Množství u desek: číslo → metry ("2,40" = "2.4" = "2.4 bm"), jinak text tak jak je */
export function fmtAmount(v) {
  const t = String(v || '').trim().replace(',', '.');
  if (!t) return '';
  return /^[0-9]*\.?[0-9]+$/.test(t) ? `${+t} bm` : t;
}

export function edgeBm(r) {
  const ks = r.quantity || 0, a = r.dim_a || 0, b = r.dim_b || 0, s = r.edge_sides || '';
  let bm = 0;
  if (s.includes('A')) bm += a * ks;
  if (s.includes('B')) bm += b * ks;
  if (s.includes('C')) bm += a * ks;
  if (s.includes('D')) bm += b * ks;
  return bm / 1000;
}

export const rowM2 = r => (r.dim_a && r.dim_b) ? (r.dim_a * r.dim_b * (r.quantity || 0)) / 1_000_000 : 0;

/** Kusové položky u řádku (frézování rohového spoje, vykroužení pantů, šikmý řez…) */
export function parseExtras(ex) {
  if (Array.isArray(ex)) return ex;
  try { const v = JSON.parse(ex || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
export function serializeExtras(ex) {
  if (typeof ex === 'string') return ex;
  const list = (ex || []).filter(e => e && (e.name || e.code))
    .map(e => ({ name: e.name || '', code: e.code || '', qty: parseInt(e.qty) || 1 }));
  return list.length ? JSON.stringify(list) : '';
}
export const extrasOf = r => parseExtras(r.extras).filter(e => e.name || e.code);

/**
 * Položky QR kódů pro pokladnu:
 *  – plošný materiál (m²) se sčítá do jednoho QR podle kódu,
 *  – ABS hrany (bm) se sčítají do jednoho QR podle kódu,
 *  – výrobky na bm: stejný výrobek + stejná délka = jeden QR (součet kusů), jiná délka = vlastní QR,
 *  – kusové položky se sčítají podle kódu.
 */
export function buildQrItems(order) {
  const rows = (order.rows || []).filter(r => r.mat_name || r.mat_code);
  const map = new Map();
  const add = (key, init, fn) => {
    const cur = map.get(key) || init;
    fn(cur);
    map.set(key, cur);
  };
  rows.forEach(r => {
    const kind = kindOf(r, order);
    const ks = r.quantity || 1;
    if (r.mat_code) {
      if (kind === 'kusy') {
        add(r.mat_code, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'kusy', _ks: 0 }, c => { c._ks += ks; });
      } else if (kind === 'desky') {
        const len = fmtAmount(r.amount);
        if (len) {
          add(`${r.mat_code}|${len}`, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'desky', _len: len, _ks: 0 }, c => { c._ks += ks; });
        } else {
          add(`${r.mat_code}|ks`, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'kusy', _ks: 0 }, c => { c._ks += ks; });
        }
      } else {
        add(r.mat_code, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'ldtd', _m2: 0 }, c => { c._m2 += rowM2(r); });
      }
    }
    if (kind === 'ldtd' || kind === 'osb' || kind === 'desky') {
      extrasOf(r).forEach(e => {
        if (!e.code) return;
        add(`${e.code}|ks`, { code: e.code, label: e.name || e.code, _type: 'kusy', _ks: 0 }, c => { c._ks += (parseInt(e.qty) || 1); });
      });
    }
    if (kind === 'ldtd' && r.edge_code) {
      add(r.edge_code, { code: r.edge_code, label: r.edge_name || r.edge_code, _type: 'hrana', _bm: 0 }, c => { c._bm += edgeBm(r); });
    }
  });

  return [...map.values()].map(item => {
    let amount;
    if (item._type === 'kusy') amount = `${item._ks} ks`;
    else if (item._type === 'desky') amount = `${item._ks} × ${item._len}`;
    else if (item._type === 'hrana') amount = item._bm > 0 ? `${+item._bm.toFixed(3)} bm` : '—';
    else amount = item._m2 > 0 ? `1 × ${+item._m2.toFixed(3)} m²` : '—';
    return { code: item.code, label: item.label, amount, _type: item._type };
  });
}

/** Maximální rozměr desky [délka, šířka] v mm podle materiálu; null = bez omezení */
export function maxBoard(name, kind) {
  if (kind !== 'ldtd' && kind !== 'osb') return null;
  const n = String(name || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!n || n.includes('PRACOVNI DESKA') ) return null;
  if (/OSB|PREKLIZK/.test(n)) return [2500, 1250];
  // HDF v dekoru: léta jdou po 1420 mm, díl s dekorem dřeva se nesmí otočit (A = po létech)
            if (/HDF/.test(n) || (n.includes('SOLOLIT') && n.includes('DEKOR')))
                return /BILA|SEDA|CERNA/.test(n) ? [2070, 1420] : [1420, 2070, true];
  if (/SOLOLIT|AKULIT/.test(n)) return [2750, 1220];
  // dekorové LDTD: hlídají se léta (A max. 2650, B max. 1032); jednobarevné a surové lze otočit
            if (kind === 'ldtd' || /DREVOTRISK|DTD/.test(n)) {
                const free = /BILA|SEDA|CERNA|ANTRACIT|CASHMERE|LATTE|MUSSEL|ALL?UMINIUM|SUROV/.test(n);
                return free || !(kind === 'ldtd' || /LDTD|LAMINO/.test(n)) ? [2650, 1032] : [2650, 1032, true];
            }
  return null;
}

/** Vrátí maximum, pokud je díl větší než deska (lze i otočit), jinak null */
export function oversize(row, kind) {
  const max = maxBoard(row.mat_name, kind);
  const a = parseFloat(row.dim_a) || 0, b = parseFloat(row.dim_b) || 0;
  return max && (max[2] ? (a > max[0] || b > max[1]) : (Math.max(a, b) > max[0] || Math.min(a, b) > max[1])) ? max : null;
}
