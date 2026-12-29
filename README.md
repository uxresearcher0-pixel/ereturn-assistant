# e-Return Assistant (Bangladesh NBR)

A guided, one-question-at-a-time helper for preparing a Bangladesh income tax e-Return, in **English and বাংলা**, with an accessible **live preview** of the exact fields you will type into the NBR e-Return portal.

> Demo build: every value is synthetic. The assistant never asks for your NBR password or OTP, and it does not file on your behalf.

## Highlights

- **31 screens × 2 languages** (62 static pages), built from the same content as the Figma file *e-TIN › UI-V1*.
- **Live preview**: typed amounts update the portal fields and totals right away. For example, the taxable salary after the ⅓ / ৳4,50,000 exemption, the rebate estimate and gross wealth. Changes are announced politely to screen readers.
- **Branching and validation**: a revised return goes to a support route. Bank balance is required on the wealth step, with an error summary that takes focus and links to the field.
- **Private by design**: the draft is saved only in this browser (`localStorage`). There is no server, database or analytics.
- **Design system**: shadcn-style components (Tailwind v4 + CVA), Geist + Noto Sans Bengali, and a self-hosted subset of Material Symbols Rounded. Tokens mirror the Figma variables.

## Accessibility

- Native radios and checkboxes inside `fieldset`s, labelled inputs with `aria-describedby` help and error text, and `aria-invalid`.
- Skip link, `aria-current="step"` navigation and a progress bar role. Focus moves to the question heading on each step.
- `lang` is set per route. Portal names inside the preview stay English (`lang="en"`). Bangla numerals are used in the Bangla UI.
- Tests: **axe-core (WCAG 2.2 AA + best practice)** runs on every page at desktop and mobile sizes, plus the error state and flow tests. Storybook stories are axe-tested too.

Manual check still recommended: NVDA + Firefox/Chrome on Windows (and TalkBack on Android) through one full EN and one full BN flow.

## Scripts

```bash
npm install
npm run dev               # http://localhost:3000 → /en/S01
npm run build && npm start
npm test                  # Playwright + axe over all 62 pages (needs a build)
npm run storybook         # component explorer with the a11y panel
npm run build-storybook && npm run test:stories
```

Set `PW_CHROMIUM=/path/to/chrome` to run the tests with an existing Chromium instead of Playwright's download.

## Structure

```
app/[lang]/[screen]   static route per screen and language
components/ui         Button, Badge, Alert, OptionCard, TextField, Progress, Icon
components/app        TopBar, StepNav, LivePreview, PreviewRow, ScreenView, blocks
content/screens.json  all screen copy (EN + BN), extracted from the Figma build
lib/calc.ts           field → preview mapping and tax arithmetic
lib/flow.ts           next/back/branch rules
lib/store.tsx         on-device draft storage
```
