import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtAmount, edgeBm, rowM2, buildQrItems, serializeExtras, parseExtras, oversize } from '../src/calc.js';

const ldtd = (o = {}) => ({ kind: 'ldtd', mat_name: 'ALDER', mat_code: '111', edge_name: 'ALDER hrana', edge_code: '222',
  quantity: 2, dim_a: 1000, dim_b: 500, edge_sides: 'AB', ...o });

test('fmtAmount sjednocuje 2,40 a 2.4', () => {
  assert.equal(fmtAmount('2,40'), '2.4 bm');
  assert.equal(fmtAmount('2.4'), '2.4 bm');
  assert.equal(fmtAmount('2 ks'), '2 ks');
  assert.equal(fmtAmount(''), '');
});

test('m² a bm hrany', () => {
  const r = ldtd();
  assert.equal(rowM2(r), 1);
  assert.equal(edgeBm(r), 3);
});

test('stejný materiál a hrana se sčítají do jednoho QR', () => {
  const q = buildQrItems({ rows: [ldtd(), ldtd({ dim_a: 500 })] });
  assert.equal(q.length, 2);
  assert.equal(q[0].amount, '1 × 1.5 m²');
  assert.equal(q[1].amount, '4.5 bm'.replace('4.5', String(+(3 + 2).toFixed(3))) );
});

test('parapety: jiná délka = samostatný QR, stejná se sčítá na kusy', () => {
  const p = (amount, quantity) => ({ kind: 'desky', mat_name: 'PARAPET', mat_code: '5917181', amount, quantity });
  const q = buildQrItems({ rows: [p('2', 5), p('1,2', 6), p('2.0', 1)] });
  assert.deepEqual(q.map(x => x.amount), ['6 × 2 bm', '6 × 1.2 bm']);
});

test('kusové položky u LDTD se sčítají podle kódu', () => {
  const ex = [{ name: 'Frézování rohového spoje', code: '9001', qty: 2 }, { name: 'Šikmý řez', code: '', qty: 1 }];
  const q = buildQrItems({ rows: [ldtd({ extras: ex }), ldtd({ extras: serializeExtras(ex) })] });
  const f = q.find(x => x.code === '9001');
  assert.equal(f.amount, '4 ks');
  assert.equal(q.filter(x => x.label === 'Šikmý řez').length, 0); // bez kódu není QR
});

test('serializace kusových položek', () => {
  assert.equal(serializeExtras([]), '');
  assert.deepEqual(parseExtras(serializeExtras([{ name: 'A', code: '1', qty: '3' }])), [{ name: 'A', code: '1', qty: 3 }]);
  assert.deepEqual(parseExtras('rozbité'), []);
});

test('kusové položky (rohový spoj) i u pracovních desek', () => {
  const order = { sheet_type: 'desky' };
  const rows = [{ kind: 'desky', quantity: 1, mat_code: '111', mat_name: 'PD', amount: '4,1', extras: JSON.stringify([{ name: 'ROHOVÝ SPOJ', code: '3856128', qty: 2 }]) }];
  const items = buildQrItems({ ...order, rows });
  assert.ok(items.some(i => i.code === '3856128' && i.amount === '2 ks'));
});

test('maximální rozměry desek', () => {
  const r = (mat_name, dim_a, dim_b) => ({ mat_name, dim_a, dim_b });
  assert.equal(oversize(r('BÍLA 19 8586', 2650, 1032), 'ldtd'), null);
  assert.equal(oversize(r('BÍLA 19 8586', 1032, 2650), 'ldtd'), null);
  assert.equal(oversize(r('BUK BAVARIA 381', 2650, 1032), 'ldtd'), null);
  assert.deepEqual(oversize(r('BUK BAVARIA 381', 1032, 2650), 'ldtd'), [2650, 1032, true]);
  assert.equal(oversize(r('ANTRACIT 164', 1032, 2650), 'ldtd'), null);
  assert.deepEqual(oversize(r('BÍLA 19 8586', 2651, 500), 'ldtd'), [2650, 1032]);
  assert.deepEqual(oversize(r('DŘEVOTŘÍSKA SUROVÁ 12 MM', 1100, 1100), 'osb'), [2650, 1032]);
  assert.equal(oversize(r('OSB/3 DESKA 12MM', 2500, 1250), 'osb'), null);
  assert.deepEqual(oversize(r('PŘEKLIŽKA VODĚVZDORNÁ', 2600, 100), 'osb'), [2500, 1250]);
  assert.equal(oversize(r('SOLOLIT 5 MM', 2750, 1220), 'osb'), null);
  assert.equal(oversize(r('OŘECH HDF', 1420, 2070), 'osb'), null);
  assert.deepEqual(oversize(r('OŘECH HDF', 2070, 1420), 'osb'), [1420, 2070, true]);
  assert.equal(oversize(r('BÍLA HDF', 2070, 1420), 'osb'), null);
  assert.deepEqual(oversize(r('AKULIT 3,2 MM', 2800, 100), 'osb'), [2750, 1220]);
  assert.equal(oversize(r('NĚCO JINÉHO', 9000, 9000), 'osb'), null);
});
