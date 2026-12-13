/* Ayers Household - Work screens
 * Work home (tiles for each area the person can see), the comp / OT tracker (time entries,
 * comp balance by July–June fiscal year, the printable monthly B-2CL time sheet), work receipts
 * (receipt + line items in one form, the yearly per-person report), and job applications
 * (status chips, follow-ups, companies and contacts, jobs, the communication log and files).
 * Data comes from work.load; simple adds and edits use the shared module engine (modules.js).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, $$, toast, ICONS, svg, section, plural } = C;

  const wk = { data: null, loading: false, error: "", appFilter: "All", company: "", showInactive: false, openOff: "" };
  const IC = {
    bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    receipt: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    brief: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>'),
    sheet: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
    chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    building: svg('<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>'),
    chat: svg('<path d="M4 5h16v11H8l-4 4z"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>')
  };

  const D = () => wk.data;
  const rows = t => (D() && D()[t]) || [];
  const byId = (t, id) => { const s = ctx.schema(t); return s ? rows(t).find(r => r[s.id] === id) || null : null; };
  const see = a => M.can(ctx, a, "view");
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);
  const day = s => s ? M.fmtDay(s, { weekday: undefined, year: "numeric" }) : "";
  const short = s => s ? M.fmtDay(s, { weekday: undefined }) : "";
  const today = () => D().today;
  const me = () => C.state.me.id;
  const uname = id => M.userName(ctx, id);
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const hrs = n => { const v = r2(n); return (v === Math.round(v) ? String(v) : v.toFixed(2).replace(/0$/, "")) + " h"; };
  const listVals = name => rows("lists").filter(l => l["List"] === name && l["Active"] !== false)
    .sort((a, b) => (Number(a["Sort"]) || 999) - (Number(b["Sort"]) || 999) || a["Value"].localeCompare(b["Value"])).map(l => l["Value"]);
  const company = id => byId("companies", id);
  const companyName = id => (company(id) || {})["Name"] || "";
  const fyOf = iso => { const y = +String(iso).slice(0, 4), m = +String(iso).slice(5, 7); return m >= 7 ? y : y - 1; };
  const fyLabel = y => "FY " + y + "–" + String(y + 1).slice(2);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const tileBtn = (attrs, icon, label, info) => '<a class="home-link" ' + attrs + '><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
    (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';
  const linkRow = (href, icon, title, sub, right) => '<a class="list-item" href="' + href + '"><span class="thumb">' + icon + '</span><div class="body"><div class="title">' + esc(title) + '</div>' +
    (sub ? '<div class="sub">' + esc(sub) + '</div>' : "") + '</div>' + (right || '<span class="thumb">' + ICONS.next + '</span>') + '</a>';
  const empty = msg => '<div class="card"><div class="empty">' + esc(msg) + '</div></div>';
  const linkify = url => /^https?:\/\//i.test(String(url || "")) ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(String(url).replace(/^https?:\/\/(www\.)?/i, "").slice(0, 48)) + '</a>' : esc(url || "");

  async function load() {
    wk.loading = true; wk.error = "";
    try { wk.data = await C.api("work.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { wk.loading = false; C.handleError(err); return; }
      wk.error = err.message;
    } finally { wk.loading = false; }
    if (C.parseRoute().name === "work") C.render();
  }

  const ctx = {
    key: "work",
    data: () => wk.data,
    applyData: d => { wk.data = d; },
    schema: t => wk.data.schema[t],
    rows: t => rows(t),
    defaults: t => t === "contacts" && wk.company ? { "Company ID": wk.company } : {},
    refLabel: (t, r) => {
      switch (t) {
        case "categories": return r["Category"];
        case "companies": return r["Name"];
        case "contacts": return r["Name"] + (r["Title"] ? " · " + r["Title"] : "");
        case "applications": return companyName(r["Company ID"]);
        case "receipts": return [r["Store"], day(r["Date"])].filter(Boolean).join(" · ");
        case "lists": return r["Value"];
        default: return r[ctx.schema(t).fields[0].name] || "";
      }
    },
    title: (t, r) => {
      switch (t) {
        case "entries": return (r["Activity"] || "Time entry") + " · " + short(r["Date"]);
        case "profiles": return "Time sheet details";
        case "jobs": return r["Job Title"];
        case "comms": return [r["Type"], r["Direction"]].filter(Boolean).join(" · ") + " · " + short(r["When"]);
        default: return ctx.refLabel(t, r);
      }
    },
    singular: t => ({ entries: "time entry", categories: "time sheet category", profiles: "time sheet details", receipts: "receipt", companies: "company", contacts: "contact", applications: "application", jobs: "job", comms: "log entry", lists: "list value" }[t] || "entry"),
    hideField: (t, name, values, row) => {
      if ((t === "entries" || t === "applications") && name === "Person") return !D().seesAll[t === "entries" ? "time" : "applications"];
      if ((t === "applications" || t === "comms") && name === "Follow Up Done") return !row;
      return false;
    },
    formOpts: t => ({ jobs: { hide: ["Application ID"] }, comms: { hide: ["Application ID", "Job ID"] }, contacts: {} }[t] || {}),
    onFormReady: (t, form, row) => {
      if (t === "entries") wireEntryForm(form);
      if (t === "comms") {
        // Contacts: only the application's company.
        const appId = (form.querySelector('[name="Application ID"]') || {}).value;
        const a = byId("applications", appId), sel = form.querySelector('select[name="Contact ID"]');
        if (a && sel) $$("option", sel).forEach(o => { if (o.value && o.value !== "__new__") { const c = byId("contacts", o.value); if (c && c["Company ID"] !== a["Company ID"]) o.remove(); } });
        if (a) wk.company = a["Company ID"];
      }
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "work", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { wk.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) wk.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load()
  };

  // ==================================================================
  // COMP / OT
  // ==================================================================
  const tmHours = (s, e) => {
    const m = x => { const a = /^(\d{1,2}):(\d{2})/.exec(String(x || "")); return a ? (+a[1]) * 60 + (+a[2]) : null; };
    const a = m(s), b = m(e); if (a === null || b === null) return null;
    let d = b - a; if (d < 0) d += 1440; return r2(d / 60);
  };
  const entryKind = r => r["Comp Use"] === true ? "Comp used" : r["Time Sheet"] === true ? "Time sheet" : r["OT Rate"] === true ? "OT 1.5×" : "Comp earned";
  function wireEntryForm(form) {
    const q = n => form.querySelector('[name="' + n + '"]');
    const box = document.createElement("div");
    box.className = "hint wk-calc";
    const end = q("End Time"); if (end) end.closest(".field").after(box);
    const catField = (q("Category ID") || {}).closest ? q("Category ID").closest(".field") : null;
    const upd = () => {
      const h = tmHours((q("Start Time") || {}).value, (q("End Time") || {}).value);
      const use = q("Comp Use") && q("Comp Use").checked, ts = q("Time Sheet") && q("Time Sheet").checked, ot = q("OT Rate") && q("OT Rate").checked;
      [q("OT Rate"), q("Time Sheet")].forEach(c => { if (c) c.disabled = use; });
      if (q("Comp Use")) q("Comp Use").disabled = ts || ot;
      if (catField) catField.hidden = !ts;
      box.textContent = h === null ? "" : hrs(h) + " · " + (use ? "uses " + hrs(h) + " of comp" : ts ? "paid on the time sheet (no comp)" : "earns " + hrs(ot ? h * 1.5 : h) + " comp");
    };
    form.addEventListener("input", upd); form.addEventListener("change", upd); upd();
  }
  function compSums(list) {
    const earned = r2(list.filter(r => Number(r["Comp Hours"]) > 0).reduce((s, r) => s + Number(r["Comp Hours"]), 0));
    const used = r2(-list.filter(r => Number(r["Comp Hours"]) < 0).reduce((s, r) => s + Number(r["Comp Hours"]), 0));
    const sheet = r2(list.filter(r => r["Time Sheet"] === true).reduce((s, r) => s + (Number(r["Hours"]) || 0), 0));
    return { earned: earned, used: used, balance: r2(earned - used), sheet: sheet };
  }
  const people = (list, field) => { const ids = []; list.forEach(r => { if (r[field] && ids.indexOf(r[field]) === -1) ids.push(r[field]); }); return ids; };
  function personPicker(ids, on, base) {
    if (ids.length < 2) return "";
    return '<div class="segmented">' + ids.map(id => '<button class="' + (id === on ? "on" : "") + '" data-wk="go" data-to="' + esc(base + encodeURIComponent(id)) + '">' + esc(uname(id)) + '</button>').join("") + '</div>';
  }

  function viewTime(fyArg, personArg) {
    const all = rows("entries");
    const ids = people(all, "Person"); if (ids.indexOf(me()) === -1) ids.unshift(me());
    const person = personArg && ids.indexOf(personArg) !== -1 ? personArg : me();
    const mine = all.filter(r => r["Person"] === person);
    const fys = []; mine.forEach(r => { const y = fyOf(r["Date"]); if (fys.indexOf(y) === -1) fys.push(y); });
    const cur = fyOf(today()); if (fys.indexOf(cur) === -1) fys.push(cur);
    fys.sort((a, b) => b - a);
    const fy = fyArg && !isNaN(+fyArg) ? +fyArg : cur;
    const inFy = mine.filter(r => fyOf(r["Date"]) === fy).sort((a, b) => String(b["Date"] + b["Start Time"]).localeCompare(String(a["Date"] + a["Start Time"])));
    const life = compSums(mine), yr = compSums(inFy);
    const stat = (n, l) => '<div class="wk-stat"><div class="wk-num">' + esc(n) + '</div><div class="wk-lab">' + esc(l) + '</div></div>';
    const base = "#/work/time/";
    const head = personPicker(D().seesAll.time ? ids : [], person, base + fy + "/") +
      '<div class="card wk-stats">' + stat(hrs(life.balance), "Comp available") + stat(hrs(yr.earned), "Earned " + fyLabel(fy)) + stat(hrs(yr.used), "Used " + fyLabel(fy)) + stat(hrs(yr.sheet), "Time sheet " + fyLabel(fy)) + '</div>' +
      '<div class="segmented">' + fys.map(y => '<button class="' + (y === fy ? "on" : "") + '" data-wk="go" data-to="' + base + y + (person !== me() ? "/" + encodeURIComponent(person) : "") + '">' + fyLabel(y) + '</button>').join("") + '</div>';
    // Grouped by month, newest first.
    const groups = {};
    inFy.forEach(r => { const k = String(r["Date"]).slice(0, 7); (groups[k] = groups[k] || []).push(r); });
    const body = Object.keys(groups).sort().reverse().map(k => {
      const list = groups[k], s = compSums(list), y = +k.slice(0, 4), m = +k.slice(5, 7);
      const tsLink = list.some(r => r["Time Sheet"] === true) ? '<a class="link-btn" href="#/work/timesheet/' + k + (person !== me() ? "/" + encodeURIComponent(person) : "") + '">Time sheet</a>' : "";
      return section(MONTHS_LONG[m - 1] + " " + y, '<div class="card list">' + list.map(r => {
        const ch = Number(r["Comp Hours"]) || 0;
        return '<div class="list-item" role="button" tabindex="0" data-mod-edit="entries" data-id="' + esc(r["Entry ID"]) + '"><div class="body"><div class="title">' + esc(r["Activity"]) + '</div>' +
          '<div class="sub">' + esc([short(r["Date"]), M.fmtTime("T" + r["Start Time"]) + "–" + M.fmtTime("T" + r["End Time"]), hrs(r["Hours"]), entryKind(r)].join(" · ")) + '</div></div>' +
          '<div class="wk-ch ' + (ch < 0 ? "neg" : ch > 0 ? "pos" : "") + '">' + (ch ? (ch > 0 ? "+" : "") + hrs(ch) : r["Time Sheet"] === true ? "TS" : "") + '</div></div>';
      }).join("") + '</div><p class="hint wk-msum">' + esc("Comp +" + hrs(s.earned) + " / −" + hrs(s.used) + (s.sheet ? " · time sheet " + hrs(s.sheet) : "")) + '</p>', tsLink);
    }).join("") || empty("No time entries in " + fyLabel(fy) + ".");
    const add = can("entries", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-wk="add-entry">' + ICONS.plus + 'Time entry</button>' +
      '<a class="btn" href="#/work/timesheet/' + today().slice(0, 7) + (person !== me() ? "/" + encodeURIComponent(person) : "") + '">' + IC.sheet + ' Time sheet</a></div>' : "";
    const links = '<div class="card list">' + linkRow("#/work/categories", IC.tag, "Time sheet categories", "Descriptions and account numbers") +
      linkRow("#/work/profile" + (person !== me() ? "/" + encodeURIComponent(person) : ""), IC.sheet, "Time sheet details", "Employer, position title, employee ID, legal name") + '</div>';
    return { title: "Comp / OT", back: true, html: add + head + body + section("Settings", links) };
  }

  // The monthly time sheet, laid out exactly like the paper B-2CL form (and the old sheet's print):
  // four blocks of days 1–31, each with its position title, account # and description, blank blocks
  // included, then the privacy notice, signature lines and the payroll-only strip. Categories that
  // share an account number go in one block (descriptions joined with "; "). More than four
  // accounts in a month: another page.
  function viewTimesheet(month, personArg) {
    const person = personArg || me();
    if (!/^\d{4}-\d{2}$/.test(month || "")) month = today().slice(0, 7);
    const y = +month.slice(0, 4), m = +month.slice(5, 7);
    const list = rows("entries").filter(r => r["Person"] === person && r["Time Sheet"] === true && String(r["Date"]).slice(0, 7) === month);
    const prof = rows("profiles").find(p => p["Person"] === person) || {};
    const catOrder = {}; rows("categories").forEach((c, i) => catOrder[c["Category ID"]] = i);
    const groups = {};
    list.forEach(r => {
      const c = byId("categories", r["Category ID"]) || {};
      const acct = String(c["Account"] || "").trim();
      const k = acct ? "a|" + acct : "c|" + (r["Category ID"] || "");
      const G = groups[k] = groups[k] || { acct: acct, cats: {}, cells: Array(32).fill(0), total: 0, order: 1e9 };
      G.cats[r["Category ID"] || ""] = c["Category"] || "";
      G.order = Math.min(G.order, catOrder[r["Category ID"]] !== undefined ? catOrder[r["Category ID"]] : 1e8);
      const d = +String(r["Date"]).slice(8, 10), h = Number(r["Hours"]) || 0;
      G.cells[d] = r2(G.cells[d] + h); G.total = r2(G.total + h);
    });
    const blocks = Object.keys(groups).map(k => groups[k]).sort((a, b) => a.order - b.order).map(G => ({
      acct: G.acct, cells: G.cells, total: G.total, pos: prof["Position Title"] || "",
      desc: Object.keys(G.cats).sort((a, b) => (catOrder[a] || 0) - (catOrder[b] || 0)).map(id => G.cats[id]).filter(Boolean).join("; ")
    }));
    while (blocks.length === 0 || blocks.length % 4) blocks.push({ acct: "", cells: Array(32).fill(0), total: 0, pos: "", desc: "" });
    const num = v => v ? String(v) : "";
    const days = Array.from({ length: 31 }, (_, i) => i + 1);
    const block = b => '<tbody class="b2-block">' +
      '<tr class="b2-days">' + days.map(d => '<td' + (d === 17 ? ' class="b2-mid"' : "") + '>' + d + '</td>').join("") + '<td class="b2-tot"><b>Total</b></td></tr>' +
      '<tr class="b2-vals">' + days.map(d => '<td' + (d === 17 ? ' class="b2-mid"' : "") + '>' + num(b.cells[d]) + '</td>').join("") + '<td class="b2-tot"><b>' + num(b.total) + (b.total ? "" : "0") + '</b></td></tr>' +
      '<tr class="b2-pos"><td colspan="17" class="b2-mid"><span class="b2-lbl">Position Title:</span><b>' + esc(b.pos) + '</b></td>' +
        '<td colspan="15" rowspan="2" class="b2-acct"><span class="b2-lbl b2-albl">Acct #:</span><b>' + esc(b.acct) + '</b></td></tr>' +
      '<tr class="b2-desc"><td colspan="17" class="b2-mid"><span class="b2-lbl b2-small">Description/Notes:</span><b>' + esc(b.desc) + '</b></td></tr></tbody>';
    // Employee ID printed like the old sheet: 6 digits as 123-456.
    const empId = v => { const d = String(v || "").trim(); return /^\d{6}$/.test(d) ? d.slice(0, 3) + "-" + d.slice(3) : d; };
    const line = (v, cls) => '<span class="b2-line' + (cls ? " " + cls : "") + '">' + esc(v || "") + '</span>';
    const page = chunk => '<div class="b2">' +
      '<div class="b2-h1"><span></span><span class="b2-c">' + esc(String(prof["Employer"] || "").toUpperCase()) + '</span><span class="b2-r">' + esc(prof["Form"] || "") + '</span></div>' +
      '<div class="b2-h2"><span class="b2-my"><b>Month</b>' + line(MONTHS_LONG[m - 1].toUpperCase(), "b2-mo") + '<b>Year</b>' + line(String(y), "b2-yr") + '</span>' +
        '<span class="b2-c"><b>' + esc(String(prof["Form Title"] || "").toUpperCase()) + '</b></span><span class="b2-r">' + esc(prof["Form Revision"] || "Rev 6/06, PAYROLL") + '</span></div>' +
      '<div class="b2-h3"><span>Month and Year must be indicated to process pay</span><span>*Additional Time is time worked in excess of regular assignment (additional, overtime, workshops, mandatory meetings) where reimbursement is req’d</span></div>' +
      '<table class="b2-grid"><colgroup>' + days.map(() => '<col class="b2-dc">').join("") + '<col class="b2-tc"></colgroup>' + chunk.map(block).join("") + '</table>' +
      '<p class="b2-privacy">The Federal Privacy Act of 1974 requires that you be notified that disclosure of your Social Security number is mandatory pursuany to the authority of the Cajon Valley Union School District under Article IX, Sec 9 of the California constitution. This record-keeping system was established prior to January 1, 1975. The Social Security number is used to verify your identity. The District will not disclose a recipient’s Social Security number without the consent of the recipient, except as mandated by law.</p>' +
      '<div class="b2-sign">' +
        '<div class="b2-row"><span class="b2-sl">Employee Signature</span>' + line("") + '</div><div class="b2-row"><span class="b2-sr">Employee ID</span>' + line(empId(prof["Employee Number"])) + '</div>' +
        '<div class="b2-row"><span class="b2-sl">Supervisor Approval</span>' + line("") + '</div><div class="b2-row"><span class="b2-sr">First Name</span>' + line(prof["First Name"], "b2-fn") + '<span class="b2-ln">Last Name</span>' + line(prof["Last Name"]) + '</div>' +
        '<div class="b2-row"><span class="b2-sl">School/Department</span>' + line(prof["School/Department"]) + '</div><div class="b2-row b2-ink"><b>Please PRINT legal name. Must be completed in ink, no white out allowed.</b></div>' +
      '</div>' +
      '<div class="b2-payroll"><b>DO NOT WRITE BELOW - PAYROLL USE ONLY</b></div><div class="b2-hash"><span>#</span></div></div>';
    const pages = []; for (let i = 0; i < blocks.length; i += 4) pages.push(page(blocks.slice(i, i + 4)));
    const prevM = m === 1 ? (y - 1) + "-12" : y + "-" + String(m - 1).padStart(2, "0"), nextM = m === 12 ? (y + 1) + "-01" : y + "-" + String(m + 1).padStart(2, "0");
    const suffix = person !== me() ? "/" + encodeURIComponent(person) : "";
    const nav = '<div class="actions wk-noprint" style="margin:0 0 8px"><a class="btn" href="#/work/timesheet/' + prevM + suffix + '">‹ ' + MONTHS[(m + 10) % 12] + '</a>' +
      '<a class="btn" href="#/work/timesheet/' + nextM + suffix + '">' + MONTHS[m % 12] + ' ›</a><button class="btn primary" data-wk="print">Print</button></div>';
    const missing = !prof["Position Title"] || !prof["Employee Number"] || !prof["First Name"] || !prof["Last Name"] ? '<p class="hint wk-noprint">Fill in your position title, employee ID, legal first and last name and school / department on <a href="#/work/profile' + suffix + '">Time sheet details</a>.</p>' : "";
    // Printed on letter paper, portrait, like the original.
    const pageCss = '<style>@media print { @page { size: letter portrait; margin: 0.35in; } }</style>';
    return { title: "Time sheet · " + MONTHS[m - 1] + " " + y, back: true, html: pageCss + nav + missing + '<div class="wk-print wk-ts"><div class="b2-wrap">' + pages.join('<div class="b2-break"></div>') + '</div></div>' };
  }

  function viewProfile(personArg) {
    const person = personArg || me();
    const p = rows("profiles").find(x => x["Person"] === person);
    const f = n => M.shownValue(ctx, ctx.schema("profiles").fields.find(x => x.name === n), p ? p[n] : "");
    const html = (p ? kv([["Person", uname(person)], ["Employer", f("Employer")], ["Form", f("Form")], ["Form title", f("Form Title")], ["Position title", f("Position Title")], ["Employee ID", f("Employee Number")], ["Form revision", f("Form Revision")],
      ["Legal name", [f("First Name"), f("Last Name")].filter(Boolean).join(" ")], ["School / department", f("School/Department")]]) : empty("No time sheet details yet.")) +
      '<div class="actions">' + (p ? (can("profiles", "edit", p) ? '<button class="btn" data-mod-edit="profiles" data-id="' + esc(p["Profile ID"]) + '">Edit</button>' : "") :
        (can("profiles", "add") ? '<button class="btn primary" data-wk="add-profile" data-id="' + esc(person) + '">Add details</button>' : "")) + '</div>';
    return { title: "Time sheet details", back: true, html: html };
  }

  // ==================================================================
  // RECEIPTS
  // ==================================================================
  const linesOf = id => rows("lines").filter(l => l["Receipt ID"] === id).sort((a, b) => (Number(a["Sort"]) || 0) - (Number(b["Sort"]) || 0));
  // Each item line with its share of the receipt's tax and shipping.
  function allocated(r) {
    const ls = linesOf(r["Receipt ID"]), items = ls.filter(l => l["Kind"] === "Item");
    const sub = items.reduce((s, l) => s + (Number(l["Amount"]) || 0), 0);
    const extra = (Number(r["Tax"]) || 0) + (Number(r["Shipping"]) || 0);
    return items.map(l => Object.assign({}, l, { share: sub ? r2((Number(l["Amount"]) || 0) + (Number(l["Amount"]) || 0) / sub * extra) : r2(l["Amount"]) }));
  }

  function lineHtml(l, assigned) {
    const kind = l["Kind"] || "Item";
    const opt = (vals, v) => '<option value=""></option>' + (v && vals.indexOf(v) === -1 ? '<option selected>' + esc(v) + '</option>' : "") + vals.map(x => '<option' + (x === v ? " selected" : "") + '>' + esc(x) + '</option>').join("");
    const users = D().users || [];
    const who = l["Assigned To"] || assigned || "";
    const addCat = M.addNew(ctx, { list: "Expense Category" }), addRat = M.addNew(ctx, { list: "Rationale" });
    if (kind !== "Item") return '<div class="wk-line wk-line-x" data-line data-kind="' + esc(kind) + '" data-id="' + esc(l["Line ID"] || "") + '">' +
      '<div class="wk-lx-l">' + esc(kind) + '</div><div class="money-wrap suffix-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" data-l="Price" value="' + esc(l["Price"] === undefined ? "" : l["Price"]) + '" aria-label="' + esc(kind) + '"></div>' +
      '<button type="button" class="icon-btn" data-wk-rm aria-label="Remove">' + ICONS.close + '</button></div>';
    return '<div class="wk-line" data-line data-kind="Item" data-id="' + esc(l["Line ID"] || "") + '"' + (l["Assigned To"] && l["Assigned To"] !== assigned ? ' data-touched="1"' : "") + '>' +
      '<input type="text" class="wk-l-item" data-l="Item" placeholder="Item" value="' + esc(l["Item"] || "") + '" aria-label="Item">' +
      '<input type="number" class="wk-l-qty" data-l="Quantity" step="any" inputmode="decimal" placeholder="Qty" value="' + esc(l["Quantity"] === undefined ? "" : l["Quantity"]) + '" aria-label="Quantity">' +
      '<div class="wk-l-price money-wrap suffix-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" data-l="Price" placeholder="Price" value="' + esc(l["Price"] === undefined ? "" : l["Price"]) + '" aria-label="Price each"></div>' +
      '<button type="button" class="icon-btn wk-l-rm" data-wk-rm aria-label="Remove line">' + ICONS.close + '</button>' +
      '<select data-l="Category" class="wk-l-cat" aria-label="Category"' + addCat.attrs + '>' + opt(listVals("Expense Category"), l["Category"] || "").replace('<option value=""></option>', '<option value="">Category</option>') + addCat.opt + '</select>' +
      '<select data-l="Rationale" class="wk-l-rat" aria-label="Rationale"' + addRat.attrs + '>' + opt(listVals("Rationale"), l["Rationale"] || "").replace('<option value=""></option>', '<option value="">Rationale (optional)</option>') + addRat.opt + '</select>' +
      '<select data-l="Assigned To" class="wk-l-who" aria-label="Assigned to">' + users.map(u => '<option value="' + esc(u.id) + '"' + (u.id === who ? " selected" : "") + '>' + esc(u.name) + '</option>').join("") + '</select>' +
      '<label class="check wk-l-inv"><input type="checkbox" data-l="Add To Inventory"' + (l["Add To Inventory"] === true ? " checked" : "") + '> Inventory</label></div>';
  }

  function receiptForm(id) {
    const t = ctx.schema("receipts");
    const row = id ? byId("receipts", id) : null;
    const editable = row ? can("receipts", "edit", row) : can("receipts", "add");
    const values = Object.assign({ "Date": M.isoDay(new Date()), "Paid By": me(), "Assigned To": me() }, row || {});
    const fld = n => t.fields.find(f => f.name === n);
    const cards = D().cards || [];
    const cardHtml = cards.length ? '<div class="field"><label for="wk_card">Payment card</label><select id="wk_card" name="Card"><option value=""></option>' +
      (values["Card"] && !cards.some(c => c.label === values["Card"]) ? '<option selected>' + esc(values["Card"]) + '</option>' : "") +
      cards.map(c => '<option' + (c.label === values["Card"] ? " selected" : "") + '>' + esc(c.label) + '</option>').join("") + '</select></div>' : M.fieldHtml(ctx, "receipts", fld("Card"), values["Card"], {});
    const ls = row ? linesOf(id) : [];
    const startLines = ls.length ? ls : [{ "Kind": "Item", "Assigned To": values["Assigned To"] }];
    const body = (row ? '<div class="meta rec-meta">' + esc(row["Receipt ID"]) + '</div>' : "") +
      ["Date", "Store", "Paid By", "Assigned To"].map(n => M.fieldHtml(ctx, "receipts", fld(n), values[n], {})).join("") + cardHtml +
      '<div class="field"><label>Items</label><div class="wk-lines">' + startLines.map(l => lineHtml(l, values["Assigned To"])).join("") + '</div>' +
      '<div class="actions wk-line-add"><button type="button" class="btn" data-wk-addl="Item">' + ICONS.plus + 'Item</button><button type="button" class="btn" data-wk-addl="Tax">+ Tax</button><button type="button" class="btn" data-wk-addl="Shipping">+ Shipping</button></div>' +
      '<div class="wk-totals"></div></div>' +
      M.fieldHtml(ctx, "receipts", fld("Receipt"), values["Receipt"], {}) + M.fieldHtml(ctx, "receipts", fld("Notes"), values["Notes"], {}) +
      (row && can("receipts", "delete", row) ? '<div class="danger-zone"><button type="button" class="btn danger" data-wk-del>Delete receipt</button></div>' : "");
    let formEl;
    C.openSheet({
      title: row ? "Edit receipt" : "Add receipt", body: body, submitLabel: row ? "Save" : "Add", noSubmit: !editable,
      onReady: (form, close) => {
        formEl = form;
        if (!editable) $$("input, select, textarea, button[data-wk-addl], button[data-wk-rm]", form).forEach(el => el.disabled = true);
        M.wireAddNew(ctx, "receipts", form);
        M.wireFiles(ctx, form, row ? { table: "receipts", id: id, close: close } : null, "receipts");
        const box = $(".wk-lines", form), tot = $(".wk-totals", form);
        const assignSel = form.querySelector('select[name="Assigned To"]');
        let lastAssign = assignSel ? assignSel.value : "";
        const totals = () => {
          let sub = 0, tax = 0, ship = 0;
          $$("[data-line]", box).forEach(el => {
            const p = Number((el.querySelector('[data-l="Price"]') || {}).value) || 0;
            if (el.dataset.kind === "Item") { const q = el.querySelector('[data-l="Quantity"]').value; sub += p * (q === "" ? 1 : Number(q) || 0); }
            else if (el.dataset.kind === "Tax") tax += p; else ship += p;
          });
          tot.innerHTML = '<span>Subtotal ' + esc(M.money(r2(sub))) + '</span>' + (tax ? '<span>Tax ' + esc(M.money(r2(tax))) + '</span>' : "") + (ship ? '<span>Shipping ' + esc(M.money(r2(ship))) + '</span>' : "") + '<b>Total ' + esc(M.money(r2(sub + tax + ship))) + '</b>';
        };
        form.addEventListener("input", totals);
        box.addEventListener("change", e => { if (e.target.matches('[data-l="Assigned To"]')) e.target.closest("[data-line]").dataset.touched = "1"; });
        if (assignSel) assignSel.addEventListener("change", () => {
          const v = assignSel.value;
          $$('[data-line][data-kind="Item"]', box).forEach(el => { const s = el.querySelector('[data-l="Assigned To"]'); if (!el.dataset.touched || s.value === lastAssign) { s.value = v || form.querySelector('select[name="Paid By"]').value; delete el.dataset.touched; } });
          lastAssign = v;
        });
        form.addEventListener("click", async e => {
          const add = e.target.closest("[data-wk-addl]");
          if (add) {
            const k = add.dataset.wkAddl;
            if (k !== "Item" && box.querySelector('[data-kind="' + k + '"]')) { box.querySelector('[data-kind="' + k + '"] input').focus(); return; }
            box.insertAdjacentHTML("beforeend", lineHtml({ "Kind": k }, assignSel ? assignSel.value : me()));
            const items = $$('[data-line][data-kind="Item"]', box), last = k === "Item" ? items[items.length - 1] : box.lastElementChild;
            if (k === "Item" && items.length) { box.insertBefore(last, box.querySelector('[data-kind="Tax"], [data-kind="Shipping"]')); }
            (last.querySelector("input") || {}).focus && last.querySelector("input").focus();
            totals(); return;
          }
          const rm = e.target.closest("[data-wk-rm]");
          if (rm) { rm.closest("[data-line]").remove(); totals(); return; }
          if (e.target.closest("[data-wk-del]")) {
            if (!(await M.confirmSheet({ title: "Delete receipt?", message: "Delete this receipt and its lines? An admin can bring it back.", submitLabel: "Delete", danger: true }))) return;
            try { await ctx.save("modDelete", { table: "receipts", id: id }, "Deleted"); close(); location.hash = "#/work/receipts"; } catch (err) { toast(err.message, true); }
          }
        });
        totals();
      },
      onSubmit: async v => {
        const vals = {};
        ["Date", "Store", "Paid By", "Assigned To", "Card", "Notes"].forEach(n => { if (n in v && v[n] !== "__new__") vals[n] = v[n]; });
        const lines = $$("[data-line]", formEl).map(el => {
          const o = { "Kind": el.dataset.kind };
          if (el.dataset.id) o.id = el.dataset.id;
          $$("[data-l]", el).forEach(i => { o[i.dataset.l] = i.type === "checkbox" ? i.checked : i.value; });
          return o;
        });
        const res = await ctx.save("work.saveReceipt", { receiptId: id || undefined, values: vals, lines: lines }, row ? "Receipt saved" : "Receipt added");
        if (!res) return false;
        for (const p of M.pickedFiles(formEl)) { try { await M.uploadFile(ctx, "receipts", res.id, p.field, p.file); } catch (err) { toast(err.message, true); } }
        if (!row) location.hash = "#/work/receipt/" + encodeURIComponent(res.id);
        return true;
      }
    });
  }

  function viewReceipts(yearArg) {
    const all = rows("receipts");
    const years = []; all.forEach(r => { const y = +String(r["Date"]).slice(0, 4); if (y && years.indexOf(y) === -1) years.push(y); });
    const cy = +today().slice(0, 4); if (years.indexOf(cy) === -1) years.push(cy);
    years.sort((a, b) => b - a);
    const year = yearArg && !isNaN(+yearArg) ? +yearArg : cy;
    const list = all.filter(r => String(r["Date"]).slice(0, 4) === String(year)).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])));
    const total = r2(list.reduce((s, r) => s + (Number(r["Total"]) || 0), 0));
    const html = (can("receipts", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-wk="add-receipt">' + ICONS.plus + 'Receipt</button>' +
      '<a class="btn" href="#/work/report/' + year + '">' + IC.chart + ' ' + year + ' report</a></div>' : "") +
      '<div class="segmented">' + years.map(y => '<button class="' + (y === year ? "on" : "") + '" data-wk="go" data-to="#/work/receipts/' + y + '">' + y + '</button>').join("") + '</div>' +
      section(list.length ? plural(list.length, "receipt") + " · " + M.money(total) : "Receipts", M.sortList({ key: "work:receipts", rows: list, def: "date", tie: r => r["Date"], noun: "receipt",
        empty: "No receipts in " + year + ".",
        options: [{ k: "date", label: "Date", value: r => r["Date"], dir: "desc" }, { k: "total", label: "Total", value: r => Number(r["Total"]) || 0, dir: "desc" },
          { k: "store", label: "Store", group: r => r["Store"] }, { k: "paid", label: "Paid by", group: r => uname(r["Paid By"]) },
          { k: "month", label: "Month", group: r => MONTHS_LONG[+String(r["Date"]).slice(5, 7) - 1], groupOrder: MONTHS_LONG }],
        subtotal: rs => M.money(r2(rs.reduce((x, r) => x + (Number(r["Total"]) || 0), 0))),
        rowHtml: r => {
          const ls = linesOf(r["Receipt ID"]).filter(l => l["Kind"] === "Item");
          const whos = people(ls, "Assigned To").map(uname).join(", ");
          return linkRow("#/work/receipt/" + encodeURIComponent(r["Receipt ID"]), IC.receipt, r["Store"] || "Receipt",
            [short(r["Date"]), plural(ls.length, "item"), whos].filter(Boolean).join(" · "), '<div class="vh-cost">' + esc(M.money(r["Total"])) + '</div>');
        } })) +
      section("Lists", '<div class="card list">' + linkRow("#/work/lists", IC.tag, "Dropdown lists", "Stores, expense categories, rationale…") + '</div>');
    return { title: "Work receipts", back: true, html: html };
  }

  function viewReceipt(id) {
    const r = byId("receipts", id);
    if (!r) return { title: "Receipt", back: true, html: empty("That receipt isn’t here any more.") };
    const ls = linesOf(id), alloc = allocated(r);
    const share = lid => (alloc.find(a => a["Line ID"] === lid) || {}).share;
    const items = ls.filter(l => l["Kind"] === "Item");
    const html = '<div class="card hero"><h2>' + esc(r["Store"] || "Receipt") + '</h2><div class="meta">' + esc([r["Receipt ID"], day(r["Date"]), M.money(r["Total"])].join(" · ")) + '</div>' +
      (can("receipts", "edit", r) ? '<div class="actions"><button class="btn" data-wk="edit-receipt" data-id="' + esc(id) + '">Edit</button></div>' : "") + '</div>' +
      kv([["Paid by", uname(r["Paid By"])], ["Card", r["Card"]], ["Subtotal", M.money(r["Subtotal"])], ["Tax", r["Tax"] ? M.money(r["Tax"]) : ""], ["Shipping", r["Shipping"] ? M.money(r["Shipping"]) : ""], ["Total", M.money(r["Total"])]]) +
      section("Items", '<div class="card list">' + (items.map(l => '<div class="list-item"><div class="body"><div class="title">' + esc(l["Item"]) + (Number(l["Quantity"]) > 1 ? ' <span class="vh-every">× ' + esc(l["Quantity"]) + '</span>' : "") + '</div>' +
        '<div class="sub">' + esc([l["Category"], l["Rationale"], uname(l["Assigned To"]), l["Add To Inventory"] === true ? "→ Inventory" : ""].filter(Boolean).join(" · ")) + '</div>' +
        ((r["Tax"] || r["Shipping"]) ? '<div class="sub">' + esc("With tax/shipping: " + M.money(share(l["Line ID"]))) + '</div>' : "") + '</div><div class="vh-cost">' + esc(M.money(l["Amount"])) + '</div></div>').join("") || '<div class="empty">No items.</div>') + '</div>') +
      (r["Receipt"] ? section("Receipt", '<div class="card vh-file">' + M.fileHtml(ctx, r["Receipt"], "vh-receipt") + '</div>') : "") +
      (r["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(r["Notes"]) + '</div></div>') : "");
    return { title: "Receipt", back: true, html: html };
  }

  // Yearly report for one person (calendar year): category × month, rationale, receipts.
  function viewReport(yearArg, personArg) {
    const year = yearArg && !isNaN(+yearArg) ? +yearArg : +today().slice(0, 4);
    const inYear = rows("receipts").filter(r => String(r["Date"]).slice(0, 4) === String(year));
    const lineSets = inYear.map(r => ({ r: r, lines: allocated(r) }));
    const ids = []; lineSets.forEach(x => x.lines.forEach(l => { if (l["Assigned To"] && ids.indexOf(l["Assigned To"]) === -1) ids.push(l["Assigned To"]); }));
    if (ids.indexOf(me()) === -1) ids.unshift(me());
    const person = personArg && ids.indexOf(personArg) !== -1 ? personArg : me();
    const mine = []; lineSets.forEach(x => x.lines.filter(l => l["Assigned To"] === person).forEach(l => mine.push({ r: x.r, l: l })));
    const cats = {}, rats = {}, recs = {}, monthTot = Array(12).fill(0);
    mine.forEach(({ r, l }) => {
      const m = +String(r["Date"]).slice(5, 7) - 1, c = l["Category"] || "(no category)";
      (cats[c] = cats[c] || Array(12).fill(0))[m] += l.share;
      monthTot[m] += l.share;
      const ra = l["Rationale"] || "(none given)"; rats[ra] = r2((rats[ra] || 0) + l.share);
      const k = r["Receipt ID"]; recs[k] = recs[k] || { r: r, amt: 0, n: 0 }; recs[k].amt = r2(recs[k].amt + l.share); recs[k].n++;
    });
    const grand = r2(monthTot.reduce((s, v) => s + v, 0));
    const mo = v => v ? M.money(r2(v)) : "";
    const ck = Object.keys(cats).sort();
    const grid = '<div class="fin-gridwrap"><table class="fin-grid wk-rgrid"><thead><tr><th class="fin-rh">Category</th>' + MONTHS.map(x => '<th>' + x + '</th>').join("") + '<th>Total</th></tr></thead><tbody>' +
      ck.map(c => '<tr><th class="fin-rh">' + esc(c) + '</th>' + cats[c].map(v => '<td>' + mo(v) + '</td>').join("") + '<td><b>' + mo(cats[c].reduce((s, v) => s + v, 0)) + '</b></td></tr>').join("") +
      '</tbody><tfoot><tr><th class="fin-rh">Total</th>' + monthTot.map(v => '<td>' + mo(v) + '</td>').join("") + '<td><b>' + mo(grand) + '</b></td></tr></tfoot></table></div>';
    const byCat = '<div class="card list">' + ck.map(c => { const t = r2(cats[c].reduce((s, v) => s + v, 0)); return '<div class="list-item"><div class="body"><div class="title">' + esc(c) + '</div></div><div class="vh-cost">' + esc(M.money(t)) + '</div></div>'; }).join("") + '</div>';
    const html = '<div class="actions wk-noprint" style="margin:0 0 8px"><a class="btn" href="#/work/report/' + (year - 1) + '/' + encodeURIComponent(person) + '">‹ ' + (year - 1) + '</a><a class="btn" href="#/work/report/' + (year + 1) + '/' + encodeURIComponent(person) + '">' + (year + 1) + ' ›</a><button class="btn primary" data-wk="print">Print</button></div>' +
      '<div class="wk-noprint">' + personPicker(ids, person, "#/work/report/" + year + "/") + '</div>' +
      '<div class="wk-print"><h2 class="wk-rtitle">' + esc(uname(person) + " · work expenses " + year) + '</h2>' +
      '<p class="hint">' + esc(mine.length ? plural(mine.length, "item") + " on " + plural(Object.keys(recs).length, "receipt") + " · " + M.money(grand) + " including each line's share of tax and shipping." : "No work expenses assigned to " + uname(person) + " in " + year + ".") + '</p>' +
      (mine.length ? section("By category and month", '<div class="wk-desk">' + grid + '</div><div class="wk-phone">' + byCat + '</div>') +
        section("By rationale", '<div class="card list">' + Object.keys(rats).sort().map(k => '<div class="list-item"><div class="body"><div class="title">' + esc(k) + '</div></div><div class="vh-cost">' + esc(M.money(rats[k])) + '</div></div>').join("") + '</div>') +
        section("Receipts", '<div class="card list">' + Object.keys(recs).map(k => recs[k]).sort((a, b) => String(a.r["Date"]).localeCompare(String(b.r["Date"]))).map(x =>
          linkRow("#/work/receipt/" + encodeURIComponent(x.r["Receipt ID"]), IC.receipt, x.r["Store"] || "Receipt", [x.r["Receipt ID"], short(x.r["Date"]), plural(x.n, "item"), x.r["Receipt"] ? "receipt on file" : ""].filter(Boolean).join(" · "), '<div class="vh-cost">' + esc(M.money(x.amt)) + '</div>')).join("") + '</div>') : "") + '</div>';
    return { title: "Work expenses · " + year, back: true, html: html };
  }

  // ==================================================================
  // APPLICATIONS
  // ==================================================================
  const addDaysIso = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return M.isoDay(d); };
  const groups = () => D().statusGroups || {};
  const groupOf = s => Object.keys(groups()).find(g => groups()[g].indexOf(s) !== -1) || "Active";
  // Inactive = the Closed group (Declined, Rejected, Withdrawn, No Response). Hidden unless "Show inactive" is ticked.
  const inactive = s => groupOf(s) === "Closed";
  const jobsOf = id => rows("jobs").filter(j => j["Application ID"] === id);
  // A job's date; an application with no jobs yet keeps its older date.
  const jobDate = j => String(j["Date Applied"] || "").slice(0, 10);
  const appDates = a => { const d = jobsOf(a["Application ID"]).map(jobDate).filter(Boolean).sort(); return d.length ? d : (a["Date Submitted"] ? [String(a["Date Submitted"]).slice(0, 10)] : []); };
  const latestDate = a => { const d = appDates(a); return d.length ? d[d.length - 1] : String(a["Added At"] || "").slice(0, 10); };
  // Jobs shown for an application (newest first), and whether the application shows at all.
  const shownJobs = a => jobsOf(a["Application ID"]).filter(j => wk.showInactive || !inactive(j["Status"])).sort((x, y) => jobDate(y).localeCompare(jobDate(x)) || String(x["Job Title"]).localeCompare(String(y["Job Title"])));
  const appActive = a => { const js = jobsOf(a["Application ID"]); return js.length ? js.some(j => !inactive(j["Status"])) : !inactive(a["Status"]); };
  // Open follow-ups of an application (its own and its log entries'), earliest first.
  function followUps(a) {
    const out = [];
    if (a["Follow Up Date"] && a["Follow Up Done"] !== true) out.push({ table: "applications", id: a["Application ID"], app: a["Application ID"], date: a["Follow Up Date"], text: "Follow up" + (a["Follow Up Note"] ? ": " + String(a["Follow Up Note"]).slice(0, 60) : "") });
    rows("comms").filter(c => c["Application ID"] === a["Application ID"] && c["Follow Up Date"] && c["Follow Up Done"] !== true)
      .forEach(c => { const j = c["Job ID"] ? byId("jobs", c["Job ID"]) : null; out.push({ table: "comms", id: c["Log ID"], app: a["Application ID"], job: j ? j["Job ID"] : "", date: c["Follow Up Date"], text: "Follow up" + (j ? " · " + j["Job Title"] : "") + ": " + String(c["Summary"] || "").slice(0, 60) }); });
    return out.sort((x, y) => String(x.date).localeCompare(String(y.date)));
  }
  const nextFu = a => followUps(a)[0];
  const statusPill = s => '<span class="pill wk-st wk-st-' + esc(groupOf(s).toLowerCase()) + '">' + esc(s || "") + '</span>';
  const statusTxt = s => '<span class="wk-stt wk-st-' + esc(groupOf(s).toLowerCase()) + '">' + esc(s || "") + '</span>';

  // An application on the list: only its jobs that match the chosen filter (and Show inactive).
  function appRow(a) {
    const f = wk.appFilter || "All";
    const fu = nextFu(a), js = shownJobs(a).filter(j => f === "All" || groupOf(j["Status"]) === f);
    const head = [a["Application ID"], D().seesAll.applications && a["Person"] !== me() ? uname(a["Person"]) : ""].filter(Boolean).join(" · ");
    const jobLines = js.slice(0, 4).map(j => '<div class="sub wk-jobline">' + esc(j["Job Title"] + (jobDate(j) ? " · " + short(jobDate(j)) : "")) + ' · ' + statusTxt(j["Status"]) + '</div>').join("") +
      (js.length > 4 ? '<div class="sub">' + esc("+" + (js.length - 4) + " more") + '</div>' : "") +
      (!jobsOf(a["Application ID"]).length ? '<div class="sub">' + esc((a["Date Submitted"] ? "Applied " + short(a["Date Submitted"]) + " · " : "") + "no jobs added") + '</div>' : "");
    return '<a class="list-item" href="#/work/app/' + encodeURIComponent(a["Application ID"]) + '"><span class="thumb">' + IC.brief + '</span><div class="body"><div class="title">' + esc(companyName(a["Company ID"]) || "Application") + '</div>' +
      (head ? '<div class="sub">' + esc(head) + '</div>' : "") + jobLines +
      (fu ? '<div class="sub ' + (fu.date < today() ? "wk-over" : "") + '">' + esc((fu.date < today() ? "Follow-up overdue since " : "Follow up ") + day(fu.date)) + '</div>' : "") + '</div></a>';
  }

  function viewApps(filterArg) {
    const all = rows("applications");
    const chips = ["All"].concat(Object.keys(groups()).filter(g => g !== "Closed"));
    let filter = filterArg || wk.appFilter;
    if (chips.indexOf(filter) === -1) filter = "All";
    wk.appFilter = filter;
    // An application shows when it has a shown job in the chosen group (or, with no jobs, by its own status).
    const inGroup = a => {
      const js = jobsOf(a["Application ID"]);
      if (!js.length) return (wk.showInactive || !inactive(a["Status"])) && (filter === "All" || groupOf(a["Status"]) === filter);
      return shownJobs(a).some(j => filter === "All" || groupOf(j["Status"]) === filter);
    };
    // Chip counts are jobs applied for (each job is an application), by status group.
    const count = f => all.reduce((n, a) => { const js = jobsOf(a["Application ID"]); return n + (js.length ? shownJobs(a).filter(j => f === "All" || groupOf(j["Status"]) === f).length : ((wk.showInactive || !inactive(a["Status"])) && (f === "All" || groupOf(a["Status"]) === f) ? 1 : 0)); }, 0);
    const shown = all.filter(inGroup);
    const hiddenN = all.filter(a => !appActive(a)).length;
    const t = today();
    // Yearly summary: jobs applied for by year, by status group.
    const yrs = {};
    rows("jobs").forEach(j => { const y = jobDate(j).slice(0, 4); if (!y || !byId("applications", j["Application ID"])) return; const g = groupOf(j["Status"]); yrs[y] = yrs[y] || { n: 0, cos: {} }; yrs[y].n++; yrs[y][g] = (yrs[y][g] || 0) + 1; yrs[y].cos[j["Application ID"]] = true; });
    const summary = Object.keys(yrs).sort().reverse().map(y => '<div class="list-item"><div class="body"><div class="title">' + esc(y + " · " + plural(yrs[y].n, "job") + " · " + plural(Object.keys(yrs[y].cos).length, "company", "companies")) + '</div>' +
      '<div class="sub">' + esc(Object.keys(groups()).filter(g => yrs[y][g]).map(g => (g === "Closed" ? "Inactive" : g) + " " + yrs[y][g]).join(" · ")) + '</div></div></div>').join("");
    // Follow-ups across all applications: overdue ones and those due within the chosen number of days.
    const fuDays = wk.fuDays || 7, until = addDaysIso(t, fuDays);
    const fus = [];
    all.forEach(a => followUps(a).forEach(f => { if (String(f.date).slice(0, 10) <= until) fus.push(f); }));
    fus.sort((x, y) => String(x.date).localeCompare(String(y.date)));
    const fuHead = '<div class="wk-fuhead"><select data-wk-fudays aria-label="Follow-ups due within">' + [3, 7, 14, 30, 60].map(n => '<option value="' + n + '"' + (n === fuDays ? " selected" : "") + '>Next ' + n + ' days</option>').join("") + '</select></div>';
    const html = (can("applications", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-wk="add-app">' + ICONS.plus + 'Application</button></div>' : "") +
      section("Follow-ups" + (fus.length ? " (" + fus.length + ")" : ""), fuHead + (fus.length ? fuList(fus, true, true) : '<div class="card"><div class="empty">' + esc("Nothing due in the next " + fuDays + " days.") + '</div></div>')) +
      '<div class="segmented">' + chips.map(c => '<button class="' + (c === filter ? "on" : "") + '" data-wk="go" data-to="#/work/apps/' + encodeURIComponent(c) + '">' + esc(c) + ' <span class="wk-n">' + count(c) + '</span></button>').join("") + '</div>' +
      '<label class="check wk-inactive"><input type="checkbox" data-wk-inactive' + (wk.showInactive ? " checked" : "") + '> Show inactive (declined, rejected, withdrawn, no response)' + (hiddenN && !wk.showInactive ? ' <span class="wk-n">' + hiddenN + '</span>' : "") + '</label>' +
      M.sortList({ key: "work:apps", rows: shown, rowHtml: appRow, def: "recent", noun: "application", empty: all.length ? (wk.showInactive ? "None here." : "None here. Tick Show inactive to see closed ones.") : "No applications yet.",
        tie: a => companyName(a["Company ID"]),
        options: [{ k: "recent", label: "Latest applied", value: a => latestDate(a), dir: "desc" },
          { k: "followup", label: "Follow-up (overdue first)", value: a => { const f = nextFu(a); return f ? f.date : "9999"; } },
          { k: "company", label: "Company", value: a => companyName(a["Company ID"]) },
          { k: "status", label: "Status", group: a => a["Status"], groupOrder: listVals("Application Status") },
          { k: "jobs", label: "Number of jobs", value: a => jobsOf(a["Application ID"]).length, dir: "desc" }].concat(D().seesAll.applications ? [{ k: "person", label: "Person", group: a => uname(a["Person"]) }] : []) }) +
      (summary ? section("By year", '<div class="card list">' + summary + '</div>') : "") +
      section("More", '<div class="card list">' + linkRow("#/work/companies", IC.building, "Companies & contacts", plural(rows("companies").length, "company", "companies")) +
        linkRow("#/work/lists", IC.tag, "Dropdown lists", "Statuses, applied through, communication types…") + '</div>');
    return { title: "Job applications", back: true, html: html };
  }

  // "+ Add new…" on status dropdowns (editors and admins).
  const addSt = () => M.addNew(ctx, { list: "Application Status" });
  function jobRow(j, edit) {
    const sel = edit && can("jobs", "edit", j) ? '<select class="wk-status" data-wk-status="jobs" data-id="' + esc(j["Job ID"]) + '" aria-label="Status of ' + esc(j["Job Title"]) + '"' + addSt().attrs + '>' + listVals("Application Status").map(s => '<option' + (s === j["Status"] ? " selected" : "") + '>' + esc(s) + '</option>').join("") + addSt().opt + '</select>' : statusPill(j["Status"]);
    const jl = rows("comms").filter(c => c["Job ID"] === j["Job ID"]), logs = jl.length;
    const openFu = jl.filter(c => c["Follow Up Date"] && c["Follow Up Done"] !== true).length;
    return '<div class="list-item wk-job' + (inactive(j["Status"]) ? " dim" : "") + '"><a class="body" href="#/work/job/' + encodeURIComponent(j["Job ID"]) + '"><div class="title">' + esc(j["Job Title"]) + '</div>' +
      '<div class="sub">' + esc([jobDate(j) ? "Applied " + day(jobDate(j)) : "", j["Applied Through"], j["Posting Number"] ? "#" + j["Posting Number"] : "", j["Location"], j["Job Type"], j["Pay"], j["Closing Date"] ? "closes " + short(j["Closing Date"]) : ""].filter(Boolean).join(" · ")) + '</div>' +
      (logs ? '<div class="sub">' + esc(plural(logs, "log entry", "log entries")) + (openFu ? " · " : "") + (openFu ? '<span class="wk-fut">' + esc(plural(openFu, "open follow-up")) + '</span>' : "") + '</div>' : "") + '</a>' + sel + '</div>';
  }
  // A communication log entry row (tap to edit it).
  function comRow(x) {
    const k = x["Contact ID"] ? byId("contacts", x["Contact ID"]) : null;
    return '<div class="list-item" role="button" tabindex="0" data-mod-edit="comms" data-id="' + esc(x["Log ID"]) + '"><span class="thumb">' + IC.chat + '</span><div class="body">' +
      '<div class="title">' + esc([x["Type"], x["Direction"], k ? k["Name"] : ""].filter(Boolean).join(" · ")) + '</div><div class="sub">' + esc(M.fmtDayTime(x["When"])) + '</div>' +
      '<div class="sub wk-sum">' + esc(x["Summary"] || "") + '</div>' +
      (x["Follow Up Date"] && x["Follow Up Done"] === true ? '<div class="sub">' + esc("Followed up (" + day(x["Follow Up Date"]) + ")") + '</div>' : "") +
      (x["Files"] ? '<div class="sub">📎 file attached</div>' : "") + '</div>' +
      (x["Follow Up Date"] && x["Follow Up Done"] !== true ? '<span class="pill wk-fu' + (String(x["Follow Up Date"]).slice(0, 10) < today() ? " over" : "") + '">' + IC.bell + ' ' + esc(short(x["Follow Up Date"])) + '</span>' : "") + '</div>';
  }
  // Follow-ups: tick to mark done, tap to open the item (the log entry, or the application's follow-up).
  // withCompany: the applications home lists them across companies.
  const fuList = (fus, edit, withCompany) => '<div class="card list">' + fus.map(f => {
    const a = byId("applications", f.app);
    return '<div class="list-item">' + (edit !== false && (!a || can("applications", "edit", a)) ? '<button class="sh-check" data-wk="fu-done" data-table="' + f.table + '" data-id="' + esc(f.id) + '" aria-label="Mark done"></button>' : "") +
      '<div class="body" role="button" tabindex="0" data-wk="fu-open" data-table="' + f.table + '" data-id="' + esc(f.id) + '"><div class="title">' + esc((withCompany && a ? companyName(a["Company ID"]) + " · " : "") + f.text) + '</div>' +
      '<div class="sub ' + (f.date < today() ? "wk-over" : "") + '">' + esc((f.date < today() ? "Overdue since " : "By ") + day(f.date)) + '</div></div></div>';
  }).join("") + '</div>';

  // One job: its details, status and its own communication log.
  function viewJob(id) {
    const j = byId("jobs", id);
    const a = j ? byId("applications", j["Application ID"]) : null;
    if (!j || !a) return { title: "Job", back: true, html: empty("That job isn’t here any more.") };
    wk.company = a["Company ID"];
    const edit = can("applications", "edit", a);
    const log = rows("comms").filter(x => x["Job ID"] === id).sort((x, y) => String(y["When"]).localeCompare(String(x["When"])));
    const fus = followUps(a).filter(f => f.job === id);
    const sel = edit && can("jobs", "edit", j) ? '<select class="wk-status" data-wk-status="jobs" data-id="' + esc(id) + '" aria-label="Status"' + addSt().attrs + '>' + listVals("Application Status").map(x => '<option' + (x === j["Status"] ? " selected" : "") + '>' + esc(x) + '</option>').join("") + addSt().opt + '</select>' : statusPill(j["Status"]);
    const html = '<div class="card hero"><h2>' + esc(j["Job Title"]) + '</h2><a class="wk-company" href="#/work/app/' + encodeURIComponent(a["Application ID"]) + '">' + IC.building + esc(companyName(a["Company ID"])) + '</a>' +
      '<div class="meta">' + esc([j["Job ID"], jobDate(j) ? "Applied " + day(jobDate(j)) : "", D().seesAll.applications ? uname(a["Person"]) : ""].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="actions">' + sel + (can("comms", "add") && edit ? '<button class="btn primary" data-wk="add-com" data-id="' + esc(id) + '">' + ICONS.plus + 'Log</button>' : "") +
      (can("jobs", "edit", j) ? '<button class="btn" data-mod-edit="jobs" data-id="' + esc(id) + '">Edit</button>' : "") + '</div></div>' +
      (fus.length ? section("Follow-ups", fuList(fus, edit)) : "") +
      section("Communication log", '<div class="card list">' + (log.map(comRow).join("") || '<div class="empty">Nothing logged yet.</div>') + '</div>') +
      (kv([["Applied through", j["Applied Through"]], ["Reference #", j["Reference Number"]], ["Posting #", j["Posting Number"]], ["Link", j["Link"] ? linkify(j["Link"]) : "", true],
        ["Location", j["Location"]], ["Job type", j["Job Type"]], ["Pay", j["Pay"]], ["Closes", j["Closing Date"] ? day(j["Closing Date"]) : ""], ["Resume", j["Resume Version"]],
        ["Cover letter", j["Cover Letter"] === true ? "Yes" : ""], ["Notes", j["Notes"]]]) || "") +
      (j["Files"] ? section("Files", '<div class="card vh-file">' + M.fileHtml(ctx, j["Files"], "vh-receipt") + '</div>') : "");
    return { title: j["Job Title"] + " · " + companyName(a["Company ID"]), back: true, html: html };
  }
  function viewApp(id) {
    const a = byId("applications", id);
    if (!a) return { title: "Application", back: true, html: empty("That application isn’t here any more.") };
    wk.company = a["Company ID"];
    const c = company(a["Company ID"]) || {};
    const edit = can("applications", "edit", a);
    const fus = followUps(a);
    const all = jobsOf(id).sort((x, y) => jobDate(y).localeCompare(jobDate(x)) || String(x["Job Title"]).localeCompare(String(y["Job Title"])));
    const act = all.filter(j => !inactive(j["Status"])), off = all.filter(j => inactive(j["Status"]));
    const dates = appDates(a);
    const when = dates.length ? (dates[0] === dates[dates.length - 1] ? "Applied " + day(dates[0]) : "Applied " + short(dates[0]) + " – " + day(dates[dates.length - 1])) : "No jobs yet";
    // Log entries for one job live on that job; company-level ones (no job, or its job is gone) are here.
    const loose = rows("comms").filter(x => x["Application ID"] === id && (!x["Job ID"] || !byId("jobs", x["Job ID"]))).sort((x, y) => String(y["When"]).localeCompare(String(x["When"])));
    const openOff = wk.showInactive || wk.openOff === id;
    const html = '<div class="card hero"><h2>' + esc(c["Name"] || "Application") + '</h2><div class="meta">' + esc([a["Application ID"], when, D().seesAll.applications ? uname(a["Person"]) : ""].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="actions">' + (can("jobs", "add") && edit ? '<button class="btn primary" data-wk="add-job" data-id="' + esc(id) + '">' + ICONS.plus + 'Add jobs</button>' : "") +
      (edit ? '<button class="btn" data-mod-edit="applications" data-id="' + esc(id) + '">Follow-up, files, notes</button>' : "") + '</div></div>' +
      (fus.length ? section("Follow-ups", fuList(fus, edit)) : "") +
      section("Jobs applied for" + (all.length ? " (" + all.length + ")" : ""), '<div class="card list">' + (act.map(j => jobRow(j, edit)).join("") || '<div class="empty">' + (off.length ? "No active jobs." : "No jobs added yet.") + '</div>') +
        (off.length ? (openOff ? off.map(j => jobRow(j, edit)).join("") : '<button class="list-item wk-offbtn" data-wk="show-off" data-id="' + esc(id) + '"><div class="body"><div class="sub">' + esc("Show " + plural(off.length, "inactive job")) + '</div></div></button>') : "") + '</div>') +
      kv([["Company site", c["Website"] ? linkify(c["Website"]) : "", true]]) +
      section("Company log", '<div class="card list">' + (loose.map(comRow).join("") || '<div class="empty">Calls, emails and notes about the company in general. Log for one job on its page.</div>') + '</div>',
        can("comms", "add") && edit ? '<button class="link-btn" data-wk="add-com-app" data-id="' + esc(id) + '">+ Log</button>' : "") +
      (a["Files"] ? section("Files", '<div class="card vh-file">' + M.fileHtml(ctx, a["Files"], "vh-receipt") + '</div>') : "") +
      (a["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(a["Notes"]) + '</div></div>') : "") +
      section("Company", '<div class="card list">' + linkRow("#/work/company/" + encodeURIComponent(a["Company ID"]), IC.building, c["Name"] || "Company", plural(rows("contacts").filter(k => k["Company ID"] === a["Company ID"]).length, "contact")) + '</div>');
    return { title: "Application", back: true, html: html };
  }

  function viewCompanies() {
    const list = rows("companies").slice().sort((a, b) => String(a["Name"]).localeCompare(String(b["Name"])));
    const html = (can("companies", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-mod-add="companies">' + ICONS.plus + 'Company</button></div>' : "") +
      M.sortList({ key: "work:companies", rows: list, def: "name", tie: c => c["Name"], noun: "company", empty: "No companies yet.",
        options: [{ k: "name", label: "Name", value: c => c["Name"] }, { k: "apps", label: "Applications", value: c => rows("applications").filter(a => a["Company ID"] === c["Company ID"]).length, dir: "desc" },
          { k: "industry", label: "Industry", group: c => c["Industry"] }],
        rowHtml: c => linkRow("#/work/company/" + encodeURIComponent(c["Company ID"]), IC.building, c["Name"],
          [plural(rows("applications").filter(a => a["Company ID"] === c["Company ID"]).length, "application"), plural(rows("contacts").filter(k => k["Company ID"] === c["Company ID"]).length, "contact"), c["Industry"]].filter(Boolean).join(" · ")) });
    return { title: "Companies", back: true, html: html };
  }
  function viewCompany(id) {
    const c = company(id);
    if (!c) return { title: "Company", back: true, html: empty("That company isn’t here any more.") };
    wk.company = id;
    const contacts = rows("contacts").filter(k => k["Company ID"] === id).sort((a, b) => String(a["Name"]).localeCompare(String(b["Name"])));
    const apps = rows("applications").filter(a => a["Company ID"] === id).sort((a, b) => latestDate(b).localeCompare(latestDate(a)));
    const html = '<div class="card hero"><h2>' + esc(c["Name"]) + '</h2><div class="meta">' + esc([c["Company ID"], c["Industry"], c["Address"]].filter(Boolean).join(" · ")) + '</div>' +
      (can("companies", "edit", c) ? '<div class="actions"><button class="btn" data-mod-edit="companies" data-id="' + esc(id) + '">Edit</button></div>' : "") + '</div>' +
      kv([["Website", c["Website"] ? linkify(c["Website"]) : "", true], ["Notes", c["Notes"]]]) +
      section("Contacts", '<div class="card list">' + (contacts.map(k => '<div class="list-item" role="button" tabindex="0" data-mod-edit="contacts" data-id="' + esc(k["Contact ID"]) + '"><div class="body"><div class="title">' + esc(k["Name"]) + '</div>' +
        '<div class="sub">' + [esc(k["Title"] || ""), esc(k["Email"] || ""), k["Phone"] ? M.phoneLink(k["Phone"]) : ""].filter(Boolean).join(" · ") + '</div></div></div>').join("") || '<div class="empty">No contacts yet.</div>') + '</div>',
        can("contacts", "add") ? '<button class="link-btn" data-wk="add-contact" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Applications", '<div class="card list">' + (apps.map(appRow).join("") || '<div class="empty">None yet.</div>') + '</div>',
        can("applications", "add") ? '<button class="link-btn" data-wk="add-app" data-company="' + esc(id) + '">+ Add</button>' : "");
    return { title: c["Name"], back: true, html: html };
  }

  // ==================================================================
  // HOME, LISTS, ROUTING
  // ==================================================================
  function viewHome() {
    const tiles = [];
    if (see("time")) { const s = compSums(rows("entries").filter(r => r["Person"] === me())); tiles.push(tileBtn('href="#/work/time"', IC.clock, "Comp / OT", hrs(s.balance) + " comp available")); }
    if (see("receipts")) {
      const y = today().slice(0, 4), list = rows("receipts").filter(r => String(r["Date"]).slice(0, 4) === y);
      tiles.push(tileBtn('href="#/work/receipts"', IC.receipt, "Receipts", plural(list.length, "receipt") + " in " + y));
    }
    if (see("applications")) {
      // Active applications = jobs applied for that aren't declined, rejected, withdrawn or no response.
      const act = rows("jobs").filter(j => byId("applications", j["Application ID"]) && !inactive(j["Status"])).length;
      const over = rows("applications").filter(a => { const f = nextFu(a); return f && f.date < today(); }).length;
      tiles.push(tileBtn('href="#/work/apps"', IC.brief, "Applications", plural(act, "active application") + (over ? " · " + over + " overdue" : "")));
    }
    const quick = [];
    if (can("entries", "add") && see("time")) quick.push('<button class="btn" data-wk="add-entry">' + ICONS.plus + 'Time entry</button>');
    if (can("receipts", "add") && see("receipts")) quick.push('<button class="btn" data-wk="add-receipt">' + ICONS.plus + 'Receipt</button>');
    if (can("applications", "add") && see("applications")) quick.push('<button class="btn" data-wk="add-app">' + ICONS.plus + 'Application</button>');
    let fuHtml = "";
    if (see("applications")) {
      const horizon = M.isoDay(new Date(M.parseIso(today()).getTime() + 14 * 86400000));
      const items = [];
      rows("applications").filter(a => a["Person"] === me()).forEach(a => followUps(a).forEach(f => { if (f.date <= horizon) items.push({ a: a, f: f }); }));
      items.sort((x, y) => String(x.f.date).localeCompare(String(y.f.date)));
      if (items.length) fuHtml = section("Follow-ups", '<div class="card list">' + items.map(x => linkRow(x.f.job ? "#/work/job/" + encodeURIComponent(x.f.job) : "#/work/app/" + encodeURIComponent(x.a["Application ID"]), IC.brief, companyName(x.a["Company ID"]), (x.f.date < today() ? "Overdue since " : "By ") + day(x.f.date) + " · " + x.f.text)).join("") + '</div>');
    }
    const html = (quick.length ? section("Quick entries", '<div class="actions wk-quick">' + quick.join("") + '</div>') : "") +
      '<div class="home-grid vh-tiles">' + tiles.join("") + '</div>' + fuHtml +
      (C.isAdmin() ? '<p class="hint"><a href="#/work/deleted">Deleted items</a></p>' : "");
    return { title: "Work", back: true, html: html };
  }
  function viewLists() {
    const names = [];
    if (see("receipts")) names.push("Store", "Expense Category", "Rationale");
    if (see("applications")) names.push("Application Status", "Applied Through", "Communication Type", "Industry");
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + names.map(n => linkRow("#/work/list/" + encodeURIComponent(n), IC.tag, n, listVals(n).join(", ") || "Empty")).join("") + '</div>' };
  }

  function view(args) {
    M.current = ctx;
    if (wk.error) return { title: "Work", back: true, html: empty(wk.error) + '<div class="actions"><button class="btn" data-wk="retry">Try again</button></div>' };
    if (!wk.data) {
      if (!wk.loading) load();
      return { title: "Work", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "time": return viewTime(args[1], args[2]);
      case "timesheet": return viewTimesheet(args[1], args[2]);
      case "profile": return viewProfile(args[1]);
      case "categories": return M.listView(ctx, { table: "categories", title: "Time sheet categories", label: r => r["Category"], sub: r => r["Account"] ? "Acct # " + r["Account"] : "" });
      case "receipts": return viewReceipts(args[1]);
      case "receipt": return viewReceipt(args[1]);
      case "report": return viewReport(args[1], args[2]);
      case "apps": return viewApps(args[1]);
      case "app": return viewApp(args[1]);
      case "job": return viewJob(args[1]);
      case "companies": return viewCompanies();
      case "company": return viewCompany(args[1]);
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1], sort: args[1] === "Application Status" ? (a, b) => (Number(a["Sort"]) || 999) - (Number(b["Sort"]) || 999) : undefined });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("work", view, () => { wk.data = null; wk.loading = false; M.clearDeleted("work"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  const nowLocal = () => { const d = new Date(); return M.isoDay(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  // ------------------------------------------------------------------
  // Add application: the company and every job applied for on one screen. opts: { appId?, companyId? }
  //   appId      add jobs to this application (company already set)
  //   companyId  start with this company picked (from a company's page)
  // A person has one application per company, so jobs for a company they've applied to before join it.
  // ------------------------------------------------------------------
  // Puts rows a save sent back into the screen data (replacing a row with the same ID).
  function mergeRows(changed) {
    Object.keys(changed).forEach(t => {
      const sc = ctx.schema(t), list = D()[t];
      if (!sc || !Array.isArray(list)) return;
      (changed[t] || []).forEach(r => { const i = list.findIndex(x => x[sc.id] === r[sc.id]); if (i === -1) list.push(r); else list[i] = r; });
    });
  }
  function jobCardHtml(n, v) {
    v = v || {};
    const opt = (list, cur) => '<option value=""></option>' + list.map(x => '<option' + (x === cur ? " selected" : "") + '>' + esc(x) + '</option>').join("");
    const types = ((ctx.schema("jobs").fields.find(f => f.name === "Job Type") || {}).options) || ["Full-time", "Part-time", "Contract", "Temporary"];
    const addType = M.addNew(ctx, { list: "Job Type" });
    return '<div class="wk-jobcard" data-jobcard><div class="wk-jobhead"><b>Job ' + n + '</b><button type="button" class="icon-btn wk-jobx" data-job-remove aria-label="Remove this job">' + ICONS.close + '</button></div>' +
      '<div class="field"><input type="text" data-j="Job Title" list="wk_titles" maxlength="120" placeholder="Job title" aria-label="Job title"' + (can("lists", "add", null, { "List": "Job Title" }) ? ' data-sg-add="job titles"' : "") + ' value="' + esc(v["Job Title"] || "") + '"></div>' +
      '<div class="wk-two"><div class="field"><label>Date applied</label><input type="date" data-j="Date Applied" max="' + esc(today()) + '" value="' + esc(v["Date Applied"] || today()) + '"></div>' +
      '<div class="field"><label>Status</label><select data-j="Status"' + addSt().attrs + '>' + listVals("Application Status").map(x => '<option' + (x === (v["Status"] || "Submitted") ? " selected" : "") + '>' + esc(x) + '</option>').join("") + addSt().opt + '</select></div></div>' +
      // Pay and location: always showing.
      '<div class="wk-two"><div class="field"><label>Pay</label><input type="text" data-j="Pay" maxlength="60" placeholder="$18/hr" value="' + esc(v["Pay"] || "") + '"></div>' +
      '<div class="field"><label>Location</label><input type="text" data-j="Location" maxlength="80" value="' + esc(v["Location"] || "") + '"></div></div>' +
      '<details class="wk-jobmore"><summary>Applied through, posting #, link, job type…</summary>' +
      '<div class="wk-two"><div class="field"><label>Applied through</label><select data-j="Applied Through">' + opt(listVals("Applied Through"), v["Applied Through"] || "") +
        (can("lists", "add", null, { "List": "Applied Through" }) ? '<option value="__newthrough__">＋ Add new…</option>' : "") + '</select>' +
        '<input type="text" data-j-new="Applied Through" maxlength="60" placeholder="New site or way" aria-label="New applied through" hidden></div>' +
      '<div class="field"><label>Reference #</label><input type="text" data-j="Reference Number" maxlength="60"></div></div>' +
      '<div class="wk-two"><div class="field"><label>Posting / job #</label><input type="text" data-j="Posting Number" maxlength="60"></div>' +
      '<div class="field"><label>Job type</label><select data-j="Job Type"' + addType.attrs + '>' + opt(types, v["Job Type"] || "") + addType.opt + '</select></div></div>' +
      '<div class="field"><label>Link to posting</label><input type="url" data-j="Link" placeholder="https://"></div>' +
      '<div class="wk-two"><div class="field"><label>Closing date</label><input type="date" data-j="Closing Date"></div>' +
      '<div class="field"><label>Resume version</label><input type="text" data-j="Resume Version" maxlength="60"></div></div>' +
      '<div class="field"><label class="check"><input type="checkbox" data-j="Cover Letter"> Sent a cover letter</label></div>' +
      '<div class="field"><label>Notes</label><input type="text" data-j="Notes" maxlength="200"></div></details></div>';
  }
  function appForm(opts) {
    opts = opts || {};
    const app = opts.appId ? byId("applications", opts.appId) : null;
    const seesAll = !!D().seesAll.applications;
    const people = (D().users || []);
    let person = app ? app["Person"] : me();
    let companyId = app ? app["Company ID"] : opts.companyId || "";
    const existingFor = (pid, cid, name) => rows("applications").find(a => a["Person"] === pid && (cid ? a["Company ID"] === cid : name && companyName(a["Company ID"]).trim().toLowerCase() === name.trim().toLowerCase()));
    const head = app ? '<div class="drk-locked"><b>' + esc(companyName(app["Company ID"])) + '</b><span>' + esc(plural(jobsOf(app["Application ID"]).length, "job") + " so far") + '</span></div>' :
      (seesAll && people.length > 1 ? '<div class="field"><label for="wk_person">Who applied</label><select id="wk_person">' + people.map(u => '<option value="' + esc(u.id) + '"' + (u.id === person ? " selected" : "") + '>' + esc(u.name) + '</option>').join("") + '</select></div>' : "") +
      '<div class="field drk-namefield"><label for="wk_company">Company <span class="req">*</span></label><input type="text" id="wk_company" autocomplete="off" maxlength="120" placeholder="San Diego Zoo, SeaWorld…" value="' + esc(companyId ? companyName(companyId) : "") + '">' +
      '<div class="drk-sugg" hidden></div><div class="wk-already" hidden></div></div>';
    const body = head + '<datalist id="wk_titles">' + listVals("Job Title").map(t => '<option value="' + esc(t) + '">').join("") + '</datalist>' +
      '<div class="field"><label>Jobs applied for</label><div data-jobs>' + jobCardHtml(1) + '</div>' +
      '<button type="button" class="link-btn wk-addjob" data-job-add>＋ Add another job</button></div>' +
      (app ? "" : '<details class="drk-more"><summary>Follow-up date, notes…</summary>' +
        '<div class="field"><label for="wk_fu">Follow up by</label><input type="date" id="wk_fu"></div>' +
        '<div class="field"><label for="wk_notes">Notes</label><textarea id="wk_notes" rows="3"></textarea></div></details>');
    C.openSheet({
      title: app ? "Add jobs · " + companyName(app["Company ID"]) : "Add application", body: body, submitLabel: "Save",
      onReady: form => {
        const box = $("[data-jobs]", form);
        const renumber = () => { const cards = $$("[data-jobcard]", box); cards.forEach((c, i) => { c.querySelector(".wk-jobhead b").textContent = "Job " + (i + 1); c.querySelector("[data-job-remove]").hidden = cards.length < 2; }); };
        renumber();
        form.addEventListener("change", e => {
          if (!e.target.matches || !e.target.matches('select[data-j="Applied Through"]')) return;
          const n = e.target.closest(".field").querySelector("[data-j-new]");
          n.hidden = e.target.value !== "__newthrough__";
          if (!n.hidden) n.focus();
        });
        form.addEventListener("click", e => {
          if (e.target.closest("[data-job-add]")) {
            const cards = $$("[data-jobcard]", box), last = cards[cards.length - 1];
            const carry = last ? { "Date Applied": last.querySelector('[data-j="Date Applied"]').value, "Applied Through": last.querySelector('[data-j="Applied Through"]').value } : {};
            box.insertAdjacentHTML("beforeend", jobCardHtml(cards.length + 1, carry));
            renumber();
            const nc = $$("[data-jobcard]", box).pop();
            if (C.enhanceSelects) C.enhanceSelects(nc);
            C.focusIfKeyboard(nc.querySelector('[data-j="Job Title"]'));
          }
          const rm = e.target.closest("[data-job-remove]");
          if (rm) { rm.closest("[data-jobcard]").remove(); renumber(); }
        });
        // Company: type to find yours (or a shared one); a new name makes the company.
        const ci = $("#wk_company", form);
        if (!ci) { const t0 = box.querySelector('[data-j="Job Title"]'); if (t0) setTimeout(() => C.focusIfKeyboard(t0), 50); return; }
        const sugg = $(".drk-sugg", form), already = $(".wk-already", form), ps = $("#wk_person", form);
        const showAlready = () => {
          const ex = existingFor(person, companyId, companyId ? "" : ci.value);
          already.hidden = !ex;
          if (ex) already.textContent = "Already applied here (" + plural(jobsOf(ex["Application ID"]).length, "job") + "). These jobs are added to it.";
        };
        // Tap the box: every company (A–Z); type: the matches. A new name makes the company.
        const showCo = opening => {
          const q = ci.value.trim().toLowerCase();
          if (!q && !opening) { sugg.hidden = true; return; }
          if (opening && companyId) { sugg.hidden = true; return; }
          let hits = rows("companies").filter(c => !q || String(c["Name"]).toLowerCase().indexOf(q) !== -1)
            .sort((x, y) => (q ? (String(x["Name"]).toLowerCase().indexOf(q) === 0 ? 0 : 1) - (String(y["Name"]).toLowerCase().indexOf(q) === 0 ? 0 : 1) : 0) || String(x["Name"]).localeCompare(String(y["Name"])));
          if (q && !opening) hits = hits.slice(0, 8);
          const exact = hits.some(c => String(c["Name"]).toLowerCase() === q);
          sugg.innerHTML = hits.map(c => '<button type="button" data-co="' + esc(c["Company ID"]) + '"><b>' + esc(c["Name"]) + '</b> <span>' + esc([c["Industry"], existingFor(person, c["Company ID"]) ? "applied before" : ""].filter(Boolean).join(" · ")) + '</span></button>').join("") +
            (exact || !q ? "" : '<button type="button" class="new" data-co-new>＋ New company “' + esc(ci.value.trim()) + '”</button>');
          sugg.hidden = !sugg.innerHTML;
        };
        ci.addEventListener("input", () => { companyId = ""; showAlready(); showCo(false); });
        ci.addEventListener("focus", () => showCo(true));
        ci.addEventListener("click", () => { if (sugg.hidden) { companyId = companyId && ci.value.trim().toLowerCase() === companyName(companyId).toLowerCase() ? "" : companyId; showCo(true); } });
        form.addEventListener("click", ev => { if (!sugg.hidden && !ci.contains(ev.target) && !sugg.contains(ev.target)) sugg.hidden = true; }, true);
        sugg.addEventListener("click", e => {
          const b = e.target.closest("[data-co]");
          if (b) { companyId = b.dataset.co; ci.value = companyName(companyId); }
          sugg.hidden = true; showAlready();
          const t0 = box.querySelector('[data-j="Job Title"]'); if (t0 && !t0.value) C.focusIfKeyboard(t0);
        });
        if (ps) ps.addEventListener("change", () => { person = ps.value; showAlready(); });
        showAlready();
        if (!companyId) setTimeout(() => C.focusIfKeyboard(ci), 50);
      },
      onSubmit: async (vals, form) => {
        const jobs = $$("[data-jobcard]", form).map(c => {
          const o = {};
          c.querySelectorAll("[data-j]").forEach(i => { const k = i.dataset.j; if (i.type === "checkbox") { if (i.checked) o[k] = true; } else if (String(i.value).trim() !== "") o[k] = String(i.value).trim(); });
          const ti = c.querySelector('[data-j="Job Title"]');
          if (ti.dataset.addNew && ti.dataset.addNew === o["Job Title"]) o["_addTitle"] = true;
          if (o["Applied Through"] === "__newthrough__") {
            const nv = String(c.querySelector('[data-j-new="Applied Through"]').value || "").trim();
            if (!nv) throw new Error("Type the new Applied through, or pick one from the list.");
            o["Applied Through"] = nv; o["_addThrough"] = true;
          }
          return o;
        });
        const named = jobs.filter(j => j["Job Title"]);
        if (jobs.some(j => !j["Job Title"] && Object.keys(j).some(k => ["Date Applied", "Status"].indexOf(k) === -1))) throw new Error("Every job needs a title (or remove the empty one).");
        if (!named.length) throw new Error("Add the job you applied for.");
        const payload = { jobs: named };
        if (app) payload.appId = app["Application ID"];
        else {
          const ci = $("#wk_company", form);
          if (!companyId && !ci.value.trim()) throw new Error("Type the company's name.");
          if (companyId) payload.companyId = companyId; else payload.companyName = ci.value.trim();
          payload.person = person;
          const fu = $("#wk_fu", form).value, notes = $("#wk_notes", form).value.trim();
          payload.values = {};
          if (fu) payload.values["Follow Up Date"] = fu;
          if (notes) payload.values["Notes"] = notes;
        }
        // A lean save: the reply carries only the rows that changed, merged in here (no full reload).
        C.busy(true);
        let res;
        try { res = await C.api("work.saveApp", Object.assign({ module: "work" }, payload)); }
        catch (err) { if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { C.authStop(err); return false; } throw err; }
        finally { C.busy(false); }
        mergeRows(res.rows || {});
        C.state.homeStale = true;
        toast((res.existed ? "Added to your application · " : "Application saved · ") + plural(named.length, "job"));
        const to = "#/work/app/" + encodeURIComponent(res.appId);
        if (location.hash !== to) location.hash = to; else C.render();
        return true;
      }
    });
  }
  document.addEventListener("click", async e => {
    if (e.target.closest("[data-act='refresh']") && C.parseRoute().name === "work") { wk.data = null; M.clearDeleted("work"); }
    const el = e.target.closest("[data-wk]");
    if (!el || el.tagName === "INPUT" || C.parseRoute().name !== "work") return;
    const d = el.dataset;
    switch (d.wk) {
      case "retry": wk.error = ""; C.render(); break;
      case "go": location.replace(d.to); break;
      case "print": window.print(); break;
      case "add-entry": M.recordForm(ctx, "entries", "", { prefill: { "Person": me(), "Date": M.isoDay(new Date()) }, title: "Add time entry" }); break;
      case "add-profile": M.recordForm(ctx, "profiles", "", { prefill: { "Person": d.id }, hide: ["Person"], title: "Time sheet details" }); break;
      case "add-receipt": receiptForm(""); break;
      case "edit-receipt": receiptForm(d.id); break;
      case "add-app": appForm(d.company ? { companyId: d.company } : {}); break;
      case "add-job": appForm({ appId: d.id }); break;
      case "show-off": wk.openOff = d.id; C.render(); break;
      case "add-com-app": M.recordForm(ctx, "comms", "", { prefill: { "Application ID": d.id, "When": nowLocal(), "Direction": "Sent" }, hide: ["Application ID", "Job ID"], title: "Log · " + companyName((byId("applications", d.id) || {})["Company ID"]) }); break;
      case "fu-open": {
        if (d.table === "comms") M.recordForm(ctx, "comms", d.id, { hide: ["Application ID", "Job ID"] });
        else M.recordForm(ctx, "applications", d.id, { title: "Follow-up" });
        break;
      }
      case "add-com": {
        const j = byId("jobs", d.id);
        if (!j) break;
        M.recordForm(ctx, "comms", "", { prefill: { "Application ID": j["Application ID"], "Job ID": j["Job ID"], "When": nowLocal(), "Direction": "Sent" }, hide: ["Application ID", "Job ID"], title: "Log · " + j["Job Title"] });
        break;
      }
      case "add-contact": wk.company = d.id; M.recordForm(ctx, "contacts", "", { prefill: { "Company ID": d.id }, hide: ["Company ID"], title: "Add contact" }); break;
      case "fu-done":
        try { await ctx.save("work.followUp", { table: d.table, id: d.id, done: true }, "Follow-up done"); } catch (err) { toast(err.message, true); }
        break;
    }
  });
  document.addEventListener("change", async e => {
    if (e.target.matches && e.target.matches("[data-wk-inactive]") && C.parseRoute().name === "work") { wk.showInactive = e.target.checked; C.render(); return; }
    if (e.target.matches && e.target.matches("[data-wk-fudays]") && C.parseRoute().name === "work") { wk.fuDays = Number(e.target.value) || 7; C.render(); return; }
    const s = e.target.closest && e.target.closest("[data-wk-status]");
    if (!s || C.parseRoute().name !== "work") return;
    // Quick: the reply carries only the changed rows (no full reload).
    const st = s.value;
    s.disabled = true;
    try {
      const res = await C.api("work.setStatus", { module: "work", jobId: s.dataset.id, status: st });
      mergeRows(res.rows || {});
      C.state.homeStale = true;
      toast("Status: " + st);
    } catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
      toast(err.message, true);
    }
    C.render();
  });
})();
