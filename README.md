# APRA Billing Book

A billing / invoicing and compliance tracker for a UAE professional-services firm: clients, recurring
assignments, a month-by-month invoice ledger, UAE VAT tax invoices tracked **Pending → Raised →
Received**, receivables ageing, and VAT / corporate tax / audit deadlines — shared live by the team.

## Download the apps

**Download page:** https://billing-dashboard-mu.vercel.app/download.html
(picks the right download for the device it's opened on)

| Platform | Direct link (always the newest version) |
|---|---|
| Android | [APRA-Billing-Book-Android.apk](https://github.com/mjbadkul-coder/billing-dashboard/releases/latest/download/APRA-Billing-Book-Android.apk) |
| Windows 10 / 11 | [APRA-Billing-Book-Windows-Setup.exe](https://github.com/mjbadkul-coder/billing-dashboard/releases/latest/download/APRA-Billing-Book-Windows-Setup.exe) · [.msi](https://github.com/mjbadkul-coder/billing-dashboard/releases/latest/download/APRA-Billing-Book-Windows.msi) |
| macOS 11+ (Intel + Apple silicon) | [APRA-Billing-Book-macOS.dmg](https://github.com/mjbadkul-coder/billing-dashboard/releases/latest/download/APRA-Billing-Book-macOS.dmg) |
| Google Play upload | [APRA-Billing-Book-Android.aab](https://github.com/mjbadkul-coder/billing-dashboard/releases/latest/download/APRA-Billing-Book-Android.aab) |
| iPhone / iPad, any browser | Web app: https://billing-dashboard-mu.vercel.app (Safari → Share → Add to Home Screen) |

All releases: https://github.com/mjbadkul-coder/billing-dashboard/releases

The apps aren't code-signed yet: Windows may say *Windows protected your PC* (More info → Run
anyway); on a Mac, right-click the app → Open the first time; Android asks once to allow installing
apps from the browser.

## How it fits together

```
billing-book.html          the whole app (HTML/CSS/JS, no framework, no build) — the website
  ├─ Vercel                serves it at billing-dashboard-mu.vercel.app (every push to main)
  ├─ Supabase              database, sign-in, live updates (supabase/migrations)
  └─ apps/                 native wrappers around the same file
       ├─ android/         Capacitor 9 → APK + AAB          (app id com.aprafirm.billingbook)
       ├─ src-tauri/       Tauri 2 → Windows EXE/MSI, macOS DMG
       └─ scripts/prepare-www.mjs   copies billing-book.html into apps/www for both
```

Change only `billing-book.html`: Vercel updates the website, and **.github/workflows/apps.yml**
rebuilds every app and publishes a new GitHub Release (`apps-v1.1.N`), so the download links above
always give the newest version (about 15 minutes after a push).

Inside the apps the page behaves exactly like the website, except where a browser feature doesn't
exist: exports (CSV / JSON backup) open the phone's share sheet or a Save dialog on desktop, invoice
printing uses the system print dialog (Save as PDF works there too), and "Forgot password?" sends a
link that opens the website. The OneDrive "Live master billing file" needs Chrome or Edge and is
only offered there.

## Team database (Supabase)

`CLOUD.url` / `CLOUD.key` near the top of the script in `billing-book.html` hold the Supabase
**Project URL** and **publishable** key (public by design). Every copy — website and apps — asks for
a sign-in and keeps everything in one shared, live database.

- **Tables:** `supabase/migrations/` creates `records` (every client, assignment, invoice,
  compliance item and the settings, one row each) and `team_members` (who may see the data).
  Row-level security lets only signed-in people listed in `team_members` read or change anything.
  The Supabase GitHub integration applies new migrations when they reach `main`.
- **Adding a colleague:** Supabase → Authentication → Users → *Add user* → *Create new user*
  (email + password, auto-confirm), and add the same email to `team_members`.
- **Sign-ups:** keep *Allow new users to sign up* off (Authentication → Sign In / Providers).
- **Moving data in:** Settings → Data & backup → **Restore from backup** with a JSON backup.
- Never put the secret / `service_role` key in this repository — it is public.

## Voice and Tasks

- **Tasks tab:** to-dos with who added them and when, due date, assignee, linked client, and
  mark-as-done (records who completed it and when). Names come from `team_members.name`.
- **Speak button** (bottom-right, and on the Tasks tab): say e.g. *"Add client Sehaz Pro Traders,
  contact Rakesh. Monthly accounting and VAT filing 2,500 dirhams from January. Task for Anuj:
  collect their trade licence by Friday."* The words are shown, sent to the `voice-command` Edge
  Function (`supabase/functions/`), where Claude turns them into clients / assignments / tasks.
  Everything is shown for checking and editing before **Save all**.
- Speech-to-text uses the browser's own recognition (Chrome, Edge, Safari). In the Android,
  Windows and Mac apps, and in Firefox, the box takes the keyboard's dictation instead
  (keyboard mic on Android, Windows key + H, Fn twice on a Mac).
- **Setup (one-time):** Supabase → Edge Functions → Secrets → add `ANTHROPIC_API_KEY` (from
  console.anthropic.com). Optional `ANTHROPIC_MODEL` (default `claude-haiku-5-5`).
  The function only answers signed-in team members.

## Building the apps yourself

Automatic builds need nothing on your computer. To build locally:

**Common:** Node.js 24+, then `cd apps && npm ci`.

**Android APK / AAB** — Android Studio (or JDK 21 + Android SDK):
```
cd apps
npm run android:apk      # → android/app/build/outputs/apk/release/app-release.apk
npm run android:aab      # → android/app/build/outputs/bundle/release/app-release.aab
npm run android:open     # open the project in Android Studio
```

**Windows installer** — on Windows with Rust (https://rustup.rs) and the
"Desktop development with C++" build tools: `cd apps && npm run desktop:build`
→ `src-tauri/target/release/bundle/nsis/*.exe` and `msi/*.msi`.

**macOS DMG** — on a Mac with Xcode command-line tools and Rust:
`cd apps && npm run prepare-www && npx tauri build --target universal-apple-darwin --bundles dmg`
(first `rustup target add aarch64-apple-darwin x86_64-apple-darwin`).

**Icons and splash screens** come from `apps/assets/`; after changing them run `npm run icons`.

### Permanent Android signing key (one-time setup)

Until it is set, CI signs the APK with a temporary key: it installs fine, but installing a newer
build over an older one needs an uninstall first, and Google Play won't accept the AAB. To fix it
for good, create a key once (keep the file and passwords safe — they can't be recovered):
```
keytool -genkeypair -v -keystore apra-billing-book.jks -storetype PKCS12 -alias apra-billing-book \
  -keyalg RSA -keysize 4096 -validity 10000
```
then in GitHub → Settings → Secrets and variables → Actions add `ANDROID_KEYSTORE_BASE64`
(the file, base64-encoded: `base64 -w0 apra-billing-book.jks`), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` (`apra-billing-book`) and `ANDROID_KEY_PASSWORD`.

### iPhone / iPad app (later)

Not built yet. It needs an Apple Developer account (US$99/year) and is distributed through
TestFlight or the App Store, not a download link. When ready: `cd apps && npm i -E @capacitor/ios@9.2.0
&& npx cap add ios`, then build and sign in Xcode on a Mac. Until then the web app works on iPhone/iPad.

## What it does

- **Clients** — name, contact, TRN, billing address.
- **Assignments** — recurring work per client (monthly / quarterly / annually / one-time),
  a fee, a VAT rate, and the day of month the invoice is dated.
- **Dashboard** — pick a month; see how many invoices to raise, their total, and each
  invoice's status. One click generates the month's invoices; another marks them raised
  or received (tracks dates and amount received, e.g. after WHT).
- **Invoices** — multiple line items (description / qty / rate / VAT %), advance paid,
  balance due. Print one, or print a whole month as a single multi-page PDF.
- **Compliance tracker** — per client, tick VAT (monthly / quarterly), Corporate tax and
  Annual audit, and enter the first period / financial year end to track. Due dates are
  worked out automatically: VAT on a set day of the month after the period ends (default 28,
  moved to the next working day past Saturday/Sunday and listed public holidays); corporate
  tax and audit 9 months after the financial year end. Track each as Pending → In progress →
  Filed, with filed date, FTA reference and notes. Overdue / due-soon items also show on the
  Dashboard. Rules (due day, months, holidays) live in Settings → Compliance.
- **Reports** — per calendar year: monthly pivot, by-client pivot, and receivables
  ageing (0–30 / 31–60 / 61–90 / 90+ days). Each exports to CSV (opens in Excel).
- **Settings** — four tabs: Company profile (name, address, TRN, logo),
  Invoice format (number prefix, currency, default VAT %, terms, bank details,
  T&C, footer), Compliance rules, and Data & backup (CSV export, full JSON backup / restore).

The printed invoice follows a fixed UAE **TAX INVOICE** layout; only the data is
editable, pulled from the company profile, the client record, and the invoice's
line items.

## License

MIT — see `LICENSE`.
