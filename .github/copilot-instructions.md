# Working rules for GitHub Copilot in PrintHub

The owner, Reuben, tests the running app and gives feedback. Claude designs features
and pushes them on branches. Copilot does the file and terminal work on Reuben's PC.

## The project
- Root: `printhub/`. Tools live in `tools/<group>/<tool>/`.
- Imposition tool: `tools/imposition/digital-printer/`
  - `engine/` = all maths and PDF building. Pure JavaScript, no React, no browser-only code
    except where a file says so. It will also run on the server and in WhatsApp/Telegram bots.
  - `frontend/` = React + Vite screens. They import the engine only via `@engine`.
  - `backend/` = tool-specific server code (later).
- Shared server: `server/` (Express 5 + PostgreSQL + files in `server/uploads/`). Setup: `server/README.md`.
  - Modules: `server/src/modules/<name>/<name>.service.js | .controller.js | .routes.js`.
  - Database changes: ONLY add to `server/src/schema.js` (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
  - After pulling server changes: stop and restart `npm run dev` in `server/`.
  - Never commit `server/.env` or `server/uploads/`. `npm test` in `server/` wipes TEST_DATABASE_URL only.
- Plain JavaScript (no TypeScript). Node 22.13+.

## Every task
1. `git pull` first. Claude's work arrives on branches named `claude/<feature>`.
2. In `tools/imposition/digital-printer/`: `npm install` (only if package.json changed),
   then `npm test` (all tests must pass), then `npm run dev`.
3. Tell Reuben exactly what to test and what he should see.
4. Commit with a clear message. Push. Never force-push. Never rewrite history on `main`.
5. Merge a `claude/...` branch into `main` only after Reuben says it works.

## Do
- Keep files small and in their folders. New features get new files.
- Give every text, input, select and button an explicit `color` AND `background`
  (Reuben uses dark mode; unstyled elements become invisible).
- Use plain, friendly words in the app. Tips explain *why*, and never block the user.
- If something fails, report the exact error output to Reuben (and Claude).

## Don't
- Don't rename, move or "tidy up" files, and don't reformat code you didn't change.
- Don't add or upgrade packages without asking.
- Don't change engine maths just to make a test pass. A failing test means something is wrong: report it.
- Don't commit `node_modules/`, `dist/` or `.env` files.
- Don't use AGPL libraries (e.g. MuPDF, Ghostscript) without asking: they can force the
  whole product to become open source. MIT/Apache libraries (pdf-lib, PDF.js, Konva) are fine.

## Added in Part 9 (keep these rules)
- Prices: ONE module, `tools/imposition/digital-printer/engine/core/pricing.js`. The app and the server both import it. Do not copy price maths anywhere else.
- Money: only ADD rows to `order_ledger` (see `server/src/modules/money/`). Never UPDATE or DELETE a ledger row, and never store a price or balance on the order.
- Simple / Pro: customers see Simple. Anything about sheets, margins, printers or bleed goes behind `ctx.pro` in the tool, and its tutor note id goes in `PRO_ONLY_NOTES` (`frontend/src/lib/mode.js`).
- Every tool shows `<OrderPanel>` (paper, finish, price, send / save to order). A new tool must pass it a `spec` (sheets, sides, cut, binding) and `outputs`.
- Screens change with `go(screen, tool)` in `App.jsx` so the phone's Back button works. Do not call `setScreen` directly.
- `frontend/sw.template.js` + the `offlineApp` plugin in `vite.config.js` make the offline app. `/api` must never be cached.

## Added in Part 10 (keep these rules)
- To run everything: `start-printhub.bat` in the repository root (installs, builds, starts). With no `server/.env` the server uses its built-in database (PGlite) in `server/data`. Do not install PostgreSQL unless Reuben asks. See `LOCAL-TEST.md`.
- Products: the catalogue is ONE module, `engine/core/catalogue.js`, and product prices are ONE module, `engine/core/productPrice.js`. The phone only sends WHICH product and WHAT was chosen; the server works out price, tool, settings and ready date (`server/src/modules/orders/orders.service.js`, `fromProduct`). Never trust a price, title or quantity sent with a product order.
- A choice always goes through `cleanChoice(product, raw)` before it is priced or saved.
- Customers have no password. `track_key` (in the tracking link) or phone number opens one order; the account token opens "my orders" (see Part 11). `requireStaff` must keep refusing customer tokens.
- A proof sets `orders.proof_state`. Printing while it is `sent`, and handing over an unpaid order, are refused with 409 `{ needs }` until staff confirm on purpose (`useOrderMove.jsx`). Do not remove these checks.
- "I have paid" is a row in `payment_claims`, NOT money. Only confirming it adds a ledger payment (through `addMoney`, so a code is never used twice).
- Papers for printing (job ticket, receipt) are drawn into `#print-root` with `<PrintSheet>` (`frontend/src/lib/print.jsx`).
- Every SQL statement must work on PostgreSQL AND the built-in database: `npm test` in `server/` runs on the built-in one; CI also runs it on PostgreSQL.

## Added in Part 11 (keep these rules)
- Accounts: a customer token holds `orders.account` (a random id per phone), NEVER a customer id or phone number. Do not show orders "with the same phone number" to a customer.
- First-time setup needs the setup code from the server window. Do not remove the check, and do not print the code anywhere customers can see.
- Sheets that are priced = sheets that are printed: `productPrice.js` asks the same planners as the tools (`planCards`, `planBooklet`). Never write a second "how many fit" sum.
- A product choice goes through `settleChoice(product, choice, ctx)` (it calls `cleanChoice`); `quote.choice` is the one to save.
- `base.edge`: `null` = automatic, `'full'` = colour to the edge (always bleed), `'border'` = white border (pieces share cut lines, design made smaller only when it needs to be).
- Who owes what: only through `DUE_SQL`. Agreed prices: only through `agreedPrice` + `applyAgreed`.
- `npm run reset-password` (in `server/`) is for a forgotten staff password. With the built-in database PrintHub must be stopped first.

## Added in Part 12 (keep these rules)
- The shop prints on SRA3 (320 × 450 mm) and cuts to A3. One price per big sheet: `sheetFactor` counts A3 and SRA3 as 1, A4 as 0.5. Do not scale prices by area again.
- Cutting is charged once per different artwork (`cutting.perArtwork` × `choice.designs`), whatever the quantity.
- `product.minQty`: fewer pieces cost the same as the smallest quantity. `choice.split` = how many of each name; `quantity` is always their sum.
- Lamination kinds (`priceList.laminates`) and services (`priceList.services`) are lists the shop edits. Never write 'matt' or 'gloss' into code; use `findLaminate`, `laminateChoices`, `servicesFor`, `serviceLine`. A new way of charging goes into `SERVICE_UNITS` and `serviceLine`, nowhere else.
- `base.edge = 'touch'`: colour to the edge with pieces touching. Only when `oneColourEdge` says the edge is one colour. The customer's phone checks the file and sends `choice.touch`.
- The cards tool lays out several designs (Part 13). Saving stays switched off while the number of designs in the tool differs from the order. Do not remove that check.

## Added in Part 13 (keep these rules)
- Which page is what: ONE module, `engine/core/artPages.js`. A design is `[front, back | null]` with page numbers from 0. The phone guesses (`guessPages`), the customer confirms, the order saves it in `choice.art`, and `productRecipe` turns it into `base.designs`. Never write a second rule for "page 2 is the back".
- With several designs `plan.run.kinds` lists the sheets, and the PDF holds EVERY sheet (`runIsWhole`): it is printed once. `plan.art` holds all pages; `plan.sides` is only the design on the screen.
- The customer's preview uses the same `planCards` call as the operator's tool. Keep it that way: what the customer sees is what is printed.
- Time: never use `new Date().getDay()` or `getHours()` for shop rules. Use `core/workdays.js` with the shop (`shopClock`, `readyDate`, `speedClosed`); on the server the time is `clock.now()`.
- Faster options are `priceList.speeds`, delivery is `priceList.delivery.areas`. There is no `rush`, `quote.express` or `delivery.fee` any more. Anything that reads a saved price list goes through `fullPriceList`.
- Accounts (`server/src/modules/accounts/`): PINs are stored as a hash only. Wrong tries are counted and locked in ONE SQL statement; do not split it. A PIN does not prove that the phone number is theirs, so orders made at the counter join an account only after staff confirm it.
- A location link is only accepted from real Google Maps hosts (`core/place.js`). Never open or fetch a link a customer typed.
- Only one program may open the built-in database: `server/src/lib/onlyOne.js` takes a lock BEFORE the database is opened. Two at once destroyed the data in a test. Do not remove it or open the database before it.
- Guides for Reuben: `README.md` (set up and run), `docs/HOW-IT-WORKS.md`, `docs/NEXT-STEPS.md`. When setup, steps or branches change, update them in the same PR. After merging to `main`, take the `git switch claude/customer-side` lines out of `README.md`.
