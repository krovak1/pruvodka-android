/**
 * print.js – generování PDF průvodky identické PC verzi (včetně QR kódů)
 * QR kódy generovány přes toqr (offline, bez CDN)
 */
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getSetting } from './db';
import { toQR } from 'toqr';

const SHEET_LABELS = {
  ldtd:  'LDTD s ABS hranou',
  osb:   'OSB / DTD / HDF',
  desky: 'Pracovní desky & parapety',
  kusy:  'Celé kusy',
};

const RED = '#E3000B';

/** Převede toQR matici na inline SVG string */
function qrSvg(code, px = 80) {
  let matrix;
  try {
    matrix = toQR(String(code));
  } catch (e) {
    return `<div style="width:${px}px;height:${px}px;border:1px solid #ccc;display:flex;align-items:center;justify-content:center;font-size:8px;color:#999">QR</div>`;
  }
  const size = Math.round(Math.sqrt(matrix.length));
  const cell = px / size;
  let rects = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r * size + c]) {
        rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="#000"/>`;
      }
    }
  }
  return `<svg width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" xmlns="http://www.w3.org/2000/svg" style="display:block">
    <rect width="${px}" height="${px}" fill="#fff"/>
    ${rects}
  </svg>`;
}

export function buildOrderHtml(order, company) {
  const now = new Date();
  const dateStr = now.toLocaleDateString('cs-CZ');
  const timeStr = now.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

  const kindOf = r => r.kind || order.sheet_type || 'ldtd';
  const rows = (order.rows || []).filter(r => r.mat_name || r.mat_code);
  const kinds = ['ldtd', 'osb', 'desky', 'kusy'].filter(k => rows.some(r => kindOf(r) === k));
  const title = kinds.length > 1 ? 'Kombinovaná průvodka' : (SHEET_LABELS[kinds[0] || order.sheet_type] || '');
  const anyLDTD = kinds.includes('ldtd');

  /* množství u desek: číslo → metry, jinak text tak jak je */
  const fmtAmount = (v) => {
    const t = String(v || '').trim().replace(',', '.');
    if (!t) return '';
    return /^[0-9]*\.?[0-9]+$/.test(t) ? `${+t} bm` : t;
  };

  const edgeBm = (r) => {
    const ks = r.quantity || 0, a = r.dim_a || 0, b = r.dim_b || 0, s = r.edge_sides || '';
    let bm = 0;
    if (s.includes('A')) bm += a * ks;
    if (s.includes('B')) bm += b * ks;
    if (s.includes('C')) bm += a * ks;
    if (s.includes('D')) bm += b * ks;
    return bm / 1000;
  };
  const rowM2 = r => (r.dim_a && r.dim_b) ? (r.dim_a * r.dim_b * (r.quantity || 0)) / 1_000_000 : 0;

  const edgeDiagram = (sides) => `
    <div style="position:relative;width:34px;height:22px;display:inline-block;vertical-align:middle;margin-right:4px">
      <div style="position:absolute;top:0;left:4px;right:4px;height:3px;background:${sides.includes('C')?RED:'#ddd'}"></div>
      <div style="position:absolute;bottom:0;left:4px;right:4px;height:3px;background:${sides.includes('A')?RED:'#ddd'}"></div>
      <div style="position:absolute;top:3px;bottom:3px;left:0;width:3px;background:${sides.includes('D')?RED:'#ddd'}"></div>
      <div style="position:absolute;top:3px;bottom:3px;right:0;width:3px;background:${sides.includes('B')?RED:'#ddd'}"></div>
      <div style="position:absolute;top:3px;bottom:3px;left:3px;right:3px;background:#eee"></div>
    </div>`;

  const matCell = r => `<td><div style="font-weight:600">${r.mat_name || ''}</div>${r.mat_code ? `<div style="font-size:12px;color:#888">Kód: ${r.mat_code}</div>` : ''}</td>`;
  const bgOf = idx => idx % 2 === 0 ? '#fff' : '#fafafa';

  /* ── sekce tabulek podle druhu ── */
  const sections = kinds.map(kind => {
    const kr = rows.filter(r => kindOf(r) === kind);
    let head = '', body = '', foot = '';
    let ks = 0, m2 = 0, bm = 0;

    if (kind === 'desky') {
      head = `<tr style="background:${RED};color:#fff"><th style="text-align:left">Výrobek</th><th style="width:169px">Ks × délka (bm)</th><th style="text-align:left;width:208px">Poznámka</th></tr>`;
      body = kr.map((r, i) => `
        <tr style="background:${bgOf(i)}">${matCell(r)}
          <td style="text-align:center;font-weight:bold">${fmtAmount(r.amount) ? `${r.quantity || 1} × ${fmtAmount(r.amount)}` : `${r.quantity || 1} ks`}</td>
          <td>${r.note || ''}</td></tr>`).join('');
    } else if (kind === 'kusy') {
      head = `<tr style="background:${RED};color:#fff"><th style="width:52px">Ks</th><th style="text-align:left">Materiál</th></tr>`;
      body = kr.map((r, i) => { ks += r.quantity || 0; return `
        <tr style="background:${bgOf(i)}"><td style="text-align:center;font-weight:bold">${r.quantity || 0}</td>${matCell(r)}</tr>`; }).join('');
      foot = `<tr style="background:#f0f0f0;font-weight:bold;border-top:2px solid ${RED}"><td style="text-align:center">${ks} ks</td><td>CELKEM</td></tr>`;
    } else {
      const edge = kind === 'ldtd';
      head = `<tr style="background:${RED};color:#fff"><th style="width:39px">Ks</th><th style="text-align:left">Materiál</th>
        <th style="width:68px">Délka<br>(mm)</th><th style="width:68px">Šířka<br>(mm)</th><th style="width:57px">m²</th>
        ${edge ? '<th style="text-align:left">ABS Hrana</th><th style="width:78px">Olepení</th><th style="width:57px">BM</th>' : ''}</tr>`;
      body = kr.map((r, i) => {
        const q = r.quantity || 0, a = r.dim_a || 0, b = r.dim_b || 0;
        const rm2 = rowM2(r), rbm = edge ? edgeBm(r) : 0, sides = r.edge_sides || '';
        ks += q; m2 += rm2; bm += rbm;
        return `<tr style="background:${bgOf(i)}">
          <td style="text-align:center;font-weight:bold">${q}</td>${matCell(r)}
          <td style="text-align:center">${a || ''}</td><td style="text-align:center">${b || ''}</td>
          <td style="text-align:center">${rm2 > 0 ? rm2.toFixed(3) : ''}</td>
          ${edge ? `<td><div style="font-weight:500;font-size:14px">${r.edge_name || ''}</div>${r.edge_code ? `<div style="font-size:11px;color:#888">Kód: ${r.edge_code}</div>` : ''}</td>
          <td style="text-align:center">${edgeDiagram(sides)}<div style="font-size:12px;color:#555">${sides.split('').join(' ')}</div></td>
          <td style="text-align:center">${rbm > 0 ? rbm.toFixed(3) : ''}</td>` : ''}</tr>`;
      }).join('');
      foot = `<tr style="background:#f0f0f0;font-weight:bold;border-top:2px solid ${RED}">
        <td style="text-align:center">${ks}</td><td>CELKEM</td><td></td><td></td>
        <td style="text-align:center;white-space:nowrap">${m2.toFixed(3)} m²</td>
        ${edge ? `<td></td><td></td><td style="text-align:center;white-space:nowrap">${bm.toFixed(3)} bm</td>` : ''}</tr>`;
    }
    return `<div class="section-title">${kinds.length > 1 ? SHEET_LABELS[kind] + ' – ' : ''}Objednané položky:</div>
      <table><thead>${head}</thead><tbody>${body}${foot}</tbody></table>`;
  }).join('');

  /* ── QR kódy pro pokladnu ── */
  const qrMap = new Map();
  const add = (key, init, fn) => {
    const cur = qrMap.get(key) || init;
    fn(cur);
    qrMap.set(key, cur);
  };
  rows.forEach(r => {
    const kind = kindOf(r);
    const ks = r.quantity || 1;
    if (r.mat_code) {
      if (kind === 'kusy') {
        add(r.mat_code, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'kusy', _ks: 0 }, c => { c._ks += ks; });
      } else if (kind === 'desky') {
        const len = fmtAmount(r.amount);
        if (len) {
          // Stejný výrobek + stejná délka = jeden QR (součet kusů); jiná délka = vlastní QR
          add(`${r.mat_code}|${len}`, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'desky', _len: len, _ks: 0 }, c => { c._ks += ks; });
        } else {
          // Bez délky (služby, lišty na kusy) = počet kusů
          add(`${r.mat_code}|ks`, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'kusy', _ks: 0 }, c => { c._ks += ks; });
        }
      } else {
        add(r.mat_code, { code: r.mat_code, label: r.mat_name || r.mat_code, _type: 'ldtd', _m2: 0 }, c => { c._m2 += rowM2(r); });
      }
    }
    if (kind === 'ldtd' && r.edge_code) {
      add(r.edge_code, { code: r.edge_code, label: r.edge_name || r.edge_code, _type: 'hrana', _bm: 0 }, c => { c._bm += edgeBm(r); });
    }
  });

  const qrItems = [];
  for (const item of qrMap.values()) {
    let amount;
    if (item._type === 'kusy') amount = `${item._ks} ks`;
    else if (item._type === 'desky') amount = `${item._ks} × ${item._len}`;
    else if (item._type === 'hrana') amount = item._bm > 0 ? `${item._bm.toFixed(3)} bm` : '—';
    else amount = item._m2 > 0 ? `1 × ${+item._m2.toFixed(3)} m²` : '—';
    qrItems.push({ code: item.code, label: item.label, amount, _type: item._type });
  }

  /* QR boxy — 2 vedle sebe, identicky jako PC verze */
  const qrBoxes = qrItems.map(item => {
    // Label prefix dle typu: "Material:" nebo "ABS Hrana:"
    const prefix = item._type === 'hrana' ? 'ABS Hrana' : 'Material';
    return `
    <div class="qr-box">
      <div class="qr-svg">${qrSvg(item.code, 104)}</div>
      <div class="qr-info">
        <div class="qr-label"><strong>${prefix}:</strong> ${item.label || item.code}</div>
        <div class="qr-code-txt">Kód: ${item.code}</div>
        <div class="qr-amount">${item.amount}</div>
      </div>
    </div>`;
  }).join('');

  const qrSection = qrItems.length > 0 ? `
    <div class="qr-header">PRO POKLADNU – NASKENUJTE QR KÓDY</div>
    <div class="qr-grid">${qrBoxes}</div>` : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: Helvetica, Arial, sans-serif; font-size:15px; color:#282828; padding:0; }
  h1 { font-size:27px; font-weight:bold; text-align:center; margin-bottom:4px; }
  h2 { font-size:18px; color:${RED}; text-align:center; margin-bottom:6px; }
  .divider { border:none; border-top:2px solid ${RED}; margin:6px 0 10px; }
  .info-row { font-size:14px; color:#555; margin-bottom:3px; }
  .profi-badge { border:1px solid #FF6F00; color:#FF6F00; font-weight:bold; font-size:12px; padding:1px 5px; border-radius:3px; margin-left:6px; }
  .flags { font-size:14px; color:#333; margin:3px 0; }
  table { width:100%; border-collapse:collapse; margin-top:6px; font-size:14px; }
  th, td { padding:7px 7px; border-bottom:1px solid #e8e8e8; }
  th { font-size:12px; text-align:center; }
  td { vertical-align:middle; }
  tbody tr { page-break-inside: avoid; }
  thead { display: table-header-group; }
  .section-title { font-size:16px; font-weight:bold; margin:10px 0 4px; }
  .qr-header { background:${RED}; color:#fff; font-size:18px; font-weight:bold; text-align:center; padding:6px; margin-top:14px; border-radius:3px; }
  .qr-grid { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; }
  .qr-box { display:flex; align-items:center; gap:10px; border:1px solid #ccc; border-radius:4px; padding:10px 12px; background:#fafafa; width:calc(50% - 4px); }
  .qr-svg { flex-shrink:0; }
  .qr-info { flex:1; min-width:0; }
  .qr-label { font-size:14px; font-weight:bold; color:#282828; margin-bottom:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
  .qr-code-txt { font-size:16px; color:#000; font-weight:bold; margin-bottom:5px; }
  .qr-amount { font-size:18px; font-weight:bold; color:${RED}; }
  .footer-line { border-top:1px solid #ccc; padding-top:4px; font-size:12px; color:#888; display:flex; justify-content:space-between; margin-top:14px; }
  @page { margin: 6mm; }
</style>
</head>
<body>

<h1>PRUVODKA ZBOZI</h1>
<h2>${title}</h2>
<hr class="divider">

<div style="display:flex;justify-content:space-between;align-items:flex-start">
  <div>
    <div class="info-row"><strong>Datum:</strong> ${dateStr} &nbsp; <strong>Čas:</strong> ${timeStr}</div>
    <div class="info-row"><strong>Číslo:</strong> ${order.order_number || '—'}</div>
    ${order.customer ? `<div class="info-row"><strong>Zákazník:</strong> ${order.customer}${order.is_profi ? '<span class="profi-badge">PROFI</span>' : ''}</div>` : ''}
  </div>
  <div style="font-size:19px;font-weight:bold;color:${RED}">${company}</div>
</div>

${sections}

${qrSection}

<div class="footer-line">
  <span>Vygenerováno: ${dateStr} v ${timeStr}</span>
  <span>Podpis: ___________________________</span>
</div>

</body>
</html>`;
}

export async function printToPdf(order) {
  const company = await getSetting('company_name', 'HORNBACH');
  const html = buildOrderHtml(order, company);
  const { uri } = await Print.printToFileAsync({ html, base64: false, width: 595, height: 842 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `Průvodka ${order.order_number}`,
      UTI: 'com.adobe.pdf',
    });
  } else {
    await Print.printAsync({ uri });
  }
}

export async function printDirect(order) {
  const company = await getSetting('company_name', 'HORNBACH');
  const html = buildOrderHtml(order, company);
  await Print.printAsync({ html });
}
