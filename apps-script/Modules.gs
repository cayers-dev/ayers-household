// ============================================================
// AYERS HOUSEHOLD - SHARED MODULE ENGINE
//
// Every module (Travel Hockey first) keeps its data in its own
// spreadsheet (Modules tab ▸ Spreadsheet ID) and describes its tables
// here-style: tab name, ID prefix, the area that controls access, and
// its fields. This file does the rest the same way for every module:
// reading, adding, editing, soft delete / restore / permanent delete,
// dropdown lists, permission checks and the Change Log.
//
// Table kinds
//   record  things people log (earnings, expenses...). Data Entry can add
//           and change their own; deleting hides them (Admin can restore).
//   list    dropdown sources (chores, venues, list values...). Editors and
//           Admins manage them; deleting one that's in use turns it off
//           instead (it stays on old records).
//
// Every table also gets: Added By, Added At, Updated By, Updated At,
// Deleted, Deleted By, Deleted At (and Active for lists).
// ============================================================

// All module definitions, by key. (A function, not a top-level object, so
// file load order in the Apps Script project never matters.)
function modDefs_() {
   return { hockey: hockeyDef_(), shopping: shoppingDef_(), vehicles: vehiclesDef_(), tasks: tasksDef_(), financial: financialDef_(), pets: petsDef_(), work: workDef_(), inventory: inventoryDef_(), home: homeDef_(), drinks: drinksDef_(), insurance: insuranceDef_(), gifts: giftsDef_(), collectibles: collectiblesDef_(), electrical: electricalDef_() };
}

const MOD_SYSTEM_COLS = ["Added By", "Added At", "Updated By", "Updated At", "Deleted", "Deleted By", "Deleted At"];

function modDef_(moduleKey) {
   const def = modDefs_()[moduleKey];
   if (!def) throw coreError_("BAD_REQUEST", "Unknown module.");
   return def;
}

function modTableDef_(def, tableKey) {
   const t = def.tables[tableKey];
   if (!t) throw coreError_("BAD_REQUEST", "Unknown table.");
   return t;
}

// A module's entry in the Change Log. Modules marked quietLog (the Shopping List) skip it to keep saves quick;
// admin changes to the module itself (Modules, Permissions) are still logged by Core.
function modLog_(def, user, action, table, record, changes, always) {
   if (def.quietLog && !always) return;
   coreLog_(user, def.key, action, table, record, changes, always);
}

// Headers for a table, in the order a new tab gets them.
function modHeaders_(t) {
   return [t.id].concat(t.fields.map(f => f.name)).concat(t.kind === "list" ? ["Active"] : []).concat(MOD_SYSTEM_COLS);
}
// Headers as they actually sit on the tab (columns added later go on the end).
function modSheetHeaders_(sheet, t) {
   const row = (coreGrid_(sheet).values[0] || []).map(h => String(h).trim());
   return row.some(Boolean) ? row : modHeaders_(t);
}

// The module's spreadsheet (Modules tab ▸ Spreadsheet ID).
let MOD_SS = {};
function modSs_(moduleKey) {
   if (MOD_SS[moduleKey]) return MOD_SS[moduleKey];
   const m = coreModules_().find(x => x.key === moduleKey);
   if (!m || !m.spreadsheetId) throw coreError_("SETUP", "The " + (m ? m.name : moduleKey) + " spreadsheet isn't set up yet.");
   return (MOD_SS[moduleKey] = SpreadsheetApp.openById(m.spreadsheetId));
}

// The module's spreadsheet ID, from the (cached) Modules tab — no need to open it.
function modSsId_(moduleKey) {
   const m = coreModules_().find(x => x.key === moduleKey);
   return m && m.spreadsheetId ? m.spreadsheetId : "";
}

function modSheet_(def, t) {
   const sheet = modSs_(def.key).getSheetByName(t.tab);
   if (!sheet) throw coreError_("SETUP", "The " + t.tab + " tab is missing. Run " + def.key + "Setup() in the script editor.");
   return sheet;
}


// ============================================================
// READ
// ============================================================

// Rows of a table as plain values the app can use: dates as yyyy-MM-dd,
// date-times as yyyy-MM-ddTHH:mm, ticks as true/false, numbers as numbers.
// Deleted rows are left out unless includeDeleted.
let MOD_ROWS = {};
function modRows_(def, tableKey, includeDeleted) {
   const ck = def.key + "/" + tableKey;
   if (!MOD_ROWS[ck]) {
      const t = modTableDef_(def, tableKey);
      MOD_READ[def.key] = true;
      // Read by name in one batch (without opening the spreadsheet); the usual way if that fails.
      const ssId = modSsId_(def.key);
      let g = ssId && CORE_GRID[ssId + "|" + t.tab];
      if (!g && ssId) { modPrefetch_(def); g = CORE_GRID[ssId + "|" + t.tab]; }
      const values = (g || coreGrid_(modSheet_(def, t))).values;
      const headers = (values[0] || []).map(h => String(h).trim());
      const tz = coreTz_();
      const types = {};
      t.fields.forEach(f => types[f.name] = f.type);
      ["Active", "Deleted"].forEach(n => types[n] = "bool");
      ["Added At", "Updated At", "Deleted At"].forEach(n => types[n] = "datetime");
      const rows = [];
      for (let i = 1; i < values.length; i++) {
         if (!String(values[i][headers.indexOf(t.id)] || "").trim()) continue;
         const o = { _row: i + 1 };
         headers.forEach((h, c) => { if (h) o[h] = modOut_(values[i][c], types[h], tz); });
         if (t.kind === "list" && values[i][headers.indexOf("Active")] === "") o["Active"] = true;
         rows.push(o);
      }
      MOD_ROWS[ck] = rows;
   }
   return MOD_ROWS[ck].filter(r => includeDeleted || !r["Deleted"]);
}
function modForget_(def, tableKey) { delete MOD_ROWS[def.key + "/" + tableKey]; }

// Sets a column to plain text (keeps leading zeros, e.g. 0123). Existing values aren't changed.
function modTextColumn_(def, tableKey, fieldName) {
   const t = def.tables[tableKey], sheet = modSheet_(def, t);
   const head = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(h => String(h).trim());
   const c = head.indexOf(fieldName) + 1;
   if (c) sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("@");
   return !!c;
}

// Phone -> digits; a US country code (+1, or a leading 1 on 11 digits) is dropped.
function modPhoneDigits_(v) {
   const raw = String(v).trim();
   let d = raw.replace(/\D/g, "");
   if (/^\+?1[\s\-.(]/.test(raw) || /^\+1/.test(raw) || (d.length === 11 && d[0] === "1")) d = d.slice(1);
   return d;
}

// One-time tidy (run from the script editor): every phone field in every active module becomes
// digits only (a leading 1 on an 11-digit number dropped) and its column plain text. Values with
// fewer than 7 digits are left as they are. Writes one Change Log line per module.
function fixPhoneNumbers() {
   const out = [], admin = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const defs = modDefs_();
   coreModules_().filter(m => defs[m.key] && m.spreadsheetId).forEach(m => {
      const def = defs[m.key];
      let n = 0;
      Object.keys(def.tables).forEach(k => {
         const t = def.tables[k];
         t.fields.filter(f => f.type === "phone").forEach(f => {
            const sheet = modSheet_(def, t);
            const head = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(h => String(h).trim());
            const c = head.indexOf(f.name) + 1, last = sheet.getLastRow();
            if (!c) return;
            sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("@");
            if (last < 2) return;
            const rng = sheet.getRange(2, c, last - 1, 1), vals = rng.getValues();
            let changed = 0;
            const fixed = vals.map(r => {
               const v = r[0];
               if (v === "" || v === null) return [v];
               const d = modPhoneDigits_(v);
               if (d.length < 7 || d === String(v)) return [typeof v === "number" ? String(v) : v];
               changed++; return [d];
            });
            rng.setValues(fixed);
            coreGridDirty_(sheet);
            n += changed;
         });
      });
      if (n) { coreLog_(admin, m.key, "Edit", "Phone numbers", "All", n + " phone numbers changed to digits only", true); out.push(m.key + ": " + n); }
   });
   coreFlushLog_();
   console.log("Phone numbers changed to digits only | " + (out.join(" | ") || "none needed"));
   return out.join(" | ") || "none needed";
}

// Cell value -> app value for a field type.
function modOut_(v, type, tz) {
   if (v === null || v === undefined) return "";
   if (type === "bool") return v === true || String(v).toUpperCase() === "TRUE";
   if (v instanceof Date) {
      if (type === "time") return Utilities.formatDate(v, tz, "HH:mm");
      if (type === "datetime") return Utilities.formatDate(v, tz, "yyyy-MM-dd'T'HH:mm");
      return Utilities.formatDate(v, tz, "yyyy-MM-dd");
   }
   if ((type === "number" || type === "money" || type === "percent") && v !== "") return Number(v);
   return typeof v === "string" ? v : (v === "" ? "" : String(v));
}

// Values of a dropdown list (module Lists tab): [{ value, active, sort }].
function modListValues_(def, listName) {
   if (!def.tables.lists) return [];
   return modRows_(def, "lists").filter(r => r["List"] === listName)
      .map(r => ({ id: r[def.tables.lists.id], value: r["Value"], active: r["Active"] !== false, sort: Number(r["Sort"]) || 0 }))
      .sort((a, b) => (a.sort - b.sort) || String(a.value).localeCompare(String(b.value)));
}

// Dropdown order: ABC, with "Other" and "Unknown" at the bottom. Lists a module marks as being in step
// order (def.orderedLists, e.g. claim steps, project status) keep their Sort order instead.
const MOD_LAST = ["other", "unknown"];
function modDropSort_(values) {
   const last = v => MOD_LAST.indexOf(String(v).trim().toLowerCase()) !== -1;
   return values.slice().sort((a, b) => (last(a) - last(b)) || String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }));
}
const modIsDropSorted_ = values => JSON.stringify(modDropSort_(values)) === JSON.stringify(values);
// The active values of a dropdown list, in the order the dropdown shows them.
function modDropdownValues_(def, listName) {
   const vals = modListValues_(def, listName).filter(v => v.active).map(v => v.value);
   return (def.orderedLists || []).indexOf(listName) !== -1 ? vals : modDropSort_(vals);
}
// A fixed choice field with addTo: its built-in choices plus any added to that dropdown list
// by an editor or admin (e.g. a new Job Type). Choices in ABC order stay in ABC order with the added
// ones; choices in a set order (e.g. Deposit, Progress, Final, Other) take added ones before "Other".
function modChoiceOptions_(def, f) {
   const out = (f.options || []).slice();
   if (!f.addTo) return out;
   const abc = modIsDropSorted_(out);
   modListValues_(def, f.addTo).filter(v => v.active).forEach(v => {
      if (out.some(o => o.toLowerCase() === String(v.value).toLowerCase())) return;
      const other = out.findIndex(o => MOD_LAST.indexOf(o.toLowerCase()) !== -1);
      if (!abc && other !== -1) out.splice(other, 0, v.value); else out.push(v.value);
   });
   return abc ? modDropSort_(out) : out;
}

// Form layout for the app: each table's fields with labels and list choices.
function modSchema_(def) {
   const out = {};
   Object.keys(def.tables).forEach(k => {
      const t = def.tables[k];
      out[k] = {
         label: t.label, id: t.id, kind: t.kind, area: t.area, adminOnly: !!t.adminOnly, prefix: t.prefix, listAreas: t.listAreas || null, addNew: !!t.addNew,
         fields: t.fields.map(f => Object.assign({}, f, f.list ? { options: modDropdownValues_(def, f.list) } :
            f.addTo ? { options: modChoiceOptions_(def, f) } : {}))
      };
   });
   return out;
}

// What the person may do in each area of the module (app uses it to show buttons).
function modCaps_(def, user) {
   const out = {};
   def.areas.forEach(a => {
      out[a] = {};
      ["view", "add", "edit", "editOwn", "inactivate", "delete", "deleteOwn", "hardDelete", "restore", "addListValue"]
         .forEach(c => out[a][c] = coreCan_(user, def.key, a, c));
   });
   return out;
}


// ============================================================
// PERMISSIONS
// ============================================================

function modCanView_(user, def, t) { return coreCan_(user, def.key, t.area, "view"); }

// Throws unless the person may do op ("add", "edit", "delete") on this table / row.
function modRequire_(user, def, t, op, row, values) {
   if (t.adminOnly && !user.admin) throw coreError_("FORBIDDEN", "Only admins can change " + t.label.toLowerCase() + ".");
   // A table can hand some rows to a different area (e.g. the Expense Category list belongs to Expenses).
   const merged = Object.assign({}, row || {}, values || {});
   const area = (t.listAreas && t.listAreas[merged["List"]]) || t.area;
   if (t.kind === "list") {
      if (!coreCan_(user, def.key, area, "addListValue")) throw coreError_("FORBIDDEN", "Only editors and admins can change " + t.label.toLowerCase() + ".");
      return;
   }
   const owner = row ? row["Added By"] : "";
   const action = op === "add" ? "add" : op === "edit" ? "edit" : "delete";
   // A module can allow more than the role does (e.g. the season's player removing any planned chore).
   const extra = def.allow && def.allow(user, Object.keys(def.tables).find(k => def.tables[k] === t), op, row, values);
   if (!extra && !coreCan_(user, def.key, area, action, owner)) {
      throw coreError_("FORBIDDEN", op === "add" ? "You don't have access to add " + t.label.toLowerCase() + "." :
         "You can only " + (op === "edit" ? "change" : "delete") + " entries you added.");
   }
   // Module rules on top (e.g. Travel Hockey: whose season it is, closed seasons).
   if (def.guard) def.guard(user, Object.keys(def.tables).find(k => def.tables[k] === t), op, row, values);
}


// ============================================================
// WRITE (shared actions: modAdd, modUpdate, modDelete, modSetActive, modRestore, modPurge)
// ============================================================

// Turns what the app sent into cell values, checking each field against the table's layout.
// For edits, `before` is the current row (unchanged list / link values are always accepted).
function modClean_(def, t, raw, user, before) {
   const out = {};
   t.fields.forEach(f => {
      if (!(f.name in raw) || f.readOnly || f.system) return;
      let v = raw[f.name];
      if (v === null || v === undefined) v = "";
      if (typeof v === "string") v = v.trim();
      const same = before && String(before[f.name] === undefined ? "" : before[f.name]) === String(v);
      if (f.type === "bool") v = v === true || String(v).toUpperCase() === "TRUE";
      else if (v !== "" && (f.type === "number" || f.type === "money" || f.type === "percent")) {
         const n = Number(String(v).replace(/[$,%\s]/g, ""));
         if (isNaN(n)) throw coreError_("INVALID", (f.label || f.name) + " must be a number.");
         v = f.type === "money" ? Math.round(n * 100) / 100 : n;
      } else if (v !== "" && f.type === "date") {
         v = modParseDate_(v, f);
      } else if (v !== "" && f.type === "datetime") {
         if (!/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.test(String(v))) throw coreError_("INVALID", (f.label || f.name) + " must be a date and time.");
         v = coreDate_(v);
      } else if (v !== "" && f.type === "time") {
         const tm = /^(\d{1,2}):(\d{2})/.exec(String(v));
         if (!tm || +tm[1] > 23 || +tm[2] > 59) throw coreError_("INVALID", (f.label || f.name) + " must be a time like 14:30.");
         v = String(+tm[1]).padStart(2, "0") + ":" + tm[2];
      } else if (v !== "" && f.type === "choice") {
         const opts = f.addTo ? modChoiceOptions_(def, f) : (f.options || []);
         const match = opts.find(o => o.toLowerCase() === String(v).toLowerCase()) || (same ? v : null);
         if (!match) throw coreError_("INVALID", (f.label || f.name) + " must be one of: " + opts.join(", ") + ".");
         v = match;
      } else if (v !== "" && f.type === "list" && !same) {
         const match = modListValues_(def, f.list).find(x => x.active && x.value.toLowerCase() === String(v).toLowerCase());
         if (!match) throw coreError_("INVALID", "“" + v + "” isn't on the " + f.list + " list.");
         v = match.value;
      } else if (v !== "" && f.type === "ref" && !same) {
         const rt = def.tables[f.ref];
         const target = modRows_(def, f.ref).find(r => r[rt.id] === v);
         if (!target) throw coreError_("INVALID", (f.label || f.name) + ": that choice no longer exists. Refresh and try again.");
         if (rt.kind === "list" && target["Active"] === false) throw coreError_("INVALID", (f.label || f.name) + ": that choice is turned off.");
      } else if (v !== "" && f.type === "xref" && !same) {
         // A record in another module (f.module / f.table): the module says whether it exists.
         if (!def.xrefOk || !def.xrefOk(f, v)) throw coreError_("INVALID", (f.label || f.name) + ": that choice no longer exists. Refresh and try again.");
      } else if (v !== "" && f.type === "user" && !same) {
         if (!coreGetUsers_().some(u => u.id === v)) throw coreError_("INVALID", (f.label || f.name) + ": unknown person.");
      } else if (v !== "" && f.type === "phone") {
         // Digits only; a leading 1 on an 11-digit US number is dropped. Shown as (###) ###-#### in the app.
         const d = modPhoneDigits_(v);
         if (d.length < 7) throw coreError_("INVALID", (f.label || f.name) + " needs at least 7 digits.");
         if (d.length > 15) throw coreError_("INVALID", (f.label || f.name) + " is too long.");
         v = d;
      } else if (f.type === "users") {
         // Several people: "USR-1,USR-2" (an array is fine too).
         const ids = (Array.isArray(v) ? v : String(v).split(",")).map(x => String(x).trim()).filter((x, i, a) => x && a.indexOf(x) === i);
         if (!same) ids.forEach(id => { if (!coreGetUsers_().some(u => u.id === id)) throw coreError_("INVALID", (f.label || f.name) + ": unknown person."); });
         v = ids.join(",");
      }
      out[f.name] = v;
   });
   return out;
}

// "2026-11-23" -> that day in the sheet's time zone (never a day off, whatever the script's zone).
function modParseDate_(v, f) {
   if (!/^(\d{4})-(\d{2})-(\d{2})$/.test(String(v))) throw coreError_("INVALID", ((f && (f.label || f.name)) || "Date") + " must look like 2026-11-23.");
   return coreDate_(v);
}

function modCheckRequired_(t, merged) {
   const missing = t.fields.filter(f => f.required && (merged[f.name] === "" || merged[f.name] === undefined || merged[f.name] === null))
      .map(f => f.label || f.name);
   if (missing.length) throw coreError_("INVALID", "Please fill in: " + missing.join(", ") + ".");
}

// A short name for a row, for the Change Log and messages: "ERN-12 Mow - Backyard".
function modTitle_(def, t, row) {
   const name = t.title ? t.title(row, def) : (row[t.fields[0].name] || "");
   return row[t.id] + (name ? " " + name : "");
}

function modNextId_(def, tableKey) {
   const t = def.tables[tableKey];
   return t.prefix + (coreMaxNumber_(modRows_(def, tableKey, true).map(r => r[t.id])) + 1);
}

function modFind_(def, tableKey, id, includeDeleted) {
   const t = def.tables[tableKey];
   const row = modRows_(def, tableKey, includeDeleted).find(r => r[t.id] === id);
   if (!row) throw coreError_("STALE", "That entry no longer exists. Refresh and try again.");
   return row;
}

// A module can keep a row from someone completely (def.rowHidden, e.g. a gift that's for them, even if
// they're an admin). To them it answers just like a row that isn't there.
function modHiddenFrom_(def, tableKey, row, user) { return !!(def.rowHidden && def.rowHidden(tableKey, row, user)); }
function modCheckSeen_(def, tableKey, row, user) {
   if (modHiddenFrom_(def, tableKey, row, user)) throw coreError_("STALE", "That entry no longer exists. Refresh and try again.");
}

// Adds a row. Used by modAdd_ and by module code. Returns the new row's ID.
function modInsert_(def, tableKey, values, user) {
   const t = def.tables[tableKey];
   const id = modNextId_(def, tableKey);
   const rec = Object.assign({}, values);
   rec[t.id] = id;
   if (t.kind === "list" && rec["Active"] === undefined) rec["Active"] = true;
   rec["Added By"] = user.id; rec["Added At"] = new Date(); rec["Deleted"] = false;
   coreAppendRow_(modSheet_(def, t), rec, true);   // whole row in one write
   modForget_(def, tableKey);
   modLog_(def, user, "Add", t.label, modTitle_(def, t, rec), coreDescribe_(values));
   return id;
}

// Changes a row. Returns the "Field: old → new" notes.
function modChange_(def, tableKey, row, values, user, logAction) {
   const t = def.tables[tableKey];
   const changes = coreWriteChanges_(modSheet_(def, t), row._row, row, values);
   if (changes.length) {
      coreWriteChanges_(modSheet_(def, t), row._row, {}, { "Updated By": user.id, "Updated At": new Date() });
      modForget_(def, tableKey);
      modLog_(def, user, logAction || "Edit", t.label, modTitle_(def, t, Object.assign({}, row, values)), changes.join("; "));
   }
   return changes;
}

// req: { module, table, values } -> { id }
function modAdd_(req, user) {
   const def = modDef_(req.module), t = modTableDef_(def, req.table);
   modRequire_(user, def, t, "add", null, req.values || {});
   let values = modClean_(def, t, req.values || {}, user, null);
   t.fields.forEach(f => { if (values[f.name] === undefined && f.default !== undefined) values[f.name] = f.default; });
   if (def.beforeSave) {
      const r = def.beforeSave(req.table, values, null, user, req);
      if (r && r.__result) return r.__result;   // the module handled it another way (e.g. added to an item already on the list)
      values = r || values;
   }
   modCheckRequired_(t, values);
   if (t.unique) modCheckUnique_(def, req.table, values, null);
   const id = modInsert_(def, req.table, values, user);
   if (def.afterSave) def.afterSave(req.table, id, values, null, user, req);
   return { id: id };
}

// req: { module, table, id, values } -> { changed }
function modUpdate_(req, user) {
   const def = modDef_(req.module), t = modTableDef_(def, req.table);
   const row = modFind_(def, req.table, req.id);
   modCheckSeen_(def, req.table, row, user);
   modRequire_(user, def, t, "edit", row, req.values || {});
   let values = modClean_(def, t, req.values || {}, user, row);
   if (def.beforeSave) values = def.beforeSave(req.table, values, row, user, req) || values;
   modCheckRequired_(t, Object.assign({}, row, values));
   if (t.unique) modCheckUnique_(def, req.table, Object.assign({}, row, values), req.id);
   const changes = modChange_(def, req.table, row, values, user);
   if (def.afterSave) def.afterSave(req.table, req.id, values, row, user, req);
   return { changed: changes.length };
}

// Unique fields on list tables (e.g. a chore name, a list value within its list).
function modCheckUnique_(def, tableKey, merged, exceptId) {
   const t = def.tables[tableKey];
   const keyOf = r => t.unique.map(n => String(r[n] || "").trim().toLowerCase()).join("|");
   const k = keyOf(merged);
   const clash = modRows_(def, tableKey).find(r => r[t.id] !== exceptId && keyOf(r) === k);
   if (clash) throw coreError_("INVALID", "“" + t.unique.map(n => merged[n]).filter(Boolean).join(" / ") + "” is already there (" + modTitle_(def, t, clash) + ")." +
      (clash["Active"] === false ? " It's turned off; turn it back on instead." : ""));
}

// req: { module, table, id } -> deletes.
//   record: soft delete (hidden; Admin can restore or delete permanently).
//   list:   in use -> turned off; not used -> removed.
function modDelete_(req, user) {
   const def = modDef_(req.module), t = modTableDef_(def, req.table);
   const row = modFind_(def, req.table, req.id);
   modCheckSeen_(def, req.table, row, user);
   modRequire_(user, def, t, "delete", row);
   if (t.kind === "list") {
      const uses = modUseCount_(def, req.table, req.id, row);
      if (uses > 0) {
         modChange_(def, req.table, row, { "Active": false }, user, "Turn off");
         return { result: "inactivated", uses: uses };
      }
      modRemoveRow_(def, req.table, row);
      modLog_(def, user, "Delete", t.label, modTitle_(def, t, row), "Not used anywhere, so removed");
      return { result: "deleted" };
   }
   // Tables marked hardDelete skip Deleted items: the row is removed for good.
   if (t.hardDelete) {
      modRemoveRow_(def, req.table, row);
      modLog_(def, user, "Delete", t.label, modTitle_(def, t, row), "Removed");
      if (def.afterDelete) def.afterDelete(req.table, row, user);
      return { result: "deleted" };
   }
   modChange_(def, req.table, row, { "Deleted": true, "Deleted By": user.id, "Deleted At": new Date() }, user, "Soft delete");
   if (def.afterDelete) def.afterDelete(req.table, row, user);
   return { result: "softDeleted" };
}

// req: { module, table, id, active } -> turns a list entry on or off.
function modSetActive_(req, user) {
   const def = modDef_(req.module), t = modTableDef_(def, req.table);
   if (t.kind !== "list") throw coreError_("BAD_REQUEST", "Only list entries can be turned on or off.");
   const row = modFind_(def, req.table, req.id);
   modRequire_(user, def, t, "edit", row);
   modChange_(def, req.table, row, { "Active": !!req.active }, user, req.active ? "Turn on" : "Turn off");
   return { active: !!req.active };
}

// How many records point at a list entry (so deleting it would orphan them).
function modUseCount_(def, tableKey, id, row) {
   let n = 0;
   Object.keys(def.tables).forEach(k => {
      const t = def.tables[k];
      t.fields.forEach(f => {
         if (f.type === "ref" && f.ref === tableKey) n += modRows_(def, k, true).filter(r => r[f.name] === id).length;
         if (tableKey === "lists" && ((f.type === "list" && f.list === row["List"]) || (f.addTo && f.addTo === row["List"]))) n += modRows_(def, k, true).filter(r => r[f.name] === row["Value"]).length;
      });
   });
   if (def.extraUses) n += def.extraUses(tableKey, id, row);
   return n;
}

function modRemoveRow_(def, tableKey, row) {
   const t = def.tables[tableKey];
   modSheet_(def, t).deleteRow(row._row);
   coreGridDirty_(modSheet_(def, t));
   modForget_(def, tableKey);
}

// req: { module } -> soft-deleted records in the module (admins).
function modDeleted_(req, user) {
   coreRequireAdmin_(user);
   const def = modDef_(req.module);
   const out = [];
   Object.keys(def.tables).forEach(k => {
      const t = def.tables[k];
      if (t.kind !== "record" || t.hardDelete) return;
      modRows_(def, k, true).filter(r => r["Deleted"] && !modHiddenFrom_(def, k, r, user)).forEach(r => out.push({
         table: k, tableLabel: t.label, id: r[t.id], title: modTitle_(def, t, r), deletedBy: r["Deleted By"], deletedAt: r["Deleted At"], addedBy: r["Added By"]
      }));
   });
   out.sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
   return { deleted: out };
}

// req: { module, table, id } -> brings back a soft-deleted record (admins).
function modRestore_(req, user) {
   coreRequireAdmin_(user);
   const def = modDef_(req.module), t = modTableDef_(def, req.table);
   const row = modFind_(def, req.table, req.id, true);
   modCheckSeen_(def, req.table, row, user);
   if (!row["Deleted"]) return { restored: false };
   modChange_(def, req.table, row, { "Deleted": false, "Deleted By": "", "Deleted At": "" }, user, "Restore");
   return { restored: true };
}

// req: { module, table, id } -> deletes permanently (admins). Always logged, even with logging off.
function modPurge_(req, user) {
   coreRequireAdmin_(user);
   const def = modDef_(req.module), t = modTableDef_(def, req.table);
   let row = modFind_(def, req.table, req.id, true);
   modCheckSeen_(def, req.table, row, user);
   if (t.kind === "list" && modUseCount_(def, req.table, req.id, row) > 0) {
      throw coreError_("INVALID", "That's still used by other entries. Turn it off instead.");
   }
   // Deleting permanently straight from a live record does the same clean-up as a normal delete
   // first (its schedule, reminders, follow-up tasks and links), so nothing is left behind.
   const live = t.kind !== "list" && !t.hardDelete && row["Deleted"] !== true;
   if (live) {
      modChange_(def, req.table, row, { "Deleted": true, "Deleted By": user.id, "Deleted At": new Date() }, user, "Soft delete");
      if (def.afterDelete) def.afterDelete(req.table, row, user);
      modForget_(def, req.table);
      row = modFind_(def, req.table, req.id, true);
   }
   modRemoveRow_(def, req.table, row);
   if (t.hardDelete && def.afterDelete) def.afterDelete(req.table, row, user);
   const desc = coreDescribe_(Object.keys(row).filter(k => k[0] !== "_" && MOD_SYSTEM_COLS.indexOf(k) === -1)
      .reduce((o, k) => { o[k] = row[k]; return o; }, {}));
   modLog_(def, user, "Delete", t.label, modTitle_(def, t, row), "Permanently deleted. Was: " + desc);
   return { purged: true };
}


// ============================================================
// MODULE ACTIONS, HOME DATA, SETUP
// ============================================================

// "<module>.<action>" requests go to the module's own handler.
function modRouteAction_(req, user) {
   const parts = String(req.action).split(".");
   const def = modDefs_()[parts[0]];
   if (!def || !def.actions || !def.actions[parts[1]]) throw coreError_("BAD_REQUEST", "Unknown action.");
   const a = def.actions[parts[1]];
   if (!a.write) return a.fn(req, user);
   req.module = parts[0];
   return modReply_(req, user, () => a.fn(req, user));
}

// Runs a save, then (when the app asks with reload: true) answers with the module's
// fresh screen data in the same reply, so the app needs no second request.
function modReply_(req, user, fn) {
   const result = coreWrite_(fn) || {};
   const def = modDefs_()[req.module];
   if (req.reload && def && def.actions && def.actions.load) {
      // Only what the save changed is read again: writes already dropped their tab from the
      // per-request cache, and the Core tabs (users, permissions) didn't change.
      MOD_ROWS = {};
      result.moduleData = def.actions.load.fn(req, user);
   }
   return result;
}

// Reads every tab of a module's spreadsheet in one request (see coreBatchRead_).
function modDateCols_(def) {
   const dateCols = {};
   Object.keys(def.tables).forEach(k => {
      const t = def.tables[k], cols = {};
      t.fields.forEach(f => { if (f.type === "date" || f.type === "datetime" || f.type === "time") cols[f.name] = f.type; });
      ["Added At", "Updated At", "Deleted At"].forEach(n => cols[n] = "datetime");
      dateCols[t.tab] = cols;
   });
   return dateCols;
}
let MOD_READ = {};   // modules read in this request (see coreLearnReads_)
// Reads several modules' spreadsheets at the same time.
function modPrefetchMany_(keys) {
   const defs = modDefs_();
   coreBatchReadMany_(keys.filter(k => defs[k] && modSsId_(k)).map(k => {
      const d = defs[k];
      return { id: modSsId_(k), names: Object.keys(d.tables).map(x => d.tables[x].tab), dateCols: modDateCols_(d) };
   }));
}
function modPrefetch_(def) {
   MOD_READ[def.key] = true;
   const dateCols = modDateCols_(def);
   const tabs = Object.keys(def.tables).map(k => def.tables[k].tab), id = modSsId_(def.key);
   if (id && coreBatchReadById_(id, tabs, dateCols)) return;
   coreBatchRead_(modSs_(def.key), tabs, dateCols);
}

// Due Soon items and Home tile summaries from every module that's set up.
// A module that fails here never breaks Home.
// Speed: each module's part is cached per person for 15 minutes and redone as soon as anything
// writes to that module's spreadsheet (its "generation" changes), Core settings or permissions
// change, or the day changes. fresh (the Refresh button) works everything out again.
const MOD_HOME_TTL = 900;
function modHomeData_(user, days, visibleModules, fresh) {
   const out = { dueSoon: [], summaries: {}, tasks: [] };
   const defs = modDefs_();
   const live = visibleModules.filter(m => { const d = defs[m.key]; return d && d.home && m.spreadsheetId && m.status === "Active"; });
   const today = Utilities.formatDate(new Date(), coreTz_(), "yyyy-MM-dd");
   const keyOf = m => "home_" + m.key + "_" + user.id + "_" + days;
   const cache = CacheService.getScriptCache();
   let got = {};
   try { got = cache.getAll(["gen_all"].concat(live.map(m => "gen_" + m.spreadsheetId), live.map(keyOf))) || {}; } catch (e) { got = {}; }
   const genAll = got["gen_all"] || "0", put = {}, hit = {}, stamps = {};
   live.forEach(m => {
      stamps[m.key] = today + "|" + genAll + "|" + (got["gen_" + m.spreadsheetId] || "0");
      if (!fresh && got[keyOf(m)]) {
         try { const c = JSON.parse(got[keyOf(m)]); if (c.s === stamps[m.key]) hit[m.key] = c.r; } catch (e) { /* redo it */ }
      }
   });
   // Modules not in the cache: read all their spreadsheets at the same time first.
   const miss = live.filter(m => !hit[m.key]);
   if (miss.length > 1) {
      try { coreBatchReadMany_(miss.map(m => { const d = defs[m.key]; return { id: m.spreadsheetId, names: Object.keys(d.tables).map(k => d.tables[k].tab), dateCols: modDateCols_(d) }; })); }
      catch (e) { console.warn("Home prefetch failed: " + e); }
   }
   live.forEach(m => {
      const stamp = stamps[m.key];
      let r = hit[m.key] || null;
      if (!r) {
         try {
            r = defs[m.key].home(user, days) || {};
            const text = JSON.stringify({ s: stamp, r: r });
            if (text.length < 90000) put[keyOf(m)] = text;
         } catch (e) { console.warn(m.key + " home data failed: " + e); return; }
      }
      (r.dueSoon || []).forEach(d => out.dueSoon.push(Object.assign({ module: m.name }, d)));
      (r.tasks || []).forEach(t => out.tasks.push(t));
      if (r.taskDays) out.taskDays = r.taskDays;
      if (r.summary) out.summaries[m.key] = r.summary;
   });
   if (Object.keys(put).length) { try { cache.putAll(put, MOD_HOME_TTL); } catch (e) { /* ignore */ } }
   out.dueSoon.sort((a, b) => String(a.sortKey || a.when).localeCompare(String(b.sortKey || b.when)));
   return out;
}

// Builds a module's tabs (headers, frozen row, tick boxes, date formats).
// Only adds what's missing; never touches existing rows.
function modBuildTabs_(def) {
   const ss = modSs_(def.key);
   ss.setSpreadsheetTimeZone(coreTz_());
   Object.keys(def.tables).forEach(k => {
      const t = def.tables[k];
      let sheet = ss.getSheetByName(t.tab);
      const headers = modHeaders_(t);
      if (!sheet) sheet = ss.insertSheet(t.tab);
      let have = headers.slice();
      if (sheet.getLastRow() === 0) {
         sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold").setBackground("#d9d9d9");
         sheet.setFrozenRows(1);
      } else {
         // Add any columns that are new since the tab was made (on the end).
         have = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(h => String(h).trim());
         headers.filter(h => have.indexOf(h) === -1).forEach(h => {
            const c = have.filter(Boolean).length + 1;
            sheet.getRange(1, c).setValue(h).setFontWeight("bold").setBackground("#d9d9d9");
            have[c - 1] = h;
         });
         coreGridDirty_(sheet);
      }
      const col = name => have.indexOf(name) + 1;
      t.fields.forEach(f => {
         const c = col(f.name);
         if (f.type === "bool") sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setDataValidation(modCheckbox_());
         if (f.type === "date") sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("m/d/yyyy");
         if (f.type === "datetime") sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("m/d/yyyy h:mm am/pm");
         if (f.type === "money") sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("$#,##0.00");
         if (f.type === "time") sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("@");   // kept as text, e.g. 14:30
         if (f.digits || f.asText || f.type === "phone") sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat("@");   // plain text: keeps leading zeros (e.g. 0123)
      });
      // Tick boxes as validation only: empty cells show an unticked box without making
      // the tab look 1,000 rows long (which slows every read).
      ["Deleted"].concat(t.kind === "list" ? ["Active"] : []).forEach(n => sheet.getRange(2, col(n), sheet.getMaxRows() - 1, 1).setDataValidation(modCheckbox_()));
      ["Added At", "Updated At", "Deleted At"].forEach(n => sheet.getRange(2, col(n), sheet.getMaxRows() - 1, 1).setNumberFormat("m/d/yyyy h:mm am/pm"));
   });
   // Tab order as defined; drop the blank starter tab.
   Object.keys(def.tables).forEach((k, i) => { ss.setActiveSheet(ss.getSheetByName(def.tables[k].tab)); ss.moveActiveSheet(i + 1); });
   const blank = ss.getSheetByName("Sheet1");
   if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
   CORE_GRID = {}; coreCacheClear_(); MOD_ROWS = {};
}

function modCheckbox_() { return SpreadsheetApp.newDataValidation().requireCheckbox().build(); }

// One-time tidy for tabs made before tick boxes were validation-only: clears the
// unticked boxes below the last real row (so reads only cover real rows) and puts
// tick-box validation back on those columns. Never touches rows that have an ID.
function modTidyTabs_(def) {
   const ss = modSs_(def.key);
   const out = [];
   Object.keys(def.tables).forEach(k => {
      const t = def.tables[k];
      const sheet = ss.getSheetByName(t.tab);
      if (!sheet) return;
      const lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
      const ids = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues() : [];
      let used = 1;
      ids.forEach((r, i) => { if (String(r[0]).trim() !== "") used = i + 2; });
      if (lastRow > used) sheet.getRange(used + 1, 1, lastRow - used, lastCol).clearContent();
      const headers = sheet.getRange(1, 1, 1, Math.max(1, lastCol)).getValues()[0].map(h => String(h).trim());
      headers.forEach((h, i) => {
         const f = t.fields.find(x => x.name === h);
         if ((f && f.type === "bool") || h === "Deleted" || h === "Active") sheet.getRange(2, i + 1, sheet.getMaxRows() - 1, 1).setDataValidation(modCheckbox_());
      });
      out.push(t.tab + ": " + (used - 1) + " rows" + (lastRow > used ? " (cleared " + (lastRow - used) + " empty rows)" : ""));
   });
   CORE_GRID = {}; coreCacheClear_(); MOD_ROWS = {};
   return out;
}

// Adds many rows at once (imports): one write for the whole batch. Returns the new IDs.
function modBulkInsert_(def, tableKey, rows, user) {
   if (!rows.length) return [];
   const t = def.tables[tableKey];
   const sheet = modSheet_(def, t);
   const headers = modSheetHeaders_(sheet, t);
   let n = coreMaxNumber_(modRows_(def, tableKey, true).map(r => r[t.id]));
   const now = new Date();
   const ids = [];
   const lines = rows.map(r => {
      const rec = Object.assign({}, r);
      rec[t.id] = t.prefix + (++n);
      ids.push(rec[t.id]);
      if (t.kind === "list" && rec["Active"] === undefined) rec["Active"] = true;
      rec["Added By"] = rec["Added By"] || user.id; rec["Added At"] = now; rec["Deleted"] = false;
      return headers.map(h => rec[h] === undefined ? "" : rec[h]);
   });
   const start = coreLastDataRow_(sheet) + 1;
   const need = start + lines.length - 1;
   if (need > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
   sheet.getRange(start, 1, lines.length, headers.length).setValues(lines);
   coreGridDirty_(sheet);
   modForget_(def, tableKey);
   return ids;
}

// Adds seed rows to an empty table (setup only). rows: [{ field: value }]
function modSeed_(def, tableKey, rows, user) {
   if (modRows_(def, tableKey, true).length) return 0;
   const t = def.tables[tableKey];
   const sheet = modSheet_(def, t);
   const headers = modSheetHeaders_(sheet, t);
   let n = coreMaxNumber_([]);
   const now = new Date();
   const lines = rows.map(r => {
      const rec = Object.assign({}, r);
      rec[t.id] = t.prefix + (++n);
      if (t.kind === "list" && rec["Active"] === undefined) rec["Active"] = true;
      rec["Added By"] = user.id; rec["Added At"] = now; rec["Deleted"] = false;
      return headers.map(h => rec[h] === undefined ? "" : rec[h]);
   });
   if (lines.length) sheet.getRange(2, 1, lines.length, headers.length).setValues(lines);
   coreGridDirty_(sheet);
   modForget_(def, tableKey);
   return lines.length;
}

// ------------------------------------------------------------
// Files for modules that list their Drive folders as { table: { id, label } } (Inventory, Home).
// The file is saved to the table's folder, named "<nameOf(row)> – <label> – <date>", and its
// link written to the field. Files are served only to people who can see a row that links them.
// ------------------------------------------------------------
const MOD_FILE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic", "image/heif": ".heif", "application/pdf": ".pdf" };
// File names: the default "<who> – <what> – <date>"; a name the person typed (req.name) replaces it.
function modCleanName_(s) {
   return String(s || "").replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\b(undefined|null)\b/g, "")
      .split(" – ").map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean).join(" – ").slice(0, 140);
}
function modFileName_(custom, base, mimeType) {
   const typed = modCleanName_(String(custom || "").replace(/\.(jpe?g|png|webp|heic|heif|pdf)\s*$/i, ""));
   return (typed || modCleanName_(base) || "File") + (MOD_FILE_TYPES[mimeType] || "");
}
// The default name a file would get, for the name box under Take photo / Scan (req: table, field,
// id of the record, or values of a record not saved yet; a new record is named with the number it will get).
function modFileNamePreview_(def, req, user, baseOf) {
   const t = modTableDef_(def, req.table);
   if (!t.fields.some(x => x.name === req.field && x.type === "file")) throw coreError_("BAD_REQUEST", "That can't have a file.");
   if (!coreCan_(user, def.key, t.area, "view")) throw coreError_("FORBIDDEN", "You don't have access to do that.");
   const own = req.id ? modFind_(def, req.table, req.id) : { [t.id]: modNextId_(def, req.table) };
   const row = Object.assign({}, own, req.values || {});
   row[t.id] = own[t.id];
   return { name: modCleanName_(baseOf(row)) };
}
function modUploadBase_(def, folders, req, row, nameOf, dateOf) {
   const t = modTableDef_(def, req.table), f = t.fields.find(x => x.name === req.field && x.type === "file") || {};
   const label = typeof folders[req.table].label === "function" ? folders[req.table].label(row, f) : folders[req.table].label;
   return nameOf(row) + " – " + label + " – " + (dateOf(row) || vehToday_());
}
function modUploadTo_(def, folders, req, user, nameOf, dateOf) {
   const t = modTableDef_(def, req.table);
   const f = t.fields.find(x => x.name === req.field && x.type === "file");
   if (!f || !folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   const row = modFind_(def, req.table, req.id);
   modRequire_(user, def, t, "edit", row, {});
   const file = req.file || {};
   if (!MOD_FILE_TYPES[file.mimeType]) throw coreError_("INVALID", "Use a photo (JPG, PNG) or a PDF.");
   const bytes = Utilities.base64Decode(String(file.data || "").replace(/^data:[^,]*,/, ""));
   if (!bytes.length) throw coreError_("INVALID", "The file is empty.");
   if (bytes.length > 15 * 1024 * 1024) throw coreError_("INVALID", "That file is too large (15 MB at most).");
   const name = modFileName_(req.name, modUploadBase_(def, folders, req, row, nameOf, dateOf), file.mimeType);
   const saved = DriveApp.getFolderById(folders[req.table].id).createFile(Utilities.newBlob(bytes, file.mimeType, name));
   saved.setDescription(row[t.id] + " · uploaded by " + user.name + " (" + user.id + ") via Ayers Household");
   const url = "https://drive.google.com/file/d/" + saved.getId() + "/view";
   modChange_(def, req.table, row, { [f.name]: url }, user, "Add file");
   return { url: url, name: name };
}
function modClearFileOf_(def, req, user) {
   const t = modTableDef_(def, req.table);
   const f = t.fields.find(x => x.name === req.field && x.type === "file");
   if (!f) throw coreError_("BAD_REQUEST", "That has no file.");
   const row = modFind_(def, req.table, req.id);
   modRequire_(user, def, t, "edit", row, {});
   modChange_(def, req.table, row, { [f.name]: "" }, user, "Remove file");
   return { cleared: true };
}
// What a "<module>.file" action sends back for an <img>: the whole file, or, with req.size "thumb",
// a small copy (about 400 px, Drive's own thumbnail) for lists and tiles. Small copies are kept in the
// script cache for 6 hours, so the second person to open a list doesn't wait on Drive.
const MOD_THUMB_PX = 400;
function modFileOut_(fileId, req) {
   let file;
   try { file = DriveApp.getFileById(fileId); } catch (e) { throw coreError_("NOT_FOUND", "The file couldn't be found in Drive (it may have been moved or deleted)."); }
   if (req && req.size === "thumb" && /^image\//.test(file.getMimeType())) {
      const cache = CacheService.getScriptCache(), ck = "fthumb_" + MOD_THUMB_PX + "_" + fileId;
      const hit = cache.get(ck);
      if (hit) { try { return { file: JSON.parse(hit) }; } catch (e) { /* fetch it again */ } }
      const t = modThumb_(file);
      if (t && t.getBytes().length) {
         const out = { mimeType: t.getContentType() || "image/jpeg", data: Utilities.base64Encode(t.getBytes()), name: file.getName(), thumb: true };
         if (out.data.length < 95000) { try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) { /* too big to keep */ } }
         return { file: out };
      }
   }
   const blob = file.getBlob();
   return { file: { mimeType: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), name: blob.getName() } };
}
// Drive's thumbnail at MOD_THUMB_PX (falls back to DriveApp's smaller one; null if there's none yet).
function modThumb_(file) {
   try {
      const auth = { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
      const meta = JSON.parse(UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + file.getId() + "?fields=thumbnailLink", auth).getContentText());
      if (meta && meta.thumbnailLink) {
         const r = UrlFetchApp.fetch(String(meta.thumbnailLink).replace(/=s\d+$/, "") + "=s" + MOD_THUMB_PX, auth);
         if (r.getResponseCode() === 200) return r.getBlob();
      }
   } catch (e) { /* try the other way */ }
   try { return file.getThumbnail(); } catch (e) { return null; }
}
// ------------------------------------------------------------
// Signed picture links (speed). Every reply that mentions Drive files carries fileSigs: a short code
// per file for this person, good for FILE_SIG_HOURS. The "files" action sends pictures for valid
// codes without reading the module's spreadsheet again (the reply that listed them already checked
// what this person may see). Codes: one HMAC per person per hour (Utilities is slow, ~2 ms each),
// then a SHA-256 in plain JS per file (fast) keyed with it.
// ------------------------------------------------------------
const FILE_SIG_HOURS = 12;
let MOD_SIGN_KEY = null, MOD_SIGN_UK = {};
function modSignKey_() {
   if (!MOD_SIGN_KEY) {
      const p = PropertiesService.getScriptProperties();
      MOD_SIGN_KEY = p.getProperty("FILE_SIGN_KEY");
      if (!MOD_SIGN_KEY) { MOD_SIGN_KEY = Utilities.getUuid() + Utilities.getUuid(); p.setProperty("FILE_SIGN_KEY", MOD_SIGN_KEY); }
   }
   return MOD_SIGN_KEY;
}
function modUserKey_(userId, exp) {
   const k = userId + "|" + exp;
   if (!MOD_SIGN_UK[k]) MOD_SIGN_UK[k] = Utilities.computeHmacSha256Signature(k, modSignKey_()).map(b => ((b & 255) + 256).toString(16).slice(1)).join("");
   return MOD_SIGN_UK[k];
}
const MOD_SHA_K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
// SHA-256 of an ASCII string, as hex.
function modSha256Hex_(str) {
   const bytes = []; for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 255);
   const bitLen = bytes.length * 8; bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
   for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bitLen >>> (i * 8)) & 255);
   const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19], W = new Array(64);
   const r = (x, n) => (x >>> n) | (x << (32 - n));
   for (let o = 0; o < bytes.length; o += 64) {
      for (let t = 0; t < 16; t++) W[t] = (bytes[o + 4 * t] << 24) | (bytes[o + 4 * t + 1] << 16) | (bytes[o + 4 * t + 2] << 8) | bytes[o + 4 * t + 3];
      for (let t = 16; t < 64; t++) { const s0 = r(W[t - 15], 7) ^ r(W[t - 15], 18) ^ (W[t - 15] >>> 3), s1 = r(W[t - 2], 17) ^ r(W[t - 2], 19) ^ (W[t - 2] >>> 10); W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
         const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + MOD_SHA_K[t] + W[t]) | 0;
         const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
         h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
   }
   return H.map(x => ((x >>> 0) + 0x100000000).toString(16).slice(1)).join("");
}
const modHourNow_ = () => Math.floor(Date.now() / 3600000);
function modFileSig_(userId, fileId, exp) { return exp + "." + modSha256Hex_(modUserKey_(userId, exp) + "|" + fileId).slice(0, 32); }
function modFileSigOk_(userId, fileId, sig) {
   const m = /^(\d+)\.[0-9a-f]{32}$/.exec(String(sig || ""));
   if (!m) return false;
   const exp = Number(m[1]), now = modHourNow_();
   if (exp < now || exp > now + FILE_SIG_HOURS + 1) return false;
   return modFileSig_(userId, fileId, exp) === sig;
}
// Adds fileSigs to a reply for every Drive file it mentions (…/file/d/<id>/…).
function modSignFiles_(result, user) {
   if (!result || typeof result !== "object" || !user) return;
   const ids = {}, re = /\/file\/d\/([A-Za-z0-9_-]{10,})/g;
   let seen = 0;
   const walk = (v, depth) => {
      if (v === null || v === undefined || depth > 10 || seen > 300000) return;
      if (typeof v === "string") { if (v.length < 400 && v.indexOf("/file/d/") !== -1) { let m; re.lastIndex = 0; while ((m = re.exec(v))) ids[m[1]] = true; } return; }
      if (typeof v !== "object" || v instanceof Date) return;
      seen++;
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) walk(v[i], depth + 1); }
      else Object.keys(v).forEach(k => walk(v[k], depth + 1));
   };
   walk(result, 0);
   const list = Object.keys(ids);
   if (!list.length) return;
   const exp = modHourNow_() + FILE_SIG_HOURS, sigs = {};
   list.forEach(id => { sigs[id] = modFileSig_(user.id, id, exp); });
   result.fileSigs = sigs;
}
// req: { items: [{ fileId, sig, size }] } (up to 8) -> { files: { "<fileId>|<size>": file | { error } } }
// Small copies: one cache read for all of them, and Drive asked for the missing ones all at once.
function modFiles_(req, user) {
   const out = {}, todo = [];
   (Array.isArray(req.items) ? req.items : []).slice(0, 8).forEach(x => {
      const id = String((x && x.fileId) || ""), size = x && x.size === "thumb" ? "thumb" : "full", key = id + "|" + size;
      if (out[key] || todo.some(t => t.key === key)) return;
      if (!/^[A-Za-z0-9_-]{10,}$/.test(id) || !modFileSigOk_(user.id, id, x.sig)) { out[key] = { error: "SIG" }; return; }
      todo.push({ id: id, size: size, key: key });
   });
   const one = x => { try { out[x.key] = modFileOut_(x.id, { size: x.size }).file; } catch (e) { out[x.key] = { error: e.apiCode || "ERROR" }; } };
   const small = todo.filter(x => x.size === "thumb"), ck = id => "fthumb_" + MOD_THUMB_PX + "_" + id;
   let hits = {};
   if (small.length) { try { hits = CacheService.getScriptCache().getAll(small.map(x => ck(x.id))) || {}; } catch (e) { hits = {}; } }
   const miss = small.filter(x => { const h = hits[ck(x.id)]; if (!h) return true; try { out[x.key] = JSON.parse(h); return false; } catch (e) { return true; } });
   if (miss.length) { const got = modThumbsMany_(miss.map(x => x.id)); miss.forEach(x => { if (got[x.id]) out[x.key] = got[x.id]; else one(x); }); }
   todo.filter(x => x.size === "full").forEach(one);
   return { files: out };
}
// Drive thumbnails for several image files at once (two rounds of parallel fetches); keeps them in the cache.
function modThumbsMany_(ids) {
   const out = {};
   try {
      const auth = { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
      const metas = UrlFetchApp.fetchAll(ids.map(id => Object.assign({ url: "https://www.googleapis.com/drive/v3/files/" + id + "?fields=thumbnailLink,name,mimeType" }, auth)));
      const want = [];
      metas.forEach((r, i) => {
         try { const m = JSON.parse(r.getContentText()); if (m && m.thumbnailLink && /^image\//.test(m.mimeType || "")) want.push({ id: ids[i], name: m.name || "", url: String(m.thumbnailLink).replace(/=s\d+$/, "") + "=s" + MOD_THUMB_PX }); } catch (e) { /* that one goes the slow way */ }
      });
      if (!want.length) return out;
      const put = {};
      UrlFetchApp.fetchAll(want.map(w => Object.assign({ url: w.url }, auth))).forEach((r, i) => {
         if (r.getResponseCode() !== 200) return;
         const b = r.getBlob(), bytes = b.getBytes();
         if (!bytes.length) return;
         const f = { mimeType: b.getContentType() || "image/jpeg", data: Utilities.base64Encode(bytes), name: want[i].name, thumb: true };
         out[want[i].id] = f;
         if (f.data.length < 95000) put["fthumb_" + MOD_THUMB_PX + "_" + want[i].id] = JSON.stringify(f);
      });
      if (Object.keys(put).length) { try { CacheService.getScriptCache().putAll(put, 21600); } catch (e) { /* too big to keep */ } }
   } catch (e) { /* each goes the slow way */ }
   return out;
}
function modServeFile_(def, req, user) {
   const fileId = String(req.fileId || "");
   if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw coreError_("BAD_REQUEST", "Unknown file.");
   modPrefetch_(def);
   const found = Object.keys(def.tables).some(k => {
      const t = def.tables[k], fields = t.fields.filter(f => f.type === "file").map(f => f.name);
      if (!fields.length || !coreCan_(user, def.key, t.area, "view")) return false;
      return modRows_(def, k).some(r => fields.some(n => String(r[n] || "").indexOf("/d/" + fileId + "/") !== -1));
   });
   if (!found) throw coreError_("NOT_FOUND", "That file isn't linked to anything you can see.");
   return modFileOut_(fileId, req);
}
