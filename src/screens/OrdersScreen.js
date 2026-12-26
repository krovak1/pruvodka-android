/**
 * OrdersScreen – seznam uložených průvodek (hledání, filtr podle druhu, duplikace, smazání s vrácením)
 */
import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, TextInput,
  StyleSheet, Alert, ScrollView,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getOrders, deleteOrder, duplicateOrder, getOrder, saveOrder, saveOrderRows } from '../db';
import { useStyles } from '../theme';

const KINDS = [
  { key: 'ldtd',  icon: '🎨', label: 'LDTD' },
  { key: 'osb',   icon: '📦', label: 'OSB/DTD' },
  { key: 'desky', icon: '🪵', label: 'Desky' },
  { key: 'kusy',  icon: '📋', label: 'Kusy' },
];

function formatDate(dt) {
  if (!dt) return '';
  const d = new Date(String(dt).replace(' ', 'T') + (String(dt).includes('Z') ? '' : 'Z'));
  return d.toLocaleDateString('cs-CZ', { day: '2-digit', month: '2-digit', year: 'numeric' })
    + ' ' + d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
}

export default function OrdersScreen({ navigation }) {
  const { C, styles } = useStyles(makeStyles);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [undo, setUndo] = useState(null);       // { order, timer }
  const undoTimer = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setOrders(await getOrders());
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter(o => {
      if (filter !== 'all' && !String(o.kinds || o.sheet_type || '').split(',').includes(filter)) return false;
      if (!q) return true;
      return `${o.order_number} ${o.customer || ''}`.toLowerCase().includes(q);
    });
  }, [orders, search, filter]);

  const handleDuplicate = async (id) => {
    const newId = await duplicateOrder(id);
    await load();
    if (newId) navigation.navigate('OrderForm', { orderId: newId });
  };

  // Smazání s možností vrátit (průvodku před smazáním uložíme do paměti)
  const handleDelete = (item) => {
    Alert.alert('Smazat průvodku', `Opravdu smazat ${item.order_number}?`, [
      { text: 'Zrušit', style: 'cancel' },
      {
        text: 'Smazat', style: 'destructive',
        onPress: async () => {
          const full = await getOrder(item.id);
          await deleteOrder(item.id);
          setOrders(o => o.filter(x => x.id !== item.id));
          clearTimeout(undoTimer.current);
          setUndo(full);
          undoTimer.current = setTimeout(() => setUndo(null), 7000);
        },
      },
    ]);
  };

  const restore = async () => {
    if (!undo) return;
    const o = undo;
    clearTimeout(undoTimer.current);
    setUndo(null);
    const id = await saveOrder({ ...o, id: undefined });
    await saveOrderRows(id, o.rows || []);
    load();
  };

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <TextInput
          style={styles.search}
          value={search}
          onChangeText={setSearch}
          placeholder="🔍  Hledat číslo nebo zákazníka"
          placeholderTextColor={C.muted}
        />
        <TouchableOpacity style={styles.newBtn} onPress={() => navigation.navigate('OrderForm', {})} activeOpacity={0.85}>
          <Text style={styles.newBtnText}>＋ Nová</Text>
        </TouchableOpacity>
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {[{ key: 'all', icon: '', label: 'Vše' }, ...KINDS].map(k => (
            <TouchableOpacity key={k.key} onPress={() => setFilter(k.key)} activeOpacity={0.8}
              style={[styles.chip, filter === k.key && styles.chipActive]}>
              <Text style={[styles.chipText, filter === k.key && styles.chipTextActive]}>{k.icon ? `${k.icon} ` : ''}{k.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={shown}
        keyExtractor={i => String(i.id)}
        contentContainerStyle={{ paddingBottom: 90 }}
        ListEmptyComponent={
          loading ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyTitle}>{orders.length ? 'Nic nenalezeno' : 'Žádné průvodky'}</Text>
              <Text style={styles.emptyText}>{orders.length ? 'Zkuste jiné hledání nebo filtr.' : 'Stiskni „Nová“ a začni.'}</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const kinds = String(item.kinds || item.sheet_type || 'ldtd').split(',').filter(Boolean);
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('OrderForm', { orderId: item.id })}
              activeOpacity={0.8}
            >
              <View style={styles.cardBody}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardNum}>{item.order_number}</Text>
                  {item.is_profi ? (
                    <View style={styles.profiBadge}><Text style={styles.profiText}>PROFI</Text></View>
                  ) : null}
                  <View style={{ flex: 1 }} />
                  {kinds.map(k => (
                    <Text key={k} style={styles.kindIcon}>{(KINDS.find(x => x.key === k) || {}).icon || '📋'}</Text>
                  ))}
                </View>
                {item.customer ? <Text style={styles.cardCustomer} numberOfLines={1}>{item.customer}</Text> : null}
                <View style={styles.metaRow}>
                  <Text style={styles.meta}>{formatDate(item.created_at)}</Text>
                  <Text style={styles.metaDot}>•</Text>
                  <Text style={styles.meta}>{item.row_count || 0} řádků</Text>
                  {item.m2 ? (<><Text style={styles.metaDot}>•</Text><Text style={styles.meta}>{item.m2} m²</Text></>) : null}
                </View>
              </View>
              <View style={styles.actions}>
                <TouchableOpacity onPress={() => handleDuplicate(item.id)} style={styles.actBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.actText}>⧉</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(item)} style={styles.actBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.actText}>🗑</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {undo ? (
        <View style={styles.snack}>
          <Text style={styles.snackText} numberOfLines={1}>Smazáno: {undo.order_number}</Text>
          <TouchableOpacity onPress={restore} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.snackAction}>VRÁTIT</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (C) => StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },

  top: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 12, alignItems: 'center' },
  search: {
    flex: 1, minWidth: 0, height: 44, borderRadius: 22, backgroundColor: C.soft,
    paddingHorizontal: 16, fontSize: 15, color: C.text, borderWidth: 1, borderColor: C.border,
  },
  newBtn: { height: 44, borderRadius: 22, paddingHorizontal: 18, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  newBtnText: { color: C.onPrimary, fontSize: 15, fontWeight: '800' },

  chips: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: C.soft, borderWidth: 1, borderColor: C.border },
  chipActive: { backgroundColor: C.sel, borderColor: C.primary },
  chipText: { fontSize: 13, color: C.muted, fontWeight: '600' },
  chipTextActive: { color: C.primary, fontWeight: '800' },

  card: {
    backgroundColor: C.card, marginHorizontal: 12, marginBottom: 10,
    borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: C.border,
  },
  cardBody: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  cardNum: { fontSize: 17, fontWeight: '800', color: C.text },
  kindIcon: { fontSize: 16 },
  cardCustomer: { fontSize: 14, color: C.text, marginBottom: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  meta: { fontSize: 12, color: C.muted },
  metaDot: { fontSize: 12, color: C.muted, marginHorizontal: 6 },

  profiBadge: { backgroundColor: C.profi, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  profiText: { fontSize: 10, color: '#fff', fontWeight: '800' },

  actions: { flexDirection: 'row', marginLeft: 8 },
  actBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  actText: { fontSize: 17, color: C.text },

  empty: { alignItems: 'center', marginTop: 80, paddingHorizontal: 40 },
  emptyIcon: { fontSize: 60, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: C.text, marginBottom: 8 },
  emptyText: { fontSize: 14, color: C.muted, textAlign: 'center' },

  snack: {
    position: 'absolute', left: 12, right: 12, bottom: 14, borderRadius: 14, padding: 14,
    backgroundColor: C.text, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  snackText: { color: C.bg, fontSize: 14, flex: 1, marginRight: 12 },
  snackAction: { color: C.primary, fontWeight: '800', fontSize: 14 },
});
