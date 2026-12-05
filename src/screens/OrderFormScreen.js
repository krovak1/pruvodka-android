/**
 * OrderFormScreen – hlavní formulář průvodky
 * Věrná kopie PC verze (index.html), optimalizovaná pro dotyk
 *
 * Typy listů:
 *   ldtd  – LDTD s ABS hranou (materiál + hrana + ABCD olepení + rozměry)
 *   osb   – OSB/DTD/HDF (pouze materiál + rozměry, bez hrany)
 *   desky – Pracovní desky & parapety
 *   kusy  – Celé kusy (pouze materiál + ks)
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Modal, FlatList, Alert, Switch,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import {
  getOrder, saveOrder, saveOrderRows, getNextOrderNumber,
  searchMaterials, searchProducts, searchEdges, searchEdgeByDecor,
} from '../db';
import { printToPdf } from '../print';
import { printToDefaultPrinter } from '../netprint';

// ─── Barvy ───────────────────────────────────────────────────────────────────
const C = {
  primary:   '#E3000B',   // HORNBACH červená
  bg:        '#F5F5F5',
  card:      '#FFFFFF',
  border:    '#D0D0D0',
  text:      '#1A1A1A',
  muted:     '#777',
  edge:      '#1565C0',   // modrá pro ABS hranu
  badge:     '#E8F5E9',
  badgeText: '#2E7D32',
  profi:     '#FF6F00',
};

// ─── Typy listů ──────────────────────────────────────────────────────────────
const SHEET_TYPES = [
  { key: 'ldtd',  label: '🎨 LDTD s ABS (m² + bm hrany)' },
  { key: 'osb',   label: '📦 Ostatní materiál OSB/DTD/HDF (m²)' },
  { key: 'desky', label: '🪵 Desky, parapety, zástěny, lišty (bm)' },
  { key: 'kusy',  label: '📋 Celé kusy' },
];

function sheetHasEdge(type) { return type === 'ldtd'; }
function sheetHasDims(type) { return type !== 'kusy' && type !== 'desky'; }

// ─── Prázdný řádek ───────────────────────────────────────────────────────────
function emptyRow(kind = 'ldtd') {
  return {
    kind,
    _key:      Math.random().toString(36).slice(2),
    mat_name:  '',
    mat_code:  '',
    edge_name: '',
    edge_code: '',
    quantity:  '1',
    dim_a:     '',
    dim_b:     '',
    edge_sides: '',  // "ABCD" kombinace znaků
    amount:    '',   // desky: délka v metrech / ks (text jako v PC)
    note:      '',   // desky: poznámka
  };
}

// ─── Mini diagram stran (obdélník: C nahoře, A dole, B vpravo, D vlevo) ───────
function EdgeDiagram({ sides = '' }) {
  const col = ch => (sides.includes(ch) ? C.primary : '#D5D5D5');
  const T = 5; // tloušťka hrany
  return (
    <View style={{ width: 84, height: 62, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={styles.diagLetter}>C</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={styles.diagLetter}>D</Text>
        <View style={{
          width: 56, height: 34, backgroundColor: '#F2F2F2', marginHorizontal: 3,
          borderTopWidth: T, borderTopColor: col('C'),
          borderBottomWidth: T, borderBottomColor: col('A'),
          borderLeftWidth: T, borderLeftColor: col('D'),
          borderRightWidth: T, borderRightColor: col('B'),
        }} />
        <Text style={styles.diagLetter}>B</Text>
      </View>
      <Text style={styles.diagLetter}>A</Text>
    </View>
  );
}

// ─── Tlačítka ABCD ───────────────────────────────────────────────────────────
function EdgeSideButtons({ value = '', onChange }) {
  const toggle = s => {
    const next = value.includes(s)
      ? value.replace(s, '')
      : value + s;
    onChange(next);
  };
  return (
    <View style={styles.edgeBtns}>
      {['A','B','C','D'].map(s => (
        <TouchableOpacity
          key={s}
          style={[styles.edgeBtn, value.includes(s) && styles.edgeBtnActive]}
          onPress={() => toggle(s)}
          activeOpacity={0.7}
        >
          <Text style={[styles.edgeBtnText, value.includes(s) && styles.edgeBtnTextActive]}>{s}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

// ─── Autocomplete Input ───────────────────────────────────────────────────────
function AutoInput({ value, placeholder, onChangeText, onSelect, fetchFn, style }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);

  const handleChange = text => {
    onChangeText(text);
    clearTimeout(timer.current);
    if (text.length < 1) { setResults([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      const r = await fetchFn(text);
      setResults(r);
      setOpen(r.length > 0);
    }, 180);
  };

  const pick = item => {
    setOpen(false);
    setResults([]);
    onSelect(item);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.autoRow}>
        <TextInput
          style={[styles.autoInput, style]}
          value={value}
          onChangeText={handleChange}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          onFocus={() => { if (value.length > 0) handleChange(value); }}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
        />
        <TouchableOpacity
          style={styles.autoArrow}
          onPress={async () => {
            const r = await fetchFn('');
            setResults(r);
            setOpen(r.length > 0);
          }}
        >
          <Text style={{ color: C.muted }}>▼</Text>
        </TouchableOpacity>
      </View>
      {open && (
        <View style={styles.dropdown}>
          <FlatList
            data={results}
            keyExtractor={i => String(i.id)}
            keyboardShouldPersistTaps="always"
            style={{ maxHeight: 220 }}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.dropItem} onPress={() => pick(item)}>
                <Text style={styles.dropItemName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.dropItemCode}>{item.code}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}
    </View>
  );
}

// ─── +/- tlačítka pro počet kusů ─────────────────────────────────────────────
function QtyInput({ value, onChange }) {
  const qty = parseInt(value) || 1;
  const dec = () => onChange(String(Math.max(1, qty - 1)));
  const inc = () => onChange(String(qty + 1));
  return (
    <View style={styles.qtyRow}>
      <TouchableOpacity style={styles.qtyBtn} onPress={dec} activeOpacity={0.7}>
        <Text style={styles.qtyBtnText}>−</Text>
      </TouchableOpacity>
      <TextInput
        style={styles.qtyInput}
        value={String(qty)}
        onChangeText={v => onChange(v.replace(/[^0-9]/g, '') || '1')}
        keyboardType="numeric"
        textAlign="center"
        selectTextOnFocus
      />
      <TouchableOpacity style={styles.qtyBtn} onPress={inc} activeOpacity={0.7}>
        <Text style={styles.qtyBtnText}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

// ─── Jeden řádek ─────────────────────────────────────────────────────────────
function OrderRow({ row, onChange, onDelete, sheetType: defaultType, index }) {
  const sheetType = row.kind || defaultType;
  const hasEdge = sheetHasEdge(sheetType);
  const hasDims = sheetHasDims(sheetType);

  const set = (k, v) => onChange({ ...row, [k]: v });

  // Při výběru materiálu auto-načte odpovídající ABS hranu
  const handleSelectMaterial = async (item) => {
    let updated = { ...row, mat_name: item.name, mat_code: item.code };
    if (hasEdge && !row.edge_name) {
      try {
        const edge = await searchEdgeByDecor(item.name);
        if (edge) {
          updated = { ...updated, edge_name: edge.name, edge_code: edge.code };
        }
      } catch (_) {}
    }
    onChange(updated);
  };

  const m2 = () => {
    const a = parseFloat(row.dim_a) || 0;
    const b = parseFloat(row.dim_b) || 0;
    const q = parseInt(row.quantity) || 0;
    if (!a || !b || !q) return '';
    return ((a * b * q) / 1_000_000).toFixed(3);
  };

  const edgeMeters = () => {
    if (!hasEdge || !row.edge_sides) return '';
    const a = parseFloat(row.dim_a) || 0;
    const b = parseFloat(row.dim_b) || 0;
    const q = parseInt(row.quantity) || 0;
    if (!a || !b || !q) return '';
    let total = 0;
    if (row.edge_sides.includes('A')) total += a * q;
    if (row.edge_sides.includes('B')) total += b * q;
    if (row.edge_sides.includes('C')) total += a * q;
    if (row.edge_sides.includes('D')) total += b * q;
    return (total / 1000).toFixed(3);
  };

  return (
    <View style={styles.rowCard}>
      {/* Číslo + smazat */}
      <View style={styles.rowHeader}>
        <View style={styles.rowNum}><Text style={styles.rowNumText}>{index + 1}</Text></View>
        <Text style={styles.rowKind}>{(SHEET_TYPES.find(t => t.key === sheetType) || {}).label}</Text>
        <TouchableOpacity onPress={onDelete} style={styles.rowDelete}>
          <Text style={styles.rowDeleteText}>✕</Text>
        </TouchableOpacity>
      </View>

      {/* Materiál */}
      <View style={styles.fieldRow}>
        <Text style={styles.label}>{sheetType === 'desky' ? 'Výrobek (prodej na bm)' : 'Materiál (prodej na m²)'}</Text>
        <AutoInput
          value={row.mat_name}
          placeholder={sheetType === 'desky' ? 'Název výrobku…' : 'Vyberte nebo napište…'}
          fetchFn={sheetType === 'desky' ? searchProducts : searchMaterials}
          onChangeText={v => set('mat_name', v)}
          onSelect={handleSelectMaterial}
        />
      </View>
      {row.mat_code ? (
        <Text style={styles.codeLabel}>Kód: {row.mat_code}</Text>
      ) : null}

      {/* Hrana (jen LDTD) */}
      {hasEdge && (
        <>
          <View style={styles.fieldRow}>
            <Text style={styles.label}>ABS hrana (bm)</Text>
            <AutoInput
              value={row.edge_name}
              placeholder="Dekor hrany…"
              fetchFn={searchEdges}
              onChangeText={v => set('edge_name', v)}
              onSelect={item => onChange({ ...row, edge_name: item.name, edge_code: item.code })}
              style={{ color: C.edge }}
            />
          </View>
          {row.edge_code ? (
            <Text style={[styles.codeLabel, { color: C.edge }]}>Kód hrany: {row.edge_code}</Text>
          ) : null}

          {/* Olepení ABCD */}
          <View style={styles.edgeRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Olepení stran</Text>
              <EdgeSideButtons
                value={row.edge_sides}
                onChange={v => set('edge_sides', v)}
              />
            </View>
            <EdgeDiagram sides={row.edge_sides} />
          </View>
        </>
      )}

      {/* Rozměry + ks */}
      {sheetType === 'desky' ? (
        <View style={styles.dimsRow}>
          <View style={styles.dimField}>
            <Text style={styles.label}>Délka 1 kusu v bm</Text>
            <TextInput
              style={styles.dimInput}
              value={row.amount}
              onChangeText={v => set('amount', v)}
              keyboardType="numbers-and-punctuation"
              placeholder="např. 3,62"
              placeholderTextColor={C.muted}
            />
          </View>
          <View style={styles.dimField}>
            <Text style={styles.label}>Poznámka</Text>
            <TextInput
              style={styles.dimInput}
              value={row.note}
              onChangeText={v => set('note', v)}
              placeholder="Poznámka"
              placeholderTextColor={C.muted}
            />
          </View>
        </View>
      ) : hasDims ? (
        <View style={styles.dimsRow}>
          <View style={styles.dimField}>
            <Text style={styles.label}>Rozměr A (mm)</Text>
            <TextInput
              style={styles.dimInput}
              value={row.dim_a}
              onChangeText={v => set('dim_a', v)}
              keyboardType="numeric"
              placeholder="šířka"
              placeholderTextColor={C.muted}
            />
          </View>
          <View style={styles.dimField}>
            <Text style={styles.label}>Rozměr B (mm)</Text>
            <TextInput
              style={styles.dimInput}
              value={row.dim_b}
              onChangeText={v => set('dim_b', v)}
              keyboardType="numeric"
              placeholder="délka"
              placeholderTextColor={C.muted}
            />
          </View>
        </View>
      ) : null}
      {(
        <View style={styles.qtyWrap}>
          <Text style={styles.qtyLabel}>{sheetType === 'desky' ? 'Počet kusů (každý o dané délce)' : 'Počet kusů'}</Text>
          <QtyInput value={row.quantity} onChange={v => set('quantity', v)} />
        </View>
      )}

      {/* M² + metry hrany */}
      {hasDims && (
        <View style={styles.calcRow}>
          {m2() ? <Text style={styles.calcText}>📐 {m2()} m²</Text> : null}
          {hasEdge && edgeMeters() ? <Text style={styles.calcText}>📏 {edgeMeters()} bm hrany</Text> : null}
        </View>
      )}
    </View>
  );
}

// ─── Hlavní komponenta ────────────────────────────────────────────────────────
export default function OrderFormScreen({ route, navigation }) {
  const orderId = route?.params?.orderId || null;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [orderNumber, setOrderNumber] = useState('');
  const [customer, setCustomer] = useState('');
  const [isProfi, setIsProfi] = useState(false);
  const [sheetType, setSheetType] = useState('ldtd');
  const [chargeCuts, setChargeCuts] = useState(false);
  const [chargeGluing, setChargeGluing] = useState(false);
  const [rows, setRows] = useState([]);
  const [printing, setPrinting] = useState(false);
  const [addModal, setAddModal] = useState(false);

  const [typeModal, setTypeModal] = useState(false);

  // ─── Načti existující průvodku ─────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      if (orderId) {
        const o = await getOrder(orderId);
        if (o) {
          setOrderNumber(o.order_number);
          setCustomer(o.customer || '');
          setIsProfi(!!o.is_profi);
          setSheetType(o.sheet_type || 'ldtd');
          setChargeCuts(!!o.charge_cuts);
          setChargeGluing(!!o.charge_gluing);
          if (o.rows && o.rows.length > 0) {
            setRows(o.rows.map(r => ({
              ...r,
              _key:     r.id?.toString() || Math.random().toString(36).slice(2),
              kind:     r.kind || o.sheet_type || 'ldtd',
              amount:   r.amount || '',
              note:     r.note || '',
              quantity: String(r.quantity || 1),
              dim_a:    String(r.dim_a || ''),
              dim_b:    String(r.dim_b || ''),
            })));
          }
        }
      } else {
        const num = await getNextOrderNumber();
        setOrderNumber(num);
      }
      setLoading(false);
    })();
  }, [orderId]);

  useEffect(() => {
    navigation?.setOptions({
      title: orderId ? `Průvodka ${orderNumber}` : 'Nová průvodka',
    });
  }, [orderNumber, orderId]);

  // ─── Totály (podle druhu řádku) ───────────────────────────────────────────
  const kindOf = r => r.kind || sheetType;
  const totalKs = rows.reduce((s, r) => kindOf(r) === 'desky' ? s : s + (parseInt(r.quantity) || 0), 0);
  const totalM2 = rows.reduce((s, r) => {
    if (!sheetHasDims(kindOf(r))) return s;
    const a = parseFloat(r.dim_a) || 0;
    const b = parseFloat(r.dim_b) || 0;
    const q = parseInt(r.quantity) || 0;
    return s + (a * b * q) / 1_000_000;
  }, 0);
  const totalEdge = rows.reduce((s, r) => {
    if (!sheetHasEdge(kindOf(r)) || !r.edge_sides) return s;
    const a = parseFloat(r.dim_a) || 0;
    const b = parseFloat(r.dim_b) || 0;
    const q = parseInt(r.quantity) || 0;
    let m = 0;
    if (r.edge_sides.includes('A')) m += a * q;
    if (r.edge_sides.includes('B')) m += b * q;
    if (r.edge_sides.includes('C')) m += a * q;
    if (r.edge_sides.includes('D')) m += b * q;
    return s + m / 1000;
  }, 0);
  const hasKind = k => rows.some(r => kindOf(r) === k);
  const effectiveType = () => {
    const ks = [...new Set(rows.filter(r => r.mat_name || r.mat_code).map(kindOf))];
    return ks.length === 1 ? ks[0] : sheetType;
  };

  // ─── Uložit ────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!orderNumber.trim()) {
      Alert.alert('Chyba', 'Číslo průvodky nesmí být prázdné.');
      return;
    }
    setSaving(true);
    try {
      const id = await saveOrder({
        id: orderId || undefined,
        order_number: orderNumber,
        customer,
        is_profi: isProfi,
        sheet_type: effectiveType(),
        charge_cuts: chargeCuts,
        charge_gluing: chargeGluing,
        status: 'open',
      });
      await saveOrderRows(id, rows.map(r => ({
        ...r,
        quantity: parseInt(r.quantity) || 1,
        dim_a:    parseInt(r.dim_a) || 0,
        dim_b:    parseInt(r.dim_b) || 0,
      })));
      navigation?.goBack();
    } catch (e) {
      Alert.alert('Chyba při ukládání', e.message);
    } finally {
      setSaving(false);
    }
  };

  // ─── Tisk ──────────────────────────────────────────────────────────────────
  const buildPrintOrder = () => ({
    order_number: orderNumber,
    customer,
    is_profi: isProfi,
    sheet_type: effectiveType(),
    charge_cuts: chargeCuts,
    charge_gluing: chargeGluing,
    rows: rows.filter(r => r.mat_name || r.mat_code).map(r => ({
      ...r,
      kind:     kindOf(r),
      quantity: parseInt(r.quantity) || 1,
      dim_a:    parseInt(r.dim_a) || 0,
      dim_b:    parseInt(r.dim_b) || 0,
    })),
  });

  const handlePrint = async () => {
    try {
      await printToPdf(buildPrintOrder());
    } catch (e) {
      Alert.alert('Chyba tisku', e.message);
    }
  };

  const handlePrintDirect = async () => {
    setPrinting(true);
    try {
      const how = await printToDefaultPrinter(buildPrintOrder());
      if (how === 'network') Alert.alert('Odesláno', 'Průvodka byla odeslána na tiskárnu.');
    } catch (e) {
      Alert.alert('Tisk se nezdařil', e.message);
    } finally {
      setPrinting(false);
    }
  };

  // ─── Přidat artikl daného druhu (předvyplní z posledního stejného druhu) ──
  const addRow = (kind) => {
    setRows(prev => {
      const last = [...prev].reverse().find(r => (r.kind || sheetType) === kind && r.mat_name);
      const base = last ? {
        mat_name:   last.mat_name,
        mat_code:   last.mat_code,
        ...(kind === 'ldtd' ? {
          edge_name:  last.edge_name,
          edge_code:  last.edge_code,
          edge_sides: last.edge_sides,
        } : {}),
      } : {};
      return [...prev, { ...emptyRow(kind), ...base }];
    });
    setAddModal(false);
  };

  const updateRow = useCallback((key, newRow) => {
    setRows(prev => prev.map(r => r._key === key ? newRow : r));
  }, []);

  const deleteRow = useCallback((key) => {
    setRows(prev => prev.filter(r => r._key !== key));
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={C.primary} />
      </View>
    );
  }

  const sheetLabel = SHEET_TYPES.find(t => t.key === sheetType)?.label || sheetType;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: C.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">

        {/* ── Hlavička průvodky ──────────────────────────────────────────── */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Průvodka zboží</Text>

          {/* Číslo průvodky */}
          <View style={styles.headerRow}>
            <Text style={styles.headerLabel}>Číslo průvodky</Text>
            <TextInput
              style={styles.headerInput}
              value={orderNumber}
              onChangeText={setOrderNumber}
              placeholder="PRU-0001"
              placeholderTextColor={C.muted}
            />
          </View>

          {/* Zákazník + PROFI */}
          <View style={styles.headerRow}>
            <Text style={styles.headerLabel}>Zákazník</Text>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput
                style={[styles.headerInput, { flex: 1 }]}
                value={customer}
                onChangeText={setCustomer}
                placeholder="Jméno / firma"
                placeholderTextColor={C.muted}
              />
              <TouchableOpacity
                onPress={() => setIsProfi(p => !p)}
                style={[styles.profiBadge, isProfi && styles.profiBadgeActive]}
              >
                <Text style={[styles.profiBadgeText, isProfi && { color: '#fff' }]}>
                  {isProfi ? '⭐ PROFI' : 'PROFI'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Typ listu */}
          <TouchableOpacity style={styles.sheetTypeBtn} onPress={() => setTypeModal(true)}>
            <Text style={styles.sheetTypeBtnText}>{sheetLabel}</Text>
            <Text style={{ color: C.muted, marginLeft: 4 }}>▼</Text>
          </TouchableOpacity>

          {/* Přepínače */}
          <View style={styles.togglesRow}>
            <View style={styles.toggleItem}>
              <Switch
                value={chargeCuts}
                onValueChange={setChargeCuts}
                trackColor={{ true: C.primary }}
                thumbColor="#fff"
              />
              <Text style={styles.toggleLabel}>✂️ Účtovat řezy</Text>
            </View>
            {hasKind("ldtd") && (
              <View style={styles.toggleItem}>
                <Switch
                  value={chargeGluing}
                  onValueChange={setChargeGluing}
                  trackColor={{ true: C.primary }}
                  thumbColor="#fff"
                />
                <Text style={styles.toggleLabel}>🔧 Účtovat lepení</Text>
              </View>
            )}
          </View>
        </View>

        {/* ── Řádky ─────────────────────────────────────────────────────── */}
        {rows.map((row, idx) => (
          <OrderRow
            key={row._key}
            row={row}
            index={idx}
            sheetType={sheetType}
            onChange={newRow => updateRow(row._key, newRow)}
            onDelete={() => deleteRow(row._key)}
          />
        ))}

        {rows.length === 0 && (
          <Text style={{ textAlign: 'center', color: C.muted, marginVertical: 14, paddingHorizontal: 20 }}>
            Průvodka je prázdná – klepněte na „Přidat artikl“ a vyberte druh.
          </Text>
        )}

        <TouchableOpacity style={styles.addBtn} onPress={() => setAddModal(true)}>
          <Text style={styles.addBtnText}>➕ Přidat artikl</Text>
        </TouchableOpacity>

        {/* ── Souhrn ────────────────────────────────────────────────────── */}
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>CELKEM</Text>
          {totalKs > 0 && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Počet kusů:</Text>
              <Text style={styles.summaryVal}>{totalKs} ks</Text>
            </View>
          )}
          {(hasKind('ldtd') || hasKind('osb')) && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Plocha:</Text>
              <Text style={styles.summaryVal}>{totalM2.toFixed(3)} m²</Text>
            </View>
          )}
          {totalEdge > 0 && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Hrany celkem:</Text>
              <Text style={styles.summaryVal}>{totalEdge.toFixed(3)} bm</Text>
            </View>
          )}
          {hasKind('desky') && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Desky / parapety / lišty (bm):</Text>
              <Text style={styles.summaryVal}>{rows.filter(r => kindOf(r) === 'desky' && r.mat_name && r.amount).length} pol.</Text>
            </View>
          )}
        </View>

        {/* ── Tlačítka ──────────────────────────────────────────────────── */}
        <View style={styles.actions}>
          <TouchableOpacity style={styles.btnPrint} onPress={handlePrint}>
            <Text style={styles.btnPrintText}>📄 PDF</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnPrint, { backgroundColor: '#1565C0' }, printing && { opacity: 0.6 }]}
            onPress={handlePrintDirect}
            disabled={printing}
          >
            <Text style={styles.btnPrintText}>{printing ? 'Tisknu…' : '🖨️ Tisk'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnSave, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving}
          >
            <Text style={styles.btnSaveText}>{saving ? 'Ukládám…' : '💾 Uložit'}</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 60 }} />
      </ScrollView>

      {/* ── Modal: co přidat ──────────────────────────────────────────── */}
      <Modal visible={addModal} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setAddModal(false)} activeOpacity={1}>
          <View style={styles.typeModalBox}>
            <Text style={styles.typeModalTitle}>Přidat artikl</Text>
            {SHEET_TYPES.map(t => (
              <TouchableOpacity key={t.key} style={styles.typeModalItem} onPress={() => addRow(t.key)}>
                <Text style={styles.typeModalLabel}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ── Modal: výběr typu listu ───────────────────────────────────── */}
      <Modal visible={typeModal} transparent animationType="slide">
        <TouchableOpacity
          style={styles.modalOverlay}
          onPress={() => setTypeModal(false)}
          activeOpacity={1}
        >
          <View style={styles.typeModalBox}>
            <Text style={styles.typeModalTitle}>Výchozí druh artiklu</Text>
            {SHEET_TYPES.map(t => (
              <TouchableOpacity
                key={t.key}
                style={[styles.typeModalItem, sheetType === t.key && styles.typeModalItemActive]}
                onPress={() => {
                  setSheetType(t.key);
                  setRows(prev => prev.map(r => (r.mat_name || r.mat_code) ? r : { ...r, kind: t.key }));
                  setTypeModal(false);
                }}
              >
                <Text style={[styles.typeModalLabel, sheetType === t.key && styles.typeModalLabelActive]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

// ─── Styly ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Hlavička
  header: {
    backgroundColor: C.card,
    margin: 10,
    borderRadius: 10,
    padding: 14,
    elevation: 2,
    shadowColor: '#000', shadowOpacity: 0.07, shadowRadius: 4, shadowOffset: { height: 2 },
  },
  headerTitle: {
    fontSize: 20, fontWeight: '700', color: C.primary, marginBottom: 12,
    textAlign: 'center',
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8,
  },
  headerLabel: { fontSize: 13, color: C.muted, width: 100 },
  headerInput: {
    flex: 1, borderBottomWidth: 1, borderColor: C.border,
    fontSize: 15, color: C.text, paddingVertical: 4, paddingHorizontal: 2,
  },
  profiBadge: {
    borderWidth: 1.5, borderColor: C.profi, borderRadius: 6,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  profiBadgeActive: { backgroundColor: C.profi },
  profiBadgeText: { fontSize: 12, fontWeight: '700', color: C.profi },

  sheetTypeBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#F5F5F5', borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 8, marginVertical: 6,
  },
  sheetTypeBtnText: { flex: 1, fontSize: 14, fontWeight: '600', color: C.text },

  togglesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 6 },
  toggleItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toggleLabel: { fontSize: 13, color: C.text },

  // Řádky
  rowCard: {
    backgroundColor: C.card,
    marginHorizontal: 10, marginBottom: 8,
    borderRadius: 10, padding: 12,
    elevation: 1,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { height: 1 },
  },
  rowHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 8,
  },
  rowNum: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: C.primary, justifyContent: 'center', alignItems: 'center',
  },
  rowNumText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  rowKind: { flex: 1, marginLeft: 10, fontSize: 12, color: C.muted, fontWeight: '600' },
  rowDelete: { padding: 4 },
  rowDeleteText: { fontSize: 18, color: '#B00' },

  fieldRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 2, gap: 6 },
  label: { fontSize: 11, color: C.muted, marginBottom: 2, marginTop: 6 },
  codeLabel: { fontSize: 11, color: C.muted, marginLeft: 4, marginBottom: 4 },

  // Autocomplete
  autoRow: {
    flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: 1, borderColor: C.border,
    flex: 1,
  },
  autoInput: {
    flex: 1, fontSize: 14, color: C.text,
    paddingVertical: 6, paddingHorizontal: 2,
  },
  autoArrow: { paddingHorizontal: 8 },
  dropdown: {
    position: 'absolute', top: 36, left: 0, right: 0,
    backgroundColor: C.card,
    borderWidth: 1, borderColor: C.border,
    borderRadius: 6, zIndex: 999, elevation: 10,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6,
  },
  dropItem: {
    paddingHorizontal: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderColor: '#EEE',
  },
  dropItemName: { fontSize: 13, color: C.text },
  dropItemCode: { fontSize: 11, color: C.muted },

  // Hrany ABCD
  edgeRow: {
    flexDirection: 'row', alignItems: 'center',
    marginVertical: 6, gap: 8,
  },
  edgeBtns: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  edgeBtn: {
    width: 42, height: 42, borderRadius: 8,
    borderWidth: 2, borderColor: C.border,
    justifyContent: 'center', alignItems: 'center',
    backgroundColor: '#F9F9F9',
  },
  edgeBtnActive: { borderColor: C.edge, backgroundColor: '#E3F2FD' },
  edgeBtnText: { fontSize: 16, fontWeight: '700', color: C.muted },
  edgeBtnTextActive: { color: C.edge },

  diagLetter: { fontSize: 9, fontWeight: '700', color: C.muted, lineHeight: 11 },

  // Mini diagram (původní styly)
  diagram: { width: 60, height: 60, position: 'relative' },
  diagTop: {
    position: 'absolute', top: 0, left: 10, right: 10, height: 14,
    backgroundColor: C.edge, borderRadius: 3,
    justifyContent: 'center', alignItems: 'center',
  },
  diagBottom: {
    position: 'absolute', bottom: 0, left: 10, right: 10, height: 14,
    backgroundColor: C.edge, borderRadius: 3,
    justifyContent: 'center', alignItems: 'center',
  },
  diagMiddle: {
    position: 'absolute', top: 14, bottom: 14, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center',
  },
  diagLeft: {
    width: 14, alignSelf: 'stretch',
    backgroundColor: C.edge, borderRadius: 3,
    justifyContent: 'center', alignItems: 'center',
  },
  diagRight: {
    width: 14, alignSelf: 'stretch',
    backgroundColor: C.edge, borderRadius: 3,
    justifyContent: 'center', alignItems: 'center',
  },
  diagCenter: { flex: 1, backgroundColor: '#E0E0E0', margin: 1 },
  diagSide: {},
  diagLabel: { fontSize: 8, color: '#fff', fontWeight: '700' },

  // Rozměry
  dimsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  dimField: { flex: 1 },
  dimFieldSm: { width: 60 },
  dimInput: {
    borderBottomWidth: 1, borderColor: C.border,
    fontSize: 15, color: C.text,
    paddingVertical: 4, textAlign: 'center',
  },
  calcRow: { flexDirection: 'row', gap: 12, marginTop: 6 },
  calcText: { fontSize: 12, color: C.muted, fontWeight: '600' },

  // +/- počet kusů
  qtyWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  qtyLabel: { fontSize: 14, fontWeight: '700', color: C.text },
  qtyRow: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 2, borderColor: C.primary, borderRadius: 12,
    overflow: 'hidden', height: 52,
  },
  qtyBtn: {
    width: 56, height: 52,
    backgroundColor: C.primary,
    justifyContent: 'center', alignItems: 'center',
  },
  qtyBtnText: { fontSize: 30, fontWeight: '700', color: '#fff', lineHeight: 34 },
  qtyInput: {
    width: 76, fontSize: 24, fontWeight: '800',
    color: C.text, textAlign: 'center',
    paddingVertical: 0, backgroundColor: '#fff',
  },

  // Přidat tlačítko
  addBtn: {
    marginHorizontal: 10, marginVertical: 4,
    backgroundColor: C.card,
    borderRadius: 10, padding: 14,
    alignItems: 'center', elevation: 1,
    borderWidth: 1.5, borderColor: C.border, borderStyle: 'dashed',
  },
  addBtnText: { fontSize: 15, color: C.primary, fontWeight: '600' },

  // Souhrn
  summary: {
    backgroundColor: C.card,
    margin: 10, borderRadius: 10, padding: 14,
    elevation: 1,
    borderLeftWidth: 4, borderLeftColor: C.primary,
  },
  summaryTitle: {
    fontSize: 13, fontWeight: '700', color: C.muted,
    letterSpacing: 1, marginBottom: 8,
  },
  summaryRow: {
    flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4,
  },
  summaryLabel: { fontSize: 14, color: C.text },
  summaryVal: { fontSize: 14, fontWeight: '700', color: C.text },

  // Akce
  actions: {
    flexDirection: 'row', marginHorizontal: 10, gap: 10, marginBottom: 4,
  },
  btnPrint: {
    flex: 1, backgroundColor: '#555',
    borderRadius: 10, padding: 14,
    alignItems: 'center',
  },
  btnPrintText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnSave: {
    flex: 2, backgroundColor: C.primary,
    borderRadius: 10, padding: 14,
    alignItems: 'center',
  },
  btnSaveText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // Modal typ
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  typeModalBox: {
    backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, paddingBottom: 36,
  },
  typeModalTitle: {
    fontSize: 16, fontWeight: '700', color: C.text,
    marginBottom: 16, textAlign: 'center',
  },
  typeModalItem: {
    padding: 14, borderRadius: 10, marginBottom: 8,
    backgroundColor: '#F5F5F5',
  },
  typeModalItemActive: { backgroundColor: C.primary },
  typeModalLabel: { fontSize: 15, color: C.text, fontWeight: '500' },
  typeModalLabelActive: { color: '#fff', fontWeight: '700' },
});
