// Shared payment UI: wallet badges, phone-prefix detection, payment status box.
// Badges are neutral placeholders until the admin uploads each company's logo (Admin > Lacag > Astaamaha). Use only logos you have permission for. Prefixes are from functions/lib.js and must be confirmed with each operator.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const LOGO_DIR = ""; // e.g. "../assets/pay/"
export const WALLET_META = {
  "EVC Plus": { k: "evc", t: "EVC", c: "#0e7a4f" }, eDahab: { k: "edahab", t: "eD", c: "#c98a10" },
  ZAAD: { k: "zaad", t: "ZAAD", c: "#1f5fbf" }, Sahal: { k: "sahal", t: "Sahal", c: "#7a3fb0" }, "Premier Wallet": { k: "premier", t: "PW", c: "#a02f3c" }, eBesa: { k: "ebesa", t: "eB", c: "#d4581f" },
};
export const PREFIX = { 61: "EVC Plus", 77: "EVC Plus", 62: "eDahab", 65: "eDahab", 66: "eDahab", 63: "ZAAD", 90: "Sahal" };
export function detectWallet(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("252")) d = d.slice(3); else if (d.startsWith("0")) d = d.slice(1);
  return d.length >= 2 ? PREFIX[d.slice(0, 2)] || "" : "";
}
// A logo uploaded by the admin is stored as a small data URL (pay.logos[wallet]); only safe raster images are ever rendered.
export const safeLogo = (v) => (typeof v === "string" && v.length < 90000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{20,}$/.test(v) ? v : "");
export const payBadge = (w, logos = {}) => { const m = WALLET_META[w] || { k: "x", t: w.slice(0, 3), c: "#5a6b66" }, up = safeLogo(logos?.[w]);
  if (up) return `<img class="wl" src="${up}" alt="${esc(w)}">`;
  return LOGO_DIR ? `<img class="wl" src="${LOGO_DIR}${m.k}.svg" alt="${esc(w)}">` : `<i class="wb" style="background:${m.c}">${esc(m.t)}</i>`; };
// Admin upload: resize to a small square PNG (<= ~45 KB) so it can live in the settings document and the public summary.
export async function fileToLogo(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Isticmaal sawir PNG, JPG ama WebP.");
  if (file.size > 3e6) throw new Error("Sawirku aad buu u weyn yahay (ugu badnaan 3 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("Sawirka lama akhriyi karo.")); i.src = url; });
    for (const size of [160, 128, 96, 64]) {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const g = c.getContext("2d"), k = Math.min(size / img.width, size / img.height), w = img.width * k, h = img.height * k;
      g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const out = c.toDataURL("image/png");
      if (out.length <= 45000) return out;
    }
    throw new Error("Sawirku aad buu u adag yahay; isticmaal astaan fudud.");
  } finally { URL.revokeObjectURL(url); }
}
const tile = (w, logos, man) => `<button type="button" class="pm" role="radio" aria-checked="false" data-w="${esc(w)}">${payBadge(w, logos)}<span class="pt"><b>${esc(w)}</b><small>${man ? "Gacan · Transaction ID" : "PIN taleefankaaga"}</small></span></button>`;
// Payment-method picker (cards with logos) like global checkout screens. The <select name=walletProvider> stays in the form (visually hidden) as the source of truth.
export const payLogos = (list, logos = {}, manual = []) => {
  if (!list?.length) return "";
  const auto = list.filter((w) => !manual.includes(w)), man = list.filter((w) => manual.includes(w)), both = auto.length && man.length;
  const grp = (t, arr, m) => arr.length ? `${both ? `<div class="pmgroup">${t}</div>` : ""}<div class="pmgrid">${arr.map((w) => tile(w, logos, m)).join("")}</div>` : "";
  return `<div class="pmwrap" role="radiogroup" aria-label="Habka lacag-bixinta"><div class="pmhead">Dooro habka lacag-bixinta</div>${grp("Si degdeg ah", auto, false)}${grp("Gacan (waa la xaqiijiyaa)", man, true)}</div><p class="hint wdet" aria-live="polite"></p>`;
};
// When the phone number is typed: highlight the matching wallet and pick it in the select (the payer can still change it).
export function autoWallet(form) {
  const ph = form?.querySelector("[name=phone]"), sel = form?.querySelector("[name=walletProvider]");
  if (!ph || !sel) return;
  const w = detectWallet(ph.value), ok = w && [...sel.options].some((o) => o.value === w);
  if (ok && form.dataset.manualWallet !== "1") sel.value = w;
  form.querySelectorAll(".pm").forEach((e) => { const on = e.dataset.w === sel.value; e.classList.toggle("on", on); e.setAttribute("aria-checked", on ? "true" : "false"); });
  const h = form.querySelector(".wdet");
  if (h) h.textContent = ok && sel.value === w ? `Waxaan ku aqoonsanay ${w}. Beddel haddii aan sax ahayn.` : "";
}
// Manual wallets (Premier Wallet, eBesa): show where to send the money and ask for the Transaction ID.
export const isManualWallet = (form, w) => { try { return typeof JSON.parse(form?.dataset?.manual || "{}")[w] === "string"; } catch { return false; } };
export function applyManual(form) {
  const sel = form?.querySelector("[name=walletProvider]"), box = form?.querySelector("[data-manual-box]"), tx = form?.querySelector("[data-manual-only]");
  if (!sel || !box || !tx) return;
  let map = {}; try { map = JSON.parse(form.dataset.manual || "{}"); } catch { map = {}; }
  const acc = map[sel.value], on = typeof acc === "string";
  box.hidden = tx.hidden = !on; tx.querySelector("input").required = on;
  box.innerHTML = on ? `<div class="pst pending"><b>${esc(sel.value)}: u dir lacagta</b><span>${esc(acc)}</span><span>Kadib geli Transaction ID-ga fariinta xaqiijinta hoose. Maamuluhu wuu hubin doonaa oo lacagta wuu diiwaangelin doonaa.</span></div>` : "";
}
// Tapping a tile selects that wallet (the payer overrides auto-detection).
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".pm"); if (!b) return;
  const f = b.closest("form"), sel = f?.querySelector("[name=walletProvider]"); if (!sel) return;
  sel.value = b.dataset.w; sel.dispatchEvent(new Event("change", { bubbles: true }));
});
export function onWalletInput(e) {
  const f = e.target.form; if (!f) return;
  if (e.target.name === "phone") autoWallet(f);
  else if (e.target.name === "walletProvider") { f.dataset.manualWallet = "1"; autoWallet(f); }
  applyManual(f);
}
const ST = { pending: ["⏳", "Sugaya", "Fur taleefankaaga oo geli PIN-ka (ilaa 1 daqiiqo)…"], paid: ["✓", "La dhammaystiray", ""], failed: ["✕", "Fashilmay", ""] };
export const payStatus = (state, msg = "") => { const s = ST[state] || ST.pending;
  return `<div class="pst ${state}" role="status"><b>${s[0]} ${s[1]}</b><span>${esc(msg || s[2])}</span></div>`; };
