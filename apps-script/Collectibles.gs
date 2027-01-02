// =========================================================
// AYERS HOUSEHOLD - COLLECTIBLES MODULE
// =========================================================
// Data lives in the "Ayers Household - Collectibles" spreadsheet (made by collectiblesSetup()).
//
//   Collections  one per set or line (Cars die-cast, a Funko line, a card set). Each has an owner,
//                who picks who can see it (Everyone, Only me, Chosen people) and who else can change it.
//   Items        the checklist: every item in the set, whether you have it or not.
//   Copies       the ones you actually have. An item is "Have" when it has at least one copy; each copy
//                keeps its own condition, signed, grade, storage, price, photo, and "extra to trade".
//   Lists        Category, Condition (a scale, kept in order) and Grader.
//
// Rules (colHidden_ for every read, colCanChange_ for every change):
//   - Admins see and can change every collection.
//   - Everyone else sees a collection if it's theirs, set to Everyone, or they're one of its chosen people.
//   - Only the owner, admins and the owner's chosen editors change a collection, its items and copies.
//     Only the owner and admins change who can see or change it.
//   - "Hide prices" keeps Price Paid and Value from everyone but the owner and admins.
// AI lookup (Gemini, the Drinks Tried key and its daily limit): fills a collection's checklist from a
// request like "Lilo & Stitch Funko Pops". Nothing is added until the person ticks what to add, and
// nothing already there is changed.
// Run collectiblesSetup() once from the script editor.
// =========================================================

const COL_VIS = ["Everyone", "Only me", "Chosen people"];
const COL_EDIT = ["Only me", "Me and chosen people"];
const COL_GROUP = ["Series", "Team", "Year", "None"];
const COL_MONEY = ["Price Paid", "Value"];
const COL_AI_MAX = 80;

function collectiblesDef_() {
   return {
      key: "collectibles",
      name: "Collectibles",
      areas: ["collectibles"],
      tables: {
         collections: { tab: "Collections", label: "Collections", id: "Collection ID", prefix: "COL-", kind: "record", area: "collectibles",
            title: r => r["Name"],
            fields: [
               { name: "Name", type: "text", required: true },
               { name: "Category", label: "Type", type: "list", list: "Category", required: true },
               { name: "Sub Type", label: "Sub-type", type: "list", list: "Sub-type" },
               { name: "Theme", label: "Team or franchise", type: "list", list: "Team or franchise" },
               { name: "Trading Cards", label: "Trading cards", type: "bool", hint: "Shows team, position and card numbers." },
               { name: "Maker", type: "text", hint: "Mattel, Funko, Parkside, Topps…" },
               { name: "Year", type: "number" },
               { name: "Group By", label: "Group items by", type: "choice", options: COL_GROUP, default: "Series" },
               { name: "Owner", type: "user", readOnly: true, hidden: true },
               { name: "Visibility", label: "Who can see it", type: "choice", options: COL_VIS, default: "Everyone", required: true },
               { name: "Visible To", label: "Chosen people who can see it", type: "users" },
               { name: "Editing", label: "Who can change it", type: "choice", options: COL_EDIT, default: "Only me", required: true },
               { name: "Editors", label: "Chosen people who can change it", type: "users" },
               { name: "Hide Prices", label: "Hide prices and values from everyone but me", type: "bool" },
               { name: "Cover", label: "Cover photo", type: "file" },
               { name: "Notes", type: "longtext" },
               { name: "AI Request", type: "text", readOnly: true, hidden: true }
            ] },
         items: { tab: "Items", label: "Items", id: "Item ID", prefix: "ITM-", kind: "record", area: "collectibles",
            title: r => [r["Name"], r["Variant"]].filter(Boolean).join(" · "),
            fields: [
               { name: "Collection ID", label: "Collection", type: "ref", ref: "collections", required: true },
               { name: "Number", label: "Number", type: "text", hint: "Card number, Pop number…" },
               { name: "Name", type: "text", required: true },
               { name: "Series", label: "Series or sub-set", type: "text" },
               { name: "Variant", label: "Variant or parallel", type: "text" },
               { name: "Team", type: "text" },
               { name: "Position", type: "text" },
               { name: "Year", type: "number" },
               { name: "UPC", type: "text", hint: "The barcode number on the box" },
               { name: "Box Code", type: "text" },
               { name: "Want", label: "I want this", type: "bool" },
               { name: "Reference Link", label: "Reference image link", type: "url" },
               { name: "Photo", type: "file" },
               { name: "Notes", type: "longtext" },
               { name: "Source", type: "text", readOnly: true },
               { name: "Wish ID", type: "text", readOnly: true, hidden: true }
            ] },
         copies: { tab: "Copies", label: "Copies", id: "Copy ID", prefix: "CPY-", kind: "record", area: "collectibles",
            title: r => r["Copy ID"],
            fields: [
               { name: "Item ID", label: "Item", type: "ref", ref: "items", required: true },
               { name: "Condition", type: "list", list: "Condition" },
               { name: "In Box", type: "choice", options: ["Yes", "No"] },
               { name: "Signed", type: "bool" },
               { name: "Signed Note", label: "Signed by / where", type: "text" },
               { name: "Grader", label: "Graded by", type: "list", list: "Grader" },
               { name: "Grade", type: "text" },
               { name: "Cert Number", label: "Cert number", type: "text" },
               { name: "Room", label: "Kept in (room)", type: "xref", module: "inventory" },
               { name: "Spot", label: "Box, binder or shelf", type: "text" },
               { name: "For Trade", label: "Extra to trade", type: "bool" },
               { name: "Price Paid", type: "money" },
               { name: "Where Bought", type: "text" },
               { name: "Bought Date", type: "date" },
               { name: "Value", label: "Estimated value", type: "money" },
               { name: "Insure", label: "List on Home insurance", type: "bool" },
               { name: "Photo", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "collectibles",
            unique: ["List", "Parent", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Parent", label: "Belongs to", type: "text", hint: "The type (for a sub-type) or sub-type (for a team or franchise) it sits under." },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Category", "Sub-type", "Team or franchise", "Condition", "Grader"],
      orderedLists: ["Condition"],
      rowHidden: colHidden_,
      allow: colAllow_,
      guard: colGuard_,
      xrefOk: (f, v) => colRooms_().indexOf(v) !== -1,
      beforeSave: colBeforeSave_,
      afterSave: colAfterSave_,
      afterDelete: colAfterDelete_,
      home: colHome_,
      actions: {
         load:      { fn: colLoad_ },
         find:      { fn: colFind_ },
         addFound:  { fn: colAddFound_, write: true },
         toggle:    { fn: colToggle_, write: true },
         restoreCopies: { fn: colRestoreCopies_, write: true },
         wish:      { fn: colWish_, write: true },
         shop:      { fn: colShop_, write: true },
         file:      { fn: colServeFile_ },
         upload:    { fn: colUpload_, write: true },
         fileName:  { fn: colFileName_ },
         clearFile: { fn: (req, user) => modClearFileOf_(collectiblesDef_(), req, user), write: true },
         adoptPhoto: { fn: colAdoptPhoto_, write: true },
         webPhotos: { fn: colWebPhotos_ }   // takes the save lock itself, only after the downloads
      }
   };
}

const colKey_ = s => String(s === undefined || s === null ? "" : s).replace(/\s+/g, " ").trim().toLowerCase();
const colIds_ = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
// Card features (team, position, card numbers): the collection's "Trading cards" box; older ones
// named their type "Trading cards – …".
const colIsCards_ = c => !!c && (c["Trading Cards"] === true || /card/i.test(String(c["Category"] || "")));
// The three levels: Type (Category) › Sub-type › Team or franchise (Theme). Each level's choices
// belong to the level above (a list value's Parent); one with no Parent fits under any.
const COL_LEVELS = [["Sub Type", "Sub-type", "Category"], ["Theme", "Team or franchise", "Sub Type"]];
function colCheckLevels_(def, merged) {
   COL_LEVELS.forEach(l => {
      const v = String(merged[l[0]] || ""), up = String(merged[l[2]] || "");
      if (!v) return;
      const rows = modRows_(def, "lists").filter(r => r["List"] === l[1] && String(r["Value"]).toLowerCase() === v.toLowerCase());
      if (!rows.length) return;   // an old value kept on an edit (checked by the list rule on new ones)
      if (!rows.some(r => !r["Parent"] || String(r["Parent"]).toLowerCase() === up.toLowerCase()))
         throw coreError_("INVALID", "“" + v + "” isn't under " + (up ? "“" + up + "”" : "the level above") + ". Pick it again.");
   });
}

// Lookups by ID over every row (deleted too), made once per request per tab.
const COL_IDX = new WeakMap();
function colIndex_(def, tableKey) {
   modRows_(def, tableKey, true);
   const all = MOD_ROWS[def.key + "/" + tableKey] || [];
   let idx = COL_IDX.get(all);
   if (!idx) {
      const id = def.tables[tableKey].id;
      idx = {};
      all.forEach(r => { idx[r[id]] = r; });
      COL_IDX.set(all, idx);
   }
   return idx;
}
function colOfItem_(def, item) { return item ? colIndex_(def, "collections")[item["Collection ID"]] || null : null; }
function colOfCopy_(def, copy) { return copy ? colOfItem_(def, colIndex_(def, "items")[copy["Item ID"]]) : null; }
function colCollectionFor_(def, tableKey, row) {
   if (!row) return null;
   if (tableKey === "collections") return row;
   if (tableKey === "items") return colIndex_(def, "collections")[row["Collection ID"]] || null;
   if (tableKey === "copies") return colOfItem_(def, colIndex_(def, "items")[row["Item ID"]]);
   return null;
}

// ------------------------------------------------------------
// Rules
// ------------------------------------------------------------
function colCanSee_(user, c) {
   if (!c) return false;
   if (user.admin || c["Owner"] === user.id) return true;
   if (c["Editing"] === "Me and chosen people" && colIds_(c["Editors"]).indexOf(user.id) !== -1) return true;   // editors see what they change
   if (c["Visibility"] === "Only me") return false;
   if (c["Visibility"] === "Chosen people") return colIds_(c["Visible To"]).indexOf(user.id) !== -1;
   return true;
}
function colCanChange_(user, c) {
   if (!c || !colCanSee_(user, c)) return false;
   if (!coreCan_(user, "collectibles", "collectibles", "add")) return false;   // viewers change nothing
   if (user.admin || c["Owner"] === user.id) return true;
   return c["Editing"] === "Me and chosen people" && colIds_(c["Editors"]).indexOf(user.id) !== -1;
}
const colShowsPrices_ = (user, c) => !c || c["Hide Prices"] !== true || user.admin || c["Owner"] === user.id;

function colHidden_(tableKey, row, user) {
   if (tableKey === "lists") return false;
   const c = colCollectionFor_(collectiblesDef_(), tableKey, row);
   return !colCanSee_(user, c);
}
// Owners and their chosen editors change their collections' rows whoever added them.
function colAllow_(user, tableKey, op, row, values) {
   if (tableKey === "lists" || (tableKey === "collections" && op === "add")) return false;
   const def = collectiblesDef_(), merged = Object.assign({}, row || {}, values || {});
   return colCanChange_(user, colCollectionFor_(def, tableKey, tableKey === "collections" ? row : merged));
}
function colGuard_(user, tableKey, op, row, values) {
   if (tableKey === "lists" || (tableKey === "collections" && op === "add")) return;
   const def = collectiblesDef_(), merged = Object.assign({}, row || {}, values || {});
   // A collection is judged as it is now; an item or copy that moves needs both ends.
   const targets = tableKey === "collections" ? [row] : [colCollectionFor_(def, tableKey, merged)];
   if (row && tableKey !== "collections") targets.push(colCollectionFor_(def, tableKey, row));
   targets.forEach(c => {
      if (!c) throw coreError_("INVALID", "That collection no longer exists. Refresh and try again.");
      if (!colCanChange_(user, c)) throw coreError_("FORBIDDEN", "Only " + colName_(c["Owner"]) + " can change " + (c["Owner"] === user.id ? "this" : "their") + " collection.");
   });
   if (tableKey === "collections" && op === "delete" && !user.admin && row["Owner"] !== user.id) throw coreError_("FORBIDDEN", "Only " + colName_(row["Owner"]) + " can delete this collection.");
}
function colName_(id) { const u = coreGetUsers_().find(x => x.id === id); return u ? u.name.split(" ")[0] : "the owner"; }

function colBeforeSave_(tableKey, values, before, user, req) {
   const def = collectiblesDef_();
   if (tableKey === "collections") {
      // New: it's the creator's, unless an admin makes it for someone else (req.values.Owner = their user ID).
      const forId = !before && user.admin && req && req.values ? String(req.values["Owner"] || "") : "";
      if (!before) values["Owner"] = forId && coreGetUsers_().some(u => u.id === forId) ? forId : user.id;
      const owner = before ? before["Owner"] : values["Owner"];
      // Only the owner and admins change who sees or changes it (others never get these values to begin with).
      if (before && !user.admin && owner !== user.id) ["Visibility", "Visible To", "Editing", "Editors", "Hide Prices"].forEach(k => { delete values[k]; });
      ["Visible To", "Editors"].forEach(k => { if (k in values) values[k] = colIds_(values[k]).filter(id => id !== owner).join(","); });
      const merged = Object.assign({}, before || {}, values);
      if (merged["Year"] !== "" && merged["Year"] !== undefined && (merged["Year"] < 1900 || merged["Year"] > 2100)) throw coreError_("INVALID", "Year must look like " + vehToday_().slice(0, 4) + ".");
      if (!merged["Sub Type"] && merged["Theme"] && ("Sub Type" in values || "Theme" in values) && modRows_(def, "lists").some(r => r["List"] === "Team or franchise" && r["Value"] === merged["Theme"] && r["Parent"]))
         throw coreError_("INVALID", "Pick a sub-type before the team or franchise.");
      if ("Category" in values || "Sub Type" in values || "Theme" in values) colCheckLevels_(def, merged);
   }
   if (tableKey === "lists") {
      const merged = Object.assign({}, before || {}, values);
      const up = { "Sub-type": "Category", "Team or franchise": "Sub-type" }[merged["List"]];
      if (!up) { if ("Parent" in values) values["Parent"] = ""; }
      else if (merged["Parent"] && !modRows_(def, "lists").some(r => r["List"] === up && String(r["Value"]).toLowerCase() === String(merged["Parent"]).toLowerCase()))
         throw coreError_("INVALID", "“" + merged["Parent"] + "” isn't on the " + (up === "Category" ? "Type" : up) + " list.");
   }
   if (tableKey === "items") {
      const merged = Object.assign({}, before || {}, values);
      if (merged["Year"] !== "" && merged["Year"] !== undefined && (merged["Year"] < 1900 || merged["Year"] > 2100)) throw coreError_("INVALID", "Year must look like " + vehToday_().slice(0, 4) + ".");
      if (!before && !values["Source"]) values["Source"] = "Added by hand";
   }
   if (tableKey === "copies") {
      const merged = Object.assign({}, before || {}, values);
      const c = colCollectionFor_(def, "copies", merged);
      // Someone who can't see prices can't change them either (an empty box isn't a new price).
      if (!colShowsPrices_(user, c)) COL_MONEY.forEach(k => delete values[k]);
      COL_MONEY.forEach(k => { if (values[k] !== undefined && values[k] !== "" && values[k] < 0) throw coreError_("INVALID", k + " can't be less than zero."); });
      // A second (or later) copy starts out as an extra to trade, unless the form said otherwise.
      if (!before && !(req && req.values && "For Trade" in req.values)) {
         values["For Trade"] = modRows_(def, "copies").some(x => x["Item ID"] === merged["Item ID"]);
      }
   }
   return values;
}

// Deleting a collection deletes its items and copies; deleting an item deletes its copies (Admin can restore).
function colAfterDelete_(tableKey, row, user) {
   const def = collectiblesDef_(), now = new Date();
   const kill = (k, rows) => rows.forEach(r => modChange_(def, k, r, { "Deleted": true, "Deleted By": user.id, "Deleted At": now }, user, "Soft delete"));
   if (tableKey === "collections") {
      const items = modRows_(def, "items").filter(i => i["Collection ID"] === row["Collection ID"]);
      const ids = {};
      items.forEach(i => { ids[i["Item ID"]] = true; });
      kill("copies", modRows_(def, "copies").filter(c => ids[c["Item ID"]]));
      kill("items", items);
   }
   if (tableKey === "items") kill("copies", modRows_(def, "copies").filter(c => c["Item ID"] === row["Item ID"]));
   if (tableKey === "items" || tableKey === "copies") colWantSync_(row["Item ID"], user);
}
// "I want this" keeps the item on the collection owner's wishlist (see colWantSync_).
function colAfterSave_(tableKey, id, values, before, user, req) {
   if (tableKey === "items" && "Want" in values && (values["Want"] === true) !== (!!before && before["Want"] === true)) colWantSync_(id, user);
   if (tableKey === "copies" && !before) colWantSync_(values["Item ID"], user);
}

// Rooms from Inventory, for "Kept in".
function colRooms_() {
   try {
      if (!colModuleOn_("inventory")) return [];
      return modListValues_(inventoryDef_(), "Room").filter(v => v.active).map(v => v.value);
   } catch (e) { return []; }
}
function colModuleOn_(key) { const m = coreModules_().find(x => x.key === key); return !!(m && m.spreadsheetId && m.status === "Active"); }

// ------------------------------------------------------------
// Check-off: have it (one copy) or not (its copies go; Undo brings them back)
// ------------------------------------------------------------
// req: { itemId, have } -> { copyId } or { removed: [copy ids] }
function colToggle_(req, user) {
   const def = collectiblesDef_();
   const item = modFind_(def, "items", req.itemId);
   modCheckSeen_(def, "items", item, user);
   const live = modRows_(def, "copies").filter(c => c["Item ID"] === item["Item ID"]);
   if (req.have === true) {
      if (live.length) return { copyId: live[0]["Copy ID"], already: true };
      modRequire_(user, def, def.tables.copies, "add", null, { "Item ID": item["Item ID"] });
      const copyId = modInsert_(def, "copies", { "Item ID": item["Item ID"], "For Trade": false }, user);
      colWantSync_(item["Item ID"], user);
      return { copyId: copyId };
   }
   const now = new Date();
   live.forEach(c => {
      modRequire_(user, def, def.tables.copies, "delete", c, {});
      modChange_(def, "copies", c, { "Deleted": true, "Deleted By": user.id, "Deleted At": now }, user, "Soft delete");
   });
   colWantSync_(item["Item ID"], user);
   return { removed: live.map(c => c["Copy ID"]) };
}
// req: { ids } -> brings back copies taken off by a check-off (Undo).
function colRestoreCopies_(req, user) {
   const def = collectiblesDef_();
   const ids = (Array.isArray(req.ids) ? req.ids : []).slice(0, 50), items = {};
   let n = 0;
   ids.forEach(id => {
      const c = modFind_(def, "copies", id, true);
      modCheckSeen_(def, "copies", c, user);
      if (!c["Deleted"]) return;
      modRequire_(user, def, def.tables.copies, "edit", c, {});
      modChange_(def, "copies", c, { "Deleted": false, "Deleted By": "", "Deleted At": "" }, user, "Restore");
      n++;
      items[c["Item ID"]] = true;
   });
   Object.keys(items).forEach(id => colWantSync_(id, user));
   return { restored: n };
}

// ------------------------------------------------------------
// AI lookup
// ------------------------------------------------------------
// The same item: same number and variant; with no number on either side, same name and variant.
function colSameKey_(r) {
   const num = colKey_(r.number !== undefined ? r.number : r["Number"]).replace(/^#/, "");
   const name = colKey_(r.name !== undefined ? r.name : r["Name"]);
   const v = colKey_(r.variant !== undefined ? r.variant : r["Variant"]);
   return { num: num, name: name, v: v };
}
function colMatch_(items, r) {
   const k = colSameKey_(r);
   return items.find(i => {
      const x = colSameKey_(i);
      if (k.num && x.num) return k.num === x.num && k.v === x.v;
      return k.name === x.name && k.v === x.v;
   }) || null;
}
const colRefLink_ = (c, r) => "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent([c["Maker"], c["Theme"] || c["Name"], r.name, r.variant, r.number ? "#" + r.number : ""].filter(Boolean).join(" "));

// req: { collectionId, q } -> { fits, note, results: [{ number, name, series, variant, team, position, year, exclusive, have }], left }
function colFind_(req, user) {
   const def = collectiblesDef_();
   const c = modFind_(def, "collections", req.collectionId);
   modCheckSeen_(def, "collections", c, user);
   if (!colCanChange_(user, c)) throw coreError_("FORBIDDEN", "Only " + colName_(c["Owner"]) + " can add to this collection.");
   if (!drkAiKey_()) throw coreError_("AI_SETUP", "AI lookup isn't set up yet. Add GEMINI_API_KEY in the script's Project Settings ▸ Script Properties.");
   const q = String(req.q || c["AI Request"] || "").replace(/\s+/g, " ").trim().slice(0, 200);
   if (!q) throw coreError_("INVALID", "Type what to look for, like “Lilo & Stitch Funko Pops”.");
   const about = [c["Name"], c["Category"] ? "type: " + c["Category"] : "", c["Sub Type"] ? "sub-type: " + c["Sub Type"] : "", c["Maker"] ? "maker: " + c["Maker"] : "", c["Theme"] ? "theme: " + c["Theme"] : "", c["Year"] ? "year: " + c["Year"] : ""].filter(Boolean).join("; ");
   const cards = colIsCards_(c);
   const cache = CacheService.getScriptCache();
   const ck = "col_ai_1_" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, colKey_(about + "|" + q), Utilities.Charset.UTF_8)).slice(0, 40);
   let out = null;
   const hit = cache.get(ck);
   if (hit) { try { out = JSON.parse(hit); } catch (e) { out = null; } }
   if (!out) {
      drkAiCount_();
      const prompt = "A family keeps a checklist of a collectible set in an app. The collection is: " + about + ".\n" +
         "They asked to look up: " + q + ".\n" +
         "First decide whether the request is the same kind of collectible as the collection (for example, die-cast cars asked from a Funko Pop collection is not). " +
         "If it is, list every item that was released in that set or line, up to " + COL_AI_MAX + " items, oldest first. Only list real items you are confident were released. " +
         "Never guess: leave a field as an empty string if you are not sure. Do not give prices or web links.\n" +
         "Reply with JSON only: {\"fits\":true,\"note\":\"\",\"items\":[{\"number\":\"\",\"name\":\"\",\"series\":\"\",\"variant\":\"\"," + (cards ? "\"team\":\"\",\"position\":\"\"," : "") + "\"year\":\"\",\"exclusive\":\"\"}]}\n" +
         "fits = false when the request doesn't match the collection (then note says why in one short sentence and items is empty). " +
         "number = the official number (" + (cards ? "card number" : "box or catalog number") + "), without #; series = the series, wave, sub-set or movie; " +
         "variant = the variant, chase, parallel or special finish (empty for the regular one); year = four digits; exclusive = the store or event it was exclusive to, if any.";
      const res = drkGemini_(prompt);
      const clean = s => String(s === undefined || s === null ? "" : s).replace(/\s+/g, " ").trim().slice(0, 120);
      const list = (Array.isArray(res && res.items) ? res.items : []).slice(0, COL_AI_MAX).map(r => {
         const y = Number(String(r.year || "").replace(/\D/g, "").slice(0, 4));
         return { number: clean(r.number).replace(/^#\s*/, ""), name: clean(r.name), series: clean(r.series), variant: clean(r.variant),
            team: cards ? clean(r.team) : "", position: cards ? clean(r.position) : "", year: y >= 1900 && y <= 2100 ? y : "", exclusive: clean(r.exclusive) };
      }).filter(r => r.name);
      out = { fits: res && res.fits !== false, note: clean(res && res.note), results: list };
      try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) { /* not cached */ }
   }
   const have = modRows_(def, "items").filter(i => i["Collection ID"] === c["Collection ID"]);
   const seen = [];
   out.results = (out.fits ? out.results : []).filter(r => {
      const k = JSON.stringify(colSameKey_(r));
      if (seen.indexOf(k) !== -1) return false;
      seen.push(k);
      return true;
   }).map(r => { const m = colMatch_(have, r); return Object.assign({}, r, { have: m ? m["Item ID"] : "" }); });
   return { q: q, fits: out.fits, note: out.fits ? "" : (out.note || "That doesn't look like the same kind of collectible as this collection."), results: out.results, left: Math.max(0, DRK_AI.daily - drkAiUsedToday_()) };
}

// req: { collectionId, q, items: [results picked] } -> { added: n, skipped: n }
function colAddFound_(req, user) {
   const def = collectiblesDef_();
   const c = modFind_(def, "collections", req.collectionId);
   modCheckSeen_(def, "collections", c, user);
   modRequire_(user, def, def.tables.items, "add", null, { "Collection ID": c["Collection ID"] });
   const have = modRows_(def, "items").filter(i => i["Collection ID"] === c["Collection ID"]);
   const clean = s => String(s === undefined || s === null ? "" : s).replace(/\s+/g, " ").trim().slice(0, 120);
   // An admin can import a checked list from elsewhere: req.source names it, and each item may carry its own https link.
   const src = user.admin && clean(req.source) ? clean(req.source).slice(0, 80) : "AI lookup " + vehToday_();
   const rows = [];
   let skipped = 0;
   (Array.isArray(req.items) ? req.items : []).slice(0, COL_AI_MAX).forEach(r => {
      const x = { number: clean(r.number).replace(/^#\s*/, ""), name: clean(r.name), series: clean(r.series), variant: clean(r.variant), team: clean(r.team), position: clean(r.position), exclusive: clean(r.exclusive) };
      const link = user.admin && /^https:\/\/[^\s"<>]+$/i.test(String(r.link || "")) ? String(r.link).slice(0, 500) : "";
      const y = Number(r.year);
      if (!x.name) return;
      if (colMatch_(have.concat(rows.map(z => ({ "Number": z["Number"], "Name": z["Name"], "Variant": z["Variant"] }))), x)) { skipped++; return; }
      rows.push({ "Collection ID": c["Collection ID"], "Number": x.number, "Name": x.name, "Series": x.series, "Variant": x.variant,
         "Team": x.team, "Position": x.position, "Year": y >= 1900 && y <= 2100 ? y : "", "Want": false,
         "Reference Link": link || colRefLink_(c, x), "Notes": x.exclusive ? "Exclusive: " + x.exclusive : "", "Source": src });
   });
   if (rows.length) modBulkInsert_(def, "items", rows, user);
   const q = String(req.q || "").replace(/\s+/g, " ").trim().slice(0, 200);
   if (q && q !== c["AI Request"]) modChange_(def, "collections", c, { "AI Request": q }, user, "AI lookup");
   return { added: rows.length, skipped: skipped };
}

// ------------------------------------------------------------
// Links to other modules
// ------------------------------------------------------------
// req: { itemId } -> marks it "I want this", which puts it on the collection owner's wishlist.
function colWish_(req, user) {
   const def = collectiblesDef_();
   const item = modFind_(def, "items", req.itemId);
   modCheckSeen_(def, "items", item, user);
   if (!colModuleOn_("gifts") || typeof giftsDef_ !== "function") throw coreError_("INVALID", "Wishlist & Gifts isn't set up.");
   const c = colOfItem_(def, item);
   if (!c || c["Owner"] !== user.id) throw coreError_("FORBIDDEN", "Only " + colName_(c && c["Owner"]) + " can put this on their wishlist.");
   modRequire_(user, def, def.tables.items, "edit", item, { "Want": true });
   const already = item["Want"] === true && !!colWishOf_(item);
   if (item["Want"] !== true) modChange_(def, "items", item, { "Want": true }, user, "Want");
   const wishId = colWantSync_(item["Item ID"], user);
   return { wishId: wishId, already: already };
}

// Keeps an item's wish in step with "I want this", on the wishlist of whoever owns the collection:
//   marked Want and not collected -> on the wishlist (added if missing, put back if it was "Got it");
//   collected (a copy added)      -> the wish becomes "Got it";
//   Want taken off or item gone   -> the wish comes off, unless someone has already claimed it.
// Returns the wish ID it's linked to ("" if none).
function colWishOf_(item) {
   const c = colOfItem_(collectiblesDef_(), item);
   if (!item["Wish ID"] || !c) return null;
   return modRows_(giftsDef_(), "wishes").find(w => w["Wish ID"] === item["Wish ID"] && w["Owner"] === c["Owner"]) || null;
}
function colWantSync_(itemId, user) {
   if (!itemId || typeof giftsDef_ !== "function" || !colModuleOn_("gifts")) return "";
   const def = collectiblesDef_(), gd = giftsDef_();
   const item = modRows_(def, "items", true).find(i => i["Item ID"] === itemId);
   const c = item && colOfItem_(def, item);
   if (!item || !c || !c["Owner"]) return "";
   const have = !item["Deleted"] && modRows_(def, "copies").some(x => x["Item ID"] === itemId);
   const want = item["Want"] === true && !item["Deleted"] && !have;
   const w = colWishOf_(item);
   if (want) {
      if (w) { if (w["Status"] !== "Wanted") modChange_(gd, "wishes", w, { "Status": "Wanted" }, user, "Wanted again"); return w["Wish ID"]; }
      const id = modInsert_(gd, "wishes", { "Item": [item["Name"], item["Variant"]].filter(Boolean).join(" – ").slice(0, 150), "Owner": c["Owner"], "Status": "Wanted",
         "Details": [c["Name"], item["Number"] ? "#" + item["Number"] : "", item["Series"]].filter(Boolean).join(" · ").slice(0, 150),
         "Photo": item["Photo"] || "", "Notes": "From Collectibles (" + item["Item ID"] + ")" }, user);
      modChange_(def, "items", item, { "Wish ID": id }, user, "Add to wishlist");
      return id;
   }
   if (!w || w["Status"] !== "Wanted") return w ? w["Wish ID"] : "";
   if (have) { modChange_(gd, "wishes", w, { "Status": "Got it" }, user, "Got it"); return w["Wish ID"]; }
   if (gftClaimOf_(gd, w)) return w["Wish ID"];   // someone's already getting it: leave it be
   modChange_(gd, "wishes", w, { "Deleted": true, "Deleted By": user.id, "Deleted At": new Date() }, user, "Soft delete");
   if (!item["Deleted"]) modChange_(def, "items", item, { "Wish ID": "" }, user, "Off wishlist");
   return "";
}
// Every item marked Want, onto its owner's wishlist (run once by wishlistUpdate()).
function colWantSyncAll_(user) {
   const def = collectiblesDef_();
   let n = 0;
   modRows_(def, "items").filter(i => i["Want"] === true && !i["Wish ID"]).forEach(i => { if (colWantSync_(i["Item ID"], user)) n++; });
   return n;
}
// req: { itemIds } -> on the Shopping List.
function colShop_(req, user) {
   const def = collectiblesDef_();
   if (!colModuleOn_("shopping") || typeof shoppingAddMany_ !== "function") throw coreError_("INVALID", "The Shopping List isn't set up.");
   const ids = (Array.isArray(req.itemIds) ? req.itemIds : []).slice(0, 100);
   const idx = colIndex_(def, "items");
   const list = ids.map(id => idx[id]).filter(i => i && !i["Deleted"] && !colHidden_("items", i, user)).map(i => {
      const c = colOfItem_(def, i);
      return { item: [i["Name"], i["Variant"], i["Number"] ? "#" + i["Number"] : "", c ? "(" + c["Name"] + ")" : ""].filter(Boolean).join(" ").slice(0, 150) };
   });
   if (!list.length) throw coreError_("INVALID", "Nothing to add.");
   const res = shoppingAddMany_({ items: list }, user);
   return { added: res.added, already: res.skipped.length };
}
// Insured copies this person can see, for the Insurance module (Home policies).
function colInsuredSummary_(user) {
   const def = collectiblesDef_();
   if (!coreCan_(user, "collectibles", "collectibles", "view")) return null;
   const copies = modRows_(def, "copies").filter(c => c["Insure"] === true && !colHidden_("copies", c, user));
   return { count: copies.length, value: Math.round(copies.reduce((s, c) => s + (colShowsPrices_(user, colOfCopy_(def, c)) ? Number(c["Value"]) || 0 : 0), 0) * 100) / 100 };
}

// ------------------------------------------------------------
// Files (photos): Drive ▸ Collectibles ▸ Photos
// ------------------------------------------------------------
function colFolders_() {
   const id = PropertiesService.getScriptProperties().getProperty("COL_PHOTOS_FOLDER");
   if (!id) throw coreError_("SETUP", "Collectibles photos aren't set up. Run collectiblesSetup().");
   return { collections: { id: id, label: "Cover" }, items: { id: id, label: "Photo" }, copies: { id: id, label: "Copy" } };
}
function colNameOf_(row) {
   const def = collectiblesDef_();
   if (row["Copy ID"] && row["Item ID"] !== undefined) { const i = colIndex_(def, "items")[row["Item ID"]]; return (i ? [i["Name"], i["Variant"]].filter(Boolean).join(" ") : "") + " " + row["Copy ID"]; }
   if (row["Item ID"]) { const c = colIndex_(def, "collections")[row["Collection ID"]]; return (c ? c["Name"] + " – " : "") + [row["Name"], row["Variant"]].filter(Boolean).join(" "); }
   return row["Name"] || row["Collection ID"] || "";
}
function colUpload_(req, user) {
   const def = collectiblesDef_();
   const row = modFind_(def, req.table, req.id);
   modCheckSeen_(def, req.table, row, user);
   return modUploadTo_(def, colFolders_(), req, user, colNameOf_, () => vehToday_());
}
// req: { itemId, fileId } -> moves a photo that's already in Drive into Collectibles ▸ Photos and makes it the item's Photo.
// Admins only. The file keeps its bytes; it's renamed the way an upload would be.
function colAdoptPhoto_(req, user) {
   if (!user.admin) throw coreError_("FORBIDDEN", "Only an admin can move a Drive photo in.");
   const def = collectiblesDef_(), folders = colFolders_();
   const item = modFind_(def, "items", req.itemId);
   modRequire_(user, def, def.tables.items, "edit", item, {});
   const fileId = String(req.fileId || "");
   if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw coreError_("BAD_REQUEST", "Unknown file.");
   let file;
   try { file = DriveApp.getFileById(fileId); } catch (e) { throw coreError_("NOT_FOUND", "That file couldn't be found in Drive."); }
   const mime = file.getMimeType();
   if (!MOD_FILE_TYPES[mime]) throw coreError_("INVALID", "Use a photo (JPG, PNG) or a PDF.");
   file.moveTo(DriveApp.getFolderById(folders.items.id));
   file.setName(modFileName_("", modUploadBase_(def, folders, { table: "items", field: "Photo" }, item, colNameOf_, () => vehToday_()), mime));
   file.setDescription(item["Item ID"] + " · moved in by " + user.name + " (" + user.id + ") via Ayers Household");
   const url = "https://drive.google.com/file/d/" + fileId + "/view";
   modChange_(def, "items", item, { "Photo": url }, user, "Add file");
   const w = colWishOf_(modFind_(def, "items", item["Item ID"]));
   if (w && !w["Photo"]) modChange_(giftsDef_(), "wishes", w, { "Photo": url }, user, "Add file");
   return { url: url };
}
// req: { items: [{ itemId, url }], test } -> { results: [{ itemId, ok, url | skipped | error, bytes, type }] }
// Copies pictures from the web straight into Collectibles ▸ Photos and makes each one its item's Photo.
// Admins only, COL_WEB_MAX at a time, only from COL_WEB_HOSTS. Items that already have a Photo are skipped,
// so a long run can stop and pick up again. test: true saves each file, reads it back and puts it in
// Drive's trash; no item is looked up or changed.
const COL_WEB_MAX = 20;
const COL_WEB_BYTES = 8 * 1024 * 1024;
const COL_WEB_HOSTS = ["funko.com", "www.funko.com", "static.wikia.nocookie.net"];
function colWebUrlOk_(url) {
   const m = /^https:\/\/([a-z0-9.-]+)\/[^\s"<>\\]*$/i.exec(url);
   return !!m && url.length <= 1000 && COL_WEB_HOSTS.indexOf(m[1].toLowerCase()) !== -1;
}
// The picture type from its first bytes (what the site says it is can be wrong); "" if it isn't a JPG, PNG or WebP.
function colPicType_(bytes) {
   const b = bytes.slice(0, 12).map(x => x & 255), at = (i, str) => str.split("").every((ch, n) => b[i + n] === ch.charCodeAt(0));
   if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
   if (b[0] === 137 && at(1, "PNG")) return "image/png";
   if (at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
   return "";
}
function colWebPhotos_(req, user) {
   if (!user.admin) throw coreError_("FORBIDDEN", "Only an admin can copy pictures from the web.");
   const list = Array.isArray(req.items) ? req.items : [];
   if (!list.length || list.length > COL_WEB_MAX) throw coreError_("BAD_REQUEST", "Send 1 to " + COL_WEB_MAX + " pictures at a time.");
   const def = collectiblesDef_(), test = req.test === true, folders = colFolders_();
   const folder = DriveApp.getFolderById(folders.items.id);
   const byId = {}, seen = {};
   if (!test) modRows_(def, "items").forEach(i => { byId[i["Item ID"]] = i; });
   const results = list.map(x => {
      const r = { itemId: String((x && x.itemId) || ""), ok: false }, url = String((x && x.url) || "");
      if (!colWebUrlOk_(url)) r.error = "That site or link isn't allowed.";
      else if (!test && !byId[r.itemId]) r.error = "No such item.";
      else if (!test && seen[r.itemId]) r.error = "Listed twice.";
      else if (!test && byId[r.itemId]["Photo"]) { r.ok = true; r.skipped = true; }
      else r.from = url;
      seen[r.itemId] = true;
      return r;
   });
   const want = results.filter(r => r.from);
   const ask = r => ({ url: r.from, muteHttpExceptions: true, followRedirects: false });
   let got = [];
   if (want.length) {
      // One bad address fails a whole fetchAll, so then they're fetched one by one.
      try { got = UrlFetchApp.fetchAll(want.map(ask)); }
      catch (e) { got = want.map(r => { try { return UrlFetchApp.fetch(r.from, { muteHttpExceptions: true, followRedirects: false }); } catch (e2) { return null; } }); }
   }
   const saved = [];
   want.forEach((r, n) => {
      const res = got[n];
      delete r.from;
      if (!res) { r.error = "The picture couldn't be reached."; return; }
      if (res.getResponseCode() !== 200) { r.error = "The site answered " + res.getResponseCode() + "."; return; }
      const bytes = res.getContent(), type = colPicType_(bytes);
      r.bytes = bytes.length; r.type = type;
      if (!type) { r.error = "That isn't a JPG, PNG or WebP picture."; return; }
      if (bytes.length > COL_WEB_BYTES) { r.error = "That picture is too large."; return; }
      try {
         const item = byId[r.itemId];
         const base = test ? "TEST web picture " + (n + 1) : modUploadBase_(def, folders, { table: "items", field: "Photo" }, item, colNameOf_, () => vehToday_());
         const file = folder.createFile(Utilities.newBlob(bytes, type, modFileName_("", base, type)));
         if (test) {
            try { r.ok = file.getSize() === bytes.length && file.getMimeType() === type; if (!r.ok) r.error = "Drive's copy doesn't match."; }
            finally { file.setTrashed(true); }
            return;
         }
         saved.push({ r: r, file: file });
         file.setDescription(r.itemId + " · copied from the web by " + user.name + " (" + user.id + ") via Ayers Household");
      } catch (e) { r.error = "Drive couldn't save it."; }
   });
   const ready = saved.filter(s => !s.r.error);
   try {
      if (ready.length) coreWrite_(() => {
         // Read again under the lock: someone may have added a photo or deleted the item meanwhile.
         const now = {}, sheet = modSheet_(def, def.tables.items);
         coreGridDirty_(sheet);
         modForget_(def, "items");
         modRows_(def, "items").forEach(i => { now[i["Item ID"]] = i; });
         ready.forEach(s => {
            const item = now[s.r.itemId];
            if (!item) { s.r.error = "No such item."; return; }
            if (item["Photo"]) { s.r.ok = true; s.r.skipped = true; return; }
            const url = "https://drive.google.com/file/d/" + s.file.getId() + "/view";
            s.used = true;   // from here the item may link the file, so it's never trashed
            coreWriteChanges_(sheet, item._row, item, { "Photo": url, "Updated By": user.id, "Updated At": new Date() });
            s.r.ok = true; s.r.url = url;
            const w = colWishOf_(item);
            if (w && !w["Photo"]) modChange_(giftsDef_(), "wishes", w, { "Photo": url }, user, "Add file");
         });
         modForget_(def, "items");
         const done = ready.filter(s => s.r.url).map(s => s.r.itemId);
         if (done.length) modLog_(def, user, "Add file", def.tables.items.label, done.length + " pictures from the web", done.join(", "));
      });
   } finally {
      saved.filter(s => !s.used).forEach(s => { try { s.file.setTrashed(true); } catch (e) { /* left in Photos */ } });
   }
   return { results: results };
}
// Run from the script editor to check the step above: two real pictures and two that must be refused. Changes no items.
function webPhotosTest() {
   const user = coreGetUsers_().find(u => u.id === "USR-1");
   const out = colWebPhotos_({ test: true, items: [
      { itemId: "funko.com", url: "https://funko.com/dw/image/v2/BGTS_PRD/on/demandware.static/-/Sites-funko-master-catalog/default/dw1f8ace6f/images/funko/upload/1/86634_POPDisney_Zootopia2_JudyHopps_GLAM-WEB.png?sw=800&sh=800" },
      { itemId: "fan wiki", url: "https://static.wikia.nocookie.net/funko/images/1/19/Judy_361-FunkoweenFunkoPop_DigitalReleaseLE1900Pcs.png/revision/latest?cb=20250603093949" },
      { itemId: "other site (must fail)", url: "https://example.com/a.png" },
      { itemId: "not a picture (must fail)", url: "https://funko.com/robots.txt" }
   ] }, Object.assign({}, user, { admin: true }));
   console.log(JSON.stringify(out.results, null, 1));
}
function colFileName_(req, user) {
   const def = collectiblesDef_(), folders = colFolders_();
   if (!folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, folders, req, row, colNameOf_, () => vehToday_()));
}
// Like modServeFile_, but only files on collections this person can see.
function colServeFile_(req, user) {
   const def = collectiblesDef_();
   const fileId = String(req.fileId || "");
   if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw coreError_("BAD_REQUEST", "Unknown file.");
   if (!coreCan_(user, "collectibles", "collectibles", "view")) throw coreError_("FORBIDDEN", "You don't have access to Collectibles.");
   modPrefetch_(def);
   const found = ["collections", "items", "copies"].some(k => {
      const fields = def.tables[k].fields.filter(f => f.type === "file").map(f => f.name);
      return modRows_(def, k).some(r => fields.some(n => String(r[n] || "").indexOf("/d/" + fileId + "/") !== -1) && !colHidden_(k, r, user));
   });
   if (!found) throw coreError_("NOT_FOUND", "That file isn't linked to anything you can see.");
   return modFileOut_(fileId, req);
}

// ------------------------------------------------------------
// Load and Home: only what this person may see
// ------------------------------------------------------------
function colLoad_(req, user) {
   const def = collectiblesDef_();
   if (!coreCan_(user, "collectibles", "collectibles", "view")) throw coreError_("FORBIDDEN", "You don't have access to Collectibles.");
   modPrefetch_(def);
   const cols = modRows_(def, "collections").filter(c => colCanSee_(user, c));
   const seenCol = {}, priced = {};
   cols.forEach(c => { seenCol[c["Collection ID"]] = true; priced[c["Collection ID"]] = colShowsPrices_(user, c); });
   const items = modRows_(def, "items").filter(i => seenCol[i["Collection ID"]]);
   const itemCol = {};
   items.forEach(i => { itemCol[i["Item ID"]] = i["Collection ID"]; });
   const copies = modRows_(def, "copies").filter(c => itemCol[c["Item ID"]]).map(c => {
      if (priced[itemCol[c["Item ID"]]]) return c;
      const o = Object.assign({}, c);
      COL_MONEY.forEach(k => { o[k] = ""; });
      return o;
   });
   // Who else sees or changes a collection is only the owner's (and admins') business.
   const shownCols = cols.map(c => user.admin || c["Owner"] === user.id ? c : Object.assign({}, c, { "Visible To": "", "Editors": "" }));
   // Wishes this person made from their items, to show "On wishlist".
   let wishes = {};
   try {
      if (colModuleOn_("gifts") && coreCan_(user, "gifts", "wishlists", "view")) {
         modRows_(giftsDef_(), "wishes").filter(w => w["Owner"] === user.id).forEach(w => { wishes[w["Wish ID"]] = w["Status"]; });
      }
   } catch (e) { wishes = {}; }
   return {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), me: user.id, admin: !!user.admin,
      users: coreGetUsers_().filter(u => u.active).map(u => ({ id: u.id, name: u.name })),
      collections: shownCols, items: items, copies: copies, lists: modRows_(def, "lists"),
      noPrices: Object.keys(priced).filter(k => !priced[k]),
      canChange: cols.filter(c => colCanChange_(user, c)).map(c => c["Collection ID"]),
      rooms: colRooms_(), wishes: wishes,
      links: { gifts: colModuleOn_("gifts") && coreCan_(user, "gifts", "wishlists", "add"), shopping: colModuleOn_("shopping") && coreCan_(user, "shopping", "list", "add") },
      ai: { ready: !!drkAiKey_(), left: Math.max(0, DRK_AI.daily - drkAiUsedToday_()), daily: DRK_AI.daily }
   };
}

// Tile: "3 collections · 75 of 120". Nothing for Due Soon.
function colHome_(user) {
   const out = { dueSoon: [] }, def = collectiblesDef_();
   if (!coreCan_(user, "collectibles", "collectibles", "view")) return out;
   modPrefetch_(def);
   const mine = modRows_(def, "collections").filter(c => c["Owner"] === user.id);
   if (!mine.length) return out;
   const ids = {};
   mine.forEach(c => { ids[c["Collection ID"]] = true; });
   const items = modRows_(def, "items").filter(i => ids[i["Collection ID"]]);
   const have = {};
   modRows_(def, "copies").forEach(c => { have[c["Item ID"]] = true; });
   out.summary = mine.length + (mine.length === 1 ? " collection" : " collections") + " · " + items.filter(i => have[i["Item ID"]]).length + " of " + items.length;
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Makes the Drive folder, a Photos
// folder and the spreadsheet, adds the module, its area and starting access, and fills the lists.
// Starting access: Brittany Editor; Jasper, Connor and Toby Data Entry.
// ------------------------------------------------------------
const COL_SEED = {
   lists: {
      "Category": ["Baseball", "Die-cast", "Funko Pop", "Hockey", "Loungefly", "Soccer", "Other"],
      "Condition": ["Mint", "Near mint", "Excellent", "Very good", "Good", "Fair", "Poor"],
      "Grader": ["BGS", "CGC", "PSA", "SGC", "Other"]
   },
   areas: [["collectibles", "Collectibles", 10, "Each person's collections, their checklists and copies"]],
   access: [["USR-2", "", "Editor"], ["USR-3", "", "Data Entry"], ["USR-4", "", "Data Entry"], ["USR-5", "", "Data Entry"]]
};
function collectiblesSetup() {
   const out = [], T = CORE_CONFIG.tabs;
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const forget = () => { CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null; };
   const mods = coreSheet_(T.modules), findRow = () => coreTable_(T.modules).rows.find(r => r["Module Key"] === "collectibles");
   if (!findRow()) {
      coreAppendRow_(mods, { "Module Key": "collectibles", "Module Name": "Collectibles", "Status": "Off", "Sort": 87,
         "Description": "Collections and checklists: cards, Funko Pops, die-cast and more." });
      out.push("Module added");
      forget();
   }
   const row = findRow(), mh = coreHeaderMap_(mods).map;
   let folderId = String(row["Folder ID"] || "").trim(), ssId = String(row["Spreadsheet ID"] || "").trim();
   if (!folderId) {
      folderId = DriveApp.getFolderById(SETUP_FOLDERS.root).createFolder("Collectibles").getId();
      mods.getRange(row._row, mh["folder id"]).setValue(folderId);
      SpreadsheetApp.flush();
      out.push("Folder made");
   }
   if (!ssId) {
      ssId = SpreadsheetApp.create("Ayers Household - Collectibles").getId();
      mods.getRange(row._row, mh["spreadsheet id"]).setValue(ssId);
      SpreadsheetApp.flush();
      out.push("Spreadsheet made");
   }
   const file = DriveApp.getFileById(ssId), folder = DriveApp.getFolderById(folderId);
   const parents = file.getParents();
   if (!parents.hasNext() || parents.next().getId() !== folderId) file.moveTo(folder);
   const props = PropertiesService.getScriptProperties();
   if (!props.getProperty("COL_PHOTOS_FOLDER")) {
      props.setProperty("COL_PHOTOS_FOLDER", folder.createFolder("Photos").getId());
      out.push("Photos folder made");
   }
   forget();

   const def = collectiblesDef_();
   modBuildTabs_(def);
   const have = modRows_(def, "lists", true).map(r => r["List"]), lists = [];
   Object.keys(COL_SEED.lists).forEach(l => {
      if (have.indexOf(l) === -1) COL_SEED.lists[l].forEach((v, i) => lists.push({ "List": l, "Value": v, "Sort": l === "Condition" ? i + 1 : "" }));
   });
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);

   const haveAreas = coreAreas_().filter(a => a.module === "collectibles").map(a => a.key);
   COL_SEED.areas.filter(a => haveAreas.indexOf(a[0]) === -1).forEach(a =>
      coreAppendRow_(coreSheet_(T.areas), { "Module Key": "collectibles", "Area Key": a[0], "Area Name": a[1], "Sort": a[2], "Description": a[3] }));
   if (!coreGetPerms_().some(p => p.module === "collectibles")) {
      const users = coreGetUsers_(true);
      COL_SEED.access.forEach(a => {
         const u = users.find(x => x.id === a[0]);
         if (!u) return;
         coreAppendRow_(coreSheet_(T.perms), { "User ID": a[0], "Module Key": "collectibles", "Area Key": a[1], "Role": a[2] });
         coreLog_(owner, "core", "Permissions", u.name, "Collectibles" + (a[1] ? " / " + a[1] : ""), "Role: " + a[2], true);
         out.push(u.name + ": " + a[2]);
      });
   }
   if (String(row["Status"] || "").trim() !== "Active") { mods.getRange(row._row, mh["status"]).setValue("Active"); out.push("Module on"); }
   forget();
   coreFlushLog_();
   SpreadsheetApp.flush();
   out.push(drkAiKey_() ? "AI lookup key found" : "AI lookup: add GEMINI_API_KEY in Project Settings ▸ Script Properties");
   console.log("Collectibles setup done | " + out.join(" | "));
   return out.join(" | ");
}
