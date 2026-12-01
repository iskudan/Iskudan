import { auth, A, db, F } from "../assets/js/firebase.js";
import { $, esc, roleKeys } from "../assets/js/common.js";
const root = $("#public-community-admin");
let user = null, profile = null, notices = [], error = "", loadingProfile = false;
function render() {
  if (!user) { root.innerHTML = `<main><section class="card"><h1>Maamulka ogeysiisyada</h1><p>Marka hore gal akoonka maamulka, kadib dib ugu noqo boggan.</p><a class="btn" href="./">Fur maamulka</a></section></main>`; return; }
  if (!profile) { root.innerHTML = `<main><section class="card"><p class="mute">Xogta maamulka waa la xaqiijinayaa…</p></section></main>`; return; }
  if (!roleKeys(profile).includes("admin")) { root.innerHTML = `<main><section class="card"><h1>Ogolaansho ma jirto</h1><p>Qaybtan waxaa geli kara maamulaha sare oo keliya.</p><a class="chip" href="./">← Maamulka</a></section></main>`; return; }
  root.innerHTML = `<main><section class="card"><h1>Ogeysiisyada dadweynaha</h1><p class="hint">Qof kasta wuu akhriyi karaa ogeysiisyadan. Ha ku darin telefoon, xog lacag-bixin ama faahfaahin gaar u ah xubin.</p>${error ? `<p class="note warn" role="alert">${esc(error)}</p>` : ""}<form id="site-notice-form" class="form"><label>Ciwaan<input name="title" maxlength="100" required></label><label>Fariin<textarea name="body" maxlength="2000" rows="4" required></textarea></label><button class="btn">Daabac ogeysiis</button></form></section><h2>Ogeysiisyada la daabacay</h2><section class="card list">${notices.map(n => `<article class="it"><div class="tx"><b>${esc(n.title || "")}</b><p>${esc(n.body || "")}</p><small>${esc(n.createdBy || "Maamulka")}</small></div><button class="chip danger" data-delete="${esc(n.id)}">Tirtir</button></article>`).join("") || '<p class="empty">Ogeysiis wali lama daabicin.</p>'}</section><div class="acts"><a class="chip" href="../dadweyne/">← Bogga dadweynaha</a><a class="chip" href="./">Maamulka</a></div></main>`;
}
A.onAuthStateChanged(auth, u => {
  user = u; profile = null; notices = [];
  if (!u) { render(); return; }
  if (!loadingProfile) {
    loadingProfile = true;
    F.onSnapshot(F.doc(db, "users", u.uid), s => { profile = s.exists() ? s.data() : null; render(); }, () => { profile = null; render(); });
    F.onSnapshot(F.collection(db, "siteNotices"), s => { notices = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)); render(); }, () => { notices = []; error = "Ogeysiisyada lama akhrin karin."; render(); });
  }
  render();
});
root.addEventListener("submit", async e => {
  if (e.target.id !== "site-notice-form") return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target)), title = String(d.title || "").trim(), body = String(d.body || "").trim();
  if (!title || !body || title.length > 100 || body.length > 2000) { error = "Hubi cinwaanka iyo fariinta."; render(); return; }
  try {
    await F.addDoc(F.collection(db, "siteNotices"), { title, body, createdBy: String(profile.name || "Maamulka").slice(0, 100), createdAt: F.serverTimestamp(), createdByUid: user.uid });
    error = "";
  } catch { error = "Ogeysiiska lama daabici karin. Hubi in Firestore rules-ka la deploy-gareeyay."; }
  render();
});
root.addEventListener("click", async e => {
  const b = e.target.closest("[data-delete]");
  if (!b || !confirm("Ma hubtaa inaad tirtirayso ogeysiiskan dadweynaha?")) return;
  try { await F.deleteDoc(F.doc(db, "siteNotices", b.dataset.delete)); error = ""; }
  catch { error = "Ogeysiiska lama tirtiri karin."; }
  render();
});
