// =========================================================
// AYERS HOUSEHOLD - WORK MODULE
// =========================================================
// Data lives in the "Ayers Household - Work" spreadsheet (Work folder). Three areas, set per person
// on Permissions:
//   time          comp / OT tracker: time entries (manual start and end), OT at 1.5x, comp used,
//                 time sheet entries by category (account number) and the monthly B-2CL time
//                 sheet (printed from the app). July–June fiscal year. Comp has no cap or expiry.
//   receipts      work expense receipts with line items (category, rationale, assigned person;
//                 tax and shipping spread over the lines for the yearly report, calendar year).
//   applications  job applications: companies and their contacts, applications (one or more jobs
//                 each), statuses, a communication log, follow-ups (tasks) and files.
// Each person sees their own entries, receipts (paid by them or with lines assigned to them) and
// applications; Work Editors and admins see everyone's.
// Run workSetup() once from the script editor.
// =========================================================

const WORK_SPREADSHEET_ID = "1v-Ytp59ebX92SpQBq3-K9KGuZBmEy-kQW3JjRtULQ5M";
const WORK_FOLDERS = {
   receipts:     { id: "1YfLbZKHHwdaF4-X1de1y4K0eevqTm9yg", label: "Receipt" },
   applications: { id: "1apWBUeVWiV7kM-K10X1EHgY5VIz3OBhP", label: "Application" },
   jobs:         { id: "1apWBUeVWiV7kM-K10X1EHgY5VIz3OBhP", label: "Posting" },
   comms:        { id: "1apWBUeVWiV7kM-K10X1EHgY5VIz3OBhP", label: "Communication" }
};
// Status groups for the Applications chips and the yearly summary.
const WORK_STATUS_GROUPS = {
   "Active": ["Draft", "Submitted", "Under Review"],
   "Interviewing": ["Phone Screen", "Interview", "Second Interview"],
   "Offers": ["Offer", "Accepted"],
   "Closed": ["Declined (by me)", "Rejected", "Withdrawn", "No Response"]
};

function workDef_() {
   return {
      key: "work",
      name: "Work",
      areas: ["time", "receipts", "applications"],
      tables: {
         entries: { tab: "Time Entries", label: "Time Entries", id: "Entry ID", prefix: "TIM-", kind: "record", area: "time",
            title: r => r["Activity"] || "Time entry",
            fields: [
               { name: "Person", type: "user", required: true },
               { name: "Date", type: "date", required: true },
               { name: "Start Time", type: "time", required: true },
               { name: "End Time", type: "time", required: true },
               { name: "Activity", type: "text", required: true },
               { name: "OT Rate", label: "OT rate (1.5×)", type: "bool" },
               { name: "Comp Use", label: "Comp time used", type: "bool" },
               { name: "Time Sheet", label: "On the time sheet (paid)", type: "bool" },
               { name: "Category ID", label: "Time sheet category", type: "ref", ref: "categories" },
               { name: "Hours", type: "number", readOnly: true },
               { name: "Comp Hours", type: "number", readOnly: true, hint: "+ earned, − used" },
               { name: "Notes", type: "text" }
            ] },
         categories: { tab: "Time Sheet Categories", label: "Time Sheet Categories", id: "Category ID", prefix: "TSC-", kind: "list", area: "time",
            unique: ["Category"], title: r => r["Category"],
            fields: [
               { name: "Category", label: "Description", type: "text", required: true },
               { name: "Account", label: "Account #", type: "text" }
            ] },
         profiles: { tab: "Time Sheet Profiles", label: "Time Sheet Profiles", id: "Profile ID", prefix: "TSP-", kind: "record", area: "time",
            unique: ["Person"], title: r => r["Position Title"] || "Time sheet",
            fields: [
               { name: "Person", type: "user", required: true },
               { name: "Employer", type: "text", default: "Cajon Valley Union School District" },
               { name: "Form", type: "text", default: "B-2CL", hint: "e.g. B-2CL" },
               { name: "Form Title", type: "text", default: "Classified Employee Time Sheet" },
               { name: "Position Title", type: "text" },
               { name: "Employee Number", label: "Employee ID", type: "text", asText: true, hint: "Printed on the time sheet" },
               { name: "Form Revision", type: "text", default: "Rev 6/06, PAYROLL", hint: "Top right of the form" },
               { name: "First Name", label: "Legal first name", type: "text" },
               { name: "Last Name", label: "Legal last name", type: "text" },
               { name: "School/Department", label: "School / department", type: "text" }
            ] },
         receipts: { tab: "Receipts", label: "Receipts", id: "Receipt ID", prefix: "RCP-", kind: "record", area: "receipts",
            title: r => [r["Store"], vehNiceDate_(workIso_(r["Date"]))].filter(Boolean).join(" · "),
            fields: [
               { name: "Date", type: "date", required: true },
               { name: "Store", type: "list", list: "Store", required: true },
               { name: "Paid By", type: "user", required: true },
               { name: "Assigned To", type: "user", hint: "Fills in every line; change any line that's someone else's" },
               { name: "Card", label: "Payment card", type: "text" },
               { name: "Subtotal", type: "money", readOnly: true },
               { name: "Tax", type: "money", readOnly: true },
               { name: "Shipping", type: "money", readOnly: true },
               { name: "Total", type: "money", readOnly: true },
               { name: "Receipt", label: "Receipt photo or PDF", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         lines: { tab: "Receipt Lines", label: "Receipt Lines", id: "Line ID", prefix: "RCL-", kind: "record", area: "receipts", hardDelete: true,
            title: r => r["Kind"] === "Item" ? r["Item"] : r["Kind"],
            fields: [
               { name: "Receipt ID", label: "Receipt", type: "ref", ref: "receipts", required: true },
               { name: "Kind", type: "choice", options: ["Item", "Tax", "Shipping"], required: true, default: "Item" },
               { name: "Item", type: "text" },
               { name: "Category", type: "list", list: "Expense Category" },
               { name: "Quantity", type: "number" },
               { name: "Price", type: "money" },
               { name: "Amount", type: "money", readOnly: true },
               { name: "Rationale", type: "list", list: "Rationale" },
               { name: "Assigned To", type: "user" },
               { name: "Add To Inventory", label: "Add to Inventory", type: "bool", hint: "Waits in Inventory ▸ Add from receipts" },
               { name: "Sort", type: "number" }
            ] },
         companies: { tab: "Companies", label: "Companies", id: "Company ID", prefix: "CMP-", kind: "record", area: "applications", addNew: true,
            title: r => r["Name"],
            fields: [
               { name: "Name", type: "text", required: true },
               { name: "Website", type: "url" },
               { name: "Address", label: "Address / city", type: "text" },
               { name: "Industry", type: "list", list: "Industry" },
               { name: "Shared", label: "Shared with everyone", type: "bool", hint: "Everyone in Job Applications can pick it (otherwise only people who added or used it see it)" },
               { name: "Notes", type: "longtext" }
            ] },
         contacts: { tab: "Contacts", label: "Contacts", id: "Contact ID", prefix: "CON-", kind: "record", area: "applications", addNew: true,
            title: r => r["Name"],
            fields: [
               { name: "Company ID", label: "Company", type: "ref", ref: "companies", required: true },
               { name: "Name", type: "text", required: true },
               { name: "Title", type: "text" },
               { name: "Email", type: "text" },
               { name: "Phone", type: "phone" },
               { name: "LinkedIn", type: "url" },
               { name: "Notes", type: "text" }
            ] },
         // An application is one person's folder for one company. Each job applied for is its own
         // entry with its own date, status and submission details; the application's status follows
         // its jobs. (The older submission columns stay on Applications, read-only, for history.)
         applications: { tab: "Applications", label: "Applications", id: "Application ID", prefix: "APP-", kind: "record", area: "applications",
            title: (r, def) => workCompanyName_(def, r["Company ID"]),
            fields: [
               { name: "Person", type: "user", required: true },
               { name: "Company ID", label: "Company", type: "ref", ref: "companies", required: true },
               { name: "Date Submitted", type: "date", readOnly: true, hidden: true },
               { name: "Applied Through", type: "list", list: "Applied Through", readOnly: true, hidden: true },
               { name: "Reference Number", label: "Application / reference number", type: "text", readOnly: true, hidden: true },
               { name: "Resume Version", type: "text", readOnly: true, hidden: true },
               { name: "Cover Letter", type: "bool", readOnly: true, hidden: true },
               { name: "Status", type: "text", readOnly: true, hidden: true },
               { name: "Follow Up Date", type: "date" },
               { name: "Follow Up Note", label: "Follow-up about", type: "text", hint: "What to follow up on" },
               { name: "Follow Up Done", type: "bool" },
               { name: "Files", label: "Images / files", type: "file" },
               { name: "Notes", type: "longtext" }
            ] },
         jobs: { tab: "Jobs", label: "Jobs", id: "Job ID", prefix: "JOB-", kind: "record", area: "applications",
            title: r => r["Job Title"],
            fields: [
               { name: "Application ID", label: "Application", type: "ref", ref: "applications", required: true },
               { name: "Job Title", type: "text", required: true, list: "Job Title", suggest: true, hint: "Pick a suggestion or type your own" },
               { name: "Date Applied", type: "date" },
               { name: "Status", type: "list", list: "Application Status", required: true, default: "Submitted" },
               { name: "Applied Through", type: "list", list: "Applied Through" },
               { name: "Reference Number", label: "Application / reference number", type: "text" },
               { name: "Posting Number", label: "Posting / job number", type: "text" },
               { name: "Link", label: "Link to posting", type: "url" },
               { name: "Location", type: "text" },
               { name: "Job Type", type: "choice", options: ["Full-time", "Part-time", "Contract", "Temporary"], addTo: "Job Type" },
               { name: "Pay", label: "Pay / salary range", type: "text" },
               { name: "Closing Date", type: "date" },
               { name: "Resume Version", type: "text" },
               { name: "Cover Letter", type: "bool" },
               { name: "Files", label: "Images / files", type: "file" },
               { name: "Notes", type: "text" }
            ] },
         comms: { tab: "Communication Log", label: "Communication Log", id: "Log ID", prefix: "COM-", kind: "record", area: "applications",
            title: r => [r["Type"], r["Direction"]].filter(Boolean).join(" · "),
            fields: [
               { name: "Application ID", label: "Application", type: "ref", ref: "applications", required: true },
               { name: "Job ID", label: "Job", type: "ref", ref: "jobs" },
               { name: "When", type: "datetime", required: true },
               { name: "Type", type: "list", list: "Communication Type", required: true, default: "Email" },
               { name: "Direction", type: "choice", options: ["Sent", "Received"] },
               { name: "Contact ID", label: "Contact", type: "ref", ref: "contacts" },
               { name: "Summary", type: "longtext", required: true },
               { name: "Follow Up Date", type: "date" },
               { name: "Follow Up Done", type: "bool" },
               { name: "Files", label: "Images / files", type: "file" }
            ] },
         lists: { tab: "Lists", label: "Dropdown Lists", id: "List Value ID", prefix: "LST-", kind: "list", area: "receipts",
            listAreas: { "Job Type": "applications", "Job Title": "applications", "Industry": "applications", "Applied Through": "applications", "Application Status": "applications", "Communication Type": "applications" },
            unique: ["List", "Value"], title: r => r["List"] + ": " + r["Value"],
            fields: [
               { name: "List", type: "text", required: true },
               { name: "Value", type: "text", required: true },
               { name: "Sort", type: "number" }
            ] }
      },
      lists: ["Store", "Expense Category", "Rationale", "Industry", "Applied Through", "Application Status", "Communication Type", "Job Title"],
      guard: workGuard_,
      beforeSave: workBeforeSave_,
      afterSave: workAfterSave_,
      afterDelete: workAfterDelete_,
      home: workHome_,
      actions: {
         load:        { fn: workLoad_ },
         file:        { fn: workFile_ },
         upload:      { fn: workUpload_, write: true },
         clearFile:   { fn: workClearFile_, write: true },
         saveReceipt: { fn: workSaveReceipt_, write: true },
         saveApp:     { fn: workSaveApp_, write: true },
         setStatus:   { fn: workSetStatus_, write: true },
         followUp:    { fn: workFollowUp_, write: true }
      }
   };
}

// ------------------------------------------------------------
// Helpers and who sees what
// ------------------------------------------------------------
const workIso_ = v => vehIso_(v);
const workRound_ = n => Math.round((Number(n) || 0) * 100) / 100;
function workCompanyName_(def, id) { const r = vehFind_(def, "companies", id); return r ? r["Name"] : id || ""; }
const workSeesAll_ = (user, area) => coreCan_(user, "work", area, "edit");   // Work Editors and admins
// "08:30" .. "17:15" -> hours (past midnight counts as the next day).
function workHours_(start, end) {
   const m = s => { const x = /^(\d{1,2}):(\d{2})/.exec(String(s || "")); return x ? (+x[1]) * 60 + (+x[2]) : null; };
   const a = m(start), b = m(end);
   if (a === null || b === null) return "";
   let d = b - a; if (d < 0) d += 24 * 60;
   return Math.round(d / 60 * 100) / 100;
}
// Comp effect of an entry: used = minus; time sheet (paid) = none; OT rate = 1.5x; otherwise 1x.
function workComp_(r, hours) {
   if (hours === "" || hours === undefined) return "";
   if (r["Comp Use"] === true) return -hours;
   if (r["Time Sheet"] === true) return 0;
   return workRound_(r["OT Rate"] === true ? hours * 1.5 : hours);
}
function workEntryVisible_(user, r) { return workSeesAll_(user, "time") || r["Person"] === user.id || r["Added By"] === user.id; }
function workReceiptVisible_(user, r, lines) {
   if (workSeesAll_(user, "receipts") || r["Paid By"] === user.id || r["Added By"] === user.id || r["Assigned To"] === user.id) return true;
   return (lines || []).some(l => l["Receipt ID"] === r["Receipt ID"] && l["Assigned To"] === user.id);
}
function workAppVisible_(user, r) { return workSeesAll_(user, "applications") || r["Person"] === user.id || r["Added By"] === user.id; }

// Module rules on top of roles: Data Entry make entries and applications for themselves.
function workGuard_(user, tableKey, op, row, values) {
   const merged = Object.assign({}, row || {}, values || {});
   if (tableKey === "entries" && !workSeesAll_(user, "time")) {
      if (row && !workEntryVisible_(user, row)) throw coreError_("FORBIDDEN", "That entry isn't yours.");
      if (op !== "delete" && merged["Person"] && merged["Person"] !== user.id) throw coreError_("FORBIDDEN", "You can only log your own time.");
   }
   if (tableKey === "applications" && !workSeesAll_(user, "applications")) {
      if (row && !workAppVisible_(user, row)) throw coreError_("FORBIDDEN", "That application isn't yours.");
      if (op !== "delete" && merged["Person"] && merged["Person"] !== user.id) throw coreError_("FORBIDDEN", "You can only track your own applications.");
   }
   if ((tableKey === "jobs" || tableKey === "comms") && !workSeesAll_(user, "applications")) {
      const app = vehFind_(workDef_(), "applications", merged["Application ID"]);
      if (app && !workAppVisible_(user, app)) throw coreError_("FORBIDDEN", "That application isn't yours.");
   }
}

// ------------------------------------------------------------
// Save rules
// ------------------------------------------------------------
function workBeforeSave_(tableKey, values, before, user) {
   const merged = Object.assign({}, before || {}, values);
   if (tableKey === "entries") {
      if (!merged["Person"]) values["Person"] = user.id;
      if (merged["Comp Use"] === true && (merged["OT Rate"] === true || merged["Time Sheet"] === true)) throw coreError_("INVALID", "Comp time used can't also be OT or time sheet time.");
      if (merged["Time Sheet"] === true && !merged["Category ID"]) throw coreError_("INVALID", "Pick the time sheet category.");
      const h = workHours_(merged["Start Time"], merged["End Time"]);
      if (h === 0) throw coreError_("INVALID", "The end time is the same as the start time.");
      values["Hours"] = h;
      values["Comp Hours"] = workComp_(merged, h);
   }
   if ((tableKey === "applications") && !merged["Person"]) values["Person"] = user.id;
   if (tableKey === "jobs" && !before && !merged["Date Applied"]) values["Date Applied"] = vehToday_();
   if (tableKey === "comms" && !before && !merged["When"]) values["When"] = new Date();
   // A log entry belongs to a job; its application is the job's.
   if (tableKey === "comms" && merged["Job ID"]) {
      const j = vehFind_(workDef_(), "jobs", merged["Job ID"]);
      if (!j) throw coreError_("INVALID", "That job isn't here.");
      values["Application ID"] = j["Application ID"];
   }
   return values;
}
function workAfterSave_(tableKey, id, values, before, user) {
   const def = workDef_();
   const fresh = t => { modForget_(def, t); return modRows_(def, t).find(r => r[def.tables[t].id] === id); };
   if (tableKey === "applications") workAppTask_(def, fresh("applications"), user);
   if (tableKey === "jobs") {
      if (before && "Status" in values && values["Status"] !== before["Status"])
         workStatusNote_(def, before["Application ID"], "Status: " + (before["Status"] || "(none)") + " → " + values["Status"], user, id);
      const j = fresh("jobs");
      workAppStatus_(def, (j || before || values)["Application ID"], user);
      if (before && before["Application ID"] && j && before["Application ID"] !== j["Application ID"]) workAppStatus_(def, before["Application ID"], user);
   }
   if (tableKey === "comms") workComTask_(def, fresh("comms"), user);
}
// The application's status follows its jobs: the furthest-along open job (offers, then interviews,
// then active), or, when every job is closed, the latest job's status.
function workAppStatus_(def, appId, user) {
   if (!appId) return;
   modForget_(def, "applications"); modForget_(def, "jobs");
   const a = modRows_(def, "applications").find(r => r["Application ID"] === appId);
   if (!a) return;
   const jobs = modRows_(def, "jobs").filter(j => j["Application ID"] === appId);
   if (!jobs.length) return;
   const st = workPickStatus_(def, jobs);
   if (st && st !== a["Status"]) {
      modChange_(def, "applications", a, { "Status": st }, user, "Status from its jobs");
      // The follow-up task shows the status; only touched when there is a follow-up.
      if (a["Follow Up Date"]) workAppTask_(def, Object.assign({}, a, { "Status": st }), user);
   }
}
function workAfterDelete_(tableKey, row, user) {
   const def = workDef_();
   if (tableKey === "applications") workAppTask_(def, Object.assign({}, row, { "Deleted": true }), user);
   if (tableKey === "jobs") workAppStatus_(def, row["Application ID"], user);
   if (tableKey === "comms") workComTask_(def, Object.assign({}, row, { "Deleted": true }), user);
}
// A status change writes a line in the communication log.
function workStatusNote_(def, appId, text, user, jobId) {
   modInsert_(def, "comms", { "Application ID": appId, "Job ID": jobId || "", "When": new Date(), "Type": "Note", "Summary": text }, user);
   modForget_(def, "comms");
}

// ------------------------------------------------------------
// Follow-ups as tasks (work:app:<id>, work:com:<id>); done = follow-up done
// ------------------------------------------------------------
function workTasksOn_() { return typeof tasksActive_ === "function" && tasksActive_(); }
function workAppTask_(def, a, user) {
   if (!workTasksOn_() || !a) return;
   const key = "work:app:" + a["Application ID"];
   try {
      if (!a["Follow Up Date"] || a["Deleted"]) { tasksUpsertAuto_(key, null, user); return; }
      tasksUpsertAuto_(key, {
         "Title": "Follow up · " + workCompanyName_(def, a["Company ID"]), "Notes": (a["Follow Up Note"] ? a["Follow Up Note"] + "\n" : "") + "Application " + a["Application ID"] + (a["Status"] ? " (" + a["Status"] + ")" : "") + ".",
         "Assigned To": a["Person"] || "", "Due Date": workIso_(a["Follow Up Date"]), "Category": "Work", "Source": "Work " + a["Application ID"], "Done": a["Follow Up Done"] === true
      }, user);
   } catch (e) { console.warn("Work task not updated: " + e); }
}
function workComTask_(def, c, user) {
   if (!workTasksOn_() || !c) return;
   const key = "work:com:" + c["Log ID"];
   try {
      if (!c["Follow Up Date"] || c["Deleted"]) { tasksUpsertAuto_(key, null, user); return; }
      const a = vehFind_(def, "applications", c["Application ID"]) || {};
      const j = c["Job ID"] ? vehFind_(def, "jobs", c["Job ID"]) : null;
      tasksUpsertAuto_(key, {
         "Title": "Follow up · " + workCompanyName_(def, a["Company ID"]) + (j ? " · " + j["Job Title"] : ""), "Notes": String(c["Summary"] || "").slice(0, 300),
         "Assigned To": a["Person"] || "", "Due Date": workIso_(c["Follow Up Date"]), "Category": "Work", "Source": "Work " + c["Log ID"], "Done": c["Follow Up Done"] === true
      }, user);
   } catch (e) { console.warn("Work task not updated: " + e); }
}
// Called by Tasks when a Work follow-up task is ticked done.
function workTaskDone_(key, user) {
   const def = workDef_();
   const m = /^(app|com):(.+)$/.exec(String(key));
   if (!m) return;
   const table = m[1] === "app" ? "applications" : "comms";
   const row = modRows_(def, table).find(r => r[def.tables[table].id] === m[2]);
   if (row && row["Follow Up Done"] !== true) modChange_(def, table, row, { "Follow Up Done": true }, user, "Follow-up done");
}
// req: { table: "applications" | "comms", id, done }
function workFollowUp_(req, user) {
   const def = workDef_(), table = req.table === "comms" ? "comms" : "applications";
   const row = modFind_(def, table, req.id);
   modRequire_(user, def, def.tables[table], "edit", row, {});
   modChange_(def, table, row, { "Follow Up Done": !!req.done }, user, req.done ? "Follow-up done" : "Follow-up reopened");
   modForget_(def, table);
   const fresh = modRows_(def, table).find(r => r[def.tables[table].id] === req.id);
   if (table === "applications") workAppTask_(def, fresh, user); else workComTask_(def, fresh, user);
   return { done: !!req.done };
}

// ------------------------------------------------------------
// Applications: the company and the jobs applied for in one go
// req: { appId? , companyId? , companyName?, person?, values?: { Follow Up Date, Notes },
//        jobs: [{ Job Title, Date Applied, Status, Applied Through, Reference Number, Posting Number,
//                 Link, Location, Job Type, Pay, Closing Date, Resume Version, Cover Letter, Notes }] }
//   -> { appId, jobIds, existed, companyId }
// A person has one application per company: jobs for a company they already applied to are added
// to that application. A new company name makes the company (only they see it until it's shared).
// ------------------------------------------------------------
function workSaveApp_(req, user) {
   const def = workDef_(), T = def.tables;
   modPrefetch_(def);   // one read of the whole spreadsheet; every check below works from it
   const seesAll = workSeesAll_(user, "applications");
   const person = seesAll && req.person ? String(req.person) : user.id;
   if (!coreGetUsers_().some(u => u.id === person)) throw coreError_("INVALID", "Pick who applied.");
   const jobsIn = (Array.isArray(req.jobs) ? req.jobs : []).filter(j => j && String(j["Job Title"] || "").trim());
   let app = null;
   if (req.appId) {
      app = modFind_(def, "applications", req.appId);
      if (!workAppVisible_(user, app)) throw coreError_("NOT_FOUND", "That application isn't here.");
   }
   if (!jobsIn.length && !app) throw coreError_("INVALID", "Add at least one job you applied for.");
   // New Job Title / Applied Through values typed in the form (editors and admins): checked first,
   // added to the lists before the jobs are checked against them.
   const newVals = [], seen = {};
   jobsIn.forEach(j => {
      [["Job Title", "_addTitle"], ["Applied Through", "_addThrough"]].forEach(p => {
         const v = String(j[p[0]] || "").replace(/\s+/g, " ").trim();
         if (!j[p[1]] || !v) return;
         j[p[0]] = v;
         const k = p[0] + "|" + v.toLowerCase();
         if (seen[k] || modListValues_(def, p[0]).some(x => x.value.toLowerCase() === v.toLowerCase())) return;
         modRequire_(user, def, T.lists, "add", null, { "List": p[0], "Value": v });
         seen[k] = true; newVals.push({ "List": p[0], "Value": v, "Sort": "" });
      });
   });
   const today = vehToday_();
   const jobVals = jobsIn.map((j, i) => {
      const raw = Object.assign({ "Status": "Submitted", "Date Applied": today }, j);
      delete raw["Application ID"]; delete raw["_addTitle"]; delete raw["_addThrough"];
      // A value just added to Applied Through isn't on the list yet: checked after it's added.
      const through = seen["Applied Through|" + String(raw["Applied Through"] || "").toLowerCase()] ? raw["Applied Through"] : null;
      if (through) delete raw["Applied Through"];
      modRequire_(user, def, T.jobs, "add", null, raw);
      const v = modClean_(def, T.jobs, raw, user, null);
      if (through) v["Applied Through"] = through;
      if (v["Date Applied"] && workIso_(v["Date Applied"]) > today) throw coreError_("INVALID", "Job " + (i + 1) + ": the date applied can't be in the future.");
      return v;
   });
   let companyId = app ? app["Company ID"] : String(req.companyId || "");
   let existed = !!app, newCompany = false;
   if (!app) {
      const live = modRows_(def, "applications").filter(a => a["Person"] === person);
      const used = {}; live.forEach(a => used[a["Company ID"]] = true);
      const visible = modRows_(def, "companies").filter(c => seesAll || c["Shared"] === true || used[c["Company ID"]] || c["Added By"] === user.id);
      if (companyId) {
         if (!visible.some(c => c["Company ID"] === companyId)) throw coreError_("INVALID", "Pick a company from the list.");
      } else {
         const name = String(req.companyName || "").replace(/\s+/g, " ").trim();
         if (!name) throw coreError_("INVALID", "Type the company's name.");
         const hit = visible.find(c => String(c["Name"]).trim().toLowerCase() === name.toLowerCase());
         if (hit) companyId = hit["Company ID"];
         else {
            modRequire_(user, def, T.companies, "add", null, { "Name": name });
            companyId = modInsert_(def, "companies", modClean_(def, T.companies, { "Name": name }, user, null), user);
            newCompany = true;
         }
      }
      app = live.find(a => a["Company ID"] === companyId) || null;
      existed = !!app;
   }
   const listIds = newVals.length ? modBulkInsert_(def, "lists", newVals, user) : [];
   // The application's status from its jobs (old and new), worked out here instead of re-reading.
   const allJobs = (app ? modRows_(def, "jobs").filter(j => j["Application ID"] === app["Application ID"]) : []).concat(jobVals);
   const status = workPickStatus_(def, allJobs);
   let appValues = null;
   if (!app) {
      const raw = Object.assign({}, req.values || {}, { "Person": person, "Company ID": companyId });
      modRequire_(user, def, T.applications, "add", null, raw);
      let v = modClean_(def, T.applications, raw, user, null);
      v = workBeforeSave_("applications", v, null, user);
      v["Status"] = status || "Submitted";
      const id = modInsert_(def, "applications", v, user);
      app = Object.assign({ "Application ID": id }, v);
   } else {
      appValues = {};
      if (req.values) Object.keys(req.values).forEach(k => { if (String(req.values[k] || "") !== "") appValues[k] = req.values[k]; });
      if (Object.keys(appValues).length) { modRequire_(user, def, T.applications, "edit", app, appValues); appValues = modClean_(def, T.applications, appValues, user, app); }
      if (status && status !== app["Status"]) appValues["Status"] = status;
      if (Object.keys(appValues).length) modChange_(def, "applications", app, appValues, user, "Jobs added");
   }
   const appId = app["Application ID"];
   const jobIds = modBulkInsert_(def, "jobs", jobVals.map(v => Object.assign({ "Application ID": appId }, v)), user);
   jobVals.forEach((v, i) => modLog_(def, user, "Add", T.jobs.label, v["Job Title"] + " (" + jobIds[i] + ")", ""));
   // The follow-up task only matters when the application has a follow-up date.
   const merged = Object.assign({}, app, appValues || {});
   if (merged["Follow Up Date"]) workAppTask_(def, merged, user);
   // The rows the app needs to show the change, built from what was just written (no re-reading).
   const stamp = { "Added By": user.id, "Added At": new Date(), "Deleted": false };
   const clean = r => { const o = Object.assign({}, r); delete o._row; return o; };
   const rows = {
      applications: [clean(existed ? merged : Object.assign({}, stamp, merged))],
      jobs: jobVals.map((v, i) => Object.assign({ "Job ID": jobIds[i], "Application ID": appId }, v, stamp)),
      companies: newCompany ? [Object.assign({ "Company ID": companyId, "Name": String(req.companyName || "").replace(/\s+/g, " ").trim() }, stamp)] : [],
      lists: newVals.map((n, i) => Object.assign({ "List Value ID": listIds[i], "Active": true }, n, stamp))
   };
   return { appId: appId, jobIds: jobIds, existed: existed, companyId: companyId, rows: rows };
}
// The status an application shows for a set of jobs: the furthest-along open job (offers, then
// interviews, then active), or, when every job is closed, the latest job's status.
function workPickStatus_(def, jobs) {
   if (!jobs.length) return "";
   const order = modListValues_(def, "Application Status").map(v => v.value);
   const groupOf = st => Object.keys(WORK_STATUS_GROUPS).find(g => WORK_STATUS_GROUPS[g].indexOf(st) !== -1) || "Active";
   const rank = { "Offers": 3, "Interviewing": 2, "Active": 1, "Closed": 0 };
   const pick = jobs.slice().sort((x, y) => (rank[groupOf(y["Status"])] - rank[groupOf(x["Status"])]) ||
      (rank[groupOf(x["Status"])] === 0 ? String(workIso_(y["Date Applied"])).localeCompare(String(workIso_(x["Date Applied"]))) : order.indexOf(y["Status"]) - order.indexOf(x["Status"])))[0];
   return pick ? pick["Status"] : "";
}

// Log entries from before they belonged to jobs: an entry goes to its application's only job, or to
// the job its status note names ("Help Desk: Submitted → Rejected"). Others stay with the application.
function workCommsToJobs_(owner) {
   const def = workDef_();
   modForget_(def, "comms"); modForget_(def, "jobs");
   const jobsBy = {};
   modRows_(def, "jobs").forEach(j => { (jobsBy[j["Application ID"]] = jobsBy[j["Application ID"]] || []).push(j); });
   let n = 0;
   modRows_(def, "comms").forEach(c => {
      if (c["Job ID"]) return;
      const js = jobsBy[c["Application ID"]] || [];
      let job = js.length === 1 ? js[0] : null, summary = null;
      if (!job) {
         const hit = js.find(j => String(c["Summary"] || "").indexOf(j["Job Title"] + ": ") === 0);
         if (hit) { job = hit; summary = "Status: " + String(c["Summary"]).slice(hit["Job Title"].length + 2); }
      }
      if (!job) return;
      const v = { "Job ID": job["Job ID"] };
      if (summary) v["Summary"] = summary;
      modChange_(def, "comms", c, v, owner, "Linked to its job");
      n++;
   });
   return n;
}

// A job's new status, quickly: one read of the spreadsheet, the job, its status note and the
// application's status written, and only the changed rows sent back (no full reload).
// req: { jobId, status } -> { rows: { jobs, applications, comms } }
function workSetStatus_(req, user) {
   const def = workDef_(), T = def.tables;
   modPrefetch_(def);
   const job = modFind_(def, "jobs", req.jobId);
   const app = modFind_(def, "applications", job["Application ID"]);
   if (!workAppVisible_(user, app)) throw coreError_("NOT_FOUND", "That job isn't here.");
   const raw = { "Status": String(req.status || "") };
   modRequire_(user, def, T.jobs, "edit", job, raw);
   const v = modClean_(def, T.jobs, raw, user, job);
   if (!v["Status"]) throw coreError_("INVALID", "Pick a status.");
   const rows = { jobs: [], applications: [], comms: [] };
   const clean = r => { const o = Object.assign({}, r); delete o._row; return o; };
   if (v["Status"] === job["Status"]) return { rows: rows };
   const was = job["Status"];
   // The application's jobs with the new status, taken before writing (no re-read afterwards).
   const jobs = modRows_(def, "jobs").filter(j => j["Application ID"] === app["Application ID"]).map(j => j["Job ID"] === job["Job ID"] ? Object.assign({}, j, v) : j);
   modChange_(def, "jobs", job, v, user, "Status");
   rows.jobs.push(clean(Object.assign({}, job, v)));
   const note = { "Application ID": app["Application ID"], "Job ID": job["Job ID"], "When": new Date(), "Type": "Note", "Summary": "Status: " + (was || "(none)") + " → " + v["Status"] };
   const noteId = modBulkInsert_(def, "comms", [note], user)[0];
   rows.comms.push(Object.assign({ "Log ID": noteId, "Added By": user.id, "Added At": new Date(), "Deleted": false }, note));
   const st = workPickStatus_(def, jobs);
   if (st && st !== app["Status"]) {
      modChange_(def, "applications", app, { "Status": st }, user, "Status from its jobs");
      if (app["Follow Up Date"]) workAppTask_(def, Object.assign({}, app, { "Status": st }), user);
      rows.applications.push(clean(Object.assign({}, app, { "Status": st })));
   }
   return { rows: rows };
}

// Before jobs had their own dates: copy each application's date and submission details onto its
// jobs that don't have them yet, then set the application's status from its jobs. Safe to run again.
function workMoveDatesToJobs_(owner) {
   const def = workDef_();
   modForget_(def, "applications"); modForget_(def, "jobs");
   const apps = {}; modRows_(def, "applications").forEach(a => apps[a["Application ID"]] = a);
   let n = 0;
   modRows_(def, "jobs").forEach(j => {
      const a = apps[j["Application ID"]];
      if (!a) return;
      const v = {};
      [["Date Applied", "Date Submitted"], ["Applied Through", "Applied Through"], ["Reference Number", "Reference Number"], ["Resume Version", "Resume Version"], ["Cover Letter", "Cover Letter"]].forEach(p => {
         const cur = j[p[0]], from = a[p[1]];
         if ((cur === "" || cur === undefined || cur === null || cur === false) && from !== "" && from !== undefined && from !== null && from !== false) v[p[0]] = from;
      });
      if (Object.keys(v).length) { modChange_(def, "jobs", j, v, owner, "Copied from its application"); n++; }
   });
   modForget_(def, "jobs");
   Object.keys(apps).forEach(id => workAppStatus_(def, id, owner));
   return n;
}

// ------------------------------------------------------------
// Receipts: a receipt and its lines in one go
// req: { receiptId?, values: { receipt fields }, lines: [{ id?, Kind, Item, Category, Quantity, Price, Rationale, Assigned To }] }
// Blank lines are skipped; a blank Assigned To on a line uses the receipt's. Lines left out are removed.
// ------------------------------------------------------------
function workSaveReceipt_(req, user) {
   const def = workDef_(), tr = def.tables.receipts, tl = def.tables.lines;
   const before = req.receiptId ? modFind_(def, "receipts", req.receiptId) : null;
   if (before && !workReceiptVisible_(user, before, modRows_(def, "lines"))) throw coreError_("FORBIDDEN", "That receipt isn't yours.");
   modRequire_(user, def, tr, before ? "edit" : "add", before, req.values || {});
   const values = modClean_(def, tr, req.values || {}, user, before);
   const merged = Object.assign({}, before || {}, values);
   if (!merged["Paid By"]) values["Paid By"] = user.id;
   modCheckRequired_(tr, Object.assign({}, merged, values));
   const assigned = (values["Assigned To"] !== undefined ? values["Assigned To"] : merged["Assigned To"]) || "";
   const old = before ? modRows_(def, "lines").filter(l => l["Receipt ID"] === before["Receipt ID"]) : [];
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
      v["Amount"] = workRound_((price || 0) * qty);
      if (v["Kind"] !== "Item") { v["Item"] = ""; v["Category"] = ""; v["Rationale"] = ""; v["Assigned To"] = ""; v["Add To Inventory"] = false; }
      else if (!v["Assigned To"]) v["Assigned To"] = assigned || values["Paid By"] || merged["Paid By"] || user.id;
      v["Sort"] = i + 1;
      if (o) keep[o["Line ID"]] = true;
      lines.push({ old: o, values: v });
   });
   if (!lines.some(l => l.values["Kind"] === "Item")) throw coreError_("INVALID", "Add at least one item.");
   const sum = k => workRound_(lines.filter(l => l.values["Kind"] === k).reduce((s, l) => s + l.values["Amount"], 0));
   values["Subtotal"] = sum("Item"); values["Tax"] = sum("Tax"); values["Shipping"] = sum("Shipping");
   values["Total"] = workRound_(values["Subtotal"] + values["Tax"] + values["Shipping"]);
   let id;
   if (before) { id = before["Receipt ID"]; modChange_(def, "receipts", before, values, user); }
   else id = modInsert_(def, "receipts", values, user);
   lines.filter(l => l.old).forEach(l => modChange_(def, "lines", l.old, l.values, user));
   const fresh = lines.filter(l => !l.old).map(l => Object.assign({ "Receipt ID": id }, l.values));
   if (fresh.length) modBulkInsert_(def, "lines", fresh, user);
   old.filter(l => !keep[l["Line ID"]]).sort((a, b) => b._row - a._row).forEach(l => {
      modForget_(def, "lines");
      const r = modRows_(def, "lines").find(x => x["Line ID"] === l["Line ID"]);
      if (r) modRemoveRow_(def, "lines", r);
   });
   return { id: id, total: values["Total"] };
}

// ------------------------------------------------------------
// Load
// ------------------------------------------------------------
function workLoad_(req, user) {
   const def = workDef_();
   const see = a => coreCan_(user, "work", a, "view");
   if (!see("time") && !see("receipts") && !see("applications")) throw coreError_("FORBIDDEN", "You don't have access to Work.");
   modPrefetch_(def);
   const out = {
      schema: modSchema_(def), caps: modCaps_(def, user), today: vehToday_(),
      users: coreGetUsers_().map(u => ({ id: u.id, name: u.name })), lists: modRows_(def, "lists"),
      seesAll: { time: workSeesAll_(user, "time"), receipts: workSeesAll_(user, "receipts"), applications: workSeesAll_(user, "applications") },
      entries: [], categories: [], profiles: [], receipts: [], lines: [], companies: [], contacts: [], applications: [], jobs: [], comms: [], cards: []
   };
   if (see("time")) {
      out.entries = modRows_(def, "entries").filter(r => workEntryVisible_(user, r));
      out.categories = modRows_(def, "categories");
      out.profiles = modRows_(def, "profiles").filter(p => out.seesAll.time || p["Person"] === user.id);
   }
   if (see("receipts")) {
      const lines = modRows_(def, "lines");
      out.receipts = modRows_(def, "receipts").filter(r => workReceiptVisible_(user, r, lines));
      const ids = {}; out.receipts.forEach(r => ids[r["Receipt ID"]] = true);
      out.lines = lines.filter(l => ids[l["Receipt ID"]]);
      // Payment cards from Financial ▸ Accounts, for people who can see them.
      try {
         if (typeof financialDef_ === "function" && typeof finActive_ === "function" && finActive_() && coreCan_(user, "financial", "accounts", "view")) {
            const fd = financialDef_();
            const accts = {}; modRows_(fd, "accounts").forEach(a => accts[a["Account ID"]] = a["Nickname"]);
            out.cards = modRows_(fd, "cards").filter(c => c["Active"] !== false && c["Status"] !== "Closed")
               .map(c => ({ id: c["Card ID"], label: [accts[c["Account ID"]], (c["Network"] ? c["Network"] + " " : "") + "••" + c["Last 4"]].filter(Boolean).join(" · ") }));
         }
      } catch (e) { console.warn("Cards for Work: " + e); }
   }
   if (see("applications")) {
      out.applications = modRows_(def, "applications").filter(a => workAppVisible_(user, a));
      const appIds = {}, used = {};
      out.applications.forEach(a => { appIds[a["Application ID"]] = true; used[a["Company ID"]] = true; });
      out.companies = modRows_(def, "companies").filter(c => out.seesAll.applications || c["Shared"] === true || used[c["Company ID"]] || c["Added By"] === user.id);
      const cids = {}; out.companies.forEach(c => cids[c["Company ID"]] = true);
      out.contacts = modRows_(def, "contacts").filter(c => cids[c["Company ID"]]);
      out.jobs = modRows_(def, "jobs").filter(j => appIds[j["Application ID"]]);
      out.comms = modRows_(def, "comms").filter(c => appIds[c["Application ID"]]);
      out.statusGroups = WORK_STATUS_GROUPS;
   }
   return out;
}

// ------------------------------------------------------------
// Files: receipts, applications, jobs, log entries
// ------------------------------------------------------------
function workUpload_(req, user) {
   const def = workDef_(), t = modTableDef_(def, req.table);
   const f = t.fields.find(x => x.name === req.field && x.type === "file");
   if (!f || !WORK_FOLDERS[req.table]) throw coreError_("BAD_REQUEST", "That can't have a file.");
   const row = modFind_(def, req.table, req.id);
   modRequire_(user, def, t, "edit", row, {});
   const file = req.file || {};
   if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(String(file.mimeType))) throw coreError_("INVALID", "Use a photo (JPG, PNG) or a PDF.");
   const bytes = Utilities.base64Decode(String(file.data || "").replace(/^data:[^,]*,/, ""));
   if (!bytes.length) throw coreError_("INVALID", "The file is empty.");
   if (bytes.length > 15 * 1024 * 1024) throw coreError_("INVALID", "That file is too large (15 MB at most).");
   const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic", "image/heif": ".heif", "application/pdf": ".pdf" }[file.mimeType];
   let lead, date = vehToday_();
   if (req.table === "receipts") { lead = row["Receipt ID"] + " " + (row["Store"] || ""); date = workIso_(row["Date"]) || date; }
   else {
      const appId = req.table === "applications" ? row["Application ID"] : row["Application ID"];
      const app = vehFind_(def, "applications", appId) || {};
      lead = appId + " " + workCompanyName_(def, app["Company ID"]);
   }
   const name = (lead + " – " + WORK_FOLDERS[req.table].label + " – " + date).replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140) + ext;
   const saved = DriveApp.getFolderById(WORK_FOLDERS[req.table].id).createFile(Utilities.newBlob(bytes, file.mimeType, name));
   saved.setDescription(row[t.id] + " · uploaded by " + user.name + " (" + user.id + ") via Ayers Household");
   const url = "https://drive.google.com/file/d/" + saved.getId() + "/view";
   modChange_(def, req.table, row, { [f.name]: url }, user, "Add file");
   return { url: url, name: name };
}
function workClearFile_(req, user) {
   const def = workDef_(), t = modTableDef_(def, req.table);
   const f = t.fields.find(x => x.name === req.field && x.type === "file");
   if (!f) throw coreError_("BAD_REQUEST", "That has no file.");
   const row = modFind_(def, req.table, req.id);
   modRequire_(user, def, t, "edit", row, {});
   modChange_(def, req.table, row, { [f.name]: "" }, user, "Remove file");
   return { cleared: true };
}
function workFile_(req, user) {
   const fileId = String(req.fileId || "");
   if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw coreError_("BAD_REQUEST", "Unknown file.");
   const data = workLoad_({}, user);   // only what this person can see
   const has = list => list.some(r => ["Receipt", "Files"].some(n => String(r[n] || "").indexOf("/d/" + fileId + "/") !== -1));
   if (!(has(data.receipts) || has(data.applications) || has(data.jobs) || has(data.comms))) throw coreError_("NOT_FOUND", "That file isn't linked to anything you can see.");
   let blob;
   try { blob = DriveApp.getFileById(fileId).getBlob(); } catch (e) { throw coreError_("NOT_FOUND", "The file couldn't be found in Drive (it may have been moved or deleted)."); }
   return { file: { mimeType: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()), name: blob.getName() } };
}

// ------------------------------------------------------------
// Home: application follow-ups in Due Soon; tile summary
// ------------------------------------------------------------
function workHome_(user, days) {
   const out = { dueSoon: [] };
   const see = a => coreCan_(user, "work", a, "view");
   if (!see("time") && !see("receipts") && !see("applications")) return out;
   const def = workDef_();
   modPrefetch_(def);
   const parts = [];
   if (see("time")) {
      const bal = workRound_(modRows_(def, "entries").filter(r => r["Person"] === user.id).reduce((s, r) => s + (Number(r["Comp Hours"]) || 0), 0));
      if (modRows_(def, "entries").some(r => r["Person"] === user.id)) parts.push(bal + " comp hrs");
   }
   if (see("applications")) {
      const today = vehToday_(), horizon = vehAddDays_(today, days || 30);
      const mine = modRows_(def, "applications").filter(a => a["Person"] === user.id);
      // Counts jobs applied for with an active status (not declined, rejected, withdrawn or no response).
      const mineIds = {}; mine.forEach(a => mineIds[a["Application ID"]] = true);
      const closed = WORK_STATUS_GROUPS["Closed"];
      const active = modRows_(def, "jobs").filter(j => mineIds[j["Application ID"]] && closed.indexOf(j["Status"]) === -1).length;
      if (active) parts.push(active + (active === 1 ? " active application" : " active applications"));
      if (!workTasksOn_()) {
         const push = (title, date, href) => out.dueSoon.push({ title: title, when: (date < today ? "Overdue since " : "Due ") + vehNiceDate_(date), sortKey: date, href: href, owner: user.id, ownerName: user.name });
         mine.forEach(a => { const d = workIso_(a["Follow Up Date"]); if (d && a["Follow Up Done"] !== true && d <= horizon) push("Follow up · " + workCompanyName_(def, a["Company ID"]), d, "#/work/app/" + encodeURIComponent(a["Application ID"])); });
         const ids = {}; mine.forEach(a => ids[a["Application ID"]] = a);
         modRows_(def, "comms").forEach(c => { const a = ids[c["Application ID"]], d = workIso_(c["Follow Up Date"]); if (a && d && c["Follow Up Done"] !== true && d <= horizon) push("Follow up · " + workCompanyName_(def, a["Company ID"]), d, c["Job ID"] ? "#/work/job/" + encodeURIComponent(c["Job ID"]) : "#/work/app/" + encodeURIComponent(a["Application ID"])); });
      }
   }
   if (parts.length) out.summary = parts.join(" · ");
   return out;
}

// ------------------------------------------------------------
// Setup (run once; safe to run again). Links the spreadsheet, turns Work on, adds its areas and
// access (Brittany Editor; Jasper, Connor, Toby Data Entry; the comp / OT tracker is Chris only
// until an admin opens it to others), builds the tabs, fills the dropdowns, adds the time sheet
// categories from the Comp and OT Tracker and Chris's time sheet profile, and a Work category in Tasks.
// No time entries are copied in (that's a separate import, later).
// ------------------------------------------------------------
const WORK_SEED = {
   lists: {
      "Store": ["Amazon", "Costco", "Lakeshore Learning", "Office Depot", "Staples", "Target", "Walmart"],
      "Expense Category": ["Classroom Supplies", "Technology", "Books", "Professional Development", "Clothing / Uniform", "Other"],
      "Rationale": ["Used in classroom", "Required by employer", "Professional development", "Used for work tasks"],
      "Industry": ["Education", "Government", "Healthcare", "Retail", "Technology", "Automotive – Dealership", "Automotive – Collision / Body", "Automotive – Repair & Service",
         "Automotive – Parts", "Theme Park / Attraction", "Food Service", "Grocery", "Warehouse / Delivery", "Entertainment", "Other"],
      "Applied Through": ["Company site", "LinkedIn", "Indeed", "EdJoin", "Handshake", "ZipRecruiter", "Referral", "Recruiter", "Email", "In person", "Job fair", "Other"],
      "Application Status": ["Draft", "Submitted", "Under Review", "Phone Screen", "Interview", "Second Interview", "Offer", "Accepted", "Declined (by me)", "Rejected", "Withdrawn", "No Response"],
      "Communication Type": ["Email", "Phone", "Interview", "Video Call", "Message", "In person", "Note"],
      // Suggestions on a job's title (anything else can still be typed).
      "Job Title": [
         // Automotive: mechanic and body work
         "Lube Technician", "Express Service Technician", "Apprentice Technician", "Entry-Level Automotive Technician", "Tire Technician", "Automotive Technician",
         "Body Shop Helper", "Body Technician Apprentice", "Paint Prep Technician", "Collision Repair Technician", "Detailer", "Car Wash Attendant",
         "Porter / Lot Attendant", "Shuttle Driver", "Parts Counter Associate", "Parts Driver", "Service Advisor Trainee", "Service Cashier",
         // Attractions
         "Ride Operator", "Attractions Host", "Admissions / Ticket Seller", "Guest Services", "Food & Beverage Attendant", "Retail Merchandise Host",
         "Park Services / Custodial", "Lifeguard", "Animal Care Aide", "Education / Camp Counselor",
         // Retail, food, warehouse and other first jobs
         "Cashier", "Sales Associate", "Stock Associate", "Overnight Stocker", "Courtesy Clerk", "Grocery Clerk", "Barista", "Crew Member",
         "Line Cook", "Prep Cook", "Dishwasher", "Server", "Host / Hostess", "Warehouse Associate", "Package Handler", "Delivery Driver",
         "Customer Service Representative", "Receptionist", "Security Officer", "Movie Theater Crew", "Tutor"
      ]
   },
   // Companies to start the Job Applications list (East County / San Diego); anything can be added.
   // [Name, Industry, City, Website]
   companies: [
      ["San Diego Zoo", "Theme Park / Attraction", "San Diego", "https://zoo.sandiegozoo.org"],
      ["San Diego Zoo Safari Park", "Theme Park / Attraction", "Escondido", "https://sdzsafaripark.org"],
      ["SeaWorld San Diego", "Theme Park / Attraction", "San Diego", "https://seaworld.com/san-diego"],
      ["LEGOLAND California", "Theme Park / Attraction", "Carlsbad", "https://www.legoland.com/california"],
      ["Belmont Park", "Theme Park / Attraction", "San Diego (Mission Beach)", "https://www.belmontpark.com"],
      ["Mossy Automotive Group", "Automotive – Dealership", "San Diego County (several dealerships)", "https://mossy.com"],
      ["Toyota of El Cajon", "Automotive – Dealership", "El Cajon (965 Arnele Ave)", ""],
      ["Honda of El Cajon", "Automotive – Dealership", "El Cajon (889 Arnele Ave)", ""],
      ["El Cajon Ford", "Automotive – Dealership", "El Cajon (1595 E Main St)", ""],
      ["Team Kia of El Cajon", "Automotive – Dealership", "El Cajon (541 N Johnson Ave)", ""],
      ["El Cajon Mitsubishi", "Automotive – Dealership", "El Cajon (247 El Cajon Blvd)", ""],
      ["Sedano Ford of La Mesa", "Automotive – Dealership", "La Mesa (8970 La Mesa Blvd)", ""],
      ["Bob Stall Chevrolet", "Automotive – Dealership", "La Mesa (7601 Alvarado Rd)", ""],
      ["Carl Burger's Dodge Chrysler Jeep RAM World", "Automotive – Dealership", "La Mesa (8355 Hercules St)", ""],
      ["Mossy Honda Lemon Grove", "Automotive – Dealership", "Lemon Grove (3615 Lemon Grove Ave)", ""],
      ["Norm Reeves Toyota San Diego", "Automotive – Dealership", "San Diego (5910 Mission Gorge Rd)", ""],
      ["DCH Honda of Mission Valley", "Automotive – Dealership", "San Diego (5812 Mission Gorge Rd)", ""],
      ["Kearny Mesa Toyota", "Automotive – Dealership", "San Diego (4910 Kearny Mesa Rd)", ""],
      ["Mossy Nissan Kearny Mesa", "Automotive – Dealership", "San Diego (8118 Clairemont Mesa Blvd)", ""],
      ["Kearny Mesa Chevrolet", "Automotive – Dealership", "San Diego (7978 Balboa Ave)", ""],
      ["Caliber Collision", "Automotive – Collision / Body", "San Diego County (several shops)", "https://www.caliber.com"],
      ["Crash Champions", "Automotive – Collision / Body", "San Diego County (several shops)", "https://www.crashchampions.com"],
      ["Gerber Collision & Glass", "Automotive – Collision / Body", "San Diego County (several shops)", "https://www.gerbercollision.com"],
      ["Jiffy Lube", "Automotive – Repair & Service", "San Diego County", "https://www.jiffylube.com"],
      ["Valvoline Instant Oil Change", "Automotive – Repair & Service", "San Diego County", "https://www.vioc.com"],
      ["Pep Boys", "Automotive – Repair & Service", "San Diego County", "https://www.pepboys.com"],
      ["Firestone Complete Auto Care", "Automotive – Repair & Service", "San Diego County", "https://www.firestonecompleteautocare.com"],
      ["Discount Tire / America's Tire", "Automotive – Repair & Service", "San Diego County", "https://www.discounttire.com"],
      ["AutoZone", "Automotive – Parts", "San Diego County", "https://www.autozone.com"],
      ["O'Reilly Auto Parts", "Automotive – Parts", "San Diego County", "https://www.oreillyauto.com"],
      ["Target", "Retail", "San Diego County", "https://www.target.com"],
      ["Walmart", "Retail", "San Diego County", "https://www.walmart.com"],
      ["Costco", "Retail", "San Diego County", "https://www.costco.com"],
      ["The Home Depot", "Retail", "San Diego County", "https://www.homedepot.com"],
      ["Lowe's", "Retail", "San Diego County", "https://www.lowes.com"],
      ["Best Buy", "Retail", "San Diego County", "https://www.bestbuy.com"],
      ["Vons", "Grocery", "San Diego County", "https://www.vons.com"],
      ["Ralphs", "Grocery", "San Diego County", "https://www.ralphs.com"],
      ["Sprouts Farmers Market", "Grocery", "San Diego County", "https://www.sprouts.com"],
      ["Trader Joe's", "Grocery", "San Diego County", "https://www.traderjoes.com"],
      ["In-N-Out Burger", "Food Service", "San Diego County", "https://www.in-n-out.com"],
      ["Chick-fil-A", "Food Service", "San Diego County", "https://www.chick-fil-a.com"],
      ["Starbucks", "Food Service", "San Diego County", "https://www.starbucks.com"],
      ["Amazon", "Warehouse / Delivery", "San Diego County", "https://www.amazon.jobs"],
      ["UPS", "Warehouse / Delivery", "San Diego County", "https://www.ups.com"]
   ],
   categories: [["Software Updates", "0100.0000.000.0000.7700.2200940.000.0000.0"], ["New Software Setup", "0100.0000.000.0000.7700.2200940.000.0000.0"],
      ["Summer Camp: performed tasks such as designing, building and implementing custom solutions", ""], ["Visions Update Error Troubleshooting and Repair", "0100.0000.000.0000.7700.2200940.000.0000.0"]],
   areas: [["work", "time", "Comp / OT & Time Sheet", 10, "Time entries, comp balance and the monthly time sheet"], ["work", "receipts", "Work Receipts", 20, "Work expense receipts, line items and the yearly report"],
      ["work", "applications", "Job Applications", 30, "Companies, applications, jobs, communication log and follow-ups"]],
   access: [["USR-2", "Editor"], ["USR-3", "Data Entry"], ["USR-4", "Data Entry"], ["USR-5", "Data Entry"]]
};
function workSetup() {
   const out = [];
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1") || coreGetUsers_(true).find(u => u.admin);
   const mods = coreSheet_(CORE_CONFIG.tabs.modules), mh = coreHeaderMap_(mods).map;
   const row = coreTable_(CORE_CONFIG.tabs.modules).rows.find(r => r["Module Key"] === "work");
   if (!row) throw new Error("There's no work row on the Modules tab.");
   if (!String(row["Spreadsheet ID"] || "").trim()) mods.getRange(row._row, mh["spreadsheet id"]).setValue(WORK_SPREADSHEET_ID);
   if (String(row["Status"] || "").trim() !== "Active") mods.getRange(row._row, mh["status"]).setValue("Active");
   if (mh["description"] && /^Comp \/ OT tracker and monthly timesheet\.?$/.test(String(row["Description"] || "").trim())) mods.getRange(row._row, mh["description"]).setValue("Comp / OT and time sheet, work receipts and job applications.");
   CORE_GRID = {}; coreCacheClear_();
   const areas = coreSheet_(CORE_CONFIG.tabs.areas), have = coreTable_(CORE_CONFIG.tabs.areas).rows;
   WORK_SEED.areas.forEach(a => { if (!have.some(r => r["Module Key"] === a[0] && r["Area Key"] === a[1])) { coreAppendRow_(areas, { "Module Key": a[0], "Area Key": a[1], "Area Name": a[2], "Sort": a[3], "Description": a[4] }); out.push("Area added: " + a[2]); } });
   CORE_GRID = {}; coreCacheClear_(); CORE_PERMS = null;
   const perms = coreSheet_(CORE_CONFIG.tabs.perms), users = coreGetUsers_(true);
   const addPerm = (uid, area, role) => {
      if (!users.some(u => u.id === uid) || coreGetPerms_().some(p => p.userId === uid && p.module === "work" && p.area === area)) return;
      coreAppendRow_(perms, { "User ID": uid, "Module Key": "work", "Area Key": area, "Role": role });
      coreLog_(owner, "core", "Permissions", (users.find(u => u.id === uid) || {}).name || uid, "Work" + (area ? " ▸ " + area : ""), "Role: " + role, true);
      CORE_PERMS = null; CORE_GRID = {}; coreCacheClear_();
      out.push(uid + (area ? "/" + area : "") + " " + role);
   };
   // Starting access only the first time (no Work rows yet), so running setup again never
   // brings back access an admin has since removed.
   if (!coreGetPerms_().some(p => p.module === "work")) {
      WORK_SEED.access.forEach(a => addPerm(a[0], "", a[1]));
      WORK_SEED.access.forEach(a => addPerm(a[0], "time", "No Access"));   // comp / OT: Chris only for now
   }
   CORE_GRID = {}; coreCacheClear_(); MOD_SS = {}; MOD_ROWS = {}; CORE_PERMS = null;
   const def = workDef_();
   modBuildTabs_(def);
   // Dropdown values and starting companies: only the ones that aren't there yet (safe to run again).
   const haveList = modRows_(def, "lists", true).map(r => r["List"] + "|" + String(r["Value"]).toLowerCase());
   const lists = [];
   Object.keys(WORK_SEED.lists).forEach(l => WORK_SEED.lists[l].forEach((v, i) => { if (haveList.indexOf(l + "|" + v.toLowerCase()) === -1) lists.push({ "List": l, "Value": v, "Sort": l === "Application Status" ? i + 1 : "" }); }));
   if (lists.length) modBulkInsert_(def, "lists", lists, owner);
   out.push("List values added: " + lists.length);
   const haveCo = modRows_(def, "companies", true).map(r => String(r["Name"]).trim().toLowerCase());
   const cos = WORK_SEED.companies.filter(c => haveCo.indexOf(c[0].toLowerCase()) === -1).map(c => ({ "Name": c[0], "Industry": c[1], "Address": c[2], "Website": c[3], "Shared": true }));
   if (cos.length) modBulkInsert_(def, "companies", cos, owner);
   out.push("Companies added: " + cos.length);
   out.push("Time sheet categories: " + modSeed_(def, "categories", WORK_SEED.categories.map(c => ({ "Category": c[0], "Account": c[1] })), owner));
   out.push("Profiles: " + modSeed_(def, "profiles", [{ "Person": "USR-1", "Employer": "Cajon Valley Union School District", "Form": "B-2CL", "Form Title": "Classified Employee Time Sheet", "Position Title": "Systems Analysts / Programmer" }], owner));
   // One-time moves from the older layout (dates on applications, log not on jobs): done once, so
   // jobs added later to an older application don't pick up its old details.
   const props = PropertiesService.getScriptProperties();
   if (props.getProperty("WORK_JOBS_MOVED") !== "1") {
      out.push("Jobs given their application's date: " + workMoveDatesToJobs_(owner));
      out.push("Log entries linked to their job: " + workCommsToJobs_(owner));
      props.setProperty("WORK_JOBS_MOVED", "1");
   }
   if (workTasksOn_()) {
      const td = tasksDef_();
      if (!modListValues_(td, "Category").some(v => v.value === "Work")) { modBulkInsert_(td, "lists", [{ "List": "Category", "Value": "Work", "Sort": "" }], owner); out.push("Tasks category added: Work"); }
   }
   coreFlushLog_();
   const ss = modSs_("work");
   const blank = ss.getSheetByName("Sheet1");
   if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
   Object.keys(WORK_FOLDERS).forEach(k => DriveApp.getFolderById(WORK_FOLDERS[k].id).getName());
   SpreadsheetApp.flush();
   console.log("Work setup done | " + out.join(" | "));
   return out.join(" | ");
}

// ------------------------------------------------------------
// Import comp / OT time from the old "Comp and OT Tracker" sheet (Entry tab), as Chris (USR-1).
// workImportCompPreview() only checks and reports; workImportComp() adds the entries.
// Rows already in the app (same date, start, end and activity) are skipped, so it's safe to run
// again. Hours and comp hours are worked out the app's way and checked against the old sheet's
// Hours and Total Hours columns and its Summary tab; any difference stops the import.
// ------------------------------------------------------------
const WORK_COMP_SOURCE = "1thmbEzUC9q2Kp6Sbn1OQDRpVOA1ECSfpP0sgtj6LXzI";
function workImportCompPreview() { return workImportComp_(true); }
function workImportComp() { return workImportComp_(false); }
function workImportComp_(dryRun) {
   CORE_GRID = {}; coreCacheClear_(); MOD_ROWS = {};
   const def = workDef_();
   const owner = coreGetUsers_(true).find(u => u.id === "USR-1");
   if (!owner) throw new Error("USR-1 isn't on the Users tab.");
   const src = SpreadsheetApp.openById(WORK_COMP_SOURCE);
   const stz = src.getSpreadsheetTimeZone();
   const norm = x => String(x || "").replace(/\s+/g, " ").trim().toLowerCase();
   const bool = v => v === true || String(v).trim().toUpperCase() === "TRUE";
   const isDate = v => Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v.getTime());
   const dayOf = v => isDate(v) ? Utilities.formatDate(v, stz, "yyyy-MM-dd") :
      (m => m ? m[3] + "-" + ("0" + m[1]).slice(-2) + "-" + ("0" + m[2]).slice(-2) : "")(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v || "").trim()));
   const timeOf = v => {
      if (isDate(v)) return Utilities.formatDate(v, stz, "HH:mm");
      const m = /^(\d{1,2}):(\d{2})\s*([AP]M)?$/i.exec(String(v || "").trim());
      if (!m) return "";
      let h = +m[1]; if (m[3]) { const pm = m[3].toUpperCase() === "PM"; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
      return ("0" + h).slice(-2) + ":" + m[2];
   };
   // Time sheet categories: same description (the app's copy fixed a spelling, so the start is enough).
   const cats = modRows_(def, "categories", true);
   const catFor = name => {
      const n = norm(name); if (!n) return null;
      return cats.find(c => norm(c["Category"]) === n) || cats.find(c => norm(c["Category"]).slice(0, 25) === n.slice(0, 25)) || null;
   };
   const have = {};
   modRows_(def, "entries", true).filter(r => r["Person"] === owner.id)
      .forEach(r => have[[workIso_(r["Date"]), r["Start Time"], r["End Time"], norm(r["Activity"])].join("|")] = true);

   const v = src.getSheetByName("Entry").getDataRange().getValues();
   const h = v[0].map(x => norm(x));
   const col = n => { const i = h.indexOf(norm(n)); if (i === -1) throw new Error("The Entry tab has no " + n + " column."); return i; };
   const C = { date: col("Date"), start: col("Start Time"), end: col("End Time"), act: col("Activity"), ot: col("OT Rate"), use: col("Comp Use"),
               ts: col("Time Sheet"), cat: col("Timesheet Category"), hours: col("Hours"), total: col("Total Hours") };
   const rows = [], problems = [];
   let skipped = 0, earned = 0, used = 0, tsHours = 0;
   v.slice(1).forEach((r, i) => {
      const line = i + 2, day = dayOf(r[C.date]), act = String(r[C.act] || "").trim();
      if (!day && !act && r[C.start] === "") return;   // blank row
      const start = timeOf(r[C.start]), end = timeOf(r[C.end]);
      if (!day || !start || !end || !act) { problems.push("Row " + line + ": missing the date, start, end or activity"); return; }
      const rec = { "Person": owner.id, "Date": coreDate_(day), "Start Time": start, "End Time": end, "Activity": act,
                    "OT Rate": bool(r[C.ot]), "Comp Use": bool(r[C.use]), "Time Sheet": bool(r[C.ts]), "Category ID": "", "Notes": "" };
      if (rec["Comp Use"] && (rec["OT Rate"] || rec["Time Sheet"])) problems.push("Row " + line + ": comp used can't also be OT or time sheet");
      const catName = String(r[C.cat] || "").trim();
      if (catName) { const c = catFor(catName); if (!c) problems.push("Row " + line + ": no time sheet category like " + catName); else rec["Category ID"] = c["Category ID"]; }
      if (rec["Time Sheet"] && !rec["Category ID"]) problems.push("Row " + line + ": time sheet time with no category");
      rec["Hours"] = workHours_(start, end);
      rec["Comp Hours"] = workComp_(rec, rec["Hours"]);
      const oldH = workRound_(r[C.hours]), oldT = r[C.total] === "" ? null : workRound_(r[C.total]);
      if (Math.abs(oldH - rec["Hours"]) > 0.011) problems.push("Row " + line + " (" + day + " " + act + "): " + rec["Hours"] + " hrs here, " + oldH + " in the old sheet");
      if (oldT !== null && !rec["Time Sheet"] && Math.abs(oldT - rec["Comp Hours"]) > 0.011) problems.push("Row " + line + " (" + day + " " + act + "): " + rec["Comp Hours"] + " comp hrs here, " + oldT + " in the old sheet");
      if (rec["Comp Hours"] > 0) earned += rec["Comp Hours"]; else if (rec["Comp Hours"] < 0) used += rec["Comp Hours"];
      if (rec["Time Sheet"]) tsHours += rec["Hours"];
      if (have[[day, start, end, norm(act)].join("|")]) { skipped++; return; }
      rows.push(rec);
   });
   // The old Summary tab: Accrued / Used / Available and the time sheet total.
   const sum = {};
   src.getSheetByName("Summary").getDataRange().getValues().forEach(r => { const k = norm(r[1]); if (k && typeof r[2] === "number") sum[k] = r[2]; });
   const near = (a, b) => b === undefined || Math.abs(workRound_(a) - workRound_(b)) <= 0.011;
   if (!near(earned, sum["accrued"])) problems.push("Comp earned " + workRound_(earned) + " here, " + sum["accrued"] + " on the old Summary");
   if (!near(used, sum["used"])) problems.push("Comp used " + workRound_(used) + " here, " + sum["used"] + " on the old Summary");
   if (!near(earned + used, sum["available"])) problems.push("Comp balance " + workRound_(earned + used) + " here, " + sum["available"] + " on the old Summary");
   if (!near(tsHours, sum["total"])) problems.push("Time sheet hours " + workRound_(tsHours) + " here, " + sum["total"] + " on the old Summary");

   const report = (dryRun ? "PREVIEW (nothing added): " : "") + rows.length + " entries to add, " + skipped + " already here | comp earned " + workRound_(earned) +
      ", used " + workRound_(used) + ", balance " + workRound_(earned + used) + " | time sheet " + workRound_(tsHours) + " hrs | old Summary: " + JSON.stringify(sum);
   if (problems.length) { console.log(report + "\nNOT imported. Problems:\n" + problems.join("\n")); throw new Error("Nothing imported. " + problems.length + " problem(s):\n" + problems.join("\n")); }
   if (dryRun) { console.log(report); return report; }
   const lock = LockService.getScriptLock();
   lock.waitLock(20000);
   try {
      const ids = modBulkInsert_(def, "entries", rows, owner);
      coreLog_(owner, "work", "Import", "Time Entries", ids.length + " entries", "From the Comp and OT Tracker: " + report, true);
      coreFlushLog_();
      SpreadsheetApp.flush();
      console.log("Imported | " + report);
      return report;
   } finally { lock.releaseLock(); }
}
