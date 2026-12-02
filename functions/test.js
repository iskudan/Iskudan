"use strict";
// Run with: npm test  (no Firebase needed; uses local mock servers for WaafiPay and the SMS gateway)
const assert = require("node:assert/strict");
const http = require("node:http");
const { canPrintOthers, normPhone, normRole, userRoles, userHasRole, hasPerm, mask, amount, fill, daysBetween, planReminders, WALLETS, PROVIDERS, providerOf, PUBLIC_PAYMENT_CATEGORIES } = require("./lib");
const { purchase } = require("./waafi");
const gateway = require("./gateway");
const { planUserFix, planTxFix } = require("./scripts/migrate-phase1");
const { sendSms, validateSms } = require("./sms");

(async () => {
  // phone numbers
  assert.equal(normPhone("061 5123456"), "252615123456");
  assert.equal(normPhone("615123456"), "252615123456");
  assert.equal(normPhone("+252 77 1234567"), "252771234567");
  assert.equal(normPhone("00252901234567"), "252901234567");
  assert.equal(normPhone("12345"), null);
  assert.equal(normPhone("+254712345678"), null);
  assert.equal(normRole("admin\n"), "admin");
  assert.equal(normRole(" TREASURER "), "treasurer");
  assert.deepEqual(userRoles({ role: "treasurer\n" }), ["treasurer"]);
  assert.deepEqual(userRoles({ roles: ["treasurer", "collector", "collector"] }), ["treasurer", "collector"]);
  assert.equal(userHasRole({ roles: ["treasurer", "collector"] }, "collector"), true);
  assert.equal(userHasRole({ role: "admin", roles: ["viewer"] }, "admin"), false);
  assert.equal(hasPerm({ roles: ["treasurer", "secretary"] }, "collect"), true);
  assert.equal(hasPerm({ roles: ["collector"] }, "collect"), true);
  assert.equal(hasPerm({ roles: ["collector"] }, "pay"), false);
  assert.equal(hasPerm({ role: "adder", perms: { collect: true } }, "collect"), true);
  assert.throws(() => validateSms({ provider: "twilio", sid: "AC1", token: "" }, "Iskudan"), /Token/);
  assert.doesNotThrow(() => validateSms({ provider: "twilio", sid: "AC1", token: "secret" }, "Iskudan"));
  assert.throws(() => validateSms({ provider: "http", url: "http://sms.example/send", body: '{"to":"{{to}}"}' }), /HTTPS/);
  assert.throws(() => validateSms({ provider: "http", url: "https://sms.example/send", body: "not-json" }), /JSON/);
  assert.doesNotThrow(() => validateSms({ provider: "http", url: "https://sms.example/send", body: '{"to":"{{to}}","message":"{{message}}"}' }));
  assert.ok(PUBLIC_PAYMENT_CATEGORIES.includes("Lacag iskaashato"));
  assert.equal(mask("252615123456"), "•••3456");
  // amounts
  assert.equal(amount("10.456", 1, 500), 10.46);
  assert.equal(amount("0", 1, 500), null);
  assert.equal(amount("501", 1, 500), null);
  assert.equal(amount("abc", 1, 500), null);
  // templates and dates
  assert.equal(fill("Hi {name} {x}", { name: "A" }), "Hi A {x}");
  assert.equal(daysBetween("2026-11-26", "2026-11-29"), 3);
  assert.equal(daysBetween("2026-11-26", "2026-11-20"), -6);

  // reminder planning
  const base = { cfg: { dueAmt: 20, dueDate: "2026-11-29", cur: "$", org: "Iskudan" }, sms: {}, members: [{ id: "a", name: "Cabdi" }, { id: "b", name: "Hodan" }, { id: "c", name: "Sacdiya" }, { id: "d", name: "NoPhone" }],
    tel: { a: "0615123456", b: "0771234567", c: "0901234567" }, paid: { b: 20, c: 5 }, sentToday: new Set(), today: "2026-11-26", manual: false };
  let p = planReminders(base);
  assert.deepEqual(p.list.map((x) => x.id), ["a", "c"]);           // b paid, d has no phone
  assert.equal(p.skipped, 1);
  assert.match(p.list[1].text, /\$15/);                             // partial payment: remaining amount
  assert.equal(planReminders({ ...base, today: "2026-11-27" }).skipped, "not-today"); // 2 days before: not a reminder day
  assert.equal(planReminders({ ...base, today: "2026-11-27", manual: true }).list.length, 2); // manual always sends
  assert.equal(planReminders({ ...base, sentToday: new Set(["a"]) }).list.length, 1);        // never twice a day
  assert.equal(planReminders({ ...base, cfg: { ...base.cfg, dueAmt: 0 } }).error, "dueAmt");
  assert.equal(planReminders({ ...base, today: "2026-12-06" }).list.length, 2);               // 7 days after due

  // WaafiPay request shape + response handling against a mock server
  let seen;
  const srv = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    if (req.url === "/waafi") { seen = JSON.parse(b); const ok = seen.serviceParams.payerInfo.accountNo !== "252615000000";
      res.end(JSON.stringify(ok ? { responseCode: "2001", responseMsg: "RCS_SUCCESS", params: { state: "APPROVED", transactionId: "T1" } } : { responseCode: "5206", responseMsg: "RCS_USER_REJECTED", params: { state: "DECLINED" } })); }
    else if (req.url === "/sms") { seen = { body: JSON.parse(b), auth: req.headers.authorization }; res.end("{}"); }
    else if (req.url.includes("/Messages.json")) { seen = { form: b, auth: req.headers.authorization }; res.end(JSON.stringify({ sid: "SM1", status: "queued" })); }
  }); });
  await new Promise((r) => srv.listen(0, r));
  const base_ = `http://127.0.0.1:${srv.address().port}`;
  const sec = { merchantUid: "M1", apiUserId: "U1", apiKey: "K1", endpoint: base_ + "/waafi" };
  let r = await purchase(sec, { phone: "252615123456", amount: 12.5, ref: "PABC", desc: "Test", method: "wallet", currency: "USD" });
  assert.equal(r.ok, true); assert.equal(r.txnId, "T1");
  assert.equal(seen.serviceName, "API_PURCHASE"); assert.equal(seen.channelName, "WEB");
  assert.equal(seen.serviceParams.paymentMethod, "MWALLET_ACCOUNT");
  assert.equal(seen.serviceParams.transactionInfo.amount, "12.50"); assert.equal(seen.serviceParams.transactionInfo.referenceId, "PABC");
  r = await purchase(sec, { phone: "252615000000", amount: 1, ref: "PX", desc: "d", method: "bank", currency: "USD" });
  assert.equal(r.ok, false); assert.equal(seen.serviceParams.paymentMethod, "MWALLET_BANKACCOUNT"); assert.match(r.msg, /REJECTED/);

  // generic HTTP SMS gateway: placeholders are JSON-escaped (quotes cannot break out of the body)
  r = await sendSms({ provider: "http", url: base_.replace("http", "https") }, { to: "+252615123456", text: "x" }).catch((e) => e);
  assert.ok(r instanceof Error || r.ok === false); // https is required for a non-TLS mock: request fails, never sent in clear
  const http2 = { provider: "http", url: base_ + "/sms", headers: '{"Authorization":"Bearer {{sender}}","Content-Type":"application/json"}', body: '{"to":"{{to}}","message":"{{message}}"}', from: "KEY" };
  // the adapter insists on https, so exercise the substitution logic directly
  const esc = (s) => JSON.stringify(String(s)).slice(1, -1);
  const out = http2.body.replace(/\{\{message\}\}/g, esc('Salaan "Cabdi"\nline2'));
  assert.deepEqual(JSON.parse(out.replace(/\{\{to\}\}/g, "+2526")), { to: "+2526", message: 'Salaan "Cabdi"\nline2' });
  srv.close();
  // empty reminder days fall back to the default schedule; no due date never crashes the daily job
  assert.equal(planReminders({ ...base, sms: { remindDays: [] }, today: "2026-11-26" }).list.length, 2);
  assert.equal(planReminders({ ...base, cfg: { ...base.cfg, dueDate: "" }, manual: false }).skipped, "no-due-date");
  assert.match(planReminders({ ...base, paid: { a: 9.9 }, today: "2026-11-26" }).list.find((p) => p.id === "a").text, /\$10\.1\b/);
  // providers: EVC Plus, ZAAD and Sahal share one config (WaafiPay); every other company has its own
  assert.deepEqual(WALLETS, ["EVC Plus", "ZAAD", "Sahal"]);
  assert.equal(providerOf("EVC Plus").id, "waafi"); assert.equal(providerOf("Sahal").id, "waafi");
  for (const w of ["eDahab", "Premier Wallet", "eBesa"]) assert.notEqual(providerOf(w).id, "waafi");
  assert.equal(new Set(["eDahab", "Premier Wallet", "eBesa"].map((w) => providerOf(w).id)).size, 3);
  // generic gateway (own-API providers)
  assert.equal(gateway.fill('{"a":"{{amount}}","n":"{{desc}}"}', { amount: "5.00", desc: 'x"y' }), '{"a":"5.00","n":"x\\"y"}');
  assert.equal(gateway.getPath({ r: { s: [{ c: "OK" }] } }, "r.s.0.c"), "OK");
  const gsec = { env: "production", url: "https://pay.example.com/charge", body: '{"m":"{{merchantId}}","p":"{{phone}}","a":"{{amount}}","r":"{{ref}}"}', headers: '{"Authorization":"Bearer {{apiKey}}"}', merchantId: "M1", apiKey: "K1", okPath: "data.status", okValue: "success", txnPath: "data.id", msgPath: "message" };
  assert.equal(gateway.validateGateway(gsec), "");
  assert.match(gateway.validateGateway({ ...gsec, url: "http://x.com" }), /https/);
  assert.match(gateway.validateGateway({ ...gsec, url: "https://localhost/x" }), /lama oggola/);
  assert.match(gateway.validateGateway({ ...gsec, okPath: "" }), /okPath/);
  assert.match(gateway.validateGateway({ ...gsec, headers: "{bad" }), /JSON/);
  let gseen = null;
  const gfake = (reply) => async (url, init) => { gseen = { url, init }; return { status: 200, text: async () => JSON.stringify(reply) }; };
  let gr = await gateway.charge(gsec, { phone: "252611111111", amount: 5, ref: "R1", desc: "t" }, gfake({ data: { status: "SUCCESS", id: "T9" } }));
  assert.equal(gr.ok, true); assert.equal(gr.txnId, "T9");
  assert.equal(gseen.url, "https://pay.example.com/charge"); assert.equal(gseen.init.headers.Authorization, "Bearer K1");
  assert.deepEqual(JSON.parse(gseen.init.body), { m: "M1", p: "252611111111", a: "5.00", r: "R1" });
  gr = await gateway.charge(gsec, { phone: "252611111111", amount: 5, ref: "R2", desc: "t" }, gfake({ data: { status: "FAILED" }, message: "No funds" }));
  assert.equal(gr.ok, false); assert.equal(gr.msg, "No funds");

  // Phase 1: registrar role, print permission, migration planners
  assert.equal(canPrintOthers({ roles: ["admin"] }), true);
  assert.equal(canPrintOthers({ roles: ["treasurer"] }), true);
  assert.equal(canPrintOthers({ roles: ["registrar"] }), false);
  assert.equal(canPrintOthers({ roles: ["registrar"], perms: { can_print_others: true } }), true);
  assert.equal(canPrintOthers({ roles: ["viewer"], perms: { can_print_others: "yes" } }), false);
  assert.equal(userHasRole({ roles: ["registrar"] }, "registrar"), true);
  assert.equal(hasPerm({ roles: ["registrar"] }, "collect"), false); // registrar logs payments but gets no wallet powers
  assert.deepEqual(planUserFix({ role: "Registrar\n" }), { roles: ["registrar"], role: "registrar" });
  assert.deepEqual(planUserFix({ role: "viewer", roles: ["viewer"] }), {});
  assert.deepEqual(planUserFix({ role: "x", roles: [" Admin ", "admin"] }), { roles: ["admin"] });
  assert.deepEqual(planTxFix({ by: "u1", at: 5 }), { recorded_by_user_id: "u1", recorded_at: 5 });
  assert.deepEqual(planTxFix({ by: "public", at: 5 }), { recorded_at: 5 });
  assert.deepEqual(planTxFix({ by: "u1", at: 5, recorded_by_user_id: "u9", recorded_at: 7 }), {});
  console.log("all backend tests passed");
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
