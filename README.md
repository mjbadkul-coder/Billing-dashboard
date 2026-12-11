# Tatva Billing Book

A simple billing / invoicing tracker for a UAE professional-services firm.
Keep clients, recurring assignments, and a month-by-month invoice ledger;
raise VAT tax invoices in a fixed format and track them from **Pending → Raised → Received**.

It is a **single self-contained HTML file** — no build step, no dependencies,
no server. `billing-book.html` is the whole application.

## Team database (Supabase)

When `CLOUD.url` and `CLOUD.key` near the top of the script in `billing-book.html` are filled in
(the Supabase **Project URL** and **publishable / anon** key), the web version on Vercel and the
desktop app ask for a sign-in and keep everything in one shared, live Supabase database instead of
the OneDrive file. Colleagues' changes appear without reloading.

- **Tables:** `supabase/migrations/` creates `records` (every client, assignment, invoice,
  compliance item and the settings, one row each) and `team_members` (who may see the data).
  Row-level security lets only signed-in people listed in `team_members` read or change anything.
- **Adding a colleague:** in Supabase, Authentication → Users → *Add user* (email + password,
  auto-confirm), then add the same email to the `team_members` table (Table Editor).
- **Sign-ups:** turn off *Allow new users to sign up* under Authentication → Sign In / Providers, so
  accounts exist only when an admin creates them.
- **Moving data in:** sign in, then Settings → Data & backup → **Restore from backup** with a JSON
  backup from the Claude copy or the OneDrive data file.
- Never put the secret / `service_role` key in this repository — it is public.

## Run it — desktop app (recommended)

**Download:** https://github.com/mjbadkul-coder/billing-dashboard/releases/latest

- **Windows:** download `Billing-Book-win-x64-Setup.exe` and double-click it. It installs in a
  few seconds and adds *Billing Book* to the Start menu and desktop. Windows may show
  "Windows protected your PC" because the app isn't code-signed — click **More info → Run anyway**.
- **Mac:** download the `.dmg`, drag *Billing Book* into Applications; the first time,
  right-click it → **Open** (unsigned app).

That's all. On first start the app creates its database file automatically at
`OneDrive\Billing Book\Billing Book Data.json` (or in Documents if OneDrive isn't found) and
saves every change into it — no browser, no links, no Claude, no reconnecting. To update, download
and run the newest installer; your data file is never touched.

**Bringing data over from the Claude copy:** there, Settings → Data & backup → **Download full
backup (JSON)**; in the desktop app, Settings → Data & backup → **Restore from backup** and pick
that file.

The installers are built automatically by GitHub Actions (`.github/workflows/desktop.yml`) every
time the app changes on `main`; the desktop wrapper lives in `desktop/`.

## Run it in a browser (alternative)

Use **Microsoft Edge or Google Chrome on a computer**. Open `billing-book.html` (double-click it from
your OneDrive folder), click **Create data file** and save `Billing Book Data.json` in OneDrive. From
then on every change is written into that file; after a browser restart you may need to click
**Reconnect** once.

### Where the data is

All data — clients, assignments, invoices, compliance records, settings — is in that one
`Billing Book Data.json` file in your OneDrive. Nothing is stored on GitHub (the repo holds
only the code, and it is public) and nothing is sent to any server. The browser also keeps a
working copy so a short disconnection loses nothing.

### Sharing with a partner

Share the OneDrive/SharePoint folder with them. They install the desktop app, then Settings →
Data & backup → **Open another data file** (browser: **Open existing data file**) and pick the
shared file. Before every save the app checks whether
someone else saved in the meantime; if so it loads their version and lays only your own changes
on top, and it re-reads the file every 15 seconds, so you see each other's updates. Suited to a
few people taking turns, not many typing at the same moment.

### Backups

The data file is already in OneDrive (which keeps version history). For an extra snapshot use
Settings → Data & backup → **Download full backup (JSON)**.

### Other browsers and phones

Safari, Firefox and phones can't write to a file; there the app keeps data only in that browser.
Use the desktop app (or Edge/Chrome on a computer).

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

## Tech notes

- Vanilla JavaScript, no framework. All HTML/CSS/JS is inline in the one file.
- The only external resource is Google Fonts, loaded via `<link>`.
- Light/dark aware; responsive.
- Desktop app: Electron wrapper in `desktop/` (`main.js` keeps the data file path and does the
  file I/O; `preload.js` exposes only `window.desktop.{info,read,stat,write,chooseOpen,chooseSave,showInFolder}`).
  Run locally with `cd desktop && npm install && npm start`.
- Storage, in order: desktop app → its data file; a Claude Artifact uses its `db` capability; standalone in Edge/Chrome the
  user-chosen JSON data file is the database (File System Access API; handle kept in IndexedDB),
  with `localStorage` as a working copy; other browsers use `localStorage` only.

## License

MIT — see `LICENSE`.
