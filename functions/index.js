"use strict";
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const { purchase } = require("./waafi");
const { sendSms, validateSms } = require("./sms");
const { normPhone, normRole, userRoles, userHasRole, hasPerm, mask, amount, planReminders, DUES, WALLETS, PROVIDERS, providerOf, PUBLIC_PAYMENT_CATEGORIES } = require("./lib");
const gateway = require("./gateway");

admin.initializeApp();
const db = admin.firestore(), FV = admin.firestore.FieldValue;
setGlobalOptions({ region: "europe-west1", maxInstances: 10 });
const TZ = "Africa/Mogadishu";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const denied = () => new HttpsError("permission-denied", "Ogolaansho uma haysatid.");

async function who(req) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Marka hore gal.");
  const s = await db.doc(`users/${req.auth.uid}`).get();
  if (!s.exists) throw denied();
  const data = s.data(), roles = userRoles(data);
  return { uid: req.auth.uid, ...data, roles, role: normRole(data.role) || roles[0] || "" };
}
const isTreas = (u) => userHasRole(u, "admin", "treasurer");
const settings = async () => ((await db.doc("settings/main").get()).data() || {});
// Wallets a payer may be charged automatically: WaafiPay wallets (shared config) plus each own-API provider set to "auto".
function autoWallets(pay) {
  const w = (Array.isArray(pay.wallets) ? pay.wallets : WALLETS).filter((x) => WALLETS.includes(x));
  for (const p of PROVIDERS.slice(1)) if (pay.providers?.[p.id]?.on && pay.providers[p.id].mode === "auto") w.push(...p.wallets);
  return w;
}
const secret = async (n) => (await db.doc(`secrets/${n}`).get()).data() || null;

async function limit(key, max) { // simple hourly rate limit
  const ref = db.doc(`ratelimits/${key}_${Math.floor(Date.now() / 3600e3)}`);
  return db.runTransaction(async (t) => {
    const s = await t.get(ref), n = (s.exists ? s.data().n : 0) + 1;
    if (n > max) return false;
    t.set(ref, { n, exp: Date.now() + 7200e3 });
    return true;
  });
}

const OPTS = { enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true" }; // set after App Check is configured (see README)

// The income entry for an approved payment. Its id is the payment reference, so it can only ever exist once (idempotent).
const incomeDoc = (ref, p, txnId) => ({ type: "in", date: p.date || today(), party: p.memberId || "public", cat: p.cat, amt: p.amount, note: String(p.desc || "").slice(0, 80), ev: p.ev || "", rel: "", location: String(p.location || "").slice(0, 120), by: p.by || "public", byName: p.byName || "Dadweyne", donor: p.donor || "", via: "waafipay", ref, txnId: txnId || "", at: FV.serverTimestamp() });
async function createIncome(ref, p, txnId) {
  try { await db.doc(`tx/${ref}`).create(incomeDoc(ref, p, txnId)); } catch (e) { if (e.code !== 6 && !/ALREADY_EXISTS/.test(String(e.message))) throw e; }
}
// Keep the public summary in step with an approved payment (the public page cannot read private collections).
async function bumpSummary(amt, ev) {
  try {
    const ref = db.doc("pub/summary");
    await db.runTransaction(async (t) => {
      const s = await t.get(ref);
      if (!s.exists || !s.data().on) return;
      const S = s.data();
      if (S.showBalance) { S.income = (S.income || 0) + amt; S.balance = (S.balance || 0) + amt; }
      (S.campaigns || []).forEach((c) => { if (ev && c.name === ev) { c.collected += amt; c.donors = (c.donors || 0) + 1; } });
      S.at = new Date().toISOString();
      t.set(ref, S);
    });
  } catch (e) { console.warn("bumpSummary failed", e.message); }
}

// Core: ask the wallet for the money, and only if approved record the income. A timeout or network error is NOT treated as
// "failed" (the customer may still have approved): it is stored as "unknown" so the admin can check WaafiPay and resolve it.
async function charge({ amount: amt, phone, method, walletProvider, memberId, ev, cat, donor, by, byName, desc, location, cfg }) {
  const pay = cfg.pay || {};
  const prov = method === "bank" ? PROVIDERS[0] : providerOf(walletProvider), pc = prov && prov.id !== "waafi" ? pay.providers?.[prov.id] : null;
  if (!pay.on || !prov) throw new HttpsError("failed-precondition", "Lacag-bixinta weli lama dejin.");
  if (prov.id !== "waafi" && !(pc?.on && pc.mode === "auto")) throw new HttpsError("failed-precondition", `${prov.name} lama furin.`);
  const sec = await secret(prov.id === "waafi" ? "waafi" : "p_" + prov.id);
  if (!sec) throw new HttpsError("failed-precondition", `${prov.name}: furayaasha weli lama dejin.`);
  if (method === "bank" && !pay.bank) throw new HttpsError("failed-precondition", "Bank lama furin.");
  const ref = ("P" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toUpperCase();
  const pref = db.doc(`payments/${ref}`);
  const rec = { amount: amt, phone: mask(phone), method, walletProvider: walletProvider || "", memberId: memberId || null, ev: ev || "", donor: donor || "", by: by || "public", byName: byName || donor || "Dadweyne", cat, desc: String(desc).slice(0, 80), location: String(location || "").trim().slice(0, 120), date: today() };
  await pref.set({ ...rec, status: "pending", at: FV.serverTimestamp() });
  let r;
  try { r = prov.id === "waafi" ? await purchase(sec, { phone, amount: amt, ref, desc, method, currency: pay.currency || "USD" }) : await gateway.charge({ ...sec, env: pc.env || "sandbox" }, { phone, amount: amt, ref, desc, currency: pay.currency || "USD" }); } catch (e) { r = { ok: false, unknown: true, msg: `Xiriirka ${prov.name} waa go'ay ama waqtigii wuu dhamaaday` }; }
  await pref.update({ status: r.ok ? "paid" : r.unknown ? "unknown" : "failed", msg: String(r.msg || "").slice(0, 200), txnId: r.txnId || null, done: FV.serverTimestamp() });
  if (r.unknown) throw new HttpsError("deadline-exceeded", "Xaaladda lacagta lama hubo. Haddii taleefankaaga lacag laga jaray, la xiriir maamulaha; waa la hubin doonaa.");
  if (!r.ok) throw new HttpsError("aborted", `Lacagta lama dhammaystirin (${String(r.msg || "").slice(0, 80)})`);
  try { await createIncome(ref, rec, r.txnId); }
  catch (e) {
    await pref.update({ status: "paid_unrecorded" }).catch(() => {});
    throw new HttpsError("internal", "Lacagta waa la helay laakiin si toos ah looma diiwaangelin. Maamuluhu ayaa hubin doona.");
  }
  await bumpSummary(amt, ev);
  await db.collection("log").add({ a: "Lacag-bixin", d: `${amt} · ${prov.name} · ${ref}`, u: byName || donor || "Dadweyne", uid: by || "public", t: FV.serverTimestamp() });
  return { ok: true, ref };
}

// Admin resolves a payment whose outcome was unknown or whose entry was not written, after checking the WaafiPay dashboard.
exports.resolvePayment = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const ref = String(req.data?.ref || ""), action = req.data?.action;
  if (!ref || !["record", "dismiss"].includes(action)) throw new HttpsError("invalid-argument", "Codsiga waa khalad.");
  const pr = db.doc(`payments/${ref}`), s = await pr.get();
  if (!s.exists) throw new HttpsError("not-found", "Lacag-bixinta lama helin.");
  const p = s.data();
  if (!["unknown", "paid_unrecorded", "awaiting_verification"].includes(p.status)) throw new HttpsError("failed-precondition", "Lacag-bixintan horay ayaa loo xalliyay.");
  if (action === "record") {
    await createIncome(ref, p, p.txnId);
    await pr.update({ status: "paid", resolvedBy: u.name, done: FV.serverTimestamp() });
    await bumpSummary(p.amount, p.ev);
  } else await pr.update({ status: "failed", msg: "Maamule ayaa xaqiijiyay inaan la helin", resolvedBy: u.name, done: FV.serverTimestamp() });
  await db.collection("log").add({ a: "Lacag-bixin la xalliyay", d: `${ref}: ${action}`, u: u.name, uid: u.uid, t: FV.serverTimestamp() });
  return { ok: true };
});

// Member pays their own dues / Qaaraan ("pay" permission) or a collector requests it from a member's wallet ("collect" permission).
exports.payRequest = onCall({ timeoutSeconds: 90, ...OPTS }, async (req) => {
  const u = await who(req), d = req.data || {}, cfg = await settings(), pay = cfg.pay || {};
  const mode = d.mode === "collect" ? "collect" : "pay";
  if (!hasPerm(u, mode)) throw denied();
  const amt = amount(d.amount, pay.min || 0.5, pay.maxMember || 5000);
  const phone = normPhone(d.phone);
  if (!amt) throw new HttpsError("invalid-argument", "Lacagta waa khalad.");
  if (!phone) throw new HttpsError("invalid-argument", "Lambarka taleefanka waa khalad.");
  const method = d.method === "bank" ? "bank" : "wallet";
  const wallets = autoWallets(pay);
  const walletProvider = String(d.walletProvider || "");
  if (method === "wallet" && !wallets.includes(walletProvider)) throw new HttpsError("failed-precondition", "Dooro wallet uu maamuluhu oggolaaday.");
  const memberId = mode === "pay" ? u.memberId : String(d.memberId || "");
  const m = memberId ? await db.doc(`members/${memberId}`).get() : null;
  if (!m?.exists) throw new HttpsError("failed-precondition", mode === "pay" ? "Akoonkaaga weli lama xiriirin xubin." : "Xubinta lama helin.");
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const legacyEvent = d.purpose === "event", cat = String(d.category || "").trim() || (legacyEvent ? "Qaaraan" : DUES);
  const ev = String(d.ev || "").trim().slice(0, 80);
  if (cat !== DUES && !categories.includes(cat)) throw new HttpsError("invalid-argument", "Dooro nooc lacag-bixin oo la oggolaaday.");
  if (legacyEvent && !ev) throw new HttpsError("invalid-argument", "Dooro Qaaraanka.");
  if (!(await limit("m_" + phone, 10))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  return charge({ amount: amt, phone, method, walletProvider, memberId, ev, cat, by: u.uid, byName: u.name, desc: `${cat} · ${cfg.org || "Iskudan"} - ${m.data().name}`, location: String(d.location || "").trim().slice(0, 120), cfg });
});

// Public donation: no login. Income only, to the treasury, optionally to a published Qaaraan. There is no payout function anywhere.
exports.donate = onCall({ timeoutSeconds: 90, ...OPTS }, async (req) => {
  const d = req.data || {}, cfg = await settings(), pay = cfg.pay || {};
  if (!pay.on || !pay.public) throw new HttpsError("failed-precondition", "Gacan-geysiga dadweynaha lama furin.");
  const amt = amount(d.amount, pay.min || 1, pay.maxPublic || 500), phone = normPhone(d.phone);
  if (!amt) throw new HttpsError("invalid-argument", "Lacagta waa khalad.");
  if (!phone) throw new HttpsError("invalid-argument", "Lambarka taleefanka waa khalad.");
  const wallets = autoWallets(pay);
  const walletProvider = String(d.walletProvider || "");
  if (!wallets.includes(walletProvider)) throw new HttpsError("failed-precondition", "Dooro wallet uu maamuluhu oggolaaday.");
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const ev = String(d.ev || "").trim(), cat = String(d.category || "").trim() || (ev ? "Qaaraan" : "Deeq");
  if (!categories.includes(cat)) throw new HttpsError("invalid-argument", "Dooro nooc lacag-bixin oo la oggolaaday.");
  if (ev && !cfg.pub?.campaigns?.[ev]?.on) throw new HttpsError("invalid-argument", "Mashruuca/ujeeddadaas lama heli karo.");
  const ip = String(req.rawRequest?.ip || "x").replace(/[^\w]/g, "_");
  if (!(await limit("dg", 60)) || !(await limit("dp_" + phone, 3)) || !(await limit("di_" + ip, 12))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  const donor = String(d.name || "").trim().slice(0, 60);
  return charge({ amount: amt, phone, method: "wallet", walletProvider, memberId: null, ev, cat, donor, desc: `${cat} · ${cfg.org || ""}`, cfg });
});

// Manual mode (any own-API provider set to "Gacan"): the payer sends money to the admin's account and submits the Transaction ID.
// Nothing is recorded as income until an admin verifies it with the wallet statement and resolves it (resolvePayment > record).
exports.manualClaim = onCall({ timeoutSeconds: 30, ...OPTS }, async (req) => {
  const d = req.data || {}, cfg = await settings(), pay = cfg.pay || {};
  const w = String(d.walletProvider || ""), prov = providerOf(w), mw = prov && prov.id !== "waafi" ? pay.providers?.[prov.id] : null;
  if (!pay.on || !mw?.on || mw.mode !== "manual" || !mw.account) throw new HttpsError("failed-precondition", "Wallet-kan lama furin.");
  const u = req.auth ? await who(req) : null, member = u && hasPerm(u, "pay") && u.memberId ? u : null;
  if (!u && !pay.public) throw new HttpsError("failed-precondition", "Gacan-geysiga dadweynaha lama furin.");
  const amt = amount(d.amount, pay.min || 1, member ? pay.maxMember || 5000 : pay.maxPublic || 500), phone = normPhone(d.phone);
  const txn = String(d.txnId || "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (!amt) throw new HttpsError("invalid-argument", "Lacagta waa khalad.");
  if (!phone) throw new HttpsError("invalid-argument", "Lambarka taleefanka waa khalad.");
  if (txn.length < 4) throw new HttpsError("invalid-argument", "Geli Transaction ID sax ah.");
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const ev = String(d.ev || "").trim().slice(0, 80), cat = String(d.category || "").trim() || (ev ? "Qaaraan" : "Deeq");
  if (cat !== DUES && !categories.includes(cat)) throw new HttpsError("invalid-argument", "Dooro nooc lacag-bixin oo la oggolaaday.");
  if (cat === DUES && !member) throw new HttpsError("invalid-argument", "Lacagta xubinnimada waxaa bixin kara xubin gal ah.");
  if (!member && ev && !cfg.pub?.campaigns?.[ev]?.on) throw new HttpsError("invalid-argument", "Mashruuca/ujeeddadaas lama heli karo.");
  const ip = String(req.rawRequest?.ip || "x").replace(/[^\w]/g, "_");
  if (!(await limit("mg", 60)) || !(await limit("mp_" + phone, 5)) || !(await limit("mi_" + ip, 12))) throw new HttpsError("resource-exhausted", "Isku day mar dambe.");
  const dup = await db.collection("payments").where("txnId", "==", txn).limit(5).get();
  if (dup.docs.some((x) => x.data().walletProvider === w)) throw new HttpsError("already-exists", "Transaction ID-gan horey ayaa loo diray.");
  const ref = ("M" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toUpperCase(), donor = String(d.name || "").trim().slice(0, 60);
  await db.doc(`payments/${ref}`).set({ amount: amt, phone: mask(phone), method: "manual", walletProvider: w, memberId: member?.memberId || null, ev, donor, by: u?.uid || "public", byName: u?.name || donor || "Dadweyne", cat, desc: `${cat} · ${cfg.org || "Iskudan"}`.slice(0, 80), location: "", date: today(), status: "awaiting_verification", txnId: txn, msg: "Sugaya xaqiijin maamule", at: FV.serverTimestamp() });
  await db.collection("log").add({ a: "Lacag gacan (sugaya)", d: `${amt} · ${w} · ${ref}`, u: u?.name || donor || "Dadweyne", uid: u?.uid || "public", t: FV.serverTimestamp() });
  return { ok: true, ref, pending: true };
});

// Admin stores gateway/SMS credentials. Secrets are write-only: they are never sent back to any client.
exports.saveSecrets = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const name = req.data?.name;
  if (!["waafi", "sms", ...PROVIDERS.slice(1).map((p) => "p_" + p.id)].includes(name)) throw new HttpsError("invalid-argument", "Magac khalad ah.");
  const ref = db.doc(`secrets/${name}`), next = { ...((await ref.get()).data() || {}) };
  for (const [k, v] of Object.entries(req.data.data || {})) if (typeof v === "string" && v.trim()) next[k] = v.trim().slice(0, 2000);
  for (const k of ["endpoint", "url", "sandboxUrl"]) if (next[k] && !/^https:\/\//.test(next[k])) throw new HttpsError("invalid-argument", "Endpoint waa inuu ahaadaa https.");
  await ref.set(next);
  await db.collection("log").add({ a: "Furayaal", d: name, u: u.name, uid: u.uid, t: FV.serverTimestamp() });
  return { ok: true };
});
// Admin sets a new password for a member who forgot theirs (members sign in with phone + password, so there is no e-mail reset).
exports.resetPassword = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const uid = String(req.data?.uid || ""), pw = String(req.data?.password || "");
  if (!uid || pw.length < 8) throw new HttpsError("invalid-argument", "Erayga sirta waa ugu yaraan 8 xaraf.");
  await admin.auth().updateUser(uid, { password: pw });
  await db.collection("log").add({ a: "Eray sir", d: `la dejiyay: ${uid}`, u: u.name, uid: u.uid, t: FV.serverTimestamp() });
  return { ok: true };
});
exports.secretsStatus = onCall(async (req) => {
  const u = await who(req);
  if (!userHasRole(u, "admin")) throw denied();
  const [w, s, ...pv] = await Promise.all([secret("waafi"), secret("sms"), ...PROVIDERS.slice(1).map((p) => secret("p_" + p.id))]);
  const cfg = await settings();
  let smsReady = false;
  if (s) {
    try { validateSms(s, cfg.sms?.sender || ""); smsReady = true; }
    catch { smsReady = false; }
  }
  const providers = Object.fromEntries(PROVIDERS.slice(1).map((p, i) => [p.id, pv[i] ? { set: !gateway.validateGateway(pv[i]), env: pv[i].env || "sandbox" } : { set: false }]));
  return { providers, waafi: w ? { set: !!(w.merchantUid && w.apiUserId && w.apiKey), env: w.env || "sandbox" } : null, sms: s ? { set: smsReady, provider: s.provider } : null };
});

async function runReminders({ manual = false, by = "auto" }) {
  const cfg = await settings(), sms = cfg.sms || {};
  if (!sms.on) {
    if (manual) throw new HttpsError("failed-precondition", "SMS waa dansan. Marka hore ka oggolow dejinta SMS-ka.");
    return { skipped: "off" };
  }
  const sec = await secret("sms");
  if (!sec) { if (manual) throw new HttpsError("failed-precondition", "SMS weli lama dejin."); return { skipped: "no-sms" }; }
  try { validateSms(sec, sms.sender || ""); }
  catch (e) {
    if (manual) throw new HttpsError("failed-precondition", e.message || "Dejinta SMS sax ma aha.");
    return { skipped: "invalid-sms" };
  }
  const [ms, cs, ts, sl] = await Promise.all([db.collection("members").get(), db.collection("contacts").get(), db.collection("tx").where("type", "==", "in").get(), db.collection("smslog").where("day", "==", today()).get()]);
  const paid = {};
  ts.docs.forEach((x) => { const t = x.data(); if (t.cat === DUES && (!cfg.pStart || t.date >= cfg.pStart)) paid[t.party] = (paid[t.party] || 0) + t.amt; });
  const plan = planReminders({ cfg, sms, members: ms.docs.map((x) => ({ id: x.id, name: x.data().name })), tel: Object.fromEntries(cs.docs.map((x) => [x.id, x.data().tel])), paid, sentToday: new Set(sl.docs.map((x) => x.data().memberId)), today: today(), manual });
  if (plan.error && manual) throw new HttpsError("failed-precondition", "Marka hore deji lacagta la rabo (Dejin).");
  let sent = 0, failed = 0;
  for (const p of plan.list) {
    let r; try { r = await sendSms(sec, { to: "+" + p.phone, text: p.text, sender: sms.sender }); } catch (e) { r = { ok: false, msg: String(e.message || e) }; }
    await db.collection("smslog").add({ memberId: p.id, name: p.name, phone: mask(p.phone), day: today(), kind: manual ? "manual" : "auto", status: r.ok ? "sent" : "failed", msg: String(r.msg || "").slice(0, 160), by, at: FV.serverTimestamp() });
    r.ok ? sent++ : failed++;
  }
  return { sent, failed, skipped: plan.skipped || 0, days: plan.days ?? null };
}
exports.sendReminders = onCall({ timeoutSeconds: 300 }, async (req) => { const u = await who(req); if (!isTreas(u)) throw denied(); return runReminders({ manual: true, by: u.name }); });
exports.dailyReminders = onSchedule({ schedule: "0 9 * * *", timeZone: TZ, timeoutSeconds: 300 }, () => runReminders({}));
