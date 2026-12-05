/**
 * discover.js – automatické hledání tiskáren v místní síti (wifi)
 *  1) zjistí IP telefonu → prohledá podsíť /24 na portech 631 (IPP) a 9100 (RAW)
 *  2) u nalezených zařízení s IPP se zeptá na model a podporované formáty (PDF)
 *  3) vybere nejlepší způsob tisku: IPP+PDF > RAW 9100 > IPP bez PDF
 */
import * as Network from 'expo-network';
import * as FileSystem from 'expo-file-system/legacy';
import TcpSocket from 'react-native-tcp-socket';

const enc = str => Array.from(unescape(encodeURIComponent(str))).map(ch => ch.charCodeAt(0));
const attr = (tag, name, value) => {
  const n = enc(name), v = enc(value);
  return [tag, (n.length >> 8) & 255, n.length & 255, ...n, (v.length >> 8) & 255, v.length & 255, ...v];
};
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    s += B64[(v >> 18) & 63] + B64[(v >> 12) & 63];
    s += i + 1 < bytes.length ? B64[(v >> 6) & 63] : '=';
    s += i + 2 < bytes.length ? B64[v & 63] : '=';
  }
  return s;
}

/** Je port otevřený? (krátký timeout) */
function probe(host, port, timeout = 800) {
  return new Promise(resolve => {
    let done = false;
    let sock;
    const finish = ok => {
      if (done) return;
      done = true;
      try { sock && sock.destroy(); } catch (_) {}
      resolve(ok);
    };
    try {
      sock = TcpSocket.createConnection({ host, port }, () => finish(true));
      sock.on('error', () => finish(false));
    } catch (_) { finish(false); }
    setTimeout(() => finish(false), timeout);
  });
}

/** Spustí úlohy s omezenou souběžností */
async function pool(tasks, limit, onDone) {
  let i = 0, finished = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (i < tasks.length) {
      const t = tasks[i++];
      await t();
      onDone && onDone(++finished, tasks.length);
    }
  });
  await Promise.all(workers);
}

/** IPP Get-Printer-Attributes → { model, name, pdf, path } nebo null */
async function ippInfo(ip, port = 631) {
  for (const path of ['/ipp/print', '/ipp', '/']) {
    try {
      const body = new Uint8Array([
        0x01, 0x01, 0x00, 0x0b, 0x00, 0x00, 0x00, 0x01, 0x01,
        ...attr(0x47, 'attributes-charset', 'utf-8'),
        ...attr(0x48, 'attributes-natural-language', 'en'),
        ...attr(0x45, 'printer-uri', `ipp://${ip}:${port}${path}`),
        ...attr(0x44, 'requested-attributes', 'printer-make-and-model'),
        ...attr(0x44, '', 'printer-name'),
        ...attr(0x44, '', 'document-format-supported'),
        0x03,
      ]);
      const file = FileSystem.cacheDirectory + 'ipp-probe.bin';
      await FileSystem.writeAsStringAsync(file, toB64(body), { encoding: FileSystem.EncodingType.Base64 });
      const res = await FileSystem.uploadAsync(`http://${ip}:${port}${path}`, file, {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { 'Content-Type': 'application/ipp' },
      });
      if (res.status !== 200 || !res.body) continue;
      const b = res.body;
      const status = ((b.charCodeAt(2) & 255) << 8) | (b.charCodeAt(3) & 255);
      if (status > 0x00ff) continue;
      // jednoduchý parser atributů
      let pos = 8, cur = '', model = '', name = '', pdf = false;
      while (pos < b.length) {
        const tag = b.charCodeAt(pos++) & 255;
        if (tag === 0x03) break;
        if (tag <= 0x05) continue; // delimiter
        const nl = ((b.charCodeAt(pos) & 255) << 8) | (b.charCodeAt(pos + 1) & 255); pos += 2;
        const n = b.substr(pos, nl); pos += nl;
        const vl = ((b.charCodeAt(pos) & 255) << 8) | (b.charCodeAt(pos + 1) & 255); pos += 2;
        const v = b.substr(pos, vl); pos += vl;
        if (nl) cur = n;
        if (cur === 'printer-make-and-model') model = v;
        else if (cur === 'printer-name') name = v;
        else if (cur === 'document-format-supported' && v === 'application/pdf') pdf = true;
      }
      return { model, name, pdf, path };
    } catch (_) { /* zkus další cestu */ }
  }
  return null;
}

/**
 * Prohledá síť. onProgress(0..1, text). Vrací pole tiskáren seřazené od nejlepší:
 * { ip, label, method: 'ipp'|'raw', port, path, pdf, note, score }
 */
export async function discoverPrinters(onProgress = () => {}) {
  const myIp = await Network.getIpAddressAsync();
  if (!myIp || !/^\d+\.\d+\.\d+\.\d+$/.test(myIp) || myIp === '0.0.0.0') {
    throw new Error('Telefon není připojený k wifi síti.');
  }
  const base = myIp.split('.').slice(0, 3).join('.');
  const open = {}; // ip -> {631:bool, 9100:bool}

  const tasks = [];
  for (let h = 1; h <= 254; h++) {
    const ip = `${base}.${h}`;
    if (ip === myIp) continue;
    for (const port of [631, 9100]) {
      tasks.push(async () => {
        if (await probe(ip, port)) {
          open[ip] = open[ip] || {};
          open[ip][port] = true;
        }
      });
    }
  }
  onProgress(0, `Prohledávám ${base}.0/24 …`);
  await pool(tasks, 60, (d, t) => onProgress((d / t) * 0.8, `Prohledávám síť… ${Math.round((d / t) * 100)} %`));

  const ips = Object.keys(open);
  const found = [];
  let n = 0;
  for (const ip of ips) {
    onProgress(0.8 + (0.2 * n++) / Math.max(ips.length, 1), `Zjišťuji tiskárnu ${ip} …`);
    const ports = open[ip];
    const info = ports[631] ? await ippInfo(ip, 631) : null;
    const label = (info && (info.model || info.name)) || `Tiskárna ${ip}`;

    if (info && info.pdf) {
      found.push({ ip, label, method: 'ipp', port: '631', path: info.path, pdf: true, score: 3,
        note: 'IPP · podporuje PDF (doporučeno)' });
    } else if (ports[9100]) {
      found.push({ ip, label, method: 'raw', port: '9100', path: '/ipp/print', pdf: false, score: 2,
        note: 'RAW 9100 · tiskárna musí umět PDF' });
    } else if (info) {
      found.push({ ip, label, method: 'ipp', port: '631', path: info.path, pdf: false, score: 1,
        note: 'IPP · PDF nepotvrzeno' });
    }
  }
  onProgress(1, found.length ? `Nalezeno: ${found.length}` : 'Nic nenalezeno');
  return found.sort((a, b) => b.score - a.score);
}
