import { auth, A, db, F } from "./firebase.js";
import { $, esc, roleKeys } from "./common.js";

// The public page's aggregate financial/member report is rendered by open.js from pub/summary.
// This module adds only the separately published public notice channel and a member sign-in link.
const root = $("#app");
let notices = [], profile = null, signature = "";
const dateText = value => {
  try { const d = value?.toDate ? value.toDate() : new Date(value); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("so-SO"); }
  catch { return ""; }
};
function ensure() {
  const main = root.querySelector("main");
  if (!main) return;
  let slot = main.querySelector("#community-public");
  if (!slot) { slot = document.createElement("div"); slot.id = "community-public"; main.append(slot); }
  const latest = [...notices].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)).slice(0, 20);
  const isAdmin = roleKeys(profile).includes("admin");
  const nextSignature = JSON.stringify([latest.map(n => [n.id, n.title, n.body, n.createdBy, n.createdAt?.toMillis?.() || ""]), isAdmin]);
  if (slot.dataset.signature === nextSignature) return;
  slot.dataset.signature = nextSignature;
  slot.innerHTML = `<section class="notice-panel" aria-labelledby="site-notices-title"><h2 id="site-notices-title">Ogeysiisyada dadweynaha</h2>${latest.map(n => `<article class="notice-item"><div><b>${esc(n.title || "Ogeysiis")}</b><p>${esc(n.body || "")}</p><small>${esc(n.createdBy || "Maamulka")}${dateText(n.createdAt) ? ` · ${esc(dateText(n.createdAt))}` : ""}</small></div></article>`).join("") || '<p class="empty">Ogeysiis dadweyne wali lama daabicin.</p>'}</section><section class="card community-public"><h2>Ma xubin baad tahay?</h2><p class="hint">Warbixinta xubnaha iyo ogeysiisyada xubnaha waxaa laga arkaa akoon la ansixiyay.</p><a class="btn" href="../xubin/">Gal bogga xubnaha</a></section>${isAdmin ? '<p class="acts"><a class="chip" href="../admin/public-community.html">Maamul ogeysiisyada dadweynaha</a></p>' : ""}`;
}
F.onSnapshot(F.collection(db, "siteNotices"), s => { notices = s.docs.map(d => ({ id: d.id, ...d.data() })); ensure(); }, () => { notices = []; ensure(); });
A.onAuthStateChanged(auth, u => {
  profile = null;
  if (!u) { ensure(); return; }
  F.onSnapshot(F.doc(db, "users", u.uid), s => { profile = s.exists() ? s.data() : null; signature = ""; ensure(); }, () => { profile = null; ensure(); });
});
new MutationObserver(ensure).observe(root, { childList: true, subtree: true });
