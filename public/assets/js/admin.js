import { auth, A, db, F, call } from "./firebase.js";
import { applyTheme } from "./theme.js";
import { payBadge, safeLogo, fileToLogo } from "./pay-ui.js";
import { $, esc, money, sum, bal, memIn, DUES, THEMES, WALLETS, OTHER_PROVIDERS, ALL_WALLETS, PUBLIC_PAYMENT_CATEGORIES, today, byDate, txForm, readTx, txRow, ic, ROLES, roleKeys, roleNames, hasRole, auditFields, late, unpaid, initials, uid, normPhone, phoneEmail } from "./common.js?v=21";
import { D, watch, stop } from "./data.js";
import { buildSummary } from "./publish.js";

const root = $("#app");
let flashT = 0;
let U = null, P = null, tab = "act", eid = null, mid = null, pend = null, secState = null, flash = "", unsub = null, started = false, profileError = false;
let txAdding = false, txMode = "in", txFilter = { query: "", type: "all", from: "", to: "" }, memberQuery = "", duesFilter = "all", userQuery = "", userRoleFilter = "all", logQuery = "";
let userStateFilter = "all", expandedUserId = null;
const userDrafts = new Map(), savingUsers = new Set(), pendingAdminWrites = new Set(), busyForms = new WeakSet();
const isAdmin = () => hasRole(P, "admin");

let bootT = null;
A.onAuthStateChanged(auth, (u) => {
  unsub?.(); stop(); started = false; profileError = false; U = u; P = null; clearTimeout(bootT);
  if (!u) return login();
  screen(`<p class="mute" style="text-align:center">Waa la furayaa…</p>`);
  bootT = setTimeout(() => { if (!P) screen(`<h1>Lama xiriiri karo</h1><p>Hubi internetka ama ogolaanshahaaga, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ka bax</button>`); }, 12000);
  unsub = F.onSnapshot(F.doc(db, "users", u.uid), (s) => { profileError = false; P = s.exists() ? s.data() : null; gate(); }, () => { profileError = true; P = null; gate(); });
});

function screen(html) { root.innerHTML = `<div class="center"><div class="card auth"><div class="logo">${ic("safe")}</div>${html}</div></div>`; }
function login() {
  screen(`<h1>Maamulka sare</h1><p class="hint">Gal akoon leh doorka maamulaha. Qofka aan maamul ahayn lama oggolaanayo boggan.</p><form id="af" class="form"><label>Email ama taleefan<input name="email" autocomplete="username" required></label><label>Erayga sirta<input name="pw" type="password" autocomplete="current-password" required></label><p class="err" id="ae" role="alert"></p><button class="btn">Gal</button></form>`);
}
function gate() {
  if (!U) return;
  clearTimeout(bootT);
  if (profileError) return screen(`<h1>Profiilka lama akhriyi karo</h1><p>Hubi internetka iyo ogolaanshahaaga Firebase, kadibna dib u day.</p><button class="btn" onclick="location.reload()">Dib u day</button><button class="btn ghost" data-act="out">Ku gal akoon maamul</button>`);
  if (!P) return screen(`<h1>Profiilka ma jirto</h1><p>Akoonkaan ma laha xog dad (users) ah. Maamule u abuuro koontada, kadibna hubi bogga Xubnaha.</p><button class="btn ghost" data-act="out">Ku gal akoon maamul</button>`);
  if (!isAdmin()) return screen(`<h1>Ogolaansho ma jirto</h1><p>Akoonkaan wuxuu leeyahay doorarka “${esc(roleNames(P).join(" · ") || "aan la dejin")}”. Bogga maamulka waxaa geli kara maamulaha sare oo keliya.</p><button class="btn ghost" data-act="out">Ku gal akoon maamul</button>`);
  if (!started) { started = true; watch(["members", "tx", "users", "log", "contacts", "payments", "smslog", "memberNotices", "publicNotices", "editRequests"], () => render(), () => { flash = "Xogta lama heli karo."; render(true); }); }
  render(true);
}

function render(force) {
  applyTheme(D?.cfg?.theme);
  if (!P || !isAdmin()) return;
  if (!force && document.activeElement?.closest("form,select,input[type=search]")) return;
  const tabs = [["act", "Dhaqaaq", "act"], ["mem", "Xubnaha", "users"], ["usr", "Akkoonno", "users"], ["cfg", "Dejin", "cfg"], ["pub", "Dadweyne", "heart"], ["pay", "Lacag", "wallet"], ["bk", "Kaydin", "safe"]];
  const pending = D.users.filter((u) => hasRole(u, "pending")).length, pendingReq = D.editRequests.filter((r) => r.status === "pending").length;
  const view = { act, mem: memv, usr, cfg, pub: pubv, pay: payv, bk }[tab]();
  root.innerHTML = `<header class="top"><div class="in"><div><small>Maamul · ${esc(D.cfg.org)}</small><b>${money(D, bal(D))}</b></div><button class="ico" data-act="out" aria-label="Ka bax">${ic("out")}</button></div></header><main>${flash ? `<div class="note" role="status">${esc(flash)}</div>` : ""}${view}</main><nav class="bar" style="--n:7">${tabs.map(([k, l, i]) => `<button data-tab="${k}" aria-current="${tab === k}">${ic(i)}<span>${l}</span>${(k === "usr" && pending) || (k === "act" && pendingReq) ? '<i class="dot"></i>' : ""}</button>`).join("")}</nav>`;
  // Keep the confirmation visible for a few seconds (a snapshot re-render right after saving used to erase it instantly).
  if (flash) { clearTimeout(flashT); flashT = setTimeout(() => { flash = ""; document.querySelector("main > .note")?.remove(); }, 4000); }
}

function act() {
  const e = eid && D.tx.find((x) => x.id === eid), editing = !!e || txAdding;
  const form = editing ? `<h2>${e ? "Sixid dhaqdhaqaaq" : "Diiwaangeli dhaqdhaqaaq cusub"}</h2>${e ? "" : `<div class="seg"><button type="button" data-mode="in" aria-pressed="${txMode === "in"}">Soo-gal</button><button type="button" data-mode="out" aria-pressed="${txMode === "out"}">Kharash</button></div>`}${txForm(D, e?.type || txMode, e || {}, { allowPublic: true })}<button class="btn ghost" data-act="cancel">Jooji</button>` : "";
  const filt = `<div class="card form"><label>Raadi dhaqdhaqaaq<input id="txq" type="search" value="${esc(txFilter.query)}" placeholder="Magac, nooc, qayb ama faahfaahin"></label><div class="two"><label>Nooca<select data-txf="type"><option value="all"${txFilter.type === "all" ? " selected" : ""}>Dhammaan</option><option value="in"${txFilter.type === "in" ? " selected" : ""}>Soo-gal</option><option value="out"${txFilter.type === "out" ? " selected" : ""}>Kharash</option></select></label><label>Laga bilaabo<input type="date" data-txf="from" value="${esc(txFilter.from)}"></label></div><label>Ilaa taariikhda<input type="date" data-txf="to" value="${esc(txFilter.to)}"></label><div class="acts"><button type="button" class="btn ghost" data-act="reset-txf">Nadiifi shaandhaynta</button><button type="button" class="btn ghost" data-act="csv-filtered">Soo deji natiijooyinka (CSV)</button></div></div>`;
  return `${reqAdminPanel()}${overview()}${editing ? "" : '<button class="btn" data-act="addtx">＋ Diiwaangeli dhaqdhaqaaq</button>'}${form}<h2>Dhaqdhaqaaqyada (${D.tx.length})</h2>${filt}<div id="tx-results">${txList()}</div>`;
}

const REQ_FIELDS = { amt: "Qadar", date: "Taariikh", note: "Faahfaahin" };
function reqAdminPanel() {
  const list = D.editRequests.filter((r) => r.status === "pending").sort((a, b) => (a.requested_at?.toMillis?.() || 0) - (b.requested_at?.toMillis?.() || 0));
  if (!list.length) return "";
  return `<h2>Codsiyada sixitaanka (${list.length})</h2><div class="card list">${list.map((r) => {
    const t = D.tx.find((x) => x.id === r.txId), p = r.proposed || {};
    const who = t ? (D.members.find((m) => m.id === t.party)?.name || t.donor || t.party) : "";
    const chg = Object.entries(p).map(([k, v]) => `${esc(REQ_FIELDS[k] || k)}: ${esc(t?.[k] ?? "—")} → ${esc(v)}`).join(" · ");
    return `<div class="it"><div class="tx"><b>${r.action === "delete" ? "Tirtirid" : "Sixid"} · ${esc(r.requested_by_name || "")}</b><small>${t ? `${esc(who)} · ${money(D, t.amt)} · ${esc(t.date)}` : "Dhaqdhaqaaqa lama helin"}</small>${chg ? `<small>${chg}</small>` : ""}<small>Sabab: ${esc(r.reason)}</small><div class="acts"><button class="chip ok" data-rq-ok="${esc(r.id)}">Ogolow</button><button class="chip danger" data-rq-no="${esc(r.id)}">Diid</button></div></div></div>`;
  }).join("")}</div>`;
}
async function resolveRequest(id, ok) {
  const r = D.editRequests.find((x) => x.id === id), key = `req:${id}`;
  if (!r || r.status !== "pending" || pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  try {
    const t = D.tx.find((x) => x.id === r.txId), batch = F.writeBatch(db);
    let nextTx = D.tx;
    if (ok && !t) { flash = "Dhaqdhaqaaqa lama helin; codsiga diid."; return; }
    if (ok && r.action === "delete") { batch.delete(F.doc(db, "tx", r.txId)); nextTx = D.tx.filter((x) => x.id !== r.txId); }
    else if (ok) {
      const p = r.proposed || {}, patch = {};
      if (Number.isFinite(p.amt) && p.amt > 0) patch.amt = p.amt;
      if (typeof p.date === "string" && p.date) patch.date = p.date;
      if (typeof p.note === "string") patch.note = p.note.slice(0, 80);
      if (!Object.keys(patch).length) { flash = "Codsigu wax isbeddel ah ma leh."; return; }
      batch.update(F.doc(db, "tx", r.txId), { ...patch, edited_by_user_id: U.uid, edited_at: F.serverTimestamp() });
      nextTx = D.tx.map((x) => x.id === r.txId ? { ...x, ...patch } : x);
    }
    batch.update(F.doc(db, "editRequests", id), { status: ok ? "approved" : "rejected", resolved_by_user_id: U.uid, resolved_at: F.serverTimestamp() });
    await commitAdminBatch(batch, ok ? "Codsi sixitaan la ogolaaday" : "Codsi sixitaan la diiday", `${r.action} · ${r.txId} · ${r.requested_by_name || ""}`, { ...D, tx: nextTx });
    D.tx = nextTx;
    flash = ok ? "Codsiga waa la ogolaaday ✓" : "Codsiga waa la diiday ✓";
  } catch { flash = "Codsiga lama dhammaystirin. Isku day mar kale."; }
  finally { pendingAdminWrites.delete(key); render(true); }
}

function txList() {
  const rows = filteredTx();
  return `<div class="card list">${rows.map((x) => txRow(D, x, `<div class="acts"><button class="chip" data-ed="${esc(x.id)}">Sixid</button><button class="chip ${pend === x.id ? "danger" : ""}" data-del="${esc(x.id)}">${pend === x.id ? "Hubi: tirtir" : "Tirtir"}</button></div>`)).join("") || '<p class="empty">Wax dhaqdhaqaaq ah lama helin.</p>'}</div>`;
}

function filteredTx() {
  const q = txFilter.query.trim().toLowerCase();
  return [...D.tx].filter((x) => {
    const name = x.type === "in" ? (x.party === "public" ? x.donor || "Deeq dadweyne" : D.members.find((m) => m.id === x.party)?.name || "") : x.party;
    const text = [name, x.cat, x.ev, x.note, x.location, x.date, x.amt].join(" ").toLowerCase();
    return (txFilter.type === "all" || x.type === txFilter.type) &&
      (!txFilter.from || x.date >= txFilter.from) && (!txFilter.to || x.date <= txFilter.to) &&
      (!q || text.includes(q));
  }).sort(byDate);
}

function usr() {
  const pending = D.users.filter((u) => hasRole(u, "pending")).length, approved = D.users.length - pending;
  const stateButton = (key, label, count) => `<button type="button" data-user-state="${key}" aria-pressed="${userStateFilter === key}">${label} (${count})</button>`;
  return `<h2>Diiwaangelinta xubnaha iyo doorarka (${D.users.length})</h2><p class="hint">Halkan waxaad ka arkaysaa akoonnada isdiiwaangeliyey, xaaladdooda, xogtooda, iyo doorarkooda. Fur qof si aad u aragto faahfaahinta una ansixiso ama ugu darto door.</p><div class="seg three">${stateButton("all", "Dhammaan", D.users.length)}${stateButton("pending", "Sugaya", pending)}${stateButton("approved", "La ansixiyay", approved)}</div><div class="card form"><label>Raadi qof<input id="userq" type="search" value="${esc(userQuery)}" placeholder="Magac, taleefan ama email"></label><label>Shaandhee doorka<select id="user-role-filter"><option value="all">Dhammaan doorarka</option>${Object.entries(ROLES).map(([k, v]) => `<option value="${k}"${userRoleFilter === k ? " selected" : ""}>${v}</option>`).join("")}</select></label></div><div id="user-results">${userList()}</div>${resetForm()}`;
}

function userList() {
  const q = userQuery.trim().toLowerCase();
  const us = [...D.users].filter((u) => {
    const roles = roleKeys(u), isPending = hasRole(u, "pending"), text = [u.name, u.phone, u.email, ...roleNames(u)].join(" ").toLowerCase();
    return (userStateFilter === "all" || (userStateFilter === "pending" ? isPending : !isPending)) &&
      (userRoleFilter === "all" || roles.includes(userRoleFilter)) && (!q || text.includes(q));
  }).sort((a, b) => (hasRole(a, "pending") ? -1 : 0) - (hasRole(b, "pending") ? -1 : 0) || (a.name || "").localeCompare(b.name || ""));
  return `<div class="card list">${us.map((u) => {
    const draft = userDraft(u);
    const savedRoles = roleKeys(u).filter((r) => r !== "pending").sort();
    const changed = JSON.stringify([...draft.roles].sort()) !== JSON.stringify(savedRoles) || draft.memberId !== (u.memberId || "") || !!draft.perms?.collect !== !!u.perms?.collect || !!draft.perms?.pay !== !!u.perms?.pay || !!draft.perms?.can_print_others !== !!u.perms?.can_print_others;
    const disabled = u.id === U.uid || savingUsers.has(u.id), isPending = hasRole(u, "pending"), expanded = expandedUserId === u.id;
    const created = u.created?.toDate?.()?.toLocaleString("so-SO") || u.createdAt?.toDate?.()?.toLocaleString("so-SO") || (u.created ? esc(u.created) : "Lama hayo");
    const linkedMember = D.members.find((m) => m.id === draft.memberId);
    const verifiedRoleBadges = !isPending ? roleNames(u).map((role) => `<span class="chip ok">✓ ${esc(role)} · La xaqiijiyay</span>`).join("") : "";
    return `<article class="user-account card" data-user-row="${esc(u.id)}"><div class="it"><div class="av ${isPending ? "exp" : "inc"}">${esc(initials(u.name))}</div><div class="tx"><b>${esc(u.name || "Magac ma jiro")}</b><span class="chip ${isPending ? "bad" : "ok"}">${isPending ? "Sugaya oggolaansho" : "La ansixiyay"}</span><small>${esc(u.phone ? "+" + u.phone : u.email || "Xiriir lama hayo")}</small><small class="role-summary">${esc(roleNames(u).join(" · ") || (isPending ? "Door weli lama siin" : "Door lama hayo"))}</small>${verifiedRoleBadges ? `<div class="acts">${verifiedRoleBadges}</div>` : ""}</div><button type="button" class="chip" data-open-user="${esc(u.id)}" aria-expanded="${expanded}">${expanded ? "Qari faahfaahinta" : "Fur xogta iyo doorarka"}</button></div>${expanded ? `<section class="user-detail"><h3>Xogta akoonka</h3><div class="two"><div><small>Magaca</small><b>${esc(u.name || "Lama hayo")}</b></div><div><small>Taleefan</small><b>${esc(u.phone ? "+" + u.phone : "Lama hayo")}</b></div><div><small>Email</small><b>${esc(u.email || "Lama hayo")}</b></div><div><small>La diiwaangeliyay</small><b>${created}</b></div><div><small>Xaaladda</small><b>${isPending ? "Sugaya oggolaanshaha maamulaha" : "Akoon la ansixiyay"}</b></div><div><small>Aqoonsiga akoonka</small><b>${esc(u.id)}</b></div><div><small>Xubinta lala xiriiriyay</small><b>${esc(linkedMember?.name || "Weli lama xiriirin")}</b></div></div>${isPending ? `<div class="note"><b>Waxa uu sugayaa:</b> Maamuluhu inuu eego xogta, u qoondeeyo hal ama ka badan doorar, kadibna kaydiyo si akoonka loo ansixiyo.${D.members.length ? " Haddii uu hore ugu jiro liiska xubnaha, ku xiriiri xubintaas." : ""}</div>` : `<p class="hint">Doorarka hadda maamulka xaqiijiyay: ${verifiedRoleBadges || "Midna"}. Calaamadee doorar dheeraad ah haddii loo baahdo.</p>`}<fieldset class="role-picker"><legend>${isPending ? "Doorarka lagu ansixinayo (mid ama ka badan)" : "Doorarka (dhowr door waad xulan kartaa)"}</legend>${Object.entries(ROLES).filter(([k]) => k !== "pending").map(([k, l]) => `<label><input type="checkbox" data-role="${esc(u.id)}" value="${esc(k)}"${draft.roles.includes(k) ? " checked" : ""}${disabled ? " disabled" : ""}>${esc(l)}</label>`).join("")}</fieldset><label>Xubinta lala xiriirinayo<select data-link="${esc(u.id)}" aria-label="Xubinta la xiriirta" ${savingUsers.has(u.id) ? "disabled" : ""}><option value="">— xubin la xiriirin —</option>${D.members.map((m) => `<option value="${esc(m.id)}"${draft.memberId === m.id ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label>${permBox({ ...u, roles: draft.roles, perms: draft.perms })}<button type="button" class="chip ${changed ? "ok" : ""}" data-save-user="${esc(u.id)}" ${!changed || savingUsers.has(u.id) ? "disabled" : ""}>${savingUsers.has(u.id) ? "Kaydinaya…" : isPending ? "Ansixi oo kaydi doorarka" : "Kaydi doorarka"}</button></section>` : ""}</article>`;
  }).join("") || '<p class="empty">Qof ku habboon lama helin.</p>'}</div>`;
}

function userDraft(u) {
  const saved = userDrafts.get(u.id) || {};
  return {
    roles: saved.roles ?? roleKeys(u).filter((r) => r !== "pending"),
    memberId: saved.memberId ?? u.memberId ?? "",
    perms: { ...(u.perms || {}), ...(saved.perms || {}) },
  };
}

async function saveUser(id) {
  const u = D.users.find((x) => x.id === id);
  if (!u) return;
  const wasPending = hasRole(u, "pending");
  const draft = userDraft(u);
  if (!draft.roles.length || draft.roles.some((role) => !Object.prototype.hasOwnProperty.call(ROLES, role) || role === "pending")) { flash = "Dooro ugu yaraan hal door oo sax ah."; render(true); return; }
  savingUsers.add(id);
  render(true);
  try {
    const perms = {
      ...(draft.roles.some((role) => ["viewer", "adder"].includes(role)) ? { collect: !!draft.perms.collect, pay: !!draft.perms.pay } : { collect: false, pay: false }),
      can_print_others: !!draft.perms.can_print_others,
    };
    const primaryRole = draft.roles.includes(u.role) ? u.role : draft.roles[0];
    const updatedUser = { ...u, role: primaryRole, roles: draft.roles, memberId: draft.memberId, perms };
    const nextData = { ...D, users: D.users.map((user) => user.id === id ? updatedUser : user) };
    const batch = F.writeBatch(db);
    batch.set(F.doc(db, "users", id), { role: primaryRole, roles: draft.roles, memberId: draft.memberId, perms }, { merge: true });
    await commitAdminBatch(batch, "Doorar iyo xiriir xubin", `${id}: ${draft.roles.join(", ")} · ${draft.memberId || "xubin lama xiriirin"}`, nextData);
    userDrafts.delete(id);
    D.users = nextData.users;
    if (wasPending) { userStateFilter = "approved"; userRoleFilter = "all"; expandedUserId = id; }
    flash = D.cfg.pub?.on ? "Doorarka waa la xaqiijiyay, la kaydiyay, dadweynahana waa la cusboonaysiiyay ✓" : "Doorarka iyo xiriirka xubinta waa la kaydiyay ✓";
  } catch {
    flash = "Doorashada lama kaydin. Hubi internetka iyo ogolaanshahaaga.";
  } finally {
    savingUsers.delete(id);
    render(true);
  }
}

function cfg() {
  const c = D.cfg;
  return `<h2>Dejinta</h2><h3>Dising-ka app-ka</h3><div class="themes" role="radiogroup" aria-label="Dising-ka app-ka">${THEMES.map((t) => `<button type="button" class="theme${(c.theme || "teal") === t.id ? " on" : ""}" role="radio" aria-checked="${(c.theme || "teal") === t.id}" data-act="theme" data-t="${t.id}"><span class="sw" style="background:linear-gradient(135deg,${t.sw[0]},${t.sw[1]})"><i style="background:${t.sw[2]}"></i></span><b>${esc(t.name)}</b><small>${esc(t.sub)}</small></button>`).join("")}</div><p class="hint">Dising-ka waxaa lagu beddelaa app-ka oo dhan: xubnaha, dadweynaha iyo maamulka. Isla markiiba ayuu shaqeeyaa.</p><h3>Macluumaadka guud</h3><form id="sf" class="card form"><label>Magaca iskaashatada<input name="org" value="${esc(c.org)}" required></label><label>Lacagta (calaamad)<input name="cur" value="${esc(c.cur)}" maxlength="5"></label><label>Lacagta la rabo xubin kasta<input name="dueAmt" type="number" min="0" step="0.01" inputmode="decimal" value="${c.dueAmt}"></label><label>Xilliga bilaabmay<input name="pStart" type="date" value="${esc(c.pStart)}"></label><label>Ugu dambeyn bixinta<input name="dueDate" type="date" value="${esc(c.dueDate)}"></label><label>Habka xubnaha ku samaysanayaan akoonka<select name="authMode"><option value="phone"${(c.authMode || "phone") === "phone" ? " selected" : ""}>Taleefan + eray sir (Recommended)</option><option value="email"${c.authMode === "email" ? " selected" : ""}>Email + eray sir</option><option value="either"${c.authMode === "either" ? " selected" : ""}>Email ama taleefan + eray sir</option></select></label><p class="hint">Isbeddelkani wuxuu khuseeyaa is-diiwaangelinta cusub iyo gelitaanka. Akoonnadii hore sidoodii ayay u shaqaynayaan. OTP/SMS lama diro.</p><button class="btn">Kaydi dejinta</button></form>${noticeManager("memberNotices")}${noticeManager("publicNotices")}`;
}

function noticeManager(collection) {
  const isGeneral = collection === "publicNotices";
  const notices = [...D[collection]].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  const label = isGeneral ? "Ogeysiis guud (dhammaan xubnaha)" : "Ogeysiis xubnaha";
  return `<section class="notice-manager"><h3>${label}</h3><p class="hint">${isGeneral ? "Fariintan waxaa arka dhammaan akoonnada xubnaha ee la ansixiyay; booqdayaasha aan soo gelin ma arkaan." : "Fariintan waxaa arka oo keliya xubnaha la ansixiyay ee bogga xubnaha."}</p><form class="card form" data-notice="${collection}"><label>Ciwaanka<input name="title" maxlength="100" required></label><label>Fariinta<textarea name="body" rows="3" maxlength="2000" required></textarea></label><button class="btn">U dir ${isGeneral ? "dhammaan xubnaha" : "xubnaha"}</button></form><div class="card list">${notices.map((n) => `<article class="notice-item"><div><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${esc(n.createdBy || "Maamulka")}${n.createdAt?.toDate ? " · " + esc(n.createdAt.toDate().toLocaleDateString("so-SO")) : ""}</small></div><button class="chip danger" data-notice-delete="${collection}" data-id="${esc(n.id)}" aria-label="Tirtir ogeysiiska">Tirtir</button></article>`).join("") || '<p class="empty">Ogeysiis lama dirin.</p>'}</div></section>`;
}

function pubv() {
  const p = D.cfg.pub || {}, cm = p.campaigns || {}, evs = [...new Set([...D.tx.map((x) => x.ev).filter(Boolean), ...Object.keys(cm)])];
  const ck = (n, l, v) => `<label class="ck"><input type="checkbox" name="${n}"${v ? " checked" : ""}> ${l}</label>`;
  return `<h2>Bogga dadweynaha</h2><p class="hint">Bog furan oo aan login u baahnayn (<b>/dadweyne/</b>). Magacyada bixiyeyaasha iyo dhaqdhaqaaq qof-qof ah laguma daabaco. Liiska qabayaasha lacagta iyo doorarka maamulku u xaqiijiyay waa la daabacaa si qofka bixinaya u hubsado cidda loo oggol yahay. Warbixinta faahfaahsan waxaa arka xubnaha la ansixiyay oo keliya gudaha bogga xubnaha.</p><form id="pf" class="card form">${ck("on", "Daabac bogga dadweynaha", p.on ?? true)}${ck("showBalance", "Muuji hadhaagga guud iyo wadarta dakhliga/kharashka", p.showBalance)}${ck("showMemberCount", "Muuji tirada guud ee xubnaha iyo qoysaska", p.showMemberCount)}<label>Fariin guud<textarea name="note" rows="3">${esc(p.note || "")}</textarea></label><label>Sida loo gacan geysto<textarea name="how" rows="3" placeholder="tus. EVC Plus 061xxxxxxx — magaca">${esc(p.how || "")}</textarea></label><label>Xiriirka (taleefan)<input name="contact" type="tel" value="${esc(p.contact || "")}"></label><h3>Qaaraan la muujinayo</h3>${evs.map((n, i) => `<div class="card">${ck("o" + i, esc(n), cm[n]?.on)}<label>Hadaf (ikhtiyaari)<input name="g${i}" type="number" min="0" step="0.01" inputmode="decimal" value="${cm[n]?.target || ""}"></label></div>`).join("") || '<p class="hint">Marka aad lacag ku darto “Dhacdo/ujeeddo”, halkan ayay ka soo muuqan kartaa.</p>'}<button class="btn">Kaydi & cusboonaysii bogga</button></form><p class="hint">Bogga dadweynaha wuxuu muujiyaa xogta marka ugu dambeysay ee aad riixday badhanka kor ku xusan.</p>`;
}

function overview() {
  const income = sum("in", D.tx), expense = sum("out", D.tx);
  const pending = D.users.filter((u) => hasRole(u, "pending")).length;
  const dueMembers = Number(D.cfg.dueAmt) > 0 ? D.members.map((m) => ({ paid: memIn(D, m.id) })).filter((m) => m.paid < D.cfg.dueAmt) : [];
  const overdue = late(D) ? dueMembers.length : 0;
  const paidCount = D.cfg.dueAmt > 0 ? D.members.length - dueMembers.length : 0;
  return `<section class="dashboard-grid"><div class="card stat-card hero-stat"><small>Hadhaagga guud</small><b>${money(D, income - expense)}</b></div><div class="card stat-card"><small>Soo-gal</small><b class="inc">${money(D, income)}</b></div><div class="card stat-card"><small>Kharash</small><b class="exp">${money(D, expense)}</b></div><div class="card stat-card"><small>Xubno</small><b>${D.members.length}</b></div><div class="card stat-card"><small>Akoon sugaya</small><b class="${pending ? "exp" : ""}">${pending}</b></div><div class="card stat-card"><small>Dhaqdhaqaaq</small><b>${D.tx.length}</b></div></section><div class="acts"><button class="chip" data-tab="mem">Maamul xubnaha</button><button class="chip" data-tab="usr">Maamul akoonnada (${D.users.length})</button><button class="chip" data-tab="bk">Diiwaanka iyo kaydinta</button></div><section class="card dashboard-section"><h2>La socodka lacagta xubnaha</h2>${D.cfg.dueAmt > 0 ? `<div class="two"><div><small>Bixiyay</small><b class="inc">${paidCount}</b></div><div><small>Aan bixin</small><b class="exp">${dueMembers.length}</b></div></div><p class="hint">Lacagta la rabo: ${money(D, D.cfg.dueAmt)} xubin kasta${D.cfg.dueDate ? ` · ugu dambayn ${esc(D.cfg.dueDate)}` : ""}. Lacagta dhiman guud ahaan: ${money(D, dueMembers.reduce((n, m) => n + Math.max(0, D.cfg.dueAmt - m.paid), 0))}.</p><button class="btn ghost" data-tab="mem">Fur warbixinta bixinta</button>` : `<p>Deji lacagta xubin kasta si loo bilaabo warbixinta bixiyay/aan-bixin.</p><button class="btn ghost" data-tab="cfg">Dejin lacagta xubnaha</button>`}</section>${pending ? `<button class="alert" data-act="show-pending">⚠ ${pending} akoon oo cusub ayaa sugaya oggolaansho iyo door</button>` : ""}${!D.cfg.pub?.on ? '<button class="alert" data-tab="pub">Bogga dadweynaha lama daabicin — fur dejintiisa</button>' : ""}${overdue ? `<button class="alert" data-tab="mem">⚠ Waqtigu wuu dhaafay: ${overdue} xubnood weli ma bixin</button>` : ""}`;
}

function memv() {
  const e = (mid && D.members.find((m) => m.id === mid)) || {}, fams = [...new Set(D.members.map((m) => m.family).filter(Boolean))];
  return `<h2>${e.id ? "Sixid xubin" : "Ku dar xubin"}</h2><form id="mf" class="card form"><label>Magaca<input name="name" value="${esc(e.name || "")}" required></label><label>Taleefan (+252…)<input name="tel" type="tel" inputmode="tel" value="${esc(e.tel || "")}"></label><label>Qoyska (isku-darsan)<input name="family" list="fl" value="${esc(e.family || "")}"><datalist id="fl">${fams.map((x) => `<option value="${esc(x)}">`).join("")}</datalist></label><button class="btn">${e.id ? "Kaydi isbeddelka" : "Ku dar"}</button>${e.id ? '<button type="button" class="btn ghost" data-act="cancel">Jooji</button>' : ""}</form><h2>Xubnaha (${D.members.length})</h2><label class="card form">Raadi xubin<input id="memberq" type="search" value="${esc(memberQuery)}" placeholder="Magac, qoys ama taleefan"></label><div id="member-results">${memberList()}</div>`;
}

function memberList() {
  const q = memberQuery.trim().toLowerCase();
  const tot = (id) => sum("in", D.tx.filter((x) => x.party === id));
  const ms = [...D.members].filter((m) => [m.name, m.family, m.tel].join(" ").toLowerCase().includes(q)).sort((x, y) => (x.name || "").localeCompare(y.name || ""));
  return `<div class="card list">${ms.map((m) => `<div class="it"><div class="av">${esc(initials(m.name))}</div><div class="tx"><b>${esc(m.name)}</b><small>${esc(m.family || "Aan qoys lahayn")} · ${esc(m.tel || "")}</small><div class="acts"><button class="chip" data-edm="${esc(m.id)}">Sixid</button><button class="chip ${pend === m.id ? "danger" : ""}" data-delm="${esc(m.id)}">${pend === m.id ? "Hubi: tirtir" : "Tirtir"}</button></div></div><div class="am inc">${money(D, tot(m.id))}</div></div>`).join("") || '<p class="empty">Xubin ku habboon lama helin.</p>'}</div>${duesReport()}`;
}

function duesReport() {
  const target = Number(D.cfg.dueAmt) || 0;
  if (!target) return `<section class="card"><h2>Warbixinta bixinta</h2><p>Deji lacagta xubin kasta bogga <b>Dejin</b> si loo xisaabiyo bixiyay iyo kuwa dhiman.</p></section>`;
  const records = D.members.map((m) => {
    const paid = memIn(D, m.id), owed = Math.max(0, target - paid);
    const last = D.tx.filter((x) => x.type === "in" && x.party === m.id && x.cat === DUES && (!D.cfg.pStart || x.date >= D.cfg.pStart)).sort(byDate)[0];
    return { ...m, paid, owed, status: owed === 0 ? "paid" : D.cfg.dueDate && today() > D.cfg.dueDate ? "late" : "unpaid", lastDate: last?.date || "" };
  }).filter((m) => (duesFilter === "all" || m.status === duesFilter) && [m.name, m.family, m.tel].join(" ").toLowerCase().includes(memberQuery.trim().toLowerCase()));
  const paidCount = records.filter((m) => m.status === "paid").length;
  const unpaidCount = records.filter((m) => m.status !== "paid").length;
  const dueTotal = records.reduce((n, m) => n + m.owed, 0);
  return `<section class="dues-report"><h2>Warbixinta bixinta</h2><p class="hint">Lacagta la rabo: ${money(D, target)} xubin kasta${D.cfg.dueDate ? ` · waqtiga kama dambaysta ah ${esc(D.cfg.dueDate)}` : ""}. Xisaabtu waxay ka bilaabataa ${esc(D.cfg.pStart || "bilowga diiwaanka")}.</p><div class="two"><div class="card"><small>Bixiyay</small><b class="big inc">${paidCount}</b></div><div class="card"><small>Aan weli bixin</small><b class="big exp">${unpaidCount}</b></div><div class="card"><small>Lacag la sugayo</small><b class="big exp">${money(D, dueTotal)}</b></div></div><div class="card form"><label>Xaaladda<select id="dues-filter"><option value="all"${duesFilter === "all" ? " selected" : ""}>Dhammaan</option><option value="paid"${duesFilter === "paid" ? " selected" : ""}>Bixiyay</option><option value="unpaid"${duesFilter === "unpaid" ? " selected" : ""}>Aan bixin (waqtigu ma dhammaan)</option><option value="late"${duesFilter === "late" ? " selected" : ""}>Waqtigu dhaafay</option></select></label><button type="button" class="btn ghost" data-act="dues-csv">Soo deji warbixinta (CSV)</button></div><div class="card list">${records.map((m) => `<div class="it"><div class="av ${m.status === "paid" ? "inc" : "exp"}">${esc(initials(m.name))}</div><div class="tx"><b>${esc(m.name)}</b><small>${esc(m.family || "Aan qoys lahayn")} · ${esc(m.tel || "Taleefan ma jiro")}</small><small>La bixiyay ${money(D, m.paid)} · Dhiman ${money(D, m.owed)}${m.lastDate ? ` · Ugu dambayn ${esc(m.lastDate)}` : ""}</small><span class="chip ${m.status === "paid" ? "ok" : "bad"}">${m.status === "paid" ? "Bixiyay" : m.status === "late" ? "Waqtigu dhaafay" : "Aan bixin"}</span></div></div>`).join("") || '<p class="empty">Xubno ku habboon lama helin.</p>'}</div></section>`;
}

function exportDues() {
  const target = Number(D.cfg.dueAmt) || 0;
  const quote = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = D.members.map((m) => {
    const paid = memIn(D, m.id), owed = Math.max(0, target - paid);
    const status = owed === 0 ? "Bixiyay" : D.cfg.dueDate && today() > D.cfg.dueDate ? "Waqtigu dhaafay" : "Aan bixin";
    const lastDate = D.tx.filter((x) => x.type === "in" && x.party === m.id && x.cat === DUES && (!D.cfg.pStart || x.date >= D.cfg.pStart)).sort(byDate)[0]?.date || "";
    return [m.name, m.family, m.tel, paid, owed, status, D.cfg.dueDate || "", lastDate];
  }).filter((r) => {
    const s = r[5] === "Bixiyay" ? "paid" : r[5] === "Waqtigu dhaafay" ? "late" : "unpaid";
    return (duesFilter === "all" || s === duesFilter) && r.slice(0, 3).join(" ").toLowerCase().includes(memberQuery.trim().toLowerCase());
  });
  const data = [["Xubin", "Qoys", "Taleefan", "La bixiyay", "Dhiman", "Xaalad", "Waqtiga kama dambaysta ah", "Bixintii ugu dambaysay"], ...rows];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + data.map((r) => r.map(quote).join(",")).join("\n")], { type: "text/csv" }));
  a.download = `warbixinta-bixinta-${today()}.csv`; a.click();
}

function csv(transactions = D.tx) {
  const q = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const nm = (x) => (x.type === "in" ? D.members.find((m) => m.id === x.party)?.name || (x.party === "public" ? x.donor || "Deeq dadweyne" : "") : x.party);
  const rows = [["Taariikh", "Nooc", "Cidda", "Qaybta", "Dhacdo", "Xiriir", "Goob", "Lacag", "Faahfaahin"], ...[...transactions].sort(byDate).map((x) => [x.date, x.type === "in" ? "Soo gasha" : "Kharash", nm(x), x.cat, x.ev, x.rel, x.location || "", x.amt, x.note])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
  a.download = `dhaqdhaqaaq-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
}

const permBox = (u) => {
  const roles = u.roles || roleKeys(u);
  if (roles.includes("pending")) return '<small class="mute">Weli lama ogolaan</small>';
  if (roles.includes("admin") || roles.includes("treasurer")) return '<small class="mute">Awoodaha lacagta oo dhan</small>';
  const optional = roles.includes("viewer") || roles.includes("adder");
  return `${roles.includes("registrar") ? '<small class="mute">Diiwaangeliye lacag: wuu diiwaangelin karaa; sixitaan ama tirtirid wuxuu u codsadaa maamulaha</small>' : ""}${roles.includes("collector") ? '<small class="mute">Qabo lacagta xubnaha iyo dadweynaha</small>' : ""}${roles.includes("secretary") || roles.includes("membership_coordinator") ? '<small class="mute">Isku-duwaha xubnaha: diiwaangelin iyo xiriir</small>' : ""}${roles.includes("expense_recorder") ? '<small class="mute">Diiwaangeliye kharash: kaliya ku darid; ma sixi karo/tirtiri karo</small>' : ""}${roles.includes("communications_officer") ? '<small class="mute">Xiriiriye ogeysiis: fariimaha xubnaha</small>' : ""}${roles.includes("auditor") ? '<small class="mute">Hanti-dhowre: akhris-keliya</small>' : ""}${optional ? `${roles.includes("collector") ? "" : `<label class="ck sm"><input type="checkbox" data-perm="collect" data-u="${esc(u.id)}"${u.perms?.collect ? " checked" : ""}> Qabo lacagta xubnaha/dadweynaha</label>`}<label class="ck sm"><input type="checkbox" data-perm="pay" data-u="${esc(u.id)}"${u.perms?.pay ? " checked" : ""}> Bixi lacag wallet-kaaga</label>` : ""}<label class="ck sm"><input type="checkbox" data-perm="can_print_others" data-u="${esc(u.id)}"${u.perms?.can_print_others ? " checked" : ""}> Daabac warbixinta dadka kale</label>`;
};

const resetForm = () => `<h3>Dib u deji erayga sirta</h3><form id="rp" class="card form"><label>Qofka<select name="uid">${D.users.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("")}</select></label><label>Eray sir ah oo cusub (ugu yaraan 8 xaraf)<input name="pw" type="password" minlength="8" autocomplete="new-password" required></label><button class="btn">Deji erayga sirta</button></form><p class="hint">Waxay u baahan tahay Cloud Functions la shido. Marka aad dejiso, u sheeg qofka inuu beddelo erayga sirta gudaha app-ka (Akoonkayga).</p>`;

let secError = false;
let reminding = false;
async function loadSec() {
  try { secState = await call("secretsStatus"); secError = false; }
  catch { secState = {}; secError = true; }
  render(true);
}
async function remind() {
  if (reminding) return;
  if (!D.cfg.sms?.on) { flash = "Dirista SMS waa dansan tahay. Marka hore ka oggolow dejinta SMS-ka."; render(true); return; }
  if (!secState?.sms?.set) { flash = "Adeegga SMS weli si sax ah looma dejin."; render(true); return; }
  if (!confirm("Ma dirtaa SMS hadda? Waxay fariin u diri kartaa xubnaha lacagta lagu leeyahay, adeeg-bixiyuhuna lacag ayuu kaa qaadi karaa. Jadwal otomaatig ahi ma shaqaynayo.")) return;
  reminding = true; flash = "Waa la dirayaa…"; render(true);
  try { const r = await call("sendReminders"); flash = `SMS: ${r.sent} la diray, ${r.failed} fashilmay, ${r.skipped} la dhaafay.`; } catch (e) { flash = e.message || "SMS lama diri karo."; }
  reminding = false;
  render(true);
}

const PST = { awaiting_verification: "sugaya xaqiijin ⚠", paid: "la bixiyay ✓", failed: "fashilmay", pending: "sugaya", unknown: "lama hubo ⚠", paid_unrecorded: "la helay, lama diiwaangelin ⚠" };
function payv() {
  const c = D.cfg, pay = c.pay || {}, sm = c.sms || {}, st = secState || {};
  const ck = (n, l, v) => `<label class="ck"><input type="checkbox" name="${n}"${v ? " checked" : ""}> ${l}</label>`;
  const wallets = Array.isArray(pay.wallets) ? pay.wallets : WALLETS;
  const categories = Array.isArray(pay.categories) ? pay.categories.filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c)) : PUBLIC_PAYMENT_CATEGORIES;
  const badge = (ok, l) => `<span class="chip ${ok ? "ok" : "bad"}">${ok ? "✓" : "✗"} ${l}</span>`;
  const pvs = pay.providers || {};
  const provReady = (p) => { const c = pvs[p.id] || {}; return c.on && (c.mode === "manual" ? !!c.account : !!st.providers?.[p.id]?.set); };
  const providerCard = (p) => {
    const c = pvs[p.id] || {}, mode = c.mode === "manual" ? "manual" : "auto", set = !!st.providers?.[p.id]?.set, env = c.env === "production" ? "production" : "sandbox";
    return `<details class="card prov"${c.on ? " open" : ""}><summary><span class="lp">${payBadge(p.wallets[0], pay.logos)}</span><b>${esc(p.name)}</b><span class="chip ${provReady(p) ? "ok" : c.on ? "bad" : ""}">${!c.on ? "Maqan" : provReady(p) ? "Diyaar" : "Dhammaystir"}</span></summary>
<form id="pf-${p.id}" class="form" data-prov="${p.id}">${ck("on", "Shid " + esc(p.name), c.on)}
<label>Habka lacag-qaadista<select name="mode"><option value="auto"${mode === "auto" ? " selected" : ""}>Toos: API-ga ${esc(p.name)} (PIN prompt)</option><option value="manual"${mode === "manual" ? " selected" : ""}>Gacan: bixiyuhu wuu diraa, adiga ayaa xaqiijiya</option></select></label>
<div data-when="manual"${mode === "manual" ? "" : " hidden"}><label>Lambarka/akoonka lagu diro lacagta<input name="account" value="${esc(c.account || "")}" maxlength="80" placeholder="tus. 61xxxxxxx — Magaca"></label></div>
<div data-when="auto"${mode === "auto" ? "" : " hidden"}><p class="hint">Xaaladda furayaasha: <b>${set ? "✓ la dejiyay" : "✗ lama dejin"}</b>. Ka qaad qiimayaasha dukumeentiga API-ga ee ${esc(p.name)} (waxay u baahan tahay akoon merchant). Meelaha banaan way ilaaliyaan qiimihii hore.</p>
<label>Deegaanka<select name="env"><option value="sandbox"${env === "sandbox" ? " selected" : ""}>Tijaabo (sandbox)</option><option value="production"${env === "production" ? " selected" : ""}>Dhab ah (production)</option></select></label>
<label>Merchant ID<input name="merchantId" autocomplete="off"></label><label>API Key<input name="apiKey" type="password" autocomplete="off"></label><label>API Secret (ikhtiyaari)<input name="apiSecret" type="password" autocomplete="off"></label>
<label>URL tijaabo (https)<input name="sandboxUrl" placeholder="https://…"></label><label>URL dhab ah (https)<input name="url" placeholder="https://…"></label>
<label>Headers (JSON, ikhtiyaari)<textarea name="headers" rows="3" placeholder='{"Authorization":"Bearer {{apiKey}}"}'></textarea></label>
<label>Body (template)<textarea name="body" rows="5" placeholder='{"merchant":"{{merchantId}}","phone":"{{phone}}","amount":"{{amount}}","ref":"{{ref}}"}'></textarea></label>
<label>Goobta guusha ee jawaabta (okPath)<input name="okPath" placeholder="tus. data.status"></label><label>Qiimaha guusha (okValue)<input name="okValue" placeholder="tus. SUCCESS"></label>
<label>Goobta Transaction ID (ikhtiyaari)<input name="txnPath" placeholder="tus. data.id"></label><label>Goobta fariinta qaladka (ikhtiyaari)<input name="msgPath" placeholder="tus. message"></label>
<p class="hint">Ereyada lagu isticmaali karo Headers/Body: {{amount}} {{phone}} {{ref}} {{desc}} {{currency}} {{merchantId}} {{apiKey}} {{apiSecret}} {{timestamp}}. Jawaabtu waa inay ahaataa JSON oo si toos ah u soo noqota (webhook weli lama taageero).</p></div>
<p class="err" data-err></p><button class="btn">Kaydi ${esc(p.name)}</button></form></details>`;
  };
  const ms = (x) => x.at?.toMillis?.() || 0;
  const pays = [...D.payments].sort((x, y) => ms(y) - ms(x)).slice(0, 15), sms = [...D.smslog].sort((x, y) => ms(y) - ms(x)).slice(0, 15);
  return `<h2>Lacag-bixinta</h2><div class="acts">${badge(st.waafi?.set, "WaafiPay")}${OTHER_PROVIDERS.map((p) => badge(provReady(p), esc(p.name))).join("")}${badge(st.sms?.set, "SMS")}${badge(pay.on, "La shiday")}</div>${secError ? '<p class="note" role="alert">Xaaladda furayaasha lama xaqiijin karo. Hubi internetka iyo Cloud Functions ka hor intaadan adeeg lacag leh shidin.</p>' : ""}
<p class="hint">Furayaasha waa la kaydiyaa server-ka oo keliya; marnaba lama soo celiyo browser-ka. Qayb walba waxay leedahay furayaal u gaar ah: WaafiPay wuxuu daboolaa EVC Plus, ZAAD, Sahal iyo Salaam Bank (hal configuration); eDahab, Premier Wallet iyo eBesa mid walba wuxuu leeyahay qayb gooni ah (1b).</p>
<h3>1. Xiriirka WaafiPay</h3><form id="wfm" class="card form"><label>Merchant UID<input name="merchantUid" autocomplete="off"></label><label>API User ID<input name="apiUserId" autocomplete="off"></label><label>API Key<input name="apiKey" type="password" autocomplete="off" placeholder="${st.waafi?.set ? "•••• la kaydiyay (ka tag haddii aadan beddelayn)" : ""}"></label><label>Deegaan<select name="env"><option value="sandbox">Tijaabo (sandbox)</option><option value="production"${st.waafi?.env === "production" ? " selected" : ""}>Dhabta (production)</option></select></label><label>Endpoint (ikhtiyaari, https)<input name="endpoint" placeholder="https://…/asm"></label><button class="btn">Kaydi xiriirka</button></form>
<h3>1b. Habab gooni ah: eDahab, Premier Wallet, eBesa</h3><p class="hint">Mid kasta wuxuu leeyahay configuration u gaar ah. Dooro “Toos” si loo isticmaalo API-ga shirkadda, ama “Gacan” si bixiyuhu u diro lacagta oo aad adigu xaqiijiso. Ka dib shid “Shid lacag-bixinta” qaybta 2.</p>${OTHER_PROVIDERS.map(providerCard).join("")}
<h3>2. Dejinta lacag-bixinta</h3><form id="pset" class="card form">${ck("on", "Shid lacag-bixinta (xubnaha)", pay.on)}${ck("public", "Ogolow dadweynaha inay bixiyaan lacag", pay.public)}${ck("bank", "Ogolow Salaam Bank (bank account)", pay.bank)}<h4>Wallet-yada WaafiPay</h4>${WALLETS.map((w) => `<label class="ck"><input type="checkbox" name="wallets" value="${esc(w)}"${wallets.includes(w) ? " checked" : ""}> ${esc(w)}</label>`).join("")}<p class="hint">Dooro kuwa ku jira heshiiska merchant-ka WaafiPay. Habab kale oo aan kor ku jirin (tusaale bank) ku qor tilmaamaha hoose; laguma xaqiijinayo si toos ah.</p><h4>Noocyada lacag-bixinta</h4>${PUBLIC_PAYMENT_CATEGORIES.map((c) => `<label class="ck"><input type="checkbox" name="categories" value="${esc(c)}"${categories.includes(c) ? " checked" : ""}> ${esc(c)}</label>`).join("")}<p class="hint">Qaybahani waxay ka muuqdaan foomamka wallet-ka iyo bogga dadweynaha. “Lacag iskaashato” waa sanduuqa wadajirka ah; “Maalgelin” waa mashruuc la isla oggolaaday; “Qaaraan” waa tabaruc loo qoondeeyey.</p><div class="two"><label>Ugu yaraan<input name="min" type="number" step="0.01" min="0.5" value="${pay.min || 1}" required></label><label>Ugu badnaan (dadweyne)<input name="maxPublic" type="number" step="0.01" min="0.5" value="${pay.maxPublic || 500}" required></label></div><label>Ugu badnaan (xubnaha)<input name="maxMember" type="number" step="0.01" min="0.5" value="${pay.maxMember || 5000}" required></label><label>Lacagta (3 xaraf, tusaale USD)<input name="currency" value="${esc(pay.currency || "USD")}" maxlength="3" pattern="[A-Za-z]{3}" required></label><label>Habab gacanta lagu bixiyo (Premier Wallet, D-Money, bank… iyo lambarka/tilmaamaha)<textarea name="manual" rows="4" placeholder="Premier Wallet — 061xxxxxxx — magaca qaataha">${esc(pay.manual || "")}</textarea></label><button class="btn">Kaydi dejinta</button></form>
<h3>2b. Astaamaha wallet-yada</h3><p class="hint">Soo geli astaanta shirkad kasta (PNG, JPG ama WebP; waxaa loo yareeyaa si toos ah). Waxay ka muuqataa foomamka lacag-bixinta ee xubnaha iyo dadweynaha. Isticmaal astaamo aad ogolaansho u haysato oo keliya.</p><div class="card list">${ALL_WALLETS.map((w) => { const lg = safeLogo((pay.logos || {})[w]); return `<div class="it"><div class="lp">${payBadge(w, pay.logos)}</div><div class="tx"><b>${esc(w)}</b><small>${lg ? "La geliyay ✓" : "Ma jirto (astaan ku-meel-gaar)"}</small></div><label class="chip" style="cursor:pointer">Dooro<input type="file" accept="image/png,image/jpeg,image/webp" data-logo="${esc(w)}" hidden></label>${lg ? `<button type="button" class="chip danger" data-act="logoDel" data-lname="${esc(w)}">Ka saar</button>` : ""}</div>`; }).join("")}</div>
<h3>3. SMS xusuusin (dirid gacanta)</h3><p class="hint">Jadwal otomaatig ah lama hawlgelin. SMS wuxuu bixi karaa oo keliya marka maamuluhu taabto “Dir xusuusin hadda”; adeeg-bixiyaha ayaa lacag ka qaadi kara fariin kasta.</p><form id="smsf" class="card form">${ck("on", "Oggolow dirista SMS-ka gacanta", sm.on)}<label>Adeeg bixiye<select name="provider"><option value="twilio">Twilio</option><option value="http"${st.sms?.provider === "http" ? " selected" : ""}>HTTP gateway (Hormuud, SMS.to…)</option></select></label><label>Twilio SID<input name="sid" autocomplete="off"></label><label>Twilio Token<input name="token" type="password" autocomplete="off"></label><label>Sender (magac ≤11 xaraf ama lambar)<input name="from" value="${esc(sm.sender || "")}" maxlength="15"></label><label>HTTP URL (https)<input name="url" placeholder="https://api.sms.to/sms/send"></label><label>HTTP headers (JSON)<input name="headers" placeholder='{"Authorization":"Bearer KEY","Content-Type":"application/json"}'></label><label>HTTP body (JSON, {{to}} {{message}} {{sender}})<input name="body" placeholder='{"to":"{{to}}","message":"{{message}}","sender_id":"{{sender}}"}'></label><label>Maalmaha xusuusinta (tus. 3,0,-3,-7)<input name="days" value="${esc((sm.remindDays || [3, 0, -3, -7]).join(","))}"></label><label>Qoraalka ({name} {amount} {due} {org})<textarea name="template" rows="3">${esc(sm.template || "")}</textarea></label><button class="btn">Kaydi SMS</button></form>
<button class="btn ghost" data-act="remind" ${reminding || !sm.on || !st.sms?.set ? "disabled" : ""} style="margin-top:12px">✉ Dir xusuusin hadda</button>
<h3>Lacag-bixinnadii u dambeeyay</h3><div class="card list">${pays.map((p) => `<div class="it"><div class="tx"><b>${money(D, p.amount)} · ${esc(PST[p.status] || p.status)}</b><small>${esc(p.cat || "")} · ${esc(p.walletProvider || p.method || "")} · ${esc(p.phone || "")} ${esc(p.ev || "")} ${esc(p.msg || "")}</small>${["unknown", "paid_unrecorded", "awaiting_verification"].includes(p.status) ? `<small class="exp">${p.status === "awaiting_verification" ? `Transaction ID: ${esc(p.txnId || "")} (${esc(p.byName || "")}). Hubi wallet-kaaga; haddii lacagta la helay, diiwaangeli.` : "Hubi dashboard-ka shirkadda: haddii lacagta la helay, diiwaangeli."}</small><div class="acts"><button class="chip ok" data-pact="record" data-pref="${esc(p.id)}">Diiwaangeli (la helay)</button><button class="chip danger" data-pact="dismiss" data-pref="${esc(p.id)}">Ma helin</button></div>` : ""}</div></div>`).join("") || '<p class="empty">Madhan.</p>'}</div>
<h3>SMS-kii u dambeeyay</h3><div class="card list">${sms.map((s) => `<div class="it"><div class="tx"><b>${esc(s.name)} · ${esc(s.status)}</b><small>${esc(s.phone || "")} · ${esc(s.day || "")} · ${esc(s.kind || "")}</small></div></div>`).join("") || '<p class="empty">Madhan.</p>'}</div>`;
}

function bk() {
  return `<h2>Backup iyo warbixin</h2><div class="card form"><button class="btn" data-act="bk">⬇ Soo deji backup (JSON)</button><button class="btn ghost" data-act="csv">⬇ Soo deji Excel (CSV)</button><label class="btn ghost">⬆ Soo celi backup<input type="file" id="rs" accept=".json" hidden></label></div><p class="hint">Backup-ku wuxuu xafidaa dejinta, xubnaha, taleefannada iyo dhaqdhaqaaqa. Faylka si ammaan ah u hay; wuxuu xanbaarsan yahay xog gaar ah.</p><h2>Diiwaanka isbeddellada (${D.log.length})</h2><label class="card form">Raadi diiwaanka<input id="logq" type="search" value="${esc(logQuery)}" placeholder="Ficil, qof ama faahfaahin"></label><div id="log-results">${logList()}</div>`;
}

function logList() {
  const q = logQuery.trim().toLowerCase();
  const logs = [...D.log].map((x) => ({ ...x, ts: x.t?.toDate?.().toISOString().slice(0, 16).replace("T", " ") || "" }))
    .filter((x) => [x.a, x.u, x.d, x.uid, x.ts].join(" ").toLowerCase().includes(q))
    .sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 100);
  return `<div class="card list">${logs.map((x) => `<div class="it"><div class="tx"><b>${esc(x.a)}</b><small>${esc(x.u)} · ${esc(x.ts)} · ${esc(x.d)}</small></div></div>`).join("") || '<p class="empty">Diiwaan ku habboon lama helin.</p>'}</div>`;
}

function backup() {
  const o = { v: 1, at: new Date().toISOString(), cfg: D.cfg, members: D.members.map(({ tel, ...r }) => r), contacts: Object.fromEntries(D.members.filter((m) => m.tel).map((m) => [m.id, { tel: m.tel }])), tx: D.tx.map(({ at, ...r }) => r) };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: "application/json" }));
  a.download = `backup-${o.at.slice(0, 10)}.json`; a.click();
}

async function restore(file) {
  const o = JSON.parse(await file.text());
  if (!o || !Array.isArray(o.tx) || !Array.isArray(o.members) || (o.cfg && typeof o.cfg !== "object")) throw new Error("bad");
  if (![...o.tx, ...o.members].every((x) => x && typeof x.id === "string" && x.id)) throw new Error("bad");
  const contacts = o.contacts && typeof o.contacts === "object" && !Array.isArray(o.contacts) ? o.contacts : {};
  if (Object.values(contacts).some((contact) => !contact || typeof contact !== "object" || Array.isArray(contact) || (contact.tel != null && typeof contact.tel !== "string"))) throw new Error("bad");
  const items = [
    ...o.members.map(({ tel, ...member }) => ["members", member]),
    ...o.members.map((member) => contacts[member.id] ? ["contacts", { id: member.id, ...contacts[member.id] }] : ["contacts", { id: member.id, __delete: true }]),
    ...o.tx.map((tx) => ["tx", tx]),
  ];
  const nextMembers = new Map(D.members.map((member) => [member.id, member]));
  o.members.forEach((member) => nextMembers.set(member.id, { ...member, tel: contacts[member.id]?.tel || "" }));
  const nextTx = new Map(D.tx.map((tx) => [tx.id, tx]));
  o.tx.forEach((tx) => nextTx.set(tx.id, tx));
  const nextCfg = o.cfg ? { ...o.cfg } : D.cfg;
  const nextData = { ...D, cfg: nextCfg, members: [...nextMembers.values()], tx: [...nextTx.values()] };
  let writeStarted = false;
  try {
    for (let i = 0; i < items.length; i += 400) {
      const b = F.writeBatch(db);
      items.slice(i, i + 400).forEach(([collection, { id, __delete, ...record }]) => {
        if (collection === "contacts" && __delete) b.delete(F.doc(db, collection, id));
        else b.set(F.doc(db, collection, id), record);
      });
      await b.commit();
      writeStarted = true;
    }
    const batch = F.writeBatch(db);
    if (o.cfg) batch.set(F.doc(db, "settings", "main"), o.cfg);
    batch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
    stageAudit(batch, "Soo celin", `backup · ${o.members.length} xubin · ${o.tx.length} dhaqdhaqaaq`);
    await batch.commit();
    writeStarted = true;
  } catch (error) {
    if (writeStarted) throw new Error("restore-partial", { cause: error });
    throw error;
  }
  D.cfg = nextCfg;
  D.members = nextData.members;
  D.tx = nextData.tx;
  D.contacts = Object.fromEntries(nextData.members.filter((member) => member.tel).map((member) => [member.id, member.tel]));
}

function stageAudit(batch, action, detail) {
  const ref = F.doc(F.collection(db, "log"));
  batch.set(ref, { a: action, d: detail, u: P?.name || "", uid: U.uid, t: F.serverTimestamp() });
}

async function saveProvider(id, d) {
  const p = OTHER_PROVIDERS.find((x) => x.id === id); if (!p) return;
  const mode = d.mode === "manual" ? "manual" : "auto", on = d.on === "on", account = String(d.account || "").trim().slice(0, 80), env = d.env === "production" ? "production" : "sandbox";
  if (on && mode === "manual" && !account) { flash = `${p.name}: geli lambarka/akoonka lagu diro lacagta.`; render(true); return; }
  try {
    if (mode === "auto") {
      const data = { env };
      for (const k of ["merchantId", "apiKey", "apiSecret", "sandboxUrl", "url", "headers", "body", "okPath", "okValue", "txnPath", "msgPath"]) if (String(d[k] || "").trim()) data[k] = String(d[k]);
      await call("saveSecrets", { name: "p_" + id, data });
      await loadSec();
      if (on && !secState?.providers?.[id]?.set) { flash = `${p.name}: furayaasha weli kuma dhammaystirna (URL, body, okPath iyo okValue). Lama shidin.`; render(true); return; }
    }
    const conf = { on, mode, env, account }, pay = { ...(D.cfg.pay || {}), providers: { ...(D.cfg.pay?.providers || {}), [id]: conf } }, nextCfg = { ...D.cfg, pay }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { pay: { providers: { [id]: conf } } }, { merge: true });
    await commitAdminBatch(batch, "Habka lacag-bixinta", `${p.name}: ${on ? mode : "la damiyay"}`, { ...D, cfg: nextCfg });
    D.cfg = nextCfg; flash = `${p.name} waa la kaydiyay ✓`;
  } catch (x) { flash = x.message || `${p.name} lama kaydin. Hubi internetka iyo ogolaanshahaaga.`; }
  render(true);
}
async function saveTheme(t) {
  if (!THEMES.some((x) => x.id === t)) return;
  const cfg = { ...D.cfg, theme: t }, batch = F.writeBatch(db);
  batch.set(F.doc(db, "settings", "main"), { theme: t }, { merge: true });
  try { await commitAdminBatch(batch, "Dising", t, { ...D, cfg }); D.cfg = cfg; applyTheme(t); flash = "Dising-ka waa la beddelay ✓"; }
  catch { flash = "Dising-ka lama beddelin. Hubi internetka iyo ogolaanshahaaga."; }
  render(true);
}
async function saveLogo(name, file) {
  if (!ALL_WALLETS.includes(name)) return;
  let url = "";
  try { if (file) url = await fileToLogo(file); } catch (x) { flash = x.message || "Astaanta lama akhriyi karo."; render(true); return; }
  const pay = { ...(D.cfg.pay || {}), logos: { ...(D.cfg.pay?.logos || {}), [name]: url } }, nextCfg = { ...D.cfg, pay }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
  batch.set(F.doc(db, "settings", "main"), { pay: { logos: { [name]: url } } }, { merge: true });
  try { await commitAdminBatch(batch, "Astaan wallet", `${name}: ${url ? "la geliyay" : "la saaray"}`, nextData); D.cfg = nextCfg; flash = url ? `Astaanta ${name} waa la kaydiyay ✓` : `Astaanta ${name} waa la saaray.`; }
  catch { flash = "Astaanta lama kaydin. Hubi internetka iyo ogolaanshahaaga."; }
  render(true);
}
async function commitAdminBatch(batch, action, detail, nextData = null, forceSummary = false) {
  if (nextData && (forceSummary || D.cfg.pub?.on || nextData.cfg?.pub?.on)) {
    batch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
  }
  stageAudit(batch, action, detail);
  await batch.commit();
}

async function deleteTransaction(id) {
  const key = `tx:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const tx = D.tx.find((item) => item.id === id);
  if (!tx) { pendingAdminWrites.delete(key); flash = "Dhaqdhaqaaqa lama helin; dib u cusboonaysii."; render(true); return; }
  const nextData = { ...D, tx: D.tx.filter((item) => item.id !== id) };
  const detail = `${tx.type} ${tx.amt} · ${tx.cat} · ${tx.date}`;
  const batch = F.writeBatch(db);
  batch.delete(F.doc(db, "tx", id));
  try {
    await commitAdminBatch(batch, "Tirtir dhaqdhaqaaq", detail, nextData);
    D.tx = nextData.tx;
    flash = "Dhaqdhaqaaqa waa la tirtiray ✓";
  } catch {
    flash = "Dhaqdhaqaaqa lama tirtirin. Hubi internetka iyo ogolaanshahaaga.";
  }
  pendingAdminWrites.delete(key);
  pend = null;
  render(true);
}

async function saveMember(data) {
  const name = data.name.trim(), family = data.family.trim(), rawPhone = data.tel.trim();
  const tel = rawPhone ? normPhone(rawPhone) : "";
  if (!name || (rawPhone && !tel)) {
    flash = !name ? "Geli magaca xubinta." : "Lambarka taleefanku sax ma aha.";
    render(true);
    return;
  }

  const existing = mid ? D.members.find((member) => member.id === mid) : null;
  if (mid && !existing) {
    flash = "Xubinta lama helin; dib u cusboonaysii liiska.";
    mid = null;
    render(true);
    return;
  }
  const id = existing?.id || uid();
  const member = { id, name, family, tel };
  const linkedUsers = existing ? D.users.filter((user) => user.memberId === id) : [];
  const nextData = {
    ...D,
    members: existing
      ? D.members.map((item) => item.id === id ? member : item)
      : [...D.members, member],
    users: D.users.map((user) => linkedUsers.some((linked) => linked.id === user.id) ? { ...user, name } : user),
  };
  const batch = F.writeBatch(db);
  batch.set(F.doc(db, "members", id), { name, family });
  batch.set(F.doc(db, "contacts", id), { tel });
  linkedUsers.forEach((user) => batch.set(F.doc(db, "users", user.id), { name }, { merge: true }));
  try {
    await commitAdminBatch(batch, existing ? "Sixid xubin" : "Xubin cusub", name, nextData);
    D.members = nextData.members;
    D.users = nextData.users;
    mid = null;
    flash = D.cfg.pub?.on ? "Xogta xubinta waa la kaydiyay, bogga dadweynahana waa la cusboonaysiiyay ✓" : existing ? "Xubinta waa la sixay ✓" : "Xubinta waa la daray ✓";
  } catch {
    flash = "Xogta xubinta lama kaydin. Hubi lambarka, internetka iyo ogolaanshahaaga.";
  }
  render(true);
}

async function deleteMember(id) {
  const key = `member:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const member = D.members.find((item) => item.id === id);
  if (!member) { pendingAdminWrites.delete(key); flash = "Xubinta lama helin; dib u cusboonaysii."; pend = null; render(true); return; }
  if (D.users.some((user) => user.memberId === id)) {
    flash = "Xubintan akoon ayaa ku xiran. Marka hore ka saar xiriirka akoonka.";
  } else if (D.tx.some((tx) => tx.party === id || (tx.type === "out" && tx.party === member.name))) {
    flash = "Xubintan waxaa la xiriira dhaqdhaqaaqyo. Xogta maaliyadeed awgeed lama tirtiri karo.";
  } else {
    const nextData = { ...D, members: D.members.filter((item) => item.id !== id) };
    const batch = F.writeBatch(db);
    batch.delete(F.doc(db, "members", id));
    batch.delete(F.doc(db, "contacts", id));
    try {
      await commitAdminBatch(batch, "Tirtir xubin", member.name, nextData);
      D.members = nextData.members;
      delete D.contacts[id];
      flash = D.cfg.pub?.on ? "Xubinta waa la tirtiray, bogga dadweynahana waa la cusboonaysiiyay ✓" : "Xubinta waa la tirtiray ✓";
    } catch {
      flash = "Xubinta lama tirtirin. Hubi internetka iyo ogolaanshahaaga.";
    }
  }
  pendingAdminWrites.delete(key);
  pend = null;
  render(true);
}

async function deleteNotice(collection, id) {
  const key = `notice:${collection}:${id}`;
  if (pendingAdminWrites.has(key)) return;
  pendingAdminWrites.add(key);
  const batch = F.writeBatch(db);
  batch.delete(F.doc(db, collection, id));
  try {
    await commitAdminBatch(batch, "Tirtir ogeysiis", collection);
    flash = "Ogeysiiska waa la tirtiray ✓";
  } catch {
    flash = "Ogeysiiska lama tirtiri karo.";
  }
  pendingAdminWrites.delete(key);
  render(true);
}

root.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab],[data-act],[data-mode],[data-ed],[data-del],[data-edm],[data-delm],[data-pact],[data-rq-ok],[data-rq-no],[data-notice-delete],[data-save-user],[data-open-user],[data-user-state]");
  if (!b) return;
  const s = b.dataset;
  if (s.tab) { tab = s.tab; eid = null; mid = null; txAdding = false; pend = null; render(true); scrollTo(0, 0); if (tab === "pay" && (!secState || secError)) loadSec(); }
  else if (s.mode) { txMode = s.mode; render(true); }
  else if (s.ed) { eid = s.ed; txAdding = false; txMode = D.tx.find((x) => x.id === eid)?.type || "in"; render(true); scrollTo(0, 0); }
  else if (s.del) {
    if (pend === s.del) deleteTransaction(s.del);
    else pend = s.del;
    render(true);
  } else if (s.rqOk) resolveRequest(s.rqOk, true);
  else if (s.rqNo) resolveRequest(s.rqNo, false);
  else if (s.act === "out") A.signOut(auth);
  else if (s.act === "cancel") { eid = null; mid = null; txAdding = false; render(true); }
  else if (s.act === "addtx") { eid = null; txAdding = true; txMode = "in"; render(true); scrollTo(0, 0); }
  else if (s.act === "reset-txf") { txFilter = { query: "", type: "all", from: "", to: "" }; render(true); }
  else if (s.act === "show-pending") { tab = "usr"; userStateFilter = "pending"; userRoleFilter = "all"; render(true); scrollTo(0, 0); }
  else if (s.act === "dues-csv") exportDues();
  else if (s.userState) { userStateFilter = s.userState; expandedUserId = null; render(true); }
  else if (s.openUser) { expandedUserId = expandedUserId === s.openUser ? null : s.openUser; render(true); }
  else if (s.noticeDelete) {
    if (!confirm("Ma hubtaa inaad tirtirayso ogeysiiskan?")) return;
    deleteNotice(s.noticeDelete, s.id);
  }
  else if (s.saveUser) saveUser(s.saveUser);
  else if (s.edm) { mid = s.edm; render(true); scrollTo(0, 0); }
  else if (s.delm) {
    if (pend === s.delm) {
      deleteMember(s.delm);
    } else pend = s.delm;
    render(true);
  }
  else if (s.pact) {
    const key = `payment:${s.pref}`;
    if (!pendingAdminWrites.has(key)) {
      pendingAdminWrites.add(key);
      call("resolvePayment", { ref: s.pref, action: s.pact })
        .then(() => { flash = "Lacag-bixinta waa la xalliyay ✓"; })
        .catch((x) => { flash = x.message || "Waa la diiday."; })
        .finally(() => { pendingAdminWrites.delete(key); render(true); });
    }
  }
  else if (s.act === "bk") backup();
  else if (s.act === "csv") csv();
  else if (s.act === "csv-filtered") csv(filteredTx());
  else if (s.act === "remind") remind();
  else if (s.act === "logoDel") saveLogo(s.lname, null);
  else if (s.act === "theme") saveTheme(s.t);
});

root.addEventListener("input", (e) => {
  if (e.target.id === "txq") { txFilter.query = e.target.value; const el = $("#tx-results"); if (el) el.innerHTML = txList(); }
  else if (e.target.id === "memberq") { memberQuery = e.target.value; const el = $("#member-results"); if (el) el.innerHTML = memberList(); }
  else if (e.target.id === "userq") { userQuery = e.target.value; const el = $("#user-results"); if (el) el.innerHTML = userList(); }
  else if (e.target.id === "logq") { logQuery = e.target.value; const el = $("#log-results"); if (el) el.innerHTML = logList(); }
});

root.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.name === "mode" && t.form?.dataset.prov) { t.form.querySelectorAll("[data-when]").forEach((x) => { x.hidden = x.dataset.when !== t.value; }); return; }
  if (t.dataset?.logo) { const f = t.files?.[0]; t.value = ""; if (f) await saveLogo(t.dataset.logo, f); return; }
  if (t.name === "party" && t.form?.id === "tf") {
    const field = t.form.querySelector("[data-donor-field]"), input = field?.querySelector("[name=donor]");
    if (field && input) { const isPublic = t.value === "public"; field.style.display = isPublic ? "grid" : "none"; input.required = isPublic; }
  }
  else if (t.dataset.txf) { txFilter[t.dataset.txf] = t.value; const el = $("#tx-results"); if (el) el.innerHTML = txList(); }
  else if (t.id === "user-role-filter") { userRoleFilter = t.value; const el = $("#user-results"); if (el) el.innerHTML = userList(); }
  else if (t.id === "dues-filter") { duesFilter = t.value; const el = $(".dues-report"); if (el) el.outerHTML = duesReport(); }
  else if (t.dataset.role) {
    const id = t.dataset.role, row = t.closest("[data-user-row]"), u = D.users.find((x) => x.id === id);
    const roles = [...row.querySelectorAll("input[data-role]:checked")].map((x) => x.value);
    if (u) userDrafts.set(id, { ...userDraft(u), roles });
    render(true);
  }
  else if (t.dataset.perm) {
    const id = t.dataset.u, u = D.users.find((x) => x.id === id);
    const draft = u ? userDraft(u) : { roles: [], memberId: "", perms: {} };
    userDrafts.set(id, { ...draft, perms: { ...draft.perms, [t.dataset.perm]: t.checked } });
    render(true);
  }
  else if (t.dataset.link) { const u = D.users.find((x) => x.id === t.dataset.link); if (u) userDrafts.set(t.dataset.link, { ...userDraft(u), memberId: t.value }); render(true); }
  else if (t.id === "rs" && t.files[0]) {
    if (!confirm("Soo celintu waxay dib u qortaa xubnaha, dhaqdhaqaaqa iyo dejinta oo leh isla aqoonsiga. Ma hubtaa inaad rabto inaad sii wadato?")) { t.value = ""; return; }
    try { await restore(t.files[0]); flash = "Backup waa la soo celiyay, warbixinta dadweynahana waa la cusboonaysiiyay ✓"; }
    catch (x) { flash = x.message === "restore-partial" ? "Dib-u-celintu qayb ahaan ayay u dhacday: qaar ka mid ah diiwaannada waa la qoray, balse soo celintu ma dhammaan. Hubi xogta ka hor isku-day kale." : "Soo celintu way fashilantay: faylka ma saxna ama ogolaansho kuma filna."; }
    t.value = "";
    render(true);
  }
});

root.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (busyForms.has(f)) return;
  busyForms.add(f);
  if (f.dataset.notice) {
    const collection = f.dataset.notice;
    const title = d.title.trim(), body = d.body.trim();
    if (!title || !body) { flash = "Geli cinwaan iyo fariin aan bannaanayn."; render(true); return; }
    try {
      const batch = F.writeBatch(db), ref = F.doc(F.collection(db, collection));
      batch.set(ref, { title, body, createdAt: F.serverTimestamp(), createdBy: P.name || "", createdByUid: U.uid });
      await commitAdminBatch(batch, "Ogeysiis cusub", collection);
      flash = "Ogeysiiska waa la diray ✓";
    } catch {
      flash = "Ogeysiiska lama diri karin. Hubi internetka iyo ogolaanshaha Firebase.";
    }
    render(true);
  } else if (f.id === "af") {
    $("#ae").textContent = "";
    const id = d.email.includes("@") ? d.email.trim() : phoneEmail(normPhone(d.email) || "x");
    try { await A.signInWithEmailAndPassword(auth, id, d.pw); }
    catch { $("#ae").textContent = "Email/taleefanka ama erayga sirta waa khalad."; busyForms.delete(f); }
  } else if (f.id === "tf") {
    const x = readTx(f, f.dataset.t);
    const old = eid ? D.tx.find((t) => t.id === eid) : null;
    const id = old?.id || uid();
    const record = old ? x : { ...x, by: U.uid, byName: P.name || "", at: F.serverTimestamp(), ...auditFields(U.uid, F.serverTimestamp()) };
    const nextTx = old ? D.tx.map((item) => item.id === id ? { ...item, ...x } : item) : [...D.tx, { ...record, id }];
    const nextData = { ...D, tx: nextTx }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "tx", id), record, { merge: !!old });
    try {
      await commitAdminBatch(batch, old ? "Sixid dhaqdhaqaaq" : "Dhaqdhaqaaq cusub", `${x.type} ${x.amt} · ${x.cat} · ${x.date}`, nextData);
    } catch {
      flash = "Dhaqdhaqaaqa lama kaydin. Hubi xogta, internetka iyo ogolaanshahaaga.";
      render(true);
      return;
    }
    D.tx = nextTx;
    if (old) { eid = null; flash = "Dhaqdhaqaaqa waa la sixay ✓"; }
    else { txAdding = false; flash = "Dhaqdhaqaaqa waa la diiwaangeliyay ✓"; }
    render(true);
  } else if (f.id === "rp") {
    call("resetPassword", { uid: d.uid, password: d.pw }).then(() => { flash = "Erayga sirta waa la dejiyay ✓"; }).catch((x) => { flash = x.message || "Waa la diiday (Functions ma shidmin?)."; }).finally(() => render(true));
  } else if (f.id?.startsWith("pf-")) {
    await saveProvider(f.dataset.prov, d);
  } else if (f.id === "wfm") {
    try {
      await call("saveSecrets", { name: "waafi", data: { merchantUid: d.merchantUid, apiUserId: d.apiUserId, apiKey: d.apiKey, env: d.env, endpoint: d.endpoint } });
      flash = "Furayaasha WaafiPay waa la kaydiyay ✓";
      await loadSec();
    } catch (x) { flash = x.message || "Furayaasha WaafiPay lama kaydin."; }
    render(true);
  } else if (f.id === "pset") {
    const min = Number(d.min), maxPublic = Number(d.maxPublic), maxMember = Number(d.maxMember), currency = d.currency.trim().toUpperCase();
    if (![min, maxPublic, maxMember].every(Number.isFinite) || min < 0.5 || maxPublic < min || maxMember < min || !/^[A-Z]{3}$/.test(currency)) {
      flash = "Hubi xadka lacagta iyo koodhka lacagta (3 xaraf); xadka ugu badan waa inuu ka sarreeyaa kan ugu yar."; render(true); return;
    }
    const wallets = Array.from(new FormData(f).getAll("wallets")).filter((w) => WALLETS.includes(w));
    const categories = Array.from(new FormData(f).getAll("categories")).filter((c) => PUBLIC_PAYMENT_CATEGORIES.includes(c));
    if (d.public === "on" && !categories.length) { flash = "Dooro ugu yaraan hal qayb oo dadweynuhu lacag ku bixin karaan."; render(true); return; }
    const pay = { on: d.on === "on", public: d.public === "on", bank: d.bank === "on", wallets, providers: D.cfg.pay?.providers || {}, categories, min, maxPublic, maxMember, currency, manual: d.manual.trim(), logos: D.cfg.pay?.logos || {} };
    if (pay.on && (wallets.length || pay.bank) && !secState?.waafi?.set) {
      flash = "Marka hore kaydi oo xaqiiji furayaasha WaafiPay ka hor intaadan shidin lacag-bixinta wallet-ka.";
      render(true);
      return;
    }
    const nextCfg = { ...D.cfg, pay }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { pay }, { merge: true });
    try {
      await commitAdminBatch(batch, "Lacag-bixin", pay.on ? "la shiday" : "la damiyay", nextData);
      D.cfg = nextCfg;
      flash = "Dejinta lacag-bixinta waa la kaydiyay oo bogagga ku xiran waa la cusboonaysiiyay ✓";
    } catch { flash = "Dejinta lacag-bixinta lama kaydin. Hubi internetka iyo ogolaanshahaaga."; }
    render(true);
  } else if (f.id === "smsf") {
    const dayTokens = d.days.split(",").map((x) => x.trim());
    const remindDays = dayTokens.map((x) => Number(x));
    if (!dayTokens.length || dayTokens.some((x) => !/^-?\d+$/.test(x)) || remindDays.some((x) => !Number.isInteger(x) || x < -60 || x > 60)) {
      flash = "Maalmaha xusuusintu waa inay ahaadaan tirooyin u dhexeeya -60 iyo 60, sida 3,0,-3,-7.";
      render(true);
      return;
    }
    const sms = { on: d.on === "on", remindDays: [...new Set(remindDays)], template: d.template.trim(), sender: d.from.trim() };
    try {
      await call("saveSecrets", { name: "sms", data: { provider: d.provider, sid: d.sid, token: d.token, from: d.from, url: d.url, headers: d.headers, body: d.body } });
    } catch (x) {
      flash = x.message || "Xogta adeegga SMS lama kaydin; dejinta lama beddelin.";
      render(true);
      return;
    }
    let status;
    try { status = await call("secretsStatus"); secState = status; secError = false; }
    catch {
      secState = {};
      secError = true;
      flash = "Furayaasha waa la kaydiyay, laakiin xaaladda adeegga lama xaqiijin; dejinta lama beddelin.";
      render(true);
      return;
    }
    if (sms.on && !status.sms?.set) {
      flash = "Furayaasha waa la kaydiyay, balse SMS lama shidin: hubi SID/Token/Sender ama URL/Headers/Body.";
      render(true);
      return;
    }
    const nextCfg = { ...D.cfg, sms }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { sms }, { merge: true });
    try {
      await commitAdminBatch(batch, "Dejinta SMS", sms.on ? "dirista gacanta waa la oggolaaday" : "dirista waa la damiyay");
      D.cfg = nextCfg;
      flash = "Dejinta SMS waa la kaydiyay. Jadwal otomaatig ahi ma shaqaynayo.";
      await loadSec();
    } catch { flash = "Furayaasha SMS waa la kaydiyay, laakiin dejinta lama kaydin. Isku day mar kale."; }
    render(true);
  } else if (f.id === "mf") {
    await saveMember(d);
  } else if (f.id === "pf") {
    const savedCampaigns = D.cfg.pub?.campaigns || {};
    const evs = [...new Set([...D.tx.map((x) => x.ev).filter(Boolean), ...Object.keys(savedCampaigns)])], campaigns = {};
    evs.forEach((n, i) => { campaigns[n] = { on: d["o" + i] === "on", target: parseFloat(d["g" + i]) || 0 }; });
    const pub = { on: d.on === "on", showBalance: d.showBalance === "on", showMemberCount: d.showMemberCount === "on", note: d.note.trim(), how: d.how.trim(), contact: d.contact.trim(), campaigns };
    const nextCfg = { ...D.cfg, pub }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), { pub }, { merge: true });
    batch.set(F.doc(db, "pub", "summary"), buildSummary(nextData));
    try {
      await commitAdminBatch(batch, "Bogga dadweynaha", pub.on ? "la daabacay" : "la qariyay", null, true);
      D.cfg = nextCfg;
      flash = pub.on ? "Bogga dadweynaha iyo dejintiisa waa la cusboonaysiiyay ✓" : "Bogga dadweynaha waa la qariyay.";
    } catch { flash = "Bogga dadweynaha lama cusboonaysiin. Hubi internetka iyo ogolaanshahaaga."; }
    render(true);
  } else if (f.id === "sf") {
    const authMode = ["phone", "email", "either"].includes(d.authMode) ? d.authMode : "phone";
    const settings = { org: d.org.trim() || "Iskudan", cur: d.cur.trim() || "$", dueAmt: parseFloat(d.dueAmt) || 0, pStart: d.pStart, dueDate: d.dueDate, authMode };
    const nextCfg = { ...D.cfg, ...settings }, nextData = { ...D, cfg: nextCfg }, batch = F.writeBatch(db);
    batch.set(F.doc(db, "settings", "main"), settings, { merge: true });
    batch.set(F.doc(db, "publicConfig", "membership"), { authMode });
    try {
      await commitAdminBatch(batch, "Dejin", `habka akoonka: ${authMode}`, nextData);
      D.cfg = nextCfg;
    }
    catch { flash = "Dejinta akoonka lama kaydin. Hubi in Firestore rules-ka la deploy-gareeyay."; render(true); return; }
    flash = "Waa la kaydiyay ✓" + (parseFloat(d.dueAmt) > 0 && !d.dueDate ? " · ⚠ Deji taariikhda si qorshaha xusuusinta gacanta loo diyaariyo." : ""); render(true);
  }
});
