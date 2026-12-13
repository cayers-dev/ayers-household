// =========================================================
// AYERS HOUSEHOLD - DRINKS TRIED MODULE
// =========================================================
// Data lives in the "Ayers Household - Drinks Tried" spreadsheet (Drinks Tried folder).
// Alcoholic drinks the family has tried, and how much each person liked them.
//
//   Drinks       one row per drink (name, type, brand, flavor, size, ABV, price, label photo)
//   Tries        each time someone had it: date, optional place, their rating, buy again.
//                Everyone rates only for themselves; the newest try is their rating.
//   Want to Try  drinks a person wants to try. Rating the drink takes it off their list.
//   Lists        Type and Location Tried dropdowns. A new place typed when rating is added.
//
// Access: the whole module is one Admin-set area (Admin ▸ Permissions ▸ Drinks Tried).
// AI search (Gemini): canned / bottled ready-to-drink versions of a drink that are commonly
// sold in stores. Needs GEMINI_API_KEY in Project Settings ▸ Script Properties (the same key
// Ayers Aquariums uses works; both apps then share Google's daily limit). 25 searches a day.
// Run drinksSetup() once from the script editor.
// =========================================================

const DRK_SPREADSHEET_ID = "1UiSQtEQtZGZct_97CD-dzXok3gpaSeWBc2UfgAQB4ik";
const DRK_FOLDER_ID = "1OjXxOEVBfUOD2o-GprdTC-nTPY-xPI-K";
const DRK_FOLDERS = { drinks: { id: "1rnAorRxBTRvpRUnhY3gX4VgyffDYZBF2", label: "Label" } };
const DRK_RATINGS = ["Love it", "Like it", "It's OK", "Dislike", "Never again"];
const DRK_AI = {
   daily: 25,                      // searches a day for the whole household
   defaultModel: "gemini-3.5-flash",
   fallbackModels: ["gemini-3.8-flash", "gemini-3.5-flash-lite"],
   budgetMs: 120000,               // stop trying busy models after this long
   apiBase: "https://generativelanguage.googleapis.com/v1beta/models/",
   cacheVersion: "1"
};

function drinksDef_() {
   return {
      key: "drinks",
      name: "Drinks Tried",
      areas: ["drinks"],
      tables: {
         drinks: { tab: "Drinks", label: "Drinks", id: "Drink ID", prefix: "DRK-", kind: "record", area: "drinks",
            title: r => r["Name"],
            fields: [
               { name: "Name", label: "Drink", type: "text", required: true },
               { name: "Type", type: "list", list: "Type" },
               { name: "Brand", label: "Brand / maker", type: "text" },
               { name: "Flavor", type: "text" },
               { name: "Size", type: "text", hint: "12 oz can, 750 ml bottle, 8-pack…" },
               { name: "ABV", label: "ABV %", type: "number" },
               { name: "Price", type: "money" },
               { name: "Where Sold", type: "text", hint: "Stores that carry it" },
               { name: "Label Photo", type: "file" },
               { name: "Canned Of", label: "Canned version of", type: "ref", ref: "drinks", readOnly: true },
               { name: "Source", type: "text", readOnly: true },
               { name: "Notes", type: "longtext" }
            ] },
         tries: { tab: "Tries", label: "Ratings", id: "Try ID", prefix: "TRY-", kind: "record", area: "drinks",
            title: r => [r["Rating"], vehNiceDate_(drkIso_(r["Date"]))].filter(Boolean).join(" · "),
            fields: [
               { name: "Drink ID", label: "Drink", type: "ref", ref: "drinks", required: true },
               { name: "Person", type: "user", readOnly: true },
               { name: "Date", type: "date", required: true },
               { name: "Location", label: "Location tried", type: "list", list: "Location" },
               { name: "Rating", type: "choice", options: DRK_RATINGS, required: true },
               { name: "Buy Again", type: "bool" },
               { name: "Notes", type: "text" }
            ] },
         wants: { tab: "Want to Try", label: "Want to Try", id: "Want ID", prefix: "WNT-", kind: "record", area: "drinks", hardDelete: true,
            title: r => r["Drink ID"],
            fields: [
               { name: "Drink ID", label: "Drink", type: "ref", ref: "drinks", required: true },
               { name: "Person", type: "user", readOnly: true },
               { name: "Source", type: "text", readOnly: true }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "drinks",
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Type", "Location"],
      beforeSave: drkBeforeSave_,
      afterDelete: drkAfterDelete_,
      guard: drkGuard_,
      home: drkHome_,
      actions: {
         load:      { fn: drkLoad_ },
         file:      { fn: (req, user) => modServeFile_(drinksDef_(), req, user) },
         upload:    { fn: drkUpload_, write: true },
         fileName:  { fn: drkFileName_ },
         clearFile: { fn: (req, user) => modClearFileOf_(drinksDef_(), req, user), write: true },
         rate:      { fn: drkRate_, write: true },
         log:       { fn: drkLog_, write: true },
         want:      { fn: drkWant_, write: true },
         find:      { fn: drkFind_ },
         saveFound: { fn: drkSaveFound_, write: true },
         shop:      { fn: drkShop_, write: true }
      }
   };
}

const drkIso_ = v => vehIso_(v);
const drkKey_ = s => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
function drkDrink_(def, id) { return modFind_(def, "drinks", id); }

// ------------------------------------------------------------
// Rules: everyone rates only for themselves
// ------------------------------------------------------------
function drkGuard_(user, tableKey, op, row, values) {
   if ((tableKey === "tries" || tableKey === "wants") && row && row["Person"] && row["Person"] !== user.id) {
      if (op === "edit") throw coreError_("FORBIDDEN", "Only " + ((coreGetUsers_().find(u => u.id === row["Person"]) || {}).name || "that person") + " can change their own rating.");
      if (op === "delete" && !user.admin) throw coreError_("FORBIDDEN", "You can only delete your own ratings.");
   }
}
function drkBeforeSave_(tableKey, values, before, user) {
   if ((tableKey === "tries" || tableKey === "wants") && !before) values["Person"] = user.id;
   if (tableKey === "drinks" && "ABV" in values && values["ABV"] !== "" && !(Number(values["ABV"]) >= 0 && Number(values["ABV"]) <= 100))
      throw coreError_("INVALID", "ABV must be between 0 and 100.");
   if (tableKey === "tries" && values["Date"] && drkIso_(values["Date"]) > vehToday_()) throw coreError_("INVALID", "The date tried can't be in the future.");
   return values;
}
// A deleted drink leaves no one wanting to try it.
function drkAfterDelete_(tableKey, row, user) {
   if (tableKey !== "drinks") return;
   const def = drinksDef_();
   modRows_(def, "wants").filter(w => w["Drink ID"] === row["Drink ID"]).sort((a, b) => b._row - a._row).forEach(w => modRemoveRow_(def, "wants", w));
}

// A Location value, adding it to the list when someone types a new place.
function drkLocation_(def, v, user) {
   v = String(v || "").replace(/\s+/g, " ").trim();
   if (!v) return "";
   if (v.length > 80) throw coreError_("INVALID", "That place name is too long.");
   const have = modListValues_(def, "Location").find(x => x.value.toLowerCase() === v.toLowerCase());
   if (have) {
      if (!have.active) throw coreError_("INVALID", "“" + have.value + "” is turned off on the Location list.");
      return have.value;
   }
   modBulkInsert_(def, "lists", [{ "List": "Location", "Value": v, "Sort": "" }], user);
   modForget_(def, "lists");
   return v;
}

// req: { drinkId, tryId?, values: { Date, Location, Rating, Buy Again, Notes } } -> the person's rating.
// A new try (or changing one of theirs). Rating a drink takes it off their Want to Try list.
function drkRate_(req, user) {
   const def = drinksDef_(), t = def.tables.tries;
   const drink = drkDrink_(def, req.drinkId);
   const raw = Object.assign({}, req.values || {});
   const loc = drkLocation_(def, raw["Location"], user);
   delete raw["Location"];
   let id = req.tryId || "";
   if (id) {
      const row = modFind_(def, "tries", id);
      if (row["Drink ID"] !== drink["Drink ID"]) throw coreError_("BAD_REQUEST", "That rating is for another drink.");
      modRequire_(user, def, t, "edit", row, raw);
      let values = modClean_(def, t, raw, user, row);
      values["Location"] = loc;
      values = drkBeforeSave_("tries", values, row, user);
      modCheckRequired_(t, Object.assign({}, row, values));
      modChange_(def, "tries", row, values, user);
   } else {
      modRequire_(user, def, t, "add", null, raw);
      let values = modClean_(def, t, Object.assign({ "Date": vehToday_() }, raw, { "Drink ID": drink["Drink ID"] }), user, null);
      values["Location"] = loc;
      values = drkBeforeSave_("tries", values, null, user);
      modCheckRequired_(t, values);
      id = modInsert_(def, "tries", values, user);
   }
   modRows_(def, "wants").filter(w => w["Drink ID"] === drink["Drink ID"] && w["Person"] === user.id).sort((a, b) => b._row - a._row)
      .forEach(w => modRemoveRow_(def, "wants", w));
   return { id: id };
}

// One step from the "Log a drink" form: the drink (picked, or new) and the person's rating
// (or "want to try") together.
// req: { drinkId? , drink?: { Name, Type, Brand, Flavor, Size, ABV, Price }, want?: true,
//        tryId?, values?: { Date, Location, Rating, Buy Again, Notes } } -> { drinkId, tryId, created }
function drkLog_(req, user) {
   const def = drinksDef_(), t = def.tables.drinks;
   let drinkId = String(req.drinkId || ""), created = false;
   // Check the rating before anything is saved, so a mistake never leaves a drink without one.
   if (!(req.want === true && !req.tryId)) {
      const v = req.values || {};
      if (DRK_RATINGS.indexOf(String(v["Rating"] || "")) === -1) throw coreError_("INVALID", "Pick how you liked it.");
      if (v["Date"] && String(v["Date"]).slice(0, 10) > vehToday_()) throw coreError_("INVALID", "The date tried can't be in the future.");
   }
   if (drinkId) drkDrink_(def, drinkId);
   else {
      const d = req.drink || {};
      const nm = String(d["Name"] || "").replace(/\s+/g, " ").trim();
      if (!nm) throw coreError_("INVALID", "Type the drink's name.");
      const br = drkKey_(d["Brand"]);
      const same = modRows_(def, "drinks").filter(x => drkKey_(x["Name"]) === drkKey_(nm) && (!br || drkKey_(x["Brand"]) === br));
      if (same.length === 1) drinkId = same[0]["Drink ID"];
      else {
         modRequire_(user, def, t, "add", null, d);
         const raw = {};
         ["Type", "Brand", "Flavor", "Size", "ABV", "Price"].forEach(k => { if (d[k] !== undefined && d[k] !== null && String(d[k]).trim() !== "") raw[k] = d[k]; });
         raw["Name"] = nm;
         let values = modClean_(def, t, raw, user, null);
         values = drkBeforeSave_("drinks", values, null, user);
         modCheckRequired_(t, values);
         drinkId = modInsert_(def, "drinks", values, user);
         created = true;
      }
   }
   if (req.want === true && !req.tryId) {
      drkWant_({ drinkId: drinkId, on: true, source: "Logged as want to try" }, user);
      return { drinkId: drinkId, tryId: "", created: created, want: true };
   }
   const r = drkRate_({ drinkId: drinkId, tryId: req.tryId, values: req.values || {} }, user);
   return { drinkId: drinkId, tryId: r.id, created: created };
}

// req: { drinkId, on: true|false, source? } -> on or off the person's Want to Try list.
function drkWant_(req, user) {
   const def = drinksDef_(), t = def.tables.wants;
   const drink = drkDrink_(def, req.drinkId);
   const mine = modRows_(def, "wants").filter(w => w["Drink ID"] === drink["Drink ID"] && w["Person"] === user.id);
   if (req.on === false) {
      mine.sort((a, b) => b._row - a._row).forEach(w => modRemoveRow_(def, "wants", w));
      return { on: false };
   }
   if (mine.length) return { on: true, already: true };
   modRequire_(user, def, t, "add", null, {});
   modInsert_(def, "wants", { "Drink ID": drink["Drink ID"], "Person": user.id, "Source": String(req.source || "").slice(0, 120) }, user);
   return { on: true };
}

const drkNameOf_ = row => row["Drink ID"] + " " + row["Name"], drkDateOf_ = row => vehToday_();
function drkUpload_(req, user) {
   const def = drinksDef_();
   return modUploadTo_(def, DRK_FOLDERS, req, user, drkNameOf_, drkDateOf_);
}
function drkFileName_(req, user) {
   const def = drinksDef_();
   if (!DRK_FOLDERS[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, DRK_FOLDERS, req, row, drkNameOf_, drkDateOf_));
}

// ------------------------------------------------------------
// AI search: canned / bottled versions commonly sold in stores
// ------------------------------------------------------------
function drkAiKey_() {
   const key = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
   return key ? key.trim() : "";
}
function drkAiUsedToday_() {
   return Number(PropertiesService.getScriptProperties().getProperty("DRK_AI_" + vehToday_()) || 0);
}
function drkAiCount_() {
   const lock = LockService.getScriptLock();
   lock.waitLock(10000);
   try {
      const p = PropertiesService.getScriptProperties(), k = "DRK_AI_" + vehToday_();
      const n = Number(p.getProperty(k) || 0);
      if (n >= DRK_AI.daily) throw coreError_("AI_LIMIT", "Today's " + DRK_AI.daily + " AI searches are used up. Try again tomorrow.");
      p.setProperty(k, String(n + 1));
      // Old day counters go.
      Object.keys(p.getProperties()).filter(x => /^DRK_AI_\d{4}-\d{2}-\d{2}$/.test(x) && x !== k).forEach(x => p.deleteProperty(x));
   } finally { lock.releaseLock(); }
}

// req: { drinkId? , q? } -> { results: [{ brand, product, flavor, type, pack, abv, stores, saved }], used, left }
function drkFind_(req, user) {
   const def = drinksDef_();
   if (!coreCan_(user, "drinks", "drinks", "add")) throw coreError_("FORBIDDEN", "Your access can't use the AI search.");
   if (!drkAiKey_()) throw coreError_("AI_SETUP", "AI search isn't set up yet. Add GEMINI_API_KEY in the script's Project Settings ▸ Script Properties.");
   let about = "";
   if (req.drinkId) {
      const d = drkDrink_(def, req.drinkId);
      about = [d["Name"], d["Type"] ? "(" + d["Type"] + ")" : "", d["Brand"] ? "by " + d["Brand"] : "", d["Flavor"] ? "flavor: " + d["Flavor"] : "", d["Notes"] ? "notes: " + String(d["Notes"]).slice(0, 300) : ""].filter(Boolean).join(" ");
   } else {
      about = String(req.q || "").replace(/\s+/g, " ").trim().slice(0, 200);
   }
   if (!about) throw coreError_("INVALID", "Type a drink to search for.");
   const cache = CacheService.getScriptCache(), ck = "drk_ai_" + DRK_AI.cacheVersion + "_" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, drkKey_(about), Utilities.Charset.UTF_8)).slice(0, 40);
   let results = null;
   const hit = cache.get(ck);
   if (hit) { try { results = JSON.parse(hit); } catch (e) { results = null; } }
   if (!results) {
      drkAiCount_();
      const types = modListValues_(def, "Type").filter(v => v.active).map(v => v.value);
      const prompt = "A household in the United States liked this alcoholic drink: " + about + ".\n" +
         "List up to 5 canned or bottled ready-to-drink products that taste like it and are commonly sold in US stores " +
         "(grocery stores, Costco, Target, Walmart, BevMo, Total Wine, liquor stores). Only list real products you are confident exist and are sold now. " +
         "Never guess: if you are not sure of a field, leave it as an empty string. Do not give prices.\n" +
         "Reply with JSON only: {\"results\":[{\"brand\":\"\",\"product\":\"\",\"flavor\":\"\",\"type\":\"\",\"pack\":\"\",\"abv\":\"\",\"stores\":\"\"}]}\n" +
         "product = the product name without the brand; type = one of: " + types.join(", ") + "; pack = can or bottle size and pack count (e.g. 12 oz cans, 8-pack); " +
         "abv = alcohol by volume as a number only (e.g. 4.5); stores = the kinds of stores that usually carry it (e.g. grocery, Costco, Total Wine).";
      const out = drkGemini_(prompt);
      const clean = s => String(s === undefined || s === null ? "" : s).replace(/\s+/g, " ").trim().slice(0, 120);
      results = (Array.isArray(out && out.results) ? out.results : []).slice(0, 5).map(r => {
         const abvN = Number(String(r.abv || "").replace(/[^\d.]/g, ""));
         return { brand: clean(r.brand), product: clean(r.product), flavor: clean(r.flavor),
            type: types.find(x => x.toLowerCase() === clean(r.type).toLowerCase()) || "", pack: clean(r.pack),
            abv: r.abv !== "" && abvN > 0 && abvN < 100 ? abvN : "", stores: clean(r.stores) };
      }).filter(r => r.product || r.brand);
      try { cache.put(ck, JSON.stringify(results), 21600); } catch (e) { /* not cached */ }
   }
   const have = modRows_(def, "drinks");
   results.forEach(r => { const d = drkSame_(have, r); r.saved = d ? d["Drink ID"] : ""; });
   return { results: results, about: about, left: Math.max(0, DRK_AI.daily - drkAiUsedToday_()) };
}
function drkResultName_(r) { return String(r.product || r.brand || "").trim(); }
function drkSame_(drinks, r) {
   const n = drkKey_(drkResultName_(r)), b = drkKey_(r.brand);
   return drinks.find(d => drkKey_(d["Name"]) === n && drkKey_(d["Brand"]) === b) || null;
}

// req: { result: {brand, product, flavor, type, pack, abv, stores}, fromId?, want: true } -> a drink
// made from an AI result (or the one already saved), on the person's Want to Try list.
function drkSaveFound_(req, user) {
   const def = drinksDef_(), t = def.tables.drinks;
   const r = req.result || {};
   const name = drkResultName_(r);
   if (!name) throw coreError_("INVALID", "That result has no name.");
   let from = null;
   if (req.fromId) from = drkDrink_(def, req.fromId);
   let d = drkSame_(modRows_(def, "drinks"), r), id = d ? d["Drink ID"] : "";
   if (!d) {
      modRequire_(user, def, t, "add", null, {});
      const type = modListValues_(def, "Type").find(v => v.active && v.value.toLowerCase() === String(r.type || "").toLowerCase());
      const canned = modListValues_(def, "Type").find(v => v.active && v.value === "Canned Cocktail");
      let values = modClean_(def, t, { "Name": name, "Brand": r.brand || "", "Flavor": r.flavor || "", "Size": r.pack || "", "ABV": r.abv === undefined ? "" : r.abv,
         "Where Sold": r.stores || "", "Type": type ? type.value : canned ? canned.value : "" }, user, null);
      values = drkBeforeSave_("drinks", values, null, user);
      values["Source"] = "AI search";
      if (from) values["Canned Of"] = from["Drink ID"];
      id = modInsert_(def, "drinks", values, user);
   }
   if (req.want !== false) {
      const rated = modRows_(def, "tries").some(x => x["Drink ID"] === id && x["Person"] === user.id);
      if (!rated) drkWant_({ drinkId: id, on: true, source: from ? "Canned version of " + from["Drink ID"] + " " + from["Name"] : "AI search" }, user);
   }
   return { id: id, existed: !!d };
}

// req: { drinkId } | { result } -> on the Shopping List (Drinks category).
function drkShop_(req, user) {
   const def = drinksDef_();
   if (typeof shoppingDef_ !== "function" || !coreModules_().some(m => m.key === "shopping" && m.spreadsheetId)) throw coreError_("INVALID", "The Shopping List isn't set up.");
   let item;
   if (req.drinkId) {
      const d = drkDrink_(def, req.drinkId);
      item = [d["Brand"], d["Name"], d["Flavor"] && drkKey_(d["Name"]).indexOf(drkKey_(d["Flavor"])) === -1 ? d["Flavor"] : "", d["Size"] ? "(" + d["Size"] + ")" : ""].filter(Boolean).join(" ");
   } else {
      const r = req.result || {};
      item = [r.brand, r.product, r.flavor && drkKey_(r.product).indexOf(drkKey_(r.flavor)) === -1 ? r.flavor : "", r.pack ? "(" + r.pack + ")" : ""].filter(Boolean).join(" ");
   }
   item = String(item || "").replace(/\s+/g, " ").trim().slice(0, 150);
   if (!item) throw coreError_("INVALID", "Nothing to add.");
   const sd = shoppingDef_();
   const cat = modListValues_(sd, "Category").find(v => v.active && v.value === "Drinks");
   const res = shoppingAddMany_({ items: [{ item: item }], category: cat ? cat.value : "" }, user);
   return { item: item, added: res.added, already: res.skipped.length > 0 };
}

// One Gemini call with the fallback models (same pattern as Ayers Aquariums).
function drkGemini_(prompt) {
   const key = drkAiKey_();
   const model = (PropertiesService.getScriptProperties().getProperty("GEMINI_MODEL") || DRK_AI.defaultModel).trim();
   const cache = CacheService.getScriptCache();
   const all = [model].concat(DRK_AI.fallbackModels.filter(m => m !== model));
   const ready = all.filter(m => !cache.get("ai_busy_" + m));
   const models = ready.length ? ready : all;
   const started = Date.now();
   let lastErr = null;
   for (let i = 0; i < models.length; i++) {
      if (i > 0 && Date.now() - started > DRK_AI.budgetMs) break;
      try { return drkGeminiOnce_(prompt, models[i], key); }
      catch (e) { lastErr = e; if (!e.aiRetry) throw e; cache.put("ai_busy_" + models[i], "1", 900); }
   }
   throw lastErr;
}
function drkGeminiOnce_(prompt, model, key, noThinking) {
   const body = { contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } } };
   if (noThinking) delete body.generationConfig.thinkingConfig;
   let res;
   try {
      res = UrlFetchApp.fetch(DRK_AI.apiBase + encodeURIComponent(model) + ":generateContent", {
         method: "post", contentType: "application/json", headers: { "x-goog-api-key": key }, payload: JSON.stringify(body), muteHttpExceptions: true });
   } catch (e) { throw coreError_("AI_ERROR", "Couldn't reach the AI service. Try again."); }
   const code = res.getResponseCode(), text = res.getContentText();
   if (code !== 200) {
      let msg = "";
      try { msg = (JSON.parse(text).error || {}).message || ""; } catch (e) { /* not JSON */ }
      console.error("Gemini HTTP " + code + ": " + String(text).slice(0, 500));
      const retry = err => { err.aiRetry = true; return err; };
      if (code === 429) throw retry(coreError_("AI_BUSY", "Google's free AI limit has been reached for now. Try again in a minute (if the daily limit is used up, tomorrow)."));
      if (code === 503) throw retry(coreError_("AI_BUSY", "Google's AI is very busy right now. Try again in a few minutes."));
      if (code === 404) throw retry(coreError_("AI_SETUP", "The AI model \"" + model + "\" isn't available. Set GEMINI_MODEL in the script's Project Settings."));
      if (code === 400 && !noThinking && /thinking/i.test(msg)) return drkGeminiOnce_(prompt, model, key, true);
      if (code === 400 && /api key/i.test(msg)) throw coreError_("AI_SETUP", "The Gemini API key isn't valid. Check GEMINI_API_KEY in the script's Project Settings.");
      if (code === 403) throw coreError_("AI_SETUP", "The Gemini API key was refused (" + (msg || "permission denied") + ").");
      throw coreError_("AI_ERROR", "The AI couldn't answer. Try again in a moment.");
   }
   const json = JSON.parse(text);
   const cand = (json.candidates || [])[0];
   if (!cand || !cand.content) throw coreError_("AI_ERROR", "The AI didn't give an answer. Try different wording.");
   let s = (cand.content.parts || []).filter(p => typeof p.text === "string" && !p.thought).map(p => p.text).join("").trim()
      .replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
   try { return JSON.parse(s); } catch (e) { /* try the outermost object */ }
   const a = s.indexOf("{"), b = s.lastIndexOf("}");
   if (a !== -1 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { /* fall through */ } }
   throw coreError_("AI_ERROR", "The AI's answer couldn't be read. Try again.");
}

// ------------------------------------------------------------
// Load and Home
// ------------------------------------------------------------
function drkLoad_(req, user) {
   const def = drinksDef_();
   if (!coreCan_(user, "drinks", "drinks", "view")) throw coreError_("FORBIDDEN", "You don't have access to Drinks Tried.");
   modPrefetch_(def);
   return {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), me: user.id,
      users: coreGetUsers_().map(u => ({ id: u.id, name: u.name })), lists: modRows_(def, "lists"),
      drinks: modRows_(def, "drinks"), tries: modRows_(def, "tries"), wants: modRows_(def, "wants"),
      ai: { ready: !!drkAiKey_(), left: Math.max(0, DRK_AI.daily - drkAiUsedToday_()), daily: DRK_AI.daily },
      shopping: typeof shoppingDef_ === "function" && coreModules_().some(m => m.key === "shopping" && m.spreadsheetId && m.status === "Active") && coreCan_(user, "shopping", "list", "add")
   };
}
// Tile: "42 drinks · 6 want to try". Nothing for Due Soon.
function drkHome_(user) {
   const out = { dueSoon: [] };
   if (!coreCan_(user, "drinks", "drinks", "view")) return out;
   const def = drinksDef_();
   modPrefetch_(def);
   const n = modRows_(def, "drinks").length;
   const live = {};
   modRows_(def, "drinks").forEach(d => live[d["Drink ID"]] = true);
   const w = {};
   modRows_(def, "wants").forEach(x => { if (live[x["Drink ID"]]) w[x["Drink ID"]] = true; });
   const wn = Object.keys(w).length;
   out.summary = n ? n + (n === 1 ? " drink" : " drinks") + (wn ? " · " + wn + " want to try" : "") : "Nothing rated yet";
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Adds the module to Core,
// starting access the first time only (Brittany Editor; Jasper, Connor, Toby No Access),
// builds the tabs and fills the Type and Location Tried lists (places start with the
// Shopping List's stores).
// ------------------------------------------------------------
const DRK_SEED = {
   types: ["Beer", "Hard Seltzer", "Cider", "Wine", "Spirits", "Cocktail", "Canned Cocktail", "Other"],
   access: [["USR-2", "Editor"], ["USR-3", "No Access"], ["USR-4", "No Access"], ["USR-5", "No Access"]]
};
function drinksSetup() {
   const out = [];
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const mods = coreSheet_(CORE_CONFIG.tabs.modules), mh = coreHeaderMap_(mods).map;
   const row = coreTable_(CORE_CONFIG.tabs.modules).rows.find(r => r["Module Key"] === "drinks");
   if (!row) {
      coreAppendRow_(mods, { "Module Key": "drinks", "Module Name": "Drinks Tried", "Status": "Active", "Sort": 90,
         "Description": "Alcoholic drinks tried and how each person liked them.", "Spreadsheet ID": DRK_SPREADSHEET_ID, "Folder ID": DRK_FOLDER_ID });
      out.push("Module added");
   } else {
      if (!String(row["Spreadsheet ID"] || "").trim()) mods.getRange(row._row, mh["spreadsheet id"]).setValue(DRK_SPREADSHEET_ID);
      if (!String(row["Folder ID"] || "").trim()) mods.getRange(row._row, mh["folder id"]).setValue(DRK_FOLDER_ID);
      if (String(row["Status"] || "").trim() !== "Active") { mods.getRange(row._row, mh["status"]).setValue("Active"); out.push("Module on"); }
   }
   CORE_GRID = {}; coreCacheClear_(); CORE_PERMS = null;
   // Starting access only the first time, so access an admin changed isn't put back.
   if (!coreGetPerms_().some(p => p.module === "drinks")) {
      const perms = coreSheet_(CORE_CONFIG.tabs.perms), users = coreGetUsers_(true);
      DRK_SEED.access.forEach(a => {
         if (!users.some(u => u.id === a[0])) return;
         coreAppendRow_(perms, { "User ID": a[0], "Module Key": "drinks", "Area Key": "", "Role": a[1] });
         coreLog_(owner, "core", "Permissions", (users.find(u => u.id === a[0]) || {}).name || a[0], "Drinks Tried", "Role: " + a[1], true);
         out.push(a[0] + " " + a[1]);
      });
      CORE_PERMS = null; CORE_GRID = {}; coreCacheClear_();
   }
   CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null;
   const def = drinksDef_();
   modBuildTabs_(def);
   const haveList = modRows_(def, "lists", true).map(r => r["List"] + "|" + String(r["Value"]).toLowerCase());
   const lists = [];
   DRK_SEED.types.forEach((v, i) => { if (haveList.indexOf("Type|" + v.toLowerCase()) === -1) lists.push({ "List": "Type", "Value": v, "Sort": i + 1 }); });
   // Places start with the Shopping List's stores (first setup only, so removed ones stay gone).
   if (!haveList.some(k => k.indexOf("Location|") === 0)) {
      let stores = [];
      try { if (typeof shoppingDef_ === "function" && coreModules_().some(m => m.key === "shopping" && m.spreadsheetId)) stores = modListValues_(shoppingDef_(), "Store").filter(v => v.active && drkKey_(v.value) !== "any store").map(v => v.value); }
      catch (e) { console.warn("Shopping stores for Drinks: " + e); }
      stores.filter((v, i, a) => a.findIndex(x => drkKey_(x) === drkKey_(v)) === i).forEach(v => lists.push({ "List": "Location", "Value": v, "Sort": "" }));
   }
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);
   coreFlushLog_();
   const ss = modSs_("drinks");
   const blank = ss.getSheetByName("Sheet1");
   if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
   DriveApp.getFolderById(DRK_FOLDERS.drinks.id).getName();
   out.push(drkAiKey_() ? "AI search key found" : "AI search: add GEMINI_API_KEY in Project Settings ▸ Script Properties");
   SpreadsheetApp.flush();
   console.log("Drinks Tried setup done | " + out.join(" | "));
   return out.join(" | ");
}
