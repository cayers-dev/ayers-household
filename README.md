# Ayers Household

Mobile web app for the Ayers household: vehicles, travel hockey, inventory, finances, tasks, work, home maintenance and shopping. Built the same way as Ayers Aquariums.

- Front end: static files served by GitHub Pages (`index.html`, `app.js`, `styles.css`, `config.js`).
- Back end: `apps-script/*.gs`, installed in the **Ayers Household - Core** spreadsheet's Apps Script project and deployed as a web app (Execute as: Me, Who has access: Anyone; every request is checked against a verified Google sign-in).
- Data: Google Sheets in the **Ayers Household** Drive folder: one Core spreadsheet plus one spreadsheet per module (added as each module is built).

## Access

- **Users** tab: who can sign in. Ticking **Admin** gives everything in every module.
- **Permissions** tab: one row per person per module (Area Key blank) and, optionally, per area inside a module. Roles: Editor, Data Entry, Viewer, No Access. No row = No Access. Editable in the app (Admin ▸ Permissions) or on the sheet.

| Role | Can |
|---|---|
| Admin | Everything, plus users, permissions, permanent deletes, restoring deleted items |
| Editor | Add, edit, inactivate and delete any record; add dropdown values |
| Data Entry | Add records using existing dropdown values; edit or delete only their own |
| Viewer | See only |

## Apps Script files (`apps-script/`)

| File | What it does |
|---|---|
| `Api.gs` | Web app entry point (`doPost`), sign-in and sessions, permissions (`coreCan_` for modules to use), users, modules, settings, Change Log. |
| `Setup.gs` | `coreSetup()`: builds the Core tabs and the starting users, modules, areas and permissions. Safe to re-run; it only adds what's missing. |
| `Modules.gs` | Shared engine for every module: tables, add / edit / soft delete / restore / permanent delete, dropdown lists (in use = turned off instead of deleted), permission checks, Due Soon. |
| `Hockey.gs` | Travel Hockey: seasons, earnings, chore plan, weekly totals and consequences, expenses, schedule, venues. `hockeySetup()` builds its spreadsheet's tabs and fills the lists. |
| `Shopping.gs` | Shopping List: items, check off, remove checked, add several at once. `shoppingSetup()`. |
| `Tasks.gs` | Tasks: per-person and household tasks, status list, checklists, repeats, Home ▸ My tasks, tasks from other modules (Vehicles follow-ups). `tasksSetup()`. |
| `TasksGoogle.gs` | Two-way sync between a person's tasks and their Google Tasks (My Tasks): connect once, app changes sent at once, Google changes pulled on open / Sync now. Needs the Tasks API on and the client secret saved (Tasks ▸ Set up). |
| `Financial.gs` | Financial: bills and income (default amount + frequency; entries made 3 months ahead, Paid / Received automatically on autopay), reminder tasks, loans (balance, payoff estimate, shown on the vehicle), accounts (last 4 digits only), Plan / Save For (options with cost lines), the yearly month grid, statements in Drive, sending a paid bill to Travel Hockey. `financialSetup()`. |
| `Vehicles.gs` (claims) | Accident claims: accident details, steps with a checklist, other parties and witnesses, our / their insurer and adjusters (our policy fills in from the vehicle's insurance card), repair, rental, a money ledger (costs, payments, still owed to us), communication log with follow-up tasks, photos and documents (Drive ▸ Vehicles ▸ Claims). |
| `Inventory.gs` | Inventory: items with purchase, warranty (task 30 days before it ends), photos, receipts and manuals; repair / service history; insurance report (by room and category, printable); "Add from one receipt"; receipt lines ticked "Add to Inventory" (Work and Home receipts) wait in "Add from receipts". Run `inventorySetup()` once. |
| `Drinks.gs` | Drinks Tried (alcoholic drinks only): drinks, each person's own ratings (Love it … Never again, buy again, optional place tried; a new place typed while rating joins the list), want to try lists, and an AI search (Gemini) for canned / bottled versions sold in stores, 25 a day; results save as want to try or go to the Shopping List. Needs `GEMINI_API_KEY` in Script Properties. Access is one Admin-set area. Run `drinksSetup()` once. |
| `Gifts.gs` | Wishlist & Gifts: each person's own wishlist (with Hide from), claiming a wish, gifts to give (family and people outside it), budgets by person, occasion and year. Gifts and budgets are never sent to the person they're for, admins included (`gftHidden_`), and nothing goes to the Change Log; anyone who can open the spreadsheet itself sees everything. `giftsSetup()` makes the folder and spreadsheet, turns the module on and adds its areas and access. |
| `Collectibles.gs` | Collectibles: each person's collections (cards, Funko Pops, die-cast, Loungefly…) as checklists; an item is Have when it has a copy, and each copy keeps its own condition, signed, grade, storage (Inventory rooms), price, value, photo, extra to trade and List on Home insurance. The owner picks who sees each collection (Everyone, Only me, Chosen people) and who else changes it; admins see and change everything (`colHidden_`, `colCanChange_`); Hide prices keeps prices from everyone but the owner and admins. AI lookup (Gemini, the Drinks Tried key and daily limit) fills a checklist after a review step and only adds to that collection. Links: wishlist (Wishlist & Gifts), Shopping List, Home insurance summary (Insurance). `collectiblesSetup()` makes the folder, Photos folder and spreadsheet, turns the module on and adds its area and access. |
| `Home.gs` | Home Maintenance & Projects (app route `#/house`): projects with quotes (Accept sets budget and contractor), invoices and payments, DIY receipts with Tax/Shipping lines, photos; recurring maintenance with best months, tasks for the assigned person, the log; contacts. Run `homeSetup()` once. |
| `Pets.gs` | Pets: pets (details, food, weights), places, vet visits (treatments given, records, follow-ups), treatments with intervals and their log, medications and refills, reminders as tasks, Due Soon. `petsSetup()` also adds the module, its areas and access to Core. |
| `Work.gs` | Work: comp / OT time entries (OT 1.5×, comp used, July–June fiscal year) and the monthly B-2CL time sheet; work receipts with line items (category, rationale, person, tax and shipping spread) and the yearly per-person report; job applications (companies, contacts, jobs, statuses, communication log, follow-ups as tasks, files). `workSetup()` turns the module on and adds its areas and access. |
| `Vehicles.gs` | Vehicles: vehicles, features, plates, places, service visits and lines, odometer, intervals (due dates, mileage estimates), insurance policies and cards, registrations, files in Drive, Due Soon. `vehiclesSetup()`. |

Front-end files: `app.js` (core), `modules.js` (shared module screens: forms, list managers, deleted items), `hockey.js` (Travel Hockey screens), `shopping.js` (Shopping List), `vehicles.js` (Vehicles), `tasks.js` (Tasks), `financial.js` (Financial), `pets.js` (Pets), `work.js` (Work), `gifts.js` (Wishlist & Gifts), `collectibles.js` (Collectibles).

## Conventions

- **Step through records.** Any list that links to records as `#/<module>/<type>/<id>` remembers its order, and the record page shows ‹ 3 / 12 › in the top bar (plus swipe left / right and the arrow keys) to move to the next record without going back to the list. New sections get it automatically by linking their list rows that way. A screen with unsaved edits can opt out with `noStep: true` on its view.
- **Hover highlight.** Any row you can tap or click (a `.list-item` link, button or label, a row with `role="button"`, a `…-row` link) highlights on hover on a computer, from one shared rule in styles.css. New screens get it by using those elements; a new clickable row style that isn't covered is added to that rule.
- **Sortable lists.** Lists use `HH_MOD.sortList` (or `listView` with `sorts`): a "Sort by" choice plus direction above the list, remembered per list on the device. Grouping choices (category, store, person…) make sections with counts and subtotals where amounts make sense, plus a grand total. New lists should offer the sorts that fit their data (name, date, amount, a grouping field).

- **Links (Admin ▸ Links):** found automatically by `coreLinks_` in Api.gs: the Core sheet, Apps Script project, GitHub repo, the Ayers Household folder, each module's spreadsheet and folder from the Modules tab, and the sheets and folders inside those folders (two levels). A new module gets its links by having its Spreadsheet ID and Folder ID on the Modules tab; new Drive folders for a module go inside the module's folder so they appear on their own; a module whose upload folders sit elsewhere is also listed in `coreDeclaredFolders_`.

## Modules

| Key | Module | Status |
|---|---|---|
| vehicles | Vehicles | Active (spreadsheet "Ayers Household - Vehicles") |
| hockey | Travel Hockey | Active (spreadsheet "Ayers Household - Travel Hockey") |
| inventory | Inventory | Active (spreadsheet "Ayers Household - Inventory") |
| financial | Financial | Active (spreadsheet "Ayers Household - Financial"); not shared with anyone. Number lookup (card / account number → institution, person, last 4 and account suffix; matches as you type) for admins and people switched on in Permissions; runs on the device, nothing sent or logged |
| tasks | Tasks | Active (spreadsheet "Ayers Household - Tasks"); with Google Tasks sync |
| work | Work | Active (spreadsheet "Ayers Household - Work"); comp / OT is Chris only until opened to others in Permissions |
| home | Home Maintenance & Projects | Active (spreadsheet "Ayers Household - Home"; route `#/house`) |
| drinks | Drinks Tried | Active (spreadsheet "Ayers Household - Drinks Tried"); Admin sets who can see it; AI search waits for its Gemini key |
| pets | Pets | Active (spreadsheet "Ayers Household - Pets") |
| gifts | Wishlist & Gifts | Active (spreadsheet "Ayers Household - Wishlist & Gifts") |
| collectibles | Collectibles | Active after `collectiblesSetup()` is run (spreadsheet "Ayers Household - Collectibles") |
| shopping | Shopping List | Active (spreadsheet "Ayers Household - Shopping List") |

Requirements and decisions: the "Household App Set Up - with Follow-Up Questions" Google Doc.

## Planned

- Export reports (Financial month grid and others) to a file.
- Push notifications (future enhancement review): Firebase Cloud Messaging push for chosen tasks, scheduled per task, to the assigned person's devices (iPhone needs iOS 16.4+ with the app on the Home Screen).
