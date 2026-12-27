import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { File, Paths } from "expo-file-system";
import Svg, {
  G,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import {
  getReceiptSubtotal,
  money,
  type ActivityItem,
  type ReceiptItem,
} from "../types/wallet";
import { Icon } from "./Icon";
import { ScalePressable } from "../lib/motion";
import {
  cardShadow,
  DarkLeatherSurface,
  hexToRgba,
  LightLeatherSurface,
  type ThemeColors,
} from "./SharedUI";

const PITAKA_WALLET_MARK = require("../../assets/brand/pitaka-wallet-mark-white.webp");
const PITAKA_TITLE_WHITE = require("../../assets/brand/pitaka-title-white.webp");
const PITAKA_TITLE_BLACK = require("../../assets/brand/pitaka-title-black.webp");

function DashedLine({
  color,
  marginVertical = 9,
}: {
  color: string;
  marginVertical?: number;
}) {
  return (
    <View style={{ width: "100%", height: 1, marginVertical }}>
      <Svg width="100%" height={1} preserveAspectRatio="none">
        <Line
          x1="0"
          y1="0.5"
          x2="100%"
          y2="0.5"
          stroke={color}
          strokeWidth={1}
          strokeDasharray="4,3"
        />
      </Svg>
    </View>
  );
}

function buildBarcodeBars(seed: number, totalWidth = 192): { x: number; w: number }[] {
  const result: { x: number; w: number }[] = [];
  let x = 0;
  let s = Math.abs(seed * 2654435761) >>> 0;
  while (x < totalWidth) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const w = (s % 3) + 1;
    s = (s * 1664525 + 1013904223) >>> 0;
    const gap = (s % 3) + 1.5;
    if (x + w <= totalWidth) result.push({ x, w });
    x += w + gap;
  }
  return result;
}

function buildTearPath(width: number, toothW = 14, toothH = 7, flip = false): string {
  const count = Math.max(8, Math.ceil(width / toothW));
  let d = flip ? `M 0 ${toothH} ` : `M 0 0 `;
  for (let i = 0; i < count; i++) {
    const mid = i * toothW + toothW / 2;
    const end = (i + 1) * toothW;
    d += flip ? `L ${mid} 0 L ${end} ${toothH} ` : `L ${mid} ${toothH} L ${end} 0 `;
  }
  return d + "Z";
}

export type ReceiptDraftRow = {
  id: string;
  name: string;
  qty: string;
  price: string;
};

let rowSeq = 1;
export function createReceiptDraftRow(
  name = "",
  price = "",
  qty = "1"
): ReceiptDraftRow {
  rowSeq += 1;
  return { id: `ri-${Date.now()}-${rowSeq}`, name, qty, price };
}

export function receiptItemsToDraft(items?: ReceiptItem[]): ReceiptDraftRow[] {
  if (!items?.length) return [];
  return items.map((it) =>
    createReceiptDraftRow(
      it.name,
      it.price > 0 ? String(it.price) : "",
      it.qty && it.qty > 0 ? String(it.qty) : "1"
    )
  );
}

export function draftToReceiptItems(
  rows: ReceiptDraftRow[]
): ReceiptItem[] | undefined {
  const cleaned: ReceiptItem[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    const rawPrice = r.price.replace(/[^0-9.]/g, "");
    const price = Number(rawPrice);
    const rawQty = Number(r.qty.replace(/[^0-9]/g, ""));
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;
    if (!name && (!Number.isFinite(price) || price <= 0)) continue;
    cleaned.push({
      name: name || "Item",
      price:
        Number.isFinite(price) && price >= 0
          ? Number(price.toFixed(2))
          : 0,
      ...(qty !== 1 ? { qty } : {}),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function getDraftSubtotal(rows: ReceiptDraftRow[]): number {
  let sum = 0;
  for (const r of rows) {
    const p = Number(r.price.replace(/[^0-9.]/g, ""));
    const q = Number(r.qty.replace(/[^0-9]/g, ""));
    const qty = Number.isFinite(q) && q > 0 ? q : 1;
    if (Number.isFinite(p) && p > 0) sum += p * qty;
  }
  return Number(sum.toFixed(2));
}

function ReceiptTearEdge({
  color,
  width,
  flip = false,
}: {
  color: string;
  width: number;
  flip?: boolean;
}) {
  const toothW = 14;
  const toothH = 7;
  const count = Math.max(8, Math.ceil(width / toothW));
  const totalW = count * toothW;
  let d = flip ? `M 0 ${toothH} ` : `M 0 0 `;
  for (let i = 0; i < count; i++) {
    const mid = i * toothW + toothW / 2;
    const end = (i + 1) * toothW;
    if (flip) {
      d += `L ${mid} 0 L ${end} ${toothH} `;
    } else {
      d += `L ${mid} ${toothH} L ${end} 0 `;
    }
  }
  d += "Z";
  return (
    <Svg
      width="100%"
      height={toothH}
      viewBox={`0 0 ${totalW} ${toothH}`}
      preserveAspectRatio="none"
    >
      <Path d={d} fill={color} />
    </Svg>
  );
}

function ReceiptBarcode({
  seed,
  color,
}: {
  seed: number;
  color: string;
}) {
  const bars = useMemo(() => buildBarcodeBars(seed, 192), [seed]);

  return (
    <Svg width={192} height={30} viewBox="0 0 192 30">
      {bars.map((b, i) => (
        <Rect key={i} x={b.x} y={0} width={b.w} height={30} fill={color} rx={0.4} />
      ))}
    </Svg>
  );
}

export function ReceiptItemsEditor({
  rows,
  onChange,
  currentAmount,
  onApplySubtotal,
  theme,
  compact = false,
  alwaysExpanded = false,
  hideUseAsTotal = false,
}: {
  rows: ReceiptDraftRow[];
  onChange: (next: ReceiptDraftRow[]) => void;
  currentAmount?: number;
  onApplySubtotal?: (subtotal: number) => void;
  theme: ThemeColors;
  compact?: boolean;
  alwaysExpanded?: boolean;
  hideUseAsTotal?: boolean;
}) {
  const [expanded, setExpanded] = useState(alwaysExpanded || rows.length > 0);
  const subtotal = useMemo(() => getDraftSubtotal(rows), [rows]);
  const showUseAsTotal =
    !hideUseAsTotal &&
    Boolean(onApplySubtotal) &&
    subtotal > 0 &&
    Math.abs((currentAmount || 0) - subtotal) >= 0.01;

  const isOpen = alwaysExpanded || expanded || rows.length > 0;

  if (!isOpen) {
    return (
      <Pressable
        onPress={() => {
          setExpanded(true);
          onChange([createReceiptDraftRow()]);
        }}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.addTriggerBtn,
          {
            overflow: "hidden",
            backgroundColor: theme.card,
            borderColor: hexToRgba(theme.leather.accent, 0.24),
            transform: [{ scale: pressed ? 0.985 : 1 }],
            marginTop: compact ? 10 : 12,
          },
        ]}
      >
        <LightLeatherSurface theme={theme} radius={16} />
        <Icon name="receipt" size={15} color={theme.leather.accent} />
        <Text style={[styles.addTriggerText, { color: theme.ink }]}>
          Add items / receipt breakdown
        </Text>
        <Icon name="plus" size={14} color={theme.muted} />
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.editorCard,
        {
          overflow: "hidden",
          backgroundColor: theme.card,
          borderColor: hexToRgba(theme.leather.accent, 0.24),
          marginTop: compact ? 10 : 12,
        },
      ]}
    >
      <LightLeatherSurface theme={theme} radius={18} />
      <View style={styles.editorHeader}>
        <View style={styles.editorHeaderLeft}>
          <Icon name="receipt" size={14} color={theme.leather.accent} />
          <Text style={[styles.editorTitle, { color: theme.ink }]}>
            Receipt items
          </Text>
        </View>
        {rows.length > 0 ? (
          <Pressable
            onPress={() => {
              onChange([]);
              setExpanded(false);
            }}
            hitSlop={8}
          >
            <Text style={[styles.clearText, { color: theme.muted }]}>
              Clear
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.rowsList}>
        {rows.map((row, idx) => {
          const parsedQty = Number(row.qty.replace(/[^0-9]/g, ""));
          const safeQty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;
          const parsedPrice = Number(row.price.replace(/[^0-9.]/g, ""));
          const lineTotal =
            Number.isFinite(parsedPrice) && parsedPrice > 0
              ? Number((parsedPrice * safeQty).toFixed(2))
              : 0;
          return (
            <View key={row.id} style={styles.itemRowGroup}>
              <View style={styles.itemRow}>
                <TextInput
                  value={row.name}
                  onChangeText={(txt) =>
                    onChange(
                      rows.map((r) => (r.id === row.id ? { ...r, name: txt } : r))
                    )
                  }
                  placeholder={
                    idx === 0
                      ? "e.g. Chicken"
                      : idx === 1
                        ? "e.g. Burger"
                        : "Item name"
                  }
                  placeholderTextColor={hexToRgba(theme.muted, 0.72)}
                  style={[
                    styles.itemNameInput,
                    {
                      color: theme.ink,
                      backgroundColor: theme.dark
                        ? "rgba(255,255,255,0.05)"
                        : "rgba(18,26,45,0.035)",
                      borderColor: hexToRgba(theme.leather.accent, 0.18),
                    },
                  ]}
                />
                <View
                  style={[
                    styles.itemQtyWrap,
                    {
                      backgroundColor: theme.dark
                        ? "rgba(255,255,255,0.05)"
                        : "rgba(18,26,45,0.035)",
                      borderColor: hexToRgba(theme.leather.accent, 0.18),
                    },
                  ]}
                >
                  <Text style={[styles.qtyPrefix, { color: theme.muted }]}>×</Text>
                  <TextInput
                    value={row.qty}
                    onChangeText={(txt) => {
                      const cleaned = txt.replace(/[^0-9]/g, "");
                      onChange(
                        rows.map((r) =>
                          r.id === row.id ? { ...r, qty: cleaned } : r
                        )
                      );
                    }}
                    placeholder="1"
                    placeholderTextColor={hexToRgba(theme.muted, 0.72)}
                    keyboardType="number-pad"
                    maxLength={3}
                    style={[styles.itemQtyInput, { color: theme.ink }]}
                  />
                </View>
                <View
                  style={[
                    styles.itemPriceWrap,
                    {
                      backgroundColor: theme.dark
                        ? "rgba(255,255,255,0.05)"
                        : "rgba(18,26,45,0.035)",
                      borderColor: hexToRgba(theme.leather.accent, 0.18),
                    },
                  ]}
                >
                  <Text style={[styles.pesoPrefix, { color: theme.muted }]}>₱</Text>
                  <TextInput
                    value={row.price}
                    onChangeText={(txt) => {
                      const cleaned = txt.replace(/[^0-9.]/g, "");
                      const parts = cleaned.split(".");
                      const nextVal =
                        parts.length > 2
                          ? `${parts[0]}.${parts.slice(1).join("")}`
                          : cleaned;
                      onChange(
                        rows.map((r) =>
                          r.id === row.id ? { ...r, price: nextVal } : r
                        )
                      );
                    }}
                    placeholder="0"
                    placeholderTextColor={hexToRgba(theme.muted, 0.72)}
                    keyboardType="decimal-pad"
                    style={[styles.itemPriceInput, { color: theme.ink }]}
                  />
                </View>
                <Pressable
                  onPress={() => {
                    const next = rows.filter((r) => r.id !== row.id);
                    onChange(next);
                    if (next.length === 0) setExpanded(false);
                  }}
                  hitSlop={8}
                  style={styles.removeRowBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Remove item"
                >
                  <Icon name="close" size={14} color={theme.muted} />
                </Pressable>
              </View>
              {safeQty > 1 && lineTotal > 0 ? (
                <Text style={[styles.itemLineTotalHint, { color: theme.muted }]}>
                  {`${safeQty} × ${money(parsedPrice)} = ${money(lineTotal)}`}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      <Pressable
        onPress={() => onChange([...rows, createReceiptDraftRow()])}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.addAnotherRow,
          {
            borderColor: hexToRgba(theme.leather.accent, 0.28),
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Icon name="plus" size={13} color={theme.leather.accent} />
        <Text style={[styles.addAnotherText, { color: theme.leather.accent }]}>
          Add item
        </Text>
      </Pressable>

      <View
        style={[
          styles.editorFooter,
          { borderTopColor: hexToRgba(theme.leather.accent, 0.16) },
        ]}
      >
        <View>
          <Text style={[styles.subtotalLabel, { color: theme.muted }]}>
            {`${rows.length} item${rows.length === 1 ? "" : "s"} subtotal`}
          </Text>
          <Text style={[styles.subtotalValue, { color: theme.ink }]}>
            {money(subtotal)}
          </Text>
        </View>
        {showUseAsTotal ? (
          <ScalePressable
            onPress={() => onApplySubtotal?.(subtotal)}
            scaleTo={0.96}
            style={[
              styles.useTotalBtn,
              {
                overflow: "hidden",
                backgroundColor: theme.leather.colors[1],
                borderColor: theme.leather.edge,
              },
            ]}
          >
            <DarkLeatherSurface theme={theme} radius={11} />
            <Icon name="check" size={12} color="#ffffff" />
            <Text style={styles.useTotalText}>Use as total</Text>
          </ScalePressable>
        ) : null}
      </View>
    </View>
  );
}

export function ReceiptPreviewCard({
  activity,
  hidden,
  onPress,
  theme,
}: {
  activity: ActivityItem;
  hidden?: boolean;
  onPress: () => void;
  theme: ThemeColors;
}) {
  const items = activity.items ?? [];
  if (!items.length) return null;
  const subtotal = getReceiptSubtotal(items);
  const preview = items.slice(0, 3);
  const remaining = items.length - preview.length;
  const ruleColor = hexToRgba(theme.leather.accent, theme.dark ? 0.28 : 0.22);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="View full receipt breakdown"
      style={({ pressed }) => [
        styles.previewCard,
        {
          overflow: "hidden",
          backgroundColor: theme.card,
          borderColor: hexToRgba(theme.leather.accent, 0.24),
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        cardShadow(theme.dark),
      ]}
    >
      <LightLeatherSurface theme={theme} radius={20} />

      <View style={styles.previewHead}>
        <View style={styles.previewHeadLeft}>
          <View
            style={[
              styles.previewIconPill,
              {
                backgroundColor: hexToRgba(
                  theme.leather.accent,
                  theme.dark ? 0.22 : 0.12
                ),
              },
            ]}
          >
            <Icon name="receipt" size={13} color={theme.leather.accent} />
          </View>
          <View>
            <Text style={[styles.previewEyebrow, { color: theme.ink }]}>
              Receipt breakdown
            </Text>
            <Text style={[styles.previewCountSub, { color: theme.muted }]}>
              {`${items.length} item${items.length === 1 ? "" : "s"}`}
            </Text>
          </View>
        </View>
        <View
          style={[
            styles.previewActionPill,
            {
              backgroundColor: hexToRgba(
                theme.leather.accent,
                theme.dark ? 0.2 : 0.1
              ),
              borderColor: hexToRgba(theme.leather.accent, 0.22),
            },
          ]}
        >
          <Text style={[styles.previewActionText, { color: theme.leather.accent }]}>
            View receipt
          </Text>
          <Icon name="chevron" size={12} color={theme.leather.accent} />
        </View>
      </View>

      <DashedLine color={ruleColor} marginVertical={10} />

      <View style={styles.previewColHead}>
        <Text style={[styles.previewColLabel, { width: 32, color: theme.muted }]}>
          QTY
        </Text>
        <Text style={[styles.previewColLabel, { flex: 1, color: theme.muted }]}>
          ITEM
        </Text>
        <Text
          style={[
            styles.previewColLabel,
            { textAlign: "right", color: theme.muted },
          ]}
        >
          PRICE
        </Text>
      </View>

      <View style={styles.previewRows}>
        {preview.map((it, idx) => {
          const qty = it.qty && it.qty > 0 ? it.qty : 1;
          const lineTotal = Number((qty * (Number(it.price) || 0)).toFixed(2));
          return (
            <View key={`${it.name}-${idx}`} style={styles.previewRow}>
              <Text style={[styles.previewItemQty, { color: theme.muted }]}>
                {`${qty}×`}
              </Text>
              <Text
                style={[styles.previewItemName, { color: theme.ink }]}
                numberOfLines={1}
              >
                {it.name}
              </Text>
              <Text style={[styles.previewItemPrice, { color: theme.ink }]}>
                {hidden ? "••••" : money(lineTotal)}
              </Text>
            </View>
          );
        })}
        {remaining > 0 ? (
          <Text style={[styles.previewMore, { color: theme.muted }]}>
            {`+ ${remaining} more item${remaining === 1 ? "" : "s"}`}
          </Text>
        ) : null}
      </View>

      <DashedLine color={ruleColor} marginVertical={10} />

      <View style={styles.previewTotalRow}>
        <Text style={[styles.previewTotalLabel, { color: theme.muted }]}>
          Subtotal
        </Text>
        <Text style={[styles.previewTotalVal, { color: theme.ink }]}>
          {hidden ? "••••" : money(subtotal)}
        </Text>
      </View>
    </Pressable>
  );
}

export function ReceiptSheetModal({
  visible,
  activity,
  walletLabel,
  dateLabel,
  timeLabel,
  hidden,
  onClose,
  onEdit,
  theme,
}: {
  visible: boolean;
  activity: ActivityItem | null;
  walletLabel: string;
  dateLabel: string;
  timeLabel: string;
  hidden?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  theme: ThemeColors;
}) {
  const [paperWidth, setPaperWidth] = useState(320);
  const [savingPng, setSavingPng] = useState(false);
  const exportSvgRef = useRef<Svg | null>(null);

  const items = activity?.items ?? [];
  const subtotal = useMemo(() => getReceiptSubtotal(items), [items]);
  const totalAbs = Math.abs(activity?.amount ?? 0);
  const diff = Number((totalAbs - subtotal).toFixed(2));
  const hasDiff = Math.abs(diff) >= 0.01;
  const totalUnits = useMemo(
    () => items.reduce((sum, it) => sum + (it.qty && it.qty > 0 ? it.qty : 1), 0),
    [items]
  );

  const handleSavePng = useCallback(async () => {
    if (!activity || !exportSvgRef.current || savingPng) return;
    setSavingPng(true);
    try {
      const svgNode = exportSvgRef.current;
      const base64 = await new Promise<string>((resolve, reject) => {
        try {
          svgNode.toDataURL((data: string) => {
            if (data) resolve(data);
            else reject(new Error("Empty PNG output"));
          });
        } catch (err) {
          reject(err);
        }
      });

      const filename = `pitaka-receipt-${activity.id}.png`;
      if (Platform.OS === "web") {
        if (typeof document !== "undefined") {
          const link = document.createElement("a");
          link.href = `data:image/png;base64,${base64}`;
          link.download = filename;
          link.click();
        }
        return;
      }

      const file = new File(Paths.cache, filename);
      if (file.exists) {
        file.delete();
      }
      file.create({ overwrite: true });
      file.write(base64, { encoding: "base64" });

      const Sharing = require("expo-sharing") as typeof import("expo-sharing");
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: "image/png",
          dialogTitle: "Save Pitaka Receipt",
          UTI: "public.png",
        });
      } else {
        Alert.alert("Saved", `Receipt saved to cache as ${filename}`);
      }
    } catch (err: any) {
      Alert.alert(
        "Could not save receipt",
        err?.message || "Please try again."
      );
    } finally {
      setSavingPng(false);
    }
  }, [activity, savingPng]);

  if (!activity || !items.length) return null;

  const paperBg = theme.dark ? "#1c1f26" : "#fcf9f4";
  const ink = theme.dark ? "#f3f4f6" : "#1f1b16";
  const mutedInk = theme.dark ? "#a1a6b3" : "#6c6256";
  const ruleColor = theme.dark
    ? "rgba(255, 255, 255, 0.18)"
    : "rgba(92, 72, 48, 0.24)";
  const barcodeColor = theme.dark
    ? "rgba(243, 244, 246, 0.72)"
    : "rgba(31, 27, 22, 0.78)";
  const refCode = `PTK-${String(activity.id).slice(-6).padStart(6, "0")}`;

  // Off-screen crisp SVG layout for PNG export
  const expW = 360;
  const expItemRowH = 26;
  const expItemsStartY = 238;
  const expAfterItemsY = expItemsStartY + items.length * expItemRowH + 14;
  const expTotalsY = expAfterItemsY + 18;
  const expGrandY = expTotalsY + (hasDiff ? 46 : 26);
  const expBarcodeY = expGrandY + 42;
  const expBodyH = expBarcodeY + 72;
  const expH = expBodyH + 14;
  const expBars = buildBarcodeBars(activity.id, 200);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />

        {/* Hidden export SVG (always archival light paper for clean sharing) */}
        <View
          pointerEvents="none"
          style={{ position: "absolute", left: -2000, top: -2000, opacity: 0.01 }}
        >
          <Svg
            ref={exportSvgRef}
            width={expW * 2}
            height={expH * 2}
            viewBox={`0 0 ${expW} ${expH}`}
          >
            <Path d={buildTearPath(expW, 12, 7, true)} fill="#fcf9f4" />
            <Rect x={0} y={7} width={expW} height={expBodyH - 7} fill="#fcf9f4" />
            <G transform={`translate(0, ${expBodyH})`}>
              <Path d={buildTearPath(expW, 12, 7, false)} fill="#fcf9f4" />
            </G>

            {/* Header */}
            <Rect
              x={expW / 2 - 20}
              y={26}
              width={40}
              height={40}
              rx={11}
              fill="#f1ece3"
              stroke="#d5cabb"
              strokeWidth={1}
            />
            <SvgText
              x={expW / 2}
              y={52}
              fill="#1f1b16"
              fontSize={16}
              fontWeight="bold"
              textAnchor="middle"
            >
              P
            </SvgText>
            <SvgText
              x={expW / 2}
              y={88}
              fill="#6c6256"
              fontSize={10}
              fontWeight="bold"
              letterSpacing={2}
              textAnchor="middle"
            >
              PITAKA RECEIPT
            </SvgText>
            <SvgText
              x={expW / 2}
              y={114}
              fill="#1f1b16"
              fontSize={20}
              fontWeight="bold"
              textAnchor="middle"
            >
              {activity.title.slice(0, 26)}
            </SvgText>

            {/* Meta rows */}
            <Line x1={26} y1={132} x2={expW - 26} y2={132} stroke="#cbbda8" strokeWidth={1} strokeDasharray="4,3" />
            <SvgText x={26} y={152} fill="#6c6256" fontSize={11}>Category</SvgText>
            <SvgText x={expW - 26} y={152} fill="#1f1b16" fontSize={11} fontWeight="bold" textAnchor="end">{activity.kind}</SvgText>
            <SvgText x={26} y={170} fill="#6c6256" fontSize={11}>Payment</SvgText>
            <SvgText x={expW - 26} y={170} fill="#1f1b16" fontSize={11} fontWeight="bold" textAnchor="end">{walletLabel}</SvgText>
            <SvgText x={26} y={188} fill="#6c6256" fontSize={11}>Date & time</SvgText>
            <SvgText x={expW - 26} y={188} fill="#1f1b16" fontSize={11} fontWeight="bold" textAnchor="end">{`${dateLabel} · ${timeLabel}`}</SvgText>
            <Line x1={26} y1={202} x2={expW - 26} y2={202} stroke="#cbbda8" strokeWidth={1} strokeDasharray="4,3" />

            {/* Column headers */}
            <SvgText x={26} y={222} fill="#6c6256" fontSize={10} fontWeight="bold" letterSpacing={1}>QTY</SvgText>
            <SvgText x={64} y={222} fill="#6c6256" fontSize={10} fontWeight="bold" letterSpacing={1}>ITEM</SvgText>
            <SvgText x={expW - 26} y={222} fill="#6c6256" fontSize={10} fontWeight="bold" letterSpacing={1} textAnchor="end">PRICE</SvgText>

            {/* Items */}
            {items.map((it, idx) => {
              const qty = it.qty && it.qty > 0 ? it.qty : 1;
              const lineTotal = Number((qty * (Number(it.price) || 0)).toFixed(2));
              const y = expItemsStartY + idx * expItemRowH + 8;
              return (
                <G key={`${it.name}-${idx}`}>
                  <SvgText x={26} y={y} fill="#6c6256" fontSize={12} fontWeight="bold">{`${qty}×`}</SvgText>
                  <SvgText x={64} y={y} fill="#1f1b16" fontSize={12.5} fontWeight="bold">{it.name.slice(0, 22)}</SvgText>
                  <SvgText x={expW - 26} y={y} fill="#1f1b16" fontSize={12.5} fontWeight="bold" textAnchor="end">{money(lineTotal)}</SvgText>
                </G>
              );
            })}

            <Line x1={26} y1={expAfterItemsY} x2={expW - 26} y2={expAfterItemsY} stroke="#cbbda8" strokeWidth={1} strokeDasharray="4,3" />

            {/* Totals */}
            <SvgText x={26} y={expTotalsY} fill="#6c6256" fontSize={11.5}>{`Subtotal (${totalUnits} item${totalUnits === 1 ? "" : "s"})`}</SvgText>
            <SvgText x={expW - 26} y={expTotalsY} fill="#1f1b16" fontSize={12} fontWeight="bold" textAnchor="end">{money(subtotal)}</SvgText>
            {hasDiff ? (
              <G>
                <SvgText x={26} y={expTotalsY + 20} fill="#6c6256" fontSize={11.5}>
                  {diff > 0 ? "Tax / Fees / Other" : "Discount / Adjustment"}
                </SvgText>
                <SvgText x={expW - 26} y={expTotalsY + 20} fill="#1f1b16" fontSize={12} fontWeight="bold" textAnchor="end">
                  {`${diff > 0 ? "+" : "-"}${money(Math.abs(diff))}`}
                </SvgText>
              </G>
            ) : null}

            <Line x1={26} y1={expGrandY - 12} x2={expW - 26} y2={expGrandY - 12} stroke="#cbbda8" strokeWidth={1} strokeDasharray="4,3" />
            <SvgText x={26} y={expGrandY + 12} fill="#1f1b16" fontSize={14} fontWeight="bold" letterSpacing={1.2}>TOTAL</SvgText>
            <SvgText x={expW - 26} y={expGrandY + 14} fill="#1f1b16" fontSize={20} fontWeight="bold" textAnchor="end">{money(totalAbs)}</SvgText>
            <Line x1={26} y1={expGrandY + 26} x2={expW - 26} y2={expGrandY + 26} stroke="#cbbda8" strokeWidth={1} strokeDasharray="4,3" />

            {/* Barcode */}
            <G transform={`translate(${(expW - 200) / 2}, ${expBarcodeY})`}>
              {expBars.map((b, i) => (
                <Rect key={i} x={b.x} y={0} width={b.w} height={30} fill="#1f1b16" rx={0.4} opacity={0.8} />
              ))}
            </G>
            <SvgText x={expW / 2} y={expBarcodeY + 48} fill="#6c6256" fontSize={10} fontWeight="bold" letterSpacing={2.2} textAnchor="middle">
              {refCode}
            </SvgText>
          </Svg>
        </View>

        <View style={styles.modalSheetWrap}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.modalScrollContent}
          >
            <View
              style={styles.paperShadowWrap}
              onLayout={(e) => {
                const w = Math.round(e.nativeEvent.layout.width);
                if (w > 0 && Math.abs(w - paperWidth) > 2) setPaperWidth(w);
              }}
            >
              <ReceiptTearEdge color={paperBg} width={paperWidth} flip />

              <View style={[styles.paperBody, { backgroundColor: paperBg }]}>
                {/* Pitaka Logo & Receipt Header */}
                <View style={styles.receiptHeader}>
                  <View
                    style={[
                      styles.receiptIconWrap,
                      {
                        backgroundColor: theme.dark
                          ? "rgba(255,255,255,0.07)"
                          : "rgba(92,72,48,0.08)",
                        borderColor: ruleColor,
                      },
                    ]}
                  >
                    <Image
                      source={PITAKA_WALLET_MARK}
                      resizeMode="contain"
                      tintColor={theme.dark ? "#f3f4f6" : theme.leather.colors[1]}
                      style={styles.pitakaMarkImg}
                    />
                  </View>
                  <Image
                    source={theme.dark ? PITAKA_TITLE_WHITE : PITAKA_TITLE_BLACK}
                    resizeMode="contain"
                    style={styles.pitakaWordmarkImg}
                  />
                  <Text style={[styles.receiptBrand, { color: mutedInk }]}>
                    DIGITAL RECEIPT
                  </Text>
                  <Text style={[styles.receiptMerchant, { color: ink }]}>
                    {activity.title}
                  </Text>
                </View>

                <DashedLine color={ruleColor} marginVertical={12} />

                {/* Labeled Metadata */}
                <View style={styles.metaRowsBlock}>
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaKey, { color: mutedInk }]}>
                      Category
                    </Text>
                    <Text style={[styles.metaVal, { color: ink }]}>
                      {activity.kind}
                    </Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaKey, { color: mutedInk }]}>
                      Payment
                    </Text>
                    <Text style={[styles.metaVal, { color: ink }]}>
                      {walletLabel}
                    </Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaKey, { color: mutedInk }]}>
                      Date & time
                    </Text>
                    <Text
                      style={[styles.metaVal, { color: ink }]}
                      numberOfLines={1}
                    >
                      {`${dateLabel} · ${timeLabel}`}
                    </Text>
                  </View>
                </View>

                <DashedLine color={ruleColor} marginVertical={12} />

                {/* Column Header: QTY | ITEM | PRICE */}
                <View style={styles.colHeadRow}>
                  <Text style={[styles.colHeadText, { width: 34, color: mutedInk }]}>
                    QTY
                  </Text>
                  <Text style={[styles.colHeadText, { flex: 1, color: mutedInk }]}>
                    ITEM
                  </Text>
                  <Text
                    style={[
                      styles.colHeadText,
                      { textAlign: "right", color: mutedInk },
                    ]}
                  >
                    PRICE
                  </Text>
                </View>

                {/* Line Items */}
                <View style={styles.receiptItemsList}>
                  {items.map((it, idx) => {
                    const qty = it.qty && it.qty > 0 ? it.qty : 1;
                    const lineTotal = Number(
                      (qty * (Number(it.price) || 0)).toFixed(2)
                    );
                    return (
                      <View key={`${it.name}-${idx}`} style={styles.receiptItemRow}>
                        <Text
                          style={[styles.receiptItemQty, { color: mutedInk }]}
                        >
                          {`${qty}×`}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.receiptItemName, { color: ink }]}
                            numberOfLines={2}
                          >
                            {it.name}
                          </Text>
                          {qty > 1 ? (
                            <Text
                              style={[
                                styles.receiptItemQtyMeta,
                                { color: mutedInk },
                              ]}
                            >
                              {`${hidden ? "••••" : money(it.price)} each`}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.receiptItemPrice, { color: ink }]}>
                          {hidden ? "••••" : money(lineTotal)}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                <DashedLine color={ruleColor} marginVertical={12} />

                {/* Subtotal & Total */}
                <View style={styles.totalsBlock}>
                  <View style={styles.totalLine}>
                    <Text style={[styles.totalSubKey, { color: mutedInk }]}>
                      {`Subtotal (${totalUnits} item${totalUnits === 1 ? "" : "s"})`}
                    </Text>
                    <Text style={[styles.totalSubVal, { color: ink }]}>
                      {hidden ? "••••" : money(subtotal)}
                    </Text>
                  </View>
                  {hasDiff ? (
                    <View style={styles.totalLine}>
                      <Text style={[styles.totalSubKey, { color: mutedInk }]}>
                        {diff > 0 ? "Tax / Fees / Other" : "Discount / Adjustment"}
                      </Text>
                      <Text style={[styles.totalSubVal, { color: ink }]}>
                        {hidden
                          ? "••••"
                          : `${diff > 0 ? "+" : "-"}${money(Math.abs(diff))}`}
                      </Text>
                    </View>
                  ) : null}

                  <DashedLine color={ruleColor} marginVertical={8} />
                  <View style={styles.grandTotalRow}>
                    <Text style={[styles.grandTotalKey, { color: ink }]}>
                      TOTAL
                    </Text>
                    <Text style={[styles.grandTotalVal, { color: ink }]}>
                      {hidden ? "••••" : money(totalAbs)}
                    </Text>
                  </View>
                  <DashedLine color={ruleColor} marginVertical={8} />
                </View>

                {/* Barcode & Footer */}
                <View style={styles.barcodeWrap}>
                  <ReceiptBarcode seed={activity.id} color={barcodeColor} />
                  <Text style={[styles.refCodeText, { color: mutedInk }]}>
                    {refCode}
                  </Text>
                </View>
              </View>

              <ReceiptTearEdge color={paperBg} width={paperWidth} />
            </View>

            {/* Bottom Actions */}
            <View style={styles.modalActionsRow}>
              <ScalePressable
                onPress={handleSavePng}
                disabled={savingPng}
                scaleTo={0.965}
                style={[
                  styles.modalActionBtn,
                  {
                    overflow: "hidden",
                    backgroundColor: theme.card,
                    borderColor: hexToRgba(theme.leather.accent, 0.28),
                    opacity: savingPng ? 0.6 : 1,
                  },
                  cardShadow(theme.dark),
                ]}
              >
                <LightLeatherSurface theme={theme} radius={16} />
                <Icon name="download" size={15} color={theme.leather.accent} />
                <Text style={[styles.modalActionTextLight, { color: theme.ink }]}>
                  {savingPng ? "Saving…" : "Save PNG"}
                </Text>
              </ScalePressable>
              {onEdit ? (
                <ScalePressable
                  onPress={() => {
                    onClose();
                    onEdit();
                  }}
                  scaleTo={0.965}
                  style={[
                    styles.modalActionBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.card,
                      borderColor: hexToRgba(theme.leather.accent, 0.28),
                    },
                    cardShadow(theme.dark),
                  ]}
                >
                  <LightLeatherSurface theme={theme} radius={16} />
                  <Icon name="edit" size={15} color={theme.ink} />
                  <Text style={[styles.modalActionTextLight, { color: theme.ink }]}>
                    Edit
                  </Text>
                </ScalePressable>
              ) : null}
              <ScalePressable
                onPress={onClose}
                scaleTo={0.965}
                style={[
                  styles.modalActionBtn,
                  {
                    overflow: "hidden",
                    backgroundColor: theme.leather.colors[1],
                    borderColor: theme.leather.edge,
                  },
                  cardShadow(theme.dark),
                ]}
              >
                <DarkLeatherSurface theme={theme} radius={16} />
                <Text style={styles.modalActionTextDark}>Close</Text>
              </ScalePressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  addTriggerBtn: {
    height: 44,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addTriggerText: {
    flex: 1,
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12.5,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1.5,
  },
  editorCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
  },
  editorHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  editorHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  editorTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1.5,
  },
  clearText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11.5,
    lineHeight: 15,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1,
  },
  rowsList: {
    gap: 8,
  },
  itemRowGroup: {
    gap: 3,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  itemNameInput: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 0,
    paddingTop: 2,
    fontFamily: "Poppins_500Medium",
    fontSize: 12.5,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  itemQtyWrap: {
    width: 48,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  qtyPrefix: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1,
  },
  itemQtyInput: {
    flex: 1,
    height: "100%",
    paddingVertical: 0,
    paddingTop: 2,
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    lineHeight: 16,
    textAlign: "center",
    includeFontPadding: false,
    textAlignVertical: "center",
    fontVariant: ["tabular-nums"],
  },
  itemPriceWrap: {
    width: 82,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  itemLineTotalHint: {
    fontFamily: "Poppins_500Medium",
    fontSize: 10.5,
    textAlign: "right",
    paddingRight: 30,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  pesoPrefix: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1,
  },
  itemPriceInput: {
    flex: 1,
    height: "100%",
    paddingVertical: 0,
    paddingTop: 2,
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontVariant: ["tabular-nums"],
  },
  removeRowBtn: {
    width: 26,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  addAnotherRow: {
    marginTop: 9,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    borderStyle: "dashed",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  addAnotherText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 11.5,
    lineHeight: 15,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1.5,
  },
  editorFooter: {
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  subtotalLabel: {
    fontFamily: "Poppins_500Medium",
    fontSize: 10.5,
    includeFontPadding: false,
  },
  subtotalValue: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 14.5,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  useTotalBtn: {
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  useTotalText: {
    color: "#ffffff",
    fontFamily: "Poppins_700Bold",
    fontSize: 11.5,
    lineHeight: 15,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1.5,
  },
  previewCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 14,
    marginTop: 12,
  },
  previewHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  previewHeadLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  previewIconPill: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  previewEyebrow: {
    fontFamily: "Poppins_700Bold",
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
  },
  previewCountSub: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11,
    lineHeight: 14,
    includeFontPadding: false,
  },
  previewActionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 99,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  previewActionText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 11,
    lineHeight: 14,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1,
  },
  previewColHead: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  previewColLabel: {
    fontFamily: "Poppins_700Bold",
    fontSize: 9.5,
    letterSpacing: 0.9,
    includeFontPadding: false,
  },
  previewRows: {
    gap: 6,
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  previewItemQty: {
    width: 32,
    fontFamily: "Poppins_700Bold",
    fontSize: 12,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  previewItemName: {
    flex: 1,
    fontFamily: "Poppins_500Medium",
    fontSize: 12.5,
    includeFontPadding: false,
  },
  previewItemPrice: {
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  previewMore: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11,
    marginTop: 2,
    includeFontPadding: false,
  },
  previewTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  previewTotalLabel: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    includeFontPadding: false,
  },
  previewTotalVal: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 14.5,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  modalRoot: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 32,
  },
  modalBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(8, 12, 20, 0.62)",
  },
  modalSheetWrap: {
    width: "100%",
    maxWidth: 380,
    maxHeight: "90%",
  },
  modalScrollContent: {
    paddingVertical: 8,
  },
  paperShadowWrap: {
    width: "100%",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 10,
  },
  paperBody: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 20,
  },
  receiptHeader: {
    alignItems: "center",
    marginBottom: 4,
  },
  receiptIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  pitakaMarkImg: {
    width: 24,
    height: 24,
  },
  pitakaWordmarkImg: {
    height: 15,
    width: 78,
    marginBottom: 4,
    opacity: 0.9,
  },
  receiptBrand: {
    fontFamily: "Poppins_700Bold",
    fontSize: 9.5,
    letterSpacing: 1.8,
    marginBottom: 6,
    includeFontPadding: false,
  },
  receiptMerchant: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 20,
    textAlign: "center",
    includeFontPadding: false,
  },
  metaRowsBlock: {
    gap: 6,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  metaKey: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11.5,
    includeFontPadding: false,
  },
  metaVal: {
    flexShrink: 1,
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11.5,
    textAlign: "right",
    includeFontPadding: false,
  },
  colHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  colHeadText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 10,
    letterSpacing: 1.1,
    includeFontPadding: false,
  },
  receiptItemsList: {
    gap: 9,
  },
  receiptItemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  receiptItemQty: {
    width: 34,
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    lineHeight: 18,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  receiptItemName: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 13.5,
    lineHeight: 18,
    includeFontPadding: false,
  },
  receiptItemQtyMeta: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11,
    marginTop: 1,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  receiptItemPrice: {
    fontFamily: "Poppins_700Bold",
    fontSize: 13.5,
    lineHeight: 18,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  totalsBlock: {
    gap: 4,
  },
  totalLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  totalSubKey: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    includeFontPadding: false,
  },
  totalSubVal: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12.5,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  grandTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  grandTotalKey: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 14,
    letterSpacing: 1.2,
    includeFontPadding: false,
  },
  grandTotalVal: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 19,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  barcodeWrap: {
    marginTop: 18,
    alignItems: "center",
    gap: 6,
  },
  refCodeText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 10,
    letterSpacing: 2.2,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  modalActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  modalActionBtn: {
    flex: 1,
    height: 46,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  modalActionTextLight: {
    fontFamily: "Poppins_700Bold",
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1.5,
  },
  modalActionTextDark: {
    color: "#ffffff",
    fontFamily: "Poppins_700Bold",
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1.5,
  },
});
