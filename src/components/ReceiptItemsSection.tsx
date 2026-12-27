import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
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
  const bars = useMemo(() => {
    const result: { x: number; w: number }[] = [];
    let x = 0;
    let s = Math.abs(seed * 2654435761) >>> 0;
    while (x < 192) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const w = (s % 3) + 1;
      s = (s * 1664525 + 1013904223) >>> 0;
      const gap = (s % 3) + 1.5;
      if (x + w <= 192) result.push({ x, w });
      x += w + gap;
    }
    return result;
  }, [seed]);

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

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="View full receipt breakdown"
      style={({ pressed }) => [
        styles.previewCard,
        {
          overflow: "hidden",
          backgroundColor: theme.dark ? "#1b1e24" : "#fbf8f3",
          borderColor: theme.dark
            ? "rgba(255,255,255,0.12)"
            : "rgba(92,72,48,0.18)",
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        cardShadow(theme.dark),
      ]}
    >
      <View style={styles.previewHead}>
        <View style={styles.previewHeadLeft}>
          <Icon name="receipt" size={14} color={theme.leather.accent} />
          <Text style={[styles.previewEyebrow, { color: theme.muted }]}>
            {`RECEIPT · ${items.length} ITEM${items.length === 1 ? "" : "S"}`}
          </Text>
        </View>
        <View style={styles.previewAction}>
          <Text style={[styles.previewActionText, { color: theme.leather.accent }]}>
            View receipt
          </Text>
          <Icon name="chevron" size={13} color={theme.leather.accent} />
        </View>
      </View>

      <View
        style={[
          styles.dashedRule,
          {
            borderBottomColor: theme.dark
              ? "rgba(255,255,255,0.14)"
              : "rgba(92,72,48,0.18)",
          },
        ]}
      />

      <View style={styles.previewRows}>
        {preview.map((it, idx) => {
          const qty = it.qty && it.qty > 0 ? it.qty : 1;
          const lineTotal = Number((qty * (Number(it.price) || 0)).toFixed(2));
          return (
            <View key={`${it.name}-${idx}`} style={styles.previewRow}>
              <Text
                style={[styles.previewItemName, { color: theme.ink }]}
                numberOfLines={1}
              >
                {qty > 1 ? `${qty}× ${it.name}` : it.name}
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

      <View
        style={[
          styles.dashedRule,
          {
            borderBottomColor: theme.dark
              ? "rgba(255,255,255,0.14)"
              : "rgba(92,72,48,0.18)",
            marginTop: 8,
            marginBottom: 8,
          },
        ]}
      />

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
  if (!activity || !activity.items?.length) return null;

  const items = activity.items;
  const subtotal = getReceiptSubtotal(items);
  const totalAbs = Math.abs(activity.amount);
  const diff = Number((totalAbs - subtotal).toFixed(2));
  const hasDiff = Math.abs(diff) >= 0.01;

  const paperBg = theme.dark ? "#1c1f26" : "#fcf9f4";
  const ink = theme.dark ? "#f3f4f6" : "#1f1b16";
  const mutedInk = theme.dark ? "#a1a6b3" : "#6c6256";
  const ruleColor = theme.dark
    ? "rgba(255, 255, 255, 0.16)"
    : "rgba(92, 72, 48, 0.22)";
  const barcodeColor = theme.dark
    ? "rgba(243, 244, 246, 0.72)"
    : "rgba(31, 27, 22, 0.78)";
  const refCode = `PTK-${String(activity.id).slice(-6).padStart(6, "0")}`;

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
                {/* Receipt Header */}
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
                    <Icon name="receipt" size={18} color={theme.leather.accent} />
                  </View>
                  <Text style={[styles.receiptBrand, { color: mutedInk }]}>
                    PITAKA RECEIPT
                  </Text>
                  <Text style={[styles.receiptMerchant, { color: ink }]}>
                    {activity.title}
                  </Text>
                  <Text style={[styles.receiptMetaLine, { color: mutedInk }]}>
                    {`${activity.kind} · ${walletLabel}`}
                  </Text>
                  <Text style={[styles.receiptMetaLine, { color: mutedInk }]}>
                    {`${dateLabel} · ${timeLabel}`}
                  </Text>
                </View>

                <View
                  style={[styles.paperDashed, { borderBottomColor: ruleColor }]}
                />

                {/* Column Header */}
                <View style={styles.colHeadRow}>
                  <Text style={[styles.colHeadText, { color: mutedInk }]}>
                    ITEM
                  </Text>
                  <Text style={[styles.colHeadText, { color: mutedInk }]}>
                    PRICE
                  </Text>
                </View>

                {/* Line Items */}
                <View style={styles.receiptItemsList}>
                  {items.map((it, idx) => {
                    const qty = it.qty && it.qty > 0 ? it.qty : 1;
                    const lineTotal = Number((qty * (Number(it.price) || 0)).toFixed(2));
                    return (
                      <View key={`${it.name}-${idx}`} style={styles.receiptItemRow}>
                        <Text
                          style={[styles.receiptItemIndex, { color: mutedInk }]}
                        >
                          {String(idx + 1).padStart(2, "0")}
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
                              style={[styles.receiptItemQtyMeta, { color: mutedInk }]}
                            >
                              {`${qty} × ${hidden ? "••••" : money(it.price)}`}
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

                <View
                  style={[styles.paperDashed, { borderBottomColor: ruleColor }]}
                />

                {/* Subtotal & Total */}
                <View style={styles.totalsBlock}>
                  <View style={styles.totalLine}>
                    <Text style={[styles.totalSubKey, { color: mutedInk }]}>
                      {`Subtotal (${items.length} item${items.length === 1 ? "" : "s"})`}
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

                  <View
                    style={[
                      styles.paperDoubleRule,
                      {
                        borderTopColor: ruleColor,
                        borderBottomColor: ruleColor,
                      },
                    ]}
                  >
                    <Text style={[styles.grandTotalKey, { color: ink }]}>
                      TOTAL
                    </Text>
                    <Text style={[styles.grandTotalVal, { color: ink }]}>
                      {hidden ? "••••" : money(totalAbs)}
                    </Text>
                  </View>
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
                    Edit items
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
    includeFontPadding: false,
    marginTop: 1,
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
    includeFontPadding: false,
    marginTop: 1,
  },
  clearText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11.5,
    includeFontPadding: false,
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
    fontFamily: "Poppins_500Medium",
    fontSize: 12.5,
    includeFontPadding: false,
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
    fontSize: 11.5,
    includeFontPadding: false,
  },
  itemQtyInput: {
    flex: 1,
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    textAlign: "center",
    includeFontPadding: false,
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
    includeFontPadding: false,
  },
  itemPriceInput: {
    flex: 1,
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  removeRowBtn: {
    width: 26,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  addAnotherRow: {
    marginTop: 9,
    height: 34,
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
    includeFontPadding: false,
    marginTop: 1,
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
    includeFontPadding: false,
    marginTop: 1,
  },
  previewCard: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 12,
  },
  previewHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  previewHeadLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  previewEyebrow: {
    fontFamily: "Poppins_700Bold",
    fontSize: 10.5,
    letterSpacing: 0.6,
    includeFontPadding: false,
    marginTop: 1,
  },
  previewAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  previewActionText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 11.5,
    includeFontPadding: false,
    marginTop: 1,
  },
  dashedRule: {
    borderBottomWidth: 1,
    borderStyle: "dashed",
    marginVertical: 9,
  },
  previewRows: {
    gap: 5,
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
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
    fontSize: 11.5,
    includeFontPadding: false,
  },
  previewTotalVal: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 13.5,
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
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  receiptBrand: {
    fontFamily: "Poppins_700Bold",
    fontSize: 10,
    letterSpacing: 1.8,
    marginBottom: 4,
    includeFontPadding: false,
  },
  receiptMerchant: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 20,
    textAlign: "center",
    marginBottom: 3,
    includeFontPadding: false,
  },
  receiptMetaLine: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11.5,
    textAlign: "center",
    lineHeight: 16,
    includeFontPadding: false,
  },
  paperDashed: {
    borderBottomWidth: 1,
    borderStyle: "dashed",
    marginVertical: 14,
  },
  colHeadRow: {
    flexDirection: "row",
    justifyContent: "space-between",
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
    gap: 9,
  },
  receiptItemIndex: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11,
    width: 20,
    marginTop: 2,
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
    gap: 6,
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
  paperDoubleRule: {
    marginTop: 6,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: "dashed",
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
    includeFontPadding: false,
    marginTop: 1,
  },
  modalActionTextDark: {
    color: "#ffffff",
    fontFamily: "Poppins_700Bold",
    fontSize: 13,
    includeFontPadding: false,
    marginTop: 1,
  },
});
