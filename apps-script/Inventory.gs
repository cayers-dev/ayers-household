// =========================================================
// AYERS HOUSEHOLD - INVENTORY MODULE
// =========================================================
// Data lives in the "Ayers Household - Inventory" spreadsheet (Inventory folder). Household items
// (TVs, appliances, computers, tools...) with purchase and warranty details, photos, receipts and
// manuals, a repair / service history, and a home-insurance report.
//
// Areas (set per person on Permissions):
//   items    items and dropdowns
//   repairs  each item's repair / service history and the service providers
//   reports  the insurance report (value by room and category, printable list)
//
// A warranty (or extended warranty) that is still running becomes a task for the item's person
// 30 days before it ends (and shows on Home ▸ Due Soon). Work receipt lines ticked "Add to
// Inventory" wait in Inventory's "Add from receipts" list until someone adds them as items.
// Files go to the Inventory folder in Drive (Photos, Receipts, Manuals, Repairs), named like
// "ITM-12 Samsung TV – Receipt – 2026-11-30", and are shown only through the app.
// Run inventorySetup() once from the script editor.
// =========================================================

const INV_SPREADSHEET_ID = "1FFf3B6zHRpvpWiNn7kKM7hJnMpqDb7UD3y3QIEg8bkQ";
const INV_FOLDER_ID = "1N4DjPAy4JJrjWdnm9r2lxQ1SIY2PC6UG";
const INV_FOLDERS = {
   items:   { id: "1H3q6kxt7Dt8GTW_5m0CYO5zQDMCgPeH1", label: (row, f) => f.name === "Receipt" ? "Receipt" : f.name === "Manual File" ? "Manual" : f.name === "Label Photo" ? "Label" : "Photo" },
   repairs: { id: "1j-KKqdq1kH-VagTr4AeAUI1GJVCpWaSH", label: "Repair" }
};
// Receipts and manuals go to their own folders.
const INV_FIELD_FOLDERS = { "Receipt": "16HUxSFMY5Zt7oGxs-x02V-X9QQvhsd9b", "Manual File": "1zmzvDgV87G4D4mx46Gzb8LkxY5bMXB36" };
const INV_CLOSED = ["Sold", "Disposed", "Donated", "Lost", "Stolen"];
const INV_REMIND_DAYS = 30;

function inventoryDef_() {
   return {
      key: "inventory",
      name: "Inventory",
      areas: ["items", "repairs", "reports"],
      tables: {
         items: { tab: "Items", label: "Items", id: "Item ID", prefix: "ITM-", kind: "record", area: "items",
            title: r => r["Name"],
            fields: [
               { name: "Name", label: "Item", type: "text", required: true },
               { name: "Category", type: "list", list: "Category" },
               { name: "Brand", type: "text" },
               { name: "Model", type: "text" },
               { name: "Serial Number", label: "Serial #", type: "text", asText: true },
               { name: "Room", type: "list", list: "Room" },
               { name: "Assigned To", type: "user", hint: "Gets the warranty reminder (Chris if blank)" },
               { name: "Quantity", type: "number", default: 1 },
               { name: "Purchase Date", type: "date" },
               { name: "Store", type: "list", list: "Store" },
               { name: "Price", label: "Purchase price", type: "money", hint: "Each, if more than one" },
               { name: "Replacement Value", type: "money", hint: "For insurance; blank = purchase price" },
               { name: "Warranty Ends", type: "date" },
               { name: "Extended Warranty", label: "Extended warranty provider", type: "text" },
               { name: "Extended Plan Number", label: "Extended plan #", type: "text", asText: true },
               { name: "Extended Warranty Ends", type: "date" },
               { name: "Photo", type: "file" },
               { name: "Label Photo", label: "Model / serial label photo", type: "file" },
               { name: "Receipt", type: "file" },
               { name: "Manual Link", type: "url" },
               { name: "Manual File", label: "Manual (PDF)", type: "file" },
               { name: "Status", type: "list", list: "Status", required: true, default: "Active" },
               { name: "Status Date", label: "Date sold / gone", type: "date" },
               { name: "Sale Amount", type: "money" },
               { name: "Source", type: "text", readOnly: true },
               { name: "Source Key", type: "text", readOnly: true, hidden: true },
               { name: "Warranty Task For", type: "text", readOnly: true, hidden: true },
               { name: "Notes", type: "longtext" }
            ] },
         repairs: { tab: "Repairs", label: "Repairs & Service", id: "Repair ID", prefix: "REP-", kind: "record", area: "repairs",
            title: r => [r["Type"], vehNiceDate_(invIso_(r["Date"]))].filter(Boolean).join(" · "),
            fields: [
               { name: "Item ID", label: "Item", type: "ref", ref: "items", required: true },
               { name: "Date", type: "date", required: true },
               { name: "Type", type: "choice", options: ["Inspection", "Maintenance", "Repair", "Upgrade", "Warranty claim"], addTo: "Repair Type", required: true, default: "Repair" },
               { name: "Provider ID", label: "Done by", type: "ref", ref: "providers" },
               { name: "Cost", type: "money" },
               { name: "Covered", label: "Covered by warranty", type: "bool" },
               { name: "Project ID", label: "Home project", type: "text", hint: "From Home Maintenance & Projects" },
               { name: "File", label: "Invoice / photo", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         providers: { tab: "Service Providers", label: "Service Providers", id: "Provider ID", prefix: "SPR-", kind: "list", area: "repairs",
            unique: ["Name"], title: r => r["Name"],
            fields: [
               { name: "Name", type: "text", required: true },
               { name: "Type", type: "list", list: "Provider Type" },
               { name: "Phone", type: "phone" },
               { name: "Website", type: "url" },
               { name: "Notes", type: "text" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "items",
            listAreas: { "Provider Type": "repairs", "Repair Type": "repairs" },
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Category", "Room", "Store", "Status", "Provider Type"],
      orderedLists: ["Status"],   // Active first; other dropdowns are ABC
      beforeSave: invBeforeSave_,
      afterSave: invAfterSave_,
      afterDelete: invAfterDelete_,
      home: invHome_,
      actions: {
         load:        { fn: invLoad_ },
         file:        { fn: (req, user) => modServeFile_(inventoryDef_(), req, user) },
         upload:      { fn: invUpload_, write: true },
         fileName:    { fn: invFileName_ },
         clearFile:   { fn: (req, user) => modClearFileOf_(inventoryDef_(), req, user), write: true },
         addMany:     { fn: invAddMany_, write: true },
         shareFile:   { fn: invShareFile_, write: true },
         fromReceipt: { fn: invFromReceipt_, write: true },
         skipReceipt: { fn: invSkipReceipt_, write: true }
      }
   };
}

// ------------------------------------------------------------
// Names, dates, warranty
// ------------------------------------------------------------
const invIso_ = v => vehIso_(v);
const invActive_ = it => INV_CLOSED.indexOf(String(it["Status"] || "Active")) === -1;
function invItemName_(def, id) { const r = vehFind_(def, "items", id); return r ? r["Name"] : id || ""; }
// The warranty end that matters: the later of the two that hasn't passed. "" = none running.
function invWarrantyEnd_(it, today) {
   const ends = [invIso_(it["Warranty Ends"]), invIso_(it["Extended Warranty Ends"])].filter(d => d && d >= (today || vehToday_())).sort();
   return ends.length ? ends[ends.length - 1] : "";
}
function invValue_(it) {
   const q = it["Quantity"] === "" || it["Quantity"] === undefined ? 1 : Number(it["Quantity"]) || 0;
   const each = it["Replacement Value"] !== "" && it["Replacement Value"] !== undefined ? Number(it["Replacement Value"]) : Number(it["Price"]) || 0;
   return Math.round(q * each * 100) / 100;
}

// ------------------------------------------------------------
// Warranty reminder task (Tasks module): inventory:warranty:<Item ID>
// ------------------------------------------------------------
function invTasksOn_() { return typeof tasksActive_ === "function" && tasksActive_(); }
function invOwnerId_() { const u = coreGetUsers_().find(x => x.id === "USR-1") || coreGetUsers_().find(x => x.admin); return u ? u.id : ""; }
function invWarrantyTask_(def, it, user) {
   if (!invTasksOn_() || !it) return;
   const key = "inventory:warranty:" + it["Item ID"];
   try {
      const end = it["Deleted"] || !invActive_(it) ? "" : invWarrantyEnd_(it);
      if (!end) { tasksUpsertAuto_(key, null, user); return; }
      const ext = end === invIso_(it["Extended Warranty Ends"]) && it["Extended Warranty Ends"] !== it["Warranty Ends"];
      const v = {
         "Title": (ext ? "Extended warranty" : "Warranty") + " ending · " + it["Name"],
         "Notes": "Ends " + vehNiceDate_(end) + (ext && it["Extended Warranty"] ? " (" + it["Extended Warranty"] + (it["Extended Plan Number"] ? ", plan " + it["Extended Plan Number"] : "") + ")" : "") +
            ". Check it over, file any claim or decide whether to extend.",
         "Assigned To": it["Assigned To"] || invOwnerId_(), "Due Date": vehAddDays_(end, -INV_REMIND_DAYS), "Category": "Inventory", "Source": "Inventory " + it["Item ID"]
      };
      // A new end date opens the reminder again; the same one keeps whatever was done with it.
      if (String(it["Warranty Task For"] || "") !== end) {
         v["Done"] = false;
         const row = modRows_(def, "items", true).find(r => r["Item ID"] === it["Item ID"]);
         if (row) coreWriteChanges_(modSheet_(def, def.tables.items), row._row, row, { "Warranty Task For": end });
         modForget_(def, "items");
      }
      tasksUpsertAuto_(key, v, user);
   } catch (e) { console.warn("Inventory task not updated: " + e); }
}
// Called by Tasks when an Inventory task is ticked done: nothing to change on the item.
function invTaskDone_(key, user) { return; }

// ------------------------------------------------------------
// Save rules
// ------------------------------------------------------------
function invBeforeSave_(tableKey, values, before, user) {
   const merged = Object.assign({}, before || {}, values);
   if (tableKey === "items") {
      if ("Quantity" in values && values["Quantity"] !== "" && !(Number(values["Quantity"]) >= 1 && Number(values["Quantity"]) === Math.round(Number(values["Quantity"]))))
         throw coreError_("INVALID", "Quantity must be a whole number, 1 or more.");
      if (!before && (merged["Quantity"] === "" || merged["Quantity"] === undefined)) values["Quantity"] = 1;
      // Gone (sold, disposed...) gets a date; back to active clears it.
      if ("Status" in values) {
         if (INV_CLOSED.indexOf(values["Status"]) !== -1 && !merged["Status Date"]) values["Status Date"] = coreDate_(vehToday_());
         if (INV_CLOSED.indexOf(values["Status"]) === -1) { values["Status Date"] = ""; values["Sale Amount"] = ""; }
      }
      if (merged["Purchase Date"] && merged["Warranty Ends"] && invIso_(merged["Warranty Ends"]) < invIso_(merged["Purchase Date"])) throw coreError_("INVALID", "The warranty ends before the purchase date.");
   }
   if (tableKey === "repairs" && "Project ID" in values) values["Project ID"] = String(values["Project ID"] || "").trim().toUpperCase();
   return values;
}
function invAfterSave_(tableKey, id, values, before, user) {
   const def = inventoryDef_();
   if (tableKey === "items" && (!before || ["Warranty Ends", "Extended Warranty Ends", "Status", "Assigned To", "Name", "Extended Warranty", "Extended Plan Number"].some(k => k in values))) {
      modForget_(def, "items");
      invWarrantyTask_(def, modRows_(def, "items", true).find(r => r["Item ID"] === id), user);
   }
}
function invAfterDelete_(tableKey, row, user) {
   if (tableKey === "items") invWarrantyTask_(inventoryDef_(), Object.assign({}, row, { "Deleted": true }), user);
}

// ------------------------------------------------------------
// Receipt lines ticked "Add to Inventory" (Work receipts and Home DIY receipts) that aren't items yet.
// Each waits under its key ("work:RCL-3", "home:HRL-5") until it's added or skipped.
// ------------------------------------------------------------
function invSources_(user) {
   const on = k => { const m = coreModules_().find(x => x.key === k); return !!(m && m.spreadsheetId); };
   const out = [];
   if (typeof workDef_ === "function" && on("work") && coreCan_(user, "work", "receipts", "view"))
      out.push({ src: "work", def: workDef_(), lines: "lines", label: "Work receipt", visible: (r, l) => typeof workReceiptVisible_ !== "function" || workReceiptVisible_(user, r, [l]) });
   if (typeof homeDef_ === "function" && on("home") && coreCan_(user, "home", "projects", "view"))
      out.push({ src: "home", def: homeDef_(), lines: "rlines", label: "Home receipt", visible: () => true });
   return out;
}
function invPending_(def, user) {
   const out = [];
   let taken = null;
   invSources_(user).forEach(S => {
      try {
         if (!taken) { taken = {}; modRows_(def, "items", true).forEach(it => { if (it["Source Key"]) taken[it["Source Key"]] = true; }); }
         const receipts = {};
         modRows_(S.def, "receipts").forEach(r => receipts[r["Receipt ID"]] = r);
         modRows_(S.def, S.lines).filter(l => l["Kind"] === "Item" && l["Add To Inventory"] === true && !taken[S.src + ":" + l["Line ID"]] && receipts[l["Receipt ID"]] && S.visible(receipts[l["Receipt ID"]], l))
            .forEach(l => { const r = receipts[l["Receipt ID"]]; out.push({ key: S.src + ":" + l["Line ID"], source: S.label + " " + r["Receipt ID"], receiptId: r["Receipt ID"], item: l["Item"], quantity: l["Quantity"], price: l["Price"],
               date: invIso_(r["Date"]), store: r["Store"], assignedTo: l["Assigned To"] || "", hasReceipt: !!r["Receipt"] }); });
      } catch (e) { console.warn("Inventory pending (" + S.src + "): " + e); }
   });
   return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
// req: { key, values? } -> an item made from a receipt line (name, store, date, price, receipt filled in).
function invFromReceipt_(req, user) {
   const def = inventoryDef_(), t = def.tables.items;
   const p = invPending_(def, user).find(x => x.key === req.key);
   if (!p) throw coreError_("STALE", "That receipt line was already added or isn't there any more. Refresh and try again.");
   const S = invSources_(user).find(x => x.src === p.key.split(":")[0]);
   const r = modRows_(S.def, "receipts").find(x => x["Receipt ID"] === p.receiptId) || {};
   modRequire_(user, def, t, "add", null, {});
   const raw = Object.assign({ "Name": p.item, "Quantity": p.quantity || 1, "Price": p.price, "Purchase Date": p.date, "Assigned To": p.assignedTo, "Status": "Active" }, req.values || {});
   // A store the Inventory list doesn't have yet is added to it.
   if (p.store && !raw["Store"]) {
      if (!modListValues_(def, "Store").some(v => v.value.toLowerCase() === String(p.store).toLowerCase())) { modBulkInsert_(def, "lists", [{ "List": "Store", "Value": p.store, "Sort": "" }], user); modForget_(def, "lists"); }
      raw["Store"] = (modListValues_(def, "Store").find(v => v.value.toLowerCase() === String(p.store).toLowerCase()) || {}).value || "";
   }
   let values = modClean_(def, t, raw, user, null);
   values = invBeforeSave_("items", values, null, user);
   values["Receipt"] = r["Receipt"] || "";
   values["Source"] = p.source;
   values["Source Key"] = p.key;
   modCheckRequired_(t, values);
   const id = modInsert_(def, "items", values, user);
   invAfterSave_("items", id, values, null, user);
   return { id: id };
}
// req: { key } -> the line stops waiting (its "Add to Inventory" tick comes off).
function invSkipReceipt_(req, user) {
   const def = inventoryDef_();
   if (!invPending_(def, user).some(x => x.key === req.key)) throw coreError_("STALE", "That receipt line isn't waiting any more.");
   const S = invSources_(user).find(x => x.src === String(req.key).split(":")[0]);
   const id = String(req.key).split(":")[1];
   const l = modRows_(S.def, S.lines).find(x => x["Line ID"] === id);
   modChange_(S.def, S.lines, l, { "Add To Inventory": false }, user, "Not added to Inventory");
   return { skipped: true };
}

// req: { values: { shared fields: Purchase Date, Store, Room, Assigned To... }, items: [{ Name, Category, Brand, Model, Serial Number, Quantity, Price, Warranty Ends }] }
//   -> several items from one purchase. Returns their IDs (the app then puts the one receipt on all of them).
function invAddMany_(req, user) {
   const def = inventoryDef_(), t = def.tables.items;
   modRequire_(user, def, t, "add", null, {});
   const shared = req.values || {};
   const rows = (req.items || []).filter(x => x && String(x["Name"] || "").trim());
   if (!rows.length) throw coreError_("INVALID", "Add at least one item.");
   if (rows.length > 50) throw coreError_("INVALID", "50 items at a time at most.");
   const ids = [];
   rows.forEach(x => {
      let values = modClean_(def, t, Object.assign({ "Status": "Active" }, shared, x), user, null);
      values = invBeforeSave_("items", values, null, user);
      modCheckRequired_(t, values);
      const id = modInsert_(def, "items", values, user);
      invAfterSave_("items", id, values, null, user);
      ids.push(id);
   });
   return { ids: ids };
}
// req: { fromId, toIds, field } -> the same file (e.g. one receipt) on other items.
function invShareFile_(req, user) {
   const def = inventoryDef_(), t = def.tables.items;
   if (["Receipt", "Manual File"].indexOf(req.field) === -1) throw coreError_("BAD_REQUEST", "That can't be shared.");
   const from = modFind_(def, "items", req.fromId);
   if (!from[req.field]) throw coreError_("INVALID", "There's no file to share.");
   (req.toIds || []).forEach(id => {
      const row = modFind_(def, "items", id);
      modRequire_(user, def, t, "edit", row, {});
      if (row[req.field] !== from[req.field]) modChange_(def, "items", row, { [req.field]: from[req.field] }, user, "Add file");
   });
   return { shared: (req.toIds || []).length };
}
function invFileParts_(def, req) {
   const folders = Object.assign({}, INV_FOLDERS);
   if (req.table === "items" && INV_FIELD_FOLDERS[req.field]) folders.items = Object.assign({}, INV_FOLDERS.items, { id: INV_FIELD_FOLDERS[req.field] });
   return { folders: folders,
      nameOf: row => req.table === "items" ? row["Item ID"] + " " + row["Name"] : row["Item ID"] + " " + invItemName_(def, row["Item ID"]),
      dateOf: row => req.table === "items" ? invIso_(row["Purchase Date"]) || vehToday_() : invIso_(row["Date"]) };
}
function invUpload_(req, user) {
   const def = inventoryDef_(), p = invFileParts_(def, req);
   return modUploadTo_(def, p.folders, req, user, p.nameOf, p.dateOf);
}
function invFileName_(req, user) {
   const def = inventoryDef_(), p = invFileParts_(def, req);
   if (!p.folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, p.folders, req, row, p.nameOf, p.dateOf));
}

// ------------------------------------------------------------
// Load
// ------------------------------------------------------------
function invLoad_(req, user) {
   const def = inventoryDef_();
   const see = a => coreCan_(user, "inventory", a, "view");
   if (!see("items") && !see("repairs") && !see("reports")) throw coreError_("FORBIDDEN", "You don't have access to Inventory.");
   modPrefetch_(def);
   const days = Number(user.dueSoonDays) || Number(coreGetSettings_()["Due Soon Days (default)"]) || 30;
   const out = {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), days: days,
      users: coreGetUsers_().map(u => ({ id: u.id, name: u.name })), lists: modRows_(def, "lists"), providers: modRows_(def, "providers"),
      items: modRows_(def, "items"), repairs: see("repairs") ? modRows_(def, "repairs") : [],
      pending: see("items") ? invPending_(def, user) : [], projects: []
   };
   // Home projects to link a repair to, for people who can see them.
   try {
      if (typeof homeDef_ === "function" && coreCan_(user, "home", "projects", "view")) {
         const m = coreModules_().find(x => x.key === "home");
         if (m && m.spreadsheetId) out.projects = modRows_(homeDef_(), "projects").map(p => ({ id: p["Project ID"], label: p["Project ID"] + " " + p["Name"], status: p["Status"] }));
      }
   } catch (e) { console.warn("Home projects for Inventory: " + e); }
   return out;
}

// ------------------------------------------------------------
// Home: warranties ending (Due Soon) and the tile summary
// ------------------------------------------------------------
function invHome_(user, days) {
   const out = { dueSoon: [] };
   if (!["items", "repairs", "reports"].some(a => coreCan_(user, "inventory", a, "view"))) return out;
   const def = inventoryDef_();
   modPrefetch_(def);
   const today = vehToday_(), horizon = vehAddDays_(today, days || 30);
   const users = coreGetUsers_();
   const items = modRows_(def, "items").filter(invActive_);
   let n = 0;
   if (coreCan_(user, "inventory", "items", "view")) items.forEach(it => {
      const end = invWarrantyEnd_(it, today);
      if (end && end <= horizon) {
         const owner = it["Assigned To"] || invOwnerId_(), ou = users.find(u => u.id === owner);
         out.dueSoon.push({ title: "Warranty ends · " + it["Name"], when: "Ends " + vehNiceDate_(end), sortKey: end, href: "#/inventory/item/" + encodeURIComponent(it["Item ID"]), owner: owner, ownerName: ou ? ou.name : "" });
         n++;
      }
   });
   const value = items.reduce((s, it) => s + invValue_(it), 0);
   out.summary = items.length + (items.length === 1 ? " item" : " items") +
      (coreCan_(user, "inventory", "reports", "view") && value ? " · $" + Math.round(value).toLocaleString("en-US") : "") + (n ? " · " + n + " warrant" + (n === 1 ? "y" : "ies") + " ending" : "");
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Adds the Inventory module, its
// areas and access (first time only: Brittany Editor; Jasper, Connor, Toby Data Entry; Reports
// admins and Brittany) to Core, builds the tabs, fills the dropdowns and adds an Inventory
// category to Tasks.
// ------------------------------------------------------------
const INV_SEED = {
   lists: {
      "Category": ["TV & Video", "Audio", "Computers & Tablets", "Phones & Wearables", "Gaming", "Kitchen Appliances", "Laundry", "Heating & Cooling",
         "Furniture", "Tools", "Outdoor & Garden", "Sports & Fitness", "Jewelry & Watches", "Collectibles", "Other"],
      "Room": ["Living Room", "Family Room", "Kitchen", "Dining Room", "Primary Bedroom", "Bedroom 2", "Bedroom 3", "Bedroom 4", "Office", "Laundry", "Garage", "Backyard", "Storage"],
      "Store": ["Amazon", "Apple", "Best Buy", "Costco", "Home Depot", "Lowe's", "Target", "Walmart"],
      "Status": ["Active", "Broken", "Sold", "Disposed", "Donated", "Lost", "Stolen"],
      "Provider Type": ["Manufacturer", "Store / Geek Squad", "Repair Shop", "Appliance Repair", "Handyman", "Other"]
   },
   areas: [["inventory", "items", "Items", 10, "Items, purchase and warranty details"], ["inventory", "repairs", "Repairs & Service", 20, "Repair and service history, service providers"],
      ["inventory", "reports", "Insurance Report", 30, "Value by room and category, and the printable list"]],
   access: [["USR-2", "", "Editor"], ["USR-3", "", "Data Entry"], ["USR-4", "", "Data Entry"], ["USR-5", "", "Data Entry"],
      ["USR-3", "reports", "No Access"], ["USR-4", "reports", "No Access"], ["USR-5", "reports", "No Access"]]
};
function inventorySetup() {
   const out = [];
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const mods = coreSheet_(CORE_CONFIG.tabs.modules), mh = coreHeaderMap_(mods).map;
   const row = coreTable_(CORE_CONFIG.tabs.modules).rows.find(r => r["Module Key"] === "inventory");
   if (!row) {
      coreAppendRow_(mods, { "Module Key": "inventory", "Module Name": "Inventory", "Status": "Active", "Sort": 30, "Description": "Household items with purchase, warranty and repair history.",
         "Spreadsheet ID": INV_SPREADSHEET_ID, "Folder ID": INV_FOLDER_ID });
      out.push("Module added");
   } else {
      if (!String(row["Spreadsheet ID"] || "").trim()) mods.getRange(row._row, mh["spreadsheet id"]).setValue(INV_SPREADSHEET_ID);
      if (!String(row["Folder ID"] || "").trim()) mods.getRange(row._row, mh["folder id"]).setValue(INV_FOLDER_ID);
      if (String(row["Status"] || "").trim() !== "Active") { mods.getRange(row._row, mh["status"]).setValue("Active"); out.push("Module on"); }
   }
   CORE_GRID = {}; coreCacheClear_();
   const areas = coreSheet_(CORE_CONFIG.tabs.areas), have = coreTable_(CORE_CONFIG.tabs.areas).rows;
   const added = [];
   INV_SEED.areas.forEach(a => { if (!have.some(r => r["Module Key"] === a[0] && r["Area Key"] === a[1])) { coreAppendRow_(areas, { "Module Key": a[0], "Area Key": a[1], "Area Name": a[2], "Sort": a[3], "Description": a[4] }); added.push(a[1]); out.push("Area added: " + a[2]); } });
   CORE_GRID = {}; coreCacheClear_(); CORE_PERMS = null;
   // A new Insurance Report area starts closed to Data Entry people (the item values are for Chris and Brittany).
   if (added.indexOf("reports") !== -1 && coreGetPerms_().some(p => p.module === "inventory")) {
      const perms = coreSheet_(CORE_CONFIG.tabs.perms), users = coreGetUsers_(true);
      INV_SEED.access.filter(a => a[1] === "reports").forEach(a => {
         if (!users.some(u => u.id === a[0]) || coreGetPerms_().some(p => p.userId === a[0] && p.module === "inventory" && p.area === "reports")) return;
         coreAppendRow_(perms, { "User ID": a[0], "Module Key": "inventory", "Area Key": "reports", "Role": a[2] });
         coreLog_(owner, "core", "Permissions", (users.find(u => u.id === a[0]) || {}).name || a[0], "Inventory ▸ reports", "Role: " + a[2], true);
         out.push(a[0] + "/reports " + a[2]);
      });
      CORE_PERMS = null; CORE_GRID = {}; coreCacheClear_();
   }
   // Starting access only the first time, so access an admin removed doesn't come back.
   if (!coreGetPerms_().some(p => p.module === "inventory")) {
      const perms = coreSheet_(CORE_CONFIG.tabs.perms), users = coreGetUsers_(true);
      INV_SEED.access.forEach(a => {
         if (!users.some(u => u.id === a[0])) return;
         coreAppendRow_(perms, { "User ID": a[0], "Module Key": "inventory", "Area Key": a[1], "Role": a[2] });
         coreLog_(owner, "core", "Permissions", (users.find(u => u.id === a[0]) || {}).name || a[0], "Inventory" + (a[1] ? " ▸ " + a[1] : ""), "Role: " + a[2], true);
         out.push(a[0] + (a[1] ? "/" + a[1] : "") + " " + a[2]);
      });
      CORE_PERMS = null; CORE_GRID = {}; coreCacheClear_();
   }
   CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null;
   const def = inventoryDef_();
   modBuildTabs_(def);
   const haveList = modRows_(def, "lists", true).map(r => r["List"] + "|" + String(r["Value"]).toLowerCase());
   const lists = [];
   Object.keys(INV_SEED.lists).forEach(l => INV_SEED.lists[l].forEach((v, i) => { if (haveList.indexOf(l + "|" + v.toLowerCase()) === -1) lists.push({ "List": l, "Value": v, "Sort": l === "Status" || l === "Room" ? i + 1 : "" }); }));
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);
   if (invTasksOn_()) {
      const td = tasksDef_();
      if (!modListValues_(td, "Category").some(v => v.value === "Inventory")) { modBulkInsert_(td, "lists", [{ "List": "Category", "Value": "Inventory", "Sort": "" }], owner); out.push("Tasks category added: Inventory"); }
   }
   coreFlushLog_();
   const ss = modSs_("inventory");
   const blank = ss.getSheetByName("Sheet1");
   if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
   [INV_FOLDERS.items.id, INV_FOLDERS.repairs.id, INV_FIELD_FOLDERS["Receipt"], INV_FIELD_FOLDERS["Manual File"]].forEach(id => DriveApp.getFolderById(id).getName());
   SpreadsheetApp.flush();
   console.log("Inventory setup done | " + out.join(" | "));
   return out.join(" | ");
}
