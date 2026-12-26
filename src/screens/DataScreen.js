/**
 * DataScreen – import/export databáze (materiály, ABS hrany, produkty)
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, ScrollView,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useFocusEffect } from '@react-navigation/native';
import { importAll, exportAll, getDbStats } from '../db';
import SourceEditor from './SourceEditor';
import { useStyles } from '../theme';


function StatBox({ icon, label, value, color }) {
  const { C, styles } = useStyles(makeStyles);
  return (
    <View style={[styles.statBox, { borderTopColor: color }]}>
      <Text style={styles.statIcon}>{icon}</Text>
      <Text style={[styles.statVal, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function BackupPanel() {
  const { C, styles } = useStyles(makeStyles);
  const [stats, setStats] = useState({ materials: 0, absEdges: 0, products: 0, orders: 0 });
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [previewMsg, setPreviewMsg] = useState('');

  const loadStats = async () => {
    const s = await getDbStats();
    setStats(s);
  };

  useFocusEffect(useCallback(() => { loadStats(); }, []));

  const isEmpty = stats.materials === 0 && stats.absEdges === 0 && stats.products === 0;

  const handleImport = async () => {
    setPreviewMsg('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
      if (result.canceled || !result.assets?.[0]) return;

      setImporting(true);
      const uri = result.assets[0].uri;
      const content = await FileSystem.readAsStringAsync(uri);
      const data = JSON.parse(content);

      // Detekce formátu a náhled
      const isMaterials = data.materials && typeof data.materials === 'object' && !Array.isArray(data.materials);
      const isEdges = data.absEdges && typeof data.absEdges === 'object';
      const isProducts = data.products && typeof data.products === 'object';
      const hasOrders = Array.isArray(data.orders);

      const matCount = isMaterials ? Object.keys(data.materials).length : 0;
      const edgeCount = isEdges ? Object.keys(data.absEdges).length : 0;
      const prodCount = isProducts ? Object.keys(data.products).length : 0;

      if (!isMaterials && !hasOrders) {
        Alert.alert('Chyba', 'Soubor neobsahuje platná data. Očekáváno: { materials, absEdges, products }');
        setImporting(false);
        return;
      }

      Alert.alert(
        'Importovat?',
        `Nalezeno:\n• ${matCount} materiálů\n• ${edgeCount} ABS hran\n• ${prodCount} produktů${hasOrders ? `\n• ${data.orders.length} průvodek` : ''}\n\nStávající databáze bude přepsána.`,
        [
          { text: 'Zrušit', style: 'cancel', onPress: () => setImporting(false) },
          {
            text: 'Importovat',
            onPress: async () => {
              try {
                await importAll(data);
                await loadStats();
                setPreviewMsg(`✅ Import OK: ${matCount} materiálů, ${edgeCount} hran, ${prodCount} produktů`);
              } catch (e) {
                Alert.alert('Chyba importu', e.message);
              } finally {
                setImporting(false);
              }
            },
          },
        ]
      );
    } catch (e) {
      Alert.alert('Chyba', e.message);
      setImporting(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const data = await exportAll();
      const json = JSON.stringify(data, null, 2);
      const path = FileSystem.cacheDirectory + 'pruvodka-export.json';
      await FileSystem.writeAsStringAsync(path, json, { encoding: FileSystem.EncodingType.UTF8 });
      await Sharing.shareAsync(path, {
        mimeType: 'application/json',
        dialogTitle: 'Exportovat databázi',
      });
    } catch (e) {
      Alert.alert('Chyba exportu', e.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>

      {/* ── Statistiky ── */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📊 Databáze</Text>
        <View style={styles.statsGrid}>
          <StatBox icon="🪵" label="Materiály (m²)" value={stats.materials} color={C.primary} />
          <StatBox icon="📏" label="ABS hrany (bm)" value={stats.absEdges} color={C.blue} />
          <StatBox icon="🛒" label="Ostatní (bm)" value={stats.products} color="#795548" />
          <StatBox icon="📋" label="Průvodky" value={stats.orders} color={C.green} />
        </View>
        {isEmpty && (
          <View style={styles.warning}>
            <Text style={styles.warningText}>
              ⚠️ Databáze je prázdná. Importuj soubor{' '}
              <Text style={{ fontWeight: '700' }}>database.json</Text> z PC verze Průvodky.
            </Text>
          </View>
        )}
      </View>

      {/* ── Import ── */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📥 Import</Text>
        <Text style={styles.sectionDesc}>
          Načte materiály, ABS hrany a produkty z{' '}
          <Text style={{ fontWeight: '600' }}>database.json</Text>{' '}
          (formát PC verze Průvodky). Průvodky z Android exportu se také načtou.
        </Text>
        <TouchableOpacity
          style={[styles.btn, styles.btnImport, importing && { opacity: 0.6 }]}
          onPress={handleImport}
          disabled={importing}
        >
          {importing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>📂 Vybrat soubor…</Text>
          )}
        </TouchableOpacity>
        {previewMsg ? <Text style={styles.previewMsg}>{previewMsg}</Text> : null}
      </View>

      {/* ── Export ── */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📤 Export</Text>
        <Text style={styles.sectionDesc}>
          Exportuje materiály, hrany, produkty a průvodky do JSON souboru.
          Lze otevřít v PC verzi Průvodky.
        </Text>
        <TouchableOpacity
          style={[styles.btn, styles.btnExport, exporting && { opacity: 0.6 }]}
          onPress={handleExport}
          disabled={exporting}
        >
          {exporting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>💾 Exportovat databázi</Text>
          )}
        </TouchableOpacity>
      </View>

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
    fontSize: 15, fontWeight: '700', color: C.text, marginBottom: 10,
  },
  sectionDesc: {
    fontSize: 13, color: C.muted, marginBottom: 12, lineHeight: 18,
  },

  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10,
  },
  statBox: {
    flex: 1, minWidth: '44%',
    backgroundColor: C.soft, borderRadius: 10,
    padding: 14, alignItems: 'center',
    borderTopWidth: 3,
    borderWidth: 1, borderColor: C.border,
  },
  statIcon: { fontSize: 24, marginBottom: 4 },
  statVal: { fontSize: 28, fontWeight: '800' },
  statLabel: { fontSize: 11, color: C.muted, marginTop: 2 },

  warning: {
    marginTop: 12,
    backgroundColor: C.warnBg,
    borderRadius: 8, padding: 12,
    borderLeftWidth: 4, borderLeftColor: C.profi,
  },
  warningText: { fontSize: 13, color: '#E65100', lineHeight: 18 },

  btn: {
    borderRadius: 10, padding: 14,
    alignItems: 'center', elevation: 1,
  },
  btnImport: { backgroundColor: C.blue },
  btnExport: { backgroundColor: C.green },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  previewMsg: {
    marginTop: 10, fontSize: 13, color: C.green, fontWeight: '600',
  },
});


export default function DataScreen() {
  const { C, styles } = useStyles(makeStyles);
  const [mode, setMode] = useState('editor');
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', margin: 10, marginBottom: 0, gap: 6 }}>
        {[['editor', '✏️ Zdroje dat'], ['backup', '💾 Import / Export']].map(([k, l]) => (
          <TouchableOpacity
            key={k}
            onPress={() => setMode(k)}
            style={{ flex: 1, padding: 10, borderRadius: 8, alignItems: 'center',
              backgroundColor: mode === k ? C.text : C.hover }}
          >
            <Text style={{ fontWeight: '700', color: mode === k ? '#fff' : C.text }}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {mode === 'editor' ? <SourceEditor /> : <BackupPanel />}
    </View>
  );
}
