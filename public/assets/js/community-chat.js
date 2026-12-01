import { auth, A, db, F } from "./firebase.js";
import { $, esc, normPhone, phoneEmail, roleKeys } from "./common.js";

const root = $("#community-app");
let currentUser = null, profile = null, profiles = [], threads = [], messages = [], mode = "group", activeThread = "", unsubMessages = null, unsubThreads = null, unsubProfiles = null, busy = false, errorText = "";
const SERVER_TIME = () => F.serverTimestamp();
const rolePending = p => !p || roleKeys(p).includes("pending") || !roleKeys(p).length;
function fmt(v) { try { const d = v?.toDate ? v.toDate() : new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("so-SO", { dateStyle:"short", timeStyle:"short" }); } catch { return ""; } }
function loginView() { return `<main><section class="card"><h1>Bulshada Iskudan</h1><p class="hint">Chat-ka waxaa isticmaali kara xubnaha Iskudan ee koontadooda la ansixiyay.</p>${errorText ? `<p class="note warn" role="alert">${esc(errorText)}</p>` : ""}<form id="community-login" class="form"><label>Taleefan ama email<input name="identity" autocomplete="username" required></label><label>Erayga sirta<input name="password" type="password" autocomplete="current-password" required></label><button class="btn">Gal</button></form><p class="hint">Akoon cusub? Iska diiwaangeli <a href="../xubin/?register=1">bogga xubnaha</a>, kadib sug oggolaanshaha maamulka.</p><a class="chip" href="../dadweyne/">← Bogga dadweynaha</a></section></main>`; }
function pendingView() { return `<main><section class="card"><h1>Oggolaansho ayaa loo baahan yahay</h1><p>Chat-ku wuxuu u furan yahay oo keliya koontooyinka xubnaha ee maamulka ansixiyay. Haddii aad dhawaan isdiiwaangelisay, sug oggolaanshaha.</p><button class="btn ghost" data-action="signout">Ka bax</button></section></main>`; }
function memberName(uid) { return profiles.find(p => p.uid === uid)?.name || (uid === currentUser?.uid ? profile?.name : "Xubin Iskudan"); }
function directory() { return profiles.filter(p => p.uid !== currentUser.uid).sort((a,b) => a.name.localeCompare(b.name)); }
function renderMessages() { return [...messages].sort((a,b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0)).slice(-100).map(m => `<article class="card" style="margin:8px 0"><b>${esc(m.senderName || "Xubin")}</b><small>${esc(fmt(m.createdAt))}</small><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.text)}</p></article>`).join("") || '<p class="empty">Weli fariin laguma qorin. Adigu bilow.</p>'; }
function threadTitle(t) { const other = (t.memberIds || []).find(id => id !== currentUser.uid); return memberName(other); }
function chatView() {
  const people = directory();
  const header = `<header class="top"><div class="in"><div><small>Bulshada Iskudan</small><b>${esc(profile?.name || "Xubin")}</b></div><button class="ico" data-action="signout" aria-label="Ka bax">Ka bax</button></div></header>`;
  const threadsHtml = threads.map(t => `<button class="card" style="width:100%;text-align:left;margin:6px 0" data-thread="${esc(t.id)}">${esc(threadTitle(t))}<small>${esc(t.lastMessage || "Farriimo gaar ah")}</small></button>`).join("") || '<p class="hint">Wadahadal gaar ah wali ma jiro. Ka dooro xubin liiska.</p>';
  return `${header}<main><p class="hint">Wada sheekaysiga kooxda iyo farriimaha gaarka ahi waa kuwo xubnaha la ansixiyay oo keliya. Ha ku wadaagin xog sir ah ama lambarrada lacag-bixinta.</p><div class="seg"><button data-mode="group" aria-pressed="${mode === "group"}">Kooxda guud</button><button data-mode="direct" aria-pressed="${mode === "direct"}">Farriin gaar ah</button></div>${mode === "direct" ? `<section class="card"><h2>Wadahadallada</h2>${threadsHtml}<h3>Bilow farriin cusub</h3>${people.map(p => `<button class="chip" style="margin:4px" data-person="${esc(p.uid)}">${esc(p.name)}</button>`).join("") || '<p class="empty">Xubnaha kale waxay ka soo muuqanayaan marka ay furaan bulshada.</p>'}</section>` : ""}<section class="card"><h2>${mode === "group" ? "Kooxda guud ee Iskudan" : esc(activeThread ? threadTitle(threads.find(t => t.id === activeThread) || {memberIds:[]}) : "Dooro qof aad la sheekaysato")}</h2><div id="community-messages" aria-live="polite">${mode === "group" || activeThread ? renderMessages() : '<p class="empty">Dooro xubin si aad u bilowdo.</p>'}</div>${mode === "group" || activeThread ? `<form id="community-send" class="form"><label>Farriinta<textarea name="text" maxlength="2000" rows="3" required placeholder="Qor farriin…"></textarea></label><button class="btn" ${busy ? "disabled" : ""}>Dir</button></form>` : ""}</section><a class="chip" href="../dadweyne/">← Bogga dadweynaha</a></main>`;
}
function render() { if (!currentUser) { root.innerHTML = loginView(); return; } if (rolePending(profile)) { root.innerHTML = pendingView(); return; } root.innerHTML = chatView(); }
function stopData() { unsubMessages?.(); unsubThreads?.(); unsubProfiles?.(); unsubMessages = unsubThreads = unsubProfiles = null; messages = []; profiles = []; threads = []; }
function startChat(u, p) {
  stopData();
  const ref = F.doc(db, "communityProfiles", u.uid);
  F.setDoc(ref, { uid: u.uid, name: String(p.name || "Xubin").slice(0, 100), updatedAt: SERVER_TIME() }, { merge: true }).catch(() => {});
  unsubProfiles = F.onSnapshot(F.collection(db, "communityProfiles"), s => { profiles = s.docs.map(d => d.data()).filter(x => x.uid && x.name); render(); }, () => { profiles = []; render(); });
  unsubThreads = F.onSnapshot(F.query(F.collection(db, "directRooms"), F.where("memberIds", "array-contains", u.uid)), s => { threads = s.docs.map(d => ({ id:d.id,...d.data() })).sort((a,b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0)); if (activeThread && !threads.some(t => t.id === activeThread)) activeThread = ""; if (mode === "direct" && activeThread) watchMessages(F.collection(db, "directRooms", activeThread, "messages")); render(); }, () => { threads = []; render(); });
  watchMessages(F.collection(db, "communityRooms", "general", "messages"));
}
function watchMessages(ref) { unsubMessages?.(); messages = []; unsubMessages = F.onSnapshot(ref, s => { messages = s.docs.map(d => ({id:d.id,...d.data()})); render(); }, () => { messages = []; render(); }); }
function directRoomId(otherUid) { return [currentUser.uid, otherUid].sort().join("__"); }
A.onAuthStateChanged(auth, u => {
  stopData(); currentUser = u; profile = null; activeThread = "";
  if (!u) { render(); return; }
  F.onSnapshot(F.doc(db, "users", u.uid), s => { profile = s.exists() ? s.data() : null; if (!rolePending(profile)) startChat(u, profile); else stopData(); render(); }, () => { profile = null; render(); });
});
root.addEventListener("click", async e => {
  const b = e.target.closest("[data-action],[data-mode],[data-person],[data-thread]"); if (!b) return;
  if (b.dataset.action === "signout") { await A.signOut(auth); return; }
  if (b.dataset.mode) { mode = b.dataset.mode; if (mode === "group") { activeThread = ""; watchMessages(F.collection(db, "communityRooms", "general", "messages")); } else { unsubMessages?.(); messages = []; if (activeThread) watchMessages(F.collection(db, "directRooms", activeThread, "messages")); } render(); }
  if (b.dataset.person) { mode = "direct"; activeThread = directRoomId(b.dataset.person); const existing = threads.find(t => t.id === activeThread); if (existing) watchMessages(F.collection(db, "directRooms", activeThread, "messages")); else { unsubMessages?.(); messages = []; } render(); }
  if (b.dataset.thread) { mode = "direct"; activeThread = b.dataset.thread; watchMessages(F.collection(db, "directRooms", activeThread, "messages")); render(); }
});
root.addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f));
  if (f.id === "community-login") {
    const raw = String(d.identity || "").trim(); let email = raw;
    if (!raw.includes("@")) { const p = normPhone(raw); if (!p) { errorText = "Geli taleefan sax ah ama email."; render(); return; } email = phoneEmail(p); }
    try { await A.signInWithEmailAndPassword(auth, email, d.password); errorText = ""; }
    catch { errorText = "Taleefanka/email-ka ama erayga sirta waa khalad."; render(); }
    return;
  }
  if (f.id !== "community-send" || busy || !profile || rolePending(profile)) return;
  const text = String(d.text || "").trim(); if (!text || text.length > 2000) return;
  busy = true; render();
  const senderName = String(profile.name || "Xubin").slice(0, 100), message = { text, senderId: currentUser.uid, senderName, createdAt: SERVER_TIME() };
  try {
    if (mode === "group") {
      await F.addDoc(F.collection(db, "communityRooms", "general", "messages"), message);
    } else {
      const other = (threads.find(t => t.id === activeThread)?.memberIds || profiles.map(p => p.uid)).find(id => id !== currentUser.uid && activeThread === directRoomId(id));
      if (!other) throw new Error("Dooro qofka aad fariinta u dirayso.");
      const threadRef = F.doc(db, "directRooms", activeThread), msgRef = F.doc(F.collection(db, "directRooms", activeThread, "messages"));
      const thread = { memberIds: [currentUser.uid, other].sort(), createdBy: currentUser.uid, createdAt: SERVER_TIME(), updatedAt: SERVER_TIME(), lastMessage: text.slice(0, 160), lastSenderId: currentUser.uid };
      const batch = F.writeBatch(db); batch.set(threadRef, thread, { merge: true }); batch.set(msgRef, message); await batch.commit();
    }
  } catch (x) { errorText = x.message || "Farriinta lama diri karin. Hubi internetka iyo oggolaanshaha."; }
  busy = false; render();
});
render();
