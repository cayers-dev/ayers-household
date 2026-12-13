// =========================================================
// AYERS HOUSEHOLD - INSURANCE MODULE
// =========================================================
// Data lives in the "Ayers Household - Insurance" spreadsheet (Insurance folder), made by
// insuranceSetup(). Every kind of policy: auto, home, renters, umbrella, life, health, pet...
//
// A policy keeps what stays the same across renewals: type, carrier, account / member / group
// numbers, contacts (agent, claims, roadside, customer service), what it covers (vehicles, a
// property, people, pets), the bill in Financial that pays it, beneficiaries (life), claims, and
// documents kept for the whole policy. Each coverage period is a term: policy number, dates,
// premium and number of payments, coverages (limit and deductible each), its documents (ID
// cards, declarations, renewal notices) and an optional renewal task. Renewing adds the next term;
// the new term starts with the last one's coverages, and ID cards carry on until new ones are added.
//
// Areas (set per person on Permissions). A record follows its policy's type:
//   auto     Auto policies (and their ID cards, which Vehicles shows)
//   life     Life policies
//   health   Health, Dental and Vision policies
//   general  every other type, plus carriers and the dropdown lists
//
// Files go to the Insurance ▸ Documents folder in Drive, named like
// "INS-1 American Family Auto – ID card 2022 Kia Niro EV – 2026-09-01", and are shown only in the app.
// Run insuranceSetup() once from the script editor (safe to run again).
// =========================================================

const INS_TYPE_AREA = { "Auto": "auto", "Life": "life", "Health": "health", "Dental": "health", "Vision": "health" };
const INS_RENEW_DAYS = 30;
const INS_COVER_KINDS = ["Vehicle", "Property", "Person", "Pet"];

// Spreadsheet and folder IDs, made by insuranceSetup() and kept in Script Properties.
function insIds_() {
   try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("INS_IDS") || "{}"); } catch (e) { return {}; }
}
function insFolders_() {
   const ids = insIds_();
   return ids.docs ? { docs: { id: ids.docs, label: (row, f) => insDocLabel_(row) } } : {};
}

function insuranceDef_() {
   return {
      key: "insurance",
      name: "Insurance",
      areas: ["general", "auto", "life", "health"],
      tables: {
         carriers: { tab: "Carriers", label: "Carriers", id: "Carrier ID", prefix: "CAR-", kind: "list", area: "general",
            unique: ["Name"], title: r => r["Name"],
            fields: [
               { name: "Name", type: "text", required: true },
               { name: "Website", type: "url" },
               { name: "Notes", type: "longtext" }
            ] },
         policies: { tab: "Policies", label: "Policies", id: "Policy ID", prefix: "INS-", kind: "record", area: "general",
            title: (r, def) => insPolicyName_(def, r),
            fields: [
               { name: "Type", label: "Policy type", type: "list", list: "Policy Type", required: true, default: "Auto" },
               { name: "Carrier", type: "ref", ref: "carriers", required: true },
               { name: "Account Number", label: "Account / member number", type: "text", hint: "Stays the same when the policy renews" },
               { name: "Group Number", type: "text", hint: "Health, dental and vision plans" },
               { name: "Named Insured", label: "Named insured", type: "text" },
               { name: "Status", type: "choice", options: ["Active", "Cancelled", "Replaced"], required: true, default: "Active" },
               { name: "Replaced By", label: "Replaced by", type: "ref", ref: "policies", hint: "The policy that took its place (switching carriers)" },
               { name: "Bill ID", label: "Payment bill", type: "xref", module: "financial", table: "bills", hint: "The bill in Financial that pays this policy" },
               { name: "Agent Name", type: "text" },
               { name: "Agent Phone", type: "phone" },
               { name: "Agent Email", type: "text" },
               { name: "Claims Phone", type: "phone" },
               { name: "Roadside Phone", label: "Roadside assistance phone", type: "phone" },
               { name: "Service Phone", label: "Customer service phone", type: "phone" },
               { name: "Notes", type: "longtext" }
            ] },
         terms: { tab: "Terms", label: "Terms", id: "Term ID", prefix: "TRM-", kind: "record", area: "general",
            title: r => vehNiceDate_(vehIso_(r["Start Date"])) + " – " + vehNiceDate_(vehIso_(r["End Date"])),
            fields: [
               { name: "Policy ID", label: "Policy", type: "ref", ref: "policies", required: true },
               { name: "Policy Number", type: "text", required: true, hint: "Change it if the carrier gave a new number at renewal" },
               { name: "Start Date", label: "Effective date", type: "date", required: true },
               { name: "End Date", label: "Expiration date", type: "date", required: true },
               { name: "Premium", label: "Premium (whole term)", type: "money" },
               { name: "Payment Plan", type: "list", list: "Payment Plan" },
               { name: "Payments", label: "Number of payments", type: "number", hint: "e.g. 5 monthly payments for a 6-month term" },
               { name: "Notes", type: "longtext" },
               { name: "Renewal Task", label: "Create a renewal task", type: "bool", hint: "A task to renew before this term ends" },
               { name: "Task Date", label: "Task date", type: "date", hint: "Starts " + INS_RENEW_DAYS + " days before the expiration date; change it if you like" },
               { name: "Task For", label: "Task for", type: "user", hint: "Blank = household task (anyone can do it)" },
               { name: "Task Done", label: "Renewal task done", type: "bool", readOnly: true }
            ] },
         covered: { tab: "Covered", label: "Covered", id: "Covered ID", prefix: "CVD-", kind: "record", area: "general",
            title: r => r["Name"] || r["Address"] || r["Vehicle ID"] || r["Pet ID"] || r["Person"] || r["Kind"],
            fields: [
               { name: "Policy ID", label: "Policy", type: "ref", ref: "policies", required: true },
               { name: "Kind", label: "What's covered", type: "choice", options: INS_COVER_KINDS, required: true },
               { name: "Vehicle ID", label: "Vehicle", type: "xref", module: "vehicles", table: "vehicles" },
               { name: "Pet ID", label: "Pet", type: "xref", module: "pets", table: "pets" },
               { name: "Person", label: "Household member", type: "user" },
               { name: "Name", label: "Name", type: "text", hint: "Someone not in the app, or a description" },
               { name: "Address", label: "Property address", type: "text" },
               { name: "Start Date", label: "Covered from", type: "date" },
               { name: "End Date", label: "Covered until", type: "date", hint: "Blank = still covered" },
               { name: "Notes", type: "text" }
            ] },
         coverages: { tab: "Coverages", label: "Coverages", id: "Coverage ID", prefix: "CVG-", kind: "record", area: "general",
            title: r => r["Coverage"],
            fields: [
               { name: "Term ID", label: "Term", type: "ref", ref: "terms", required: true },
               { name: "Coverage", type: "list", list: "Coverage", required: true },
               { name: "Limit", type: "text", hint: "e.g. $100,000 / $300,000" },
               { name: "Deductible", type: "money" },
               { name: "Premium", label: "Cost", type: "money", hint: "Optional: this coverage's share of the premium" },
               { name: "Notes", type: "text" }
            ] },
         docs: { tab: "Documents", label: "Documents", id: "Document ID", prefix: "DOC-", kind: "record", area: "general",
            title: r => r["Type"],
            fields: [
               { name: "Policy ID", label: "Policy", type: "ref", ref: "policies", required: true },
               { name: "Term ID", label: "Term", type: "ref", ref: "terms", hint: "Blank = the whole policy (kept across renewals)" },
               { name: "Claim ID", label: "Claim", type: "ref", ref: "claims" },
               { name: "Type", label: "Document type", type: "list", list: "Document Type", required: true, default: "Declarations page" },
               { name: "Vehicle ID", label: "Vehicle", type: "xref", module: "vehicles", table: "vehicles", hint: "For an auto ID card" },
               { name: "Date", type: "date" },
               { name: "File", label: "Photo or file", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         beneficiaries: { tab: "Beneficiaries", label: "Beneficiaries", id: "Beneficiary ID", prefix: "BEN-", kind: "record", area: "general",
            title: r => r["Name"],
            fields: [
               { name: "Policy ID", label: "Policy", type: "ref", ref: "policies", required: true },
               { name: "Name", type: "text", required: true },
               { name: "Relationship", type: "text" },
               { name: "Kind", label: "Beneficiary", type: "choice", options: ["Primary", "Contingent"], required: true, default: "Primary" },
               { name: "Share", type: "percent" },
               { name: "Notes", type: "text" }
            ] },
         claims: { tab: "Claims", label: "Claims", id: "Claim ID", prefix: "ICL-", kind: "record", area: "general",
            title: r => (r["Claim Number"] ? "Claim " + r["Claim Number"] : "Claim") + " · " + vehNiceDate_(vehIso_(r["Loss Date"])),
            fields: [
               { name: "Policy ID", label: "Policy", type: "ref", ref: "policies", required: true },
               { name: "Claim Number", type: "text" },
               { name: "Loss Date", label: "Date of loss", type: "date", required: true },
               { name: "Status", type: "list", list: "Claim Status", required: true, default: "Open" },
               { name: "Description", label: "What happened", type: "longtext" },
               { name: "Adjuster Name", type: "text" },
               { name: "Adjuster Phone", type: "phone" },
               { name: "Adjuster Email", type: "text" },
               { name: "Amount Claimed", type: "money" },
               { name: "Deductible", type: "money" },
               { name: "Amount Paid", label: "Paid out", type: "money" },
               { name: "Closed Date", type: "date" },
               { name: "Notes", type: "longtext" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "general",
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Policy Type", "Payment Plan", "Coverage", "Document Type", "Claim Status"],
      allow: insAllow_,
      guard: insGuard_,
      xrefOk: insXrefOk_,
      beforeSave: insBeforeSave_,
      afterSave: insAfterSave_,
      afterDelete: insAfterDelete_,
      home: insHome_,
      actions: {
         load:      { fn: insLoad_ },
         file:      { fn: insFile_ },
         upload:    { fn: insUpload_, write: true },
         fileName:  { fn: insFileName_ },
         clearFile: { fn: insClearFile_, write: true },
         makeBill:  { fn: insMakeBill_, write: true }
      }
   };
}

// ------------------------------------------------------------
// Names, terms, access by policy type
// ------------------------------------------------------------
const insIso_ = v => vehIso_(v);
function insCarrierName_(def, id) { const r = modRows_(def, "carriers").find(c => c["Carrier ID"] === id); return r ? r["Name"] : id || ""; }
function insPolicyName_(def, p) { return p ? [insCarrierName_(def, p["Carrier"]), p["Type"]].filter(Boolean).join(" ") : ""; }
function insTermsOf_(def, policyId) {
   return modRows_(def, "terms").filter(t => t["Policy ID"] === policyId).sort((a, b) => String(insIso_(a["Start Date"])).localeCompare(String(insIso_(b["Start Date"]))));
}
// The term in effect today; otherwise the latest one that has started; otherwise the first upcoming one.
function insCurrentTerm_(terms, today) {
   const on = terms.filter(t => insIso_(t["Start Date"]) <= today && insIso_(t["End Date"]) >= today);
   if (on.length) return on[on.length - 1];
   const past = terms.filter(t => insIso_(t["Start Date"]) <= today);
   return past.length ? past[past.length - 1] : terms[0] || null;
}
const insAreaOfType_ = type => INS_TYPE_AREA[String(type || "")] || "general";
// The policy a record belongs to (by Policy ID, or through its term for coverages).
function insPolicyFor_(def, tableKey, merged) {
   if (tableKey === "policies") return merged;
   if (tableKey === "carriers" || tableKey === "lists") return null;
   let pid = merged["Policy ID"];
   if (!pid && merged["Term ID"]) { const t = modRows_(def, "terms", true).find(x => x["Term ID"] === merged["Term ID"]); pid = t ? t["Policy ID"] : ""; }
   return pid ? modRows_(def, "policies", true).find(p => p["Policy ID"] === pid) || null : null;
}
function insAreaFor_(def, tableKey, merged) { const p = insPolicyFor_(def, tableKey, merged); return insAreaOfType_(p ? p["Type"] : ""); }
const insAction_ = op => op === "add" ? "add" : op === "edit" ? "edit" : "delete";
// Access follows the policy's type (Auto, Life, Health… areas), not the table.
function insAllow_(user, tableKey, op, row, values) {
   const def = insuranceDef_(), merged = Object.assign({}, row || {}, values || {});
   return coreCan_(user, "insurance", insAreaFor_(def, tableKey, merged), insAction_(op), row ? row["Added By"] : "");
}
function insGuard_(user, tableKey, op, row, values) {
   const def = insuranceDef_(), merged = Object.assign({}, row || {}, values || {});
   const areas = [insAreaFor_(def, tableKey, merged)];
   if (row) areas.push(insAreaFor_(def, tableKey, row));   // changing a policy's type needs access to both
   areas.forEach(a => { if (!coreCan_(user, "insurance", a, insAction_(op), row ? row["Added By"] : "")) throw coreError_("FORBIDDEN", "You don't have access to change that insurance."); });
}
function insCanSeePolicy_(user, p) { return !!p && coreCan_(user, "insurance", insAreaOfType_(p["Type"]), "view"); }
// A vehicle, pet or Financial bill picked on a policy must exist in its module.
function insXrefOk_(f, v) {
   try {
      if (f.module === "vehicles") return modRows_(vehiclesDef_(), "vehicles").some(r => r["Vehicle ID"] === v);
      if (f.module === "pets") return modRows_(petsDef_(), "pets").some(r => r["Pet ID"] === v);
      if (f.module === "financial") return modRows_(financialDef_(), "bills").some(r => r["Bill ID"] === v);
   } catch (e) { return false; }
   return false;
}
function insModuleOn_(key) { const m = coreModules_().find(x => x.key === key); return !!(m && m.spreadsheetId && m.status === "Active"); }

// ------------------------------------------------------------
// Save rules, renewal tasks
// ------------------------------------------------------------
function insBeforeSave_(tableKey, values, before, user) {
   const merged = Object.assign({}, before || {}, values);
   const def = insuranceDef_();
   if (tableKey === "terms") {
      if (merged["Start Date"] && merged["End Date"] && insIso_(merged["End Date"]) <= insIso_(merged["Start Date"])) throw coreError_("INVALID", "The expiration date must be after the effective date.");
      if (merged["Payments"] !== "" && merged["Payments"] != null) {
         const n = Number(merged["Payments"]);
         if (!(n >= 1 && n <= 52 && n === Math.round(n))) throw coreError_("INVALID", "Number of payments must be a whole number from 1 to 52.");
      }
      if (merged["Premium"] !== "" && merged["Premium"] != null && Number(merged["Premium"]) < 0) throw coreError_("INVALID", "The premium can't be below zero.");
      if (merged["Renewal Task"] === true && !merged["Task Date"] && merged["End Date"]) values["Task Date"] = coreDate_(vehAddDays_(insIso_(merged["End Date"]), -INS_RENEW_DAYS));
   }
   if (tableKey === "covered") {
      const k = merged["Kind"];
      if (k === "Vehicle" && !merged["Vehicle ID"]) throw coreError_("INVALID", "Pick the vehicle.");
      if (k === "Pet" && !merged["Pet ID"]) throw coreError_("INVALID", "Pick the pet.");
      if (k === "Person" && !merged["Person"] && !String(merged["Name"] || "").trim()) throw coreError_("INVALID", "Pick a household member or type a name.");
      if (k === "Property" && !String(merged["Address"] || "").trim()) throw coreError_("INVALID", "Type the property address.");
      if (merged["Start Date"] && merged["End Date"] && insIso_(merged["End Date"]) < insIso_(merged["Start Date"])) throw coreError_("INVALID", "Covered until is before covered from.");
   }
   if (tableKey === "beneficiaries" && merged["Share"] !== "" && merged["Share"] != null && !(Number(merged["Share"]) >= 0 && Number(merged["Share"]) <= 100)) throw coreError_("INVALID", "Share must be from 0 to 100%.");
   if (tableKey === "policies" && merged["Replaced By"] && merged["Replaced By"] === merged["Policy ID"]) throw coreError_("INVALID", "A policy can't replace itself.");
   if (tableKey === "docs" || tableKey === "claims") {
      if (tableKey === "docs" && merged["Term ID"]) { const t = modRows_(def, "terms").find(x => x["Term ID"] === merged["Term ID"]); if (t && t["Policy ID"] !== merged["Policy ID"]) throw coreError_("INVALID", "That term belongs to a different policy."); }
      if (tableKey === "docs" && merged["Claim ID"]) { const c = modRows_(def, "claims").find(x => x["Claim ID"] === merged["Claim ID"]); if (c && c["Policy ID"] !== merged["Policy ID"]) throw coreError_("INVALID", "That claim belongs to a different policy."); }
   }
   return values;
}
function insAfterSave_(tableKey, id, values, before, user) {
   const def = insuranceDef_();
   if (tableKey !== "terms") return;
   modForget_(def, "terms");
   const term = modRows_(def, "terms").find(t => t["Term ID"] === id);
   if (!term) return;
   insTermTask_(def, term, user);
   if (before) return;
   // A new term is the renewal: it starts with the last term's coverages, and the earlier terms' renewal tasks are done.
   const earlier = insTermsOf_(def, term["Policy ID"]).filter(t => t["Term ID"] !== id && insIso_(t["Start Date"]) < insIso_(term["Start Date"]));
   const last = earlier[earlier.length - 1];
   if (last && !modRows_(def, "coverages").some(c => c["Term ID"] === id)) {
      const copy = modRows_(def, "coverages").filter(c => c["Term ID"] === last["Term ID"])
         .map(c => ({ "Term ID": id, "Coverage": c["Coverage"], "Limit": c["Limit"], "Deductible": c["Deductible"], "Premium": "", "Notes": c["Notes"] }));
      if (copy.length) modBulkInsert_(def, "coverages", copy, user);
   }
   earlier.filter(t => t["Renewal Task"] === true && t["Task Done"] !== true).forEach(t => {
      modChange_(def, "terms", t, { "Task Done": true }, user, "Renewal task done (renewed by " + id + ")");
      insTermTask_(def, Object.assign({}, t, { "Task Done": true }), user);
   });
}
function insAfterDelete_(tableKey, row, user) {
   if (tableKey === "terms") insTermTask_(insuranceDef_(), Object.assign({}, row, { "Deleted": true }), user);
}
function insTermTask_(def, t, user) {
   if (typeof tasksUpsertAuto_ !== "function" || !t) return;
   const key = "insurance:term:" + t["Term ID"];
   try {
      if (t["Renewal Task"] !== true || !t["Task Date"] || t["Deleted"]) { tasksUpsertAuto_(key, null, user); return; }
      const p = modRows_(def, "policies", true).find(x => x["Policy ID"] === t["Policy ID"]);
      tasksUpsertAuto_(key, {
         "Title": "Renew " + insPolicyName_(def, p) + " insurance",
         "Notes": "Policy " + t["Policy Number"] + " ends " + vehNiceDate_(insIso_(t["End Date"])) + ".",
         "Assigned To": t["Task For"] || "", "Due Date": insIso_(t["Task Date"]), "Category": "Insurance", "Source": "Insurance " + t["Term ID"], "Done": t["Task Done"] === true
      }, user);
   } catch (e) { console.warn("Insurance renewal task not updated: " + e); }
}
// Tasks: ticking a renewal task marks the term's task done.
function insTaskDone_(key, user) {
   const m = /^term:(.+)$/.exec(String(key));
   if (!m) return;
   const def = insuranceDef_(), t = modRows_(def, "terms").find(x => x["Term ID"] === m[1]);
   if (t && t["Task Done"] !== true) modChange_(def, "terms", t, { "Task Done": true }, user, "Renewal task done");
}

// ------------------------------------------------------------
// Load: only the policies (and their records) the person can see
// ------------------------------------------------------------
function insVisible_(def, user) {
   const pols = modRows_(def, "policies").filter(p => insCanSeePolicy_(user, p));
   const pid = {}; pols.forEach(p => pid[p["Policy ID"]] = true);
   const terms = modRows_(def, "terms").filter(t => pid[t["Policy ID"]]);
   const tid = {}; terms.forEach(t => tid[t["Term ID"]] = true);
   return {
      policies: pols, terms: terms,
      covered: modRows_(def, "covered").filter(r => pid[r["Policy ID"]]),
      coverages: modRows_(def, "coverages").filter(r => tid[r["Term ID"]]),
      docs: modRows_(def, "docs").filter(r => pid[r["Policy ID"]]),
      beneficiaries: modRows_(def, "beneficiaries").filter(r => pid[r["Policy ID"]]),
      claims: modRows_(def, "claims").filter(r => pid[r["Policy ID"]])
   };
}
function insLoad_(req, user) {
   const def = insuranceDef_();
   if (!def.areas.some(a => coreCan_(user, "insurance", a, "view"))) throw coreError_("FORBIDDEN", "You don't have access to Insurance.");
   modPrefetch_(def);
   const out = Object.assign({
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(), renewDays: INS_RENEW_DAYS,
      users: coreGetUsers_().map(u => ({ id: u.id, name: u.name })),
      carriers: modRows_(def, "carriers"), lists: modRows_(def, "lists"),
      vehicles: [], pets: [], bills: [], vehicleClaims: []
   }, insVisible_(def, user));
   // Choices from the other modules (only what the person may see there).
   try {
      if (insModuleOn_("vehicles") && (coreCan_(user, "vehicles", "vehicles", "view") || coreCan_(user, "insurance", "auto", "view"))) {
         const vd = vehiclesDef_();
         out.vehicles = modRows_(vd, "vehicles").map(v => ({ id: v["Vehicle ID"], name: vehName_(v), status: v["Status"] }));
         if (coreCan_(user, "vehicles", "claims", "view")) out.vehicleClaims = modRows_(vd, "claims").filter(c => c["Policy ID"]).map(c => ({ id: c["Claim ID"], policyId: c["Policy ID"], vehicleId: c["Vehicle ID"], date: insIso_(c["Accident Date"]), status: c["Status"] || "" }));
      }
   } catch (e) { console.warn("Insurance: vehicles not read: " + e); }
   try { if (insModuleOn_("pets") && coreCan_(user, "pets", "pets", "view")) out.pets = modRows_(petsDef_(), "pets").map(p => ({ id: p["Pet ID"], name: p["Name"], status: p["Status"] })); } catch (e) { console.warn("Insurance: pets not read: " + e); }
   try {
      if (insModuleOn_("financial") && coreCan_(user, "financial", "bills", "view")) out.bills = modRows_(financialDef_(), "bills").map(b => ({ id: b["Bill ID"], name: b["Name"], amount: b["Amount"], frequency: b["Frequency"], autopay: b["Autopay"] === true, skip: b["Skip Months"] || "" }));
      out.canAddBill = insModuleOn_("financial") && coreCan_(user, "financial", "bills", "add");
   } catch (e) { console.warn("Insurance: bills not read: " + e); }
   return out;
}

// ------------------------------------------------------------
// The payment bill in Financial: made from the current term (amount, how often, months not paid)
// ------------------------------------------------------------
function insMonthsBetween_(a, b) {
   const x = String(a).split("-").map(Number), y = String(b).split("-").map(Number);
   return Math.max(1, Math.round((y[0] - x[0]) * 12 + (y[1] - x[1]) + (y[2] - x[2]) / 30));
}
function insBillPlan_(term) {
   const months = insMonthsBetween_(insIso_(term["Start Date"]), insIso_(term["End Date"]));
   const premium = Number(term["Premium"]) || 0, plan = String(term["Payment Plan"] || ""), n = Number(term["Payments"]) || 0;
   const startMonth = Number(String(insIso_(term["Start Date"])).slice(5, 7));
   if (plan === "Paid in full" || n === 1) {
      return { "Frequency": months === 6 ? "Every 6 months" : months === 12 ? "Annually" : months === 3 ? "Quarterly" : "Every N months", "Every N Months": [3, 6, 12].indexOf(months) === -1 ? months : "", "Amount": finRound_(premium), "Skip Months": "" };
   }
   if (plan === "Quarterly") return { "Frequency": "Quarterly", "Every N Months": "", "Amount": finRound_(premium / Math.max(1, n || Math.round(months / 3))), "Skip Months": "" };
   // Monthly: n payments in a term of `months` months; the rest of each term's months aren't paid.
   const pays = n >= 1 && n <= months ? n : months, skip = [];
   if (pays < months && 12 % months === 0) {
      for (let r = 0; r < 12 / months; r++) for (let k = pays; k < months; k++) skip.push(((startMonth - 1 + k + r * months) % 12) + 1);
   }
   return { "Frequency": "Monthly", "Every N Months": "", "Amount": finRound_(premium / pays), "Skip Months": skip.sort((a, b) => a - b).map(m => FIN_MONTHS[m - 1]).join(", ") };
}
// req: { policyId, termId? } -> a new bill in Financial for this policy (from that term, else the current one), linked to it.
function insMakeBill_(req, user) {
   const def = insuranceDef_();
   const p = modFind_(def, "policies", req.policyId);
   modRequire_(user, def, def.tables.policies, "edit", p, {});
   if (p["Bill ID"]) throw coreError_("INVALID", "This policy already has a payment bill.");
   if (!insModuleOn_("financial")) throw coreError_("INVALID", "Financial isn't set up.");
   coreRequire_(user, "financial", "bills", "add");
   // The term given (e.g. the renewal just added), else the one in effect.
   const terms = insTermsOf_(def, p["Policy ID"]);
   const term = req.termId ? terms.find(t => t["Term ID"] === req.termId) : insCurrentTerm_(terms, vehToday_());
   if (req.termId && !term) throw coreError_("INVALID", "That term isn't on this policy.");
   if (!term) throw coreError_("INVALID", "Add the policy's term (dates and premium) first.");
   const fd = financialDef_();
   const groups = modListValues_(fd, "Group").map(v => v.value), cats = modListValues_(fd, "Category").map(v => v.value);
   let values = Object.assign({
      "Name": insPolicyName_(def, p) + " insurance",
      "Group": groups.indexOf("Expenses") !== -1 ? "Expenses" : groups[0] || "Expenses",
      "Category": cats.indexOf("Insurance") !== -1 ? "Insurance" : "",
      "Start Date": coreDate_(insIso_(term["Start Date"])), "Autopay": false, "Paid By": "Chris", "Reminder": false, "Reminder To": user.id, "Reminder Days": 3,
      "Notes": "Pays " + p["Policy ID"] + " (" + insPolicyName_(def, p) + ")"
   }, insBillPlan_(term));
   values = finBeforeSave_("bills", values, null, user, {});
   const billId = modInsert_(fd, "bills", values, user);
   finAfterSave_("bills", billId, values, null, user, {});
   modChange_(def, "policies", p, { "Bill ID": billId }, user, "Payment bill " + billId);
   return { billId: billId };
}

// ------------------------------------------------------------
// Files (documents and ID cards)
// ------------------------------------------------------------
function insDocLabel_(row) {
   let veh = "";
   try { if (row["Vehicle ID"]) veh = " " + vehVehicleName_(vehiclesDef_(), row["Vehicle ID"]).replace(/\s*\(.*\)$/, ""); } catch (e) { /* Vehicles not set up */ }
   return (row["Type"] || "Document") + veh;
}
function insNameOf_(def) { return row => { const p = insPolicyFor_(def, "docs", row); return (p ? p["Policy ID"] + " " + insPolicyName_(def, p) : row["Policy ID"]); }; }
const insDateOf_ = row => insIso_(row["Date"]);
function insUpload_(req, user) {
   const def = insuranceDef_(), folders = insFolders_();
   if (!folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modUploadTo_(def, folders, req, user, insNameOf_(def), insDateOf_);
}
function insFileName_(req, user) {
   const def = insuranceDef_(), folders = insFolders_();
   if (!folders[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   return modFileNamePreview_(def, req, user, row => modUploadBase_(def, folders, req, row, insNameOf_(def), insDateOf_));
}
function insClearFile_(req, user) {
   const def = insuranceDef_(), t = modTableDef_(def, req.table);
   const f = t.fields.find(x => x.name === req.field && x.type === "file");
   if (!f) throw coreError_("BAD_REQUEST", "That has no file.");
   const row = modFind_(def, req.table, req.id);
   modRequire_(user, def, t, "edit", row, {});
   modChange_(def, req.table, row, { [f.name]: "" }, user, "Remove file");
   return { cleared: true };
}
function insFile_(req, user) {
   const def = insuranceDef_();
   const fileId = String(req.fileId || "");
   if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw coreError_("BAD_REQUEST", "Unknown file.");
   modPrefetch_(def);
   const v = insVisible_(def, user);
   if (!v.docs.some(r => String(r["File"] || "").indexOf("/d/" + fileId + "/") !== -1)) throw coreError_("NOT_FOUND", "That file isn't linked to anything you can see.");
   let blob;
   try { blob = DriveApp.getFileById(fileId).getBlob(); } catch (e) { throw coreError_("NOT_FOUND", "The file couldn't be found in Drive (it may have been moved or deleted)."); }
   return { file: { mimeType: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), name: blob.getName() } };
}

// ------------------------------------------------------------
// For Vehicles: each vehicle's current auto ID card and the auto policy in effect on a date
// ------------------------------------------------------------
// -> { vehicleId: { docId, file, policyId, termId, carrier, policyNumber, start, end, roadside, claims, service, fromEarlierTerm } }
function insVehicleCards_(user) {
   const out = {};
   if (!insModuleOn_("insurance") || !coreCan_(user, "insurance", "auto", "view")) return out;
   const def = insuranceDef_(), today = vehToday_();
   modRows_(def, "policies").filter(p => p["Type"] === "Auto" && p["Status"] === "Active").forEach(p => {
      const terms = insTermsOf_(def, p["Policy ID"]), cur = insCurrentTerm_(terms, today);
      if (!cur) return;
      const vehicles = modRows_(def, "covered").filter(c => c["Policy ID"] === p["Policy ID"] && c["Kind"] === "Vehicle" && !(c["End Date"] && insIso_(c["End Date"]) < today)).map(c => c["Vehicle ID"]);
      const cards = modRows_(def, "docs").filter(d => d["Policy ID"] === p["Policy ID"] && d["Type"] === "ID card" && d["Vehicle ID"]);
      const order = {}; terms.forEach((t, i) => order[t["Term ID"]] = i);
      vehicles.forEach(vid => {
         // This term's card; otherwise the latest card from an earlier term (carries on until a new one is added).
         const mine = cards.filter(d => d["Vehicle ID"] === vid && (order[d["Term ID"]] === undefined || order[d["Term ID"]] <= order[cur["Term ID"]]))
            .sort((a, b) => ((order[b["Term ID"]] ?? -1) - (order[a["Term ID"]] ?? -1)) || String(insIso_(b["Date"])).localeCompare(String(insIso_(a["Date"]))));
         const d = mine[0] || null;
         const prev = out[vid];
         if (prev && insIso_(prev.end) >= insIso_(cur["End Date"])) return;
         out[vid] = { docId: d ? d["Document ID"] : "", file: d ? d["File"] : "", policyId: p["Policy ID"], termId: cur["Term ID"], carrier: insCarrierName_(def, p["Carrier"]),
            policyNumber: cur["Policy Number"], start: insIso_(cur["Start Date"]), end: insIso_(cur["End Date"]),
            roadside: p["Roadside Phone"] || "", claims: p["Claims Phone"] || "", service: p["Service Phone"] || "", fromEarlierTerm: !!(d && d["Term ID"] && d["Term ID"] !== cur["Term ID"]) };
      });
   });
   return out;
}
// The auto policy covering a vehicle on a date (yyyy-mm-dd), for accident claims. "" if none.
function insAutoPolicyOn_(vehicleId, iso) {
   if (!insModuleOn_("insurance")) return "";
   const def = insuranceDef_();
   const hit = modRows_(def, "covered").filter(c => c["Kind"] === "Vehicle" && c["Vehicle ID"] === vehicleId &&
      !(c["Start Date"] && insIso_(c["Start Date"]) > iso) && !(c["End Date"] && insIso_(c["End Date"]) < iso))
      .map(c => modRows_(def, "policies").find(p => p["Policy ID"] === c["Policy ID"] && p["Type"] === "Auto"))
      .filter(Boolean)
      .find(p => insTermsOf_(def, p["Policy ID"]).some(t => insIso_(t["Start Date"]) <= iso && insIso_(t["End Date"]) >= iso));
   return hit ? hit["Policy ID"] : "";
}
// For Pets: the policies covering each pet now -> { petId: [{ policyId, label, policyNumber, start, end, claims, status }] }.
function insPetPolicies_(user) {
   const out = {};
   if (!insModuleOn_("insurance")) return out;
   const def = insuranceDef_(), today = vehToday_();
   modRows_(def, "covered").filter(c => c["Kind"] === "Pet" && c["Pet ID"] && !(c["End Date"] && insIso_(c["End Date"]) < today)).forEach(c => {
      const p = modRows_(def, "policies").find(x => x["Policy ID"] === c["Policy ID"]);
      if (!p || !insCanSeePolicy_(user, p)) return;
      const t = insCurrentTerm_(insTermsOf_(def, p["Policy ID"]), today);
      (out[c["Pet ID"]] = out[c["Pet ID"]] || []).push({ policyId: p["Policy ID"], label: insPolicyName_(def, p), status: p["Status"], policyNumber: t ? t["Policy Number"] : "",
         start: t ? insIso_(t["Start Date"]) : "", end: t ? insIso_(t["End Date"]) : "", claims: p["Claims Phone"] || "" });
   });
   return out;
}
// Policy labels for Vehicles (claim pages): { policyId: "American Family Auto · BX1024915" }.
function insPolicyLabels_(user) {
   const out = {};
   if (!insModuleOn_("insurance")) return out;
   const def = insuranceDef_(), today = vehToday_();
   modRows_(def, "policies").forEach(p => {
      const t = insCurrentTerm_(insTermsOf_(def, p["Policy ID"]), today);
      out[p["Policy ID"]] = { label: insPolicyName_(def, p) + (t ? " · " + t["Policy Number"] : ""), claims: p["Claims Phone"] || "", seeIt: insCanSeePolicy_(user, p) };
   });
   return out;
}

// ------------------------------------------------------------
// Home: policies ending soon (renew) and the tile summary
// ------------------------------------------------------------
function insHome_(user, days) {
   const out = { dueSoon: [] };
   const def = insuranceDef_();
   if (!def.areas.some(a => coreCan_(user, "insurance", a, "view"))) return out;
   modPrefetch_(def);
   const today = vehToday_(), horizon = vehAddDays_(today, days || 30), users = coreGetUsers_();
   const pols = modRows_(def, "policies").filter(p => insCanSeePolicy_(user, p) && p["Status"] === "Active");
   let n = 0;
   pols.forEach(p => {
      const terms = insTermsOf_(def, p["Policy ID"]);
      const last = terms.slice().sort((a, b) => String(insIso_(a["End Date"])).localeCompare(String(insIso_(b["End Date"])))).pop();
      if (!last || insIso_(last["End Date"]) > horizon) return;
      const end = insIso_(last["End Date"]), ou = users.find(u => u.id === last["Task For"]);
      out.dueSoon.push({ title: "Renew " + insPolicyName_(def, p) + " insurance", when: (end < today ? "Expired " : "Expires ") + vehNiceDate_(end), sortKey: end,
         href: "#/insurance/p/" + encodeURIComponent(p["Policy ID"]), owner: last["Task For"] || "", ownerName: ou ? ou.name : "" });
      n++;
   });
   out.summary = pols.length + (pols.length === 1 ? " policy" : " policies") + (n ? " · " + n + " renewing soon" : "");
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again: only adds what's missing). Makes the Insurance folder (with a
// Documents folder) next to the other modules' folders and the Insurance spreadsheet in it, adds the
// module, its areas and access to Core, builds the tabs, fills the dropdowns, adds an Insurance
// category to Tasks, and moves the auto policy and ID cards from Vehicles (once).
// ------------------------------------------------------------
const INS_SEED = {
   lists: {
      "Policy Type": ["Auto", "Home", "Renters", "Umbrella", "Earthquake", "Flood", "Life", "Health", "Dental", "Vision", "Pet", "Other"],
      "Payment Plan": ["Monthly", "Paid in full", "Quarterly", "Other"],
      "Coverage": ["Bodily injury liability", "Property damage liability", "Uninsured motorist", "Medical payments", "Collision", "Comprehensive", "Rental reimbursement",
         "Roadside assistance", "Dwelling", "Other structures", "Personal property", "Loss of use", "Personal liability", "Death benefit", "Deductible (in-network)", "Out-of-pocket max"],
      "Document Type": ["Declarations page", "ID card", "Full policy", "Endorsement", "Renewal notice", "Bill or statement", "Claim letter", "Other"],
      "Claim Status": ["Open", "In review", "Approved", "Paid", "Denied", "Closed"]
   },
   areas: [["insurance", "general", "General insurance", 10, "Home, renters, umbrella, pet and other policies; carriers and dropdown lists"],
      ["insurance", "auto", "Auto insurance", 20, "Auto policies and ID cards (Vehicles shows the current cards)"],
      ["insurance", "life", "Life insurance", 30, "Life policies and beneficiaries"],
      ["insurance", "health", "Health, dental & vision", 40, "Health, dental and vision plans"]]
};
function insuranceSetup() {
   const out = [];
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const props = PropertiesService.getScriptProperties(), ids = insIds_();
   // Drive: Insurance folder beside the other modules' folders, a Documents folder in it, and the spreadsheet.
   if (!ids.folder) {
      const root = DriveApp.getFolderById(PETS_FOLDER_ID).getParents().next();
      ids.folder = root.createFolder("Insurance").getId(); out.push("Insurance folder made");
   }
   if (!ids.docs) { ids.docs = DriveApp.getFolderById(ids.folder).createFolder("Documents").getId(); out.push("Documents folder made"); }
   if (!ids.ss) {
      const ss = SpreadsheetApp.create("Ayers Household - Insurance");
      ids.ss = ss.getId();
      DriveApp.getFileById(ids.ss).moveTo(DriveApp.getFolderById(ids.folder));
      out.push("Spreadsheet made");
   }
   props.setProperty("INS_IDS", JSON.stringify(ids));
   // Core: module row, areas, access.
   const mods = coreSheet_(CORE_CONFIG.tabs.modules), mh = coreHeaderMap_(mods).map;
   const row = coreTable_(CORE_CONFIG.tabs.modules).rows.find(r => r["Module Key"] === "insurance");
   if (!row) {
      coreAppendRow_(mods, { "Module Key": "insurance", "Module Name": "Insurance", "Status": "Active", "Sort": 35, "Description": "Every insurance policy: auto, home, life, health and more, with renewals, documents and claims.",
         "Spreadsheet ID": ids.ss, "Folder ID": ids.folder });
      out.push("Module added");
   } else {
      if (!String(row["Spreadsheet ID"] || "").trim()) mods.getRange(row._row, mh["spreadsheet id"]).setValue(ids.ss);
      if (mh["folder id"] && !String(row["Folder ID"] || "").trim()) mods.getRange(row._row, mh["folder id"]).setValue(ids.folder);
      if (String(row["Status"] || "").trim() !== "Active") mods.getRange(row._row, mh["status"]).setValue("Active");
   }
   CORE_GRID = {}; coreCacheClear_();
   const areas = coreSheet_(CORE_CONFIG.tabs.areas), have = coreTable_(CORE_CONFIG.tabs.areas).rows;
   INS_SEED.areas.forEach(a => { if (!have.some(r => r["Module Key"] === a[0] && r["Area Key"] === a[1])) { coreAppendRow_(areas, { "Module Key": a[0], "Area Key": a[1], "Area Name": a[2], "Sort": a[3], "Description": a[4] }); out.push("Area added: " + a[2]); } });
   CORE_GRID = {}; coreCacheClear_(); CORE_PERMS = null;
   // Everyone who isn't an admin sees general and auto insurance; life and health stay admin-only.
   const perms = coreSheet_(CORE_CONFIG.tabs.perms), users = coreGetUsers_(true);
   users.filter(u => !u.admin && u.active).forEach(u => {
      const mine = coreGetPerms_().filter(p => p.userId === u.id && p.module === "insurance");
      const add = (area, role) => {
         if (mine.some(p => (p.area || "") === area)) return;
         coreAppendRow_(perms, { "User ID": u.id, "Module Key": "insurance", "Area Key": area, "Role": role });
         coreLog_(owner, "core", "Permissions", u.name || u.id, "Insurance" + (area ? " › " + area : ""), "Role: " + role, true);
         CORE_PERMS = null; CORE_GRID = {}; coreCacheClear_();
         out.push(u.id + (area ? "/" + area : "") + " " + role);
      };
      add("", "Viewer"); add("life", "No Access"); add("health", "No Access");
   });
   CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null;
   const def = insuranceDef_();
   modBuildTabs_(def);
   const lists = [];
   Object.keys(INS_SEED.lists).forEach(l => INS_SEED.lists[l].forEach(v => lists.push({ "List": l, "Value": v, "Sort": "" })));
   out.push("Lists: " + modSeed_(def, "lists", lists, owner));
   if (typeof tasksActive_ === "function" && tasksActive_()) {
      const td = tasksDef_();
      if (!modListValues_(td, "Category").some(v => v.value === "Insurance")) { modBulkInsert_(td, "lists", [{ "List": "Category", "Value": "Insurance", "Sort": "" }], owner); out.push("Tasks category added: Insurance"); }
   }
   coreFlushLog_();
   const ss = modSs_("insurance"), blank = ss.getSheetByName("Sheet1");
   if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
   out.push(insMoveFromVehicles_(owner));
   SpreadsheetApp.flush();
   coreCacheClear_();
   console.log("Insurance setup done | " + out.join(" | "));
   return out.join(" | ");
}

// Once: Vehicles' Insurance Policies and Insurance Cards tabs become Insurance policies, terms, covered
// vehicles and ID cards (same image files). Policies with the same carrier and number become one
// policy with a term each. Vehicle claims are pointed at the new policies. The old tabs stay as they were.
function insMoveFromVehicles_(owner) {
   const props = PropertiesService.getScriptProperties();
   if (props.getProperty("INS_MOVED_FROM_VEHICLES")) return "Vehicles policies already moved";
   if (!insModuleOn_("vehicles")) { props.setProperty("INS_MOVED_FROM_VEHICLES", "none"); return "No Vehicles module"; }
   const vss = modSs_("vehicles");
   const read = tab => {
      const sh = vss.getSheetByName(tab);
      if (!sh || sh.getLastRow() < 2) return [];
      const v = sh.getDataRange().getValues(), h = v[0];
      return v.slice(1).map(r => { const o = {}; h.forEach((k, i) => o[k] = r[i]); return o; }).filter(o => o[h[0]] && o["Deleted"] !== true && String(o["Deleted"]).toUpperCase() !== "TRUE");
   };
   const oldPols = read("Insurance Policies"), oldCards = read("Insurance Cards"), places = read("Places");
   if (!oldPols.length) { props.setProperty("INS_MOVED_FROM_VEHICLES", "none"); return "No Vehicles policies to move"; }
   const def = insuranceDef_(), vd = vehiclesDef_(), today = vehToday_();
   const carrierId = placeId => {
      const pl = places.find(x => x["Place ID"] === placeId) || {};
      const name = String(pl["Name"] || "Carrier").trim();
      const hit = modRows_(def, "carriers").find(c => String(c["Name"]).toLowerCase() === name.toLowerCase());
      if (hit) return { id: hit["Carrier ID"], phone: pl["Phone"] || "" };
      const id = modInsert_(def, "carriers", { "Name": name, "Website": pl["Website"] || "", "Notes": "" }, owner);
      modForget_(def, "carriers");
      return { id: id, phone: pl["Phone"] || "" };
   };
   const groups = {};
   oldPols.forEach(p => { const k = p["Carrier"] + "|" + String(p["Policy Number"]).trim(); (groups[k] = groups[k] || []).push(p); });
   const map = {}, day = v => v ? coreDate_(insIso_(v)) : "";
   let nPol = 0, nTerm = 0, nCov = 0, nCard = 0;
   Object.keys(groups).forEach(k => {
      const g = groups[k].sort((a, b) => String(insIso_(a["Start Date"])).localeCompare(String(insIso_(b["Start Date"]))));
      const c = carrierId(g[0]["Carrier"]), latest = g[g.length - 1];
      const pid = modInsert_(def, "policies", { "Type": "Auto", "Carrier": c.id, "Status": insIso_(latest["End Date"]) >= today ? "Active" : "Cancelled",
         "Service Phone": c.phone ? String(c.phone).replace(/\D/g, "") : "", "Notes": g.map(p => p["Notes"]).filter(Boolean).join("\n") }, owner);
      nPol++;
      const vehicles = {};
      g.forEach(p => {
         map[p["Policy ID"]] = pid;
         const tid = modInsert_(def, "terms", { "Policy ID": pid, "Policy Number": String(p["Policy Number"]).trim(), "Start Date": day(p["Start Date"]), "End Date": day(p["End Date"]), "Premium": p["Premium"] === "" ? "" : p["Premium"],
            "Payment Plan": "", "Payments": "", "Notes": "", "Renewal Task": false, "Task Date": "", "Task For": "", "Task Done": false }, owner);
         nTerm++;
         oldCards.filter(cd => cd["Policy ID"] === p["Policy ID"]).forEach(cd => {
            vehicles[cd["Vehicle ID"]] = true;
            if (cd["Card"]) { modInsert_(def, "docs", { "Policy ID": pid, "Term ID": tid, "Claim ID": "", "Type": "ID card", "Vehicle ID": cd["Vehicle ID"], "Date": day(p["Start Date"]), "File": cd["Card"], "Notes": cd["Notes"] || "" }, owner); nCard++; }
         });
      });
      Object.keys(vehicles).forEach(vid => { modInsert_(def, "covered", { "Policy ID": pid, "Kind": "Vehicle", "Vehicle ID": vid, "Start Date": day(g[0]["Start Date"]) }, owner); nCov++; });
      MOD_ROWS = {};
   });
   // Vehicle accident claims: point "Our policy" at the new policies.
   let nClaims = 0;
   modRows_(vd, "claims", true).forEach(cl => { if (map[cl["Policy ID"]]) { coreWriteChanges_(modSheet_(vd, vd.tables.claims), cl._row, cl, { "Policy ID": map[cl["Policy ID"]] }); nClaims++; } });
   modForget_(vd, "claims");
   props.setProperty("INS_MOVED_FROM_VEHICLES", JSON.stringify(map));
   return "Moved from Vehicles: " + nPol + " policies, " + nTerm + " terms, " + nCov + " vehicles covered, " + nCard + " ID cards, " + nClaims + " claims re-linked";
}
