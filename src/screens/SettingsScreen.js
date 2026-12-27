/**
 * SettingsScreen – nastavení tiskárny a firmy
 */
import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ScrollView, Alert, ActivityIndicator, Linking, Switch,
} from 'react-native';
import { getSetting, setSetting } from '../db';
import { discoverPrinters } from '../discover';
import { useStyles, useTheme, THEME_OPTIONS, PALETTES } from '../theme';


const METHODS = [
  { key: 'raw',  label: '🖨️ RAW TCP (port 9100)' },
  { key: 'ipp',  label: '🌐 IPP (port 631)' },
];

function Field({ label, value, onChangeText, placeholder, keyboardType }) {
  const { C, styles } = useStyles(makeStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.muted}
        keyboardType={keyboardType}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const { C, styles } = useStyles(makeStyles);
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const [company, setCompany] = useState('');
  const [maxSize, setMaxSize] = useState(true);
  const [printerIp, setPrinterIp] = useState('');
  const [printerPort, setPrinterPort] = useState('9100');
  const [method, setMethod] = useState('raw');
  const [saved, setSaved] = useState(false);
  const [mode, setMode] = useState('system');
  const [printerPath, setPrinterPath] = useState('/ipp/print');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ p: 0, text: '' });
  const [found, setFound] = useState(null);

  useEffect(() => {
    (async () => {
      setCompany(await getSetting('company_name', 'HORNBACH Brno'));
      setMaxSize((await getSetting('max_size', '1')) !== '0');
      setPrinterIp(await getSetting('printer_ip', ''));
      setPrinterPort(await getSetting('printer_port', '9100'));
      setMethod(await getSetting('printer_method', 'raw'));
      setPrinterPath(await getSetting('printer_path', '/ipp/print'));
      setMode(await getSetting('print_mode', 'system'));
    })();
  }, []);

  const handleSave = async () => {
    await setSetting('company_name', company);
    await setSetting('printer_ip', printerIp);
    await setSetting('printer_port', printerPort || '9100');
    await setSetting('printer_method', method);
    await setSetting('printer_path', printerPath || '/ipp/print');
    await setSetting('print_mode', mode);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const choose = async pr => {
    setPrinterIp(pr.ip);
    setPrinterPort(pr.port);
    setMethod(pr.method);
    setPrinterPath(pr.path);
    await setSetting('printer_ip', pr.ip);
    await setSetting('printer_port', pr.port);
    await setSetting('printer_method', pr.method);
    await setSetting('printer_path', pr.path);
  };

  const openAndroidPrintSettings = async () => {
    try {
      await Linking.sendIntent('android.settings.ACTION_PRINT_SETTINGS');
    } catch (e) {
      try { await Linking.openSettings(); } catch (_) {}
    }
  };

  const pickMode = async m => {
    setMode(m);
    await setSetting('print_mode', m);
  };

  const scan = async () => {
    setScanning(true);
    setFound(null);
    try {
      const list = await discoverPrinters((p, text) => setProgress({ p, text }));
      setFound(list);
      if (list.length) await choose(list[0]); // automaticky nejlepší
    } catch (e) {
      Alert.alert('Hledání se nezdařilo', e.message);
    } finally {
      setScanning(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>

      {/* Firma */}
      {/* ── Vzhled ── */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🎨 Vzhled</Text>
        <View style={styles.themeGrid}>
          {THEME_OPTIONS.map(o => {
            const p = PALETTES.find(x => x.key === o.key);
            const active = themeMode === o.key;
            return (
              <TouchableOpacity key={o.key} onPress={() => setThemeMode(o.key)} activeOpacity={0.8}
                style={[styles.themeChip, active && { borderColor: C.primary, backgroundColor: C.sel }]}>
                <View style={styles.themeDots}>
                  {(p ? [p.bg, p.primary, p.accent2] : [C.bg, C.primary, C.accent2]).map((c, i) => (
                    <View key={i} style={[styles.themeDot, { backgroundColor: c }]} />
                  ))}
                </View>
                <Text style={[styles.themeChipText, active && { color: C.primary, fontWeight: '700' }]}>{o.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🏢 Firma</Text>
        <Field
          label="Název firmy (zobrazí se v tisku)"
          value={company}
          onChangeText={setCompany}
          placeholder="HORNBACH Brno"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📐 Rozměry</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={[styles.label, { flex: 1 }]}>Hlídat maximální rozměr desky</Text>
          <Switch value={maxSize} onValueChange={v => { setMaxSize(v); setSetting('max_size', v ? '1' : '0'); }} />
        </View>
      </View>

      {/* Tiskárna */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🖨️ Tisk</Text>

        <View style={styles.methodRow}>
          {[['system', '📱 Systém Androidu'], ['network', '🌐 Přímo na IP']].map(([k, l]) => (
            <TouchableOpacity
              key={k}
              style={[styles.methodBtn, mode === k && styles.methodBtnActive]}
              onPress={() => pickMode(k)}
            >
              <Text style={[styles.methodText, mode === k && styles.methodTextActive]}>{l}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {mode === 'system' && (
          <View style={{ marginTop: 12 }}>
            <Text style={styles.scanText}>
              Tlačítko Tisk otevře systémový tisk Androidu. Tiskárny nabízí nainstalované tiskové služby
              (např. Samsung Print Service Plugin, Mopria, HP Print Service). Naposledy použitá tiskárna
              se nabízí jako první. Android neumí tisknout zcela bez dialogu, stačí potvrdit „Tisk“.
            </Text>
            <TouchableOpacity style={styles.scanBtn} onPress={openAndroidPrintSettings}>
              <Text style={styles.scanBtnText}>⚙️ Otevřít nastavení tisku Androidu</Text>
            </TouchableOpacity>
            <Text style={styles.scanText}>
              V nastavení zapněte službu (Samsung Print Service Plugin) a přidejte tiskárnu. Plugin
              se instaluje z Galaxy Store nebo Google Play.
            </Text>
          </View>
        )}

        {mode === 'network' && (<>
        <TouchableOpacity style={styles.scanBtn} onPress={scan} disabled={scanning}>
          {scanning
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.scanBtnText}>🔍 Najít tiskárnu v síti</Text>}
        </TouchableOpacity>
        {scanning && (
          <View style={{ marginBottom: 12 }}>
            <View style={styles.barBg}><View style={[styles.barFill, { width: `${Math.round(progress.p * 100)}%` }]} /></View>
            <Text style={styles.scanText}>{progress.text}</Text>
          </View>
        )}
        {found && found.length === 0 && (
          <Text style={styles.scanText}>
            Žádná tiskárna nenalezena. Zkontrolujte, že je telefon na stejné wifi jako tiskárna, nebo zadejte IP ručně.
          </Text>
        )}
        {found && found.map((pr, i) => (
          <TouchableOpacity
            key={pr.ip}
            style={[styles.found, pr.ip === printerIp && styles.foundActive]}
            onPress={() => choose(pr)}
          >
            <Text style={styles.foundName}>{pr.label}{i === 0 ? '  ★' : ''}</Text>
            <Text style={styles.foundNote}>{pr.ip} · {pr.note}</Text>
          </TouchableOpacity>
        ))}
        {found && found.length > 0 && (
          <Text style={styles.scanText}>Vybráno automaticky nejlepší (★). Klepnutím vyberete jinou.</Text>
        )}

        <Field
          label="IP adresa tiskárny"
          value={printerIp}
          onChangeText={setPrinterIp}
          placeholder="192.168.1.100"
          keyboardType="decimal-pad"
        />
        <Field
          label="Port"
          value={printerPort}
          onChangeText={setPrinterPort}
          placeholder="9100"
          keyboardType="numeric"
        />

        <Text style={styles.label}>Metoda tisku</Text>
        <View style={styles.methodRow}>
          {METHODS.map(m => (
            <TouchableOpacity
              key={m.key}
              style={[styles.methodBtn, method === m.key && styles.methodBtnActive]}
              onPress={() => {
                setMethod(m.key);
                setPrinterPort(m.key === 'ipp' ? '631' : '9100');
              }}
            >
              <Text style={[styles.methodText, method === m.key && styles.methodTextActive]}>
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        </>)}
      </View>

      {/* Uložit */}
      <TouchableOpacity
        style={[styles.saveBtn, saved && { backgroundColor: C.ok }]}
        onPress={handleSave}
      >
        <Text style={styles.saveBtnText}>
          {saved ? '✅ Uloženo!' : '💾 Uložit nastavení'}
        </Text>
      </TouchableOpacity>

    </ScrollView>
  );
}

const makeStyles = (C) => StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },

  section: {
    backgroundColor: C.card,
    margin: 12, marginBottom: 0,
    borderRadius: 12, padding: 16,
    elevation: 1,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { height: 1 },
  },
  sectionTitle: {
    fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 14,
  },

  field: { marginBottom: 14 },
  label: { fontSize: 12, color: C.muted, marginBottom: 4 },
  input: {
    borderBottomWidth: 1.5, borderColor: C.border,
    fontSize: 15, color: C.text,
    paddingVertical: 6, paddingHorizontal: 2,
  },

  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 12,
    borderRadius: 20, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.soft },
  themeDots: { flexDirection: 'row' },
  themeDot: { width: 14, height: 14, borderRadius: 7, marginRight: -4, borderWidth: 1, borderColor: C.border },
  themeChipText: { fontSize: 13, color: C.text },

  methodRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  methodBtn: {
    flex: 1, padding: 12,
    borderRadius: 10, backgroundColor: C.soft,
    borderWidth: 1.5, borderColor: C.border,
    alignItems: 'center',
  },
  methodBtnActive: { borderColor: C.primary, backgroundColor: C.sel },
  methodText: { fontSize: 13, color: C.muted, fontWeight: '500', textAlign: 'center' },
  methodTextActive: { color: C.primary, fontWeight: '700' },

  scanBtn: { backgroundColor: C.accent2, borderRadius: 10, padding: 14, alignItems: 'center', marginBottom: 12 },
  scanBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  barBg: { height: 6, backgroundColor: C.hover, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: C.accent2 },
  scanText: { fontSize: 12, color: C.muted, marginTop: 6, marginBottom: 6 },
  found: { padding: 12, borderRadius: 10, borderWidth: 1.5, borderColor: C.border, backgroundColor: C.soft, marginBottom: 8 },
  foundActive: { borderColor: C.ok, backgroundColor: C.sel },
  foundName: { fontSize: 14, fontWeight: '700', color: C.text },
  foundNote: { fontSize: 12, color: C.muted, marginTop: 2 },

  saveBtn: {
    backgroundColor: C.primary,
    margin: 12, borderRadius: 12,
    padding: 16, alignItems: 'center',
    elevation: 2,
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
