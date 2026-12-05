/**
 * SettingsScreen – nastavení tiskárny a firmy
 */
import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ScrollView, Alert,
} from 'react-native';
import { getSetting, setSetting } from '../db';

const C = {
  primary: '#E3000B',
  bg:      '#F5F5F5',
  card:    '#FFFFFF',
  border:  '#D0D0D0',
  text:    '#1A1A1A',
  muted:   '#777',
};

const METHODS = [
  { key: 'raw',  label: '🖨️ RAW TCP (port 9100)' },
  { key: 'ipp',  label: '🌐 IPP (port 631)' },
];

function Field({ label, value, onChangeText, placeholder, keyboardType }) {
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
  const [company, setCompany] = useState('');
  const [printerIp, setPrinterIp] = useState('');
  const [printerPort, setPrinterPort] = useState('9100');
  const [method, setMethod] = useState('raw');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      setCompany(await getSetting('company_name', 'HORNBACH Brno'));
      setPrinterIp(await getSetting('printer_ip', ''));
      setPrinterPort(await getSetting('printer_port', '9100'));
      setMethod(await getSetting('printer_method', 'raw'));
    })();
  }, []);

  const handleSave = async () => {
    await setSetting('company_name', company);
    await setSetting('printer_ip', printerIp);
    await setSetting('printer_port', printerPort || '9100');
    await setSetting('printer_method', method);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>

      {/* Firma */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🏢 Firma</Text>
        <Field
          label="Název firmy (zobrazí se v tisku)"
          value={company}
          onChangeText={setCompany}
          placeholder="HORNBACH Brno"
        />
      </View>

      {/* Tiskárna */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>🖨️ Tiskárna</Text>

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
      </View>

      {/* Uložit */}
      <TouchableOpacity
        style={[styles.saveBtn, saved && { backgroundColor: '#2E7D32' }]}
        onPress={handleSave}
      >
        <Text style={styles.saveBtnText}>
          {saved ? '✅ Uloženo!' : '💾 Uložit nastavení'}
        </Text>
      </TouchableOpacity>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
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

  methodRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  methodBtn: {
    flex: 1, padding: 12,
    borderRadius: 10, backgroundColor: '#F5F5F5',
    borderWidth: 1.5, borderColor: C.border,
    alignItems: 'center',
  },
  methodBtnActive: { borderColor: C.primary, backgroundColor: '#FFF0F0' },
  methodText: { fontSize: 13, color: C.muted, fontWeight: '500', textAlign: 'center' },
  methodTextActive: { color: C.primary, fontWeight: '700' },

  saveBtn: {
    backgroundColor: C.primary,
    margin: 12, borderRadius: 12,
    padding: 16, alignItems: 'center',
    elevation: 2,
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
