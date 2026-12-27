import type { ImageSourcePropType } from "react-native";

export type PayLaterPresetKey =
  | "spaylater"
  | "lazpaylater"
  | "tiktokpaylater"
  | "atome"
  | "ggives"
  | "billease"
  | "luvit"
  | "salmon"
  | "custom";

export type PayLaterPreset = {
  key: PayLaterPresetKey;
  name: string;
  short: string;
  accent: string;
  ink: string;
};

export const PAYLATER_PRESETS: PayLaterPreset[] = [
  { key: "spaylater", name: "SPayLater", short: "SP", accent: "#ee4d2d", ink: "#ffffff" },
  { key: "lazpaylater", name: "LazPayLater", short: "LZ", accent: "#1a237e", ink: "#ffffff" },
  { key: "tiktokpaylater", name: "TikTok PayLater", short: "TT", accent: "#111827", ink: "#ffffff" },
  { key: "atome", name: "Atome", short: "AT", accent: "#f0ff5f", ink: "#000000" },
  { key: "ggives", name: "GGives", short: "GG", accent: "#007dfe", ink: "#ffffff" },
  { key: "billease", name: "BillEase", short: "BE", accent: "#0284c7", ink: "#ffffff" },
  { key: "luvit", name: "Luvit", short: "LV", accent: "#2d3b37", ink: "#98f112" },
  { key: "salmon", name: "Salmon", short: "SM", accent: "#fa7268", ink: "#ffffff" },
  { key: "custom", name: "Custom", short: "PL", accent: "#475569", ink: "#ffffff" },
];

export type PayLaterPurchase = {
  id: string;
  title: string;
  monthlyAmount: number;
  startMonth: string; // "YYYY-MM"
  months: number; // >= 1 (1, 2, 3, 6, 12, ...)
  purchaseDate?: string; // "YYYY-MM-DD"
  createdAt: string;
};

export type PayLaterAccount = {
  id: string;
  providerKey: PayLaterPresetKey;
  name: string;
  dueAmount: number; // Base / existing monthly bill (optional when using purchases)
  dueDay: number;
  totalMonths?: number;
  paidMonthsCount?: number;
  note?: string;
  paidMonth?: string;
  paidMonths?: string[]; // List of paid "YYYY-MM" keys
  purchases?: PayLaterPurchase[];
  lastPaidAt?: string;
  updatedAt: string;
};

export type PayLaterWordmarkAsset = {
  source: ImageSourcePropType;
  ratio: number;
};

export const PAYLATER_WORDMARKS: Partial<Record<PayLaterPresetKey, PayLaterWordmarkAsset>> = {
  spaylater: { source: require("../../assets/paylater/spaylater.webp"), ratio: 5.0 },
  lazpaylater: { source: require("../../assets/paylater/lazpaylater.webp"), ratio: 6.434 },
  tiktokpaylater: { source: require("../../assets/paylater/tiktokpaylater.webp"), ratio: 7.685 },
  atome: { source: require("../../assets/paylater/atome.webp"), ratio: 4.424 },
  ggives: { source: require("../../assets/paylater/ggives.webp"), ratio: 5.141 },
  billease: { source: require("../../assets/paylater/billease.webp"), ratio: 5.75 },
  luvit: { source: require("../../assets/paylater/luvit.webp"), ratio: 3.265 },
  salmon: { source: require("../../assets/paylater/salmon.webp"), ratio: 4.462 },
};

export function getPayLaterWordmark(
  key: PayLaterPresetKey
): PayLaterWordmarkAsset | undefined {
  return PAYLATER_WORDMARKS[key];
}

export function getPayLaterPreset(key: PayLaterPresetKey): PayLaterPreset {
  return (
    PAYLATER_PRESETS.find((p) => p.key === key) ||
    PAYLATER_PRESETS[PAYLATER_PRESETS.length - 1]
  );
}

export function currentMonthKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  const now = new Date();
  const baseYear = match ? Number(match[1]) : now.getFullYear();
  const baseMonth = match ? Number(match[2]) - 1 : now.getMonth();
  const d = new Date(baseYear, baseMonth + delta, 1);
  return currentMonthKey(d);
}

export function compareMonthKeys(a: string, b: string): number {
  return a.localeCompare(b);
}

export function monthKeyDiff(fromKey: string, toKey: string): number {
  const a = /^(\d{4})-(\d{2})$/.exec(fromKey);
  const b = /^(\d{4})-(\d{2})$/.exec(toKey);
  if (!a || !b) return -1;
  return (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
}

export function formatMonthKeyLabel(
  monthKey: string,
  style: "long" | "short" = "long"
): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return d.toLocaleDateString(
    "en-US",
    style === "short" ? { month: "short" } : { month: "short", year: "numeric" }
  );
}

export function isPayLaterMonthPaid(
  item: PayLaterAccount,
  monthKey: string
): boolean {
  if (item.paidMonths?.includes(monthKey)) return true;
  return item.paidMonth === monthKey;
}

export function isPayLaterPaidForMonth(
  item: PayLaterAccount,
  now = new Date()
): boolean {
  return isPayLaterMonthPaid(item, currentMonthKey(now));
}

export type PayLaterMonthLineItem = {
  purchase: PayLaterPurchase;
  installmentIndex: number; // 1-indexed
};

export type PayLaterMonthBreakdown = {
  monthKey: string;
  baseAmount: number;
  items: PayLaterMonthLineItem[];
  total: number;
  paid: boolean;
};

export function getPayLaterMonthBreakdown(
  account: PayLaterAccount,
  monthKey: string
): PayLaterMonthBreakdown {
  const baseAmount = Math.max(0, Number(account.dueAmount) || 0);
  const items: PayLaterMonthLineItem[] = [];
  let purchasesSum = 0;

  for (const purchase of account.purchases ?? []) {
    const offset = monthKeyDiff(purchase.startMonth, monthKey);
    if (offset >= 0 && offset < purchase.months) {
      items.push({
        purchase,
        installmentIndex: offset + 1,
      });
      purchasesSum += Number(purchase.monthlyAmount) || 0;
    }
  }

  return {
    monthKey,
    baseAmount,
    items,
    total: Number((baseAmount + purchasesSum).toFixed(2)),
    paid: isPayLaterMonthPaid(account, monthKey),
  };
}

export function getPayLaterEffectiveDueAmount(
  account: PayLaterAccount,
  monthKey = currentMonthKey()
): number {
  return getPayLaterMonthBreakdown(account, monthKey).total;
}

export function getPayLaterUpcomingMonths(
  account: PayLaterAccount,
  fromMonthKey = currentMonthKey(),
  count = 6
): PayLaterMonthBreakdown[] {
  const out: PayLaterMonthBreakdown[] = [];
  for (let i = 0; i < count; i++) {
    out.push(getPayLaterMonthBreakdown(account, shiftMonthKey(fromMonthKey, i)));
  }
  return out;
}

export function normalizePayLaterPurchases(raw: unknown): PayLaterPurchase[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: PayLaterPurchase[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== "string" || typeof e.title !== "string") continue;
    const monthly = Number(e.monthlyAmount);
    const months = Math.round(Number(e.months));
    const startMonth =
      typeof e.startMonth === "string" && /^\d{4}-\d{2}$/.test(e.startMonth)
        ? e.startMonth
        : currentMonthKey();
    if (!Number.isFinite(monthly) || monthly <= 0) continue;
    out.push({
      id: e.id,
      title: e.title.trim() || "Purchase",
      monthlyAmount: Number(monthly.toFixed(2)),
      startMonth,
      months: Number.isFinite(months) && months >= 1 ? Math.min(60, months) : 1,
      purchaseDate:
        typeof e.purchaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.purchaseDate)
          ? e.purchaseDate
          : undefined,
      createdAt:
        typeof e.createdAt === "string" ? e.createdAt : new Date().toISOString(),
    });
  }
  return out.length > 0 ? out : undefined;
}

export function getPayLaterDueStatus(
  item: PayLaterAccount,
  now = new Date()
): {
  paid: boolean;
  dueDate: Date;
  daysUntil: number;
  label: string;
  tone: "paid" | "overdue" | "soon" | "upcoming";
} {
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const clampedDay = Math.max(1, Math.min(daysInMonth, Math.round(item.dueDay || 1)));
  const dueDate = new Date(year, month, clampedDay);
  const todayStart = new Date(year, month, now.getDate());
  const daysUntil = Math.round(
    (dueDate.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000)
  );
  const dateLabel = dueDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  if (isPayLaterPaidForMonth(item, now)) {
    const mon = now.toLocaleDateString("en-US", { month: "short" });
    return {
      paid: true,
      dueDate,
      daysUntil,
      label: `Paid for ${mon}`,
      tone: "paid",
    };
  }

  if (daysUntil < 0) {
    const abs = Math.abs(daysUntil);
    return {
      paid: false,
      dueDate,
      daysUntil,
      label: `${abs}d overdue · ${dateLabel}`,
      tone: "overdue",
    };
  }
  if (daysUntil === 0) {
    return {
      paid: false,
      dueDate,
      daysUntil,
      label: `Due today · ${dateLabel}`,
      tone: "soon",
    };
  }
  if (daysUntil <= 5) {
    return {
      paid: false,
      dueDate,
      daysUntil,
      label: `Due in ${daysUntil}d · ${dateLabel}`,
      tone: "soon",
    };
  }
  return {
    paid: false,
    dueDate,
    daysUntil,
    label: `Due ${dateLabel}`,
    tone: "upcoming",
  };
}

export function normalizePayLaterAccounts(raw: unknown): PayLaterAccount[] {
  if (!Array.isArray(raw)) return [];
  const out: PayLaterAccount[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== "string" || typeof e.name !== "string") continue;
    const amt = Number(e.dueAmount);
    const day = Number(e.dueDay);
    const totalM = Number(e.totalMonths);
    const paidM = Number(e.paidMonthsCount);
    const key = (typeof e.providerKey === "string"
      ? e.providerKey
      : "custom") as PayLaterPresetKey;
    const validTotalM =
      Number.isFinite(totalM) && totalM > 0 ? Math.round(totalM) : undefined;
    const validPaidM =
      validTotalM && Number.isFinite(paidM) && paidM >= 0
        ? Math.min(validTotalM, Math.round(paidM))
        : validTotalM
          ? 0
          : undefined;
    const paidMonths = Array.isArray(e.paidMonths)
      ? e.paidMonths.filter(
          (m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m)
        )
      : undefined;
    out.push({
      id: e.id,
      providerKey: PAYLATER_PRESETS.some((p) => p.key === key) ? key : "custom",
      name: e.name.trim() || "PayLater",
      dueAmount: Number.isFinite(amt) && amt >= 0 ? amt : 0,
      dueDay: Number.isFinite(day) ? Math.max(1, Math.min(31, Math.round(day))) : 15,
      totalMonths: validTotalM,
      paidMonthsCount: validPaidM,
      note: typeof e.note === "string" && e.note.trim() ? e.note.trim() : undefined,
      paidMonth: typeof e.paidMonth === "string" ? e.paidMonth : undefined,
      paidMonths: paidMonths?.length ? paidMonths : undefined,
      purchases: normalizePayLaterPurchases(e.purchases),
      lastPaidAt: typeof e.lastPaidAt === "string" ? e.lastPaidAt : undefined,
      updatedAt:
        typeof e.updatedAt === "string" ? e.updatedAt : new Date().toISOString(),
    });
  }
  return out;
}

export function readPayLaterAccounts(
  settingsMap: Map<string, string>
): PayLaterAccount[] {
  const raw = settingsMap.get("paylater_accounts");
  if (!raw) return [];
  try {
    return normalizePayLaterAccounts(JSON.parse(raw));
  } catch {
    return [];
  }
}
