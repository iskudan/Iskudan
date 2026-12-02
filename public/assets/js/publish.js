import { sum, THEMES, WALLETS, OTHER_PROVIDERS, ALL_WALLETS, PUBLIC_PAYMENT_CATEGORIES, roleKeys, roleNames } from "./common.js?v=21";

// Builds the public aggregate plus the admin-approved identities and roles of people authorized to collect funds.
export function buildSummary(D) {
  const p = D.cfg.pub || {};
  if (!p.on) return { on: false, at: new Date().toISOString() };
  const inc = sum("in", D.tx), exp = sum("out", D.tx), cm = p.campaigns || {};
  const campaigns = Object.entries(cm).filter(([n, v]) => v.on && D.tx.some((x) => x.ev === n)).map(([name, v]) => {
    const l = D.tx.filter((x) => x.ev === name);
    return { name, collected: sum("in", l), spent: sum("out", l), target: v.target || 0, donors: new Set(l.filter((x) => x.type === "in").map((x) => (x.party === "public" ? "p:" + x.id : x.party))).size };
  });
  const verifiedCollectors = (D.users || []).map((u) => {
    const roles = roleKeys(u);
    const collectionRoles = roles.filter((r) => ["admin", "treasurer", "collector"].includes(r) ||
      (["adder", "viewer"].includes(r) && u.perms?.collect === true));
    return { name: String(u.name || "").trim(), roles: !roles.includes("pending") ? roleNames({ roles: collectionRoles }) : [] };
  }).filter((u) => u.roles.length)
    .filter((u) => u.name && u.roles.length)
    .sort((a, b) => a.name.localeCompare(b.name));
  const pc = D.cfg.pay || {}, configuredCategories = Array.isArray(pc.categories) ? pc.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : [];
  const categories = configuredCategories.length ? configuredCategories : PUBLIC_PAYMENT_CATEGORIES;
  const pay = pc.on && pc.public ? { min: pc.min || 1, max: pc.maxPublic || 500, manual: pc.manual || "", wallets: (Array.isArray(pc.wallets) ? pc.wallets : WALLETS).filter((w) => WALLETS.includes(w)), categories, providers: Object.fromEntries(OTHER_PROVIDERS.filter((p) => pc.providers?.[p.id]?.on).map((p) => { const c = pc.providers[p.id], man = c.mode === "manual"; return [p.id, { on: true, mode: man ? "manual" : "auto", account: man ? String(c.account || "").slice(0, 80) : "" }]; })), logos: Object.fromEntries(Object.entries(pc.logos || {}).filter(([k, v]) => ALL_WALLETS.includes(k) && typeof v === "string" && v.startsWith("data:image/"))) } : null;
  return { on: true, theme: THEMES.some((t) => t.id === D.cfg.theme) ? D.cfg.theme : "teal", org: D.cfg.org, cur: D.cfg.cur, at: new Date().toISOString(), note: p.note || "", how: p.how || "", contact: p.contact || "", showBalance: !!p.showBalance, balance: p.showBalance ? inc - exp : null, income: p.showBalance ? inc : null, expense: p.showBalance ? exp : null, showMemberCount: !!p.showMemberCount, members: p.showMemberCount ? D.members.length : null, families: p.showMemberCount ? new Set(D.members.map((m) => m.family).filter(Boolean)).size : null, campaigns, verifiedCollectors, pay };
}
