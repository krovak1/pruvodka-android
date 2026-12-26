/**
 * QrKiosk – pokladní režim: velké QR kódy po jednom, listování „Další“.
 * QR matice se kreslí z Views (bez nativních závislostí), souvislé tmavé buňky v řádku jsou sloučené.
 */
import React, { useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet, useWindowDimensions } from 'react-native';
import { toQR } from 'toqr';
import { useStyles } from '../theme';

function QrMatrix({ code, size }) {
  const rows = useMemo(() => {
    let m;
    try { m = toQR(String(code)); } catch (e) { return null; }
    const n = Math.round(Math.sqrt(m.length));
    const out = [];
    for (let r = 0; r < n; r++) {
      const runs = [];
      let c = 0;
      while (c < n) {
        const dark = !!m[r * n + c];
        let len = 1;
        while (c + len < n && !!m[r * n + c + len] === dark) len++;
        runs.push({ dark, len });
        c += len;
      }
      out.push(runs);
    }
    return { n, out };
  }, [code]);
  if (!rows) return <Text>QR nelze vytvořit</Text>;
  const cell = size / rows.n;
  return (
    <View style={{ width: size, height: size, backgroundColor: '#fff' }}>
      {rows.out.map((runs, r) => (
        <View key={r} style={{ flexDirection: 'row', height: cell }}>
          {runs.map((x, i) => <View key={i} style={{ width: x.len * cell, height: cell, backgroundColor: x.dark ? '#000' : '#fff' }} />)}
        </View>
      ))}
    </View>
  );
}

export default function QrKiosk({ visible, items, onClose }) {
  const { C, styles } = useStyles(makeStyles);
  const { width } = useWindowDimensions();
  const [i, setI] = useState(0);
  const list = items || [];
  const cur = list[Math.min(i, list.length - 1)];
  const size = Math.min(width - 56, 340);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => setI(0)}>
      <View style={styles.wrap}>
        <View style={styles.top}>
          <Text style={styles.title}>Pokladna</Text>
          <Text style={styles.count}>{list.length ? `${Math.min(i, list.length - 1) + 1} / ${list.length}` : ''}</Text>
          <TouchableOpacity onPress={onClose} style={styles.close}><Text style={styles.closeText}>✕</Text></TouchableOpacity>
        </View>

        {cur ? (
          <View style={styles.body}>
            <View style={styles.qrBox}><QrMatrix code={cur.code} size={size} /></View>
            <Text style={styles.label} numberOfLines={2}>{cur._type === 'hrana' ? 'ABS hrana: ' : ''}{cur.label}</Text>
            <Text style={styles.code}>Kód: {cur.code}</Text>
            <Text style={styles.amount}>{cur.amount}</Text>
          </View>
        ) : <Text style={styles.empty}>Průvodka nemá žádné QR kódy.</Text>}

        <View style={styles.nav}>
          <TouchableOpacity disabled={i <= 0} onPress={() => setI(i - 1)} style={[styles.navBtn, i <= 0 && { opacity: 0.35 }]}>
            <Text style={styles.navText}>‹ Zpět</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => (i >= list.length - 1 ? onClose() : setI(i + 1))}
            style={[styles.navBtn, styles.navPrimary]}
          >
            <Text style={[styles.navText, { color: C.onPrimary }]}>{i >= list.length - 1 ? 'Hotovo' : 'Další ›'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (C) => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, paddingTop: 36 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10 },
  title: { fontSize: 20, fontWeight: '800', color: C.text, flex: 1 },
  count: { fontSize: 15, color: C.muted, fontWeight: '700', marginRight: 14 },
  close: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: C.text },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  qrBox: { padding: 14, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border, marginBottom: 18 },
  label: { fontSize: 18, fontWeight: '700', color: C.text, textAlign: 'center' },
  code: { fontSize: 22, fontWeight: '800', color: C.text, marginTop: 6 },
  amount: { fontSize: 30, fontWeight: '900', color: C.primary, marginTop: 8 },
  empty: { flex: 1, textAlign: 'center', marginTop: 80, color: C.muted, fontSize: 16 },
  nav: { flexDirection: 'row', gap: 12, padding: 18, paddingBottom: 30 },
  navBtn: { flex: 1, height: 56, borderRadius: 16, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  navPrimary: { backgroundColor: C.primary, borderColor: C.primary, flex: 1.5 },
  navText: { fontSize: 18, fontWeight: '800', color: C.text },
});
