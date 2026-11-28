// In-memory fake of the Firebase SDK pieces the app uses (auth, firestore, functions).
const S = (window.__FB ??= (() => {
  const seed = window.__SEED || {};
  const s = { docs: new Map(), ls: [], users: new Map(), cur: null, authCbs: [], calls: [], n: 0 };
  for (const [p, v] of Object.entries(seed.docs || {})) s.docs.set(p, structuredClone(v));
  for (const u of seed.accounts || []) s.users.set(u.email, { ...u });
  if (seed.signedIn) s.cur = { ...seed.signedIn };
  return s;
})());
const fix = (v) => v && typeof v === "object" ? (v.__t !== undefined ? { toMillis: () => v.__t, toDate: () => new Date(v.__t) } : Array.isArray(v) ? v.map(fix) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))) : v;
const stamp = (v) => v && typeof v === "object" ? (v.__ts ? { __t: Date.now() } : Array.isArray(v) ? v.map(stamp) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stamp(x)]))) : v;
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === "object" && !Array.isArray(v) && !v.__t && a?.[k] && typeof a[k] === "object" ? merge(a[k], v) : v; return o; };
const snapOf = (ref) => ref.__doc !== undefined
  ? { id: ref.id, exists: () => S.docs.has(ref.__doc), data: () => (S.docs.has(ref.__doc) ? fix(structuredClone(S.docs.get(ref.__doc))) : undefined) }
  : { docs: [...S.docs.entries()].filter(([p]) => p.startsWith(ref.__col + "/") && !p.slice(ref.__col.length + 1).includes("/")).map(([p, v]) => ({ id: p.split("/").pop(), data: () => fix(structuredClone(v)) })) };
const notify = () => setTimeout(() => S.ls.forEach((l) => { try { l.cb(snapOf(l.ref)); } catch (e) { console.error("listener error", e); } }), 0);
const fireAuth = () => setTimeout(() => S.authCbs.forEach((cb) => cb(S.cur)), 0);
export { S, snapOf, notify, fireAuth, stamp, merge };
