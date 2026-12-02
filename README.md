# Iskudan

Mobile-first accounting PWA for a cooperative (iskaashato): income and expenses, members grouped by family, Qaaraan/event tracking, dues reminders, role-based access, financial statements, backup and sharing. UI language: Somali. Static site (no build step) + Firebase Auth and Firestore, hosted on GitHub Pages.

## Pages

| Page | URL | Login | Purpose |
|---|---|---|---|
| Landing | `/` | no | Links to the pages below |
| Public | `/dadweyne/` | **no** | Read admin-published aggregate summaries, verify the admin-approved collection roles, and **donate** to the treasury or a published Qaaraan by an enabled wallet. No payer names, payment statuses, contact details, or individual transaction feed are published. The public can never withdraw. `noindex`. |
| Members | `/xubin/` | yes | Work page. What each person can do depends on their role (table below). |
| Admin | `/admin/` | yes, admin only | Dashboard totals, create/search/filter/export/correct/delete entries, manage/search members and accounts, assign roles and permissions, reset passwords, configure payments/SMS/public page, backup/restore, searchable audit log. |

## Roles on the members page

| Role | Main capabilities |
|---|---|
| Daawade (`viewer`) | Read cooperative reports; optionally collect or pay by wallet if the admin grants that permission. |
| Ku-darra lacagta (`adder`) | Record income; optional wallet collection/payment permissions. |
| Qabaha lacagta (`collector`) | Record member/public payments, including collection location; see member contact numbers; request member wallet payments when enabled. |
| Xoghaye (`secretary`) | Add/update members and contacts. |
| Isku-duwaha xubnaha (`membership_coordinator`) | Add/update member records and contacts, without access to finance settings or transaction editing. |
| Diiwaangeliye kharash (`expense_recorder`) | Add expense entries only; cannot create income or edit/delete entries. |
| Xiriiriye ogeysiis (`communications_officer`) | Send member-only and all-member notices; cannot publish notices to anonymous visitors. |
| Hanti-dhowre (`auditor`) | Read financial activity, audit log and payment records; no write access. |
| Lacag-qabte (`treasurer`) | Manage routine financial activity, expenses, members and contacts; no role/settings administration. |
| Maamule sare (`admin`) | Full administration, including editing/deleting entries, managing roles/settings and credentials. |
| All approved roles | Read member reports, contribution status and notices; see their own admin-confirmed role badges. |

"Optional" means the admin ticks the **Qabo lacagta / Bixi lacag wallet-kaaga** boxes for that person (Admin > Akkoonno). Wallet features also need the admin to switch payments on (Admin > Lacag). An account may have multiple roles; permissions are combined across its assigned roles, and the admin saves role, linked member, and optional permissions together. Assigned roles are marked **La xaqiijiyay** in the account and member pages. The public page lists only approved people authorized to collect funds and the collection-authorizing role labels; it never includes their phone, email, UID, or payment activity.

Collectors can record a cash contribution from a cooperative member or a public payer such as a relative; public payer name, payment category, and collection location are recorded. The public payment form offers admin-selected categories such as **Qaaraan**, **Lacag iskaashato**, **Maalgelin**, and **Tabaruc**, separately from a named project/campaign.

Members can start registration from the landing page or `/xubin/?register=1`. Admin chooses phone, email, or either as the signup method in **Admin > Dejin**. New accounts are saved as `pending`; under **Admin > Akkoonno**, the admin can filter waiting and approved accounts, open a profile to inspect its registration details and status, assign one or more roles, link an existing member record, and save to approve. Pending users cannot read cooperative records. Data and payment permissions are enforced server-side by `firestore.rules` and Cloud Functions; the UI only mirrors them. Phone numbers are stored separately and only relevant roles can read them. Approved members can read the member-by-member contribution report and both member notice channels; neither notices nor member payment status are exposed on the anonymous public page, which reads only the admin-published `pub/summary`.

Income entries require the member who paid (or an explicit public payer) and support an optional collection location. The location is stored with manual and wallet collection records, shown in transaction activity, member statements and admin CSV exports, and limited to 120 characters.

Recurring wallet deductions should not be enabled as a default signup side effect. WaafiPay's current integration requests a one-time payment and the payer confirms it with their wallet PIN; it does not store a reusable debit mandate. Automatic collection is only viable if the wallet operator offers a documented recurring-payment mandate and the member explicitly opts in to a fixed amount/frequency, can cancel it, and can see failure/receipt records. Until then, use due-date reminders plus member-initiated PIN-confirmed payments.

The admin can send member-only notices or general notices for all approved cooperative members under **Admin > Dejin**. The notification bell on the members page shows both channels and tracks unread notices per account.

## Sign-in

- **Members** (`/xubin/`): **phone number + password**. Firebase Auth stores this as a private pseudo-email (`2526…@phone.iskaashato.app`), so no SMS code is sent and it costs nothing. New accounts are `pending` until the admin approves them and links them to a member; the admin sees the phone number on the Akkoonno tab and should confirm it belongs to that person. Members can change their password under *Akoonkayga*. A forgotten password is reset by the admin (Admin > Akkoonno > Dib u deji erayga sirta; needs Functions).
- **Admin** (`/admin/`): **real e-mail + strong password** (e-mail reset works; use a mailbox only you control).
- Multi-tab safe: Firestore uses a multi-tab cache, and the service worker is network-first, so a new deploy never mixes old and new files.

## Payments (WaafiPay) and SMS

Payment secrets can't live in a static site, so a small Cloud Functions backend (`functions/`) talks to the gateways.

- **WaafiPay API** (`API_PURCHASE`): one integration for EVC Plus, eDahab, ZAAD, Sahal and other wallets (`MWALLET_ACCOUNT`), plus bank accounts such as Salaam (`MWALLET_BANKACCOUNT`). The payer gets a PIN prompt on their phone; only an approved payment is recorded as income (once, idempotent).
- The admin selects which WaafiPay wallets (EVC Plus, eDahab, ZAAD, Sahal) are enabled; the payer chooses their wallet and confirms the matching phone. Availability depends on the cooperative's WaafiPay merchant contract.
- **Premier Wallet** and **eBesa** are manual wallets: enable them in Admin > Lacag > *Wallet-yada gacanta* with the account the payer should send to. Payers submit the amount plus the Transaction ID (`manualClaim` function); the request is stored as `awaiting_verification` and becomes income only when an admin verifies it with the wallet statement and records it (Lacag-bixinnadii u dambeeyay). Their logos are uploaded like the others.
- Other providers without a configured API can be listed under *Habab gacanta lagu bixiyo*. Those instructions are shown publicly/member-side but are not auto-verified; the admin must confirm receipt and record it manually. Do not list a provider as an automatic method unless its API/merchant account is configured.
- **Collection only.** No function moves money out of the treasury; expenses stay manual entries. The public `donate` function is rate-limited (per phone and per IP), amount-capped, and only accepts published Qaaraan.
- **Credentials** are entered by the admin (Admin > Lacag), stored in the server-only `secrets` collection via the `saveSecrets` function, and are never returned to any browser.
- **Manual SMS only:** no scheduled daily job is deployed, so SMS is never sent automatically. An admin must configure and enable SMS, then confirm *Dir xusuusin hadda*; the provider may charge per message. Eligible reminders follow the chosen days (default 3 days before, on the due date, 3 and 7 days after), are not sent twice a day, and each attempt is logged. Providers: Twilio or a generic HTTPS JSON gateway (Hormuud portal API, SMS.to, ...).
- **Reports:** *Bixiyay & aan bixin* lists payers and non-payers separately, with amount owed and SMS count.

Requirements and costs: Firebase **Blaze** plan (functions need it), WaafiPay merchant account (UID, API user, API key; start in sandbox), and an SMS account if reminders are needed. SMS pricing varies by provider and route; confirm the Somalia rate with the provider before enabling manual sends.

The admin dashboard includes paid/unpaid membership summaries, overdue counts, and a member-by-member report (amount paid, remaining balance, last payment date, CSV export). SMS reminders use the same unpaid calculation.

Test backend updates with `cd functions && npm test`. Deploy the callable functions without enabling scheduled SMS with `firebase deploy --only functions:donate,functions:payRequest,functions:manualClaim,functions:resolvePayment,functions:saveSecrets,functions:resetPassword,functions:secretsStatus,functions:sendReminders --project iskudan-2026`. Deploy `functions:dailyReminders` only after explicitly deciding to enable automatic, potentially billable SMS. Enable App Check on the functions before opening public donations.

Verify before going live: the WaafiPay sandbox URL (override via *Endpoint*), that your merchant account has the bank-account method enabled, and a real USD 1 payment in production.

## Setup

1. Create a Firebase project. Enable **Authentication > Email/Password** and create a **Firestore** database.
2. Add a Web app and paste its config into `public/assets/js/config.js`.
3. Publish the rules: `firebase deploy --only firestore:rules --project iskudan-2026` (or paste `firestore.rules` into the console).
4. Sign up once on `/xubin/` (phone + password). In the Firestore console open `users/<your uid>` and set `role` to `admin`. Then open `/admin/` and sign in with the same phone number (or create a real-email user in Authentication and a matching `users/<uid>` document with `role: "admin"`).
5. Authentication > Settings > Authorized domains: ensure `iskudan-2026.web.app` is listed. Consider enabling App Check and restricting the API key to your domain.

## Deploy to Firebase Hosting

The standalone Iskudan site is hosted on the Firebase project `iskudan-2026` at [iskudan-2026.web.app](https://iskudan-2026.web.app/): `/admin/`, `/xubin/`, and `/dadweyne/`. Hosting serves the `public/` folder and is configured to deploy only to the `iskudan-2026` Firebase project. After `firebase login`, deploy frontend changes with `firebase deploy --only hosting --project iskudan-2026`. This is independent of the Forex application.

## Local development

```
cd public && python3 -m http.server 8080
```

## Layout

```
public/              static site: landing, xubin/, dadweyne/, admin/, assets, manifest, service worker
firestore.rules      security rules
firebase.json        Firebase CLI config
.github/workflows    GitHub Pages deployment
```

## Backups

Admin > Kaydin: download JSON (includes phone numbers; keep it private) or CSV, and restore from the same page.

License: MIT

## Changelog (review fixes)

**Security / privacy**
- Public page never shows who received aid (expenses show their category only); ghost campaigns are removed; donors are counted per person.
- Sign-up message no longer reveals which phone numbers are registered. CSV export neutralises spreadsheet formulas.
- Optional App Check (`appCheckSiteKey` in `config.js`, then `ENFORCE_APP_CHECK=true` for functions) plus a global hourly cap on public donations.
- Sign-out now clears all in-memory data (no stale numbers or SMS log for the next person on a shared phone).

**Money**
- A WaafiPay timeout is stored as `unknown` (not `failed`); if the income entry cannot be written the payment is `paid_unrecorded`. Admin > Lacag shows these with **Diiwaangeli / Ma helin** buttons (`resolvePayment`), so no collected money can vanish silently.
- The public summary (balance, campaign totals) is updated automatically when a payment is approved.

**Data**
- Backup restore now works for entries created by other people (rules allow admin to re-create), asks for confirmation, and validates the file.
- Renaming a member also renames them on past expense entries, so reports keep their link.
- Dates use the Somalia calendar day (UTC+3) instead of UTC.
- Anonymous summaries contain only aggregate data; member payment reports and notices are restricted to approved accounts.

**Reliability / UX**
- Clear red banner if `config.js` still has placeholders. Accounts missing a profile can finish sign-up. Offline service-worker fallback.
- SMS: empty reminder days fall back to the default; a missing due date is reported instead of silently skipping; WhatsApp reminders show the remaining amount.
- Pending users show "Weli lama ogolaan" instead of "Ogolaansho buuxa"; CSV shows public donor names.

Run all tests: `cd functions && npm install && npm test` (backend + front-end logic).

**Found by the browser tests**
- Confirmation messages ("Waa la kaydiyay ✓") vanished instantly because the snapshot re-render erased them; they now stay ~4 seconds.
- Bottom tab labels overlapped on phones and the 7th admin tab was cut off; all tabs now fit.

**Browser tests (no Firebase needed):** `tests/e2e` runs the three real pages in headless Chromium against an in-memory fake of the Firebase SDK (30 checks: sign-up/login, roles, adding income, reports, publishing, payments, backup/restore...). Run: `npm i -D playwright && npx playwright install chromium && node tests/e2e/run.cjs . LOCAL`. It does not evaluate `firestore.rules`; test those with the Firebase emulator.

## Design themes

The admin picks the look of the whole app (members, public page and admin) in **Admin > Dejin > Dising-ka app-ka**. The choice is stored as `theme` in `settings/main` and published to the public summary (`pub/summary.theme`), so everyone sees it. Themes: `teal` (default), `ocean`, `forest`, `royal`, `graphite`, `rose`. Each has a light and a dark variant (CSS variables in `public/assets/css/app.css`, `:root[data-theme="..."]`). To add a theme, add it to `THEMES` in `assets/js/common.js`, its colour in `assets/js/theme.js`, and its variables in `app.css`.

## Payment companies: one configuration each

Each payment company has its own configuration in **Admin > Lacag**:

- **WaafiPay** (one shared configuration): EVC Plus, ZAAD, Sahal (and Salaam Bank). Credentials are saved under `secrets/waafi`.
- **eDahab**, **Premier Wallet**, **eBesa** (section *1b*): a separate card for each. For every one the admin chooses:
  - **Toos (API)**: the provider's own HTTPS API. The admin pastes what the provider's API documentation says: sandbox/production URL, optional headers (JSON), a JSON body template using `{{amount}} {{phone}} {{ref}} {{desc}} {{currency}} {{merchantId}} {{apiKey}} {{apiSecret}} {{timestamp}}`, and which response field means "paid" (`okPath` equals `okValue`). Credentials are stored server-side under `secrets/p_<id>` (never returned to the browser). Implemented in `functions/gateway.js` and tested with a mock; it has **not** been tested against the real eDahab, Premier Wallet or eBesa APIs, so use the provider's sandbox first. Only synchronous request/response APIs are supported (no webhook yet).
  - **Gacan (manual)**: the payer sends money to the admin's account and enters the Transaction ID (`manualClaim`); the admin verifies it and records it.
- Provider settings (`on`, `mode`, `env`, `account`) are stored in `settings/main.pay.providers.<id>`; wallets for WaafiPay in `pay.wallets`.
- Deploy the new/changed functions with the list in the section above (includes `manualClaim`).

