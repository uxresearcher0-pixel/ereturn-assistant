# e-Return Assistant (Bangladesh NBR)

A guided, one-question-at-a-time helper for preparing a Bangladesh income tax e-Return, in **English and বাংলা**, with an accessible **live preview** of the exact fields you will type into the NBR e-Return portal.

> Demo build: every value is synthetic. The assistant never asks for your NBR password or OTP, and it does not file on your behalf.

## Highlights

- **31 screens × 2 languages** (62 static pages), built from the same content as the Figma file *e-TIN › UI-V1*.
- **Live preview**: typed amounts update the portal fields and totals right away. For example, the taxable salary after the ⅓ / ৳5,00,000 exemption, the rebate estimate and gross wealth. Changes are announced politely to screen readers.
- **Branching and validation**: a revised return goes to a support route. Bank balance is required on the wealth step, with an error summary that takes focus and links to the field.
- **Private by design**: the draft is saved in this browser (`localStorage`) as you type.
- **Encrypted yearly backups (optional account)**: sign in to keep each assessment year's return in Postgres, so you can view it next year or on another device. Your figures are **encrypted in the browser** (PBKDF2-SHA256 600k → HKDF → AES-256-GCM). The server stores only ciphertext and a scrypt hash of a derived auth key, so it can't read returns or reset passwords. A one-time **recovery code** resets a forgotten password. Every save is also kept as a version (last 50 per year).
- **Design system**: shadcn-style components (Tailwind v4 + CVA), Geist + Noto Sans Bengali, and a self-hosted subset of Material Symbols Rounded. Tokens mirror the Figma variables.

## Accessibility

- Native radios and checkboxes inside `fieldset`s, labelled inputs with `aria-describedby` help and error text, and `aria-invalid`.
- Skip link, `aria-current="step"` navigation and a progress bar role. Focus moves to the question heading on each step.
- `lang` is set per route. Portal names inside the preview stay English (`lang="en"`). Bangla numerals are used in the Bangla UI.
- Tests: **axe-core (WCAG 2.2 AA + best practice)** runs on every page at desktop and mobile sizes, plus the error state and flow tests. Storybook stories are axe-tested too.

Manual check still recommended: NVDA + Firefox/Chrome on Windows (and TalkBack on Android) through one full EN and one full BN flow.

## Downloads

On the review screen, and on `/[lang]/report`:

- **Field checklist**: every NBR e-Return field with your value and status, as Word (.docx, in your language) or PDF (English).
- **Download all (.zip)**: both documents, each as Word and PDF, in one archive.
- **Full return**: your figures in the layout of NBR's IT-11GA (2023) return, with Schedule 1, Schedule 5, IT-10BB, IT-10B and attachments, as editable Word or PDF. Optional taxpayer details (name, TIN, circle and so on) are typed on the report page and stay in the browser.

Files are generated in the browser (`docx`, `jspdf`), so no figures leave the device.

## Database

Set `DATABASE_URL` (Neon via the Vercel Marketplace adds it automatically). Tables are created on first request. Without it, the app works fully offline and hides the account features.

Tables: `users` (salt, auth hash, wrapped data key, wrapped recovery key), `sessions` (hashed tokens, HttpOnly SameSite=Strict cookie), `returns` (one encrypted blob per user per assessment year, draft/submitted) and `return_versions`.

## Scripts

```bash
npm install
npm run dev               # http://localhost:3000 → /en/S01
npm run build && npm start
npm test                  # Playwright + axe over all pages (needs a build)
                          # with DATABASE_URL set, also runs the encrypted-backup tests
npm run storybook         # component explorer with the a11y panel
npm run build-storybook && npm run test:stories
```

Set `PW_CHROMIUM=/path/to/chrome` to run the tests with an existing Chromium instead of Playwright's download.

Set `BASE_URL=https://…` to run the tests against a deployed site. Each test file that signs up deletes its throwaway `…@example.com` account when it finishes, through the app's own "Delete my account" flow (which also removes its Blob files). Tests that create a retention-locked archived file are skipped on a live site, because such an account must be kept; locally they are removed straight from the database. A `[cleanup] test account not removed` warning names any account that couldn't be deleted.

## Structure

```
app/[lang]/[screen]   static route per screen and language
components/ui         Button, Badge, Alert, OptionCard, TextField, Progress, Icon
components/app        TopBar, StepNav, LivePreview, PreviewRow, ScreenView, blocks
content/screens.json  all screen copy (EN + BN), extracted from the Figma build
lib/calc.ts           field → preview mapping and tax arithmetic
lib/flow.ts           next/back/branch rules
lib/rules.ts          AY 2026–2027 tax rules (slabs, limits, rebate, minimum tax) in one place
lib/store.tsx         on-device draft storage
```

## Tax files (one per taxpayer)

Signed in, each taxpayer gets their own file: name and 12-digit TIN (plus optional NID and mobile), a return
per assessment year, and a stage (Draft → Draft ready for client → Client approved → Filed on NBR → Closed →
Archived). Filing on NBR stays manual; the app only prepares the draft, checklist and full return.

- **Per tab:** the open file is remembered per browser tab, so an agent can work on different clients in
  different tabs. The top bar always shows the open taxpayer's name and TIN.
- **Encrypted:** profiles and returns are encrypted in the browser. The server sees only stage and dates, plus
  a keyed hash of the TIN (HMAC with a key derived from the account's data key) used to block duplicate TINs.
- **No silent overwrites:** every save names the version it was based on. If another tab or device saved
  first, the save is refused (409) and the user picks "Use the saved copy" or "Keep this tab's version".
- **Archive lock:** a closed file can be archived for 2–20 fiscal years (until 30 June). Archived files are
  read-only and can't be deleted until then; neither can the account.
- **Protected deletion:** needs the password again (re-derived auth key, checked server-side) and the file's
  TIN typed again. The file is only marked; it can be restored for 30 days, then it is purged.
- **Sign-out** removes cached client drafts from the browser. Actions are written to an `audit_log` table
  (who, which file, what, when — no tax data).
- An existing draft (or an older single backup) becomes the first file automatically when you sign in.

## Import last year's return (PDF)

On the report page (and from each tax file's card), choose the return PDF printed from the NBR portal last
year (`Return-<TIN>.pdf`). It is read **in the browser** with pdf.js: never uploaded, never stored, and the
file input is cleared afterwards.

- `lib/pdf-text.ts` rebuilds visual lines from pdf.js text positions; `lib/nbr-import.ts` (pure, no network)
  matches the printed IT-11GA / IT-10B / annex layout and suggests up to 15 values: taxpayer details (name,
  NID, TIN, circle, zone, date of birth, father/husband, spouse, address, mobile, email), last year's closing
  net wealth (this year's opening figure), loan and other liability balances, employer and designation.
- Every value is a suggestion: the user ticks, edits, then applies. Values that differ from what's already
  entered are flagged and left unticked. Warnings: a TIN different from the open file's (nothing ticked),
  a return that isn't last year's, several TINs in one PDF, no text layer (a scan), not an NBR return.
- Tests use a synthetic PDF generated at test time (`tests/fixtures/synthetic-return.ts`); no real return is
  kept in the repository.

## Document folder (per tax file)

Each file has a Documents page (`/[lang]/documents`, or **Documents** on the file's card) for salary
certificates, bank statements, investment proofs, TDS certificates, last year's return, the NBR
acknowledgement and ID papers.

- Only real PDF, JPG or PNG files are accepted (checked by their first bytes, not the name). Photos are
  re-drawn on a canvas before upload, which drops hidden metadata such as GPS location, and scaled down to
  2,400 px if larger. Limit: 4 MB per file, 60 per tax file, 100 MB per account.
- Encrypted in the browser (AES-GCM with the account's data key) before upload; the file name, type and
  category are encrypted too. The server stores only ciphertext plus size and date.
- Storage: when a private Vercel Blob store is connected (`BLOB_READ_WRITE_TOKEN`), new documents go there
  (`documents.blob_key`); otherwise, and for documents uploaded before, the ciphertext stays in Postgres
  (`documents.body`). Blobs are deleted with their document, with purged files and with deleted accounts.
- View (in-page preview) and download decrypt in the browser. Deleting a document needs the password again.
  Archived files are read-only.
- A stored "Last year's return" PDF has **Import values from this return**, which hands it to the importer
  in memory.

## Client approval link

On the report page, **Client approval** creates a private link for the open file's draft
(`/[lang]/review#t=<token>&k=<key>`), valid for 14 days.

- The draft snapshot is encrypted in the browser with a random share key. The key and the token live only in
  the link's `#fragment`, which browsers never send to the server; the server stores the ciphertext and a
  SHA-256 hash of the token. The owner keeps a copy of the key (and the link) wrapped with their data key, so
  they can re-copy the link and read the taxpayer's note.
- The taxpayer sees the draft read-only (with PDF download and print), enters their name and either approves
  (with a confirmation tick) or asks for changes (note required). One answer per link; the note is encrypted
  with the share key. Approval moves the file to **Client approved**; changes move it back to **Draft**.
- Creating a new link turns off a waiting one; links can be revoked at any time and stop working for archived
  or deleted files. If the draft changes after the link was made, the agent is told to send a new one.
- Filing on the NBR portal stays manual.

Each file's details (name, TIN, NID, mobile) can be edited under **Manage → Edit details**; duplicate TINs are
refused.

## Reading certificates (OCR, point-and-pick)

On the Documents page, salary certificates, bank statements, investment proofs, TDS certificates and NBR
acknowledgements have **Read values**. Everything runs in the browser:

- A PDF with real text is read exactly with pdf.js. Scans, photos and image-only PDFs go through OCR with
  Tesseract (English + Bangla). The engine and language data are copied from `node_modules` into
  `public/ocr` at build time (`scripts/copy-ocr.mjs`, run by `prebuild`), so no third-party CDN is involved.
- `lib/ocr-suggest.ts` suggests values by keyword (English and Bangla labels, Bangla digits, Indian grouping,
  years and dates skipped). Every suggestion is shown with the line it came from; nothing is applied until the
  user ticks and applies.
- Point-and-pick: press the pick button next to a field, then click a word or number on the page image, or
  (keyboard and screen readers) choose a line from a list. If nothing can be read, the user types the values.

### AY 2026–27 filing window update (31 December 2026)

NBR's order under Income Tax Act 2023 section 334 extends the no-incentive/no-additional-tax period for individuals and Hindu undivided families to **31 January 2027 inclusive**. The regular window starts 1 October 2026; the next additional-tax window starts 1 February 2027. Sources: [NBR public notices (31 December 2026 order)](https://nbr.gov.bd/information-library/publicnotice-details/income-tax/eng) and [Finance Act 2026, enacted gazette, section 97 / substituted section 170](https://taxeszonegazipur.gov.bd/wp-content/uploads/2026/12/Finance_Act_2026.pdf#page=93).

Existing drafts that stored the former January–March option cannot distinguish January from February–March. They retain all entries, but the filing period must be selected again before relying on totals, downloading, or creating a new approval link. Other stored filing choices are unchanged. This patch adjusts the date ranges, not the wider tax engine or statutory eligibility. Previously downloaded documents/workbooks are not updated retroactively.
