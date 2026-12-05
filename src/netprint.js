/**
 * netprint.js – přímý tisk PDF na síťovou tiskárnu uloženou v Nastavení
 *  - IPP  (port 631):  HTTP POST application/ipp, Print-Job s application/pdf
 *  - RAW  (port 9100): PDF přímo do TCP socketu (tiskárna musí umět PDF)
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import TcpSocket from 'react-native-tcp-socket';
import { getSetting } from './db';
import { buildOrderHtml, printDirect } from './print';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function b64ToBytes(b64) {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map(k => (i + k < clean.length ? B64.indexOf(clean[i + k]) : 0));
    const v = (n[0] << 18) | (n[1] << 12) | (n[2] << 6) | n[3];
    if (o < out.length) out[o++] = (v >> 16) & 255;
    if (o < out.length) out[o++] = (v >> 8) & 255;
    if (o < out.length) out[o++] = v & 255;
  }
  return out;
}

function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    const v = (a << 16) | ((b || 0) << 8) | (c || 0);
    s += B64[(v >> 18) & 63] + B64[(v >> 12) & 63];
    s += i + 1 < bytes.length ? B64[(v >> 6) & 63] : '=';
    s += i + 2 < bytes.length ? B64[v & 63] : '=';
  }
  return s;
}

const enc = str => Array.from(unescape(encodeURIComponent(str))).map(ch => ch.charCodeAt(0));

function ippAttr(tag, name, value) {
  const n = enc(name), v = enc(value);
  return [tag, (n.length >> 8) & 255, n.length & 255, ...n, (v.length >> 8) & 255, v.length & 255, ...v];
}

function ippHeader(ip, port, path) {
  return new Uint8Array([
    0x01, 0x01,             // IPP 1.1
    0x00, 0x02,             // Print-Job
    0x00, 0x00, 0x00, 0x01, // request-id
    0x01,                   // operation-attributes-tag
    ...ippAttr(0x47, 'attributes-charset', 'utf-8'),
    ...ippAttr(0x48, 'attributes-natural-language', 'en'),
    ...ippAttr(0x45, 'printer-uri', `ipp://${ip}:${port}${path}`),
    ...ippAttr(0x42, 'requesting-user-name', 'pruvodka'),
    ...ippAttr(0x42, 'job-name', 'Pruvodka zbozi'),
    ...ippAttr(0x49, 'document-format', 'application/pdf'),
    0x03,                   // end-of-attributes-tag
  ]);
}

async function printViaIpp(ip, port, pdfBytes, path = '/ipp/print') {
  const head = ippHeader(ip, port, path);
  const all = new Uint8Array(head.length + pdfBytes.length);
  all.set(head, 0);
  all.set(pdfBytes, head.length);
  const urlPath = path;
  const path_ = FileSystem.cacheDirectory + 'ipp-job.bin';
  await FileSystem.writeAsStringAsync(path_, bytesToB64(all), { encoding: FileSystem.EncodingType.Base64 });
  const res = await FileSystem.uploadAsync(`http://${ip}:${port}${urlPath}`, path_, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': 'application/ipp' },
  });
  if (res.status !== 200) throw new Error(`Tiskárna odpověděla HTTP ${res.status}`);
  const status = ((res.body.charCodeAt(2) & 255) << 8) | (res.body.charCodeAt(3) & 255);
  if (status > 0x00ff) throw new Error(`IPP chyba 0x${status.toString(16)}`);
}

function printViaRaw(ip, port, pdfB64) {
  return new Promise((resolve, reject) => {
    const sock = TcpSocket.createConnection({ host: ip, port: Number(port) }, () => {
      sock.write(pdfB64, 'base64', err => {
        if (err) { sock.destroy(); reject(err); return; }
        setTimeout(() => { sock.end(); resolve(); }, 500);
      });
    });
    sock.on('error', e => { sock.destroy(); reject(e); });
    setTimeout(() => reject(new Error('Tiskárna neodpovídá (timeout)')), 15000);
  });
}

/** Vytiskne průvodku na tiskárně z Nastavení. Vyhodí chybu s českým popisem. */
export async function printToDefaultPrinter(order) {
  // Výchozí: systémový tisk Androidu (Samsung Print Service Plugin, Mopria, HP, …)
  if ((await getSetting('print_mode', 'system')) !== 'network') {
    await printDirect(order);
    return 'system';
  }
  const ip = (await getSetting('printer_ip', '')).trim();
  const method = await getSetting('printer_method', 'raw');
  let port = (await getSetting('printer_port', method === 'ipp' ? '631' : '9100')).trim();
  if (!ip) throw new Error('V Nastavení není vyplněná IP adresa tiskárny.');

  const company = await getSetting('company_name', 'HORNBACH');
  const { uri } = await Print.printToFileAsync({ html: buildOrderHtml(order, company), base64: false, width: 595, height: 842 });
  const pdfB64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });

  if (method === 'ipp') {
    if (port === '9100') port = '631';
    await printViaIpp(ip, port, b64ToBytes(pdfB64), (await getSetting('printer_path', '/ipp/print')) || '/ipp/print');
  } else {
    await printViaRaw(ip, port, pdfB64);
  }
  return 'network';
}
