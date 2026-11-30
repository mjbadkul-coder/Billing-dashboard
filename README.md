# Tatva Billing Book

A simple billing / invoicing tracker for a UAE professional-services firm.
Keep clients, recurring assignments, and a month-by-month invoice ledger;
raise VAT tax invoices in a fixed format and track them from **Pending → Raised → Received**.

It is a **single self-contained HTML file** — no build step, no dependencies,
no server. `billing-book.html` is the whole application.

## Run it (independent — no Claude account needed)

Use **Microsoft Edge or Google Chrome on a computer**.

1. **Open the app** — either
   - the website: `https://mjbadkul-coder.github.io/billing-dashboard/` (served by GitHub Pages
     from this repo's `main` branch), or
   - the file: put `billing-book.html` in your OneDrive folder and double-click it.
2. **Connect your database file** — the first time, the app shows *"Your data is only in this
   browser"*. Click **Create data file** and save `Billing Book Data.json` inside your OneDrive
   (or SharePoint-synced) folder. From then on every change is written into that file within a
   second, and OneDrive backs it up and syncs it.
3. **Every later visit** opens the same file automatically. After a browser restart Chrome/Edge
   may ask you to click **Reconnect** once — a browser security rule.

### Where the data is

All data — clients, assignments, invoices, compliance records, settings — is in that one
`Billing Book Data.json` file in your OneDrive. Nothing is stored on GitHub (the repo holds
only the code, and it is public) and nothing is sent to any server. The browser also keeps a
working copy so a short disconnection loses nothing.

### Sharing with a partner

Share the OneDrive/SharePoint folder with them. They open the same app link, choose
**Open existing data file**, and pick the shared file. Before every save the app checks whether
someone else saved in the meantime; if so it loads their version and lays only your own changes
on top, and it re-reads the file every 15 seconds, so you see each other's updates. Suited to a
few people taking turns, not many typing at the same moment.

### Moving data from the Claude-hosted copy

In the Claude copy: Settings → Data & backup → **Download full backup (JSON)**. Save that file in
your OneDrive folder, then in the independent app choose **Open existing data file** and pick it —
the backup format *is* the data-file format.

### Backups

The data file is already in OneDrive (which keeps version history). For an extra snapshot use
Settings → Data & backup → **Download full backup (JSON)**.

### Other browsers

Safari, Firefox and phones can't write to a file this way; there the app keeps data only in that
browser, so use it from Edge/Chrome on a computer.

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
- Storage, in order: a Claude Artifact uses its `db` capability; standalone in Edge/Chrome the
  user-chosen JSON data file is the database (File System Access API; handle kept in IndexedDB),
  with `localStorage` as a working copy; other browsers use `localStorage` only.

## License

MIT — see `LICENSE`.
