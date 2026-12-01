import { auth, A, db, F } from "./firebase.js";
import { $, esc, roleKeys } from "./common.js";

const root = $("#app");
let summary = null, notices = [], user = null, profile = null, stopProfile = null;
const dateText = (value) => {
  try { const d = value?.toDate ? value.toDate() : new Date(value); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("so-SO"); }
  catch { return ""; }
};
function totals(S) {
  const currency = esc(S.cur || "$"), campaigns = (S.campaigns || []).filter((c) => c && c.name);
  return `<section class="community-public card" aria-labelledby="public-report-title"><h2 id="public-report-title">Warbixin guud</h2><p class="hint">Tiro-koobka hoose waa xogta guud ee maamulka u doortay in la daabaco. Magacyada dadka bixiyay ama helay lacag lama soo bandhigo.</p>
  <div class="dashboard-grid">${S.showBalance ? `<div class="card stat-card"><small>Hadhaagga</small><b>${currency} ${Number(S.balance || 0).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2})}</b></div><div class="card stat-card"><small>Soo-gal</small><b>${currency} ${Number(S.income || 0).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2})}</b></div><div class="card stat-card"><small>Kharash</small><b>${currency} ${Number(S.expense || 0).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2})}</b></div>` : `<div class="card"><p>Maamulka weli ma daabicin tiro-koobka maaliyadeed.</p></div>`}${S.showMemberCount ? `<div class="card stat-card"><small>Xubnaha iskaashatada</small><b>${Number(S.members || 0).toLocaleString("so-SO")}</b></div><div class="card stat-card"><small>Qoysaska</small><b>${Number(S.families || 0).toLocaleString("so-SO")}</b></div>` : ""}</div>
  ${campaigns.length ? `<h3>Warbixinta qaaraanka iyo ololayaasha</h3>${campaigns.map((c) => `<article class="card" style="margin-top:8px"><b>${esc(c.name)}</b><p>Soo ururay: ${currency} ${Number(c.collected || 0).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2})}${c.target > 0 ? ` · Bartilmaameed: ${currency} ${Number(c.target).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2})}` : ""}</p></article>`).join("")}` : ""}
  <small style="margin-top:10px">Warbixintii ugu dambaysay: ${esc(dateText(S.at) || "lama hayo")}</small></section>`;
}
function noticeView() {
  const latest = [...notices].sort((a,b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  return `<section class="community-public notice-panel"><h2>Ogeysiisyada dadweynaha</h2>${latest.map(n => `<article class="notice-item"><div><b>${esc(n.title || "Ogeysiis")}</b><p>${esc(n.body || "")}</p><small>${esc(n.createdBy || "Maamulka")}${dateText(n.createdAt) ? ` · ${esc(dateText(n.createdAt))}` : ""}</small></div></article>`).join("") || '<p class="empty">Ogeysiis dadweyne wali lama daabicin.</p>'}</section>`;
}
function ensure() {
  const main = root.querySelector("main");
  if (!main) return;
  let slot = main.querySelector("#community-public");
  if (!slot) { slot = document.createElement("div"); slot.id = "community-public"; main.append(slot); }
  const isAdmin = profile && roleKeys(profile).includes("admin");
  slot.innerHTML = `${summary?.on ? totals(summary) : `<section class="card community-public"><h2>Warbixin guud</h2><p>Warbixinta wali lama daabicin.</p></section>`}${noticeView()}<section class="card community-public"><h2>Bulshada Iskudan</h2><p class="hint">La xiriir xubnaha Iskudan adigoo isticmaalaya wada sheekaysiga kooxda ama farriimaha gaarka ah. Chat-ka waxaa geli kara xubnaha koontadooda la ansixiyay oo keliya.</p><a class="btn" href="../bulsho/">Fur bulshada iyo chat-ka</a></section>${isAdmin ? '<p class="acts"><a class="chip" href="../admin/public-community.html">Maamul ogeysiisyada dadweynaha</a></p>' : ""}`;
}
function watchProfile(u) {
  stopProfile?.(); profile = null;
  if (!u) { ensure(); return; }
  stopProfile = F.onSnapshot(F.doc(db, "users", u.uid), s => { profile = s.exists() ? s.data() : null; ensure(); }, () => { profile = null; ensure(); });
}
F.onSnapshot(F.doc(db, "pub", "summary"), s => { summary = s.exists() ? s.data() : null; ensure(); }, () => {});
F.onSnapshot(F.collection(db, "siteNotices"), s => { notices = s.docs.map(d => ({id:d.id,...d.data()})); ensure(); }, () => { notices = []; ensure(); });
A.onAuthStateChanged(auth, u => { user = u; watchProfile(u); });
new MutationObserver(ensure).observe(root, { childList: true, subtree: true });
