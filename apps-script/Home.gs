// =========================================================
// AYERS HOUSEHOLD - HOME MAINTENANCE & PROJECTS MODULE
// =========================================================
// Data lives in the "Ayers Household - Home Maintenance & Projects" spreadsheet (Home folder).
//
// Areas (set per person on Permissions):
//   projects     projects, their photos, quotes, invoices and payments, and DIY receipts
//   maintenance  recurring jobs (every N days / weeks / months / years, optionally in set months)
//                and the log of when they were done
//   contacts     contractors and companies (the module's own list)
//
// Accepting a quote makes it the project's budget and contractor and declines the others.
// An invoice's total = subtotal + tax + shipping; it is Open, Partly paid or Paid from its payments.
// A project's actual cost = payments on its invoices + its DIY receipts.
// A maintenance job's next due date = the last time it was done + its interval (moved to the next
// of its "best months" when it has them). Assigned jobs become a task for that person a few days
// before (ticking it logs the job as done today) and show on Home ▸ Due Soon, with open invoices.
// DIY receipt lines ticked "Add to Inventory" wait in Inventory's "Add from receipts" list.
// Files go to the Home Maintenance & Projects folder in Drive (Quotes, Invoices, Receipts, Photos,
// Maintenance), named like "PRJ-3 Kitchen remodel – Quote – 2026-11-30".
// Run homeSetup() once from the script editor.
// =========================================================

const HOME_SPREADSHEET_ID = "1e5oRK2l-lmx56tQK3tT7Kzn6y7-4Yq3OWXGhAmp4BiE";
const HOME_FOLDER_ID = "11qzJouU4gxRZFfOLdlkBeDjgG5j07bq3";
const HOME_FOLDERS = {
   quotes:   { id: "1OCtcgdL5NHb4_31JH2uDz-NPrMXJmjMy", label: "Quote" },
   invoices: { id: "1Y71qvhCZgkkpEPdfggM7MwhUgy0HyU0o", label: "Invoice" },
   receipts: { id: "1Bgp9xczQhpWnexrN4bMZomaOh0pXCxFD", label: "Receipt" },
   photos:   { id: "1vo8UluQ2W9ApFFQlcrIVKiwTzHKGpWKP", label: row => row["Kind"] === "Document" ? "Document" : (row["Kind"] || "Progress") + " photo" },
   mlog:     { id: "1p0UlontDqONaG4BlWlj75oNua3Vl3HTL", label: "Maintenance" }
};
const HOME_UNITS = ["Days", "Weeks", "Months", "Years"];
const HOME_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HOME_DONE = ["Done", "Cancelled"];

function homeDef_() {
   const lineFields = [
      { name: "Kind", type: "choice", options: ["Item", "Tax", "Shipping"], required: true, default: "Item" },
      { name: "Item", type: "text" },
      { name: "Quantity", type: "number" },
      { name: "Price", type: "money" },
      { name: "Amount", type: "money", readOnly: true },
      { name: "Add To Inventory", label: "Add to Inventory", type: "bool" },
      { name: "Sort", type: "number" }
   ];
   return {
      key: "home",
      name: "Home Maintenance & Projects",
      areas: ["projects", "maintenance", "contacts"],
      tables: {
         projects: { tab: "Projects", label: "Projects", id: "Project ID", prefix: "PRJ-", kind: "record", area: "projects",
            title: r => r["Name"],
            fields: [
               { name: "Name", label: "Project", type: "text", required: true },
               { name: "Room", label: "Area / room", type: "list", list: "Area" },
               { name: "Description", type: "longtext" },
               { name: "Status", type: "list", list: "Project Status", required: true, default: "Idea" },
               { name: "Start Date", type: "date" },
               { name: "End Date", type: "date" },
               { name: "Contact ID", label: "Contractor", type: "ref", ref: "contacts" },
               { name: "Budget", type: "money", hint: "Accepting a quote sets this" },
               { name: "Notes", type: "longtext" }
            ] },
         photos: { tab: "Project Photos", label: "Project Photos & Documents", id: "Photo ID", prefix: "PPH-", kind: "record", area: "projects",
            title: r => (r["Kind"] || "Photo") + " · " + vehNiceDate_(homeIso_(r["Date"])),
            fields: [
               { name: "Project ID", label: "Project", type: "ref", ref: "projects", required: true },
               { name: "Kind", type: "choice", options: ["Before", "Progress", "After", "Document"], required: true, default: "Progress" },
               { name: "Date", type: "date", required: true },
               { name: "File", label: "Photo or file", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         quotes: { tab: "Quotes", label: "Quotes", id: "Quote ID", prefix: "QTE-", kind: "record", area: "projects",
            title: (r, def) => homeContactName_(def, r["Contact ID"]) + " · $" + (Number(r["Amount"]) || 0).toLocaleString("en-US"),
            fields: [
               { name: "Project ID", label: "Project", type: "ref", ref: "projects", required: true },
               { name: "Contact ID", label: "Contractor", type: "ref", ref: "contacts", required: true },
               { name: "Date", type: "date", required: true },
               { name: "Amount", type: "money", required: true },
               { name: "Valid Until", type: "date" },
               { name: "Includes", label: "What's included", type: "longtext" },
               { name: "Status", type: "choice", options: ["Pending", "Accepted", "Declined"], required: true, default: "Pending" },
               { name: "File", label: "Quote (photo or PDF)", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         invoices: { tab: "Invoices", label: "Invoices", id: "Invoice ID", prefix: "INV-", kind: "record", area: "projects",
            title: (r, def) => [homeContactName_(def, r["Contact ID"]), r["Invoice Number"] ? "#" + r["Invoice Number"] : ""].filter(Boolean).join(" ") || "Invoice",
            fields: [
               { name: "Project ID", label: "Project", type: "ref", ref: "projects", required: true },
               { name: "Contact ID", label: "From", type: "ref", ref: "contacts" },
               { name: "Invoice Number", label: "Invoice #", type: "text", asText: true },
               { name: "Date", type: "date", required: true },
               { name: "Due Date", type: "date" },
               { name: "Subtotal", type: "money", required: true },
               { name: "Tax", type: "money" },
               { name: "Shipping", type: "money" },
               { name: "Total", type: "money", readOnly: true },
               { name: "File", label: "Invoice (photo or PDF)", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         payments: { tab: "Payments", label: "Payments", id: "Payment ID", prefix: "HPY-", kind: "record", area: "projects",
            title: r => (r["Kind"] || "Payment") + " · $" + (Number(r["Amount"]) || 0).toLocaleString("en-US"),
            fields: [
               { name: "Invoice ID", label: "Invoice", type: "ref", ref: "invoices", required: true },
               { name: "Date", type: "date", required: true },
               { name: "Amount", type: "money", required: true },
               { name: "Kind", type: "choice", options: ["Deposit", "Progress", "Final", "Other"], addTo: "Payment Kind", required: true, default: "Progress" },
               { name: "Paid From", type: "text" },
               { name: "Confirmation", label: "Confirmation #", type: "text", asText: true },
               { name: "Notes", type: "text" }
            ] },
         receipts: { tab: "Receipts", label: "DIY Receipts", id: "Receipt ID", prefix: "HRC-", kind: "record", area: "projects",
            title: r => [r["Store"], vehNiceDate_(homeIso_(r["Date"]))].filter(Boolean).join(" · "),
            fields: [
               { name: "Project ID", label: "Project", type: "ref", ref: "projects" },
               { name: "Maintenance ID", label: "Maintenance job", type: "ref", ref: "maint" },
               { name: "Date", type: "date", required: true },
               { name: "Store", type: "list", list: "Store", required: true },
               { name: "Paid From", type: "text" },
               { name: "Subtotal", type: "money", readOnly: true },
               { name: "Tax", type: "money", readOnly: true },
               { name: "Shipping", type: "money", readOnly: true },
               { name: "Total", type: "money", readOnly: true },
               { name: "Receipt", label: "Receipt photo or PDF", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         rlines: { tab: "Receipt Lines", label: "Receipt Lines", id: "Line ID", prefix: "HRL-", kind: "record", area: "projects", hardDelete: true,
            title: r => r["Kind"] === "Item" ? r["Item"] : r["Kind"],
            fields: [{ name: "Receipt ID", label: "Receipt", type: "ref", ref: "receipts", required: true }].concat(lineFields) },
         contacts: { tab: "Contacts", label: "Contacts", id: "Contact ID", prefix: "CNT-", kind: "record", area: "contacts", addNew: true,
            title: r => r["Name"],
            fields: [
               { name: "Name", label: "Company / name", type: "text", required: true },
               { name: "Contact Person", type: "text" },
               { name: "Trade", type: "list", list: "Trade" },
               { name: "Phone", type: "phone" },
               { name: "Email", type: "text" },
               { name: "Website", type: "url" },
               { name: "License Number", label: "License #", type: "text", asText: true },
               { name: "Insured", type: "bool" },
               { name: "Rating", type: "choice", options: ["5", "4", "3", "2", "1"] },
               { name: "Notes", type: "longtext" }
            ] },
         maint: { tab: "Maintenance", label: "Maintenance", id: "Maintenance ID", prefix: "MNT-", kind: "record", area: "maintenance",
            unique: ["Job"], title: r => r["Job"],
            fields: [
               { name: "Job", type: "text", required: true },
               { name: "Room", label: "Area / room", type: "list", list: "Area" },
               { name: "Every", type: "number", required: true },
               { name: "Unit", type: "choice", options: HOME_UNITS, required: true, default: "Months" },
               { name: "Months", label: "Best months", type: "text", asText: true, hint: "Seasonal jobs, e.g. Oct, Nov. The next due date moves to the next of these." },
               { name: "Assigned To", type: "user", hint: "Gets a task before it's due" },
               { name: "Remind Days", label: "Remind days before", type: "number", default: 7 },
               { name: "Last Done", type: "date", hint: "Only if it isn't in the log yet" },
               { name: "Item ID", label: "Inventory item", type: "text", hint: "e.g. the furnace, for its filter size" },
               { name: "How To", type: "longtext" },
               { name: "Parts", label: "Parts / supplies", type: "text" },
               { name: "Active", label: "Still done", type: "bool", default: true },
               { name: "Notes", type: "text" }
            ] },
         mlog: { tab: "Maintenance Log", label: "Maintenance Log", id: "Log ID", prefix: "MLG-", kind: "record", area: "maintenance",
            title: (r, def) => homeJobName_(def, r["Maintenance ID"]) + " · " + vehNiceDate_(homeIso_(r["Date"])),
            fields: [
               { name: "Maintenance ID", label: "Job", type: "ref", ref: "maint", required: true },
               { name: "Date", type: "date", required: true },
               { name: "Done By", type: "user" },
               { name: "Cost", type: "money" },
               { name: "Contact ID", label: "Done by (company)", type: "ref", ref: "contacts" },
               { name: "File", label: "Photo / invoice", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "projects",
            listAreas: { "Trade": "contacts" },
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Area", "Project Status", "Trade", "Store"],
      orderedLists: ["Project Status"],   // step order (Idea … Cancelled); other dropdowns are ABC
      beforeSave: homeBeforeSave_,
      afterSave: homeAfterSave_,
      afterDelete: homeAfterDelete_,
      home: homeHome_,
      actions: {
         load:        { fn: homeLoad_ },
         file:        { fn: (req, user) => modServeFile_(homeDef_(), req, user) },
         upload:      { fn: homeUpload_, write: true },
         fileName:    { fn: homeFileName_ },
         clearFile:   { fn: (req, user) => modClearFileOf_(homeDef_(), req, user), write: true },
         acceptQuote: { fn: homeAcceptQuote_, write: true },
         saveReceipt: { fn: homeSaveReceipt_, write: true },
         done:        { fn: homeDone_, write: true }
      }
   };
}

// ------------------------------------------------------------
// Names, dates, due dates
// ------------------------------------------------------------
const homeIso_ = v => vehIso_(v);
const homeRound_ = n => Math.round((Number(n) || 0) * 100) / 100;
function homeContactName_(def, id) { const r = vehFind_(def, "contacts", id); return r ? r["Name"] : id || ""; }
function homeJobName_(def, id) { const r = vehFind_(def, "maint", id); return r ? r["Job"] : id || ""; }
function homeProjectName_(def, id) { const r = vehFind_(def, "projects", id); return r ? r["Name"] : id || ""; }
function homeAdd_(iso, n, unit) {
   n = Math.max(1, Math.round(Number(n) || 1));
   if (unit === "Days") return vehAddDays_(iso, n);
   if (unit === "Weeks") return vehAddDays_(iso, 7 * n);
   if (unit === "Years") return vehAddMonths_(iso, 12 * n);
   return vehAddMonths_(iso, n);
}
// "Oct, nov" -> [10, 11]
function homeMonths_(s) {
   const low = HOME_MONTHS.map(m => m.toLowerCase()), out = [];
   String(s || "").split(/[,;\s]+/).forEach(x => {
      const n = /^\d{1,2}$/.test(x) ? +x : low.indexOf(x.slice(0, 3).toLowerCase()) + 1;
      if (n >= 1 && n <= 12 && out.indexOf(n) === -1) out.push(n);
   });
   return out.sort((a, b) => a - b);
}
// The first day on or after iso that falls in one of the months (iso itself if it already does).
function homeIntoMonths_(iso, months) {
   if (!months.length || months.indexOf(+iso.slice(5, 7)) !== -1) return iso;
   let y = +iso.slice(0, 4), m = +iso.slice(5, 7);
   for (let i = 0; i < 12; i++) {
      m++; if (m > 12) { m = 1; y++; }
      if (months.indexOf(m) !== -1) return y + "-" + String(m).padStart(2, "0") + "-01";
   }
   return iso;
}
// Each job's last done and next due. Returns { [Maintenance ID]: { last, next, state } }.
function homeStatus_(def, days) {
   const today = vehToday_(), horizon = vehAddDays_(today, days || 30);
   const logs = modRows_(def, "mlog");
   const out = {};
   modRows_(def, "maint").forEach(j => {
      let last = "";
      logs.filter(l => l["Maintenance ID"] === j["Maintenance ID"]).forEach(l => { const d = homeIso_(l["Date"]); if (d > last) last = d; });
      if (!last) last = homeIso_(j["Last Done"]);
      const months = homeMonths_(j["Months"]);
      // Never done (nothing in the log and no "last done" date): no due date until it's logged once.
      const next = j["Active"] === false || !last ? "" : homeIntoMonths_(homeAdd_(last, j["Every"], j["Unit"]), months);
      out[j["Maintenance ID"]] = { last: last, next: next,
         state: j["Active"] === false ? "off" : !next ? "unknown" : next < today ? "overdue" : next <= horizon ? "soon" : "ok" };
   });
   return out;
}

// ------------------------------------------------------------
// Reminders as tasks (Tasks module): home:maint:<Maintenance ID> (done = logged as done today)
// ------------------------------------------------------------
function homeTasksOn_() { return typeof tasksActive_ === "function" && tasksActive_(); }
function homeJobTask_(def, j, user) {
   if (!homeTasksOn_() || !j) return;
   const key = "home:maint:" + j["Maintenance ID"];
   try {
      const st = homeStatus_(def)[j["Maintenance ID"]] || {};
      if (j["Deleted"] || j["Active"] === false || !j["Assigned To"] || !st.next) { tasksUpsertAuto_(key, null, user); return; }
      const days = j["Remind Days"] === "" || j["Remind Days"] === undefined ? 7 : Math.max(0, Number(j["Remind Days"]) || 0);
      tasksUpsertAuto_(key, {
         "Title": j["Job"], "Notes": "Due " + vehNiceDate_(st.next) + (st.last ? " (last done " + vehNiceDate_(st.last) + ")" : "") + (j["Parts"] ? ". Parts: " + j["Parts"] : "") + ". Ticking this task logs it as done today.",
         "Assigned To": j["Assigned To"], "Due Date": vehAddDays_(st.next, -days), "Category": "Home", "Source": "Home " + j["Maintenance ID"],
         "Done": false
      }, user);
   } catch (e) { console.warn("Home task not updated: " + e); }
}
// Called by Tasks when a Home task is ticked done.
function homeTaskDone_(key, user) {
   const def = homeDef_();
   const m = /^maint:(.+)$/.exec(String(key));
   if (!m) return;
   const j = modRows_(def, "maint").find(x => x["Maintenance ID"] === m[1]);
   if (!j) return;
   modInsert_(def, "mlog", { "Maintenance ID": j["Maintenance ID"], "Date": coreDate_(vehToday_()), "Done By": user.id, "Notes": "From the task list" }, user);
   modForget_(def, "mlog");
   homeJobTask_(def, j, user);   // the next one
}

// ------------------------------------------------------------
// Save rules
// ------------------------------------------------------------
function homeBeforeSave_(tableKey, values, before, user) {
   const merged = Object.assign({}, before || {}, values);
   if (tableKey === "maint") {
      const n = Number(merged["Every"]);
      if (!(n >= 1 && n === Math.round(n))) throw coreError_("INVALID", "Every must be a whole number, 1 or more.");
      if ("Months" in values && values["Months"] !== "") {
         const ms = homeMonths_(values["Months"]);
         if (!ms.length) throw coreError_("INVALID", "Best months: use month names like Oct, Nov.");
         values["Months"] = ms.map(x => HOME_MONTHS[x - 1]).join(", ");
      }
      if ("Remind Days" in values && values["Remind Days"] !== "") {
         const d = Number(values["Remind Days"]);
         if (!(d >= 0 && d <= 60 && d === Math.round(d))) throw coreError_("INVALID", "Remind days must be a whole number from 0 to 60.");
      }
      if ("Item ID" in values) values["Item ID"] = String(values["Item ID"] || "").trim().toUpperCase();
   }
   if (tableKey === "projects" && merged["Start Date"] && merged["End Date"] && homeIso_(merged["End Date"]) < homeIso_(merged["Start Date"])) throw coreError_("INVALID", "The end date is before the start date.");
   if (tableKey === "invoices") {
      if (merged["Due Date"] && merged["Date"] && homeIso_(merged["Due Date"]) < homeIso_(merged["Date"])) throw coreError_("INVALID", "The due date is before the invoice date.");
      values["Total"] = homeRound_((Number(merged["Subtotal"]) || 0) + (Number(merged["Tax"]) || 0) + (Number(merged["Shipping"]) || 0));
   }
   if (tableKey === "payments" && "Amount" in values && !(Number(values["Amount"]) > 0)) throw coreError_("INVALID", "The payment amount must be more than 0.");
   if (tableKey === "quotes" && "Amount" in values && !(Number(values["Amount"]) >= 0)) throw coreError_("INVALID", "The quote amount can't be negative.");
   if (tableKey === "mlog" && !before && !merged["Done By"]) values["Done By"] = user.id;
   return values;
}
function homeAfterSave_(tableKey, id, values, before, user) {
   const def = homeDef_();
   if (tableKey === "maint") { modForget_(def, "maint"); homeJobTask_(def, modRows_(def, "maint", true).find(r => r["Maintenance ID"] === id), user); }
   if (tableKey === "mlog") {
      modForget_(def, "mlog");
      const l = modRows_(def, "mlog", true).find(r => r["Log ID"] === id);
      if (l) homeJobTask_(def, modRows_(def, "maint", true).find(j => j["Maintenance ID"] === l["Maintenance ID"]), user);
   }
}
function homeAfterDelete_(tableKey, row, user) {
   const def = homeDef_();
   if (tableKey === "maint") homeJobTask_(def, Object.assign({}, row, { "Deleted": true }), user);
   if (tableKey === "mlog") homeJobTask_(def, modRows_(def, "maint").find(j => j["Maintenance ID"] === row["Maintenance ID"]), user);
}

// ------------------------------------------------------------
// Actions
// ------------------------------------------------------------
// req: { id } -> this quote Accepted, the project's other pending quotes Declined, the project's
// budget and contractor from it (and Idea / Getting Quotes moves on to Scheduled).
function homeAcceptQuote_(req, user) {
   const def = homeDef_();
   const q = modFind_(def, "quotes", req.id);
   modRequire_(user, def, def.tables.quotes, "edit", q, {});
   const p = modFind_(def, "projects", q["Project ID"]);
   modRequire_(user, def, def.tables.projects, "edit", p, {});
   modChange_(def, "quotes", q, { "Status": "Accepted" }, user, "Accepted");
   modRows_(def, "quotes").filter(x => x["Project ID"] === q["Project ID"] && x["Quote ID"] !== q["Quote ID"] && x["Status"] !== "Declined")
      .forEach(x => { modForget_(def, "quotes"); const r = modRows_(def, "quotes").find(y => y["Quote ID"] === x["Quote ID"]); if (r) modChange_(def, "quotes", r, { "Status": "Declined" }, user, "Declined"); });
   const ch = { "Budget": Number(q["Amount"]) || 0, "Contact ID": q["Contact ID"] };
   if (["Idea", "Getting Quotes"].indexOf(p["Status"]) !== -1 && modListValues_(def, "Project Status").some(v => v.value === "Scheduled")) ch["Status"] = "Scheduled";
   modChange_(def, "projects", p, ch, user, "Quote accepted");
   return { accepted: q["Quote ID"] };
}

// req: { receiptId?, values: { receipt fields }, lines: [{ id?, Kind, Item, Quantity, Price, Add To Inventory }] }
// -> the DIY receipt and its lines (Item / Tax / Shipping); totals worked out here.
function homeSaveReceipt_(req, user) {
   const def = homeDef_(), tr = def.tables.receipts, tl = def.tables.rlines;
   const before = req.receiptId ? modFind_(def, "receipts", req.receiptId) : null;
   modRequire_(user, def, tr, before ? "edit" : "add", before, req.values || {});
   const values = modClean_(def, tr, req.values || {}, user, before);
   modCheckRequired_(tr, Object.assign({}, before || {}, values));
   const old = before ? modRows_(def, "rlines").filter(l => l["Receipt ID"] === before["Receipt ID"]) : [];
   const keep = {}, lines = [];
   (req.lines || []).forEach((raw, i) => {
      const o = raw.id ? old.find(l => l["Line ID"] === raw.id) : null;
      if (raw.id && !o) throw coreError_("STALE", "A line on this receipt changed. Refresh and try again.");
      const v = modClean_(def, tl, Object.assign({}, raw, { "Receipt ID": undefined }), user, o);
      delete v["Receipt ID"];
      if (!v["Kind"]) v["Kind"] = "Item";
      const price = v["Price"] === "" || v["Price"] === undefined ? null : Number(v["Price"]);
      if (v["Kind"] === "Item" && !String(v["Item"] || "").trim() && price === null) return;
      if (v["Kind"] !== "Item" && price === null) return;
      if (v["Kind"] === "Item" && !String(v["Item"] || "").trim()) throw coreError_("INVALID", "Each line with a price needs an item.");
      const qty = v["Kind"] === "Item" ? (v["Quantity"] === "" || v["Quantity"] === undefined ? 1 : Number(v["Quantity"])) : 1;
      v["Quantity"] = v["Kind"] === "Item" ? qty : "";
      v["Amount"] = homeRound_((price || 0) * qty);
      if (v["Kind"] !== "Item") { v["Item"] = ""; v["Add To Inventory"] = false; }
      v["Sort"] = i + 1;
      if (o) keep[o["Line ID"]] = true;
      lines.push({ old: o, values: v });
   });
   if (!lines.some(l => l.values["Kind"] === "Item")) throw coreError_("INVALID", "Add at least one item.");
   const sum = k => homeRound_(lines.filter(l => l.values["Kind"] === k).reduce((s, l) => s + l.values["Amount"], 0));
   values["Subtotal"] = sum("Item"); values["Tax"] = sum("Tax"); values["Shipping"] = sum("Shipping");
   values["Total"] = homeRound_(values["Subtotal"] + values["Tax"] + values["Shipping"]);
   let id;
   if (before) { id = before["Receipt ID"]; modChange_(def, "receipts", before, values, user); }
   else id = modInsert_(def, "receipts", values, user);
   lines.filter(l => l.old).forEach(l => modChange_(def, "rlines", l.old, l.values, user));
   const fresh = lines.filter(l => !l.old).map(l => Object.assign({ "Receipt ID": id }, l.values));
   if (fresh.length) modBulkInsert_(def, "rlines", fresh, user);
   old.filter(l => !keep[l["Line ID"]]).sort((a, b) => b._row - a._row).forEach(l => {
      modForget_(def, "rlines");
      const r = modRows_(def, "rlines").find(x => x["Line ID"] === l["Line ID"]);
      if (r) modRemoveRow_(def, "rlines", r);
   });
   return { id: id, total: values["Total"] };
}

// req: { id, date?, cost?, notes? } -> a maintenance job logged as done.
function homeDone_(req, user) {
   const def = homeDef_(), t = def.tables.mlog;
   const j = modFind_(def, "maint", req.id);
   modRequire_(user, def, t, "add", null, {});
   const values = modClean_(def, t, { "Maintenance ID": j["Maintenance ID"], "Date": req.date || vehToday_(), "Done By": user.id, "Cost": req.cost === undefined ? "" : req.cost, "Notes": req.notes || "" }, user, null);
   modCheckRequired_(t, values);
   const id = modInsert_(def, "mlog", values, user);
   homeAfterSave_("mlog", id, values, null, user);
   return { id: id };
}

function homeNameOf_(def, req) {
   return row => {
      if (req.table === "mlog") return row["Maintenance ID"] + " " + homeJobName_(def, row["Maintenance ID"]);
      if (req.table === "receipts") return row["Project ID"] ? row["Project ID"] + " " + homeProjectName_(def, row["Project ID"]) : row["Receipt ID"] + " " + (row["Store"] || "");
      return row["Project ID"] + " " + homeProjectName_(def, row["Project ID"]);
   };
}
const homeDateOf_ = row => homeIso_(row["Date"]);
function homeUpload_(req, user) {
   const def = homeDef_();
   return modUploadTo_(def, HOME_FOLDERS, req, user, homeNameOf_(def, req), homeDateOf_);
}
function homeFileName_(req, user) {
   const def = homeDef_();
   if (!HOME_FOLDERS[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, HOME_FOLDERS, req, row, homeNameOf_(def, req), homeDateOf_));
}

// ------------------------------------------------------------
// Load
// ------------------------------------------------------------
function homeLoad_(req, user) {
   const def = homeDef_();
   const see = a => coreCan_(user, "home", a, "view");
   if (!see("projects") && !see("maintenance") && !see("contacts")) throw coreError_("FORBIDDEN", "You don't have access to Home Maintenance & Projects.");
   modPrefetch_(def);
   const days = Number(user.dueSoonDays) || Number(coreGetSettings_()["Due Soon Days (default)"]) || 30;
   const P = see("projects"), Mt = see("maintenance");
   const out = {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), days: days,
      users: coreGetUsers_().map(u => ({ id: u.id, name: u.name })), lists: modRows_(def, "lists"),
      contacts: modRows_(def, "contacts"),
      projects: P ? modRows_(def, "projects") : [], photos: P ? modRows_(def, "photos") : [], quotes: P ? modRows_(def, "quotes") : [],
      invoices: P ? modRows_(def, "invoices") : [], payments: P ? modRows_(def, "payments") : [],
      receipts: P || Mt ? modRows_(def, "receipts") : [], rlines: P || Mt ? modRows_(def, "rlines") : [],
      maint: Mt ? modRows_(def, "maint") : [], mlog: Mt ? modRows_(def, "mlog") : [], status: Mt ? homeStatus_(def, days) : {},
      items: [], invRepairs: [], cards: []
   };
   // Inventory items (to link a job to) and repairs linked to projects, for people who can see them.
   try {
      if (typeof inventoryDef_ === "function" && coreCan_(user, "inventory", "items", "view")) {
         const m = coreModules_().find(x => x.key === "inventory");
         if (m && m.spreadsheetId) {
            const idef = inventoryDef_();
            out.items = modRows_(idef, "items").filter(invActive_).map(i => ({ id: i["Item ID"], label: i["Item ID"] + " " + i["Name"], room: i["Room"] || "", model: [i["Brand"], i["Model"]].filter(Boolean).join(" ") }));
            if (P) out.invRepairs = modRows_(idef, "repairs").filter(r => r["Project ID"]).map(r => ({ id: r["Repair ID"], projectId: r["Project ID"], itemId: r["Item ID"], item: invItemName_(idef, r["Item ID"]), date: homeIso_(r["Date"]), type: r["Type"], cost: r["Cost"] }));
         }
      }
   } catch (e) { console.warn("Inventory for Home: " + e); }
   // Payment cards from Financial ▸ Accounts, for people who can see them.
   try {
      if (P && typeof financialDef_ === "function" && typeof finActive_ === "function" && finActive_() && coreCan_(user, "financial", "accounts", "view")) {
         const fd = financialDef_(), accts = {};
         modRows_(fd, "accounts").forEach(a => accts[a["Account ID"]] = a["Nickname"]);
         out.cards = modRows_(fd, "cards").filter(c => c["Active"] !== false && c["Status"] !== "Closed")
            .map(c => ({ id: c["Card ID"], label: [accts[c["Account ID"]], (c["Network"] ? c["Network"] + " " : "") + "••" + c["Last 4"]].filter(Boolean).join(" · ") }));
      }
   } catch (e) { console.warn("Cards for Home: " + e); }
   return out;
}

// ------------------------------------------------------------
// Home: maintenance due and open invoices (Due Soon), and the tile summary
// ------------------------------------------------------------
function homeHome_(user, days) {
   const out = { dueSoon: [] };
   const see = a => coreCan_(user, "home", a, "view");
   if (!see("projects") && !see("maintenance") && !see("contacts")) return out;
   const def = homeDef_();
   modPrefetch_(def);
   const today = vehToday_(), horizon = vehAddDays_(today, days || 30);
   const users = coreGetUsers_();
   const nameOf = id => (users.find(u => u.id === id) || {}).name || "";
   let due = 0;
   if (see("maintenance")) {
      const st = homeStatus_(def, days);
      modRows_(def, "maint").forEach(j => {
         const x = st[j["Maintenance ID"]];
         if (x && x.next && x.next <= horizon) {
            out.dueSoon.push({ title: j["Job"], when: (x.next < today ? "Overdue since " : "Due ") + vehNiceDate_(x.next), sortKey: x.next, href: "#/house/job/" + encodeURIComponent(j["Maintenance ID"]), owner: j["Assigned To"] || "", ownerName: nameOf(j["Assigned To"]) });
            due++;
         }
      });
   }
   let active = 0;
   if (see("projects")) {
      const projects = modRows_(def, "projects");
      active = projects.filter(p => HOME_DONE.indexOf(p["Status"]) === -1 && p["Status"] !== "Idea").length;
      const paid = {};
      modRows_(def, "payments").forEach(x => paid[x["Invoice ID"]] = (paid[x["Invoice ID"]] || 0) + (Number(x["Amount"]) || 0));
      modRows_(def, "invoices").forEach(inv => {
         const left = homeRound_((Number(inv["Total"]) || 0) - (paid[inv["Invoice ID"]] || 0));
         const d = homeIso_(inv["Due Date"]);
         if (left > 0.005 && d && d <= horizon) {
            out.dueSoon.push({ title: "Invoice due · " + homeProjectName_(def, inv["Project ID"]) + " ($" + left.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ")",
               when: (d < today ? "Overdue since " : "Due ") + vehNiceDate_(d), sortKey: d, href: "#/house/project/" + encodeURIComponent(inv["Project ID"]), owner: "", ownerName: "" });
         }
      });
   }
   out.summary = [see("projects") ? active + (active === 1 ? " active project" : " active projects") : "", due ? due + " job" + (due === 1 ? "" : "s") + " due" : ""].filter(Boolean).join(" · ") || "Home";
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Adds the module, its areas and
// access (first time only: Brittany Editor; Jasper, Connor, Toby Data Entry) to Core, builds the
// tabs, fills the dropdowns and the starting maintenance jobs, and adds a Home category to Tasks.
// ------------------------------------------------------------
const HOME_SEED = {
   lists: {
      "Area": ["Whole House", "Exterior", "Roof", "Yard", "Pool", "Garage", "Kitchen", "Bathrooms", "Living Room", "Bedrooms", "Office", "Laundry", "HVAC", "Plumbing", "Electrical"],
      "Project Status": ["Idea", "Getting Quotes", "Scheduled", "In Progress", "On Hold", "Done", "Cancelled"],
      "Trade": ["Plumber", "Electrician", "HVAC", "Roofer", "Landscaper", "Handyman", "Painter", "Pest Control", "Pool", "General Contractor", "Other"],
      "Store": ["Home Depot", "Lowe's", "Amazon", "Costco", "Ace Hardware", "Walmart"]
   },
   // [Job, Area, Every, Unit, Best months]
   maint: [["HVAC filter", "HVAC", 3, "Months", ""], ["Smoke & CO alarm test", "Whole House", 1, "Months", ""], ["Smoke & CO alarm batteries", "Whole House", 1, "Years", ""],
      ["Fridge water filter", "Kitchen", 6, "Months", ""], ["Dryer vent cleaning", "Laundry", 1, "Years", ""], ["Water heater flush", "Plumbing", 1, "Years", ""],
      ["Gutter cleaning", "Roof", 1, "Years", "Oct, Nov"], ["Sprinkler check", "Yard", 1, "Years", "Mar"], ["Garbage disposal clean", "Kitchen", 1, "Months", ""], ["AC service", "HVAC", 1, "Years", "Apr"]],
   areas: [["home", "projects", "Projects", 10, "Projects, quotes, invoices, payments and DIY receipts"],
      ["home", "maintenance", "Maintenance", 20, "Recurring maintenance jobs and their log"],
      ["home", "contacts", "Contacts", 30, "Contractors and companies"]],
   access: [["USR-2", "Editor"], ["USR-3", "Data Entry"], ["USR-4", "Data Entry"], ["USR-5", "Data Entry"]]
};
function homeSetup() {
   const out = [];
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const mods = coreSheet_(CORE_CONFIG.tabs.modules), mh = coreHeaderMap_(mods).map;
   const row = coreTable_(CORE_CONFIG.tabs.modules).rows.find(r => r["Module Key"] === "home");
   if (!row) {
      coreAppendRow_(mods, { "Module Key": "home", "Module Name": "Home Maintenance & Projects", "Status": "Active", "Sort": 70,
         "Description": "Projects, quotes, invoices, receipts, contacts and recurring maintenance.", "Spreadsheet ID": HOME_SPREADSHEET_ID, "Folder ID": HOME_FOLDER_ID });
      out.push("Module added");
   } else {
      if (!String(row["Spreadsheet ID"] || "").trim()) mods.getRange(row._row, mh["spreadsheet id"]).setValue(HOME_SPREADSHEET_ID);
      if (!String(row["Folder ID"] || "").trim()) mods.getRange(row._row, mh["folder id"]).setValue(HOME_FOLDER_ID);
      if (String(row["Status"] || "").trim() !== "Active") { mods.getRange(row._row, mh["status"]).setValue("Active"); out.push("Module on"); }
   }
   CORE_GRID = {}; coreCacheClear_();
   const areas = coreSheet_(CORE_CONFIG.tabs.areas), have = coreTable_(CORE_CONFIG.tabs.areas).rows;
   HOME_SEED.areas.forEach(a => { if (!have.some(r => r["Module Key"] === a[0] && r["Area Key"] === a[1])) { coreAppendRow_(areas, { "Module Key": a[0], "Area Key": a[1], "Area Name": a[2], "Sort": a[3], "Description": a[4] }); out.push("Area added: " + a[2]); } });
   CORE_GRID = {}; coreCacheClear_(); CORE_PERMS = null;
   if (!coreGetPerms_().some(p => p.module === "home")) {
      const perms = coreSheet_(CORE_CONFIG.tabs.perms), users = coreGetUsers_(true);
      HOME_SEED.access.forEach(a => {
         if (!users.some(u => u.id === a[0])) return;
         coreAppendRow_(perms, { "User ID": a[0], "Module Key": "home", "Area Key": "", "Role": a[1] });
         coreLog_(owner, "core", "Permissions", (users.find(u => u.id === a[0]) || {}).name || a[0], "Home Maintenance & Projects", "Role: " + a[1], true);
         out.push(a[0] + " " + a[1]);
      });
      CORE_PERMS = null; CORE_GRID = {}; coreCacheClear_();
   }
   CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null;
   const def = homeDef_();
   modBuildTabs_(def);
   const haveList = modRows_(def, "lists", true).map(r => r["List"] + "|" + String(r["Value"]).toLowerCase());
   const lists = [];
   Object.keys(HOME_SEED.lists).forEach(l => HOME_SEED.lists[l].forEach((v, i) => { if (haveList.indexOf(l + "|" + v.toLowerCase()) === -1) lists.push({ "List": l, "Value": v, "Sort": l === "Project Status" ? i + 1 : "" }); }));
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);
   const haveJob = modRows_(def, "maint", true).map(r => String(r["Job"]).toLowerCase());
   const jobs = HOME_SEED.maint.filter(j => haveJob.indexOf(j[0].toLowerCase()) === -1)
      .map(j => ({ "Job": j[0], "Room": j[1], "Every": j[2], "Unit": j[3], "Months": j[4], "Remind Days": 7, "Active": true }));
   if (jobs.length && !modRows_(def, "maint", true).length) modBulkInsert_(def, "maint", jobs, owner);
   out.push("Maintenance jobs added: " + (jobs.length && haveJob.length === 0 ? jobs.length : 0));
   if (homeTasksOn_()) {
      const td = tasksDef_();
      if (!modListValues_(td, "Category").some(v => v.value === "Home")) { modBulkInsert_(td, "lists", [{ "List": "Category", "Value": "Home", "Sort": "" }], owner); out.push("Tasks category added: Home"); }
   }
   coreFlushLog_();
   const ss = modSs_("home");
   const blank = ss.getSheetByName("Sheet1");
   if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
   Object.keys(HOME_FOLDERS).forEach(k => DriveApp.getFolderById(HOME_FOLDERS[k].id).getName());
   SpreadsheetApp.flush();
   console.log("Home setup done | " + out.join(" | "));
   return out.join(" | ");
}
