import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  currentMonthKey,
  formatMonthKeyLabel,
  getPayLaterDueStatus,
  getPayLaterEffectiveDueAmount,
  getPayLaterMonthBreakdown,
  getPayLaterPreset,
  getPayLaterUpcomingMonths,
  getPayLaterWordmark,
  PAYLATER_PRESETS,
  shiftMonthKey,
  type PayLaterAccount,
  type PayLaterPresetKey,
  type PayLaterPurchase,
} from "../types/paylater";
import { isDiscreetHiddenWallet, money, type Wallet } from "../types/wallet";
import { ScalePressable } from "../lib/motion";
import { Icon } from "./Icon";
import { DateTimePickerField } from "./DateTimePicker";
import {
  cardShadow,
  DarkLeatherSurface,
  EdgeFade,
  hexToRgba,
  LightLeatherSurface,
  SaffianoSheetSurface,
  type ThemeColors,
} from "./SharedUI";
import { WalletLogoBadge } from "./WalletFolder";

type EditorMode =
  | { type: "list" }
  | { type: "detail"; accountId: string; monthKey: string }
  | { type: "purchase"; accountId: string; editingId: string | null; returnMonthKey: string }
  | { type: "edit"; editingId: string | null }
  | { type: "pay"; item: PayLaterAccount; monthKey: string };

function todayIsoDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isoDateToDate(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return new Date();
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function dateToIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const PayLaterModal = React.memo(function PayLaterModal({
  visible,
  accounts,
  wallets,
  hidden,
  theme,
  onSaveAccount,
  onDeleteAccount,
  onPayAccount,
  onTogglePaid,
  onClose,
}: {
  visible: boolean;
  accounts: PayLaterAccount[];
  wallets: Wallet[];
  hidden: boolean;
  theme: ThemeColors;
  onSaveAccount: (item: PayLaterAccount) => void;
  onDeleteAccount: (id: string) => void;
  onPayAccount: (item: PayLaterAccount, wallet: Wallet, monthKey?: string) => void;
  onTogglePaid: (id: string, monthKey?: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const sheetStartY = Math.max(windowHeight, 560) + 40;
  const [renderedVisible, setRenderedVisible] = useState(visible);
  const [mode, setMode] = useState<EditorMode>({ type: "list" });

  // Editor state
  const [providerKey, setProviderKey] = useState<PayLaterPresetKey>("spaylater");
  const [name, setName] = useState("SPayLater");
  const [amountText, setAmountText] = useState("");
  const [dueDayText, setDueDayText] = useState("15");
  const [totalMonthsText, setTotalMonthsText] = useState("");
  const [paidMonthsText, setPaidMonthsText] = useState("");
  const [note, setNote] = useState("");
  const [selectedWalletId, setSelectedWalletId] = useState<number | null>(null);
  const [showHiddenInPicker, setShowHiddenInPicker] = useState(false);

  // Purchase editor state
  const [pTitle, setPTitle] = useState("");
  const [pAmountText, setPAmountText] = useState("");
  const [pStartMonth, setPStartMonth] = useState(currentMonthKey);
  const [pMonths, setPMonths] = useState(3);
  const [pDate, setPDate] = useState(todayIsoDate);

  const sheetAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const bodyScrollY = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);

  useEffect(() => {
    bodyScrollY.setValue(0);
  }, [mode.type, bodyScrollY]);

  const hasDiscreetHiddenWallets = useMemo(
    () => wallets.some(isDiscreetHiddenWallet),
    [wallets]
  );

  const visibleWallets = useMemo(
    () =>
      wallets.filter(
        (w) => !w.isHidden || (showHiddenInPicker && isDiscreetHiddenWallet(w))
      ),
    [wallets, showHiddenInPicker]
  );

  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      setRenderedVisible(true);
      setMode({ type: "list" });
      setShowHiddenInPicker(false);
      sheetAnim.stopAnimation();
      sheetAnim.setValue(0);
      Animated.timing(sheetAnim, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (renderedVisible && !closingRef.current) {
      closingRef.current = true;
      sheetAnim.stopAnimation();
      Animated.timing(sheetAnim, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          closingRef.current = false;
          setRenderedVisible(false);
        }
      });
    }
  }, [visible, renderedVisible, sheetAnim]);

  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    sheetAnim.stopAnimation();
    Animated.timing(sheetAnim, {
      toValue: 0,
      duration: 220,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      closingRef.current = false;
      if (finished) {
        setRenderedVisible(false);
        onClose();
      }
    });
  }, [onClose, sheetAnim]);

  const sortedAccounts = useMemo(() => {
    const now = new Date();
    return [...accounts].sort((a, b) => {
      const sa = getPayLaterDueStatus(a, now);
      const sb = getPayLaterDueStatus(b, now);
      if (sa.paid !== sb.paid) return sa.paid ? 1 : -1;
      return sa.daysUntil - sb.daysUntil;
    });
  }, [accounts]);

  const unpaidTotal = useMemo(() => {
    const now = new Date();
    const curKey = currentMonthKey(now);
    return accounts.reduce((sum, item) => {
      const st = getPayLaterDueStatus(item, now);
      return st.paid ? sum : sum + getPayLaterEffectiveDueAmount(item, curKey);
    }, 0);
  }, [accounts]);

  const openDetail = useCallback((item: PayLaterAccount, monthKey?: string) => {
    setMode({
      type: "detail",
      accountId: item.id,
      monthKey: monthKey || currentMonthKey(),
    });
  }, []);

  const openAddPurchase = useCallback((account: PayLaterAccount, returnMonthKey?: string) => {
    const baseMonth = returnMonthKey || currentMonthKey();
    setPTitle("");
    setPAmountText("");
    setPStartMonth(baseMonth);
    setPMonths(3);
    setPDate(todayIsoDate());
    setMode({
      type: "purchase",
      accountId: account.id,
      editingId: null,
      returnMonthKey: baseMonth,
    });
  }, []);

  const openEditPurchase = useCallback(
    (account: PayLaterAccount, purchase: PayLaterPurchase, returnMonthKey: string) => {
      setPTitle(purchase.title);
      setPAmountText(String(purchase.monthlyAmount));
      setPStartMonth(purchase.startMonth);
      setPMonths(purchase.months);
      setPDate(purchase.purchaseDate || todayIsoDate());
      setMode({
        type: "purchase",
        accountId: account.id,
        editingId: purchase.id,
        returnMonthKey,
      });
    },
    []
  );

  const handleSavePurchase = useCallback(() => {
    if (mode.type !== "purchase") return;
    const account = accounts.find((a) => a.id === mode.accountId);
    if (!account) return;
    const monthly = Math.max(0, Number(pAmountText.replace(/,/g, "")) || 0);
    if (monthly <= 0) return;
    const cleanTitle = pTitle.trim() || "Purchase";
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(pDate.trim())
      ? pDate.trim()
      : todayIsoDate();
    const existingList = account.purchases ?? [];
    const nextPurchase: PayLaterPurchase = {
      id: mode.editingId ?? `plp-${Date.now()}`,
      title: cleanTitle,
      monthlyAmount: Number(monthly.toFixed(2)),
      startMonth: pStartMonth,
      months: Math.max(1, Math.min(60, pMonths)),
      purchaseDate: cleanDate,
      createdAt:
        existingList.find((p) => p.id === mode.editingId)?.createdAt ??
        new Date().toISOString(),
    };
    const nextPurchases = mode.editingId
      ? existingList.map((p) => (p.id === mode.editingId ? nextPurchase : p))
      : [...existingList, nextPurchase];

    onSaveAccount({
      ...account,
      purchases: nextPurchases,
      updatedAt: new Date().toISOString(),
    });
    setMode({
      type: "detail",
      accountId: account.id,
      monthKey: mode.returnMonthKey,
    });
  }, [accounts, mode, onSaveAccount, pAmountText, pDate, pMonths, pStartMonth, pTitle]);

  const handleDeletePurchase = useCallback(() => {
    if (mode.type !== "purchase" || !mode.editingId) return;
    const account = accounts.find((a) => a.id === mode.accountId);
    if (!account) return;
    const nextPurchases = (account.purchases ?? []).filter(
      (p) => p.id !== mode.editingId
    );
    onSaveAccount({
      ...account,
      purchases: nextPurchases.length ? nextPurchases : undefined,
      updatedAt: new Date().toISOString(),
    });
    setMode({
      type: "detail",
      accountId: account.id,
      monthKey: mode.returnMonthKey,
    });
  }, [accounts, mode, onSaveAccount]);

  const openAdd = useCallback(() => {
    const firstUnused =
      PAYLATER_PRESETS.find(
        (p) => p.key !== "custom" && !accounts.some((a) => a.providerKey === p.key)
      ) || PAYLATER_PRESETS[0];
    setProviderKey(firstUnused.key);
    setName(firstUnused.key === "custom" ? "" : firstUnused.name);
    setAmountText("");
    setDueDayText("15");
    setTotalMonthsText("");
    setPaidMonthsText("");
    setNote("");
    setMode({ type: "edit", editingId: null });
  }, [accounts]);

  const openEdit = useCallback((item: PayLaterAccount) => {
    setProviderKey(item.providerKey);
    setName(item.name);
    setAmountText(item.dueAmount > 0 ? String(item.dueAmount) : "");
    setDueDayText(String(item.dueDay));
    setTotalMonthsText(item.totalMonths ? String(item.totalMonths) : "");
    setPaidMonthsText(
      item.totalMonths && item.paidMonthsCount !== undefined
        ? String(item.paidMonthsCount)
        : ""
    );
    setNote(item.note || "");
    setMode({ type: "edit", editingId: item.id });
  }, []);

  const openPay = useCallback(
    (item: PayLaterAccount, targetMonthKey?: string) => {
      setSelectedWalletId(visibleWallets[0]?.id ?? null);
      setMode({ type: "pay", item, monthKey: targetMonthKey || currentMonthKey() });
    },
    [visibleWallets]
  );

  const handleSubmitEdit = useCallback(() => {
    if (mode.type !== "edit") return;
    const cleanName = name.trim() || getPayLaterPreset(providerKey).name;
    const parsedAmt = Math.max(0, Number(amountText.replace(/,/g, "")) || 0);
    const parsedDay = Math.max(
      1,
      Math.min(31, Math.round(Number(dueDayText) || 15))
    );
    const rawTotalM = Math.round(Number(totalMonthsText) || 0);
    const validTotalM = rawTotalM > 0 ? rawTotalM : undefined;
    const rawPaidM = Math.round(Number(paidMonthsText) || 0);
    const validPaidM = validTotalM
      ? Math.max(0, Math.min(validTotalM, rawPaidM))
      : undefined;
    const existing = mode.editingId
      ? accounts.find((a) => a.id === mode.editingId)
      : undefined;

    const nextItem: PayLaterAccount = {
      id: existing?.id ?? `pl-${Date.now()}`,
      providerKey,
      name: cleanName,
      dueAmount: parsedAmt,
      dueDay: parsedDay,
      totalMonths: validTotalM,
      paidMonthsCount: validPaidM,
      note: note.trim() || undefined,
      paidMonth: existing?.paidMonth,
      paidMonths: existing?.paidMonths,
      purchases: existing?.purchases,
      lastPaidAt: existing?.lastPaidAt,
      updatedAt: new Date().toISOString(),
    };
    onSaveAccount(nextItem);
    setMode({ type: "list" });
  }, [accounts, amountText, dueDayText, mode, name, note, onSaveAccount, paidMonthsText, providerKey, totalMonthsText]);

  const handleConfirmPay = useCallback(() => {
    if (mode.type !== "pay") return;
    const wallet = visibleWallets.find((w) => w.id === selectedWalletId);
    if (!wallet) return;
    onPayAccount(mode.item, wallet, mode.monthKey);
    setMode({ type: "list" });
  }, [mode, onPayAccount, selectedWalletId, visibleWallets]);

  return (
    <Modal
      transparent
      visible={renderedVisible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {
        if (mode.type !== "list") {
          setMode({ type: "list" });
        } else {
          dismiss();
        }
      }}
    >
      <View style={styles.root}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: "rgba(8, 12, 20, 0.56)",
              opacity: sheetAnim,
            },
          ]}
          pointerEvents="none"
        />
        <KeyboardAvoidingView
          style={[styles.root, { paddingTop: insets.top }]}
          behavior="padding"
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
          <Animated.View
            renderToHardwareTextureAndroid
            style={[
              styles.card,
              {
                backgroundColor: theme.page,
                borderColor: hexToRgba(theme.leather.accent, 0.24),
                paddingBottom: Math.max(24, insets.bottom + 8),
                transform: [
                  {
                    translateY: sheetAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [sheetStartY, 0],
                    }),
                  },
                ],
              },
              cardShadow(theme.dark),
            ]}
          >
          <SaffianoSheetSurface theme={theme} radius={28} />
          <View
            style={[
              styles.handle,
              { backgroundColor: hexToRgba(theme.leather.accent, 0.26) },
            ]}
          />

          {mode.type === "list" ? (
            <>
              <View style={styles.header}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, { color: theme.ink }]}>
                    PayLater bills
                  </Text>
                  <Text style={[styles.subtitle, { color: theme.muted }]}>
                    {accounts.length === 0
                      ? "Track SPayLater, LazPayLater, Atome & more"
                      : `Unpaid this month: ${hidden ? "₱••••" : money(unpaidTotal)}`}
                  </Text>
                </View>
                <ScalePressable
                  onPress={openAdd}
                  scaleTo={0.94}
                  style={[
                    styles.addPill,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.leather.colors[1],
                      borderColor: theme.leather.edge,
                    },
                    cardShadow(theme.dark),
                  ]}
                >
                  <DarkLeatherSurface theme={theme} radius={13} />
                  <Icon name="plus" size={14} color="#ffffff" />
                  <Text style={styles.addPillText}>Add</Text>
                </ScalePressable>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.scroll}
                contentContainerStyle={styles.scrollContent}
              >
                {sortedAccounts.length === 0 ? (
                  <View
                    style={[
                      styles.emptyBox,
                      {
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.22),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={18} />
                    <Icon name="card" size={26} color={theme.leather.accent} />
                    <Text style={[styles.emptyTitle, { color: theme.ink }]}>
                      No PayLater bills yet
                    </Text>
                    <Text style={[styles.emptySub, { color: theme.muted }]}>
                      Add your SPayLater, LazPayLater, TikTok PayLater, or Atome
                      account and update your monthly bill anytime.
                    </Text>
                    <ScalePressable
                      onPress={openAdd}
                      scaleTo={0.96}
                      style={[
                        styles.emptyBtn,
                        {
                          overflow: "hidden",
                          backgroundColor: theme.leather.colors[1],
                          borderColor: theme.leather.edge,
                        },
                      ]}
                    >
                      <DarkLeatherSurface theme={theme} radius={14} />
                      <Icon name="plus" size={14} color="#ffffff" />
                      <Text style={styles.emptyBtnText}>Add PayLater</Text>
                    </ScalePressable>
                  </View>
                ) : (
                  sortedAccounts.map((item) => {
                    const preset = getPayLaterPreset(item.providerKey);
                    const status = getPayLaterDueStatus(item);
                    const statusColor =
                      status.tone === "paid"
                        ? "#10b981"
                        : status.tone === "overdue"
                          ? "#e11d48"
                          : status.tone === "soon"
                            ? "#d97706"
                            : theme.muted;

                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.itemCard,
                          {
                            overflow: "hidden",
                            backgroundColor: theme.card,
                            borderColor: hexToRgba(theme.leather.accent, 0.22),
                            opacity: status.paid ? 0.78 : 1,
                          },
                          cardShadow(theme.dark),
                        ]}
                      >
                        <LightLeatherSurface theme={theme} radius={18} />
                        <Pressable
                          onPress={() => openDetail(item)}
                          style={({ pressed }) => [
                            styles.itemTop,
                            { opacity: pressed ? 0.78 : 1 },
                          ]}
                        >
                          {(() => {
                            const wm = getPayLaterWordmark(item.providerKey);
                            if (wm) {
                              return (
                                <View
                                  style={[
                                    styles.wmBadge,
                                    { backgroundColor: preset.accent },
                                  ]}
                                >
                                  <Image
                                    source={wm.source}
                                    resizeMode="contain"
                                    tintColor={preset.ink}
                                    style={{
                                      height: 15,
                                      width: Math.min(82, 15 * wm.ratio),
                                    }}
                                  />
                                </View>
                              );
                            }
                            return (
                              <View
                                style={[
                                  styles.badge,
                                  { backgroundColor: preset.accent },
                                ]}
                              >
                                <Text style={[styles.badgeText, { color: preset.ink }]}>
                                  {preset.short}
                                </Text>
                              </View>
                            );
                          })()}
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[styles.itemName, { color: theme.ink }]}
                              numberOfLines={1}
                            >
                              {item.name}
                            </Text>
                            <Text
                              style={[styles.itemStatus, { color: statusColor }]}
                              numberOfLines={1}
                            >
                              {status.label}
                              {item.purchases?.length
                                ? ` · ${item.purchases.length} ${item.purchases.length === 1 ? "plan" : "plans"}`
                                : item.totalMonths
                                  ? ` · ${item.paidMonthsCount ?? 0}/${item.totalMonths} mos`
                                  : ""}
                              {item.note ? ` · ${item.note}` : ""}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.itemAmount,
                              {
                                color: status.paid ? theme.muted : theme.ink,
                                textDecorationLine: status.paid
                                  ? "line-through"
                                  : "none",
                              },
                            ]}
                          >
                            {hidden
                              ? "₱••••"
                              : money(getPayLaterEffectiveDueAmount(item))}
                          </Text>
                        </Pressable>

                        <View style={styles.itemActions}>
                          <Pressable
                            onPress={() => openAddPurchase(item)}
                            style={({ pressed }) => [
                              styles.actionChip,
                              {
                                backgroundColor: hexToRgba(
                                  theme.leather.accent,
                                  theme.dark ? 0.16 : 0.08
                                ),
                                opacity: pressed ? 0.72 : 1,
                              },
                            ]}
                          >
                            <Icon name="plus" size={12.5} color={theme.ink} />
                            <Text style={[styles.actionChipText, { color: theme.ink }]}>
                              Add purchase
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => openDetail(item)}
                            style={({ pressed }) => [
                              styles.actionChip,
                              {
                                backgroundColor: hexToRgba(
                                  theme.leather.accent,
                                  theme.dark ? 0.16 : 0.08
                                ),
                                opacity: pressed ? 0.72 : 1,
                              },
                            ]}
                          >
                            <Icon name="calendar" size={12.5} color={theme.ink} />
                            <Text style={[styles.actionChipText, { color: theme.ink }]}>
                              Schedule
                            </Text>
                          </Pressable>

                          {status.paid ? (
                            <Pressable
                              onPress={() => onTogglePaid(item.id)}
                              style={({ pressed }) => [
                                styles.actionChip,
                                {
                                  backgroundColor: hexToRgba("#10b981", 0.16),
                                  opacity: pressed ? 0.72 : 1,
                                },
                              ]}
                            >
                              <Icon name="check" size={12.5} color="#10b981" />
                              <Text
                                style={[
                                  styles.actionChipText,
                                  { color: "#10b981" },
                                ]}
                              >
                                Paid · Undo
                              </Text>
                            </Pressable>
                          ) : getPayLaterEffectiveDueAmount(item) > 0 && visibleWallets.length > 0 ? (
                            <Pressable
                              onPress={() => openPay(item)}
                              style={({ pressed }) => [
                                styles.payChip,
                                {
                                  overflow: "hidden",
                                  backgroundColor: theme.leather.colors[1],
                                  opacity: pressed ? 0.85 : 1,
                                },
                              ]}
                            >
                              <DarkLeatherSurface theme={theme} radius={10} />
                              <Icon name="check" size={12.5} color="#ffffff" />
                              <Text style={styles.payChipText}>Pay</Text>
                            </Pressable>
                          ) : (
                            <Pressable
                              onPress={() => onTogglePaid(item.id)}
                              style={({ pressed }) => [
                                styles.actionChip,
                                {
                                  backgroundColor: hexToRgba(
                                    theme.leather.accent,
                                    theme.dark ? 0.16 : 0.08
                                  ),
                                  opacity: pressed ? 0.72 : 1,
                                },
                              ]}
                            >
                              <Icon name="check" size={12.5} color={theme.ink} />
                              <Text style={[styles.actionChipText, { color: theme.ink }]}>
                                Mark paid
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })
                )}
              </ScrollView>

              <ScalePressable
                onPress={dismiss}
                scaleTo={0.97}
                style={[
                  styles.closeBtn,
                  {
                    overflow: "hidden",
                    backgroundColor: theme.leather.colors[1],
                    borderColor: theme.leather.edge,
                  },
                  cardShadow(theme.dark),
                ]}
              >
                <DarkLeatherSurface theme={theme} radius={16} />
                <Text style={[styles.closeBtnText, { color: "#ffffff" }]}>
                  Done
                </Text>
              </ScalePressable>
            </>
          ) : mode.type === "detail" ? (() => {
            const account = accounts.find((a) => a.id === mode.accountId);
            if (!account) return null;
            const upcoming = getPayLaterUpcomingMonths(account, currentMonthKey(), 6);
            const activeMonth = getPayLaterMonthBreakdown(account, mode.monthKey);
            const allPurchases = account.purchases ?? [];
            return (
              <>
                <View style={styles.header}>
                  <ScalePressable
                    onPress={() => setMode({ type: "list" })}
                    scaleTo={0.92}
                    accessibilityRole="button"
                    accessibilityLabel="Back to PayLater list"
                    style={[
                      styles.backBtn,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.leather.edge,
                        borderColor: theme.leather.edge,
                      },
                      cardShadow(theme.dark),
                    ]}
                  >
                    <DarkLeatherSurface theme={theme} radius={20} />
                    <Icon name="back" size={18} color="#ffffff" />
                  </ScalePressable>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.title, { color: theme.ink }]} numberOfLines={1}>
                      {account.name}
                    </Text>
                    <Text style={[styles.subtitle, { color: theme.muted }]}>
                      {`Due every day ${account.dueDay} · ${allPurchases.length} ${allPurchases.length === 1 ? "purchase" : "purchases"}`}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => openEdit(account)}
                    accessibilityRole="button"
                    accessibilityLabel="Edit account"
                    style={({ pressed }) => [
                      styles.detailEditIconBtn,
                      {
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Icon name="edit" size={15} color={theme.ink} />
                  </Pressable>
                </View>

                <View style={{ flex: 1, position: "relative" }}>
                  <Animated.ScrollView
                    showsVerticalScrollIndicator={false}
                    style={styles.scroll}
                    contentContainerStyle={{ gap: 12, paddingTop: 6, paddingBottom: 18 }}
                    scrollEventThrottle={16}
                    onScroll={Animated.event(
                      [{ nativeEvent: { contentOffset: { y: bodyScrollY } } }],
                      { useNativeDriver: true }
                    )}
                  >
                  {/* Month-by-month horizontal strip */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingRight: 4 }}
                  >
                    {upcoming.map((m) => {
                      const active = m.monthKey === mode.monthKey;
                      return (
                        <Pressable
                          key={m.monthKey}
                          onPress={() =>
                            setMode({
                              type: "detail",
                              accountId: account.id,
                              monthKey: m.monthKey,
                            })
                          }
                          style={({ pressed }) => [
                            styles.monthPill,
                            {
                              overflow: "hidden",
                              backgroundColor: active
                                ? theme.leather.colors[1]
                                : theme.card,
                              borderColor: active
                                ? theme.leather.edge
                                : hexToRgba(theme.leather.accent, 0.22),
                              opacity: pressed ? 0.85 : 1,
                            },
                          ]}
                        >
                          {active ? (
                            <DarkLeatherSurface theme={theme} radius={13} />
                          ) : (
                            <LightLeatherSurface theme={theme} radius={13} />
                          )}
                          <Text
                            style={[
                              styles.monthPillLabel,
                              {
                                color: active ? "rgba(255,255,255,0.78)" : theme.muted,
                              },
                            ]}
                          >
                            {formatMonthKeyLabel(m.monthKey, "short")}
                          </Text>
                          <Text
                            style={[
                              styles.monthPillAmt,
                              {
                                color: active ? "#ffffff" : theme.ink,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {hidden ? "••" : money(m.total, true)}
                          </Text>
                          {m.paid ? (
                            <Icon
                              name="check"
                              size={11}
                              color={active ? "#6ee7b7" : "#10b981"}
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {/* Selected month breakdown */}
                  <View
                    style={[
                      styles.itemCard,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                      cardShadow(theme.dark),
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={18} />
                    <View style={styles.monthBreakHeader}>
                      <View>
                        <Text style={[styles.monthBreakTitle, { color: theme.ink }]}>
                          {formatMonthKeyLabel(activeMonth.monthKey, "long")}
                        </Text>
                        <Text style={[styles.itemStatus, { color: activeMonth.paid ? "#10b981" : theme.muted }]}>
                          {activeMonth.paid ? "Paid for this month" : `Due day ${account.dueDay}`}
                        </Text>
                      </View>
                      <Text style={[styles.monthBreakTotal, { color: activeMonth.paid ? theme.muted : theme.ink }]}>
                        {hidden ? "₱••••" : money(activeMonth.total)}
                      </Text>
                    </View>

                    {activeMonth.baseAmount > 0 ? (
                      <View style={[styles.breakdownRow, { borderTopColor: hexToRgba(theme.leather.accent, 0.12) }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.breakdownName, { color: theme.ink }]}>
                            Existing monthly balance
                          </Text>
                          <Text style={[styles.breakdownMeta, { color: theme.muted }]}>
                            Base bill
                          </Text>
                        </View>
                        <Text style={[styles.breakdownAmt, { color: theme.ink }]}>
                          {hidden ? "••••" : money(activeMonth.baseAmount)}
                        </Text>
                      </View>
                    ) : null}

                    {activeMonth.items.map(({ purchase, installmentIndex }) => (
                      <Pressable
                        key={purchase.id}
                        onPress={() => openEditPurchase(account, purchase, mode.monthKey)}
                        style={[styles.breakdownRow, { borderTopColor: hexToRgba(theme.leather.accent, 0.12) }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.breakdownName, { color: theme.ink }]} numberOfLines={1}>
                            {purchase.title}
                          </Text>
                          <Text style={[styles.breakdownMeta, { color: theme.muted }]}>
                            {`${installmentIndex}/${purchase.months} mo${purchase.purchaseDate ? ` · Bought ${purchase.purchaseDate}` : ""}`}
                          </Text>
                        </View>
                        <Text style={[styles.breakdownAmt, { color: theme.ink }]}>
                          {hidden ? "••••" : money(purchase.monthlyAmount)}
                        </Text>
                      </Pressable>
                    ))}

                    {activeMonth.total === 0 ? (
                      <Text style={[styles.emptyMonthNote, { color: theme.muted }]}>
                        No payments scheduled for this month.
                      </Text>
                    ) : (
                      <View style={styles.itemActions}>
                        {activeMonth.paid ? (
                          <Pressable
                            onPress={() => onTogglePaid(account.id, activeMonth.monthKey)}
                            style={[
                              styles.actionChip,
                              { backgroundColor: hexToRgba("#10b981", 0.16) },
                            ]}
                          >
                            <Icon name="check" size={12.5} color="#10b981" />
                            <Text style={[styles.actionChipText, { color: "#10b981" }]}>
                              Paid · Undo
                            </Text>
                          </Pressable>
                        ) : visibleWallets.length > 0 ? (
                          <Pressable
                            onPress={() => openPay(account, activeMonth.monthKey)}
                            style={[
                              styles.payChip,
                              {
                                overflow: "hidden",
                                backgroundColor: theme.leather.colors[1],
                              },
                            ]}
                          >
                            <DarkLeatherSurface theme={theme} radius={10} />
                            <Icon name="check" size={12.5} color="#ffffff" />
                            <Text style={styles.payChipText}>
                              {`Pay ${hidden ? "••••" : money(activeMonth.total)}`}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {/* All purchases */}
                  {allPurchases.length > 0 ? (
                    <View style={{ gap: 6 }}>
                      <Text style={[styles.fieldLabel, { color: theme.muted, marginLeft: 4 }]}>
                        ALL PURCHASES ({allPurchases.length})
                      </Text>
                      {allPurchases.map((p) => (
                        <Pressable
                          key={p.id}
                          onPress={() => openEditPurchase(account, p, mode.monthKey)}
                          style={({ pressed }) => [
                            styles.purchaseListRow,
                            {
                              overflow: "hidden",
                              backgroundColor: theme.card,
                              borderColor: hexToRgba(theme.leather.accent, 0.2),
                              opacity: pressed ? 0.78 : 1,
                            },
                          ]}
                        >
                          <LightLeatherSurface theme={theme} radius={14} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.breakdownName, { color: theme.ink }]} numberOfLines={1}>
                              {p.title}
                            </Text>
                            <Text style={[styles.breakdownMeta, { color: theme.muted }]}>
                              {`${formatMonthKeyLabel(p.startMonth)} · ${p.months} mo${p.months > 1 ? "s" : ""}${p.purchaseDate ? ` · ${p.purchaseDate}` : ""}`}
                            </Text>
                          </View>
                          <Text style={[styles.breakdownAmt, { color: theme.ink }]}>
                            {`${hidden ? "••••" : money(p.monthlyAmount)}/mo`}
                          </Text>
                          <Icon name="chevron" size={14} color={theme.muted} />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  </Animated.ScrollView>
                  <EdgeFade
                    position="top"
                    color={theme.page}
                    size={22}
                    opacity={bodyScrollY.interpolate({
                      inputRange: [0, 20],
                      outputRange: [0, 1],
                      extrapolate: "clamp",
                    })}
                  />
                  <EdgeFade position="bottom" color={theme.page} size={26} />
                </View>

                <View style={styles.footer}>
                  <ScalePressable
                    onPress={() => openAddPurchase(account, mode.monthKey)}
                    scaleTo={0.965}
                    style={[
                      styles.footerBtn,
                      {
                        overflow: "hidden",
                        flexDirection: "row",
                        gap: 7,
                        backgroundColor: theme.leather.colors[1],
                        borderColor: theme.leather.edge,
                      },
                      cardShadow(theme.dark),
                    ]}
                  >
                    <DarkLeatherSurface theme={theme} radius={16} />
                    <Icon name="plus" size={15} color="#ffffff" />
                    <Text style={styles.saveBtnText}>Add purchase</Text>
                  </ScalePressable>
                </View>
              </>
            );
          })() : mode.type === "purchase" ? (() => {
            const account = accounts.find((a) => a.id === mode.accountId);
            if (!account) return null;
            const parsedMonthly = Math.max(0, Number(pAmountText.replace(/,/g, "")) || 0);
            const totalPlan = Number((parsedMonthly * pMonths).toFixed(2));
            const endMonthKey = shiftMonthKey(pStartMonth, Math.max(0, pMonths - 1));
            return (
              <>
                <View style={styles.header}>
                  <ScalePressable
                    onPress={() =>
                      setMode({
                        type: "detail",
                        accountId: account.id,
                        monthKey: mode.returnMonthKey,
                      })
                    }
                    scaleTo={0.92}
                    accessibilityRole="button"
                    accessibilityLabel="Back to account"
                    style={[
                      styles.backBtn,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.leather.edge,
                        borderColor: theme.leather.edge,
                      },
                      cardShadow(theme.dark),
                    ]}
                  >
                    <DarkLeatherSurface theme={theme} radius={20} />
                    <Icon name="back" size={18} color="#ffffff" />
                  </ScalePressable>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.title, { color: theme.ink }]}>
                      {mode.editingId ? "Edit purchase" : "Add purchase"}
                    </Text>
                    <Text style={[styles.subtitle, { color: theme.muted }]}>
                      {`Adds to ${account.name} monthly bill`}
                    </Text>
                  </View>
                </View>

                <View style={{ flex: 1, position: "relative" }}>
                  <Animated.ScrollView
                    showsVerticalScrollIndicator={false}
                    style={styles.scroll}
                    contentContainerStyle={{ gap: 12, paddingTop: 6, paddingBottom: 18 }}
                    scrollEventThrottle={16}
                    onScroll={Animated.event(
                      [{ nativeEvent: { contentOffset: { y: bodyScrollY } } }],
                      { useNativeDriver: true }
                    )}
                  >
                  {/* Live Dark Leather Plan Preview */}
                  <View
                    style={[
                      styles.planHeroCard,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.leather.colors[1],
                        borderColor: theme.leather.edge,
                      },
                      cardShadow(theme.dark),
                    ]}
                  >
                    <DarkLeatherSurface theme={theme} radius={20} />
                    <View style={styles.planHeroTopRow}>
                      <Text style={styles.planHeroEyebrow} numberOfLines={1}>
                        {pTitle.trim() || "NEW PURCHASE"}
                      </Text>
                      <View style={styles.planHeroBadge}>
                        <Text style={styles.planHeroBadgeText}>
                          {pMonths === 1 ? "1 MONTH" : `${pMonths} MONTHS`}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.planHeroAmtRow}>
                      <Text
                        style={[
                          styles.planHeroAmt,
                          parsedMonthly <= 0 && { opacity: 0.6 },
                        ]}
                      >
                        {money(parsedMonthly)}
                      </Text>
                      <Text style={styles.planHeroPerMo}>
                        {pMonths === 1 ? "once" : "/ month"}
                      </Text>
                    </View>
                    <View style={styles.planHeroMetaRow}>
                      <Text style={styles.planHeroMetaText}>
                        {`Total ${money(totalPlan)}`}
                      </Text>
                      <Text style={styles.planHeroMetaText}>
                        {pMonths === 1
                          ? formatMonthKeyLabel(pStartMonth, "long")
                          : `${formatMonthKeyLabel(pStartMonth, "short")} – ${formatMonthKeyLabel(endMonthKey, "long")}`}
                      </Text>
                    </View>
                  </View>

                  {/* Item Name */}
                  <View
                    style={[
                      styles.stitchedFieldBox,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={16} />
                    <Text style={[styles.stitchedFieldLabel, { color: theme.muted }]}>
                      Item / order name
                    </Text>
                    <View style={styles.stitchedInputRow}>
                      <Icon name="bag" size={15} color={theme.leather.accent} />
                      <TextInput
                        value={pTitle}
                        onChangeText={setPTitle}
                        placeholder="e.g. Running shoes"
                        placeholderTextColor={hexToRgba(theme.muted, 0.72)}
                        style={[styles.stitchedFieldInput, { color: theme.ink }]}
                      />
                    </View>
                  </View>

                  {/* Monthly Amount */}
                  <View
                    style={[
                      styles.stitchedFieldBox,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={16} />
                    <Text style={[styles.stitchedFieldLabel, { color: theme.muted }]}>
                      Monthly amount
                    </Text>
                    <View style={styles.stitchedInputRow}>
                      <Text style={[styles.pesoFieldPrefix, { color: theme.leather.accent }]}>
                        ₱
                      </Text>
                      <TextInput
                        value={pAmountText}
                        onChangeText={setPAmountText}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor={hexToRgba(theme.muted, 0.72)}
                        style={[
                          styles.stitchedFieldInput,
                          { color: theme.ink, fontSize: 16, fontFamily: "Poppins_700Bold" },
                        ]}
                      />
                    </View>
                  </View>

                  {/* Start Month Stepper */}
                  <View style={{ gap: 6 }}>
                    <Text style={[styles.fieldLabel, { color: theme.muted, marginLeft: 4 }]}>
                      Start month
                    </Text>
                    <View
                      style={[
                        styles.monthStepper,
                        {
                          overflow: "hidden",
                          backgroundColor: theme.card,
                          borderColor: hexToRgba(theme.leather.accent, 0.24),
                        },
                      ]}
                    >
                      <LightLeatherSurface theme={theme} radius={16} />
                      <Pressable
                        onPress={() => setPStartMonth((m) => shiftMonthKey(m, -1))}
                        style={({ pressed }) => [
                          styles.monthStepBtn,
                          {
                            backgroundColor: hexToRgba(
                              theme.leather.accent,
                              theme.dark ? 0.22 : 0.1
                            ),
                            borderColor: hexToRgba(theme.leather.accent, 0.22),
                            transform: [{ scale: pressed ? 0.92 : 1 }],
                          },
                        ]}
                      >
                        <Icon name="back" size={15} color={theme.leather.accent} />
                      </Pressable>
                      <Text style={[styles.monthStepText, { color: theme.ink }]}>
                        {formatMonthKeyLabel(pStartMonth, "long")}
                      </Text>
                      <Pressable
                        onPress={() => setPStartMonth((m) => shiftMonthKey(m, 1))}
                        style={({ pressed }) => [
                          styles.monthStepBtn,
                          {
                            backgroundColor: hexToRgba(
                              theme.leather.accent,
                              theme.dark ? 0.22 : 0.1
                            ),
                            borderColor: hexToRgba(theme.leather.accent, 0.22),
                            transform: [{ scale: pressed ? 0.92 : 1 }],
                          },
                        ]}
                      >
                        <Icon name="chevron" size={15} color={theme.leather.accent} />
                      </Pressable>
                    </View>
                  </View>

                  {/* Duration */}
                  <View style={{ gap: 6 }}>
                    <Text style={[styles.fieldLabel, { color: theme.muted, marginLeft: 4 }]}>
                      Duration
                    </Text>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      {[1, 2, 3, 6, 12].map((m) => {
                        const active = pMonths === m;
                        return (
                          <Pressable
                            key={m}
                            onPress={() => setPMonths(m)}
                            style={[
                              styles.durationChip,
                              {
                                flex: 1,
                                overflow: "hidden",
                                backgroundColor: active
                                  ? theme.leather.colors[1]
                                  : theme.card,
                                borderColor: active
                                  ? theme.leather.edge
                                  : hexToRgba(theme.leather.accent, 0.24),
                              },
                            ]}
                          >
                            {active ? (
                              <DarkLeatherSurface theme={theme} radius={12} />
                            ) : (
                              <LightLeatherSurface theme={theme} radius={12} />
                            )}
                            <Text
                              style={[
                                styles.durationChipText,
                                { color: active ? "#ffffff" : theme.ink },
                              ]}
                              numberOfLines={1}
                            >
                              {m === 1 ? "1 mo" : `${m}m`}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {/* Purchase Date (Calendar Picker) */}
                  <DateTimePickerField
                    label="Purchase date"
                    value={isoDateToDate(pDate)}
                    onChange={(nextDate) => setPDate(dateToIsoDate(nextDate))}
                    theme={theme}
                  />
                  </Animated.ScrollView>
                  <EdgeFade
                    position="top"
                    color={theme.page}
                    size={22}
                    opacity={bodyScrollY.interpolate({
                      inputRange: [0, 20],
                      outputRange: [0, 1],
                      extrapolate: "clamp",
                    })}
                  />
                  <EdgeFade position="bottom" color={theme.page} size={26} />
                </View>

                <View style={styles.footer}>
                  {mode.editingId ? (
                    <ScalePressable
                      onPress={handleDeletePurchase}
                      scaleTo={0.94}
                      style={[
                        styles.deleteBtn,
                        {
                          backgroundColor: hexToRgba("#9e3c42", 0.14),
                          borderColor: hexToRgba("#9e3c42", 0.3),
                        },
                      ]}
                    >
                      <Icon name="trash" size={18} color={theme.dark ? "#f28b88" : "#9e3c42"} />
                    </ScalePressable>
                  ) : null}
                  <ScalePressable
                    onPress={() =>
                      setMode({
                        type: "detail",
                        accountId: account.id,
                        monthKey: mode.returnMonthKey,
                      })
                    }
                    scaleTo={0.965}
                    style={[
                      styles.footerBtn,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.26),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={16} />
                    <Text style={[styles.closeBtnText, { color: theme.ink }]}>
                      Cancel
                    </Text>
                  </ScalePressable>
                  <ScalePressable
                    onPress={handleSavePurchase}
                    disabled={parsedMonthly <= 0}
                    scaleTo={0.965}
                    style={[
                      styles.footerBtn,
                      {
                        overflow: "hidden",
                        backgroundColor: theme.leather.colors[1],
                        borderColor: theme.leather.edge,
                        opacity: parsedMonthly <= 0 ? 0.5 : 1,
                      },
                      cardShadow(theme.dark),
                    ]}
                  >
                    <DarkLeatherSurface theme={theme} radius={16} />
                    <Text style={styles.saveBtnText}>Save</Text>
                  </ScalePressable>
                </View>
              </>
            );
          })() : mode.type === "edit" ? (
            <>
              <View style={styles.header}>
                <ScalePressable
                  onPress={() => setMode({ type: "list" })}
                  scaleTo={0.92}
                  accessibilityRole="button"
                  accessibilityLabel="Back to PayLater list"
                  style={[
                    styles.backBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.leather.edge,
                      borderColor: theme.leather.edge,
                    },
                    cardShadow(theme.dark),
                  ]}
                >
                  <DarkLeatherSurface theme={theme} radius={20} />
                  <Icon name="back" size={18} color="#ffffff" />
                </ScalePressable>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, { color: theme.ink }]}>
                    {mode.editingId ? "Update PayLater" : "Add PayLater"}
                  </Text>
                  <Text style={[styles.subtitle, { color: theme.muted }]}>
                    Set your monthly bill, due day & term
                  </Text>
                </View>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.scroll}
                contentContainerStyle={styles.editorContent}
              >
                {/* Live Stitched PayLater Preview Card */}
                {(() => {
                  const activePreset = getPayLaterPreset(providerKey);
                  const activeWm = getPayLaterWordmark(providerKey);
                  const parsedAmt = Number(amountText);
                  const dispAmt =
                    amountText.trim() && Number.isFinite(parsedAmt) && parsedAmt > 0
                      ? money(parsedAmt)
                      : "₱0.00";
                  const dayNum = Math.max(
                    1,
                    Math.min(31, Math.round(Number(dueDayText) || 15))
                  );
                  const suffix =
                    dayNum % 100 >= 11 && dayNum % 100 <= 13
                      ? "th"
                      : dayNum % 10 === 1
                        ? "st"
                        : dayNum % 10 === 2
                          ? "nd"
                          : dayNum % 10 === 3
                            ? "rd"
                            : "th";
                  const totalM = Number(totalMonthsText);
                  const paidM = Number(paidMonthsText);
                  const termLabel =
                    Number.isFinite(totalM) && totalM > 0
                      ? ` · ${Number.isFinite(paidM) && paidM > 0 ? Math.min(totalM, Math.round(paidM)) : 0}/${Math.round(totalM)} mos`
                      : "";
                  const isLightBg = activePreset.key === "atome";
                  const heroInk = activePreset.ink;
                  const heroSub = isLightBg
                    ? "rgba(0, 0, 0, 0.68)"
                    : "rgba(255, 255, 255, 0.78)";
                  const pillBg = isLightBg
                    ? "rgba(0, 0, 0, 0.10)"
                    : activePreset.key === "luvit"
                      ? "rgba(152, 241, 18, 0.16)"
                      : "rgba(255, 255, 255, 0.18)";
                  return (
                    <View
                      style={[
                        styles.editorHero,
                        {
                          backgroundColor: activePreset.accent,
                          borderColor: isLightBg
                            ? "rgba(0, 0, 0, 0.14)"
                            : "rgba(255, 255, 255, 0.18)",
                        },
                        cardShadow(theme.dark),
                      ]}
                    >
                      <View style={styles.editorHeroTop}>
                        {activeWm ? (
                          <Image
                            source={activeWm.source}
                            resizeMode="contain"
                            tintColor={heroInk}
                            style={{
                              height: 22,
                              width: Math.min(165, 22 * activeWm.ratio),
                            }}
                          />
                        ) : (
                          <Text
                            style={[styles.editorHeroCustomName, { color: heroInk }]}
                            numberOfLines={1}
                          >
                            {name.trim() || "Custom PayLater"}
                          </Text>
                        )}
                        <View style={[styles.editorHeroBadge, { backgroundColor: pillBg }]}>
                          <Text style={[styles.editorHeroBadgeText, { color: heroInk }]}>
                            MONTHLY BILL
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[styles.editorHeroAmount, { color: heroInk }]}
                        numberOfLines={1}
                      >
                        {dispAmt}
                      </Text>
                      <Text style={[styles.editorHeroMeta, { color: heroSub }]} numberOfLines={1}>
                        Every {dayNum}
                        {suffix} of the month{termLabel}
                      </Text>
                    </View>
                  );
                })()}

                <Text style={[styles.fieldLabel, { color: theme.muted, marginLeft: 2, letterSpacing: 0.8 }]}>
                  PROVIDER
                </Text>
                <View style={styles.presetGrid}>
                  {[0, 3, 6].map((rowStart) => (
                    <View key={rowStart} style={styles.presetRow}>
                      {PAYLATER_PRESETS.slice(rowStart, rowStart + 3).map((p) => {
                        const active = providerKey === p.key;
                        const wm = getPayLaterWordmark(p.key);
                        return (
                          <Pressable
                            key={p.key}
                            onPress={() => {
                              setProviderKey(p.key);
                              if (!mode.editingId || PAYLATER_PRESETS.some((x) => x.name === name)) {
                                setName(p.key === "custom" ? "" : p.name);
                              }
                            }}
                            style={({ pressed }) => [
                              styles.presetChip,
                              {
                                overflow: "hidden",
                                backgroundColor: active ? p.accent : theme.card,
                                borderColor: active
                                  ? p.key === "atome"
                                    ? "rgba(20, 32, 26, 0.25)"
                                    : p.accent
                                  : hexToRgba(theme.leather.accent, 0.22),
                                transform: [{ scale: pressed ? 0.95 : 1 }],
                              },
                            ]}
                          >
                            {!active ? <LightLeatherSurface theme={theme} radius={12} /> : null}
                            {wm ? (
                              <Image
                                source={wm.source}
                                resizeMode="contain"
                                tintColor={active ? p.ink : theme.ink}
                                style={{
                                  height: 14,
                                  width: Math.min(82, 14 * wm.ratio),
                                  maxWidth: "92%",
                                }}
                              />
                            ) : (
                              <View style={styles.customChipInner}>
                                <View
                                  style={[
                                    styles.presetDot,
                                    { backgroundColor: active ? "#ffffff" : p.accent },
                                  ]}
                                />
                                <Text
                                  style={[
                                    styles.presetChipText,
                                    { color: active ? "#ffffff" : theme.ink },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {p.name}
                                </Text>
                              </View>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>

                <View
                  style={[
                    styles.softField,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.card,
                      borderColor: hexToRgba(theme.leather.accent, 0.24),
                    },
                  ]}
                >
                  <LightLeatherSurface theme={theme} radius={18} />
                  <Text style={[styles.fieldLabel, { color: theme.muted }]}>
                    Display name
                  </Text>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. SPayLater"
                    placeholderTextColor={theme.muted}
                    style={[styles.fieldInput, { color: theme.ink }]}
                  />
                </View>

                <View style={styles.twoCol}>
                  <View
                    style={[
                      styles.softField,
                      {
                        flex: 1.4,
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={18} />
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>
                      Monthly bill (₱)
                    </Text>
                    <TextInput
                      value={amountText}
                      onChangeText={setAmountText}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={theme.muted}
                      style={[styles.fieldInput, { color: theme.ink }]}
                    />
                  </View>
                  <View
                    style={[
                      styles.softField,
                      {
                        flex: 1,
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={18} />
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>
                      Due day (1-31)
                    </Text>
                    <TextInput
                      value={dueDayText}
                      onChangeText={setDueDayText}
                      keyboardType="number-pad"
                      placeholder="15"
                      placeholderTextColor={theme.muted}
                      maxLength={2}
                      style={[styles.fieldInput, { color: theme.ink }]}
                    />
                  </View>
                </View>

                <View style={styles.twoCol}>
                  <View
                    style={[
                      styles.softField,
                      {
                        flex: 1,
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={18} />
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>
                      Months (optional)
                    </Text>
                    <TextInput
                      value={totalMonthsText}
                      onChangeText={setTotalMonthsText}
                      keyboardType="number-pad"
                      placeholder="e.g. 6"
                      placeholderTextColor={theme.muted}
                      maxLength={2}
                      style={[styles.fieldInput, { color: theme.ink }]}
                    />
                  </View>
                  <View
                    style={[
                      styles.softField,
                      {
                        flex: 1,
                        overflow: "hidden",
                        backgroundColor: theme.card,
                        borderColor: hexToRgba(theme.leather.accent, 0.24),
                      },
                    ]}
                  >
                    <LightLeatherSurface theme={theme} radius={18} />
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>
                      Paid months (opt.)
                    </Text>
                    <TextInput
                      value={paidMonthsText}
                      onChangeText={setPaidMonthsText}
                      keyboardType="number-pad"
                      placeholder="0"
                      placeholderTextColor={theme.muted}
                      maxLength={2}
                      style={[styles.fieldInput, { color: theme.ink }]}
                    />
                  </View>
                </View>

                <View
                  style={[
                    styles.softField,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.card,
                      borderColor: hexToRgba(theme.leather.accent, 0.24),
                    },
                  ]}
                >
                  <LightLeatherSurface theme={theme} radius={18} />
                  <Text style={[styles.fieldLabel, { color: theme.muted }]}>
                    Note (optional)
                  </Text>
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="e.g. 5th of every month"
                    placeholderTextColor={theme.muted}
                    style={[styles.fieldInput, { color: theme.ink }]}
                  />
                </View>
              </ScrollView>

              <View style={styles.footer}>
                {mode.editingId ? (
                  <ScalePressable
                    onPress={() => {
                      onDeleteAccount(mode.editingId!);
                      setMode({ type: "list" });
                    }}
                    scaleTo={0.96}
                    style={[
                      styles.deleteBtn,
                      {
                        backgroundColor: hexToRgba("#e11d48", 0.12),
                        borderColor: hexToRgba("#e11d48", 0.3),
                      },
                    ]}
                  >
                    <Icon name="trash" size={16} color="#e11d48" />
                  </ScalePressable>
                ) : null}
                <ScalePressable
                  onPress={() => setMode({ type: "list" })}
                  scaleTo={0.965}
                  style={[
                    styles.footerBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.card,
                      borderColor: hexToRgba(theme.leather.accent, 0.26),
                    },
                  ]}
                >
                  <LightLeatherSurface theme={theme} radius={16} />
                  <Text style={[styles.closeBtnText, { color: theme.ink }]}>
                    Cancel
                  </Text>
                </ScalePressable>
                <ScalePressable
                  onPress={handleSubmitEdit}
                  scaleTo={0.965}
                  style={[
                    styles.footerBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.leather.colors[1],
                      borderColor: theme.leather.edge,
                    },
                    cardShadow(theme.dark),
                  ]}
                >
                  <DarkLeatherSurface theme={theme} radius={16} />
                  <Text style={styles.saveBtnText}>Save</Text>
                </ScalePressable>
              </View>
            </>
          ) : (
            <>
              <View style={styles.header}>
                <ScalePressable
                  onPress={() => setMode({ type: "list" })}
                  scaleTo={0.92}
                  accessibilityRole="button"
                  accessibilityLabel="Back to PayLater list"
                  style={[
                    styles.backBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.leather.edge,
                      borderColor: theme.leather.edge,
                    },
                    cardShadow(theme.dark),
                  ]}
                >
                  <DarkLeatherSurface theme={theme} radius={20} />
                  <Icon name="back" size={18} color="#ffffff" />
                </ScalePressable>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.title, { color: theme.ink }]}>
                    Pay {mode.item.name}
                  </Text>
                  <Text style={[styles.subtitle, { color: theme.muted }]}>
                    Amount: {hidden ? "₱••••" : money(getPayLaterEffectiveDueAmount(mode.item, mode.monthKey))} ·{" "}
                    {formatMonthKeyLabel(mode.monthKey, "long")}
                  </Text>
                </View>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 4,
                }}
              >
                <Text style={[styles.fieldLabel, { color: theme.muted, marginBottom: 0 }]}>
                  Pay using wallet
                </Text>
                {hasDiscreetHiddenWallets ? (
                  <Pressable
                    onPress={() => setShowHiddenInPicker((prev) => !prev)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: showHiddenInPicker }}
                    style={({ pressed }) => [
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 99,
                        borderWidth: 1,
                        backgroundColor: showHiddenInPicker
                          ? hexToRgba(theme.leather.accent, theme.dark ? 0.2 : 0.12)
                          : theme.card,
                        borderColor: showHiddenInPicker
                          ? theme.leather.accent
                          : hexToRgba(theme.leather.accent, 0.24),
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                      },
                    ]}
                  >
                    <Icon
                      name={showHiddenInPicker ? "eye" : "eye-off"}
                      size={12}
                      color={showHiddenInPicker ? theme.leather.accent : theme.muted}
                    />
                    <Text
                      style={{
                        fontFamily: "Poppins_600SemiBold",
                        fontSize: 11,
                        lineHeight: 14,
                        includeFontPadding: false,
                        textAlignVertical: "center",
                        marginTop: 1.5,
                        color: showHiddenInPicker ? theme.leather.accent : theme.muted,
                      }}
                    >
                      {showHiddenInPicker ? "Showing hidden" : "Show hidden"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.scroll}
                contentContainerStyle={{ gap: 8, paddingBottom: 6 }}
              >
                {visibleWallets.map((w) => {
                  const selected = w.id === selectedWalletId;
                  return (
                    <Pressable
                      key={w.id}
                      onPress={() => setSelectedWalletId(w.id)}
                      style={[
                        styles.walletPickRow,
                        {
                          backgroundColor: theme.card,
                          borderColor: selected
                            ? theme.leather.accent
                            : hexToRgba(theme.leather.accent, 0.22),
                        },
                      ]}
                    >
                      <WalletLogoBadge
                        logoKey={w.logoKey}
                        name={w.name}
                        mark={w.mark}
                        size={30}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemName, { color: theme.ink }]}>
                          {w.name}
                        </Text>
                        <Text style={[styles.itemStatus, { color: theme.muted }]}>
                          {hidden ? "₱••••" : money(w.balance)}
                        </Text>
                      </View>
                      {selected ? (
                        <Icon name="check" size={16} color={theme.leather.accent} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              <View style={styles.footer}>
                <ScalePressable
                  onPress={() => setMode({ type: "list" })}
                  scaleTo={0.965}
                  style={[
                    styles.footerBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.card,
                      borderColor: hexToRgba(theme.leather.accent, 0.26),
                    },
                  ]}
                >
                  <LightLeatherSurface theme={theme} radius={16} />
                  <Text style={[styles.closeBtnText, { color: theme.ink }]}>
                    Cancel
                  </Text>
                </ScalePressable>
                <ScalePressable
                  onPress={handleConfirmPay}
                  scaleTo={0.965}
                  style={[
                    styles.footerBtn,
                    {
                      overflow: "hidden",
                      backgroundColor: theme.leather.colors[1],
                      borderColor: theme.leather.edge,
                    },
                    cardShadow(theme.dark),
                  ]}
                >
                  <DarkLeatherSurface theme={theme} radius={16} />
                  <Text style={styles.saveBtnText}>Confirm payment</Text>
                </ScalePressable>
              </View>
            </>
          )}
        </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  card: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    flex: 1,
    overflow: "hidden",
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: "center",
    marginBottom: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  subtitle: {
    fontFamily: "Poppins_500Medium",
    fontWeight: "500",
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
    marginTop: 2,
  },
  addPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 13,
    borderWidth: 1,
  },
  addPillText: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 12.5,
    lineHeight: 16,
    includeFontPadding: false,
    marginTop: 1,
    color: "#ffffff",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  editorContent: {
    gap: 10,
    paddingBottom: 8,
  },
  emptyBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 8,
    overflow: "hidden",
  },
  emptyTitle: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 15,
    marginTop: 4,
  },
  emptySub: {
    fontFamily: "Poppins_500Medium",
    fontWeight: "500",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
  },
  emptyBtn: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
  },
  emptyBtnText: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 13,
    color: "#ffffff",
  },
  itemCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  itemTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontFamily: "Poppins_800ExtraBold",
    fontWeight: "800",
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
    marginTop: 1,
  },
  itemName: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  itemStatus: {
    fontFamily: "Poppins_600SemiBold",
    fontWeight: "600",
    fontSize: 11.5,
    lineHeight: 15,
    includeFontPadding: false,
    marginTop: 1,
  },
  itemAmount: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 14.5,
    lineHeight: 18,
    includeFontPadding: false,
  },
  itemActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
  },
  actionChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 10,
  },
  actionChipText: {
    fontFamily: "Poppins_600SemiBold",
    fontWeight: "600",
    fontSize: 11.5,
    lineHeight: 15,
    includeFontPadding: false,
    marginTop: 1,
  },
  payChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 10,
  },
  payChipText: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 11.5,
    lineHeight: 15,
    includeFontPadding: false,
    marginTop: 1,
    color: "#ffffff",
  },
  softField: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  fieldLabel: {
    fontFamily: "Poppins_600SemiBold",
    fontWeight: "600",
    fontSize: 11,
    lineHeight: 14,
    includeFontPadding: false,
    marginBottom: 4,
  },
  fieldInput: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 15,
    lineHeight: 20,
    paddingVertical: 2,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  presetGrid: {
    gap: 8,
    marginBottom: 4,
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
  },
  presetChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 8,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
  },
  customChipInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  wmBadge: {
    height: 32,
    minWidth: 52,
    paddingHorizontal: 9,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  editorHero: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 6,
    marginBottom: 4,
  },
  editorHeroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  editorHeroCustomName: {
    flex: 1,
    fontFamily: "Poppins_700Bold",
    fontSize: 16,
    includeFontPadding: false,
  },
  editorHeroBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 9,
  },
  editorHeroBadgeText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 9.5,
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
  editorHeroAmount: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 28,
    includeFontPadding: false,
    marginTop: 2,
  },
  editorHeroMeta: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11.5,
    includeFontPadding: false,
  },
  presetDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  presetChipText: {
    fontFamily: "Poppins_600SemiBold",
    fontWeight: "600",
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
    marginTop: 1.5,
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
  },
  walletPickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 15,
    borderWidth: 1,
  },
  closeBtn: {
    marginTop: 14,
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontWeight: "600",
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
    marginTop: 1,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  deleteBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  footerBtn: {
    flex: 1,
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    fontFamily: "Poppins_700Bold",
    fontWeight: "700",
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
    marginTop: 1,
    color: "#ffffff",
  },
  detailEditIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  monthPill: {
    minWidth: 74,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    gap: 2,
  },
  monthPillLabel: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 10.5,
    includeFontPadding: false,
  },
  monthPillAmt: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 12.5,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  monthBreakHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  monthBreakTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: 15,
    includeFontPadding: false,
  },
  monthBreakTotal: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 18,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    borderTopWidth: 1,
    gap: 10,
  },
  breakdownName: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 13,
    includeFontPadding: false,
  },
  breakdownMeta: {
    fontFamily: "Poppins_500Medium",
    fontSize: 11,
    includeFontPadding: false,
    marginTop: 1,
  },
  breakdownAmt: {
    fontFamily: "Poppins_700Bold",
    fontSize: 13,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  emptyMonthNote: {
    fontFamily: "Poppins_500Medium",
    fontSize: 12,
    textAlign: "center",
    paddingVertical: 14,
    includeFontPadding: false,
  },
  purchaseListRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  planHeroCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 6,
  },
  planHeroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  planHeroEyebrow: {
    flex: 1,
    color: "rgba(255,255,255,0.78)",
    fontFamily: "Poppins_700Bold",
    fontSize: 11,
    letterSpacing: 0.7,
    includeFontPadding: false,
  },
  planHeroBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  planHeroBadgeText: {
    color: "#ffffff",
    fontFamily: "Poppins_700Bold",
    fontSize: 9.5,
    letterSpacing: 0.6,
    includeFontPadding: false,
  },
  planHeroAmtRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    marginTop: 2,
  },
  planHeroAmt: {
    color: "#ffffff",
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 24,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  planHeroPerMo: {
    color: "rgba(255,255,255,0.74)",
    fontFamily: "Poppins_600SemiBold",
    fontSize: 12,
    includeFontPadding: false,
  },
  planHeroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.14)",
    paddingTop: 8,
    marginTop: 2,
  },
  planHeroMetaText: {
    color: "rgba(255,255,255,0.82)",
    fontFamily: "Poppins_600SemiBold",
    fontSize: 11,
    includeFontPadding: false,
  },
  stitchedFieldBox: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  stitchedFieldLabel: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: 10.5,
    marginBottom: 4,
    includeFontPadding: false,
  },
  stitchedInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  pesoFieldPrefix: {
    fontFamily: "Poppins_800ExtraBold",
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  stitchedFieldInput: {
    flex: 1,
    paddingVertical: 2,
    fontFamily: "Poppins_600SemiBold",
    fontSize: 14,
    lineHeight: 19,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  dateFieldHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  todayPillBtn: {
    paddingHorizontal: 9,
    paddingVertical: 2.5,
    borderRadius: 99,
    borderWidth: 1,
  },
  purchaseInput: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 0,
    fontFamily: "Poppins_600SemiBold",
    fontSize: 13.5,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  monthStepper: {
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 7,
  },
  monthStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  monthStepText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 13.5,
    includeFontPadding: false,
    marginTop: 1,
  },
  durationChip: {
    paddingHorizontal: 6,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  durationChipText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 12,
    includeFontPadding: false,
    textAlignVertical: "center",
    marginTop: 1,
  },
  todayResetText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 11.5,
    includeFontPadding: false,
  },
  planSummaryBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 2,
  },
  planSummaryText: {
    fontFamily: "Poppins_700Bold",
    fontSize: 12.5,
    includeFontPadding: false,
  },
});
