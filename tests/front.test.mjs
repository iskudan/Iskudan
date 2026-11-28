// Front-end logic tests (no browser, no Firebase): node tests/front.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const js = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "assets", "js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "iska-"));
// 1. every script must at least parse as an ES module
for (const f of fs.readdirSync(js).filter((x) => x.endsWith(".js"))) {
  const copy = path.join(tmp, f.replace(/\.js$/, ".mjs"));
  fs.writeFileSync(copy, fs.readFileSync(path.join(js, f), "utf8"));
  execFileSync(process.execPath, ["--check", copy]);
}
// 2. pure modules (no Firebase imports) are loaded and exercised
for (const f of ["common", "publish", "reports"]) fs.writeFileSync(path.join(tmp, f + ".mjs"), fs.readFileSync(path.join(js, f + ".js"), "utf8").replace(/\.\/common\.js/g, "./common.mjs"));
const load = (n) => import(pathToFileURL(path.join(tmp, n + ".mjs")).href);
const { today, normPhone, unpaid, late, memIn, txForm, txRow, roleKeys, hasRole, roleNames, WALLETS, PUBLIC_PAYMENT_CATEGORIES } = await load("common");
const { buildSummary } = await load("publish");
const { reportView } = await load("reports");

const D = { cfg: { org: "Test", cur: "$", dueAmt: 20, dueDate: "2026-11-01", pStart: "", pub: { on: true, showFeed: true, showNames: true, showBalance: true, campaigns: { "Qaaraan A": { on: true, target: 100 }, Ghost: { on: true, target: 0 } } }, pay: { on: true, public: true } },
  members: [{ id: "m1", name: "Cabdi", family: "Bin A", tel: "0615123456" }, { id: "m2", name: "Hodan", family: "", tel: "" }],
  tx: [{ id: "t1", type: "in", date: "2026-10-05", party: "m1", cat: "Lacagta xubinnimada", amt: 20, ev: "" },
    { id: "t2", type: "in", date: "2026-11-02", party: "public", cat: "Deeq", amt: 15.5, ev: "Qaaraan A", donor: "Ali" },
    { id: "t3", type: "in", date: "2026-11-02", party: "public", cat: "Deeq", amt: 5, ev: "Qaaraan A", donor: "Faadumo" },
    { id: "t4", type: "out", date: "2026-11-03", party: "Cabdi", cat: "Cilaaj/Xanuun", amt: 7.25, ev: "Qaaraan A", rel: "Xubin" }],
  smslog: [], users: [], payments: [], log: [], contacts: {} };

const adminIncomeForm = txForm({ ...D, members: [], tx: [] }, "in", {}, { allowPublic: true });
assert.match(adminIncomeForm, /Dooro qofka lacagta bixiyay/);
assert.match(adminIncomeForm, /value="public"/);
assert.match(adminIncomeForm, /disabled selected/);
assert.match(adminIncomeForm, /name="location"/);
assert.match(adminIncomeForm, /name="donor"/);
assert.doesNotMatch(txForm({ ...D, members: [], tx: [] }, "out"), /name="location"/);
assert.ok(PUBLIC_PAYMENT_CATEGORIES.includes("Lacag iskaashato") && PUBLIC_PAYMENT_CATEGORIES.includes("Tabaruc"));
assert.deepEqual(roleKeys({ role: " TREASURER\n" }), ["treasurer"]);
assert.deepEqual(roleKeys({ role: "treasurer", roles: ["treasurer", "collector"] }), ["treasurer", "collector"]);
assert.equal(hasRole({ roles: ["treasurer", "collector"] }, "collector"), true);
assert.equal(hasRole({ role: "admin", roles: ["viewer"] }, "admin"), false);
assert.deepEqual(roleNames({ roles: ["treasurer", "collector"] }), ["Lacag-qabte", "Qabaha lacagta"]);
assert.deepEqual(roleNames({ roles: ["membership_coordinator", "expense_recorder", "communications_officer"] }), ["Isku-duwaha xubnaha", "Diiwaangeliye kharash", "Xiriiriye ogeysiis"]);
assert.match(txRow(D, { type: "in", party: "m1", cat: "Xubin", date: "2026-11-27", amt: 5, location: "<x>" }), /&lt;x&gt;/);
// date is the Somali calendar day, not UTC
assert.equal(today(), new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Mogadishu" }));
// public summary: no ghost campaign, donors counted individually, aid recipients never published
const S = buildSummary(D);
assert.deepEqual(S.campaigns.map((c) => c.name), ["Qaaraan A"]);
assert.equal(S.campaigns[0].donors, 2);
assert.equal(S.showMemberCount, false);
assert.equal(S.members, null);
assert.deepEqual(S.pay.wallets, WALLETS);
assert.ok(S.pay.categories.includes("Lacag iskaashato"));
const categoriesFallback = buildSummary({ ...D, cfg: { ...D.cfg, pay: { ...D.cfg.pay, categories: [] } } });
assert.ok(categoriesFallback.pay.categories.includes("Qaaraan") && categoriesFallback.pay.categories.includes("Lacag iskaashato"));
assert.ok(!("feed" in S), "individual activity feed was exposed publicly");
assert.ok(!JSON.stringify(S).includes("Cabdi") && !JSON.stringify(S).includes("Hodan"), "member names leaked to public summary");
const verified = buildSummary({ ...D, users: [
  { id: "c1", name: "Amina", roles: ["collector", "secretary"], phone: "252611111111" },
  { id: "p1", name: "Pending", roles: ["pending", "collector"] },
  { id: "e1", name: "Expense", roles: ["expense_recorder"] },
  { id: "v1", name: "Hodan", roles: ["viewer"], perms: { collect: true } },
  { id: "a1", name: "Ahmed", roles: ["adder"] },
  { id: "n1", name: "", roles: ["treasurer"] },
] });
assert.deepEqual(verified.verifiedCollectors, [
  { name: "Amina", roles: ["Qabaha lacagta"] },
  { name: "Hodan", roles: ["Daawade"] },
]);
assert.ok(!JSON.stringify(verified.verifiedCollectors).includes("252611111111"), "collector phone leaked to public summary");
assert.equal(buildSummary({ ...D, cfg: { ...D.cfg, pub: { on: false } } }).on, false);
// all report kinds render
for (const k of ["g", "b", "x", "d", "h", "u", "q"]) assert.ok(reportView(D, { k, a: "", b: "", m: "" }).includes("<table") || k === "x");
// dues + phones
assert.deepEqual(unpaid(D).map((m) => m.name), ["Hodan"]); assert.equal(late(D), true); assert.equal(memIn(D, "m1"), 20);
assert.equal(normPhone("061 5123456"), "252615123456"); assert.equal(normPhone("12345"), null);
fs.rmSync(tmp, { recursive: true, force: true });
console.log("front-end tests passed");
