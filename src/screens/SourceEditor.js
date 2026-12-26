/**
 * SourceEditor – editovatelné zdroje dat (jako sekce "Zdroje Dat" v PC verzi)
 * Materiály LDTD/OSB/DTD, ABS hrany, Produkty (desky, parapety, zástěny, lišty)
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, Modal, Alert, StyleSheet,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  listSource, addSourceItem, updateSourceItem, deleteSourceItem,
  moveSourceItem, sortSourceAZ, resetToDefaults,
} from '../db';
import { useStyles } from '../theme';


const TABS = [
  { key: 'materials', label: '📦 Materiály', add: 'materiál', unit: 'm²',
    info: 'LDTD a ostatní materiál (OSB, DTD, HDF…) – prodává se na metry čtvereční (m²)' },
  { key: 'abs_edges', label: '📏 ABS hrany', add: 'hranu', unit: 'bm',
    info: 'ABS hrany – prodávají se na běžné metry (bm)' },
  { key: 'products',  label: '🛒 Ostatní', add: 'produkt', unit: 'bm',
    info: 'Vše ostatní – pracovní desky, parapety, zástěny, lišty, řezy a služby (frézování rohového spoje, vykroužení pantů, šikmý řez…) – prodává se na bm; služby se na průvodku přidávají jako kusové položky' },
];

export default function SourceEditor() {
  const { C, styles } = useStyles(makeStyles);
  const [table, setTable] = useState('materials');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [edit, setEdit] = useState(null); // { id?, name, code }

  const load = useCallback(async (t = table, q = search) => {
    setItems(await listSource(t, q.trim()));
  }, [table, search]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const switchTab = t => { setTable(t); setSearch(''); load(t, ''); };
  const onSearch = q => { setSearch(q); load(table, q); };

  const save = async () => {
    const name = (edit.name || '').trim();
    const code = (edit.code || '').trim();
    if (!name || !code) { Alert.alert('Chyba', 'Vyplňte název i kód.'); return; }
    try {
      if (edit.id) await updateSourceItem(table, edit.id, name, code);
      else await addSourceItem(table, name, code);
      setEdit(null);
      load();
    } catch (e) {
      Alert.alert('Chyba', e.message.includes('UNIQUE') ? 'Položka s tímto názvem už existuje.' : e.message);
    }
  };

  const remove = item => Alert.alert('Smazat?', item.name, [
    { text: 'Zrušit', style: 'cancel' },
    { text: 'Smazat', style: 'destructive', onPress: async () => { await deleteSourceItem(table, item.id); load(); } },
  ]);

  const move = async (item, dir) => { await moveSourceItem(table, item.id, dir); load(); };
  const sortAZ = () => Alert.alert('Seřadit A–Z?', 'Změní pořadí položek v nabídce i v exportu.', [
    { text: 'Zrušit', style: 'cancel' },
    { text: 'Seřadit', onPress: async () => { await sortSourceAZ(table); load(); } },
  ]);

  const reset = () => Alert.alert(
    'Obnovit výchozí databázi?',
    'Materiály, ABS hrany a produkty se vrátí na přibalené výchozí hodnoty. Vaše úpravy zmizí, průvodky zůstanou.',
    [
      { text: 'Zrušit', style: 'cancel' },
      { text: 'Obnovit', style: 'destructive', onPress: async () => { await resetToDefaults(); load(); } },
    ]
  );

  const tab = TABS.find(t => t.key === table);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={styles.tabs}>
        {TABS.map(t => (
          <TouchableOpacity key={t.key} style={[styles.tab, table === t.key && styles.tabActive]} onPress={() => switchTab(t.key)}>
            <Text style={[styles.tabText, table === t.key && { color: '#fff' }]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.info}>{tab.info}</Text>

      <View style={styles.toolbar}>
        <TextInput
          style={styles.search}
          value={search}
          onChangeText={onSearch}
          placeholder={`Hledat (${items.length} položek)…`}
          placeholderTextColor={C.muted}
        />
        <TouchableOpacity style={styles.btnAdd} onPress={() => setEdit({ name: '', code: '' })}>
          <Text style={styles.btnAddText}>➕ Přidat {tab.add}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnSort} onPress={sortAZ}>
          <Text style={styles.btnSortText}>🔤 A–Z</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnSort} onPress={reset}>
          <Text style={styles.btnSortText}>↩️ Výchozí</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={items}
        keyExtractor={i => String(i.id)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 30 }}
        ListEmptyComponent={<Text style={styles.empty}>Žádné položky.</Text>}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => setEdit({ id: item.id, name: item.name, code: item.code })}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.code}>{item.code}  ·  {tab.unit}</Text>
            </TouchableOpacity>
            {!search && (
              <>
                <TouchableOpacity style={styles.iconBtn} onPress={() => move(item, -1)}><Text style={styles.icon}>▲</Text></TouchableOpacity>
                <TouchableOpacity style={styles.iconBtn} onPress={() => move(item, 1)}><Text style={styles.icon}>▼</Text></TouchableOpacity>
              </>
            )}
            <TouchableOpacity style={styles.iconBtn} onPress={() => setEdit({ id: item.id, name: item.name, code: item.code })}><Text style={styles.icon}>✏️</Text></TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => remove(item)}><Text style={styles.icon}>🗑️</Text></TouchableOpacity>
          </View>
        )}
      />

      <Modal visible={!!edit} transparent animationType="slide" onRequestClose={() => setEdit(null)}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {edit && (
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>{edit.id ? 'Upravit položku' : `Přidat ${tab.add}`}</Text>
              <Text style={styles.label}>Název</Text>
              <TextInput style={styles.input} value={edit.name} onChangeText={v => setEdit({ ...edit, name: v })} autoFocus />
              <Text style={styles.label}>Kód</Text>
              <TextInput style={styles.input} value={edit.code} onChangeText={v => setEdit({ ...edit, code: v })} keyboardType="numeric" />
              <View style={styles.modalBtns}>
                <TouchableOpacity style={styles.btnCancel} onPress={() => setEdit(null)}><Text style={{ fontWeight: '700' }}>Zrušit</Text></TouchableOpacity>
                <TouchableOpacity style={styles.btnOk} onPress={save}><Text style={{ color: '#fff', fontWeight: '700' }}>💾 Uložit</Text></TouchableOpacity>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const makeStyles = (C) => StyleSheet.create({
  tabs: { flexDirection: 'row', margin: 10, marginBottom: 4, gap: 6 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: C.card, alignItems: 'center', borderWidth: 1, borderColor: C.border },
  tabActive: { backgroundColor: C.primary, borderColor: C.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: C.text },
  info: { marginHorizontal: 12, marginTop: 4, fontSize: 12, color: C.muted },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginHorizontal: 10, marginVertical: 6 },
  search: { flexBasis: '100%', backgroundColor: C.card, borderRadius: 8, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: C.text },
  btnAdd: { flex: 2, backgroundColor: C.primary, borderRadius: 8, padding: 10, alignItems: 'center' },
  btnAddText: { color: '#fff', fontWeight: '700' },
  btnSort: { flex: 1, backgroundColor: '#555', borderRadius: 8, padding: 10, alignItems: 'center' },
  btnSortText: { color: '#fff', fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, marginHorizontal: 10, marginBottom: 4, borderRadius: 8, paddingLeft: 12, paddingVertical: 4 },
  name: { fontSize: 13, fontWeight: '600', color: C.text },
  code: { fontSize: 12, color: C.muted, marginTop: 1 },
  iconBtn: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 15, color: C.muted },
  empty: { textAlign: 'center', color: C.muted, marginTop: 30 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 30 },
  modalTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 10, color: C.text },
  label: { fontSize: 11, color: C.muted, marginTop: 8 },
  input: { borderBottomWidth: 1, borderColor: C.border, fontSize: 15, paddingVertical: 6, color: C.text },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btnCancel: { flex: 1, backgroundColor: C.soft, borderRadius: 10, padding: 13, alignItems: 'center' },
  btnOk: { flex: 2, backgroundColor: C.primary, borderRadius: 10, padding: 13, alignItems: 'center' },
});
