import { auth, A, db, F, call } from "./firebase.js";
import { applyTheme } from "./theme.js";
import { payLogos, onWalletInput, payStatus, isManualWallet } from "./pay-ui.js";
import { $, esc, uid, money, sum, bal, memIn, memName, unpaid, late, digits, initials, byDate, txForm, readTx, txRow, ic, roleNames, hasRole, auditFields, DUES, WALLETS, payOptions, PUBLIC_PAYMENT_CATEGORIES } from "./common.js?v=21";
import { D, watch, stop, add, set, logit } from "./data.js";
import { reportView, shareText } from "./reports.js";
import { screen as S, authForm, submitAuth, signup, saveProfile } from "./auth-ui.js";

// Member reports are available to all approved accounts; contact details and write actions stay role-gated.
const root = $("#app"), screen = (h) => S(root, h);
const initialAuthMode = new URLSearchParams(location.search).get("register") === "1" ? "up" : "in";
let flashT = 0;
let U = null, P = null, tab = "home", mode = "in", busy = false, flt = "all", q = "", lim = 30, ev = null, sec = "list", flash = "", authMode = initialAuthMode, unsub = null, started = false, missing = false, noticeOpen = false;
let rs = { k: "g", a: "", b: "", m: "" };
let reqFor = null;
const can = (...r) => hasRole(P, ...r);
const isRegistrar = () => can("registrar") && !can("admin", "treasurer");
const canIn = () => can("admin", "treasurer", "adder", "collector", "registrar") || perm("collect"), canOut = () => can("admin", "treasurer");
const canRecordExpense = () => can("admin", "treasurer", "expense_recorder");
const canManageMembers = () => can("admin", "treasurer", "secretary", "membership_coordinator"), canContact = () => can("admin", "treasurer", "secretary", "membership_coordinator", "collector");
const canSendNotices = () => can("communications_officer");
// Wallet payments need the admin to enable them, and a per-person permission for adders/viewers (treasurer/admin always have it).
const perm = (k) => can("admin", "treasurer") || (k === "collect" && can("collector")) || (can("adder", "viewer") && P?.perms?.[k] === true);
const canPay = () => perm("pay") && !!D.cfg.pay?.on, canCollect = () => perm("collect") && !!D.cfg.pay?.on;

function noticeSeen() {
  try { const a = JSON.parse(localStorage.getItem(`member-notices-${U?.uid}`) || "[]"); return new Set(Array.isArray(a) ? a : []); }
  catch { return new Set(); }
}
function noticePanel(list, title) {
  const sorted = [...list].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  return `<section class="notice-panel"><div class="notice-head"><h2>${esc(title)}</h2><button class="chip" data-act="notices">Xir</button></div>${sorted.map((n) => `<article class="notice-item"><div><span class="chip">${n.noticeKind === "public" ? "Guud" : "Xubnaha"}</span><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${esc(n.createdBy || "Maamulka")}${n.createdAt?.toDate ? " · " + esc(n.createdAt.toDate().toLocaleDateString("so-SO")) : ""}</small></div></article>`).join("") || '<p class="empty">Ogeysiis cusub ma jiro.</p>'}</section>`;
}
function noticeForm(collection, title, description) {
  const notices = [...D[collection]].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  return `<section class="notice-manager"><h3>${title}</h3><p class="hint">${description}</p><form class="card form" data-notice="${collection}"><label>Ciwaanka<input name="title" maxlength="100" required></label><label>Fariinta<textarea name="body" rows="3" maxlength="2000" required></textarea></label><button class="btn">U dir xubnaha</button></form><div class="card list">${notices.slice(0, 5).map((n) => `<article class="notice-item"><div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${esc(n.createdBy || "Maamulka")}${n.createdAt?.toDate ? " · " + esc(n.createdAt.toDate().toLocaleDateString("so-SO")) : ""}</small></div></article>`).join("") || '<p class="empty">Ogeysiis lama dirin.</p>'}</div></section>`;
}
function noticeView() {
  if (!canSendNotices()) return '<div class="card"><p>Oggolaansho uma haysatid dirista ogeysiisyada.</p></div>';
  return `<h2>Dir ogeysiis</h2><p class="hint">Xiriiriyaha ogeysiisku wuxuu fariin u diri karaa dhammaan xubnaha la ansixiyay. Ogeysiiska guud ma muuqdo bogga dadweynaha ee dibadda.</p>${noticeForm("memberNotices", "Ogeysiis xubnaha", "Waxaa arka xubnaha la ansixiyay.")}${noticeForm("publicNotices", "Ogeysiis guud oo xubnaha ah", "Waxaa arka dhammaan akoonnada xubnaha ee la ansixiyay.")}`;
}
const allNotices = () => [
  ...D.memberNotices.map((n) => ({ ...n, noticeKind: "member" })),
  ...D.publicNotices.map((n) => ({ ...n, noticeKind: "public" })),
];
const noticeKey = (n) => `${n.noticeKind}:${n.id}`;

if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("../sw.js").catch(() => {}));

let bootT = null;
A.onAuthStateChanged(auth, (u) => {
  unsub?.(); stop(); started = false; U = u; P = null; clearTimeout(bootT);
  if (!u) return authForm(root, authMode === "up", "Bogga Xubnaha");
  screen(`<p class="mute" style="text-align:center">Waa la furayaa…</p>`);
  bootT = setTimeout(() => { if (!P) screen(`<h1>Lama xiriiri karo</h1><p>Hubi internetka ama ogolaanshahaaga, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ka bax</button>`); }, 12000);
  unsub = F.onSnapshot(F.doc(db, "users", u.uid), (s) => { P = s.exists() ? s.data() : null; missing = !s.exists(); gate(); }, () => { P = null; missing = false; gate(); });
});

// An Auth account exists but its profile was never saved (e.g. the connection dropped during sign-up): let the person finish it.
function recover() {
  const phone = /@phone\.iskaashato\.app$/.test(U.email || "") ? U.email.split("@")[0] : "";
  if (!U.email) return screen(`<h1>Akoonka lama dhammaystirin</h1><p>Weydii maamulaha sare inuu kuu diyaariyo akoonkaaga.</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  screen(`<h1>Dhammaystir akoonkaaga</h1><form id="rcf" class="form"><label>Magacaaga<input name="name" autocomplete="name" required></label><label>Taleefanka (ikhtiyaari)<input name="phone" type="tel" inputmode="tel" value="${esc(phone)}"></label><button class="btn">Dhammaystir</button></form><button class="btn ghost" data-act="out">Ka bax</button>`);
}

function gate() {
  if (!U) return;
  clearTimeout(bootT);
  if (!P && missing && !signup.busy) return recover();
  if (!P) return screen(`<p class="mute">Akoonkaaga waa la diyaarinayaa…</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  if (can("pending")) return screen(`<h1>Waa la sugayaa</h1><p>Maamulaha sare ayaa akoonkaaga ogolaanaya. Marka la ogolaado, halkan ayaad ka arki doontaa xisaabta.</p><button class="btn ghost" data-act="out">Ka bax</button>`);
  if (!started) { started = true; watch(["members", "tx", "memberNotices", "publicNotices", ...(canContact() ? ["contacts"] : []), ...(canOut() ? ["smslog"] : []), ...(isRegistrar() ? [{ col: "editRequests", where: ["requested_by_user_id", "==", U.uid] }] : [])], () => render(), () => { flash = "Xogta lama heli karo. Hubi ogolaanshahaaga."; render(true); }); }
  render(true);
}

const getTabs = () => [["home", "Guud", "home"], ...(canIn() || canRecordExpense() ? [["add", "Ku dar", "coins"]] : []), ...(canSendNotices() ? [["notice", "Ogeysiis", "bell"]] : []), ["feed", "Dhaqaaq", "act"], ["ev", "Qaaraan", "heart"], ["mem", "Xubnaha", "users"], ["rep", "Warbixin", "doc"]];

function render(force) {
  applyTheme(D?.cfg?.theme);
  if (!P || can("pending")) return;
  if (!force && document.activeElement?.closest("form,#q")) return;
  const tabs = getTabs();
  if (tab !== "pay" && !tabs.some((t) => t[0] === tab)) tab = "home";
  const view = { home, pay: payView, add: addView, notice: noticeView, feed, ev: evView, mem: memView, rep: () => reportView(D, rs) }[tab]();
  const notices = allNotices();
  const noticeUnread = notices.filter((n) => !noticeSeen().has(noticeKey(n))).length;
  root.innerHTML = `<header class="top"><div class="in"><div><small>${esc(D.cfg.org)}</small><b>${money(D, bal(D))}</b></div><div class="top-actions"><button class="ico" data-act="notices" aria-label="Ogeysiisyada xubnaha">${ic("bell")}${noticeUnread ? `<i class="notice-dot">${noticeUnread > 9 ? "9+" : noticeUnread}</i>` : ""}</button><button class="ico" data-act="out" aria-label="Ka bax">${ic("out")}</button></div></div></header><main>${flash ? `<div class="note" role="status">${esc(flash)}</div>` : ""}${noticeOpen ? noticePanel(notices, "Ogeysiisyada iskaashatada") : ""}${view}</main><nav class="bar" style="--n:${tabs.length}">${tabs.map(([k, l, i]) => `<button data-tab="${k}" aria-current="${tab === k}">${ic(i)}<span>${l}</span>${k === "mem" && canOut() && late(D) ? '<i class="dot"></i>' : ""}</button>`).join("")}</nav>`;
  // Keep the confirmation visible for a few seconds (a snapshot re-render right after saving used to erase it instantly).
  if (flash) { clearTimeout(flashT); flashT = setTimeout(() => { flash = ""; document.querySelector("main > .note")?.remove(); }, 4000); }
}

function mine() {
  const m = D.members.find((x) => x.id === P.memberId);
  if (!m) return `<div class="card"><small>Xisaabtayda</small><p>Akoonkaaga weli lama xiriirin xubin. Weydii maamulaha sare inuu ku xiriiriyo.</p></div>`;
  const c = D.cfg, all = sum("in", D.tx.filter((x) => x.party === m.id)), paid = memIn(D, m.id);
  const st = c.dueAmt > 0 ? (paid >= c.dueAmt ? `<span class="chip ok">✓ Waa bixiyay</span>` : `<span class="chip bad">Dhiman ${money(D, c.dueAmt - paid)}${c.dueDate ? " · ilaa " + esc(c.dueDate) : ""}</span>`) : "";
  const fam = m.family ? sum("in", D.tx.filter((x) => D.members.find((z) => z.id === x.party)?.family === m.family)) : 0;
  return `<div class="card"><small>Xisaabtayda</small><b class="big">${esc(m.name)}</b><div class="two"><div><small>Wadarta aan bixiyay</small><b class="inc">${money(D, all)}</b></div>${m.family ? `<div><small>Qoyska ${esc(m.family)}</small><b>${money(D, fam)}</b></div>` : ""}</div>${st ? `<div class="acts">${st}</div>` : ""}</div>`;
}

function home() {
  const i = sum("in", D.tx), e = sum("out", D.tx), r = [...D.tx].sort(byDate).slice(0, 6);
  const verifiedRoles = roleNames(P).map((r) => `<span class="chip ok">✓ ${esc(r)} · La xaqiijiyay</span>`).join("");
  return `<section class="hero"><small>Hadhaagga hadda</small><strong>${money(D, i - e)}</strong><div class="two"><div><small>Soo gashay</small><b>${money(D, i)}</b></div><div><small>Baxay</small><b>${money(D, e)}</b></div></div><div class="ratio" role="img" aria-label="${i > 0 ? Math.min(100, Math.round((e / i) * 100)) : 0}% dakhliga ayaa la isticmaalay"><i style="width:${i > 0 ? Math.min(100, Math.round((e / i) * 100)) : 0}%"></i></div><small class="rlab">${i > 0 ? Math.min(100, Math.round((e / i) * 100)) : 0}% dakhliga ayaa la isticmaalay</small></section><div class="acts"><span class="hint">Doorarka maamulka kuu xaqiijiyay:</span>${verifiedRoles}</div><div class="qa">${canIn() ? `<button class="qa-i g" data-go="receive">${ic("coins")}<span>Qabo lacagta</span></button>` : ""}${canPay() ? `<button class="qa-i y" data-go="pay">${ic("wallet")}<span>Bixi lacagtaada</span></button>` : ""}<button class="qa-i r" data-tab="ev">${ic("heart")}<span>Qaaraan</span></button><button class="qa-i b" data-tab="rep">${ic("doc")}<span>Warbixin</span></button></div>${canOut() && late(D) ? `<button class="alert" data-go="due">⚠ ${unpaid(D).length} xubnood ma bixin lacagtii waqtigeedu dhammaaday</button>` : ""}<div style="height:12px"></div>${mine()}<h2>Dhawaan</h2><div class="card list">${r.map((x) => txRow(D, x)).join("") || '<p class="empty">Weli wax lama diiwaangelin.</p>'}</div>${accountBox()}`;
}

function accountBox() {
  return `<details class="card" style="margin-top:16px"><summary>Akoonkayga</summary><p><b>${esc(P.name || "")}</b><br><small>${P.phone ? "+" + esc(P.phone) : esc(P.email || "")}</small></p><form id="pwf" class="form"><label>Erayga sirta hadda<input name="cur" type="password" autocomplete="current-password" required></label><label>Eray sir ah oo cusub (ugu yaraan 8 xaraf)<input name="nw" type="password" minlength="8" autocomplete="new-password" required></label><button class="btn ghost">Beddel erayga sirta</button></form></details>`;
}

const REQ_ST = { pending: "Sugaya", approved: "La ogolaaday", rejected: "La diiday" };
// A registrar can never change an entry: they ask the admin, who applies or rejects the request.
const reqButton = (x) => isRegistrar() && x.type === "in" && (x.recorded_by_user_id || x.by) === U.uid ? `<div class="acts"><button class="chip" data-req="${esc(x.id)}">Codso sixitaan</button></div>` : "";
function reqPanel() {
  if (!isRegistrar()) return { form: "", list: "" };
  const tx = reqFor && D.tx.find((t) => t.id === reqFor);
  const form = tx ? `<form id="erf" class="card form"><h3>Codso sixitaan ama tirtirid</h3><p class="hint">${esc(memName(D, tx.party))} · ${money(D, tx.amt)} · ${esc(tx.date)}. Adigu ma sixi kartid ama ma tirtiri kartid; maamuluhu ayaa go'aan gaaraya.</p><label>Waxaad rabtaa<select name="action"><option value="edit">Sixid</option><option value="delete">Tirtirid</option></select></label><label>Qadarka cusub<input name="amt" type="number" step="0.01" min="0.01" value="${esc(tx.amt)}"></label><label>Taariikhda cusub<input name="date" type="date" value="${esc(tx.date)}"></label><label>Faahfaahin<input name="note" maxlength="80" value="${esc(tx.note || "")}"></label><label>Sababta<textarea name="reason" rows="2" minlength="3" maxlength="500" required></textarea></label><button class="btn">Dir codsiga</button><button type="button" class="btn ghost" data-act="reqcancel">Jooji</button></form>` : "";
  const mine = [...D.editRequests].sort((a, b) => (b.requested_at?.toMillis?.() || 0) - (a.requested_at?.toMillis?.() || 0)).slice(0, 10);
  const list = mine.length ? `<h3>Codsiyadayda</h3><div class="card list">${mine.map((r) => `<div class="it"><div class="tx"><b>${r.action === "delete" ? "Tirtirid" : "Sixid"}</b><small>${esc(r.reason)}</small></div><span class="chip ${r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : ""}">${esc(REQ_ST[r.status] || r.status)}</span></div>`).join("")}</div>` : "";
  return { form, list };
}

function addView() {
  if (!canOut() && !canRecordExpense() && mode === "out") mode = "in";
  if (!canIn() && canRecordExpense() && mode === "in") mode = "out";
  if (mode === "wallet" && !canCollect()) mode = "in";
  const list = D.tx.filter((x) => x.type === (mode === "out" ? "out" : "in")).sort(byDate).slice(0, 15);
  const opts = [...(canIn() ? [["in", "Qabo lacag"]] : []), ...(canOut() || canRecordExpense() ? [["out", "Kharash"]] : []), ...(canCollect() ? [["wallet", "Qabo Wallet"]] : [])];
  const seg = opts.length > 1 ? `<div class="seg" style="grid-template-columns:repeat(${opts.length},1fr)">${opts.map(([k, l]) => `<button data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join("")}</div>` : "";
  const body = mode === "wallet" ? payForm("collect") : mode === "in" && !D.members.length ? '<div class="card"><p>Weli xubin lama darin. Weydii lacag-qabaha.</p></div>' : txForm(D, mode, {}, { allowPublic: mode === "in" && perm("collect") });
  const rq = reqPanel();
  return `${rq.form}${seg}${body}<h2>Dhawaan</h2><div class="card list">${list.map((x) => txRow(D, x, reqButton(x))).join("") || '<p class="empty">Wax ma jiraan.</p>'}</div>${rq.list}`;
}

function payForm(kind) {
  const evs = [...new Set(D.tx.map((x) => x.ev).filter(Boolean))], me = D.members.find((x) => x.id === P.memberId);
  const due = me && D.cfg.dueAmt > 0 ? Math.max(0, D.cfg.dueAmt - memIn(D, me.id)) : "";
  const payOpts = payOptions(D.cfg.pay).filter((o) => kind === "pay" || !o.manual), manualOn = payOpts.filter((o) => o.manual).map((o) => o.wallet), manualMap = Object.fromEntries(payOpts.filter((o) => o.manual).map((o) => [o.wallet, o.account]));
  const walletList = payOpts.map((o) => o.wallet);
  const configuredCategories = Array.isArray(D.cfg.pay?.categories) ? D.cfg.pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : [];
  const allowedCategories = configuredCategories.length ? configuredCategories : PUBLIC_PAYMENT_CATEGORIES;
  const walletField = walletList.length ? `${payLogos(walletList, D.cfg.pay?.logos, manualOn)}<label>Wallet-ka aad adeegsanayso<select name="walletProvider" required><option value="" selected disabled>Dooro wallet-kaaga</option>${walletList.map((w) => `<option value="${esc(w)}">${esc(w)}</option>`).join("")}</select></label>` : "";
  const who = kind === "collect" ? `<label>Xubinta (lacagta loo qoraayo)<select name="memberId" required>${D.members.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select></label>` : "";
  const methods = D.cfg.pay?.bank ? `<label>Nooca lacag-bixinta<select name="method"><option value="wallet"${walletList.length ? " selected" : " disabled"}>Wallet</option><option value="bank"${walletList.length ? "" : " selected"}>Salaam Bank</option></select></label>` : "";
  const noMethod = !walletList.length && !D.cfg.pay?.bank;
  const paymentCategories = [DUES, ...allowedCategories];
  return `<form id="wf" class="card form" data-m="${kind}" data-manual="${esc(JSON.stringify(manualMap))}">${who}<label>Nooca lacagta<select name="category" required>${paymentCategories.map((c, i) => `<option value="${esc(c)}"${i === 0 ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label><label>Lacagta (${esc(D.cfg.cur)})<input class="amt" name="amount" type="number" step="0.01" min="0.5" inputmode="decimal" value="${kind === "pay" ? due : ""}" required></label>${methods}<label>${kind === "collect" ? "Taleefanka lacagta laga qaadayo" : "Taleefankaaga wallet-ka"}<input name="phone" type="tel" inputmode="tel" placeholder="Tusaale: 61xxxxxxx" autocomplete="tel" required></label><label>Goobta lacagta lagu qabtay/lagu gudbiyay (ikhtiyaari)<input name="location" maxlength="120" placeholder="Tusaale: xafiiska ama suuqa"></label>${walletField}<div data-manual-box hidden></div><label data-manual-only hidden>Transaction ID (lambarka fariinta lacag-bixinta)<input name="txnId" maxlength="40" autocomplete="off"></label><label>Mashruuca / ujeeddada (ikhtiyaari)<input name="ev" list="evl2" placeholder="Tusaale: maalgelinta mashruuca"><datalist id="evl2">${evs.map((p) => `<option value="${esc(p)}">`).join("")}</datalist></label><button class="btn inc"${busy || noMethod ? " disabled" : ""}>${noMethod ? "Wallet lama dejin" : busy ? "Sug… taleefanka geli PIN-ka" : kind === "pay" ? "Bixi lacagtaada hadda" : "Dir codsiga lacag-qabashada"}</button>${busy ? payStatus("pending") : ""}<p class="hint">Wallet-ka la doortay iyo lambarkaaga waa inay is waafaqaan. Marka WaafiPay ansixiyo, lacagta si toos ah ayay xisaabta u gashaa.${D.cfg.pay?.manual ? `<br><b>Habab gacanta ah (admin ayaa xaqiijinaya):</b><br>${esc(D.cfg.pay.manual).replace(/\n/g, "<br>")}` : ""}</p></form>`;
}
function payView() {
  if (!canPay()) return '<div class="card"><p>Ogolaansho uma haysatid. Weydii maamulaha.</p></div>';
  return `<button class="btn ghost" data-go="home">← Dib</button><h2>Bixi lacagtaada</h2>${payForm("pay")}`;
}

function feedRows() {
  const t = q.trim().toLowerCase();
  const all = [...D.tx].sort(byDate).filter((x) => (flt === "all" || x.type === flt) && (!t || [x.type === "in" ? memName(D, x.party) : x.party, x.cat, x.ev, x.note, x.location].join(" ").toLowerCase().includes(t)));
  return `<div class="card list">${all.slice(0, lim).map((x) => txRow(D, x)).join("") || '<p class="empty">Wax lama helin.</p>'}</div>${all.length > lim ? `<button class="btn ghost" data-more>Intaa kale (${all.length - lim})</button>` : ""}`;
}
function feed() {
  const b = (k, l) => `<button data-flt="${k}" aria-pressed="${flt === k}">${l}</button>`;
  return `<h2>Dhaqdhaqaaqa oo dhan</h2><div class="seg three">${b("all", "Dhammaan")}${b("in", "Soo gasha")}${b("out", "Kharash")}</div><input type="search" id="q" placeholder="Raadi magac, nooc, dhacdo…" value="${esc(q)}" aria-label="Raadi"><div id="fl">${feedRows()}</div>`;
}

function evView() {
  if (ev !== null) {
    const l = D.tx.filter((x) => (x.ev || "") === ev).sort(byDate), i = sum("in", l), e = sum("out", l);
    return `<button class="btn ghost" data-back>← Dib</button><h2>${esc(ev || "Aan dhacdo lahayn")}</h2><div class="card two"><div><small>Soo gashay</small><b class="inc">${money(D, i)}</b></div><div><small>Baxay</small><b class="exp">${money(D, e)}</b></div></div><div class="card" style="margin-top:10px"><small>Hadhaagga dhacdadan</small><b class="big">${money(D, i - e)}</b></div><h3>Dhaqdhaqaaqa</h3><div class="card list">${l.map((x) => txRow(D, x)).join("")}</div>`;
  }
  const o = {}; D.tx.forEach((x) => { const k = x.ev || ""; (o[k] = o[k] || [0, 0])[x.type === "in" ? 0 : 1] += x.amt; });
  const rows = Object.entries(o).sort((a, b) => b[1][0] - a[1][0]).map(([k, [p, q2]]) => `<button class="card evc" data-ev="${esc(k)}"><b>${esc(k || "Aan dhacdo lahayn")}</b><small>Soo gashay ${money(D, p)} · Baxay ${money(D, q2)}</small><div class="bar2" aria-hidden="true"><i style="width:${p ? Math.min(100, (q2 / p) * 100) : 0}%"></i></div><small>Hadhaag: <b class="${p - q2 >= 0 ? "inc" : "exp"}">${money(D, p - q2)}</b></small></button>`).join("");
  return `<h2>Qaaraan & dhacdooyin</h2><p class="hint">Taabo dhacdo si aad u aragto cidda bixisay iyo meesha lacagta loo isticmaalay.</p>${rows || '<p class="empty">Weli dhacdo lama diiwaangelin.</p>'}`;
}

function memView() {
  const t = canOut();
  const seg = t ? `<div class="seg"><button data-sec="list" aria-pressed="${sec === "list"}">Liiska</button><button data-sec="due" aria-pressed="${sec === "due"}">Xusuusin${late(D) ? " ⚠" : ""}</button></div>` : "";
  return `<h2>Xubnaha iyo qoysaska</h2>${seg}${t && sec === "due" ? dueView() : listView()}`;
}

function listView() {
  const fam = {}, c = D.cfg, tot = (id) => sum("in", D.tx.filter((x) => x.party === id)), fams = [...new Set(D.members.map((m) => m.family).filter(Boolean))];
  D.members.forEach((m) => { const k = m.family || "Aan qoys lahayn"; (fam[k] = fam[k] || []).push(m); });
  const paidCount = c.dueAmt > 0 ? D.members.filter((m) => memIn(D, m.id) >= c.dueAmt).length : 0;
  const unpaidCount = D.members.length - paidCount;
  const dueTotal = c.dueAmt > 0 ? D.members.reduce((s, m) => s + Math.max(0, c.dueAmt - memIn(D, m.id)), 0) : 0;
  const report = c.dueAmt > 0
    ? `<section class="dues-report"><h3>Warbixinta lacag-bixinta xubnaha</h3><p class="hint">Warbixintan waxaa wada arka xubnaha iskaashatada ee la ansixiyay. Waxaa lagu xisaabiyay lacagta xubinnimada laga bilaabo ${esc(c.pStart || "bilowga diiwaanka")}.</p><div class="dashboard-grid"><div class="card stat-card"><small>Bixiyay</small><b class="inc">${paidCount}</b></div><div class="card stat-card"><small>Aan bixin</small><b class="exp">${unpaidCount}</b></div><div class="card stat-card"><small>Lacagta dhiman</small><b class="exp">${money(D, dueTotal)}</b></div></div></section>`
    : `<section class="card dues-report"><h3>Warbixinta lacag-bixinta xubnaha</h3><p class="hint">Maamuluhu weli ma dejin lacagta waajibka ah ee xubin kasta. Qaaraanka la diiwaangeliyay xubin kasta ayaa ku qoran liiska hoose.</p></section>`;
  const form = canManageMembers() ? `<details class="card" style="margin-bottom:12px"><summary>＋ Ku dar xubin</summary><form id="mf" class="form"><label>Magaca<input name="name" required></label><label>Taleefan (+252…)<input name="tel" type="tel" inputmode="tel"></label><label>Qoyska (isku-darsan)<input name="family" list="fl"><datalist id="fl">${fams.map((x) => `<option value="${esc(x)}">`).join("")}</datalist></label><button class="btn">Ku dar</button></form></details>` : "";
  return `${form}${report}${Object.entries(fam).map(([k, a]) => `<h3>${esc(k)} <span>${a.length} · ${money(D, a.reduce((s, m) => s + tot(m.id), 0))}</span></h3><div class="card list">${a.map((m) => { const paid = memIn(D, m.id), owed = Math.max(0, Number(c.dueAmt) - paid); return `<div class="it"><div class="av ${c.dueAmt > 0 && owed === 0 ? "inc" : c.dueAmt > 0 ? "exp" : ""}">${esc(initials(m.name))}</div><div class="tx"><b>${esc(m.name)}</b><small>Wadarta qaaraanka: ${money(D, tot(m.id))}</small>${c.dueAmt > 0 ? `<small>Waajibka: la bixiyay ${money(D, paid)} · dhiman ${money(D, owed)}</small><span class="chip ${owed === 0 ? "ok" : "bad"}">${owed === 0 ? "Bixiyay" : c.dueDate && late(D) ? "Waqtigu dhaafay" : "Aan bixin"}</span>` : '<small class="mute">Lacag waajib ah wali lama dejin</small>'}</div></div>`; }).join("")}</div>`).join("") || '<p class="empty">Weli xubin ma jirto.</p>'}`;
}

function dueView() {
  const c = D.cfg, u = unpaid(D), n = D.members.length, ids = new Set(u.map((x) => x.id)), paid = D.members.filter((x) => !ids.has(x.id));
  const wa = (x) => encodeURIComponent(`Salaan ${x.name}, xusuusin: lacagta ${c.org} (${c.cur}${Math.round((c.dueAmt - memIn(D, x.id)) * 100) / 100}) waxaa kugu waajib ah ${c.dueDate ? "ilaa " + c.dueDate : "hadda"}. Mahadsanid.`);
  const smsN = (id) => (D.smslog || []).filter((s) => s.memberId === id && s.status === "sent").length;
  if (!(c.dueAmt > 0)) return '<div class="card"><p>Maamuluhu wuxuu dejiyaa lacagta iyo taariikhda bogga maamulka.</p></div>';
  return `<div class="card"><b>${money(D, c.dueAmt)}</b> xubin kasta${c.dueDate ? ` · ugu dambeyn ${esc(c.dueDate)}` : ""}<br><small>${n - u.length} bixiyay · ${u.length} ma bixin</small></div><button class="btn ghost" data-act="remind" style="margin-top:12px"${busy ? " disabled" : ""}>✉ Dir SMS xusuusin hadda (kuwa aan bixin)</button>${late(D) ? '<div class="note warn" style="margin-top:12px">⚠ Waqtigii wuu dhammaaday. Wac ama WhatsApp u dir:</div>' : ""}
<h3>Aan bixin <span>${u.length}</span></h3><div class="card list">${u.map((x) => `<div class="it"><div class="av exp">${esc(initials(x.name))}</div><div class="tx"><b>${esc(x.name)}</b><small>${esc(x.family || "")} · la bixiyay ${money(D, memIn(D, x.id))} · SMS ${smsN(x.id)}×</small>${x.tel ? `<div class="acts"><a class="chip" href="tel:${digits(x.tel)}">📞 Wac</a><a class="chip" href="https://wa.me/${digits(x.tel)}?text=${wa(x)}" target="_blank" rel="noopener">WhatsApp</a></div>` : "<small>Taleefan ma jiro</small>"}</div></div>`).join("") || '<p class="empty">Qof walba waa bixiyay ✓</p>'}</div>
<h3>Bixiyay <span>${paid.length}</span></h3><div class="card list">${paid.map((x) => `<div class="it"><div class="av inc">${esc(initials(x.name))}</div><div class="tx"><b>${esc(x.name)}</b><small>${esc(x.family || "")}</small></div><div class="am inc">${money(D, memIn(D, x.id))}</div></div>`).join("") || '<p class="empty">Weli qof ma bixin.</p>'}</div>`;
}

async function remind() {
  busy = true; render(true);
  try { const r = await call("sendReminders"); flash = `SMS: ${r.sent} la diray, ${r.failed} fashilmay, ${r.skipped} la dhaafay.`; }
  catch (e) { flash = e.message || "SMS lama diri karo."; }
  busy = false; render(true);
}

const deny = () => { flash = "Waa la diiday: ogolaansho uma haysatid."; render(true); };
async function share() { try { if (navigator.share) await navigator.share({ title: D.cfg.org, text: shareText(D) }); else window.open("https://wa.me/?text=" + encodeURIComponent(shareText(D)), "_blank", "noopener"); } catch { /* user cancelled */ } }

root.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab],[data-act],[data-mode],[data-flt],[data-more],[data-ev],[data-back],[data-sec],[data-go],[data-req]");
  if (!b) return;
  const s = b.dataset;
  if (s.tab) { tab = s.tab; ev = null; render(true); scrollTo(0, 0); }
  else if (s.go) {
    if (s.go === "receive") { tab = "add"; mode = "in"; }
    else if (s.go === "collect") { tab = "add"; mode = "wallet"; }
    else if (s.go === "due" || s.go === "dues") { tab = "mem"; sec = "report"; }
    else tab = s.go;
    render(true); scrollTo(0, 0);
  }
  else if (s.sec) { sec = s.sec; render(true); }
  else if (s.req) { reqFor = s.req; render(true); scrollTo(0, 0); }
  else if (s.act === "reqcancel") { reqFor = null; render(true); }
  else if (s.mode) { mode = s.mode; render(true); }
  else if (s.flt) { flt = s.flt; lim = 30; render(true); }
  else if ("more" in s) { lim += 30; $("#fl").innerHTML = feedRows(); }
  else if (s.ev !== undefined) { ev = s.ev; render(true); scrollTo(0, 0); }
  else if ("back" in s) { ev = null; render(true); }
  else if (s.act === "out") A.signOut(auth);
  else if (s.act === "notices") {
    noticeOpen = !noticeOpen;
    if (noticeOpen) { const seen = noticeSeen(); allNotices().forEach((n) => seen.add(noticeKey(n))); try { localStorage.setItem(`member-notices-${U.uid}`, JSON.stringify([...seen])); } catch {} }
    render(true);
  }
  else if (s.act === "sw") { authMode = authMode === "in" ? "up" : "in"; authForm(root, authMode === "up", "Bogga Xubnaha"); }
  else if (s.act === "remind") remind();
  else if (s.act === "pr") print();
  else if (s.act === "sh") share();
});

root.addEventListener("input", (e) => { if (e.target.id === "q") { q = e.target.value; lim = 30; $("#fl").innerHTML = feedRows(); } });
root.addEventListener("input", onWalletInput);
root.addEventListener("change", (e) => {
  onWalletInput(e);
  if (e.target.name === "party" && e.target.form?.id === "tf") {
    const field = e.target.form.querySelector("[data-donor-field]"), input = field?.querySelector("[name=donor]");
    if (field && input) { const isPublic = e.target.value === "public"; field.style.display = isPublic ? "grid" : "none"; input.required = isPublic; }
  } else if (e.target.name === "method") {
    const wallet = $("#wf [name=walletProvider]");
    if (wallet) wallet.required = e.target.value === "wallet";
  }
});

root.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (f.id === "af") submitAuth(f, authMode === "up");
  else if (f.id === "rcf") {
    const phone = d.phone.trim() ? normPhone(d.phone) : "";
    if (d.phone.trim() && !phone) return alert("Lambarka taleefanka waa khalad.");
    saveProfile(U, d.name.trim(), phone, U.email).catch(() => alert("Lama kaydin karo. Isku day mar kale."));
  }
  else if (f.id === "tf") {
    const t = f.dataset.t, x = readTx(f, t);
    if ((t === "in" && !canIn()) || (t === "out" && !canOut() && !canRecordExpense())) return deny();
    add("tx", { ...x, by: U.uid, byName: P.name, at: F.serverTimestamp(), ...auditFields(U.uid, F.serverTimestamp()) }).catch(deny);
    logit(P, U.uid, "Ku dar", `${t === "in" ? "soo gasha" : "kharash"} ${x.amt}`);
    flash = "Waa la kaydiyay ✓"; render(true); scrollTo(0, 0);
  } else if (f.id === "erf") {
    const tx = D.tx.find((t) => t.id === reqFor);
    if (!isRegistrar() || !tx) return deny();
    const action = d.action === "delete" ? "delete" : "edit", proposed = {};
    if (action === "edit") {
      const a = parseFloat(d.amt);
      if (Number.isFinite(a) && a > 0 && a !== tx.amt) proposed.amt = a;
      if (d.date && d.date !== tx.date) proposed.date = d.date;
      if ((d.note || "").trim() !== (tx.note || "")) proposed.note = (d.note || "").trim().slice(0, 80);
      if (!Object.keys(proposed).length) { flash = "Wax isbeddel ah ma aadan gelin."; render(true); return; }
    }
    add("editRequests", { txId: reqFor, action, reason: String(d.reason || "").trim().slice(0, 500), proposed, status: "pending", requested_by_user_id: U.uid, requested_by_name: P.name || "", requested_at: F.serverTimestamp() })
      .then(() => { flash = "Codsiga waa la diray ✓ Maamuluhu ayaa eegi doona."; reqFor = null; render(true); }).catch(deny);
  } else if (f.dataset.notice) {
    if (!canSendNotices() || !["memberNotices", "publicNotices"].includes(f.dataset.notice)) return deny();
    const title = d.title.trim(), body = d.body.trim();
    if (!title || !body) { flash = "Geli cinwaan iyo fariin aan bannaanayn."; render(true); return; }
    add(f.dataset.notice, { title, body, createdAt: F.serverTimestamp(), createdBy: P.name || "", createdByUid: U.uid })
      .then(() => { logit(P, U.uid, "Ogeysiis cusub", f.dataset.notice); flash = "Ogeysiiska waa la diray ✓"; })
      .catch(() => { flash = "Ogeysiiska lama diri karin. Hubi internetka iyo ogolaanshahaaga."; })
      .finally(() => render(true));
  } else if (f.id === "mf") {
    if (!canManageMembers()) return deny();
    const id = uid();
    set("members", id, { name: d.name.trim(), family: d.family.trim() }).catch(deny);
    if (d.tel.trim()) set("contacts", id, { tel: d.tel.trim() }).catch(deny);
    logit(P, U.uid, "Xubin cusub", d.name.trim());
    flash = "Xubinta waa la daray ✓"; render(true);
  } else if (f.id === "pwf") {
    const cu = auth.currentUser;
    A.reauthenticateWithCredential(cu, A.EmailAuthProvider.credential(cu.email, d.cur)).then(() => A.updatePassword(cu, d.nw))
      .then(() => { flash = "Erayga sirta waa la beddelay ✓"; }).catch(() => { flash = "Erayga sirta hadda jira waa khalad."; }).finally(() => render(true));
  } else if (f.id === "wf") {
    busy = true; render(true);
    call(isManualWallet(f, d.walletProvider) && f.dataset.m === "pay" ? "manualClaim" : "payRequest", { txnId: d.txnId, mode: f.dataset.m, amount: parseFloat(d.amount), phone: d.phone, memberId: d.memberId, category: d.category, ev: d.ev, method: d.method, walletProvider: d.walletProvider, location: d.location })
      .then((r) => { flash = r?.pending ? "Codsigaaga waa la helay; maamuluhu wuxuu xaqiijin doonaa lacagta ✓" : "Lacagta waa la helay ✓"; }).catch((x) => { flash = x.message || "Lacagta lama dhammaystirin."; })
      .finally(() => { busy = false; render(true); scrollTo(0, 0); });
  } else if (f.id === "rf") { rs = { k: d.k, a: d.a, b: d.b, m: d.m || rs.m }; render(true); }
});
