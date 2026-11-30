# Tatva Billing Book

A simple billing / invoicing tracker for a UAE professional-services firm.
Keep clients, recurring assignments, and a month-by-month invoice ledger;
raise VAT tax invoices in a fixed format and track them from **Pending → Raised → Received**.

It is a **single self-contained HTML file** — no build step, no dependencies,
no server. `billing-book.html` is the whole application.

## Run it

- **Locally:** open `billing-book.html` in any modern browser (double-click it).
  Data is saved in that browser's local storage — per device, private to that machine.
- **Synced across devices:** the same code runs as a private Claude Artifact, where it
  stores data against your Claude account so it opens with the same data on phone and PC.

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
- When published as a Claude Artifact it uses the artifact `db` capability for
  cross-device persistence and `downloads` for file exports; opened as a plain
  file it falls back to `localStorage`.

## Backups

Settings → Data & backup → **Download full backup (JSON)**. Keep a copy before
big changes. Restore from the same screen.

## License

MIT — see `LICENSE`.
