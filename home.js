/* Ayers Household - Home Maintenance & Projects screens (route #/house; "home" is the Home screen)
 * Module home (maintenance due with a one-tap "Done", projects, links), one project (money,
 * quotes with Accept, invoices and payments, DIY receipts, photos, linked Inventory repairs),
 * maintenance jobs and their log, contacts, and the lists. Data comes from home.load; simple adds
 * and edits use the shared module engine (modules.js).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, $$, toast, ICONS, svg, section, plural } = C;
  const ROUTE = "house";

  const hm = { data: null, loading: false, error: "", allLog: {} };
  const IC = {
    hammer: svg('<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7L4 14l3 3 7-7"/><path d="M15 3l2-1 5 5-1 2"/>'),
    broom: svg('<path d="M14 4l6 6"/><path d="M17 7L9 15"/><path d="M9 15l-5 1 1 4 4-1z"/>'),
    quote: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h4"/>'),
    invoice: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h4"/>'),
    people: svg('<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15 14.5a4.5 4.5 0 0 1 6 4.5"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    box: svg('<path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4"/><path d="M12 11.5v9"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>')
  };
  const DONE = ["Done", "Cancelled"];

  const D = () => hm.data;
  const rows = t => (D() && D()[t]) || [];
  const byId = (t, id) => { const s = ctx.schema(t); return s ? rows(t).find(r => r[s.id] === id) || null : null; };
  const see = a => M.can(ctx, a, "view");
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);
  const day = s => s ? M.fmtDay(s, { weekday: undefined, year: "numeric" }) : "";
  const today = () => D().today;
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const contact = id => byId("contacts", id);
  const cname = id => (contact(id) || {})["Name"] || "";
  const listVals = name => rows("lists").filter(l => l["List"] === name && l["Active"] !== false).map(l => l["Value"]);
  const st = id => (D().status || {})[id] || {};
  const every = j => "every " + (Number(j["Every"]) === 1 ? String(j["Unit"]).toLowerCase().replace(/s$/, "") : j["Every"] + " " + String(j["Unit"]).toLowerCase()) + (j["Months"] ? " (" + j["Months"] + ")" : "");
  const dueText = x => x.state === "off" ? "Not done any more" : !x.next ? "Not done yet — tap Done or add the last date" : (x.state === "overdue" ? "Overdue since " : "Due ") + day(x.next);
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const tileBtn = (attrs, icon, label, info) => '<a class="home-link" ' + attrs + '><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
    (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';
  const itemLabel = id => { const i = rows("items").find(x => x.id === id); return i ? i.label : id || ""; };

  // Money on an invoice / a project.
  function invoiceMoney(inv) {
    const paid = r2(rows("payments").filter(p => p["Invoice ID"] === inv["Invoice ID"]).reduce((s, p) => s + (Number(p["Amount"]) || 0), 0));
    const total = r2(inv["Total"]), left = r2(total - paid);
    return { total: total, paid: paid, left: left, status: left <= 0.005 && total > 0 ? "Paid" : paid > 0 ? "Partly paid" : "Open" };
  }
  function projectMoney(pid) {
    const invs = rows("invoices").filter(i => i["Project ID"] === pid).map(invoiceMoney);
    const rcp = r2(rows("receipts").filter(r => r["Project ID"] === pid).reduce((s, r) => s + (Number(r["Total"]) || 0), 0));
    const invoiced = r2(invs.reduce((s, x) => s + x.total, 0)), paid = r2(invs.reduce((s, x) => s + x.paid, 0)), owed = r2(invs.reduce((s, x) => s + Math.max(0, x.left), 0));
    return { invoiced: invoiced, paid: paid, owed: owed, receipts: rcp, actual: r2(paid + rcp) };
  }

  async function load() {
    hm.loading = true; hm.error = "";
    try { hm.data = await C.api("home.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { hm.loading = false; C.handleError(err); return; }
      hm.error = err.message;
    } finally { hm.loading = false; }
    if (C.parseRoute().name === ROUTE) C.render();
  }

  const ctx = {
    key: "home",
    data: () => hm.data,
    applyData: d => { hm.data = d; },
    schema: t => hm.data.schema[t],
    rows: t => rows(t),
    refLabel: (t, r) => {
      switch (t) {
        case "projects": return r["Name"];
        case "contacts": return r["Name"] + (r["Trade"] ? " · " + r["Trade"] : "");
        case "maint": return r["Job"];
        case "invoices": return [cname(r["Contact ID"]), r["Invoice Number"] ? "#" + r["Invoice Number"] : "", day(r["Date"])].filter(Boolean).join(" · ");
        case "receipts": return [r["Store"], day(r["Date"])].filter(Boolean).join(" · ");
        case "lists": return r["Value"];
        default: return r[ctx.schema(t).fields[0].name] || "";
      }
    },
    title: (t, r) => {
      switch (t) {
        case "quotes": return "Quote · " + cname(r["Contact ID"]);
        case "payments": return (r["Kind"] || "Payment") + " · " + M.money(r["Amount"]);
        case "photos": return (r["Kind"] || "Photo") + " · " + day(r["Date"]);
        case "mlog": return ((byId("maint", r["Maintenance ID"]) || {})["Job"] || "") + " · " + day(r["Date"]);
        default: return ctx.refLabel(t, r);
      }
    },
    singular: t => ({ projects: "project", photos: "photo", quotes: "quote", invoices: "invoice", payments: "payment", receipts: "receipt", contacts: "contact", maint: "maintenance job", mlog: "log entry", lists: "list value" }[t] || "entry"),
    onFormReady: (t, form) => {
      // Paid from: your Financial cards, for people who can see them.
      const pf = form.querySelector('input[name="Paid From"]');
      if (pf && rows("cards").length) {
        const cur = pf.value, sel = document.createElement("select");
        sel.name = "Paid From"; sel.id = pf.id;
        sel.innerHTML = '<option value=""></option>' + (cur && !rows("cards").some(c => c.label === cur) ? '<option selected>' + esc(cur) + '</option>' : "") +
          rows("cards").map(c => '<option' + (c.label === cur ? " selected" : "") + '>' + esc(c.label) + '</option>').join("");
        pf.replaceWith(sel);
      }
      // A job's Inventory item: pick from the items you can see.
      const it = form.querySelector('input[name="Item ID"]');
      if (t === "maint" && it && rows("items").length) {
        const cur = it.value, sel = document.createElement("select");
        sel.name = "Item ID"; sel.id = it.id;
        sel.innerHTML = '<option value=""></option>' + (cur && !rows("items").some(i => i.id === cur) ? '<option selected>' + esc(cur) + '</option>' : "") +
          rows("items").map(i => '<option value="' + esc(i.id) + '"' + (i.id === cur ? " selected" : "") + '>' + esc(i.label + (i.room ? " · " + i.room : "")) + '</option>').join("");
        it.replaceWith(sel);
      }
      // Months: ticks instead of typing.
      const mi = form.querySelector('input[name="Months"]');
      if (t === "maint" && mi && !mi.disabled) {
        const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const have = String(mi.value).split(/[,;\s]+/).map(x => x.slice(0, 3).toLowerCase());
        mi.type = "hidden";
        mi.insertAdjacentHTML("afterend", '<div class="fin-months" role="group" aria-label="Best months">' + MONTHS.map(m => '<label class="fin-month"><input type="checkbox" value="' + m + '"' + (have.indexOf(m.toLowerCase()) !== -1 ? " checked" : "") + '><span>' + m + '</span></label>').join("") + '</div>');
        const box = mi.nextElementSibling;
        box.addEventListener("change", e => { e.stopPropagation(); mi.value = $$("input:checked", box).map(x => x.value).join(", "); mi.dispatchEvent(new Event("input", { bubbles: true })); });
      }
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "home", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { hm.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) hm.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load()
  };

  // ------------------------------------------------------------------
  // Maintenance rows and the Done sheet
  // ------------------------------------------------------------------
  function jobRow(j) {
    const x = st(j["Maintenance ID"]);
    const sub = [every(j), j["Assigned To"] ? M.userName(ctx, j["Assigned To"]) : "Unassigned", x.last ? "last " + day(x.last) : ""].filter(Boolean).join(" · ");
    return '<div class="list-item pt-sched ' + esc(x.state || "") + '"><a class="body" href="#/' + ROUTE + '/job/' + encodeURIComponent(j["Maintenance ID"]) + '">' +
      '<div class="title">' + esc(j["Job"]) + '</div><div class="sub">' + esc(sub) + '</div><div class="sub pt-due">' + esc(dueText(x)) + '</div></a>' +
      (x.state === "overdue" ? '<span class="pill vh-over">Overdue</span>' : x.state === "soon" ? '<span class="pill vh-soon">Soon</span>' : "") +
      (can("mlog", "add") && x.state !== "off" ? '<button class="btn pt-given" data-hm="done" data-id="' + esc(j["Maintenance ID"]) + '">Done</button>' : "") + '</div>';
  }
  function doneSheet(id) {
    const j = byId("maint", id);
    if (!j) return;
    C.openSheet({
      title: "Done · " + j["Job"], submitLabel: "Log it",
      body: '<div class="field"><label for="hm_dd">Date</label><input type="date" id="hm_dd" name="date" value="' + esc(M.isoDay(new Date())) + '" required></div>' +
        '<div class="field"><label for="hm_dc">Cost (optional)</label><div class="suffix-wrap money-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" id="hm_dc" name="cost"></div></div>' +
        '<div class="field"><label for="hm_dn">Notes (optional)</label><input type="text" id="hm_dn" name="notes"></div>',
      onSubmit: async v => !!(await ctx.save("home.done", { id: id, date: v.date, cost: v.cost === "" ? undefined : v.cost, notes: v.notes }, "Logged as done"))
    });
  }

  // ------------------------------------------------------------------
  // Module home
  // ------------------------------------------------------------------
  function projectRow(p) {
    const m = projectMoney(p["Project ID"]);
    const sub = [p["Room"], cname(p["Contact ID"]), p["Budget"] !== "" ? "budget " + M.money(p["Budget"]) : "", m.actual ? M.money(m.actual) + " spent" : "", m.owed ? M.money(m.owed) + " owed" : ""].filter(Boolean).join(" · ");
    return '<a class="list-item' + (DONE.indexOf(p["Status"]) !== -1 ? " dim" : "") + '" href="#/' + ROUTE + '/project/' + encodeURIComponent(p["Project ID"]) + '"><span class="thumb">' + IC.hammer + '</span>' +
      '<div class="body"><div class="title">' + esc(p["Name"]) + '</div><div class="sub">' + esc(sub) + '</div></div><span class="pill">' + esc(p["Status"] || "") + '</span></a>';
  }
  function viewHome() {
    const horizon = M.isoDay(new Date(M.parseIso(today()).getTime() + (D().days || 30) * 86400000));
    const tiles = (can("projects", "add") ? tileBtn('href="#/' + ROUTE + '" role="button" data-mod-add="projects"', IC.plus, "New project", "Repair or improvement") : "") +
      (see("maintenance") ? tileBtn('href="#/' + ROUTE + '/maint"', IC.broom, "Maintenance", plural(rows("maint").filter(j => j["Active"] !== false).length, "job")) : "") +
      (see("contacts") ? tileBtn('href="#/' + ROUTE + '/contacts"', IC.people, "Contacts", plural(rows("contacts").length, "contact")) : "");
    let due = "";
    if (see("maintenance")) {
      const items = rows("maint").filter(j => { const x = st(j["Maintenance ID"]); return x.next && x.next <= horizon; }).sort((a, b) => st(a["Maintenance ID"]).next.localeCompare(st(b["Maintenance ID"]).next));
      due = section("Maintenance due", '<div class="card list">' + (items.map(jobRow).join("") || '<div class="empty">Nothing due in the next ' + plural(D().days || 30, "day") + '.</div>') + '</div>');
    }
    let open = "";
    if (see("projects")) {
      const invs = rows("invoices").map(i => Object.assign({ m: invoiceMoney(i) }, i)).filter(i => i.m.left > 0.005).sort((a, b) => String(a["Due Date"] || "9999").localeCompare(String(b["Due Date"] || "9999")));
      if (invs.length) open = section("Invoices to pay", '<div class="card list">' + invs.map(i => '<a class="list-item" href="#/' + ROUTE + '/project/' + encodeURIComponent(i["Project ID"]) + '"><span class="thumb">' + IC.invoice + '</span><div class="body">' +
        '<div class="title">' + esc(((byId("projects", i["Project ID"]) || {})["Name"] || "") + " · " + M.money(i.m.left)) + '</div><div class="sub' + (i["Due Date"] && i["Due Date"] < today() ? " wk-over" : "") + '">' +
        esc([cname(i["Contact ID"]), i["Due Date"] ? (i["Due Date"] < today() ? "Overdue since " : "Due ") + day(i["Due Date"]) : "", i.m.status].filter(Boolean).join(" · ")) + '</div></div></a>').join("") + '</div>');
    }
    const statusOrder = listVals("Project Status");
    const projs = see("projects") ? section("Projects", M.sortList({ key: "home:projects", rows: rows("projects"), rowHtml: projectRow, def: "status", tie: p => p["Name"], noun: "project", empty: "No projects yet.",
      options: [{ k: "status", label: "Status", group: p => p["Status"] || "(none)", groupOrder: statusOrder }, { k: "room", label: "Area / room", group: p => p["Room"] || "(none)" },
        { k: "name", label: "Name", value: p => p["Name"] }, { k: "start", label: "Start date", value: p => p["Start Date"] || "", dir: "desc" }, { k: "spent", label: "Spent", value: p => projectMoney(p["Project ID"]).actual, dir: "desc" }],
      subtotal: rs => { const v = rs.reduce((s, p) => s + projectMoney(p["Project ID"]).actual, 0); return v ? M.money(v) + " spent" : ""; } }),
      can("projects", "add") ? '<button class="link-btn" data-mod-add="projects">+ Add</button>' : "") : "";
    const links = [["#/" + ROUTE + "/receipts", "DIY receipts", "Store purchases for projects and maintenance", "projects"], ["#/" + ROUTE + "/lists", "Dropdown lists", "Areas, statuses, trades, stores", "projects"]]
      .filter(l => see(l[3])).map(l => '<a class="list-item" href="' + l[0] + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(l[1]) + '</div><div class="sub">' + esc(l[2]) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("");
    const html = (tiles ? '<div class="home-grid vh-tiles">' + tiles + '</div>' : "") + due + open + projs +
      (links ? section("Lists & settings", '<div class="card list">' + links + '</div>') : "") +
      (C.isAdmin() ? '<p class="hint"><a href="#/' + ROUTE + '/deleted">Deleted items</a></p>' : "");
    return { title: "Home Maintenance & Projects", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // One project
  // ------------------------------------------------------------------
  function viewProject(id) {
    const p = byId("projects", id);
    if (!p) return { title: "Project", back: true, html: '<div class="card"><div class="empty">That project isn’t here any more.</div></div>' };
    const edit = can("projects", "edit", p), m = projectMoney(id), c = contact(p["Contact ID"]);
    const statuses = listVals("Project Status");
    const addSt = edit ? M.addNew(ctx, { list: "Project Status" }) : { attrs: "", opt: "" };
    const statusSel = edit ? '<select class="wk-status" data-hm-status="' + esc(id) + '" aria-label="Status"' + addSt.attrs + '>' + (statuses.indexOf(p["Status"]) === -1 ? '<option selected>' + esc(p["Status"]) + '</option>' : "") +
      statuses.map(s => '<option' + (s === p["Status"] ? " selected" : "") + '>' + esc(s) + '</option>').join("") + addSt.opt + '</select>' : '<span class="pill">' + esc(p["Status"]) + '</span>';
    const over = p["Budget"] !== "" && m.actual > Number(p["Budget"]) + 0.005;
    const head = '<div class="card hero"><h2>' + esc(p["Name"]) + '</h2><div class="meta">' + esc([p["Project ID"], p["Room"], p["Start Date"] ? day(p["Start Date"]) + (p["End Date"] ? " – " + day(p["End Date"]) : "") : ""].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="actions">' + statusSel + (edit ? '<button class="btn" data-mod-edit="projects" data-id="' + esc(id) + '">Edit</button>' : "") + '</div></div>';
    const money = '<div class="card hk-kv vc-money"><div><span>Budget</span><b>' + (p["Budget"] !== "" ? M.money(p["Budget"]) : "—") + '</b></div><div><span>Spent</span><b class="' + (over ? "neg" : "") + '">' + M.money(m.actual) + '</b></div>' +
      '<div><span>Invoiced</span><b>' + M.money(m.invoiced) + '</b></div><div><span>Still owed</span><b class="' + (m.owed > 0.005 ? "neg" : "") + '">' + M.money(m.owed) + '</b></div></div>' +
      (m.receipts ? '<p class="hint">Spent = payments on invoices (' + esc(M.money(m.paid)) + ') + DIY receipts (' + esc(M.money(m.receipts)) + ').</p>' : "");
    const quotes = rows("quotes").filter(q => q["Project ID"] === id).sort((a, b) => ({ Accepted: 0, Pending: 1, Declined: 2 }[a["Status"]] - { Accepted: 0, Pending: 1, Declined: 2 }[b["Status"]]) || Number(a["Amount"]) - Number(b["Amount"]));
    const qHtml = '<div class="card list">' + (quotes.map(q => '<div class="list-item' + (q["Status"] === "Declined" ? " dim" : "") + '"><span class="thumb">' + IC.quote + '</span><div class="body" role="button" tabindex="0" data-mod-edit="quotes" data-id="' + esc(q["Quote ID"]) + '">' +
      '<div class="title">' + esc(cname(q["Contact ID"]) + " · " + M.money(q["Amount"])) + '</div><div class="sub">' + esc([day(q["Date"]), q["Valid Until"] ? "good until " + day(q["Valid Until"]) : "", q["File"] ? "file attached" : "", q["Includes"]].filter(Boolean).join(" · ")) + '</div></div>' +
      (q["Status"] === "Accepted" ? '<span class="pill edit">Accepted</span>' : q["Status"] === "Declined" ? '<span class="pill">Declined</span>' : can("quotes", "edit", q) && edit ? '<button class="btn" data-hm="accept" data-id="' + esc(q["Quote ID"]) + '">Accept</button>' : '<span class="pill">Pending</span>') + '</div>').join("") ||
      '<div class="empty">No quotes yet.</div>') + '</div>';
    const invs = rows("invoices").filter(i => i["Project ID"] === id).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])));
    const iHtml = '<div class="card list">' + (invs.map(i => {
      const im = invoiceMoney(i), pays = rows("payments").filter(x => x["Invoice ID"] === i["Invoice ID"]).sort((a, b) => String(a["Date"]).localeCompare(String(b["Date"])));
      return '<div class="list-item hm-inv"><span class="thumb">' + IC.invoice + '</span><div class="body"><div role="button" tabindex="0" data-mod-edit="invoices" data-id="' + esc(i["Invoice ID"]) + '">' +
        '<div class="title">' + esc([cname(i["Contact ID"]), i["Invoice Number"] ? "#" + i["Invoice Number"] : ""].filter(Boolean).join(" ") || "Invoice") + ' · ' + esc(M.money(im.total)) + '</div>' +
        '<div class="sub' + (im.left > 0.005 && i["Due Date"] && i["Due Date"] < today() ? " wk-over" : "") + '">' + esc([day(i["Date"]), im.status, im.left > 0.005 ? M.money(im.left) + " left" + (i["Due Date"] ? ", due " + day(i["Due Date"]) : "") : ""].filter(Boolean).join(" · ")) + '</div></div>' +
        (pays.length ? '<div class="hm-pays">' + pays.map(x => '<div role="button" tabindex="0" data-mod-edit="payments" data-id="' + esc(x["Payment ID"]) + '">' + esc([day(x["Date"]), x["Kind"], M.money(x["Amount"]), x["Paid From"], x["Confirmation"] ? "#" + x["Confirmation"] : ""].filter(Boolean).join(" · ")) + '</div>').join("") + '</div>' : "") + '</div>' +
        (im.left > 0.005 && can("payments", "add") ? '<button class="btn" data-hm="pay" data-id="' + esc(i["Invoice ID"]) + '" data-left="' + esc(im.left) + '">+ Payment</button>' : '<span class="pill' + (im.status === "Paid" ? " edit" : "") + '">' + esc(im.status) + '</span>') + '</div>';
    }).join("") || '<div class="empty">No invoices yet.</div>') + '</div>';
    const rcs = rows("receipts").filter(r => r["Project ID"] === id).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])));
    const rHtml = '<div class="card list">' + (rcs.map(r => '<div class="list-item" role="button" tabindex="0" data-hm="edit-receipt" data-id="' + esc(r["Receipt ID"]) + '"><span class="thumb">' + IC.invoice + '</span><div class="body">' +
      '<div class="title">' + esc(r["Store"] + " · " + day(r["Date"])) + '</div><div class="sub">' + esc(rows("rlines").filter(l => l["Receipt ID"] === r["Receipt ID"] && l["Kind"] === "Item").map(l => l["Item"]).join(", ")) + '</div></div>' +
      '<div class="vh-cost">' + esc(M.money(r["Total"])) + '</div></div>').join("") || '<div class="empty">No DIY receipts yet.</div>') + '</div>';
    const photos = rows("photos").filter(x => x["Project ID"] === id).sort((a, b) => ((HM_KIND_ORDER[a["Kind"]] ?? 1) - (HM_KIND_ORDER[b["Kind"]] ?? 1)) || String(a["Date"]).localeCompare(String(b["Date"])));
    const pHtml = photos.length ? '<div class="vc-docs">' + photos.map(x => '<div class="vc-doc">' + (x["File"] ? M.fileHtml(ctx, x["File"], "vc-doc-img") : '<div class="vc-doc-img vc-nofile">' + IC.box + '</div>') +
      '<div class="vc-doc-cap" role="button" tabindex="0" data-mod-edit="photos" data-id="' + esc(x["Photo ID"]) + '"><b>' + esc(x["Kind"]) + '</b><span>' + esc([day(x["Date"]), x["Notes"]].filter(Boolean).join(" · ")) + '</span></div></div>').join("") + '</div>'
      : '<div class="card"><div class="empty">No photos or documents yet.</div></div>';
    const reps = rows("invRepairs").filter(r => r.projectId === id);
    const photoAdd = can("photos", "add") && edit ? '<button class="link-btn vc-addphotos" data-hm="add-media" data-id="' + esc(id) + '">+ Add</button>' : "";
    const html = head + money +
      kv([["Contractor", c ? c["Name"] + (c["Trade"] ? " · " + c["Trade"] : "") : ""], ["Phone", c && c["Phone"] ? M.phoneLink(c["Phone"]) : "", true], ["What", p["Description"]]]) +
      section("Quotes", qHtml, can("quotes", "add") && edit ? '<button class="link-btn" data-hm="add" data-table="quotes" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Invoices & payments", iHtml, can("invoices", "add") && edit ? '<button class="link-btn" data-hm="add" data-table="invoices" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("DIY receipts", rHtml, can("receipts", "add") ? '<button class="link-btn" data-hm="new-receipt" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Photos & documents", pHtml, photoAdd) +
      (reps.length ? section("Inventory repairs", '<div class="card list">' + reps.map(r => '<a class="list-item" href="#/inventory/item/' + encodeURIComponent(r.itemId) + '"><span class="thumb">' + IC.box + '</span><div class="body"><div class="title">' + esc(r.item + " · " + (r.type || "Repair")) + '</div><div class="sub">' + esc([day(r.date), r.cost !== "" && r.cost !== undefined ? M.money(r.cost) : ""].filter(Boolean).join(" · ")) + '</div></div></a>').join("") + '</div>') : "") +
      (p["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(p["Notes"]) + '</div></div>') : "");
    return { title: p["Name"], back: true, html: html };
  }

  // ------------------------------------------------------------------
  // DIY receipt form (lines with Tax and Shipping, Add to Inventory)
  // ------------------------------------------------------------------
  function lineHtml(l) {
    const kind = l["Kind"] || "Item";
    if (kind !== "Item") return '<div class="wk-line wk-line-x" data-line data-kind="' + esc(kind) + '" data-id="' + esc(l["Line ID"] || "") + '">' +
      '<div class="wk-lx-l">' + esc(kind) + '</div><div class="money-wrap suffix-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" data-l="Price" value="' + esc(l["Price"] === undefined ? "" : l["Price"]) + '" aria-label="' + esc(kind) + '"></div>' +
      '<button type="button" class="icon-btn" data-hm-rm aria-label="Remove">' + ICONS.close + '</button></div>';
    return '<div class="wk-line hm-line" data-line data-kind="Item" data-id="' + esc(l["Line ID"] || "") + '">' +
      '<input type="text" class="wk-l-item" data-l="Item" placeholder="Item" value="' + esc(l["Item"] || "") + '" aria-label="Item">' +
      '<input type="number" class="wk-l-qty" data-l="Quantity" step="any" inputmode="decimal" placeholder="Qty" value="' + esc(l["Quantity"] === undefined ? "" : l["Quantity"]) + '" aria-label="Quantity">' +
      '<div class="wk-l-price money-wrap suffix-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" data-l="Price" placeholder="Price" value="' + esc(l["Price"] === undefined ? "" : l["Price"]) + '" aria-label="Price each"></div>' +
      '<button type="button" class="icon-btn wk-l-rm" data-hm-rm aria-label="Remove line">' + ICONS.close + '</button>' +
      '<label class="check wk-l-inv hm-l-inv"><input type="checkbox" data-l="Add To Inventory"' + (l["Add To Inventory"] === true ? " checked" : "") + '> Add to Inventory</label></div>';
  }
  function receiptForm(id, prefill) {
    const t = ctx.schema("receipts");
    const row = id ? byId("receipts", id) : null;
    const editable = row ? can("receipts", "edit", row) : can("receipts", "add");
    const values = Object.assign({ "Date": M.isoDay(new Date()) }, prefill || {}, row || {});
    const fld = n => t.fields.find(f => f.name === n);
    const ls = row ? rows("rlines").filter(l => l["Receipt ID"] === id).sort((a, b) => (Number(a["Sort"]) || 0) - (Number(b["Sort"]) || 0)) : [];
    const body = (row ? '<div class="meta rec-meta">' + esc(row["Receipt ID"]) + '</div>' : "") +
      ["Project ID", "Maintenance ID", "Date", "Store", "Paid From"].map(n => M.fieldHtml(ctx, "receipts", fld(n), values[n], {})).join("") +
      '<div class="field"><label>Items</label><div class="wk-lines">' + (ls.length ? ls : [{ "Kind": "Item" }]).map(lineHtml).join("") + '</div>' +
      '<div class="actions wk-line-add"><button type="button" class="btn" data-hm-addl="Item">' + ICONS.plus + 'Item</button><button type="button" class="btn" data-hm-addl="Tax">+ Tax</button><button type="button" class="btn" data-hm-addl="Shipping">+ Shipping</button></div>' +
      '<div class="wk-totals"></div><div class="hint">Tick “Add to Inventory” for things worth tracking (e.g. a new water heater): they wait in Inventory ▸ Add from receipts.</div></div>' +
      M.fieldHtml(ctx, "receipts", fld("Receipt"), values["Receipt"], {}) + M.fieldHtml(ctx, "receipts", fld("Notes"), values["Notes"], {}) +
      (row && can("receipts", "delete", row) ? '<div class="danger-zone"><button type="button" class="btn danger" data-hm-del>Delete receipt</button></div>' : "");
    let formEl;
    C.openSheet({
      title: row ? "Edit receipt" : "Add DIY receipt", body: body, submitLabel: row ? "Save" : "Add", noSubmit: !editable,
      onReady: (form, close) => {
        formEl = form;
        if (!editable) $$("input, select, textarea, button[data-hm-addl], button[data-hm-rm]", form).forEach(el => el.disabled = true);
        M.wireAddNew(ctx, "receipts", form);
        M.wireFiles(ctx, form, row ? { table: "receipts", id: id, close: close } : null, "receipts");
        ctx.onFormReady("receipts", form);
        const box = $(".wk-lines", form), tot = $(".wk-totals", form);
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
        form.addEventListener("click", async e => {
          const add = e.target.closest("[data-hm-addl]");
          if (add) {
            const k = add.dataset.hmAddl;
            if (k !== "Item" && box.querySelector('[data-kind="' + k + '"]')) { box.querySelector('[data-kind="' + k + '"] input').focus(); return; }
            box.insertAdjacentHTML("beforeend", lineHtml({ "Kind": k }));
            const items = $$('[data-line][data-kind="Item"]', box), last = k === "Item" ? items[items.length - 1] : box.lastElementChild;
            if (k === "Item" && items.length) box.insertBefore(last, box.querySelector('[data-kind="Tax"], [data-kind="Shipping"]'));
            last.querySelector("input").focus();
            totals(); return;
          }
          const rm = e.target.closest("[data-hm-rm]");
          if (rm) { rm.closest("[data-line]").remove(); totals(); return; }
          if (e.target.closest("[data-hm-del]")) {
            if (!(await M.confirmSheet({ title: "Delete receipt?", message: "Delete this receipt and its lines? An admin can bring it back.", submitLabel: "Delete", danger: true }))) return;
            try { await ctx.save("modDelete", { table: "receipts", id: id }, "Deleted"); close(); } catch (err) { toast(err.message, true); }
          }
        });
        totals();
      },
      onSubmit: async v => {
        const vals = {};
        ["Project ID", "Maintenance ID", "Date", "Store", "Paid From", "Notes"].forEach(n => { if (n in v && v[n] !== "__new__") vals[n] = v[n]; });
        const lines = $$("[data-line]", formEl).map(el => {
          const o = { "Kind": el.dataset.kind };
          if (el.dataset.id) o.id = el.dataset.id;
          $$("[data-l]", el).forEach(i => { o[i.dataset.l] = i.type === "checkbox" ? i.checked : i.value; });
          return o;
        });
        const res = await ctx.save("home.saveReceipt", { receiptId: id || undefined, values: vals, lines: lines }, row ? "Receipt saved" : "Receipt added");
        if (!res) return false;
        for (const p of M.pickedFiles(formEl)) { try { await M.uploadFile(ctx, "receipts", res.id, p.field, p.file); } catch (err) { toast(err.message, true); } }
        return true;
      }
    });
  }

  // ------------------------------------------------------------------
  // Maintenance: all jobs, one job
  // ------------------------------------------------------------------
  function viewMaint() {
    const js = rows("maint");
    return { title: "Maintenance", back: true, html: M.sortList({ key: "home:maint", rows: js, rowHtml: jobRow, def: "due", tie: j => j["Job"], noun: "job", empty: "No maintenance jobs yet.",
        options: [{ k: "due", label: "Next due", value: j => st(j["Maintenance ID"]).state === "off" ? "~" : st(j["Maintenance ID"]).next || "9999" }, { k: "room", label: "Area / room", group: j => j["Room"] || "(none)" },
          { k: "person", label: "Assigned to", group: j => j["Assigned To"] ? M.userName(ctx, j["Assigned To"]) : "Unassigned" }, { k: "name", label: "Job", value: j => j["Job"] }] }) +
      (can("maint", "add") ? '<div class="actions"><button class="btn" data-mod-add="maint">' + ICONS.plus + 'Add a job</button></div>' : "") +
      '<p class="hint">A job’s next due date counts from the last time it was logged as done. Jobs assigned to someone become a task for them a few days before.</p>' };
  }
  function viewJob(id) {
    const j = byId("maint", id);
    if (!j) return { title: "Maintenance", back: true, html: '<div class="card"><div class="empty">That job isn’t here any more.</div></div>' };
    const x = st(id);
    const logs = rows("mlog").filter(l => l["Maintenance ID"] === id).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])));
    const shown = hm.allLog[id] ? logs : logs.slice(0, 10);
    const spent = r2(logs.reduce((s, l) => s + (Number(l["Cost"]) || 0), 0) + rows("receipts").filter(r => r["Maintenance ID"] === id).reduce((s, r) => s + (Number(r["Total"]) || 0), 0));
    const html = '<div class="card hero"><h2>' + esc(j["Job"]) + '</h2><div class="meta">' + esc([id, j["Room"], every(j)].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="sub pt-due">' + esc(dueText(x)) + '</div><div class="actions">' + (can("mlog", "add") && x.state !== "off" ? '<button class="btn primary" data-hm="done" data-id="' + esc(id) + '">Done</button>' : "") +
      (can("maint", "edit", j) ? '<button class="btn" data-mod-edit="maint" data-id="' + esc(id) + '">Edit</button>' : "") + '</div></div>' +
      kv([["Assigned to", j["Assigned To"] ? M.userName(ctx, j["Assigned To"]) : "No one (no task is made)"], ["Reminder", j["Assigned To"] ? (j["Remind Days"] === "" ? 7 : j["Remind Days"]) + " days before" : ""],
        ["Inventory item", j["Item ID"] ? '<a href="#/inventory/item/' + encodeURIComponent(j["Item ID"]) + '">' + esc(itemLabel(j["Item ID"])) + '</a>' : "", true], ["Parts / supplies", j["Parts"]], ["Spent so far", spent ? M.money(spent) : ""]]) +
      (j["How To"] ? section("How to", '<div class="card"><div class="vh-notes">' + esc(j["How To"]) + '</div></div>') : "") +
      section("Log", '<div class="card list">' + (shown.map(l => '<div class="list-item" role="button" tabindex="0" data-mod-edit="mlog" data-id="' + esc(l["Log ID"]) + '"><span class="thumb">' + IC.broom + '</span><div class="body"><div class="title">' + esc(day(l["Date"])) + '</div>' +
        '<div class="sub">' + esc([l["Done By"] ? M.userName(ctx, l["Done By"]) : "", cname(l["Contact ID"]), l["Notes"], l["File"] ? "file attached" : ""].filter(Boolean).join(" · ")) + '</div></div>' + (l["Cost"] !== "" ? '<div class="vh-cost">' + esc(M.money(l["Cost"])) + '</div>' : "") + '</div>').join("") ||
        '<div class="empty">Not logged yet.</div>') + '</div>' + (logs.length > shown.length ? '<button class="link-btn" data-hm="all-log" data-id="' + esc(id) + '">Show all ' + logs.length + '</button>' : ""),
        can("mlog", "add") ? '<button class="link-btn" data-hm="add" data-table="mlog" data-id="' + esc(id) + '">+ Log</button>' : "") +
      (j["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(j["Notes"]) + '</div></div>') : "");
    return { title: j["Job"], back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Contacts
  // ------------------------------------------------------------------
  function viewContacts() {
    const cs = rows("contacts");
    return { title: "Contacts", back: true, html: (can("contacts", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-mod-add="contacts">' + ICONS.plus + 'Add contact</button></div>' : "") +
      M.sortList({ key: "home:contacts", rows: cs, def: "trade", tie: c => c["Name"], noun: "contact", empty: "No contacts yet.",
        options: [{ k: "trade", label: "Trade", group: c => c["Trade"] || "(none)" }, { k: "name", label: "Name", value: c => c["Name"] }, { k: "rating", label: "Rating", value: c => Number(c["Rating"]) || 0, dir: "desc" }],
        rowHtml: c => '<a class="list-item" href="#/' + ROUTE + '/contact/' + encodeURIComponent(c["Contact ID"]) + '"><span class="thumb">' + IC.people + '</span><div class="body"><div class="title">' + esc(c["Name"]) +
          (c["Rating"] ? ' <span class="vh-every">' + "★".repeat(Number(c["Rating"])) + '</span>' : "") + '</div><div class="sub">' + esc([c["Trade"], c["Contact Person"], c["Insured"] === true ? "insured" : ""].filter(Boolean).join(" · ")) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>' }) };
  }
  function viewContact(id) {
    const c = contact(id);
    if (!c) return { title: "Contact", back: true, html: '<div class="card"><div class="empty">That contact isn’t here any more.</div></div>' };
    const qs = rows("quotes").filter(q => q["Contact ID"] === id), invs = rows("invoices").filter(i => i["Contact ID"] === id);
    const paid = r2(invs.reduce((s, i) => s + invoiceMoney(i).paid, 0));
    const projIds = [];
    qs.concat(invs).forEach(x => { if (projIds.indexOf(x["Project ID"]) === -1) projIds.push(x["Project ID"]); });
    rows("projects").filter(p => p["Contact ID"] === id && projIds.indexOf(p["Project ID"]) === -1).forEach(p => projIds.push(p["Project ID"]));
    const jobs = rows("mlog").filter(l => l["Contact ID"] === id);
    const html = '<div class="card hero"><h2>' + esc(c["Name"]) + '</h2><div class="meta">' + esc([id, c["Trade"], c["Rating"] ? c["Rating"] + " of 5" : ""].filter(Boolean).join(" · ")) + '</div>' +
      (can("contacts", "edit", c) ? '<div class="actions"><button class="btn" data-mod-edit="contacts" data-id="' + esc(id) + '">Edit</button></div>' : "") + '</div>' +
      kv([["Contact", c["Contact Person"]], ["Phone", c["Phone"] ? M.phoneLink(c["Phone"]) : "", true], ["Email", c["Email"] ? '<a href="mailto:' + esc(c["Email"]) + '">' + esc(c["Email"]) + '</a>' : "", true],
        ["Website", c["Website"] ? '<a href="' + esc(c["Website"]) + '" target="_blank" rel="noopener">' + esc(c["Website"]) + '</a>' : "", true], ["License #", c["License Number"]], ["Insured", c["Insured"] === true ? "Yes" : ""], ["Paid so far", paid ? M.money(paid) : ""]]) +
      (projIds.length ? section("Projects", '<div class="card list">' + projIds.map(pid => byId("projects", pid)).filter(Boolean).map(projectRow).join("") + '</div>') : "") +
      (qs.length ? section("Quotes", '<div class="card list">' + qs.map(q => '<div class="list-item" role="button" tabindex="0" data-mod-edit="quotes" data-id="' + esc(q["Quote ID"]) + '"><span class="thumb">' + IC.quote + '</span><div class="body"><div class="title">' + esc(((byId("projects", q["Project ID"]) || {})["Name"] || "") + " · " + M.money(q["Amount"])) + '</div><div class="sub">' + esc([day(q["Date"]), q["Status"]].join(" · ")) + '</div></div></div>').join("") + '</div>') : "") +
      (jobs.length ? section("Maintenance done", '<div class="card list">' + jobs.map(l => '<div class="list-item"><div class="body"><div class="title">' + esc(((byId("maint", l["Maintenance ID"]) || {})["Job"] || "") + " · " + day(l["Date"])) + '</div></div>' + (l["Cost"] !== "" ? '<div class="vh-cost">' + esc(M.money(l["Cost"])) + '</div>' : "") + '</div>').join("") + '</div>') : "") +
      (c["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(c["Notes"]) + '</div></div>') : "");
    return { title: c["Name"], back: true, html: html };
  }

  function viewReceipts() {
    const rs = rows("receipts");
    return { title: "DIY receipts", back: true, html: (can("receipts", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-hm="new-receipt">' + ICONS.plus + 'Add receipt</button></div>' : "") +
      M.sortList({ key: "home:receipts", rows: rs, def: "date", tie: r => r["Date"], noun: "receipt", empty: "No DIY receipts yet.",
        options: [{ k: "date", label: "Date", value: r => r["Date"], dir: "desc" }, { k: "store", label: "Store", group: r => r["Store"] }, { k: "project", label: "Project", group: r => ((byId("projects", r["Project ID"]) || {})["Name"]) || ((byId("maint", r["Maintenance ID"]) || {})["Job"]) || "(none)" }, { k: "total", label: "Total", value: r => Number(r["Total"]) || 0, dir: "desc" }],
        subtotal: list => { const v = list.reduce((s, r) => s + (Number(r["Total"]) || 0), 0); return v ? M.money(v) : ""; },
        rowHtml: r => '<div class="list-item" role="button" tabindex="0" data-hm="edit-receipt" data-id="' + esc(r["Receipt ID"]) + '"><span class="thumb">' + IC.invoice + '</span><div class="body"><div class="title">' + esc(r["Store"] + " · " + day(r["Date"])) + '</div>' +
          '<div class="sub">' + esc([((byId("projects", r["Project ID"]) || {})["Name"]) || ((byId("maint", r["Maintenance ID"]) || {})["Job"]) || "", rows("rlines").filter(l => l["Receipt ID"] === r["Receipt ID"] && l["Kind"] === "Item").map(l => l["Item"]).join(", ")].filter(Boolean).join(" · ")) + '</div></div><div class="vh-cost">' + esc(M.money(r["Total"])) + '</div></div>' }) };
  }

  function viewLists() {
    const names = ["Area", "Project Status", "Trade", "Store"];
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + names.map(n => '<a class="list-item" href="#/' + ROUTE + '/list/' + encodeURIComponent(n) + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(n) + '</div>' +
      '<div class="sub">' + esc(listVals(n).join(", ") || "Empty") + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' };
  }

  function view(args) {
    M.current = ctx;
    if (hm.error) return { title: "Home Maintenance & Projects", back: true, html: '<div class="card"><div class="empty">' + esc(hm.error) + '</div></div><div class="actions"><button class="btn" data-hm="retry">Try again</button></div>' };
    if (!hm.data) {
      if (!hm.loading) load();
      return { title: "Home Maintenance & Projects", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "project": return viewProject(args[1]);
      case "maint": return viewMaint();
      case "job": return viewJob(args[1]);
      case "contacts": return viewContacts();
      case "contact": return viewContact(args[1]);
      case "receipts": return viewReceipts();
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1] });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule(ROUTE, view, () => { hm.data = null; hm.loading = false; M.clearDeleted("home"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  document.addEventListener("click", async e => {
    if (e.target.closest("[data-act='refresh']") && C.parseRoute().name === ROUTE) { hm.data = null; M.clearDeleted("home"); }
    const el = e.target.closest("[data-hm]");
    if (!el || el.tagName === "INPUT" || C.parseRoute().name !== ROUTE) return;
    const d = el.dataset;
    switch (d.hm) {
      case "retry": hm.error = ""; C.render(); break;
      case "done": doneSheet(d.id); break;
      case "all-log": hm.allLog[d.id] = true; C.render(); break;
      case "add-media":
        M.addMedia({ title: "Add to this project", kindLabel: "What is it?", kinds: ["Before", "Progress", "After", "Document"], kind: "Progress",
          previewName: k => M.fileNamePreview(ctx, "photos", "File", "", { "Project ID": d.id, "Kind": k, "Date": M.isoDay(new Date()) }) })
          .then(r => { if (r) projectMedia(d.id, r.kind, r.files, r.name); });
        break;
      case "new-receipt": receiptForm("", d.id ? { "Project ID": d.id } : {}); break;
      case "edit-receipt": receiptForm(d.id); break;
      case "add": {
        const pre = { quotes: { "Project ID": d.id, "Date": M.isoDay(new Date()) }, invoices: { "Project ID": d.id, "Date": M.isoDay(new Date()), "Contact ID": (byId("projects", d.id) || {})["Contact ID"] || "" },
          mlog: { "Maintenance ID": d.id, "Date": M.isoDay(new Date()), "Done By": C.state.me.id } }[d.table] || {};
        const hide = { quotes: ["Project ID", "Status"], invoices: ["Project ID"], mlog: ["Maintenance ID"] }[d.table] || [];
        M.recordForm(ctx, d.table, "", { prefill: pre, hide: hide, title: { quotes: "Add quote", invoices: "Add invoice", mlog: "Log it" }[d.table] });
        break;
      }
      case "pay":
        M.recordForm(ctx, "payments", "", { prefill: { "Invoice ID": d.id, "Date": M.isoDay(new Date()), "Amount": d.left, "Kind": "Progress" }, hide: ["Invoice ID"], title: "Add payment" });
        break;
      case "accept": {
        const q = byId("quotes", d.id);
        if (!(await M.confirmSheet({ title: "Accept this quote?", message: cname(q["Contact ID"]) + " for " + M.money(q["Amount"]) + " becomes the project's budget and contractor; the other quotes are marked declined.", submitLabel: "Accept" }))) return;
        try { await ctx.save("home.acceptQuote", { id: d.id }, "Quote accepted"); } catch (err) { toast(err.message, true); }
        break;
      }
    }
  });
  document.addEventListener("change", async e => {
    const t = e.target;
    if (!t || !t.dataset || C.parseRoute().name !== ROUTE) return;
    if (t.dataset.hmStatus) {
      try { await ctx.save("modUpdate", { table: "projects", id: t.dataset.hmStatus, values: { "Status": t.value } }, "Status: " + t.value); } catch (err) { toast(err.message, true); C.render(); }
    }
    if (t.dataset.hmPhotos && t.files && t.files.length) { const files = Array.from(t.files); t.value = ""; projectMedia(t.dataset.hmPhotos, t.dataset.kind || "Progress", files); }
  });
  // Project photos & documents: each file is its own entry of the chosen kind.
  async function projectMedia(pid, kind, files, name) {
      const noun = files.every(f => /^image\//.test(f.type)) ? "photo" : "file";
      const bar = document.createElement("div");
      bar.className = "vc-upload"; bar.setAttribute("role", "status");
      document.body.appendChild(bar);
      const ready = [];
      let added = 0, failed = 0;
      for (let i = 0; i < files.length; i++) { bar.textContent = "Getting " + noun + " " + (i + 1) + " of " + files.length + " ready…"; try { ready.push(await M.prepareFile(files[i])); } catch (err) { failed++; } }
      for (let i = 0; i < ready.length; i++) {
        bar.textContent = "Uploading " + noun + " " + (i + 1) + " of " + ready.length + " – keep the app open";
        try {
          const r = await C.api("modAdd", { module: "home", table: "photos", values: { "Project ID": pid, "Kind": kind, "Date": M.isoDay(new Date()) } });
          await C.api("home.upload", { module: "home", table: "photos", id: r.id, field: "File", file: ready[i], name: ready.length === 1 ? name || "" : "" });
          added++;
        } catch (err) { failed++; }
      }
      try { await load(); } catch (x) { /* shown on the next screen */ }
      bar.remove();
      C.render();
      toast(failed ? added + " of " + files.length + " " + noun + "s added; " + plural(failed, noun) + " didn't upload — add " + (failed === 1 ? "it" : "them") + " again." : plural(added, noun) + " added", !!failed);
  }
  const HM_KIND_ORDER = { Before: 0, Progress: 1, After: 2, Document: 3 };
})();
