// =========================================================
// AYERS HOUSEHOLD - ELECTRICAL PANEL MODULE
// =========================================================
// Data lives in the "Ayers Household - Electrical Panel" spreadsheet (made by electricalSetup()).
//
//   Panels     the main panel and any subpanels. A subpanel names the breaker that feeds it.
//   Breakers   one row per breaker handle, where it sits: space number plus handle position
//              ("" = the whole space, "a" = top handle, "b" = bottom handle of a tandem).
//              Handles tied together (2-pole, or a quad's outer / inner pair) name each other in
//              Joined With; both sides are kept in step here.
//   Controls   what each breaker controls: room (the shared Inventory room list), what / where,
//              how many, protection, a linked Inventory item.
//   Log        tests, trips and changes, by breaker. Layout changes are logged here on their own.
//   Lists      Control Type, Protection, Brand.
//
// Access: Chris and Brittany change things; everyone else views.
// Run electricalSetup() once from the script editor.
// =========================================================

const EP_POS = ["a", "b"];
const EP_LOG_KINDS = ["Test", "Trip", "Change", "Note"];
const EP_WATCH = ["Label", "Amps", "Space", "Position", "Joined With", "Brand", "Backfed"];

function electricalDef_() {
   return {
      key: "electrical",
      name: "Electrical Panel",
      areas: ["panel"],
      tables: {
         panels: { tab: "Panels", label: "Panels", id: "Panel ID", prefix: "PNL-", kind: "record", area: "panel",
            title: r => r["Name"],
            fields: [
               { name: "Name", type: "text", required: true },
               { name: "Kind", type: "choice", options: ["Main", "Subpanel"], default: "Main", required: true },
               { name: "Fed From", label: "Fed from (breaker in another panel)", type: "ref", ref: "breakers" },
               { name: "Location", type: "text", hint: "Garage, east wall…" },
               { name: "Make", label: "Make and model", type: "text" },
               { name: "Main Amps", label: "Main breaker (amps)", type: "number" },
               { name: "Main Note", label: "Main breaker note", type: "text", hint: "Service disconnect, brand…" },
               { name: "Spaces", label: "Breaker spaces", type: "number", required: true, default: 20 },
               { name: "Columns", type: "number", default: 1, hint: "1, or 2 (odd numbers left, even right)" },
               { name: "Space Height", label: "Space height (inches)", type: "number", hint: "Measure the top of space 1 to the top of space 11 and divide by 10. Used for strip labels." },
               { name: "Photo", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         breakers: { tab: "Breakers", label: "Breakers", id: "Breaker ID", prefix: "BRK-", kind: "record", area: "panel",
            title: r => epSlot_(r) + " " + r["Label"],
            fields: [
               { name: "Panel ID", label: "Panel", type: "ref", ref: "panels", required: true },
               { name: "Space", type: "number", required: true },
               { name: "Position", label: "Handle", type: "choice", options: EP_POS, hint: "Blank = the whole space; a = top, b = bottom" },
               { name: "Label", type: "text", required: true },
               { name: "Amps", type: "number" },
               { name: "Joined With", label: "Handle joined with", type: "ref", ref: "breakers" },
               { name: "Brand", type: "list", list: "Brand" },
               { name: "Backfed", label: "Backfed (solar) · lock position", type: "bool" },
               { name: "Confirm", label: "Label needs confirming", type: "bool" },
               { name: "Protection", type: "list", list: "Protection" },
               { name: "Printed Label", label: "What the door label says", type: "text" },
               { name: "Wire", type: "text", hint: "12 AWG copper…" },
               { name: "Dedicated", label: "Dedicated circuit", type: "bool" },
               { name: "Home Project", label: "Linked home project", type: "xref", module: "home" },
               { name: "Photo", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         controls: { tab: "Controls", label: "What It Controls", id: "Control ID", prefix: "CTL-", kind: "record", area: "panel",
            title: r => [r["Type"], r["What"], r["Room"]].filter(Boolean).join(" · "),
            fields: [
               { name: "Breaker ID", label: "Breaker", type: "ref", ref: "breakers", required: true },
               { name: "Type", type: "list", list: "Control Type", required: true },
               { name: "Room", type: "xref", module: "inventory" },
               { name: "What", label: "What / where", type: "text", hint: "N wall by window, ceiling opener outlet…" },
               { name: "Count", label: "How many", type: "number", default: 1 },
               { name: "Protection", type: "list", list: "Protection" },
               { name: "Inventory Item", label: "Linked Inventory item", type: "xref", module: "inventory" },
               { name: "Confirmed", label: "Confirmed by turning the breaker off", type: "bool" },
               { name: "Photo", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         log: { tab: "Log", label: "Log", id: "Log ID", prefix: "ELG-", kind: "record", area: "panel",
            title: r => [r["Kind"], vehNiceDate_(epIso_(r["Date"]))].filter(Boolean).join(" · "),
            fields: [
               { name: "Breaker ID", label: "Breaker", type: "ref", ref: "breakers", required: true },
               { name: "Date", type: "date", required: true },
               { name: "Kind", type: "choice", options: EP_LOG_KINDS, default: "Test", required: true },
               { name: "Note", type: "longtext" },
               { name: "Photo", type: "file" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "panel",
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Control Type", "Protection", "Brand"],
      xrefOk: epXrefOk_,
      beforeSave: epBeforeSave_,
      afterSave: epAfterSave_,
      afterDelete: epAfterDelete_,
      home: epHome_,
      actions: {
         load:      { fn: epLoad_ },
         saveSpace: { fn: epSaveSpace_, write: true },
         moveSpace: { fn: epMoveSpace_, write: true },
         file:      { fn: (req, user) => modServeFile_(electricalDef_(), req, user) },
         upload:    { fn: epUpload_, write: true },
         fileName:  { fn: epFileName_ },
         clearFile: { fn: (req, user) => modClearFileOf_(electricalDef_(), req, user), write: true }
      }
   };
}

const epSlot_ = r => String(r["Space"] === undefined ? "" : r["Space"]) + String(r["Position"] || "");
const epIso_ = v => vehIso_(v);
const epNum_ = v => v === "" || v === null || v === undefined ? NaN : Number(v);
function epModuleOn_(key) { const m = coreModules_().find(x => x.key === key); return !!(m && m.spreadsheetId && m.status === "Active"); }

// ------------------------------------------------------------
// Links to other modules
// ------------------------------------------------------------
function epRooms_() {
   try { return epModuleOn_("inventory") ? modListValues_(inventoryDef_(), "Room").filter(v => v.active).map(v => v.value) : []; }
   catch (e) { return []; }
}
function epInvItems_() {
   try { return epModuleOn_("inventory") ? modRows_(inventoryDef_(), "items").map(r => ({ id: r["Item ID"], name: r["Name"], room: r["Room"] || "" })) : []; }
   catch (e) { return []; }
}
function epProjects_() {
   try { return epModuleOn_("home") ? modRows_(homeDef_(), "projects").map(r => ({ id: r["Project ID"], name: r["Name"] })) : []; }
   catch (e) { return []; }
}
function epXrefOk_(f, v) {
   if (f.name === "Room") return epRooms_().indexOf(v) !== -1;
   if (f.name === "Inventory Item") return epInvItems_().some(x => x.id === v);
   if (f.name === "Home Project") return epProjects_().some(x => x.id === v);
   return false;
}

// ------------------------------------------------------------
// Rules
// ------------------------------------------------------------
function epLive_(def, panelId) { return modRows_(def, "breakers").filter(b => b["Panel ID"] === panelId); }

function epBeforeSave_(tableKey, values, before, user, req) {
   const def = electricalDef_(), merged = Object.assign({}, before || {}, values);
   if (tableKey === "panels") {
      const n = epNum_(merged["Spaces"]), cols = merged["Columns"] === "" || merged["Columns"] === undefined ? 1 : epNum_(merged["Columns"]);
      if (!(n >= 1 && n <= 84 && n === Math.floor(n))) throw coreError_("INVALID", "Breaker spaces must be a whole number from 1 to 84.");
      if (cols !== 1 && cols !== 2) throw coreError_("INVALID", "Columns must be 1 or 2.");
      if (merged["Columns"] === "" || merged["Columns"] === undefined) values["Columns"] = 1;
      const h = epNum_(merged["Space Height"]);
      if (merged["Space Height"] !== "" && merged["Space Height"] !== undefined && !(h >= 0.4 && h <= 3)) throw coreError_("INVALID", "Space height must be between 0.4 and 3 inches.");
      if (merged["Main Amps"] !== "" && merged["Main Amps"] !== undefined && !(epNum_(merged["Main Amps"]) > 0)) throw coreError_("INVALID", "Main breaker amps must be more than zero.");
      if (before) {
         const high = epLive_(def, before["Panel ID"]).reduce((m, b) => Math.max(m, Number(b["Space"]) || 0), 0);
         if (n < high) throw coreError_("INVALID", "Space " + high + " has a breaker. Move or remove it before making the panel smaller.");
      }
      if (merged["Fed From"]) {
         const b = modRows_(def, "breakers").find(x => x["Breaker ID"] === merged["Fed From"]);
         if (!b || (before && b["Panel ID"] === before["Panel ID"])) throw coreError_("INVALID", "A panel can't be fed from one of its own breakers.");
         if (before && epFeeds_(def, before["Panel ID"], b["Panel ID"])) throw coreError_("INVALID", "That breaker is in a panel this one feeds.");
      }
   }
   if (tableKey === "breakers") {
      const panel = modRows_(def, "panels").find(p => p["Panel ID"] === merged["Panel ID"]);
      if (!panel) throw coreError_("INVALID", "That panel no longer exists. Refresh and try again.");
      const sp = epNum_(merged["Space"]), max = Number(panel["Spaces"]) || 0;
      if (!(sp >= 1 && sp <= max && sp === Math.floor(sp))) throw coreError_("INVALID", "Space must be a whole number from 1 to " + max + ".");
      const pos = String(merged["Position"] || "");
      const id = before ? before["Breaker ID"] : "";
      const here = epLive_(def, merged["Panel ID"]).filter(b => Number(b["Space"]) === sp && b["Breaker ID"] !== id);
      if (here.some(b => !b["Position"]) || (pos === "" && here.length) || here.some(b => String(b["Position"] || "") === pos)) {
         throw coreError_("INVALID", "Space " + sp + (pos ? " handle " + pos : "") + " already has a breaker.");
      }
      if (merged["Amps"] !== "" && merged["Amps"] !== undefined && !(epNum_(merged["Amps"]) > 0)) throw coreError_("INVALID", "Amps must be more than zero.");
      const j = merged["Joined With"];
      if (j) {
         const p = modRows_(def, "breakers").find(b => b["Breaker ID"] === j);
         if (!p || p["Breaker ID"] === id) throw coreError_("INVALID", "Pick another handle to join with.");
         if (p["Panel ID"] !== merged["Panel ID"]) throw coreError_("INVALID", "Joined handles must be in the same panel.");
         if (Number(p["Space"]) === sp) throw coreError_("INVALID", "Joined handles sit in different spaces (a 2-pole breaker spans two).");
      }
   }
   if (tableKey === "controls") {
      if (merged["Count"] !== "" && merged["Count"] !== undefined && !(epNum_(merged["Count"]) >= 0)) throw coreError_("INVALID", "How many can't be less than zero.");
   }
   return values;
}
// Does panel `from` feed panel `to` (directly or through other subpanels)?
function epFeeds_(def, from, to) {
   const panels = modRows_(def, "panels"), brk = {};
   modRows_(def, "breakers").forEach(b => { brk[b["Breaker ID"]] = b["Panel ID"]; });
   let cur = to, n = 0;
   while (cur && n++ < 20) {
      if (cur === from) return true;
      const p = panels.find(x => x["Panel ID"] === cur);
      cur = p && p["Fed From"] ? brk[p["Fed From"]] : "";
   }
   return false;
}

// Joins kept in step on both sides; layout changes go in the breaker's log.
function epAfterSave_(tableKey, id, values, before, user, req) {
   if (tableKey !== "breakers") return;
   const def = electricalDef_();
   const find = x => modRows_(def, "breakers").find(b => b["Breaker ID"] === x);
   const me = find(id);
   if (!me) return;
   const oldJ = before ? String(before["Joined With"] || "") : "", newJ = String(me["Joined With"] || "");
   if (oldJ !== newJ) {
      if (oldJ) { const o = find(oldJ); if (o && o["Joined With"] === id) modChange_(def, "breakers", o, { "Joined With": "" }, user, "Unjoin"); }
      if (newJ) {
         const p = find(newJ);
         if (p && p["Joined With"] !== id) {
            if (p["Joined With"]) { const t = find(p["Joined With"]); if (t && t["Joined With"] === newJ) modChange_(def, "breakers", t, { "Joined With": "" }, user, "Unjoin"); }
            modChange_(def, "breakers", find(newJ), { "Joined With": id }, user, "Join");
         }
      }
   }
   if (req && req.noLog) return;
   const slotOf = x => { const b = find(x); return b ? epSlot_(b) + " " + b["Label"] : ""; };
   let note;
   if (!before) note = "Added: " + epSlot_(me) + " " + me["Label"] + (me["Amps"] ? " " + me["Amps"] + " A" : "");
   else {
      const ch = EP_WATCH.filter(k => String(before[k] === undefined ? "" : before[k]) !== String(me[k] === undefined ? "" : me[k])).map(k => {
         const show = v => k === "Joined With" ? (v ? slotOf(v) : "not joined") : k === "Backfed" ? (v === true ? "yes" : "no") : String(v === "" || v === undefined ? "(blank)" : v);
         return k + ": " + show(before[k]) + " → " + show(me[k]);
      });
      if (!ch.length) return;
      note = ch.join("; ");
   }
   const why = String((req && req.why) || "").replace(/\s+/g, " ").trim().slice(0, 300);
   modInsert_(def, "log", { "Breaker ID": id, "Date": modParseDate_(vehToday_()), "Kind": "Change", "Note": note + (why ? " — " + why : "") }, user);
}

function epAfterDelete_(tableKey, row, user) {
   if (tableKey !== "breakers") return;
   const def = electricalDef_();
   if (row["Joined With"]) {
      const p = modRows_(def, "breakers").find(b => b["Breaker ID"] === row["Joined With"]);
      if (p && p["Joined With"] === row["Breaker ID"]) modChange_(def, "breakers", p, { "Joined With": "" }, user, "Unjoin");
   }
}

// ------------------------------------------------------------
// One breaker space at a time (Edit layout)
// ------------------------------------------------------------
// req: { panelId, space, type: "Single" | "Tandem" | "Empty", handles: { "": {...}, a: {...}, b: {...} }, why }
//   each handle: { Label, Amps, Brand, "Joined With", Backfed, Confirm }
function epSaveSpace_(req, user) {
   const def = electricalDef_();
   const panel = modFind_(def, "panels", req.panelId);
   const sp = Number(req.space);
   if (!(sp >= 1 && sp <= Number(panel["Spaces"]))) throw coreError_("INVALID", "That space isn't in this panel.");
   const type = ["Single", "Tandem", "Empty"].indexOf(req.type) !== -1 ? req.type : "";
   if (!type) throw coreError_("INVALID", "Pick Single, Tandem or Empty.");
   const want = type === "Single" ? [""] : type === "Tandem" ? ["a", "b"] : [];
   const handles = req.handles || {};
   const why = String(req.why || "").slice(0, 300);
   const live = () => epLive_(def, panel["Panel ID"]).filter(b => Number(b["Space"]) === sp);
   const pos = b => String(b["Position"] || "");
   // 1. Handles that go away (a tandem's b handle becoming a single, or the whole space emptied).
   const keepOld = type === "Single" ? (live().find(b => pos(b) === "") || live().find(b => pos(b) === "a")) : null;
   live().forEach(b => {
      const stays = type === "Tandem" ? (pos(b) === "a" || pos(b) === "b" || (pos(b) === "" && !live().some(x => pos(x) === "a"))) : type === "Single" ? b === keepOld : false;
      if (!stays) modDelete_({ module: "electrical", table: "breakers", id: b["Breaker ID"] }, user);
   });
   // 2. A single becoming a tandem keeps its details as handle a.
   live().forEach(b => {
      const to = type === "Tandem" && pos(b) === "" ? "a" : type === "Single" && pos(b) !== "" ? "" : null;
      if (to !== null) modUpdate_({ module: "electrical", table: "breakers", id: b["Breaker ID"], values: { "Position": to }, why: why }, user);
   });
   // 3. Each handle: change it, or add it.
   const ids = {};
   want.forEach(p => {
      const h = handles[p] || {};
      const values = {};
      ["Label", "Amps", "Brand", "Joined With", "Backfed", "Confirm"].forEach(k => { if (k in h) values[k] = h[k]; });
      const cur = live().find(b => pos(b) === p);
      if (cur) { modUpdate_({ module: "electrical", table: "breakers", id: cur["Breaker ID"], values: values, why: why }, user); ids[p] = cur["Breaker ID"]; }
      else ids[p] = modAdd_({ module: "electrical", table: "breakers", values: Object.assign({ "Panel ID": panel["Panel ID"], "Space": sp, "Position": p }, values), why: why }, user).id;
   });
   return { ids: ids };
}

// req: { panelId, from, to } -> everything in space `from` moves to the empty space `to`.
function epMoveSpace_(req, user) {
   const def = electricalDef_();
   const panel = modFind_(def, "panels", req.panelId);
   const from = Number(req.from), to = Number(req.to);
   if (!(to >= 1 && to <= Number(panel["Spaces"]) && to === Math.floor(to))) throw coreError_("INVALID", "Pick a space from 1 to " + panel["Spaces"] + ".");
   const all = epLive_(def, panel["Panel ID"]);
   if (all.some(b => Number(b["Space"]) === to)) throw coreError_("INVALID", "Space " + to + " isn't empty.");
   const moving = all.filter(b => Number(b["Space"]) === from);
   if (!moving.length) throw coreError_("INVALID", "Space " + from + " is empty.");
   moving.forEach(b => modUpdate_({ module: "electrical", table: "breakers", id: b["Breaker ID"], values: { "Space": to }, why: req.why }, user));
   return { moved: moving.length };
}

// ------------------------------------------------------------
// Files (photos): Drive ▸ Electrical Panel ▸ Photos
// ------------------------------------------------------------
function epFolders_() {
   const id = PropertiesService.getScriptProperties().getProperty("EP_PHOTOS_FOLDER");
   if (!id) throw coreError_("SETUP", "Electrical Panel photos aren't set up. Run electricalSetup().");
   return { panels: { id: id, label: "Panel" }, breakers: { id: id, label: "Breaker" }, controls: { id: id, label: "Controls" }, log: { id: id, label: "Log" } };
}
function epNameOf_(row) {
   const def = electricalDef_();
   const brk = id => modRows_(def, "breakers", true).find(b => b["Breaker ID"] === id);
   if (row["Log ID"] || row["Control ID"]) { const b = brk(row["Breaker ID"]); return b ? epSlot_(b) + " " + b["Label"] : ""; }
   if (row["Breaker ID"]) return epSlot_(row) + " " + row["Label"];
   return row["Name"] || "";
}
function epUpload_(req, user) {
   const def = electricalDef_();
   const row = modFind_(def, req.table, req.id);
   modCheckSeen_(def, req.table, row, user);
   return modUploadTo_(def, epFolders_(), req, user, epNameOf_, () => vehToday_());
}
function epFileName_(req, user) {
   const def = electricalDef_(), folders = epFolders_();
   if (!folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, folders, req, row, epNameOf_, () => vehToday_()));
}

// ------------------------------------------------------------
// Screen data
// ------------------------------------------------------------
function epLoad_(req, user) {
   const def = electricalDef_();
   if (!coreCan_(user, "electrical", "panel", "view")) throw coreError_("FORBIDDEN", "You don't have access to the Electrical Panel.");
   modPrefetch_(def);
   const invOk = epModuleOn_("inventory") && coreCan_(user, "inventory", "items", "view");
   const homeOk = epModuleOn_("home") && coreCan_(user, "home", "projects", "view");
   return {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), me: user.id, admin: !!user.admin,
      users: coreGetUsers_().filter(u => u.active).map(u => ({ id: u.id, name: u.name })),
      panels: modRows_(def, "panels"), breakers: modRows_(def, "breakers"), controls: modRows_(def, "controls"),
      log: modRows_(def, "log"), lists: modRows_(def, "lists"),
      rooms: epRooms_(), inv: invOk ? epInvItems_() : [], projects: homeOk ? epProjects_() : [],
      links: { inventory: invOk, home: homeOk }
   };
}

// Tile: "21 circuits · 2 to confirm".
function epHome_(user) {
   const out = { dueSoon: [] }, def = electricalDef_();
   if (!coreCan_(user, "electrical", "panel", "view")) return out;
   modPrefetch_(def);
   const live = modRows_(def, "breakers");
   if (!live.length) return out;
   const seen = {};
   let circuits = 0;
   live.forEach(b => { if (seen[b["Breaker ID"]]) return; circuits++; seen[b["Breaker ID"]] = true; if (b["Joined With"]) seen[b["Joined With"]] = true; });
   const seenC = {};
   let confirm = 0;
   live.filter(b => b["Confirm"] === true).forEach(b => { if (seenC[b["Breaker ID"]]) return; confirm++; seenC[b["Breaker ID"]] = true; if (b["Joined With"]) seenC[b["Joined With"]] = true; });
   out.summary = circuits + (circuits === 1 ? " circuit" : " circuits") + (confirm ? " · " + confirm + " to confirm" : "");
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Makes the Drive folder, a Photos
// folder and the spreadsheet, adds the module, its area and starting access, fills the lists, and
// adds the main panel as it is in the photos (Dec 2026) if there are no panels yet.
// Starting access: Brittany Editor; Jasper, Connor and Toby Viewer.
// ------------------------------------------------------------
const EP_SEED = {
   lists: {
      "Control Type": ["Outlet", "Light", "Switch", "Appliance", "Fan", "Hardwired device", "Other"],
      "Protection": ["Standard", "GFCI", "AFCI", "Dual function (AFCI + GFCI)"],
      "Brand": ["Eaton", "Square D", "Other"]
   },
   areas: [["panel", "Electrical Panel", 10, "Panels, breakers, what each controls, and the test log"]],
   access: [["USR-2", "", "Editor"], ["USR-3", "", "Viewer"], ["USR-4", "", "Viewer"], ["USR-5", "", "Viewer"]],
   panel: { "Name": "Main panel", "Kind": "Main", "Make": "Eaton meter-main combo", "Main Amps": 200, "Main Note": "Eaton CSR main · service disconnect", "Spaces": 20, "Columns": 1 },
   // [space, handle, label, amps, joined with (space + handle), extra]
   breakers: [
      [1, "a", "Bath", 15], [1, "b", "Master", 15],
      [2, "a", "Old Liv. Rm.", 15], [2, "b", "Connor", 15],
      [3, "a", "Kitchen #2", 15], [3, "b", "Kitchen #1", 15],
      [4, "a", "Family room", 20], [4, "b", "Garage #1", 20],
      [5, "a", "AC", 30, "6b"], [5, "b", "Backyard Jacuzzi", 40, "6a", { "Notes": "Jacuzzi plug; nothing plugged into it." }],
      [6, "a", "Backyard Jacuzzi", 40, "5b", { "Notes": "Jacuzzi plug; nothing plugged into it." }], [6, "b", "AC", 30, "5a"],
      [7, "a", "Haylee", 15], [7, "b", "Label not readable", 20, "8a", { "Confirm": true }],
      [8, "a", "Label not readable", 20, "7b", { "Confirm": true }], [8, "b", "Garage #2", 15],
      [9, "a", "Addition", 20], [9, "b", "Garage #3", 20],
      [10, "", "Fridge", 20, "", { "Brand": "Square D" }],
      [11, "", "Garbage disposal & microwave", 20, "", { "Brand": "Square D" }],
      [12, "", "EV charger – East", 60, "13", { "Notes": "Tesla Wall Connector" }], [13, "", "EV charger – East", 60, "12"],
      [14, "", "EV charger – West", 60, "15", { "Notes": "Tesla Wall Connector" }], [15, "", "EV charger – West", 60, "14"],
      [18, "", "No label", 20, "", { "Confirm": true }],
      [19, "", "Solar PV", 30, "20", { "Backfed": true }], [20, "", "Solar PV", 30, "19", { "Backfed": true }]
   ]
};
function electricalSetup() {
   const out = [], T = CORE_CONFIG.tabs;
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const forget = () => { CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null; };
   const mods = coreSheet_(T.modules), findRow = () => coreTable_(T.modules).rows.find(r => r["Module Key"] === "electrical");
   if (!findRow()) {
      coreAppendRow_(mods, { "Module Key": "electrical", "Module Name": "Electrical Panel", "Status": "Off", "Sort": 88,
         "Description": "The breaker panel: what each breaker controls, a test log, and printable labels." });
      out.push("Module added");
      forget();
   }
   const row = findRow(), mh = coreHeaderMap_(mods).map;
   let folderId = String(row["Folder ID"] || "").trim(), ssId = String(row["Spreadsheet ID"] || "").trim();
   if (!folderId) {
      folderId = DriveApp.getFolderById(SETUP_FOLDERS.root).createFolder("Electrical Panel").getId();
      mods.getRange(row._row, mh["folder id"]).setValue(folderId);
      SpreadsheetApp.flush();
      out.push("Folder made");
   }
   if (!ssId) {
      ssId = SpreadsheetApp.create("Ayers Household - Electrical Panel").getId();
      mods.getRange(row._row, mh["spreadsheet id"]).setValue(ssId);
      SpreadsheetApp.flush();
      out.push("Spreadsheet made");
   }
   const file = DriveApp.getFileById(ssId), folder = DriveApp.getFolderById(folderId);
   const parents = file.getParents();
   if (!parents.hasNext() || parents.next().getId() !== folderId) file.moveTo(folder);
   const props = PropertiesService.getScriptProperties();
   if (!props.getProperty("EP_PHOTOS_FOLDER")) {
      props.setProperty("EP_PHOTOS_FOLDER", folder.createFolder("Photos").getId());
      out.push("Photos folder made");
   }
   forget();

   const def = electricalDef_();
   modBuildTabs_(def);
   const have = modRows_(def, "lists", true).map(r => r["List"]), lists = [];
   Object.keys(EP_SEED.lists).forEach(l => {
      if (have.indexOf(l) === -1) EP_SEED.lists[l].forEach(v => lists.push({ "List": l, "Value": v }));
   });
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);

   // The main panel, from the photos. Joins are filled in once every handle has its ID.
   if (!modRows_(def, "panels", true).length) {
      const pid = modInsert_(def, "panels", EP_SEED.panel, owner);
      modBulkInsert_(def, "breakers", EP_SEED.breakers.map(b => Object.assign({ "Panel ID": pid, "Space": b[0], "Position": b[1], "Label": b[2], "Amps": b[3], "Backfed": false, "Confirm": false, "Dedicated": false }, b[5] || {})), owner);
      MOD_ROWS = {};
      const all = modRows_(def, "breakers"), bySlot = {};
      all.forEach(b => { bySlot[epSlot_(b)] = b; });
      EP_SEED.breakers.forEach(b => {
         if (!b[4]) return;
         const me = bySlot[b[0] + b[1]], other = bySlot[b[4]];
         if (me && other) modChange_(def, "breakers", me, { "Joined With": other["Breaker ID"] }, owner, "Join");
      });
      out.push("Main panel added with " + EP_SEED.breakers.length + " breaker handles");
   }

   const haveAreas = coreAreas_().filter(a => a.module === "electrical").map(a => a.key);
   EP_SEED.areas.filter(a => haveAreas.indexOf(a[0]) === -1).forEach(a =>
      coreAppendRow_(coreSheet_(T.areas), { "Module Key": "electrical", "Area Key": a[0], "Area Name": a[1], "Sort": a[2], "Description": a[3] }));
   if (!coreGetPerms_().some(p => p.module === "electrical")) {
      const users = coreGetUsers_(true);
      EP_SEED.access.forEach(a => {
         const u = users.find(x => x.id === a[0]);
         if (!u) return;
         coreAppendRow_(coreSheet_(T.perms), { "User ID": a[0], "Module Key": "electrical", "Area Key": a[1], "Role": a[2] });
         coreLog_(owner, "core", "Permissions", u.name, "Electrical Panel" + (a[1] ? " / " + a[1] : ""), "Role: " + a[2], true);
         out.push(u.name + ": " + a[2]);
      });
   }
   if (String(row["Status"] || "").trim() !== "Active") { mods.getRange(row._row, mh["status"]).setValue("Active"); out.push("Module on"); }
   forget();
   coreFlushLog_();
   SpreadsheetApp.flush();
   console.log("Electrical Panel setup done | " + out.join(" | "));
   return out.join(" | ");
}
