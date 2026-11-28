import { S, snapOf, notify, fireAuth, stamp, merge } from "https://mock.local/core.js";
export const initializeApp = (c) => ({ c });
// ---- auth
export const getAuth = () => ({ get currentUser() { return S.cur; } });
export const onAuthStateChanged = (a, cb) => { S.authCbs.push(cb); setTimeout(() => cb(S.cur), 0); return () => { S.authCbs = S.authCbs.filter((x) => x !== cb); }; };
export const signInWithEmailAndPassword = async (a, email, pw) => { const u = S.users.get(email); if (!u || u.pw !== pw) throw { code: "auth/invalid-credential" }; S.cur = { uid: u.uid, email }; fireAuth(); return { user: S.cur }; };
export const createUserWithEmailAndPassword = async (a, email, pw) => { if (S.users.has(email)) throw { code: "auth/email-already-in-use" }; if (pw.length < 6) throw { code: "auth/weak-password" }; const uid = "u" + ++S.n + "x"; S.users.set(email, { uid, email, pw }); S.cur = { uid, email }; fireAuth(); return { user: S.cur }; };
export const signOut = async () => { S.cur = null; fireAuth(); };
export const updatePassword = async (u, pw) => { S.users.get(u.email).pw = pw; };
export const reauthenticateWithCredential = async (u, c) => { if (S.users.get(u.email).pw !== c.pw) throw { code: "auth/invalid-credential" }; };
export const EmailAuthProvider = { credential: (email, pw) => ({ email, pw }) };
// ---- firestore
export const initializeFirestore = () => ({});
export const persistentLocalCache = () => ({});
export const persistentMultipleTabManager = () => ({});
export const collection = (db, name) => ({ __col: name });
export const doc = (a, ...p) => { const path = a.__col ? a.__col + "/" + p.join("/") : p.join("/"); return { __doc: path, id: path.split("/").pop() }; };
export const serverTimestamp = () => ({ __ts: true });
const put = (path, data, opt) => { window.__WRITES ??= []; window.__WRITES.push(path); const v = stamp(data); S.docs.set(path, opt?.merge && S.docs.has(path) ? merge(S.docs.get(path), v) : structuredClone(v)); };
const chk = (op, path, data) => { const e = window.__DENY?.(op, path, data, S.cur); if (e) throw { code: "permission-denied", message: "denied" }; };
export const setDoc = async (ref, data, opt) => { chk("set", ref.__doc, data); put(ref.__doc, data, opt); notify(); };
export const addDoc = async (ref, data) => { const id = "a" + ++S.n + Math.random().toString(36).slice(2, 6); chk("add", ref.__col + "/" + id, data); put(ref.__col + "/" + id, data); notify(); return { id }; };
export const deleteDoc = async (ref) => { chk("delete", ref.__doc); S.docs.delete(ref.__doc); notify(); };
export const writeBatch = () => { const ops = []; return { set: (r, d, o) => ops.push(["set", r, d, o]), update: (r, d) => ops.push(["update", r, d]), delete: (r) => ops.push(["del", r]), commit: async () => { ops.forEach(([k, r, d, o]) => chk(k, r.__doc, d)); ops.forEach(([k, r, d, o]) => { if (k === "set") put(r.__doc, d, o); else if (k === "update") put(r.__doc, d, { merge: true }); else S.docs.delete(r.__doc); }); notify(); } }; };
export const onSnapshot = (ref, cb, err) => { const l = { ref, cb, err }; S.ls.push(l); setTimeout(() => cb(snapOf(ref)), 0); return () => { S.ls = S.ls.filter((x) => x !== l); }; };
export const getDoc = async (ref) => ({ id: ref.id, exists: () => S.docs.has(ref.__doc), data: () => S.docs.get(ref.__doc) });
// ---- functions
export const getFunctions = () => ({});
export const httpsCallable = (f, name) => async (data) => { S.calls.push({ name, data }); const h = window.__FN?.[name]; if (h?.error) throw { message: h.error, code: "functions/x" }; return { data: h?.result ?? { ok: true } }; };
