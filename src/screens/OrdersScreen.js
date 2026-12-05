/**
 * OrdersScreen – seznam uložených průvodek
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, FlatList,
  StyleSheet, Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getOrders, deleteOrder } from '../db';

const C = {
  primary: '#E3000B',
  bg:      '#F5F5F5',
  card:    '#FFFFFF',
  border:  '#E0E0E0',
  text:    '#1A1A1A',
  muted:   '#777',
  profi:   '#FF6F00',
};

const SHEET_ICONS = {
  ldtd:  '🎨',
  osb:   '📦',
  desky: '🪵',
  kusy:  '📋',
};

function formatDate(dt) {
  if (!dt) return '';
  const d = new Date(dt);
  return d.toLocaleDateString('cs-CZ', { day: '2-digit', month: '2-digit', year: 'numeric' })
    + ' ' + d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
}

export default function OrdersScreen({ navigation }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setLoading(true);
        const o = await getOrders();
        setOrders(o);
        setLoading(false);
      })();
    }, [])
  );

  const handleDelete = (id, num) => {
    Alert.alert(
      'Smazat průvodku',
      `Opravdu smazat ${num}?`,
      [
        { text: 'Zrušit', style: 'cancel' },
        {
          text: 'Smazat', style: 'destructive',
          onPress: async () => {
            await deleteOrder(id);
            setOrders(o => o.filter(x => x.id !== id));
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* ── Nová průvodka ── */}
      <TouchableOpacity
        style={styles.newBtn}
        onPress={() => navigation.navigate('OrderForm', {})}
      >
        <Text style={styles.newBtnText}>➕ Nová průvodka</Text>
      </TouchableOpacity>

      <FlatList
        data={orders}
        keyExtractor={i => String(i.id)}
        contentContainerStyle={{ paddingBottom: 20 }}
        ListEmptyComponent={
          loading ? null : (
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyTitle}>Žádné průvodky</Text>
              <Text style={styles.emptyText}>Stiskni "Nová průvodka" a začni.</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate('OrderForm', { orderId: item.id })}
            activeOpacity={0.8}
          >
            <View style={styles.cardLeft}>
              <Text style={styles.cardIcon}>
                {SHEET_ICONS[item.sheet_type] || '📋'}
              </Text>
            </View>
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                <Text style={styles.cardNum}>{item.order_number}</Text>
                {item.is_profi ? (
                  <View style={styles.profiBadge}>
                    <Text style={styles.profiText}>⭐ PROFI</Text>
                  </View>
                ) : null}
              </View>
              {item.customer ? (
                <Text style={styles.cardCustomer}>{item.customer}</Text>
              ) : null}
              <Text style={styles.cardDate}>{formatDate(item.created_at)}</Text>
            </View>
            <TouchableOpacity
              style={styles.deleteBtn}
              onPress={() => handleDelete(item.id, item.order_number)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.deleteText}>🗑</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },

  newBtn: {
    margin: 12,
    backgroundColor: C.primary,
    borderRadius: 12, padding: 16,
    alignItems: 'center', elevation: 2,
  },
  newBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  card: {
    backgroundColor: C.card,
    marginHorizontal: 12, marginBottom: 8,
    borderRadius: 12, padding: 12,
    flexDirection: 'row', alignItems: 'center',
    elevation: 1,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { height: 1 },
  },
  cardLeft: { marginRight: 12 },
  cardIcon: { fontSize: 28 },
  cardBody: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  cardNum: { fontSize: 16, fontWeight: '700', color: C.text },
  cardCustomer: { fontSize: 13, color: C.muted, marginBottom: 2 },
  cardDate: { fontSize: 11, color: '#AAA' },

  profiBadge: {
    backgroundColor: C.profi, borderRadius: 4,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  profiText: { fontSize: 10, color: '#fff', fontWeight: '700' },

  deleteBtn: { padding: 8 },
  deleteText: { fontSize: 20 },

  empty: {
    alignItems: 'center', marginTop: 80, paddingHorizontal: 40,
  },
  emptyIcon: { fontSize: 60, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: C.text, marginBottom: 8 },
  emptyText: { fontSize: 14, color: C.muted, textAlign: 'center' },
});
