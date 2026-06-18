// APEX // MKT — React Native (Expo) app.
// Same logic as the web app: track cars, fetch live US market pricing from
// apex-market-api, rank best -> worst by value. No API keys on-device.
//
// Set MARKET_API below to your backend URL.
//   - Local dev on a physical device: your computer's LAN IP, e.g. http://10.0.0.190:8787
//   - Production: your Render URL, e.g. https://apex-market-api.onrender.com

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  SafeAreaView, View, Text, TextInput, TouchableOpacity, FlatList,
  StyleSheet, ActivityIndicator, Modal, StatusBar, Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const MARKET_API = "https://apex-market-api.onrender.com";
const STORAGE_KEY = "apex_terminal_garage_v2";

/* ---------- palette (APEX Terminal) ---------- */
const C = {
  bg: "#071B1E",
  panel: "#0A2A28",
  panel2: "#103F46",
  border: "#1C4F54",
  text: "#F2EDE1",
  muted: "#AFC4BA",
  faint: "#6F8881",
  green: "#5FCFA0",
  greenBright: "#7FE6B8",
  amber: "#D8C08A",
  red: "#C45B5B",
  cyan: "#D8C08A",
};

const TIERS = {
  great: { word: "GREAT DEAL", color: "#7FE6B8" },
  below: { word: "BELOW MARKET", color: "#5FCFA0" },
  market: { word: "AT MARKET", color: "#D8C08A" },
  above: { word: "ABOVE MARKET", color: "#C9A24B" },
  over: { word: "OVERPRICED", color: "#C45B5B" },
};

/* ---------- helpers ---------- */
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const usd = (n) =>
  n == null || !Number.isFinite(n)
    ? "—"
    : "$" + Math.round(n).toLocaleString("en-US");

/* ---------- deal scoring (shared with web) ---------- */
function computeBest(car) {
  const target = car.targetPrice != null ? Number(car.targetPrice) : null;
  const low = car.market?.low ?? null;
  if (target != null && low != null) return Math.min(target, low);
  if (target != null) return target;
  if (low != null) return low;
  return null;
}
function computeValue(car, best) {
  const avg = car.market?.average;
  if (avg == null || best == null) return null;
  return (avg - best) / avg;
}
function dealKey(car, best) {
  const m = car.market;
  if (!m || best == null) return null;
  if (best <= m.low) return "great";
  if (best < m.average * 0.99) return "below";
  if (best <= m.average * 1.02) return "market";
  if (best <= m.high) return "above";
  return "over";
}

/* ---------- live data ---------- */
async function fetchMarketData(car) {
  if (!MARKET_API) throw new Error("MARKET_API not configured");
  const params = new URLSearchParams({
    year: String(car.year || ""),
    make: car.make || "",
    model: car.model || "",
    trim: car.trim || "",
    condition: car.condition || "",
    mileage: car.mileage != null ? String(car.mileage) : "",
  });
  const res = await fetch(`${MARKET_API}/api/market?${params}`);
  if (!res.ok) {
    if (res.status === 404) throw new Error("no market data for this vehicle");
    throw new Error("market api " + res.status);
  }
  const m = await res.json();
  if (![m.low, m.average, m.high].every((n) => Number.isFinite(n)))
    throw new Error("no data");
  return {
    low: Math.round(m.low),
    average: Math.round(m.average),
    high: Math.round(m.high),
    currency: m.currency || "USD",
    asOf: m.asOf || new Date().toISOString(),
    note: m.note || "",
    sources: Array.isArray(m.sources) ? m.sources.slice(0, 4) : [],
  };
}

/* ---------- range bar ---------- */
function RangeBar({ market, best }) {
  const { low, average, high } = market;
  const span = Math.max(high - low, 1);
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const avgPos = clamp((average - low) / span) * 100;
  const bestPos = best == null ? avgPos : clamp((best - low) / span) * 100;
  return (
    <View style={{ marginTop: 11 }}>
      <View style={styles.rangeLabels}>
        <Text style={styles.rangeEdge}>{usd(low)}</Text>
        <Text style={[styles.rangeEdge, { color: C.muted }]}>MARKET RANGE</Text>
        <Text style={styles.rangeEdge}>{usd(high)}</Text>
      </View>
      <View style={styles.rangeTrack}>
        <View style={[styles.rangeAvg, { left: `${avgPos}%` }]} />
        <View style={[styles.rangeDot, { left: `${bestPos}%` }]} />
      </View>
    </View>
  );
}

/* ---------- car card ---------- */
function CarCard({ car, rank, isTop, onRefresh, onEdit, onRemove }) {
  const best = computeBest(car);
  const value = computeValue(car, best);
  const tier = dealKey(car, best);
  const sym = `${(car.make || "").slice(0, 3).toUpperCase()}·${(car.model || "")
    .slice(0, 4)
    .toUpperCase()}·${String(car.year || "").slice(2)}`;

  return (
    <View style={[styles.card, isTop && styles.cardTop]}>
      {isTop && (
        <View style={styles.topBadge}>
          <Text style={styles.topBadgeText}>♔ BEST VALUE</Text>
        </View>
      )}
      <View style={styles.cardHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sym}>
            {String(rank).padStart(2, "0")}  {sym}
          </Text>
          <Text style={styles.title}>
            {car.year} {car.make} {car.model}
          </Text>
          <View style={styles.metaRow}>
            {!!car.trim && <Text style={styles.meta}>{car.trim}</Text>}
            <Text style={styles.tag}>{(car.condition || "").toUpperCase()}</Text>
            {car.condition === "used" && car.mileage != null && (
              <Text style={styles.meta}>
                {Number(car.mileage).toLocaleString()} mi
              </Text>
            )}
          </View>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.price}>{usd(best)}</Text>
          <Text style={styles.priceLabel}>
            {car.market ? "BEST US PRICE" : "YOUR PRICE"}
          </Text>
        </View>
      </View>

      {car.marketStatus === "loading" && (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={C.greenBright} />
          <Text style={styles.loadingText}>  fetching live US market…</Text>
        </View>
      )}

      {car.marketStatus === "error" && (
        <View style={styles.statusRow}>
          <Text style={styles.errText}>⚠ {car.marketError || "fetch failed"}</Text>
          <TouchableOpacity onPress={() => onRefresh(car)}>
            <Text style={styles.retry}>  retry ▸</Text>
          </TouchableOpacity>
        </View>
      )}

      {car.market && tier && (
        <>
          <View style={styles.tierRow}>
            <Text style={[styles.tierWord, { color: TIERS[tier].color }]}>
              {value != null
                ? `${value >= 0 ? "▼ " : "▲ "}${Math.abs(value * 100).toFixed(1)}%  ·  `
                : ""}
              {TIERS[tier].word}
            </Text>
          </View>
          <RangeBar market={car.market} best={best} />
          <View style={styles.sourceRow}>
            <Text style={styles.source}>
              {(car.market.sources?.[0] || "market").toUpperCase()}
            </Text>
            <View style={styles.iconRow}>
              <TouchableOpacity onPress={() => onRefresh(car)}>
                <Text style={styles.iconBtn}>↻</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onEdit(car)}>
                <Text style={styles.iconBtn}>✎</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onRemove(car.id)}>
                <Text style={[styles.iconBtn, { color: C.red }]}>🗑</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      )}

      {!car.market && car.marketStatus !== "loading" && car.marketStatus !== "error" && (
        <TouchableOpacity style={styles.fetchBtn} onPress={() => onRefresh(car)}>
          <Text style={styles.fetchBtnText}>⌕ FETCH LIVE US MARKET ▸</Text>
        </TouchableOpacity>
      )}

      {!car.market && (
        <View style={[styles.iconRow, { marginTop: 10, justifyContent: "flex-end" }]}>
          <TouchableOpacity onPress={() => onEdit(car)}>
            <Text style={styles.iconBtn}>✎</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onRemove(car.id)}>
            <Text style={[styles.iconBtn, { color: C.red }]}>🗑</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

/* ---------- add / edit modal ---------- */
const EMPTY = {
  year: "", make: "", model: "", trim: "",
  condition: "new", mileage: "", targetPrice: "", source: "",
};

function EditModal({ visible, initial, onClose, onSave }) {
  const [d, setD] = useState(EMPTY);
  useEffect(() => {
    if (visible) setD(initial ? { ...EMPTY, ...stringify(initial) } : EMPTY);
  }, [visible, initial]);
  const set = (k, v) => setD((s) => ({ ...s, [k]: v }));
  const canSave = d.year && d.make && d.model;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>
              ▸ {initial ? "EDIT VEHICLE" : "ADD VEHICLE"}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.iconBtn}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Field label="YEAR" style={{ width: 92 }}>
              <TextInput
                style={styles.input} keyboardType="number-pad" placeholder="2024"
                placeholderTextColor={C.faint} value={d.year}
                onChangeText={(t) => set("year", t.replace(/[^0-9]/g, "").slice(0, 4))}
              />
            </Field>
            <Field label="MAKE" style={{ flex: 1 }}>
              <TextInput
                style={styles.input} placeholder="Honda" placeholderTextColor={C.faint}
                value={d.make} onChangeText={(t) => set("make", t)}
              />
            </Field>
          </View>
          <Field label="MODEL">
            <TextInput
              style={styles.input} placeholder="Civic" placeholderTextColor={C.faint}
              value={d.model} onChangeText={(t) => set("model", t)}
            />
          </Field>
          <Field label="TRIM (optional)">
            <TextInput
              style={styles.input} placeholder="Type R" placeholderTextColor={C.faint}
              value={d.trim} onChangeText={(t) => set("trim", t)}
            />
          </Field>
          <Field label="CONDITION">
            <View style={{ flexDirection: "row", gap: 8 }}>
              {["new", "used"].map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.seg, d.condition === c && styles.segOn]}
                  onPress={() => set("condition", c)}
                >
                  <Text style={[styles.segText, d.condition === c && styles.segTextOn]}>
                    {c.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </Field>
          {d.condition === "used" && (
            <Field label="MILEAGE">
              <TextInput
                style={styles.input} keyboardType="number-pad" placeholder="32,000"
                placeholderTextColor={C.faint} value={d.mileage}
                onChangeText={(t) => set("mileage", t.replace(/[^0-9]/g, ""))}
              />
            </Field>
          )}
          <Field label="YOUR PRICE / TARGET (optional)">
            <TextInput
              style={styles.input} keyboardType="number-pad" placeholder="e.g. 41500"
              placeholderTextColor={C.faint} value={d.targetPrice}
              onChangeText={(t) => set("targetPrice", t.replace(/[^0-9]/g, ""))}
            />
          </Field>

          <TouchableOpacity
            style={[styles.primary, !canSave && { opacity: 0.4 }]}
            disabled={!canSave}
            onPress={() => onSave(d)}
          >
            <Text style={styles.primaryText}>
              {initial ? "SAVE CHANGES" : "ADD TO WATCHLIST"}
            </Text>
          </TouchableOpacity>
          {!canSave && (
            <Text style={styles.hint}>year, make & model required</Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

function stringify(car) {
  return {
    ...car,
    year: car.year != null ? String(car.year) : "",
    mileage: car.mileage != null ? String(car.mileage) : "",
    targetPrice: car.targetPrice != null ? String(car.targetPrice) : "",
  };
}

function Field({ label, style, children }) {
  return (
    <View style={[{ marginTop: 12 }, style]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

/* ---------- app ---------- */
export default function App() {
  const [cars, setCars] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [sort, setSort] = useState("value");
  const [modal, setModal] = useState({ open: false, car: null });

  // load
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) setCars(JSON.parse(raw));
      } catch {}
      setLoaded(true);
    })();
  }, []);

  // persist
  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cars)).catch(() => {});
  }, [cars, loaded]);

  const refresh = useCallback(async (car) => {
    setCars((cs) =>
      cs.map((c) => (c.id === car.id ? { ...c, marketStatus: "loading" } : c))
    );
    try {
      const market = await fetchMarketData(car);
      setCars((cs) =>
        cs.map((c) =>
          c.id === car.id ? { ...c, market, marketStatus: "ok", marketError: null } : c
        )
      );
    } catch (e) {
      setCars((cs) =>
        cs.map((c) =>
          c.id === car.id
            ? { ...c, marketStatus: "error", marketError: e.message }
            : c
        )
      );
    }
  }, []);

  const save = useCallback(
    (form) => {
      const norm = {
        year: form.year ? Number(form.year) : null,
        make: form.make.trim(),
        model: form.model.trim(),
        trim: form.trim.trim(),
        condition: form.condition,
        mileage: form.mileage ? Number(form.mileage) : null,
        targetPrice: form.targetPrice ? Number(form.targetPrice) : null,
        source: form.source?.trim() || "",
      };
      if (modal.car) {
        const updated = { ...modal.car, ...norm, market: null, marketStatus: "idle" };
        setCars((cs) => cs.map((c) => (c.id === updated.id ? updated : c)));
        setModal({ open: false, car: null });
        refresh(updated);
      } else {
        const car = { id: uid(), ...norm, market: null, marketStatus: "idle", createdAt: Date.now() };
        setCars((cs) => [car, ...cs]);
        setModal({ open: false, car: null });
        refresh(car);
      }
    },
    [modal, refresh]
  );

  const remove = useCallback((id) => setCars((cs) => cs.filter((c) => c.id !== id)), []);

  const ranked = useMemo(() => {
    const withScores = cars.map((c) => {
      const best = computeBest(c);
      return { ...c, _best: best, _value: computeValue(c, best) };
    });
    const arr = [...withScores];
    if (sort === "recent") arr.sort((a, b) => b.createdAt - a.createdAt);
    else if (sort === "price")
      arr.sort((a, b) => (a._best ?? Infinity) - (b._best ?? Infinity) || b.createdAt - a.createdAt);
    else
      arr.sort((a, b) => (b._value ?? -Infinity) - (a._value ?? -Infinity) || b.createdAt - a.createdAt);
    return arr;
  }, [cars, sort]);

  const topId = useMemo(() => {
    const withV = cars
      .map((c) => ({ id: c.id, v: computeValue(c, computeBest(c)), t: dealKey(c, computeBest(c)) }))
      .filter((x) => x.v != null)
      .sort((a, b) => b.v - a.v);
    return withV[0] && ["great", "below", "market"].includes(withV[0].t) ? withV[0].id : null;
  }, [cars]);

  const priced = cars.filter((c) => c.market).length;
  const topDeal = useMemo(() => {
    const vals = cars.map((c) => computeValue(c, computeBest(c))).filter((v) => v != null);
    return vals.length ? Math.max(...vals) : null;
  }, [cars]);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "baseline" }}>
          <Text style={styles.brand}>APEX</Text>
          <Text style={styles.brandMkt}> //MKT</Text>
          <View style={styles.live}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
        </View>
        <Text style={styles.tagline}>▸ us national market feed · cars ranked by value</Text>

        <View style={styles.stats}>
          <Stat label="TRACKED" value={String(cars.length)} />
          <Stat label="PRICED" value={`${priced}/${cars.length}`} />
          <Stat
            label="TOP DEAL"
            value={topDeal != null ? `${topDeal >= 0 ? "−" : "+"}${Math.abs(topDeal * 100).toFixed(1)}%` : "—"}
            color={topDeal != null && topDeal > 0 ? C.greenBright : C.muted}
          />
        </View>
      </View>

      {cars.length > 0 && (
        <View style={styles.sortRow}>
          {[
            ["value", "BEST VALUE"],
            ["price", "LOW PRICE"],
            ["recent", "RECENT"],
          ].map(([k, l]) => (
            <TouchableOpacity
              key={k}
              style={[styles.sortTab, sort === k && styles.sortTabOn]}
              onPress={() => setSort(k)}
            >
              <Text style={[styles.sortText, sort === k && styles.sortTextOn]}>{l}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {cars.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>[ NO VEHICLES IN WATCHLIST ]</Text>
          <Text style={styles.emptyText}>
            Add a vehicle and APEX pulls its current US market price, then ranks
            your list best → worst by value.
          </Text>
          <TouchableOpacity style={styles.primary} onPress={() => setModal({ open: true, car: null })}>
            <Text style={styles.primaryText}>+ ADD VEHICLE</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() =>
              save({ ...EMPTY, year: "2024", make: "Honda", model: "Civic", trim: "Type R" })
            }
          >
            <Text style={styles.sampleLink}>load sample ▸ 2024 Honda Civic Type R</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={ranked}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: 14, paddingBottom: 100 }}
          renderItem={({ item, index }) => (
            <CarCard
              car={item}
              rank={index + 1}
              isTop={item.id === topId}
              onRefresh={refresh}
              onEdit={(car) => setModal({ open: true, car })}
              onRemove={remove}
            />
          )}
        />
      )}

      {cars.length > 0 && (
        <TouchableOpacity style={styles.fab} onPress={() => setModal({ open: true, car: null })}>
          <Text style={styles.fabText}>＋ ADD</Text>
        </TouchableOpacity>
      )}

      <EditModal
        visible={modal.open}
        initial={modal.car}
        onClose={() => setModal({ open: false, car: null })}
        onSave={save}
      />
    </SafeAreaView>
  );
}

function Stat({ label, value, color }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, color && { color }]}>{value}</Text>
    </View>
  );
}

/* ---------- styles ---------- */
const mono = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });
// Regal serif display face for headings/prices (Emerald Dynasty theme).
// Dependency-free, runs out of the box. For exact parity with the web app's
// 'Cormorant Garamond', load '@expo-google-fonts/cormorant-garamond' and swap this.
const serif = Platform.select({ ios: "Georgia", android: "serif", default: "serif" });
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  brand: { color: C.text, fontSize: 28, fontWeight: "700", letterSpacing: 1, fontFamily: serif },
  brandMkt: { color: C.greenBright, fontSize: 16, fontWeight: "700", fontFamily: mono },
  live: { flexDirection: "row", alignItems: "center", marginLeft: "auto" },
  liveDot: { width: 7, height: 7, borderRadius: 7, backgroundColor: C.greenBright, marginRight: 5 },
  liveText: { color: C.greenBright, fontSize: 10, fontFamily: mono, letterSpacing: 1 },
  tagline: { color: C.faint, fontSize: 11, fontFamily: mono, marginTop: 4 },
  stats: { flexDirection: "row", gap: 10, marginTop: 14 },
  stat: { flex: 1, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 11 },
  statLabel: { color: C.faint, fontSize: 9, fontFamily: mono, letterSpacing: 1 },
  statValue: { color: C.text, fontSize: 21, fontWeight: "700", marginTop: 3, fontFamily: serif },

  sortRow: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingTop: 12 },
  sortTab: { flex: 1, paddingVertical: 9, borderRadius: 9, borderWidth: 1, borderColor: C.border, alignItems: "center", backgroundColor: C.panel },
  sortTabOn: { borderColor: C.greenBright, backgroundColor: "rgba(127,230,184,0.08)" },
  sortText: { color: C.muted, fontSize: 10.5, fontFamily: mono, letterSpacing: 0.5 },
  sortTextOn: { color: C.greenBright },

  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30 },
  emptyTitle: { color: C.muted, fontFamily: mono, fontSize: 13, letterSpacing: 1 },
  emptyText: { color: C.faint, textAlign: "center", marginTop: 12, lineHeight: 20, fontSize: 13 },

  card: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 16, marginBottom: 12 },
  cardTop: { borderColor: C.greenBright, shadowColor: C.greenBright, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  topBadge: { position: "absolute", top: -1, left: 16, backgroundColor: C.greenBright, paddingHorizontal: 9, paddingVertical: 3, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  topBadgeText: { color: "#04120c", fontSize: 9.5, fontWeight: "800", fontFamily: mono, letterSpacing: 0.5 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", marginTop: 6 },
  sym: { color: C.faint, fontFamily: mono, fontSize: 10.5, letterSpacing: 0.5 },
  title: { color: C.text, fontSize: 20, fontWeight: "700", marginTop: 2, fontFamily: serif },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5, flexWrap: "wrap" },
  meta: { color: C.muted, fontSize: 11, fontFamily: mono },
  tag: { color: C.cyan, fontSize: 9.5, fontFamily: mono, borderWidth: 1, borderColor: C.border, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  price: { color: C.text, fontSize: 24, fontWeight: "700", fontFamily: serif },
  priceLabel: { color: C.faint, fontSize: 9, fontFamily: mono, letterSpacing: 0.5, marginTop: 1 },

  statusRow: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  loadingText: { color: C.muted, fontFamily: mono, fontSize: 11 },
  errText: { color: C.amber, fontFamily: mono, fontSize: 11 },
  retry: { color: C.cyan, fontFamily: mono, fontSize: 11 },

  tierRow: { marginTop: 12 },
  tierWord: { fontFamily: mono, fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },

  rangeLabels: { flexDirection: "row", justifyContent: "space-between", marginBottom: 5 },
  rangeEdge: { color: C.faint, fontSize: 9.5, fontFamily: mono },
  rangeTrack: { height: 6, borderRadius: 6, backgroundColor: C.panel2, position: "relative", overflow: "visible" },
  rangeAvg: { position: "absolute", top: -3, width: 2, height: 12, backgroundColor: C.muted, borderRadius: 2 },
  rangeDot: { position: "absolute", top: -3, width: 12, height: 12, borderRadius: 12, backgroundColor: C.greenBright, marginLeft: -6, shadowColor: C.greenBright, shadowOpacity: 0.45, shadowRadius: 6 },

  sourceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 13 },
  source: { color: C.faint, fontSize: 9.5, fontFamily: mono, letterSpacing: 0.5 },
  iconRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  iconBtn: { color: C.muted, fontSize: 16 },

  fetchBtn: { marginTop: 12 },
  fetchBtnText: { color: C.green, fontFamily: mono, fontSize: 11 },

  fab: { position: "absolute", right: 18, bottom: 28, backgroundColor: C.greenBright, borderRadius: 14, paddingHorizontal: 20, paddingVertical: 14, shadowColor: C.greenBright, shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  fabText: { color: "#04120c", fontWeight: "800", fontFamily: mono, fontSize: 13, letterSpacing: 0.5 },

  overlay: { flex: 1, backgroundColor: "rgba(7,27,30,0.72)", justifyContent: "flex-end" },
  sheet: { backgroundColor: C.panel, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: C.border, padding: 18, paddingBottom: 34 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { color: C.green, fontFamily: mono, fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  fieldLabel: { color: C.faint, fontSize: 9.5, fontFamily: mono, letterSpacing: 0.5, marginBottom: 5 },
  input: { backgroundColor: C.panel2, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, color: C.text, fontFamily: mono, fontSize: 14 },
  seg: { flex: 1, paddingVertical: 11, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: "center", backgroundColor: C.panel2 },
  segOn: { borderColor: C.greenBright, backgroundColor: "rgba(127,230,184,0.08)" },
  segText: { color: C.muted, fontFamily: mono, fontSize: 12 },
  segTextOn: { color: C.greenBright },

  primary: { backgroundColor: C.greenBright, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 18 },
  primaryText: { color: "#04120c", fontWeight: "800", fontFamily: mono, fontSize: 13, letterSpacing: 0.5 },
  hint: { color: C.amber, fontSize: 10, fontFamily: mono, textAlign: "center", marginTop: 8 },
  sampleLink: { color: C.cyan, fontFamily: mono, fontSize: 11, marginTop: 16 },
});
