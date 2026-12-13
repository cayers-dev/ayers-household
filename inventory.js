/* Ayers Household - Inventory screens
 * Inventory home (items with search and sorting, receipt lines waiting to be added), one item
 * (details, warranty, files, repair history), "Add from one receipt" (several items sharing a
 * store, date and receipt), the insurance report (value by room and category, printable list),
 * and the lists (service providers, dropdowns). Data comes from inventory.load; simple adds and
 * edits use the shared module engine (modules.js).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, $$, toast, ICONS, svg, section, plural } = C;

  const iv = { data: null, loading: false, error: "", q: "", allRep: {} };
  const IC = {
    box: svg('<path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4"/><path d="M12 11.5v9"/>'),
    receipt: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h4"/>'),
    wrench: svg('<path d="M14.5 6.5a4 4 0 0 0 5 5l-8 8a2.1 2.1 0 0 1-3-3l8-8a4 4 0 0 1-2-2z"/>'),
    shield: svg('<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>'),
    chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>')
  };
  const CLOSED = ["Sold", "Disposed", "Donated", "Lost", "Stolen"];

  const D = () => iv.data;
  const rows = t => (D() && D()[t]) || [];
  const byId = (t, id) => { const s = ctx.schema(t); return s ? rows(t).find(r => r[s.id] === id) || null : null; };
  const see = a => M.can(ctx, a, "view");
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);
  const day = s => s ? M.fmtDay(s, { weekday: undefined, year: "numeric" }) : "";
  const today = () => D().today;
  const active = it => CLOSED.indexOf(String(it["Status"] || "Active")) === -1;
  const qty = it => it["Quantity"] === "" || it["Quantity"] === undefined ? 1 : Number(it["Quantity"]) || 0;
  const value = it => Math.round(qty(it) * (it["Replacement Value"] !== "" && it["Replacement Value"] !== undefined ? Number(it["Replacement Value"]) : Number(it["Price"]) || 0) * 100) / 100;
  const warrantyEnd = it => [it["Warranty Ends"], it["Extended Warranty Ends"]].filter(d => d && d >= today()).sort().pop() || "";
  const daysTo = iso => Math.round((M.parseIso(iso) - M.parseIso(today())) / 86400000);
  const provider = id => (byId("providers", id) || {})["Name"] || "";
  const thumb = it => it["Photo"] ? M.fileHtml(ctx, it["Photo"], "thumb") : '<span class="thumb">' + IC.box + '</span>';
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const tileBtn = (attrs, icon, label, info) => '<a class="home-link" ' + attrs + '><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
    (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';
  const repairsOf = id => rows("repairs").filter(r => r["Item ID"] === id);
  const spent = id => Math.round(repairsOf(id).filter(r => r["Covered"] !== true).reduce((s, r) => s + (Number(r["Cost"]) || 0), 0) * 100) / 100;

  async function load() {
    iv.loading = true; iv.error = "";
    try { iv.data = await C.api("inventory.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { iv.loading = false; C.handleError(err); return; }
      iv.error = err.message;
    } finally { iv.loading = false; }
    if (C.parseRoute().name === "inventory") C.render();
  }

  const ctx = {
    key: "inventory",
    data: () => iv.data,
    applyData: d => { iv.data = d; },
    schema: t => iv.data.schema[t],
    rows: t => rows(t),
    refLabel: (t, r) => {
      switch (t) {
        case "items": return r["Item ID"] + " " + r["Name"];
        case "providers": return r["Name"] + (r["Type"] ? " · " + r["Type"] : "");
        case "lists": return r["Value"];
        default: return r[ctx.schema(t).fields[0].name] || "";
      }
    },
    title: (t, r) => t === "repairs" ? (r["Type"] || "Repair") + " · " + day(r["Date"]) : t === "items" ? r["Name"] : ctx.refLabel(t, r),
    singular: t => ({ items: "item", repairs: "repair or service", providers: "service provider", lists: "list value" }[t] || "entry"),
    onFormReady: (t, form) => {
      // A repair links to a Home project: pick it from the projects you can see.
      if (t === "repairs" && rows("projects").length) {
        const inp = form.querySelector('input[name="Project ID"]');
        if (inp) {
          const cur = inp.value;
          const sel = document.createElement("select");
          sel.name = "Project ID"; sel.id = inp.id;
          sel.innerHTML = '<option value=""></option>' + (cur && !rows("projects").some(p => p.id === cur) ? '<option selected>' + esc(cur) + '</option>' : "") +
            rows("projects").map(p => '<option value="' + esc(p.id) + '"' + (p.id === cur ? " selected" : "") + '>' + esc(p.label + (p.status ? " · " + p.status : "")) + '</option>').join("");
          inp.replaceWith(sel);
          const hint = sel.closest(".field") && sel.closest(".field").querySelector(".hint");
          if (hint) hint.textContent = "Optional: the Home Maintenance & Projects project this was part of";
        }
      }
      if (t === "items") {
        // Sold / gone details only when the status says so.
        const sync = () => {
          const s = (form.querySelector('[name="Status"]') || {}).value, gone = CLOSED.indexOf(s) !== -1;
          ["Status Date", "Sale Amount"].forEach(n => { const f = form.querySelector('[name="' + n + '"]'), w = f && f.closest(".field"); if (w) w.hidden = !gone || (n === "Sale Amount" && s !== "Sold"); });
        };
        form.addEventListener("change", sync); sync();
      }
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "inventory", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { iv.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) iv.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load()
  };

  // ------------------------------------------------------------------
  // Home: tiles, receipts waiting, items
  // ------------------------------------------------------------------
  function itemRow(it) {
    const end = warrantyEnd(it), d = end ? daysTo(end) : null;
    const sub = [[it["Brand"], it["Model"]].filter(Boolean).join(" "), it["Room"], qty(it) > 1 ? "× " + qty(it) : "", see("reports") && value(it) ? M.money(value(it)) : "", !active(it) ? it["Status"] : ""].filter(Boolean).join(" · ");
    return '<a class="list-item' + (active(it) ? "" : " dim") + '" href="#/inventory/item/' + encodeURIComponent(it["Item ID"]) + '">' + thumb(it) +
      '<div class="body"><div class="title">' + esc(it["Name"]) + '</div><div class="sub">' + esc(sub) + '</div></div>' +
      (active(it) && d !== null && d <= (D().days || 30) ? '<span class="pill vh-soon">Warranty ' + (d <= 0 ? "ends today" : "ends in " + plural(d, "day")) + '</span>' : "") + '</a>';
  }
  function pendingHtml() {
    const ps = rows("pending");
    if (!ps.length || !can("items", "add")) return "";
    return section("Add from receipts (" + ps.length + ")", '<div class="card list">' + ps.map(p => '<div class="list-item"><span class="thumb">' + IC.receipt + '</span><div class="body"><div class="title">' + esc(p.item) + '</div>' +
      '<div class="sub">' + esc([p.store, day(p.date), p.price !== "" && p.price !== undefined ? M.money(p.price) + (Number(p.quantity) > 1 ? " × " + p.quantity : "") : "", p.source].filter(Boolean).join(" · ")) + '</div></div>' +
      '<button class="btn primary" data-inv="from-receipt" data-key="' + esc(p.key) + '">Add</button><button class="link-btn" data-inv="skip-receipt" data-key="' + esc(p.key) + '">Skip</button></div>').join("") + '</div>' +
      '<p class="hint">Lines ticked “Add to Inventory” on a Work or Home receipt. Add makes the item with the name, store, date, price and receipt filled in.</p>');
  }
  function viewHome() {
    const all = rows("items"), live = all.filter(active), gone = all.filter(it => !active(it));
    const q = iv.q.trim().toLowerCase();
    const match = it => !q || [it["Item ID"], it["Name"], it["Brand"], it["Model"], it["Serial Number"], it["Room"], it["Category"]].some(x => String(x || "").toLowerCase().indexOf(q) !== -1);
    const total = live.reduce((s, it) => s + value(it), 0);
    const tiles = (can("items", "add") ? tileBtn('href="#/inventory" role="button" data-mod-add="items"', IC.plus, "Add item", "One item") +
        tileBtn('href="#/inventory" role="button" data-inv="add-many"', IC.receipt, "Add from one receipt", "Several items, same store and receipt") : "") +
      (see("reports") ? tileBtn('href="#/inventory/report"', IC.chart, "Insurance report", M.money(total) + " · " + plural(live.length, "item")) : "");
    const search = '<div class="field inv-search"><input type="search" placeholder="Search name, brand, model, serial #, room…" value="' + esc(iv.q) + '" data-inv-q aria-label="Search items"></div>';
    const list = M.sortList({ key: "inventory:items", rows: live.filter(match), rowHtml: itemRow, def: "room", tie: it => it["Name"], noun: "item", empty: q ? "No items match “" + iv.q + "”." : "No items yet.",
      options: [{ k: "room", label: "Room", group: it => it["Room"] || "(no room)" }, { k: "category", label: "Category", group: it => it["Category"] || "(no category)" },
        { k: "name", label: "Name", value: it => it["Name"] }, { k: "purchased", label: "Purchase date", value: it => it["Purchase Date"] || "", dir: "desc" },
        { k: "warranty", label: "Warranty ends", value: it => warrantyEnd(it) || "9999" }, { k: "person", label: "Assigned to", group: it => it["Assigned To"] ? M.userName(ctx, it["Assigned To"]) : "(no one)" }]
        .concat(see("reports") ? [{ k: "value", label: "Value", value: it => value(it), dir: "desc" }] : []),
      subtotal: see("reports") ? rs => { const v = rs.reduce((s, it) => s + value(it), 0); return v ? M.money(v) : ""; } : null });
    const links = [["#/inventory/providers", "Service providers", "Who repairs or services things", "repairs"], ["#/inventory/lists", "Dropdown lists", "Categories, rooms, stores, statuses…", "items"]]
      .filter(l => see(l[3])).map(l => '<a class="list-item" href="' + l[0] + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(l[1]) + '</div><div class="sub">' + esc(l[2]) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("");
    const html = (tiles ? '<div class="home-grid vh-tiles">' + tiles + '</div>' : "") + pendingHtml() +
      section("Items", search + list) +
      (gone.length ? section("Sold, gone or given away", '<div class="card list">' + gone.filter(match).map(itemRow).join("") + '</div>') : "") +
      (links ? section("Lists & settings", '<div class="card list">' + links + '</div>') : "") +
      (C.isAdmin() ? '<p class="hint"><a href="#/inventory/deleted">Deleted items</a></p>' : "");
    return { title: "Inventory", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // One item
  // ------------------------------------------------------------------
  function viewItem(id) {
    const it = byId("items", id);
    if (!it) return { title: "Item", back: true, html: '<div class="card"><div class="empty">That item isn’t here any more.</div></div>' };
    const f = n => M.shownValue(ctx, ctx.schema("items").fields.find(x => x.name === n), it[n]);
    const end = warrantyEnd(it), d = end ? daysTo(end) : null;
    const wText = (ends, label) => ends ? day(ends) + (ends < today() ? " (ended)" : " (" + (ends === today() ? "ends today" : plural(daysTo(ends), "day") + " left") + ")") : "";
    const head = '<div class="card hero vh-hero">' + (it["Photo"] ? M.fileHtml(ctx, it["Photo"], "vh-photo") : "") +
      '<h2>' + esc(it["Name"]) + '</h2><div class="meta">' + esc([it["Item ID"], [it["Brand"], it["Model"]].filter(Boolean).join(" "), it["Room"], active(it) ? "" : it["Status"]].filter(Boolean).join(" · ")) + '</div>' +
      (active(it) && d !== null && d <= (D().days || 30) ? '<div class="vc-note">Warranty ends ' + esc(day(end)) + ' — file any claim before then.</div>' : "") +
      (can("items", "edit", it) ? '<div class="actions"><button class="btn" data-mod-edit="items" data-id="' + esc(id) + '">Edit</button></div>' : "") + '</div>';
    const files = [["Photo", "Photo"], ["Label Photo", "Model / serial label"], ["Receipt", "Receipt"], ["Manual File", "Manual"]].filter(x => it[x[0]]);
    const filesHtml = files.length || it["Manual Link"] ? section("Photos & files", '<div class="vc-docs">' + files.map(x => '<div class="vc-doc">' + M.fileHtml(ctx, it[x[0]], "vc-doc-img") + '<div class="vc-doc-cap"><b>' + esc(x[1]) + '</b></div></div>').join("") + '</div>' +
      (it["Manual Link"] ? '<p><a href="' + esc(it["Manual Link"]) + '" target="_blank" rel="noopener">Open the online manual</a></p>' : "")) : "";
    const reps = repairsOf(id).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])));
    const shown = iv.allRep[id] ? reps : reps.slice(0, 8);
    const repHtml = see("repairs") ? section("Repairs & service" + (spent(id) ? " · " + M.money(spent(id)) + " spent" : ""), '<div class="card list">' + (shown.map(r => '<div class="list-item" role="button" tabindex="0" data-mod-edit="repairs" data-id="' + esc(r["Repair ID"]) + '"><span class="thumb">' + IC.wrench + '</span><div class="body">' +
        '<div class="title">' + esc((r["Type"] || "Repair") + " · " + day(r["Date"])) + '</div><div class="sub">' + esc([provider(r["Provider ID"]), r["Covered"] === true ? "covered by warranty" : "", r["Project ID"] ? "project " + r["Project ID"] : "", r["Notes"]].filter(Boolean).join(" · ")) + '</div></div>' +
        (r["Cost"] !== "" ? '<div class="vh-cost">' + esc(M.money(r["Cost"])) + '</div>' : "") + '</div>').join("") || '<div class="empty">No repairs or service yet.</div>') + '</div>' +
        (reps.length > shown.length ? '<button class="link-btn" data-inv="all-rep" data-id="' + esc(id) + '">Show all ' + reps.length + '</button>' : ""),
      can("repairs", "add") ? '<button class="link-btn" data-inv="add-repair" data-id="' + esc(id) + '">+ Add</button>' : "") : "";
    const html = head +
      section("Details", kv([["Category", it["Category"]], ["Serial #", it["Serial Number"]], ["Assigned to", it["Assigned To"] ? M.userName(ctx, it["Assigned To"]) : ""], ["Quantity", qty(it) > 1 ? String(qty(it)) : ""],
        ["Purchased", [day(it["Purchase Date"]), it["Store"], it["Price"] !== "" ? M.money(it["Price"]) + (qty(it) > 1 ? " each" : "") : ""].filter(Boolean).join(" · ")],
        ["Replacement value", it["Replacement Value"] !== "" ? M.money(it["Replacement Value"]) + (qty(it) > 1 ? " each" : "") : ""],
        ["Warranty", wText(it["Warranty Ends"])], ["Extended warranty", [it["Extended Warranty"], it["Extended Plan Number"] ? "plan " + it["Extended Plan Number"] : "", wText(it["Extended Warranty Ends"])].filter(Boolean).join(" · ")],
        ["Status", active(it) ? "" : [it["Status"], day(it["Status Date"]), it["Sale Amount"] !== "" ? "for " + M.money(it["Sale Amount"]) : ""].filter(Boolean).join(" · ")], ["Added from", it["Source"]]]) ||
        '<div class="card"><div class="empty">No details yet.</div></div>') +
      filesHtml + repHtml +
      (it["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(it["Notes"]) + '</div></div>') : "");
    return { title: it["Name"], back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Several items from one receipt
  // ------------------------------------------------------------------
  function addManyForm() {
    const t = ctx.schema("items"), fld = n => t.fields.find(f => f.name === n);
    const line = () => '<div class="inv-line" data-line><input type="text" data-l="Name" placeholder="Item" aria-label="Item">' +
      '<input type="text" data-l="Brand" placeholder="Brand" aria-label="Brand"><input type="text" data-l="Model" placeholder="Model" aria-label="Model">' +
      '<input type="number" data-l="Quantity" placeholder="Qty" min="1" step="1" inputmode="numeric" aria-label="Quantity">' +
      '<input type="number" data-l="Price" placeholder="Price" step="0.01" inputmode="decimal" aria-label="Price each">' +
      '<input type="date" data-l="Warranty Ends" aria-label="Warranty ends" title="Warranty ends">' +
      '<button type="button" class="icon-btn" data-inv-rm aria-label="Remove line">' + ICONS.close + '</button></div>';
    const body = ["Purchase Date", "Store", "Room", "Category", "Assigned To"].map(n => M.fieldHtml(ctx, "items", fld(n), n === "Purchase Date" ? M.isoDay(new Date()) : "", {})).join("") +
      '<div class="field"><label>Items</label><div class="hint">Item · brand · model · quantity · price each · warranty ends</div><div class="inv-lines">' + line() + line() + '</div>' +
      '<div class="actions"><button type="button" class="btn" data-inv-addl>' + ICONS.plus + 'Item</button></div></div>' +
      '<div class="field"><label>Receipt</label>' + M.filePicker("Receipt", "Add receipt photo or PDF") + '<div class="hint">Saved once and put on every item.</div></div>';
    let formEl;
    C.openSheet({
      title: "Add from one receipt", body: body, submitLabel: "Add items",
      onReady: form => {
        formEl = form;
        M.wireAddNew(ctx, "items", form);
        M.wireFiles(ctx, form, null, "items");
        form.addEventListener("click", e => {
          if (e.target.closest("[data-inv-addl]")) { $(".inv-lines", form).insertAdjacentHTML("beforeend", line()); $(".inv-lines [data-line]:last-child input", form).focus(); }
          const rm = e.target.closest("[data-inv-rm]"); if (rm && $$(".inv-lines [data-line]", form).length > 1) rm.closest("[data-line]").remove();
        });
      },
      onSubmit: async v => {
        const shared = {};
        ["Purchase Date", "Store", "Room", "Category", "Assigned To"].forEach(n => { if (v[n] && v[n] !== "__new__") shared[n] = v[n]; });
        const items = $$(".inv-lines [data-line]", formEl).map(el => { const o = {}; $$("[data-l]", el).forEach(i => { if (i.value !== "") o[i.dataset.l] = i.value; }); return o; }).filter(o => o["Name"]);
        if (!items.length) { toast("Add at least one item.", true); return false; }
        const res = await ctx.save("inventory.addMany", { values: shared, items: items }, r => plural(r.ids.length, "item") + " added");
        if (!res) return false;
        const pick = M.pickedFiles(formEl).find(p => p.field === "Receipt");
        if (pick && res.ids.length) {
          try {
            await M.uploadFile(ctx, "items", res.ids[0], "Receipt", pick.file);
            if (res.ids.length > 1) await ctx.save("inventory.shareFile", { fromId: res.ids[0], toIds: res.ids.slice(1), field: "Receipt" }, "Receipt on every item");
          } catch (err) { toast(err.message, true); }
        }
        return true;
      }
    });
  }

  // ------------------------------------------------------------------
  // Insurance report
  // ------------------------------------------------------------------
  function viewReport() {
    if (!see("reports")) return { title: "Insurance report", back: true, html: '<div class="card"><div class="empty">You don’t have access to the insurance report.</div></div>' };
    const live = rows("items").filter(active);
    const total = live.reduce((s, it) => s + value(it), 0);
    const by = key => {
      const m = {};
      live.forEach(it => { const k = it[key] || (key === "Room" ? "(no room)" : "(no category)"); m[k] = m[k] || { n: 0, v: 0 }; m[k].n += qty(it); m[k].v += value(it); });
      return Object.keys(m).sort((a, b) => m[b].v - m[a].v || a.localeCompare(b)).map(k => '<div class="list-item"><div class="body"><div class="title">' + esc(k) + '</div><div class="sub">' + esc(plural(m[k].n, "item")) + '</div></div><div class="vh-cost">' + esc(M.money(Math.round(m[k].v * 100) / 100)) + '</div></div>').join("");
    };
    const order = live.slice().sort((a, b) => String(a["Room"] || "~").localeCompare(String(b["Room"] || "~")) || value(b) - value(a));
    let lastRoom = null;
    const listHtml = order.map(it => {
      const head = it["Room"] !== lastRoom ? '<h3 class="inv-room">' + esc(it["Room"] || "(no room)") + '</h3>' : "";
      lastRoom = it["Room"];
      return head + '<div class="inv-rep-item">' + (it["Photo"] ? M.fileHtml(ctx, it["Photo"], "inv-rep-photo") : '<div class="inv-rep-photo inv-nophoto">' + IC.box + '</div>') +
        '<div class="inv-rep-text"><b>' + esc(it["Item ID"] + " " + it["Name"]) + (qty(it) > 1 ? " × " + qty(it) : "") + '</b>' +
        '<span>' + esc([[it["Brand"], it["Model"]].filter(Boolean).join(" "), it["Serial Number"] ? "Serial " + it["Serial Number"] : "", it["Category"]].filter(Boolean).join(" · ")) + '</span>' +
        '<span>' + esc([it["Purchase Date"] ? "Bought " + day(it["Purchase Date"]) : "", it["Store"], it["Price"] !== "" ? M.money(it["Price"]) + (qty(it) > 1 ? " each" : "") : "", it["Receipt"] ? "receipt on file" : "no receipt"].filter(Boolean).join(" · ")) + '</span></div>' +
        '<div class="inv-rep-val">' + esc(M.money(value(it))) + '</div></div>';
    }).join("");
    const html = '<div class="card hero inv-rep-hero"><div class="meta">Ayers Household · Inventory · ' + esc(day(today())) + '</div><h2>' + esc(M.money(Math.round(total * 100) / 100)) + '</h2><div class="meta">' + esc(plural(live.reduce((s, it) => s + qty(it), 0), "item")) + ' · replacement value where entered, otherwise purchase price</div>' +
        '<div class="actions no-print"><button class="btn primary" data-inv="print">Print / save as PDF</button></div></div>' +
      section("By room", '<div class="card list">' + (by("Room") || '<div class="empty">No items yet.</div>') + '</div>') +
      section("By category", '<div class="card list">' + (by("Category") || '<div class="empty">No items yet.</div>') + '</div>') +
      section("Item list", '<div class="card inv-rep-list">' + (listHtml || '<div class="empty">No items yet.</div>') + '</div>');
    return { title: "Insurance report", back: true, html: html };
  }

  function viewLists() {
    const names = ["Category", "Room", "Store", "Status", "Provider Type"];
    const vals = n => rows("lists").filter(l => l["List"] === n && l["Active"] !== false).map(l => l["Value"]);
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + names.map(n => '<a class="list-item" href="#/inventory/list/' + encodeURIComponent(n) + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(n) + '</div>' +
      '<div class="sub">' + esc(vals(n).join(", ") || "Empty") + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' };
  }

  function view(args) {
    M.current = ctx;
    if (iv.error) return { title: "Inventory", back: true, html: '<div class="card"><div class="empty">' + esc(iv.error) + '</div></div><div class="actions"><button class="btn" data-inv="retry">Try again</button></div>' };
    if (!iv.data) {
      if (!iv.loading) load();
      return { title: "Inventory", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "item": return viewItem(args[1]);
      case "report": return viewReport();
      case "providers": return M.listView(ctx, { table: "providers", title: "Service providers", label: r => r["Name"], sorts: [{ k: "type", label: "Type", group: r => r["Type"] }], subHtml: r => [esc(r["Type"] || ""), r["Phone"] ? M.phoneLink(r["Phone"]) : ""].filter(Boolean).join(" · ") });
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1] });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("inventory", view, () => { iv.data = null; iv.loading = false; M.clearDeleted("inventory"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  let qTimer;
  document.addEventListener("input", e => {
    if (!e.target.matches || !e.target.matches("[data-inv-q]") || C.parseRoute().name !== "inventory") return;
    iv.q = e.target.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      const pos = e.target.selectionStart;
      C.render();
      const el = $("[data-inv-q]");
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } }
    }, 200);
  });
  document.addEventListener("click", async e => {
    if (e.target.closest("[data-act='refresh']") && C.parseRoute().name === "inventory") { iv.data = null; M.clearDeleted("inventory"); }
    const el = e.target.closest("[data-inv]");
    if (!el || C.parseRoute().name !== "inventory") return;
    const d = el.dataset;
    switch (d.inv) {
      case "retry": iv.error = ""; C.render(); break;
      case "add-many": e.preventDefault(); addManyForm(); break;
      case "add-repair": M.recordForm(ctx, "repairs", "", { prefill: { "Item ID": d.id, "Date": M.isoDay(new Date()) }, hide: ["Item ID"], title: "Repair or service · " + ((byId("items", d.id) || {})["Name"] || "") }); break;
      case "all-rep": iv.allRep[d.id] = true; C.render(); break;
      case "print": window.print(); break;
      case "from-receipt": {
        el.disabled = true;
        try { const r = await ctx.save("inventory.fromReceipt", { key: d.key }, "Added to Inventory"); if (r && r.id) location.hash = "#/inventory/item/" + encodeURIComponent(r.id); }
        catch (err) { el.disabled = false; toast(err.message, true); }
        break;
      }
      case "skip-receipt":
        if (!(await M.confirmSheet({ title: "Skip this line?", message: "It won't wait here any more (its “Add to Inventory” tick comes off).", submitLabel: "Skip" }))) return;
        try { await ctx.save("inventory.skipReceipt", { key: d.key }, "Skipped"); } catch (err) { toast(err.message, true); }
        break;
    }
  });
})();
