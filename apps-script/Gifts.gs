// =========================================================
// AYERS HOUSEHOLD - WISHLIST & GIFTS MODULE
// =========================================================
// Data lives in the "Ayers Household - Wishlist & Gifts" spreadsheet (made by giftsSetup()).
//
//   Wishes    each person's own wishlist. Only the owner changes it; everyone else sees it,
//             except people the owner picked under Hide from.
//   Gifts     gifts being planned or bought, for family or people outside it. Claiming a wish
//             makes a gift linked to it (Wish ID), so nobody buys it twice.
//   Budgets   what to spend on a person for an occasion and year.
//   People    people outside the family who get gifts (they don't sign in).
//   Lists     Occasion and Relationship dropdowns.
//
// Keeping surprises (gftHidden_ is the one rule, used for every read and every change):
//   - A gift or budget is never sent to the person it's for, Admin included.
//   - A private gift is only sent to whoever added it. If it's a claimed wish, others see just "Claimed".
//   - A gift from a wish that's hidden from someone is hidden from them too.
//   - The owner of a wish is never told it's claimed, not even when they change or delete it.
//   - quietLog: nothing here goes to the Change Log, which admins can read.
// The spreadsheet itself holds everything in plain sight: anyone who can open it in Drive sees it all.
//
// Areas: wishlists, gifts (with People and the lists), budgets.
// Run giftsSetup() once from the script editor.
// =========================================================

const GFT_STATUS = ["Idea", "To buy", "Bought", "Wrapped", "Given"];
const GFT_PRIORITY = ["Really want", "Would like", "Nice to have"];

function giftsDef_() {
   return {
      key: "gifts",
      name: "Wishlist & Gifts",
      areas: ["wishlists", "gifts", "budgets"],
      tables: {
         wishes: { tab: "Wishes", label: "Wishes", id: "Wish ID", prefix: "WSH-", kind: "record", area: "wishlists",
            title: r => r["Item"],
            fields: [
               { name: "Item", type: "text", required: true },
               { name: "Owner", type: "user", readOnly: true, hidden: true },
               { name: "Link", type: "url", hint: "Paste the store's web page" },
               { name: "Photo", label: "Picture", type: "file" },
               { name: "Price", label: "About how much", type: "money" },
               { name: "Store", type: "text" },
               { name: "Details", label: "Size, color, model", type: "text" },
               { name: "Priority", type: "choice", options: GFT_PRIORITY },
               { name: "Notes", type: "longtext" },
               { name: "Hidden From", label: "Hide from", type: "users", hint: "They won't see this item. Leave blank to show everyone." },
               { name: "Status", type: "choice", options: ["Wanted", "Got it"], default: "Wanted", required: true }
            ] },
         gifts: { tab: "Gifts", label: "Gifts", id: "Gift ID", prefix: "GFT-", kind: "record", area: "gifts",
            title: r => r["Item"],
            fields: [
               { name: "Item", label: "Gift", type: "text", required: true },
               { name: "For", type: "xref", required: true },
               { name: "Status", type: "choice", options: GFT_STATUS, default: "Idea", required: true },
               { name: "Occasion", type: "list", list: "Occasion" },
               { name: "Year", type: "number" },
               { name: "Price", type: "money", hint: "What it cost, or about how much for now" },
               { name: "Store", type: "text" },
               { name: "Link", type: "url" },
               { name: "Notes", type: "longtext" },
               { name: "Private", label: "Only I can see this", type: "bool" },
               { name: "Wish ID", type: "text", readOnly: true, hidden: true }
            ] },
         budgets: { tab: "Budgets", label: "Budgets", id: "Budget ID", prefix: "BDG-", kind: "record", area: "budgets",
            title: r => gftName_(r["For"]) + " · " + [r["Occasion"], r["Year"]].filter(Boolean).join(" "),
            fields: [
               { name: "For", type: "xref", required: true },
               { name: "Occasion", type: "list", list: "Occasion", required: true },
               { name: "Year", type: "number", required: true },
               { name: "Budget", type: "money", required: true },
               { name: "Notes", type: "text" }
            ] },
         people: { tab: "People", label: "People", id: "Person ID", prefix: "PPL-", kind: "record", area: "gifts", addNew: true,
            title: r => r["Name"],
            fields: [
               { name: "Name", type: "text", required: true },
               { name: "Relationship", type: "list", list: "Relationship" },
               { name: "Birthday", type: "date" },
               { name: "Notes", type: "longtext", hint: "Sizes, likes, what not to get…" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "gifts",
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Occasion", "Relationship"],
      quietLog: true,          // admins read the Change Log: a gift for them would show there
      rowHidden: gftHidden_,
      xrefOk: (f, v) => gftRecipientOk_(v),
      guard: gftGuard_,
      beforeSave: gftBeforeSave_,
      home: gftHome_,
      actions: {
         load:  { fn: gftLoad_ },
         claim: { fn: gftClaim_, write: true },
         file:      { fn: gftServeFile_ },
         upload:    { fn: gftUpload_, write: true },
         fileName:  { fn: gftFileName_ },
         clearFile: { fn: (req, user) => modClearFileOf_(giftsDef_(), req, user), write: true }
      }
   };
}

const gftKey_ = s => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
const gftIds_ = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
const gftWishHidden_ = (w, user) => w["Owner"] !== user.id && gftIds_(w["Hidden From"]).indexOf(user.id) !== -1;

// "For" holds a family member (USR-…) or someone on the People tab (PPL-…).
function gftRecipientOk_(id) {
   return coreGetUsers_().some(u => u.id === id && u.active) || modRows_(giftsDef_(), "people").some(p => p["Person ID"] === id);
}
function gftName_(id) {
   const u = coreGetUsers_().find(x => x.id === id);
   if (u) return u.name;
   const p = modRows_(giftsDef_(), "people", true).find(x => x["Person ID"] === id);
   return p ? p["Name"] : id;
}

// ------------------------------------------------------------
// Rules
// ------------------------------------------------------------

// True if this person must not know the row exists. Admins get no exception.
function gftHidden_(tableKey, row, user) {
   if (tableKey === "wishes") return gftWishHidden_(row, user);
   if (tableKey === "budgets") return row["For"] === user.id;
   if (tableKey === "gifts") {
      if (row["For"] === user.id) return true;
      if (row["Added By"] === user.id) return false;
      if (row["Private"] === true) return true;
      const w = gftWishOf_(row);
      return !!w && gftWishHidden_(w, user);
   }
   return false;
}

// The wish a gift was claimed from (null if it's gone for good). Owner and dates are compared
// because a permanently deleted wish's number can be used again by a newer one.
function gftWishOf_(gift) {
   if (!gift["Wish ID"]) return null;
   return modRows_(giftsDef_(), "wishes", true).find(w => w["Wish ID"] === gift["Wish ID"] && w["Owner"] === gift["For"] &&
      String(w["Added At"]) <= String(gift["Added At"])) || null;
}

function gftGuard_(user, tableKey, op, row, values) {
   if (tableKey === "wishes" && row && row["Owner"] !== user.id) throw coreError_("FORBIDDEN", "Only " + gftName_(row["Owner"]) + " can change their wishlist.");
   if (tableKey === "gifts" && op === "edit" && row) {
      const v = values || {};
      if (row["Wish ID"] && "For" in v && v["For"] !== row["For"]) throw coreError_("INVALID", "This came from a wishlist, so who it's for can't change. Unclaim it and add a new gift instead.");
      if ("For" in v && v["For"] === row["Added By"] && row["For"] !== v["For"]) throw coreError_("INVALID", gftName_(v["For"]) + " added this gift, so it can't be for them.");
      if ("Private" in v && row["Added By"] !== user.id && coreBool_(v["Private"]) !== (row["Private"] === true)) throw coreError_("FORBIDDEN", "Only whoever added a gift can make it private.");
   }
}

function gftBeforeSave_(tableKey, values, before, user) {
   const merged = Object.assign({}, before || {}, values);
   ["Price", "Budget"].forEach(k => { if (values[k] !== undefined && values[k] !== "" && values[k] < 0) throw coreError_("INVALID", k + " can't be less than zero."); });
   if (values["Link"]) values["Link"] = gftLink_(values["Link"]);
   if (tableKey === "wishes") {
      if (!before) values["Owner"] = user.id;
      if ("Hidden From" in values) values["Hidden From"] = gftIds_(values["Hidden From"]).filter(id => id !== user.id).join(",");
      if (!merged["Status"]) values["Status"] = "Wanted";
   }
   if (tableKey === "gifts" || tableKey === "budgets") {
      if (merged["For"] === user.id) throw coreError_("INVALID", tableKey === "gifts" ? "That's you. Add it to your wishlist instead." : "You can't set a budget for yourself.");
      if (merged["Year"] === "" || merged["Year"] === undefined) values["Year"] = merged["Year"] = Number(vehToday_().slice(0, 4));
      if (merged["Year"] !== Math.floor(merged["Year"]) || merged["Year"] < 2000 || merged["Year"] > 2100) throw coreError_("INVALID", "Year must look like " + vehToday_().slice(0, 4) + ".");
   }
   if (tableKey === "budgets") {
      const clash = modRows_(giftsDef_(), "budgets").find(b => (!before || b["Budget ID"] !== before["Budget ID"]) && b["For"] === merged["For"] &&
         gftKey_(b["Occasion"]) === gftKey_(merged["Occasion"]) && Number(b["Year"]) === Number(merged["Year"]));
      if (clash) throw coreError_("INVALID", "There's already a budget for " + gftName_(merged["For"]) + " for " + merged["Occasion"] + " " + merged["Year"] + ". Change that one instead.");
   }
   return values;
}

// A web address only. Store apps share "Name of thing https://…": the address is picked out.
function gftLink_(v) {
   const s = String(v).trim(), found = /https?:\/\/\S+/i.exec(s);
   if (found) return found[0];
   if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s)) return "https://" + s;
   throw coreError_("INVALID", "The link must be a web address, like https://www.target.com/…");
}

// req: { id, private? } -> a gift made from someone's wish ("I'll get this").
function gftClaim_(req, user) {
   const def = giftsDef_();
   if (!coreCan_(user, "gifts", "wishlists", "view") || !coreCan_(user, "gifts", "gifts", "add")) throw coreError_("FORBIDDEN", "Your access can't claim gifts.");
   const w = modFind_(def, "wishes", req.id);
   modCheckSeen_(def, "wishes", w, user);
   if (w["Owner"] === user.id) throw coreError_("INVALID", "That's on your own wishlist.");
   if (w["Status"] === "Got it") throw coreError_("INVALID", gftName_(w["Owner"]) + " already has that.");
   const taken = gftClaimOf_(def, w);
   if (taken) {
      if (taken["Added By"] === user.id) return { id: taken["Gift ID"], already: true };
      throw coreError_("INVALID", (gftHidden_("gifts", taken, user) ? "Someone" : gftName_(taken["Added By"])) + " already claimed that.");
   }
   const id = modInsert_(def, "gifts", { "Item": w["Item"], "For": w["Owner"], "Status": "To buy", "Year": Number(vehToday_().slice(0, 4)),
      "Price": w["Price"], "Store": w["Store"], "Link": w["Link"], "Private": req.private === true, "Wish ID": w["Wish ID"] }, user);
   return { id: id };
}
function gftClaimOf_(def, wish) {
   return modRows_(def, "gifts").find(g => { const w = g["Wish ID"] === wish["Wish ID"] ? gftWishOf_(g) : null; return !!w; }) || null;
}

// ------------------------------------------------------------
// Pictures on wishes: Drive ▸ Wishlist & Gifts ▸ Photos
// ------------------------------------------------------------
function gftFolders_() {
   const id = PropertiesService.getScriptProperties().getProperty("GFT_PHOTOS_FOLDER");
   if (!id) throw coreError_("SETUP", "Wishlist pictures aren't set up. Run wishlistUpdate().");
   return { wishes: { id: id, label: "Wish" } };
}
const gftNameOf_ = row => gftName_(row["Owner"]) + " – " + row["Item"];
function gftUpload_(req, user) {
   const def = giftsDef_();
   const row = modFind_(def, req.table, req.id);
   modCheckSeen_(def, req.table, row, user);
   return modUploadTo_(def, gftFolders_(), req, user, gftNameOf_, () => vehToday_());
}
function gftFileName_(req, user) {
   const def = giftsDef_(), folders = gftFolders_();
   if (!folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, folders, req, row, gftNameOf_, () => vehToday_()));
}
// Like modServeFile_, but only pictures on wishes this person may see.
function gftServeFile_(req, user) {
   const def = giftsDef_();
   const fileId = String(req.fileId || "");
   if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw coreError_("BAD_REQUEST", "Unknown file.");
   if (!coreCan_(user, "gifts", "wishlists", "view")) throw coreError_("FORBIDDEN", "You don't have access to wishlists.");
   modPrefetch_(def);
   const found = modRows_(def, "wishes").some(w => String(w["Photo"] || "").indexOf("/d/" + fileId + "/") !== -1 && !gftHidden_("wishes", w, user));
   if (!found) throw coreError_("NOT_FOUND", "That file isn't linked to anything you can see.");
   let blob;
   try { blob = DriveApp.getFileById(fileId).getBlob(); } catch (e) { throw coreError_("NOT_FOUND", "The file couldn't be found in Drive (it may have been moved or deleted)."); }
   return { file: { mimeType: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), name: blob.getName() } };
}

// Run once from the script editor (safe to run again): adds the Picture column to Wishes, makes the
// Photos folder, and puts every Collectibles item marked "I want this" on its owner's wishlist.
function wishlistUpdate() {
   const out = [], def = giftsDef_();
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   modBuildTabs_(def);
   out.push("Wishes tab up to date");
   const props = PropertiesService.getScriptProperties();
   if (!props.getProperty("GFT_PHOTOS_FOLDER")) {
      const m = coreModules_().find(x => x.key === "gifts");
      if (!m || !m.folderId) throw new Error("Wishlist & Gifts has no Folder ID on the Modules tab.");
      props.setProperty("GFT_PHOTOS_FOLDER", DriveApp.getFolderById(m.folderId).createFolder("Photos").getId());
      out.push("Photos folder made");
   }
   MOD_ROWS = {};
   if (typeof colWantSyncAll_ === "function" && coreModules_().some(x => x.key === "collectibles" && x.spreadsheetId)) out.push("Collectibles wants added to wishlists: " + colWantSyncAll_(owner));
   coreFlushLog_();
   SpreadsheetApp.flush();
   console.log("Wishlist update done | " + out.join(" | "));
   return out.join(" | ");
}

// ------------------------------------------------------------
// Load and Home: only what this person may know
// ------------------------------------------------------------
function gftLoad_(req, user) {
   const def = giftsDef_();
   const see = a => coreCan_(user, "gifts", a, "view");
   if (!def.areas.some(see)) throw coreError_("FORBIDDEN", "You don't have access to Wishlist & Gifts.");
   modPrefetch_(def);
   const seen = k => modRows_(def, k).filter(r => !gftHidden_(k, r, user));
   // Who else a wish is hidden from is only the owner's business.
   const wishes = see("wishlists") ? seen("wishes").map(w => w["Owner"] === user.id ? w : Object.assign({}, w, { "Hidden From": "" })) : [];
   // Claims on other people's wishes; never on your own.
   const claims = {};
   wishes.filter(w => w["Owner"] !== user.id).forEach(w => {
      const g = gftClaimOf_(def, w);
      if (g) claims[w["Wish ID"]] = gftHidden_("gifts", g, user) ? { by: "", status: "Claimed" } : { by: g["Added By"], status: g["Status"], giftId: see("gifts") ? g["Gift ID"] : "" };
   });
   const users = coreGetUsers_();
   return {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), me: user.id,
      users: users.filter(u => u.active).map(u => ({ id: u.id, name: u.name })),
      wishes: wishes, claims: claims,
      gifts: see("gifts") ? seen("gifts") : [],
      budgets: see("budgets") ? seen("budgets") : [],
      // Budgets count what the people who share them spend, not a child's own gift to a sibling.
      budgetPeople: see("budgets") ? users.filter(u => coreCan_(u, "gifts", "budgets", "view")).map(u => u.id) : [],
      people: see("gifts") || see("budgets") ? modRows_(def, "people", true) : [],   // deleted ones too, so old gifts keep their name
      lists: modRows_(def, "lists")
   };
}

// Tile: "5 on my wishlist · 3 to buy". Nothing for Due Soon.
function gftHome_(user) {
   const out = { dueSoon: [] }, def = giftsDef_(), parts = [];
   const wl = coreCan_(user, "gifts", "wishlists", "view"), gf = coreCan_(user, "gifts", "gifts", "view");
   if (!wl && !gf) return out;
   modPrefetch_(def);
   if (wl) parts.push(modRows_(def, "wishes").filter(w => w["Owner"] === user.id && w["Status"] !== "Got it").length + " on my wishlist");
   if (gf) {
      const n = modRows_(def, "gifts").filter(g => g["Added By"] === user.id && g["Status"] === "To buy" && !gftHidden_("gifts", g, user)).length;
      if (n) parts.push(n + " to buy");
   }
   out.summary = parts.join(" · ");
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Makes the Drive folder and
// spreadsheet, adds the module, its areas and starting access to Core, and fills the lists.
// Starting access: Brittany Editor; Jasper, Connor and Toby Data Entry, with no Budgets.
// ------------------------------------------------------------
const GFT_SEED = {
   occasions: ["Christmas", "Birthday", "Anniversary", "Valentine's Day", "Mother's Day", "Father's Day", "Graduation", "Just because", "Other"],
   relationships: ["Grandparent", "Parent", "Sibling", "Aunt / Uncle", "Cousin", "Niece / Nephew", "Friend", "Teacher", "Coach", "Coworker", "Neighbor", "Other"],
   areas: [["wishlists", "Wishlists", 10, "Each person's own wishlist, and seeing everyone else's"],
           ["gifts", "Gifts", 20, "Gifts being planned or bought, claiming wishes, people outside the family"],
           ["budgets", "Budgets", 30, "Gift budgets by person and occasion"]],
   access: [["USR-2", "", "Editor"], ["USR-3", "", "Data Entry"], ["USR-4", "", "Data Entry"], ["USR-5", "", "Data Entry"],
            ["USR-3", "budgets", "No Access"], ["USR-4", "budgets", "No Access"], ["USR-5", "budgets", "No Access"]]
};
function giftsSetup() {
   const out = [], T = CORE_CONFIG.tabs;
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const forget = () => { CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null; };
   const mods = coreSheet_(T.modules), findRow = () => coreTable_(T.modules).rows.find(r => r["Module Key"] === "gifts");
   if (!findRow()) {
      // "Off" until everything below is in place.
      coreAppendRow_(mods, { "Module Key": "gifts", "Module Name": "Wishlist & Gifts", "Status": "Off", "Sort": 85,
         "Description": "Everyone's wishlists, gifts to give and gift budgets." });
      out.push("Module added");
      forget();
   }
   const row = findRow(), mh = coreHeaderMap_(mods).map;
   // Each ID is saved as soon as it exists, so a run that stops part way never makes a second one.
   let folderId = String(row["Folder ID"] || "").trim(), ssId = String(row["Spreadsheet ID"] || "").trim();
   if (!folderId) {
      folderId = DriveApp.getFolderById(SETUP_FOLDERS.root).createFolder("Wishlist & Gifts").getId();
      mods.getRange(row._row, mh["folder id"]).setValue(folderId);
      SpreadsheetApp.flush();
      out.push("Folder made");
   }
   if (!ssId) {
      ssId = SpreadsheetApp.create("Ayers Household - Wishlist & Gifts").getId();
      mods.getRange(row._row, mh["spreadsheet id"]).setValue(ssId);
      SpreadsheetApp.flush();
      out.push("Spreadsheet made");
   }
   const file = DriveApp.getFileById(ssId), folder = DriveApp.getFolderById(folderId);
   const parents = file.getParents();
   if (!parents.hasNext() || parents.next().getId() !== folderId) file.moveTo(folder);
   forget();

   const def = giftsDef_();
   modBuildTabs_(def);
   const have = modRows_(def, "lists", true).map(r => r["List"]), lists = [];
   // Only a list that's still empty is filled, so values someone removed stay gone.
   if (have.indexOf("Occasion") === -1) GFT_SEED.occasions.forEach(v => lists.push({ "List": "Occasion", "Value": v, "Sort": "" }));
   if (have.indexOf("Relationship") === -1) GFT_SEED.relationships.forEach(v => lists.push({ "List": "Relationship", "Value": v, "Sort": "" }));
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);

   const haveAreas = coreAreas_().filter(a => a.module === "gifts").map(a => a.key);
   GFT_SEED.areas.filter(a => haveAreas.indexOf(a[0]) === -1).forEach(a =>
      coreAppendRow_(coreSheet_(T.areas), { "Module Key": "gifts", "Area Key": a[0], "Area Name": a[1], "Sort": a[2], "Description": a[3] }));
   // Starting access only the first time, so access an admin changed isn't put back.
   if (!coreGetPerms_().some(p => p.module === "gifts")) {
      const users = coreGetUsers_(true);
      GFT_SEED.access.forEach(a => {
         const u = users.find(x => x.id === a[0]);
         if (!u) return;
         coreAppendRow_(coreSheet_(T.perms), { "User ID": a[0], "Module Key": "gifts", "Area Key": a[1], "Role": a[2] });
         coreLog_(owner, "core", "Permissions", u.name, "Wishlist & Gifts" + (a[1] ? " / " + a[1] : ""), "Role: " + a[2], true);
         out.push(u.name + (a[1] ? " (" + a[1] + ")" : "") + ": " + a[2]);
      });
   }
   if (String(row["Status"] || "").trim() !== "Active") { mods.getRange(row._row, mh["status"]).setValue("Active"); out.push("Module on"); }
   forget();
   coreFlushLog_();
   SpreadsheetApp.flush();
   // Surprises are only hidden in the app, so say who else can open the sheet.
   const mine = Session.getEffectiveUser().getEmail().toLowerCase();
   const others = file.getEditors().concat(file.getViewers()).map(u => u.getEmail()).filter((e, i, a) => e && e.toLowerCase() !== mine && a.indexOf(e) === i);
   out.push(others.length ? "CHECK: the spreadsheet can also be opened in Drive by " + others.join(", ") + ", who would see every gift" : "Spreadsheet isn't shared with anyone");
   console.log("Wishlist & Gifts setup done | " + out.join(" | "));
   return out.join(" | ");
}
