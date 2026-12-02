"use strict";
// Pure helpers (no network, no Firestore) so they can be unit-tested.

// Somali mobile numbers: 252 + 9 digits starting with 6, 7 or 9 (EVC Plus 61/77, eDahab 62/65/66, ZAAD 63, Sahal 90, ...).
function normPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (!d.startsWith("252")) d = d.startsWith("0") ? "252" + d.slice(1) : d.length === 9 ? "252" + d : d;
  return /^252[679]\d{8}$/.test(d) ? d : null;
}
const normRole = (v) => String(v || "").trim().toLowerCase();
const userRoles = (user = {}) => {
  const saved = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
  return [...new Set(saved.map(normRole).filter(Boolean))];
};
const userHasRole = (user, ...expected) => userRoles(user).some((role) => expected.includes(role));
const hasPerm = (user, permission) => userHasRole(user, "admin", "treasurer") ||
  (permission === "collect" && userHasRole(user, "collector")) ||
  (userHasRole(user, "adder", "viewer") && user.perms?.[permission] === true);
// Phase 1: printing other members' summaries needs admin/treasurer or the explicit can_print_others permission.
const canPrintOthers = (user) => userHasRole(user, "admin", "treasurer") || user?.perms?.can_print_others === true;
const mask = (p) => "•••" + String(p).slice(-4);

function amount(v, min, max) {
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5); // positive = `to` is in the future

const DEFAULT_TEMPLATE = "Salaan {name}, xusuusin: lacagta {org} ({amount}) waxaa kugu waajib ah ilaa {due}. Mahadsanid.";
const DUES = "Lacagta xubinnimada";
// Every payment company has its own configuration. EVC Plus, ZAAD and Sahal share ONE (WaafiPay); the others are separate.
const PROVIDERS = [
  { id: "waafi", name: "WaafiPay", wallets: ["EVC Plus", "ZAAD", "Sahal"] },
  { id: "edahab", name: "eDahab", wallets: ["eDahab"] },
  { id: "premier", name: "Premier Wallet", wallets: ["Premier Wallet"] },
  { id: "ebesa", name: "eBesa", wallets: ["eBesa"] },
];
const WALLETS = PROVIDERS[0].wallets; // WaafiPay wallets
const providerOf = (wallet) => PROVIDERS.find((p) => p.wallets.includes(wallet)) || null;
const PUBLIC_PAYMENT_CATEGORIES = ["Qaaraan", "Lacag iskaashato", "Maalgelin", "Tabaruc", "Deeq", "Sadaqo", "Zakaat", "Lacag dhigasho", "Dakhli kale"];

// Decides who gets a reminder today. `paid` maps memberId -> amount paid this period.
function planReminders({ cfg, sms, members, tel, paid, sentToday, today, manual }) {
  const due = Number(cfg.dueAmt) || 0;
  if (!due) return { error: "dueAmt", list: [] };
  if (!manual && !cfg.dueDate) return { skipped: "no-due-date", list: [] };
  const days = daysBetween(today, cfg.dueDate);
  const sched = (Array.isArray(sms.remindDays) && sms.remindDays.length ? sms.remindDays : [3, 0, -3, -7]).map(Number);
  if (!manual && !sched.includes(days)) return { skipped: "not-today", days, list: [] };
  const list = []; let skipped = 0;
  for (const m of members) {
    const owed = due - (paid[m.id] || 0);
    if (owed <= 0) continue;
    const phone = normPhone(tel[m.id]);
    if (!phone || sentToday.has(m.id)) { skipped++; continue; }
    list.push({ id: m.id, name: m.name, phone, text: fill(sms.template || DEFAULT_TEMPLATE, { name: m.name, amount: `${cfg.cur || "$"}${Math.round(owed * 100) / 100}`, due: cfg.dueDate || "", org: cfg.org || "" }) });
  }
  return { list, skipped, days };
}

module.exports = { canPrintOthers, normPhone, normRole, userRoles, userHasRole, hasPerm, mask, amount, fill, daysBetween, planReminders, DEFAULT_TEMPLATE, DUES, WALLETS, PROVIDERS, providerOf, PUBLIC_PAYMENT_CATEGORIES };
