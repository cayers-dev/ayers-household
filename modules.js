/* Ayers Household - shared module screens
 * Forms built from each table's layout (sent by the server), dropdown lists with "+ Add new…",
 * list managers (chores, venues, list values...), and the admin's Deleted items screen.
 * Every module uses these so the same action looks and works the same everywhere.
 */
(function () {
  "use strict";
  const C = window.HH_CORE;
  const { esc, $, $$, toast, openSheet, ICONS } = C;

  // ------------------------------------------------------------------
  // Formatting
  // ------------------------------------------------------------------
  const money = n => (n === "" || n === null || n === undefined || isNaN(Number(n))) ? "" :
    (Number(n) < 0 ? "-$" : "$") + Math.abs(Number(n)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const parseIso = s => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; };
  const isoDay = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  function fmtDay(s, opts) {
    const d = parseIso(s); if (!d) return s || "";
    return d.toLocaleDateString(undefined, Object.assign({ weekday: "short", month: "short", day: "numeric" }, opts || {}));
  }
  function fmtTime(s) {
    const m = /T(\d{2}):(\d{2})/.exec(String(s || "")); if (!m) return "";
    const h = +m[1]; return ((h % 12) || 12) + ":" + m[2] + (h < 12 ? " AM" : " PM");
  }
  // Phone: stored as digits; shown (###) ###-####, extra digits as an extension; tap to call.
  function phoneDigits(v) { const raw = String(v || "").trim(); let d = raw.replace(/\D/g, ""); if (/^\+?1[\s\-.(]/.test(raw) || /^\+1/.test(raw) || (d.length === 11 && d[0] === "1")) d = d.slice(1); return d; }
  function phone(v) {
    const d = phoneDigits(v);
    if (d.length < 10) return String(v || "");
    return "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6, 10) + (d.length > 10 ? " x" + d.slice(10) : "");
  }
  function phoneLink(v) {
    const d = phoneDigits(v);
    if (!d) return "";
    const href = d.length >= 10 ? "+1" + d.slice(0, 10) + (d.length > 10 ? "," + d.slice(10) : "") : d;
    return '<a class="tel-link" href="tel:' + esc(href) + '">' + esc(phone(v)) + '</a>';
  }
  const fmtDayTime = s => fmtDay(s) + (fmtTime(s) ? ", " + fmtTime(s) : "");
  const userName = (ctx, id) => { const u = (ctx.data().users || []).find(x => x.id === id); return u ? u.name : id || ""; };
  const userLabel = (ctx, id) => { const u = (ctx.data().users || []).find(x => x.id === id); return u ? u.id + " " + u.name : id || ""; };

  // ------------------------------------------------------------------
  // Permissions (mirror the server's rules so only usable buttons show)
  // ------------------------------------------------------------------
  function can(ctx, area, cap) { const c = (ctx.data().caps || {})[area]; return !!(c && c[cap]); }
  function tableArea(ctx, table, values) {
    const t = ctx.schema(table);
    return (t.listAreas && values && t.listAreas[values["List"]]) || t.area;
  }
  // op: "add" | "edit" | "delete"
  function tableCan(ctx, table, op, row, values) {
    const t = ctx.schema(table), me = C.state.me;
    if (t.adminOnly && !me.admin) return false;
    if (op !== "view" && ctx.locked && ctx.locked(table, row, values)) return false;
    if (ctx.allow && ctx.allow(table, op, row, values)) return true;
    const area = tableArea(ctx, table, Object.assign({}, row || {}, values || {}));
    if (t.kind === "list") return can(ctx, area, "addListValue");
    if (op === "add") return can(ctx, area, "add");
    const own = row && row["Added By"] === me.id;
    if (op === "edit") return can(ctx, area, "edit") || (own && can(ctx, area, "editOwn"));
    return can(ctx, area, "delete") || (own && can(ctx, area, "deleteOwn"));
  }

  // ------------------------------------------------------------------
  // Fields
  // ------------------------------------------------------------------
  const NEW = "__new__";
  const CTXS = {};   // module key -> its screen context, for adding dropdown values from anywhere
  // Dropdown order: ABC with "Other" and "Unknown" at the bottom (same rule as the server).
  const LAST = ["other", "unknown"];
  const dropCmp = (a, b) => { const la = LAST.indexOf(String(a).trim().toLowerCase()) !== -1, lb = LAST.indexOf(String(b).trim().toLowerCase()) !== -1;
    return (la - lb) || String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); };
  const dropSort = values => values.slice().sort(dropCmp);
  // A dropdown list's choices in the order its form dropdowns show them (the server's order: step lists
  // keep their step order, the rest are ABC). Falls back to the ABC rule.
  function listOptions(ctx, name) {
    const sch = (ctx.data() || {}).schema || {};
    for (const t of Object.keys(sch)) {
      const f = ((sch[t] || {}).fields || []).find(x => x.list === name && x.options);
      if (f) return f.options.slice();
    }
    return dropSort((ctx.rows("lists") || []).filter(l => l["List"] === name && l["Active"] !== false).map(l => l["Value"]));
  }
  // People pickers: by name.
  const usersByName = ctx => (ctx.data().users || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  // Choices for a link (ref) field: active, not deleted, plus the current value.
  function refChoices(ctx, f, current) {
    const rt = ctx.schema(f.ref);
    return ctx.rows(f.ref).filter(r => !r["Deleted"] && (r["Active"] !== false || r[rt.id] === current) && (!ctx.refFilter || r[rt.id] === current || ctx.refFilter(f, r)))
      .map(r => ({ value: r[rt.id], label: ctx.refLabel(f.ref, r) + (r["Active"] === false ? " (off)" : "") }))
      .sort((a, b) => ctx.refSort ? ctx.refSort(f.ref, a, b) : dropCmp(a.label, b.label));
  }
  function listChoices(ctx, f, current) {
    const opts = (f.options || []).slice();
    if (current && opts.indexOf(current) === -1) opts.unshift(current);
    return opts.map(o => ({ value: o, label: o }));
  }
  // Where a new choice for this field goes: a dropdown list ({ list }) or a table such as Places ({ ref }).
  // A fixed choice field with addTo also takes values added to that list (e.g. Job Type).
  function addSpec(f) {
    if (f.type === "ref") return { ref: f.ref };
    if (f.type === "list") return { list: f.list };
    if (f.type === "choice" && f.addTo) return { list: f.addTo };
    return null;
  }
  // Can this person add a new choice to the field's list from inside a form?
  function canAddChoice(ctx, f) { const sp = addSpec(f); return !!sp && canAddTo(ctx, sp); }
  // Dropdown lists: editors and admins (the server checks too). Tables: list-type ones (Places,
  // Actions…) and ones marked addNew, for people who may add to them.
  function canAddTo(ctx, spec) {
    CTXS[ctx.key] = ctx;
    if (spec.list) return !!ctx.schema("lists") && tableCan(ctx, "lists", "add", null, { "List": spec.list });
    const rt = ctx.schema(spec.ref);
    return !!rt && (rt.kind === "list" || rt.addNew === true) && tableCan(ctx, spec.ref, "add");
  }
  // For dropdowns a module builds itself (line items, quick pickers):
  //   const a = M.addNew(ctx, { list: "Service Category" });  '<select' + a.attrs + '>' + options + a.opt + '</select>'
  // spec: { list } or { ref, prefill: { Field: 'css selector of the box to copy it from' } }; mod: another module's list.
  function addNew(ctx, spec) {
    const ok = spec.mod && spec.mod !== ctx.key ? canAddCross(spec.mod, spec.area) : canAddTo(ctx, spec);
    if (!ok) return { attrs: "", opt: "" };
    return {
      attrs: ' data-add-mod="' + esc(spec.mod || ctx.key) + '"' + (spec.list ? ' data-add-list="' + esc(spec.list) + '"' : ' data-add-ref="' + esc(spec.ref) + '"') +
        (spec.prefill ? " data-add-prefill='" + esc(JSON.stringify(spec.prefill)) + "'" : ""),
      opt: '<option value="' + NEW + '">＋ Add new…</option>'
    };
  }
  // Another module's list (e.g. Travel Hockey's expense categories from Financial): editors and admins.
  function canAddCross(modKey, area) {
    if (C.isAdmin()) return true;
    const m = (C.state.modules || []).find(x => x.key === modKey);
    if (!m) return false;
    const a = area && (m.areas || []).find(x => x.key === area);
    return (a ? a.role : m.role) === "Editor";
  }

  // A value as text, for read-only forms.
  function shownValue(ctx, f, v) {
    if (f.type === "bool") return v === true ? "Yes" : "No";
    if (v === "" || v === null || v === undefined) return "";
    if (f.type === "money") return money(v);
    if (f.type === "phone") return phone(v);
    if (f.type === "percent") return v + "%";
    if (f.type === "date") return fmtDay(v, { year: "numeric" });
    if (f.type === "datetime") return fmtDayTime(v);
    if (f.type === "time") return fmtTime("T" + v);
    if (f.type === "user") return userName(ctx, v);
    if (f.type === "users") return String(v).split(",").filter(Boolean).map(id => userName(ctx, id)).join(", ");
    if (f.type === "file") return v ? "File attached" : "";
    if (f.type === "xref") { const c = (ctx.xrefChoices ? ctx.xrefChoices(f, v) : []).find(x => String(x.value) === String(v)); return c ? c.label : v; }
    if (f.type === "ref") {
      const rt = ctx.schema(f.ref), r = ctx.rows(f.ref).find(x => x[rt.id] === v);
      return r ? ctx.refLabel(f.ref, r) : v;
    }
    return String(v);
  }

  function fieldHtml(ctx, table, f, value, opts) {
    opts = opts || {};
    const id = "f_" + table + "_" + f.name.replace(/\W+/g, "_");
    const v = value === undefined || value === null ? "" : value;
    const label = esc(f.label || f.name);
    const req = f.required ? " required" : "";
    const lab = '<label for="' + id + '">' + label + (f.required ? ' <span class="req">*</span>' : "") + '</label>';
    const hint = f.hint ? '<div class="hint">' + esc(f.hint) + '</div>' : "";
    if (f.hidden && f.readOnly) return "";   // kept by the server only (e.g. a link key), never shown
    if (opts.hidden) return '<input type="hidden" name="' + esc(f.name) + '" value="' + esc(v) + '">';
    if (f.type === "file") {
      const ro = f.readOnly || opts.readOnly;
      if (ro && !v) return "";
      // Remove sits with the file it removes (not among the Take photo / Scan / Choose file buttons).
      return '<div class="field file-field"' + (v && driveId(v) ? ' data-file-current="' + esc(driveId(v)) + '"' : "") + '><label>' + label + '</label>' +
        (v ? '<div class="file-current">' + fileHtml(ctx, v, "file-thumb") +
          (ro ? "" : '<button type="button" class="link-btn file-remove" data-file-clear="' + esc(f.name) + '" data-file-label="' + esc(f.label || f.name) + '">Remove this file</button>') + '</div>' : "") +
        (ro ? "" : filePicker(f.name, v ? "Replace" : "Add photo or file")) +
        (ro ? "" : hint) + '</div>';
    }
    if (f.readOnly || opts.readOnly) {
      if (v === "" && f.type !== "bool") return "";
      return '<div class="field"><label>' + label + '</label><div class="ro-value">' + (f.type === "phone" ? phoneLink(v) : esc(shownValue(ctx, f, v))) + '</div>' + (opts.readOnly ? "" : hint) + '</div>';
    }
    let input;
    switch (f.type) {
      case "ref": case "list": {
        const choices = f.type === "ref" ? refChoices(ctx, f, v) : listChoices(ctx, f, v);
        const a = addNew(ctx, addSpec(f));
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + ' data-field="' + esc(f.name) + '" data-prev="' + esc(v) + '"' + a.attrs + '>' +
          '<option value="">' + (f.required ? "Choose…" : "") + '</option>' +
          choices.map(c => '<option value="' + esc(c.value) + '"' + (String(c.value) === String(v) ? " selected" : "") + '>' + esc(c.label) + '</option>').join("") +
          a.opt + '</select>';
        break;
      }
      // A record in another module (a vehicle, pet, Financial bill…): choices come from the module's ctx.
      case "xref": {
        const choices = (ctx.xrefChoices ? ctx.xrefChoices(f, v) : []).slice().sort((a, b) => dropCmp(a.label, b.label));
        if (v && !choices.some(c => String(c.value) === String(v))) choices.unshift({ value: v, label: v });
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + '><option value="">' + (f.required ? "Choose…" : "") + '</option>' +
          choices.map(c => '<option value="' + esc(c.value) + '"' + (String(c.value) === String(v) ? " selected" : "") + '>' + esc(c.label) + '</option>').join("") + '</select>';
        break;
      }
      case "users": {
        // Tick boxes, one per person; the hidden input holds "USR-1,USR-2".
        const users = usersByName(ctx), picked = String(v).split(",").filter(Boolean);
        return '<div class="field"><label>' + label + (f.required ? ' <span class="req">*</span>' : "") + '</label><div class="users-pick">' +
          users.map(u => '<label class="check"><input type="checkbox" data-users-for="' + esc(f.name) + '" value="' + esc(u.id) + '"' + (picked.indexOf(u.id) !== -1 ? " checked" : "") + '> ' + esc(u.name) + '</label>').join("") +
          '</div><input type="hidden" name="' + esc(f.name) + '" value="' + esc(picked.join(",")) + '">' + hint + '</div>';
      }
      case "user": {
        const users = usersByName(ctx);
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + '><option value="">' + (f.required ? "Choose…" : "") + '</option>' +
          users.map(u => '<option value="' + esc(u.id) + '"' + (u.id === v ? " selected" : "") + '>' + esc(u.name) + '</option>').join("") + '</select>';
        break;
      }
      case "choice": {
        const a = f.addTo ? addNew(ctx, addSpec(f)) : { attrs: "", opt: "" };
        const cur = String(v || f.default || ""), opts = (f.options || []).slice();
        if (cur && opts.indexOf(cur) === -1) opts.unshift(cur);
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + a.attrs + '>' + (f.required ? "" : '<option value=""></option>') +
          opts.map(o => '<option value="' + esc(o) + '"' + (String(o) === cur ? " selected" : "") + '>' + esc(o) + '</option>').join("") + a.opt + '</select>';
        break;
      }
      case "money":
        input = '<div class="suffix-wrap money-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(v) + '"' + req + '></div>';
        break;
      case "number": case "percent":
        input = '<input type="number" step="any" inputmode="decimal" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(v) + '"' + req + '>';
        break;
      case "date":
        input = '<input type="date" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(String(v).slice(0, 10)) + '"' + req + '>';
        break;
      case "time":
        input = '<input type="time" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(String(v).slice(0, 5)) + '"' + req + '>';
        break;
      case "datetime":
        input = '<input type="datetime-local" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(String(v).slice(0, 16)) + '"' + req + '>';
        break;
      case "longtext":
        input = '<textarea id="' + id + '" name="' + esc(f.name) + '"' + req + '>' + esc(v) + '</textarea>';
        break;
      case "bool":
        return '<div class="field"><label class="check"><input type="checkbox" name="' + esc(f.name) + '"' + (v === true ? " checked" : "") + '> ' + label + '</label>' + hint + '</div>';
      case "phone":
        input = '<input type="tel" inputmode="tel" autocomplete="tel" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(phone(v)) + '"' + req + '>';
        break;
      case "url":
        input = '<input type="url" inputmode="url" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(v) + '"' + req + '>';
        break;
      default:
        input = '<input type="text" id="' + id + '" name="' + esc(f.name) + '" value="' + esc(v) + '"' + req +
          (f.inputmode ? ' inputmode="' + esc(f.inputmode) + '"' : "") + (f.digits ? ' pattern="\\d{' + f.digits + '}" autocomplete="off"' : "") +
          // Suggestions from a dropdown list, but anything can be typed (e.g. a job title).
          (f.suggest && (f.options || []).length ? ' list="' + id + '_dl" autocomplete="off"' : "") + '>' +
          (f.suggest && (f.options || []).length ? '<datalist id="' + id + '_dl">' + f.options.map(o => '<option value="' + esc(o) + '">').join("") + '</datalist>' : "");
    }
    return '<div class="field">' + lab + input + hint + '</div>';
  }

  // "+ Add new…" in any dropdown (forms, line items, quick pickers), handled here for the whole app.
  // A new dropdown-list value: a small box to type it. A new row in a table (a Places entry, a
  // service Action…): that table's form on top. Either way the new choice is picked once saved.
  // When typed into a searchable dropdown first, that text is filled in.
  function wireAddNew() { /* nothing to do: handled for every form below (kept for older callers) */ }
  const firstValue = sel => { const d = [...sel.options].find(o => o.defaultSelected); return d ? d.value : ""; };
  ["input", "change"].forEach(type => document.addEventListener(type, e => {
    const sel = e.target;
    if (!(sel instanceof HTMLSelectElement)) return;
    if (sel.value !== NEW) { if (type === "change") sel.dataset.prev = sel.value; return; }
    if (!sel.dataset.addList && !sel.dataset.addRef) return;
    e.stopImmediatePropagation();   // the form's own handlers never see "__new__"
    if (type !== "change") return;
    const prev = sel.dataset.prev !== undefined ? sel.dataset.prev : firstValue(sel);
    sel.value = [...sel.options].some(o => o.value === prev) ? prev : "";
    const text = sel.dataset.addText || ""; delete sel.dataset.addText;
    startAdd(sel, text);
  }, true));

  function pickAdded(sel, value, label) {
    let o = [...sel.options].find(x => x.value === value);
    if (!o) {
      o = new Option(label || value, value);
      const nw = [...sel.options].find(x => x.value === NEW);
      (nw ? nw.parentNode : sel).insertBefore(o, nw || null);
    }
    sel.value = value; sel.dataset.prev = value;
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Asks for a new value for a dropdown list and saves it. Resolves to the value (or "" if cancelled).
  // have: values already offered (picking one of those just selects it).
  // parent: the choice it belongs under (a sub-type's type), saved with it when given.
  function addListValue(ctx, mod, list, text, have, parent) {
    mod = mod || (ctx && ctx.key);
    return new Promise(resolve => {
      let result = "";
      C.openSheet({
        title: "Add to " + list, submitLabel: "Add",
        body: '<div class="field"><label for="add_new_value">New choice</label><input type="text" id="add_new_value" name="value" maxlength="100" required autocomplete="off" value="' + esc(text || "") + '"></div>' +
          '<p class="hint">It’s added to the ' + esc(list) + ' list' + (parent ? ' under ' + esc(parent) : '') + ' for everyone.</p>',
        onReady: form => { const i = $("#add_new_value", form); setTimeout(() => { i.focus(); i.select(); }, 50); },
        onClose: () => resolve(result),
        onSubmit: async v => {
          const value = String(v.value || "").trim();
          if (!value) throw new Error("Type the new choice.");
          const same = (have || []).find(x => String(x).toLowerCase() === value.toLowerCase());
          if (same) { result = same; return true; }
          const values = { "List": list, "Value": value };
          if (parent) values["Parent"] = parent;
          if (ctx && ctx.key === mod) await ctx.save("modAdd", { table: "lists", values: values }, "Added to " + list);
          else { await C.api("modAdd", { module: mod, table: "lists", values: values }); toast("Added to " + list); }
          result = value;
          return true;
        }
      });
    });
  }

  function startAdd(sel, text) {
    const mod = sel.dataset.addMod;
    const ctx = CTXS[mod] || (HH_MOD.current && HH_MOD.current.key === mod ? HH_MOD.current : null);
    const list = sel.dataset.addList;
    if (list) {
      const have = [...sel.options].filter(o => o.value !== NEW && o.value !== "").map(o => o.value);
      addListValue(ctx, mod, list, text, have, sel.dataset.addParent || "").then(v => { if (v) pickAdded(sel, v); });
      return;
    }
    if (!ctx) { toast("Open that module to add one there.", true); return; }
    const table = sel.dataset.addRef, rt = ctx.schema(table);
    const prefill = {};
    try {
      const want = JSON.parse(sel.dataset.addPrefill || "null") || {};
      const scope = sel.closest("[data-add-scope]") || sel.closest(".vh-line") || sel.closest("form") || document;
      Object.keys(want).forEach(k => { const el = scope.querySelector(want[k]); if (el && el.value && el.value !== NEW) prefill[k] = el.value; });
    } catch (e) { /* no prefill */ }
    if (text) {
      // The typed text goes in the table's main name box (its first required text field).
      const nameField = rt.fields.find(f => f.required && (!f.type || f.type === "text") && !(f.name in prefill));
      if (nameField) prefill[nameField.name] = text;
    }
    recordForm(ctx, table, "", {
      prefill: prefill,
      onCreated: async newId => {
        // The save already brought back the module's fresh data.
        if (!ctx.rows(table).some(x => x[rt.id] === newId)) await ctx.reload();
        const r = ctx.rows(table).find(x => x[rt.id] === newId);
        pickAdded(sel, newId, r ? ctx.refLabel(table, r) : newId);
      }
    });
  }

  // ------------------------------------------------------------------
  // Files (photos, cards, receipts): picked in a form, uploaded after the record is saved.
  // Shown through the module's "<module>.file" action so they stay private to app users.
  // ------------------------------------------------------------------
  const driveId = url => { const m = /\/d\/([A-Za-z0-9_-]{10,})/.exec(String(url || "")); return m ? m[1] : ""; };
  // Pictures in lists and tiles are fetched small (the server sends Drive's ~400 px thumbnail);
  // everything else, and a tap to open, gets the whole file.
  const SMALL = /(^|\s)(thumb|file-thumb|col-pic|col-cover)(\s|$)/;
  const sizeOf = img => SMALL.test(img.className || "") ? "thumb" : "full";
  const fileCache = {};   // "<fileId>|<size>" -> { url (blob), mime, name } | { loading } | { error, tries, at }
  const pending = {};     // "<fileId>|<size>" -> Promise while it loads
  const pdfOf = id => [fileCache[id + "|full"], fileCache[id + "|thumb"]].some(c => c && c.mime === "application/pdf");
  // A copy stays on this device (the browser's storage for this app) so the next visit doesn't
  // download it again. Signing out deletes them.
  const FILE_STORE = "hh-files-v1";
  const storeReq = (id, size) => new Request(new URL("__files/" + id + "/" + size, location.href.split("#")[0]).href);
  const store = () => ("caches" in window ? caches.open(FILE_STORE) : Promise.reject(new Error("no storage")));
  function clearFileStore() {
    Object.keys(fileCache).forEach(k => { if (fileCache[k].url) URL.revokeObjectURL(fileCache[k].url); delete fileCache[k]; });
    return "caches" in window ? caches.delete(FILE_STORE).catch(() => false) : Promise.resolve(false);
  }
  function fileHtml(ctx, url, cls) {
    const id = driveId(url);
    if (!id) return "";
    if (pdfOf(id)) return '<button type="button" class="btn file-pdf" data-file-open="' + esc(id) + '">' + ICONS.next + ' Open PDF</button>';
    const c = fileCache[id + "|" + (SMALL.test(cls || "file-thumb") ? "thumb" : "full")];
    return '<img class="' + esc(cls || "file-thumb") + '" alt="" data-file-id="' + esc(id) + '" data-file-mod="' + esc(ctx.key) + '"' + (c && c.url ? ' src="' + c.url + '"' : "") +
      ' role="button" tabindex="0" data-file-open="' + esc(id) + '">';
  }
  // Old-style requests (one picture each, checked against the spreadsheet): at most 4 at a time.
  const queue = []; let active = 0;
  function pump() {
    while (active < 4 && queue.length) {
      const job = queue.shift(); active++;
      job().finally(() => { active--; pump(); });
    }
  }
  const queued = fn => new Promise((resolve, reject) => { queue.push(() => fn().then(resolve, reject)); pump(); });
  // Signed links (fileSigs in every reply): up to 8 small pictures per "files" request, 3 requests at a time.
  const sigOf = id => (window.HH_FILESIGS || {})[id] || "";
  const batchWait = []; let batchTimer = null, batchesOut = 0;
  function viaBatch(id, size, sig) {
    return new Promise((resolve, reject) => {
      batchWait.push({ id: id, size: size, sig: sig, resolve: resolve, reject: reject });
      if (batchWait.length >= 8) flushBatch();
      else if (!batchTimer) batchTimer = setTimeout(flushBatch, 30);
    });
  }
  function flushBatch() {
    clearTimeout(batchTimer); batchTimer = null;
    while (batchesOut < 3 && batchWait.length) {
      // A whole photo goes on its own; small ones go 8 at a time.
      const list = batchWait[0].size === "full" ? batchWait.splice(0, 1) : batchWait.splice(0, Math.min(8, batchWait.findIndex(x => x.size === "full") === -1 ? 8 : batchWait.findIndex(x => x.size === "full")));
      batchesOut++;
      C.api("files", { items: list.map(x => ({ fileId: x.id, size: x.size, sig: x.sig })) })
        .then(r => list.forEach(x => { const f = r.files && r.files[x.id + "|" + x.size]; if (f && f.data) x.resolve(f); else x.reject(new Error((f && f.error) || "MISSING")); }))
        .catch(e => list.forEach(x => x.reject(e)))
        .finally(() => { batchesOut--; if (batchWait.length) flushBatch(); });
    }
  }
  const showAll = (id, size, url) => $$('img[data-file-id="' + id + '"]').forEach(x => { if (sizeOf(x) === size && x.getAttribute("src") !== url) x.src = url; });
  function getFile(id, size, mod) {
    const key = id + "|" + size, c = fileCache[key];
    if (c && c.url) return Promise.resolve(c);
    if (pending[key]) return pending[key];
    const tries = c && c.error ? c.tries : 0;
    fileCache[key] = { loading: true, tries: tries };
    pending[key] = (async () => {
      try {
        let blob = null, name = "";
        try { const hit = await (await store()).match(storeReq(id, size)); if (hit) { blob = await hit.blob(); name = decodeURIComponent(hit.headers.get("X-File-Name") || ""); } } catch (e) { /* not kept here */ }
        if (!blob) {
          let f = null;
          const sig = sigOf(id);
          if (sig) { try { f = await viaBatch(id, size, sig); } catch (e) { f = null; } }   // expired or refused: the old way
          if (!f) f = (await queued(() => C.api(mod + ".file", { fileId: id, size: size }))).file;
          const bin = atob(f.data), arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          blob = new Blob([arr], { type: f.mimeType }); name = f.name || "";
          try { await (await store()).put(storeReq(id, size), new Response(blob, { headers: { "Content-Type": blob.type, "X-File-Name": encodeURIComponent(name) } })); } catch (e) { /* storage full or off: fine */ }
        }
        const entry = { url: URL.createObjectURL(blob), mime: blob.type, name: name };
        fileCache[key] = entry;
        if (entry.mime === "application/pdf") C.render(); else showAll(id, size, entry.url);
        return entry;
      } catch (e) {
        fileCache[key] = { error: true, tries: tries + 1, at: Date.now() };
        $$('img[data-file-id="' + id + '"]').forEach(x => { if (sizeOf(x) === size) { x.classList.add("file-missing"); delete x.dataset.fileSeen; } });
        // A photo that didn't load is tried again after a few seconds (up to 4 times).
        if (tries + 1 < 4) setTimeout(() => hydrateFiles(), 9000);
        throw e;
      } finally { delete pending[key]; }
    })();
    pending[key].catch(() => {});
    return pending[key];
  }
  function want(img) {
    const id = img.dataset.fileId, size = sizeOf(img), c = fileCache[id + "|" + size];
    if (c && c.url) { if (img.getAttribute("src") !== c.url) img.src = c.url; return; }
    if (c && c.loading) return;
    if (c && c.error && !(c.tries < 4 && Date.now() - c.at > 8000)) return;
    img.classList.remove("file-missing");
    getFile(id, size, img.dataset.fileMod);
  }
  // Pictures load as they come near the screen (800 px ahead), not all at once.
  const seen = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    want(e.target);
  }), { rootMargin: "800px 0px" }) : null;
  function hydrateFiles(root) {
    $$("img[data-file-id]", root || document).forEach(img => {
      const c = fileCache[img.dataset.fileId + "|" + sizeOf(img)];
      if (c && c.url) { if (img.getAttribute("src") !== c.url) img.src = c.url; return; }
      if (img.dataset.fileSeen) return;
      img.dataset.fileSeen = "1";
      if (seen) seen.observe(img); else want(img);
    });
  }
  new MutationObserver(() => hydrateFiles()).observe(document.documentElement, { childList: true, subtree: true });
  function openFile(id) {
    const el = document.querySelector('[data-file-open="' + id + '"][data-file-mod], img[data-file-id="' + id + '"]');
    const mod = el && el.dataset.fileMod;
    const show = c => {
      if (c.mime === "application/pdf") { window.open(c.url, "_blank"); return; }
      const v = document.createElement("div");
      v.className = "file-viewer";
      v.innerHTML = '<img alt="" src="' + c.url + '"><button type="button" class="icon-btn" aria-label="Close">' + ICONS.close + '</button>';
      document.body.appendChild(v);
      v.addEventListener("click", () => v.remove());
    };
    const full = fileCache[id + "|full"], small = fileCache[id + "|thumb"];
    if (full && full.url) { show(full); return; }
    if (small && small.url && small.mime === "application/pdf") { show(small); return; }
    if (!mod) { toast("Still loading, try again in a moment."); return; }
    if (full && full.error) delete fileCache[id + "|full"];
    toast("Opening…");
    getFile(id, "full", mod).then(show).catch(() => toast("That file couldn't be loaded. Try again in a moment."));
  }
  // A photo is shrunk to about 1600 px (JPEG); a PDF goes as it is.
  function prepareFile(file) {
    return new Promise((resolve, reject) => {
      const asIs = () => {
        const fr = new FileReader();
        fr.onload = () => resolve({ data: String(fr.result).replace(/^data:[^,]*,/, ""), mimeType: file.type || "application/octet-stream", name: file.name });
        fr.onerror = () => reject(new Error("That file couldn't be read."));
        fr.readAsDataURL(file);
      };
      if (!/^image\//.test(file.type)) return asIs();
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve({ data: cv.toDataURL("image/jpeg", 0.82).split(",")[1], mimeType: "image/jpeg", name: file.name, w: w, h: h });
      };
      img.onerror = () => { URL.revokeObjectURL(url); asIs(); };
      img.src = url;
    });
  }
  // Several photos -> one PDF, a page per photo in the order they were taken or picked.
  async function photosToPdf(files) {
    const pages = [];
    for (const f of files) {
      const p = await prepareFile(f);
      if (p.mimeType !== "image/jpeg" || !p.w) throw new Error("Only photos can be joined into one PDF. Pick photos only, or one PDF on its own.");
      const bin = atob(p.data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      pages.push({ bytes: bytes, w: p.w, h: p.h });
    }
    const te = new TextEncoder(), parts = [], offsets = [];
    let len = 0;
    const put = x => { const b = typeof x === "string" ? te.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; put(n + " 0 obj\n"); body(); put("\nendobj\n"); };
    const n = pages.length;
    put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n".replace(/[\u0080-ÿ]/g, "x"));
    obj(1, () => put("<< /Type /Catalog /Pages 2 0 R >>"));
    obj(2, () => put("<< /Type /Pages /Count " + n + " /Kids [" + pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ") + "] >>"));
    pages.forEach((pg, i) => {
      const id = 3 + i * 3, W = 612, H = Math.round(612 * pg.h / pg.w);
      const content = "q " + W + " 0 0 " + H + " 0 0 cm /Im" + i + " Do Q";
      obj(id, () => put("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /XObject << /Im" + i + " " + (id + 1) + " 0 R >> >> /Contents " + (id + 2) + " 0 R >>"));
      obj(id + 1, () => { put("<< /Type /XObject /Subtype /Image /Width " + pg.w + " /Height " + pg.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + pg.bytes.length + " >>\nstream\n"); put(pg.bytes); put("\nendstream"); });
      obj(id + 2, () => put("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream"));
    });
    const total = 3 + n * 3, xref = len;
    put("xref\n0 " + total + "\n0000000000 65535 f \n" + offsets.slice(1, total).map(o => String(o).padStart(10, "0") + " 00000 n \n").join(""));
    put("trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF");
    const all = new Uint8Array(len); let at = 0;
    parts.forEach(b => { all.set(b, at); at += b.length; });
    let s2 = ""; for (let i = 0; i < all.length; i += 0x8000) s2 += String.fromCharCode.apply(null, all.subarray(i, i + 0x8000));
    return { data: btoa(s2), mimeType: "application/pdf", name: "pages.pdf", pages: n };
  }
  // pdf-lib (vendor/) is loaded only when files are merged.
  let pdfLibLoading = null;
  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    return pdfLibLoading || (pdfLibLoading = new Promise((resolve, reject) => {
      const sc = document.createElement("script");
      sc.src = "vendor/pdf-lib.min.js?v=1.17.1";
      sc.onload = () => window.PDFLib ? resolve(window.PDFLib) : reject(new Error("The PDF tool didn't load."));
      sc.onerror = () => { pdfLibLoading = null; reject(new Error("The PDF tool didn't load – check your connection and try again.")); };
      document.head.appendChild(sc);
    }));
  }
  const b64Bytes = b64 => { const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
  const bytesB64 = a => { let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  // The current file (photo or PDF) followed by the new ones, as one PDF.
  async function mergeIntoCurrent(ctx, currentId, files) {
    const PDF = await loadPdfLib();
    const out = await PDF.PDFDocument.create();
    const addPdf = async bytes => { const src = await PDF.PDFDocument.load(bytes, { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(pg => out.addPage(pg)); };
    const addPhoto = async file => {
      const p = await prepareFile(file);
      if (p.mimeType === "application/pdf") return addPdf(b64Bytes(p.data));
      const img = await out.embedJpg(b64Bytes(p.data)), W = 612, H = Math.round(612 * img.height / img.width);
      out.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
    };
    const cur = (await C.api(ctx.key + ".file", { fileId: currentId })).file;
    if (cur.mimeType === "application/pdf") await addPdf(b64Bytes(cur.data));
    else await addPhoto(new File([b64Bytes(cur.data)], cur.name || "current", { type: cur.mimeType }));
    for (const f of files) {
      if (f.type === "application/pdf") await addPdf(new Uint8Array(await f.arrayBuffer()));
      else await addPhoto(f);
    }
    return { data: bytesB64(await out.save()), mimeType: "application/pdf", name: "merged.pdf", pages: out.getPageCount() };
  }
  // files: one File (photo or PDF) or several photos (joined into one PDF). A pick marked "merge"
  // is added to the record's current file (one PDF); otherwise it replaces it.
  async function uploadFile(ctx, table, id, field, files) {
    files = Array.isArray(files) ? files : [files];
    const merge = files[0]._mode === "merge" && files[0]._current;
    if (merge) C.busy(true);
    let f;
    try { f = merge ? await mergeIntoCurrent(ctx, files[0]._current, files) : files.length > 1 ? await photosToPdf(files) : await prepareFile(files[0]); }
    finally { if (merge) C.busy(false); }
    C.busy(true);
    try {
      const r = await C.api(ctx.key + ".upload", { module: ctx.key, table: table, id: id, field: field, file: f, name: files[0]._saveName || "", reload: true });
      if (r.moduleData && ctx.applyData) ctx.applyData(r.moduleData);
      toast(merge ? "Added to the current file – now " + f.pages + (f.pages === 1 ? " page" : " pages") : files.length > 1 ? "Saved as one PDF (" + files.length + " pages)" : "File saved");
      C.render();
      return r;
    } finally { C.busy(false); }
  }
  // A picker with three ways in:
  //   Take photo – the camera, always one image (taking another replaces it)
  //   Scan       – the page scanner, always one PDF (one page or several)
  //   Choose file – a photo or PDF already on the phone (several photos = one PDF, as before)
  const SCAN_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/></svg>';
  const CAM_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  const FILE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/></svg>';
  function filePicker(key, label, extra) {
    return '<div class="file-actions file-pick" data-file-key="' + esc(key) + '"' + (label ? ' aria-label="' + esc(label) + '"' : "") + '>' +
      '<label class="btn file-btn">' + CAM_ICON + ' Take photo<input type="file" accept="image/*" capture="environment" data-file-photo="' + esc(key) + '"></label>' +
      '<button type="button" class="btn file-scan" data-file-scan>' + SCAN_ICON + ' Scan</button>' +
      '<label class="btn file-btn">' + FILE_ICON + ' <span class="file-btn-l">Choose file</span><input type="file" accept="image/*,application/pdf" multiple data-file-input="' + esc(key) + '"></label>' +
      '<input type="file" hidden data-file-scanned="' + esc(key) + '">' +
      (extra || "") + '<span class="file-picked"></span><button type="button" class="link-btn file-reset" hidden>Clear</button>' +
      '<div class="file-name" hidden><label>File name</label><div class="file-name-row"><input type="text" data-file-name maxlength="140" autocomplete="off" spellcheck="false" aria-label="File name"><span class="file-ext"></span></div></div></div>';
  }
  // "+ Add" for photo/document collections (claim documents, project photos): pick what it is,
  // then Take photo (one image), Scan (one PDF) or Choose files (photos and/or PDFs, each its own entry).
  // Resolves { kind, files, how } or null.
  function addMedia(o) {
    return new Promise(resolve => {
      let done = false;
      const kinds = o.kinds || [];
      openSheet({
        title: o.title || "Add photo or document", noSubmit: true,
        body: '<div class="am-pick">' + (kinds.length ? '<div class="field"><label for="am-kind">' + esc(o.kindLabel || "What is it?") + '</label><select id="am-kind" data-am-kind>' +
            kinds.map(k => '<option value="' + esc(k) + '"' + (k === o.kind ? " selected" : "") + '>' + esc(k) + '</option>').join("") + '</select></div>' : "") +
          '<div class="am-btns">' +
          '<label class="btn am-btn">' + CAM_ICON + '<span>Take photo</span><small>Saved as a photo</small><input type="file" accept="image/*" capture="environment" data-am="photo" hidden></label>' +
          '<button type="button" class="btn am-btn" data-am-scan>' + SCAN_ICON + '<span>Scan</span><small>Saved as a PDF (1 or more pages)</small></button>' +
          '<label class="btn am-btn">' + FILE_ICON + '<span>Choose files</span><small>Photos or PDFs on your phone</small><input type="file" accept="image/*,application/pdf" multiple data-am="choose" hidden></label>' +
          '</div></div>' +
          // Take photo / Scan: name it (the usual name is filled in), then Save.
          '<div class="am-name" hidden><p class="am-got"></p><div class="field"><label for="am-name">File name</label><div class="file-name-row"><input type="text" id="am-name" data-am-name maxlength="140" autocomplete="off" spellcheck="false"><span class="file-ext"></span></div></div>' +
          '<div class="am-actions"><button type="button" class="btn" data-am-back>Back</button><button type="button" class="btn primary" data-am-save>Save</button></div></div>',
        onClose: () => { if (!done) resolve(null); },
        onReady: (form, close) => {
          const kind = () => { const k = form.querySelector("[data-am-kind]"); return k ? k.value : ""; };
          const finish = (files, how, name) => { done = true; const k = kind(); close(); resolve({ kind: k, files: files, how: how, name: name || "" }); };
          const pickEl = form.querySelector(".am-pick"), nameEl = form.querySelector(".am-name"), box = form.querySelector("[data-am-name]");
          let held = null;
          const askName = async (files, how) => {
            held = { files: files, how: how };
            pickEl.hidden = true; nameEl.hidden = false;
            const k = kind();
            form.querySelector(".am-got").textContent = (how === "scan" ? "Scan · " + (files[0]._pages || 1) + ((files[0]._pages || 1) === 1 ? " page" : " pages") : "Photo taken") + (k ? " · " + k : "");
            form.querySelector(".am-name .file-ext").textContent = how === "scan" ? ".pdf" : ".jpg";
            box.value = ""; delete box.dataset.edited; box.placeholder = "Getting the usual name…";
            const usual = o.previewName ? await o.previewName(k, how) : null;
            if (usual === null) { finish(files, how, ""); return; }
            if (!box.dataset.edited) { box.value = usual; box.dataset.usual = usual; }
            box.placeholder = "Name this file";
          };
          box.addEventListener("input", () => { if (box.value.trim() !== (box.dataset.usual || "")) box.dataset.edited = "1"; else delete box.dataset.edited; });
          box.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); form.querySelector("[data-am-save]").click(); } });
          form.querySelector("[data-am-back]").addEventListener("click", () => { held = null; nameEl.hidden = true; pickEl.hidden = false; });
          form.querySelector("[data-am-save]").addEventListener("click", () => {
            if (!held) return;
            finish(held.files, held.how, box.dataset.edited ? box.value.trim() : "");
          });
          form.addEventListener("change", e => {
            const i = e.target;
            if (!(i.dataset && i.dataset.am && i.files && i.files.length)) return;
            const files = Array.from(i.files); i.value = "";
            if (i.dataset.am === "photo") askName(files, "photo"); else finish(files, i.dataset.am);
          });
          form.querySelector("[data-am-scan]").addEventListener("click", async () => {
            if (!window.HHScan) return;
            const pages = await window.HHScan.open();
            if (!pages.length) return;
            try { askName([await window.HHScan.toPdf(pages)], "scan"); } catch (err) { toast("The scan couldn't be saved: " + err.message, true); }
          });
        }
      });
    });
  }
  // A photo or scan carries the name typed for it (only if it was changed from the usual one).
  function pickedFiles(form) {
    return form ? $$(".file-pick", form).filter(p => p._files && p._files.length).map(p => {
      const box = p.querySelector("[data-file-name]");
      if (p._kind !== "choose" && box) p._files[0]._saveName = box.dataset.edited && box.value.trim() ? box.value.trim() : "";
      const holder = p.closest("[data-file-current]");
      p._files[0]._mode = holder ? p._mode || "replace" : "";
      p._files[0]._current = holder ? holder.dataset.fileCurrent : "";
      return { field: p.dataset.fileKey, file: p._files, files: p._files };
    }) : [];
  }
  // The usual name for a file (from the server), for the name box. null if the server can't name
  // files (then no name box is offered and the server names the file as always).
  async function fileNamePreview(ctx, table, field, id, values) {
    try { return (await C.api(ctx.key + ".fileName", { module: ctx.key, table: table, field: field, id: id || "", values: values || {} })).name || ""; }
    catch (e) { return null; }
  }
  // opts: { fieldOf(key), valuesOf(key) } for pickers whose key isn't the field (e.g. one card per vehicle).
  function wireFiles(ctx, form, rec, table, opts) {
    opts = opts || {};
    table = table || (rec && rec.table) || "";
    $$(".file-pick", form).forEach(p => {
      const nameWrap = p.querySelector(".file-name"), nameBox = p.querySelector("[data-file-name]");
      // Take photo / Scan: show the name box with the usual name, ready to change.
      const offerName = async kind => {
        if (!nameWrap) return;
        nameWrap.hidden = kind === "choose";
        if (kind === "choose") return;
        p.querySelector(".file-ext").textContent = kind === "scan" ? ".pdf" : ".jpg";
        if (nameBox.dataset.edited) return;
        if (!nameBox.value) nameBox.placeholder = "Getting the usual name…";
        const key = p.dataset.fileKey, field = opts.fieldOf ? opts.fieldOf(key) : key;
        const values = Object.assign(C.collect(form), opts.valuesOf ? opts.valuesOf(key) : {});
        Object.keys(values).forEach(k => { if (values[k] === "__new__") delete values[k]; });
        const seq = p._nameSeq = (p._nameSeq || 0) + 1;
        const name = table ? await fileNamePreview(ctx, table, field, rec && rec.id, values) : null;
        if (seq !== p._nameSeq) return;   // a newer request (the form changed) wins
        if (name === null) { nameWrap.hidden = true; return; }
        if (!nameBox.dataset.edited) { nameBox.value = name; nameBox.dataset.usual = name; }
        nameBox.placeholder = "Name this file";
      };
      // The usual name follows the form (a name or date typed after the photo), until it's changed by hand.
      p._refreshName = () => { if (p._kind && p._kind !== "choose" && (p._files || []).length && !nameBox.dataset.edited) offerName(p._kind); };
      if (nameBox) nameBox.addEventListener("input", () => { if (nameBox.value.trim() !== (nameBox.dataset.usual || "")) nameBox.dataset.edited = "1"; else delete nameBox.dataset.edited; });
      const show = () => {
        const n = (p._files || []).length, s = p.querySelector(".file-picked"), l = p.querySelector(".file-btn-l");
        const pages = p._kind === "scan" && n ? (p._files[0]._pages || 1) : 0;
        const how = p._mode === "merge" ? " – added to the current file when you save" : p._mode === "replace" ? " – replaces the current file when you save" : "";
        s.textContent = !n ? "" : (p._kind === "photo" ? "Photo taken" + (how || " (saved with the form)") :
          p._kind === "scan" ? "Scan · " + pages + (pages === 1 ? " page" : " pages") + (how ? how : " – PDF (saved with the form)") :
          n === 1 ? p._files[0].name + (how || " (saved with the form)") : n + " pages" + (how || " – saved as one PDF"));
        p.querySelector(".file-reset").hidden = !n;
        l.textContent = n && p._kind === "choose" ? "+ Add page" : "Choose file";
      };
      p.addEventListener("change", async e => {
        const i = e.target;
        if (!i.matches("input[type=file]") || !i.files || !i.files.length) return;
        const kind = i.hasAttribute("data-file-photo") ? "photo" : i.hasAttribute("data-file-scanned") ? "scan" : "choose";
        const picked = Array.from(i.files);
        if (kind === "scan") picked.forEach(f => { f._pages = i._pages || 1; });
        // The entry already has a file (only one can be kept): add these pages to it, or replace it?
        const holder = p.closest("[data-file-current]");
        const adding = kind === "choose" && p._kind === "choose" && (p._files || []).length;
        if (holder && !adding) {
          const what = ((holder.querySelector("label") || {}).textContent || "file").trim().toLowerCase();
          i.value = "";
          const choice = await chooseSheet({ title: "Keep the current " + what + "?",
            message: "This entry can hold one file and already has a " + what + ". Add the new " + (kind === "photo" ? "photo" : kind === "scan" ? "scan" : "file") +
              " to it (both kept, as one PDF), or replace it? A replaced file stays in Drive.",
            choices: [{ value: "merge", label: "Add to the current " + what, primary: true }, { value: "replace", label: "Replace the current " + what }, { value: "cancel", label: "Cancel" }] });
          if (choice !== "merge" && choice !== "replace") return;
          p._mode = choice;
        }
        // Take photo and Scan replace what was there; Choose file adds pages to earlier chosen files.
        p._files = kind === "choose" && p._kind === "choose" ? (p._files || []).concat(picked) : picked;
        p._kind = kind;
        i.value = "";
        show();
        offerName(kind);
        if (p._mode === "merge" && nameWrap) p.querySelector(".file-ext").textContent = ".pdf";
      });
      p.querySelector(".file-reset").addEventListener("click", () => { p._files = []; p._kind = ""; p._mode = ""; show(); if (nameWrap) nameWrap.hidden = true; });
    });
    let nameTimer = null;
    form.addEventListener("change", e => {
      if (!e.target || !e.target.closest || e.target.closest(".file-pick")) return;
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => $$(".file-pick", form).forEach(p => { if (p._refreshName) p._refreshName(); }), 250);
    });
    $$("[data-file-clear]", form).forEach(b => b.addEventListener("click", async () => {
      if (!rec) return;
      const what = (b.dataset.fileLabel || "file").toLowerCase();
      if (!(await confirmSheet({ title: "Remove the " + what + "?", message: "The " + what + " is taken off this entry (the file itself stays in Drive). Only do this if you meant to remove it — to save other changes, tap Cancel and then Save.", submitLabel: "Remove " + what, danger: true }))) return;
      try {
        C.busy(true);
        const r = await C.api(ctx.key + ".clearFile", { module: ctx.key, table: rec.table, id: rec.id, field: b.dataset.fileClear, reload: true });
        if (r.moduleData && ctx.applyData) ctx.applyData(r.moduleData);
        toast("File removed"); rec.close(); C.render();
      } catch (err) { toast(err.message, true); } finally { C.busy(false); }
    }));
  }
  document.addEventListener("click", e => {
    const o = e.target.closest("[data-file-open]");
    if (o) { e.preventDefault(); openFile(o.dataset.fileOpen); }
  });

  // ------------------------------------------------------------------
  // Record form (add / edit / delete) for any table
  // ------------------------------------------------------------------
  // opts: { prefill, title, onCreated(id, values), onSaved(), lockList, hide: [field names], extraBody }
  const TODAY_FIELDS = ["Date", "Date Submitted", "Paid Date", "Last Given", "Purchase Date", "Balance Date", "Battery Install Date", "Start Date", "When"];
  function recordForm(ctx, table, id, opts) {
    opts = opts || {};
    const t = ctx.schema(table);
    const row = id ? ctx.rows(table, true).find(r => r[t.id] === id) : null;
    if (id && !row) { toast("That entry no longer exists.", true); return; }
    const values = Object.assign({}, ctx.defaults ? ctx.defaults(table) : {}, opts.prefill || {}, row || {});
    t.fields.forEach(f => { if (values[f.name] === undefined && f.default !== undefined && !row) values[f.name] = f.default; });
    // New entries: dates for when something happened start on today (change as needed). Future and
    // optional dates (end, due, follow-up, expires, birth, sold…) stay blank. Editing never changes dates.
    if (!row) t.fields.forEach(f => {
      if ((values[f.name] !== undefined && values[f.name] !== "") || TODAY_FIELDS.indexOf(f.name) === -1) return;
      if (f.type === "date") values[f.name] = isoDay(new Date());
      if (f.type === "datetime") { const d = new Date(); values[f.name] = isoDay(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
    });
    const editable = row ? tableCan(ctx, table, "edit", row) : tableCan(ctx, table, "add", null, values);
    const canDel = row && tableCan(ctx, table, "delete", row);
    const admin = C.isAdmin();
    const hidden = name => (opts.hide || []).indexOf(name) !== -1 || (name === "List" && opts.lockList) ||
      (ctx.hideField && ctx.hideField(table, name, values, row));
    const body =
      (opts.extraBody || "") +
      (row ? '<div class="meta rec-meta">' + esc(row[t.id]) + (row["Added By"] ? ' · added by ' + esc(userLabel(ctx, row["Added By"])) : "") +
        (row["Active"] === false ? ' · <b>turned off</b>' : "") + '</div>' : "") +
      t.fields.map(f => fieldHtml(ctx, table, f, values[f.name], { hidden: hidden(f.name), readOnly: !editable })).join("") +
      (row && (canDel || admin || (t.kind === "list" && editable)) ? '<div class="danger-zone">' +
        (t.kind === "list" && editable ? '<button type="button" class="btn" data-rf="toggle">' + (row["Active"] === false ? "Turn back on" : "Turn off") + '</button>' : "") +
        (canDel ? '<button type="button" class="btn danger" data-rf="delete">' + (t.kind === "list" ? "Delete" : "Delete") + '</button>' : "") +
        (admin && t.kind === "record" ? '<button type="button" class="btn danger" data-rf="purge">Delete permanently</button>' : "") +
        '</div>' : "");
    const title = opts.title || (row ? (editable ? "Edit " : "") + ctx.title(table, row) : "Add " + ctx.singular(table));
    let formEl = null;
    openSheet({
      title: title, body: body, noSubmit: !editable, cancelLabel: editable ? "Cancel" : "Close",
      submitLabel: row ? "Save" : "Add",
      onReady: (form, close) => {
        formEl = form;
        $$("input, select, textarea", form).forEach(el => { if (!editable && el.type !== "hidden") el.disabled = true; });
        wireAddNew(ctx, table, form);
        wireFiles(ctx, form, row ? { table: table, id: id, close: close } : null, table);
        if (ctx.onFormReady) ctx.onFormReady(table, form, row);
        $$("[data-rf]", form).forEach(b => b.addEventListener("click", async () => {
          const act = b.dataset.rf;
          try {
            if (act === "toggle") {
              await ctx.save("modSetActive", { table: table, id: id, active: row["Active"] === false }, row["Active"] === false ? "Turned back on" : "Turned off");
              close();
            } else if (act === "delete") {
              const msg = t.kind === "list" ? "Delete " + ctx.title(table, row) + "? If it's used anywhere it's turned off instead, so old entries keep it."
                : "Delete " + ctx.title(table, row) + "? It disappears from the app; an admin can bring it back.";
              if (!(await confirmSheet({ title: "Delete?", message: msg, submitLabel: "Delete", danger: true }))) return;
              const r = await ctx.save("modDelete", { table: table, id: id },
                res => res.result === "inactivated" ? "It's in use, so it was turned off instead" : "Deleted");
              if (r) close();
            } else if (act === "purge") {
              if (!(await confirmSheet({ title: "Delete permanently?", message: ctx.title(table, row) + " will be removed from the sheet for good. This can't be undone.", submitLabel: "Delete permanently", danger: true }))) return;
              const r = await ctx.save("modPurge", { table: table, id: id }, "Deleted permanently");
              if (r) close();
            }
          } catch (err) { toast(err.message, true); }
        }));
      },
      onSubmit: async (v) => {
        const payload = {};
        t.fields.forEach(f => {
          if (f.readOnly || !(f.name in v)) return;
          if (v[f.name] === NEW) return;
          payload[f.name] = v[f.name];
        });
        let res;
        const send = extra => ctx.save(row ? "modUpdate" : "modAdd", Object.assign({ table: table, id: id || undefined, values: payload }, extra || {}),
          row ? "Saved" : ctx.singular(table).replace(/^./, c => c.toUpperCase()) + " added", { keepOpen: true });
        try {
          res = await send();
        } catch (err) {
          if (err.code !== "CONFIRM" || !ctx.confirm) throw err;
          const answer = await ctx.confirm(err.confirm);
          if (answer === null) return false;
          res = await send(answer);
        }
        if (!res) return false;
        const picked = pickedFiles(formEl);
        for (const p of picked) {
          try { await uploadFile(ctx, table, row ? id : res.id, p.field, p.file); }
          catch (err) { toast(err.message, true); }
        }
        if (!row && opts.onCreated) await opts.onCreated(res.id, payload);
        // A module can follow up on a new record (e.g. Financial opens the bill form for a new account).
        if (!row && ctx.afterCreate) { const fe = formEl; setTimeout(() => ctx.afterCreate(table, res.id, payload, fe), 350); }
        if (opts.onSaved) opts.onSaved(res);
        return true;
      }
    });
  }

  // Yes / no question in a sheet. Resolves true / false.
  function confirmSheet(o) {
    return new Promise(resolve => {
      let answered = false;
      openSheet({
        title: o.title, body: '<p class="confirm-msg">' + esc(o.message) + '</p>', submitLabel: o.submitLabel || "OK", danger: !!o.danger,
        cancelLabel: o.cancelLabel || "Cancel",
        onClose: () => { if (!answered) resolve(false); },
        onSubmit: async () => { answered = true; resolve(true); return true; }
      });
    });
  }
  // Three-way question: resolves "a", "b", or null (cancelled).
  function chooseSheet(o) {
    return new Promise(resolve => {
      let answered = false;
      openSheet({
        title: o.title, noSubmit: true,
        body: '<p class="confirm-msg">' + esc(o.message) + '</p><div class="choice-btns">' +
          o.choices.map(c => '<button type="button" class="btn ' + (c.primary ? "primary" : "") + '" data-choice="' + esc(c.value) + '">' + esc(c.label) + '</button>').join("") + '</div>',
        onClose: () => { if (!answered) resolve(null); },
        onReady: (form, close) => $$("[data-choice]", form).forEach(b => b.addEventListener("click", () => { answered = true; resolve(b.dataset.choice); close(); }))
      });
    });
  }

  // ------------------------------------------------------------------
  // List manager screen (chores, venues, list values, consequences, seasons, settings)
  // ------------------------------------------------------------------
  // opts: { table, list (for the Lists table), title, sub(row), sort(a,b), back }
  function listView(ctx, opts) {
    const t = ctx.schema(opts.table);
    let rows = ctx.rows(opts.table).filter(r => !opts.list || r["List"] === opts.list);
    rows.sort(opts.sort || ((a, b) => ((b["Active"] !== false) - (a["Active"] !== false)) ||
      ctx.title(opts.table, a).localeCompare(ctx.title(opts.table, b), undefined, { numeric: true })));
    const canAdd = tableCan(ctx, opts.table, "add", null, opts.list ? { "List": opts.list } : {});
    const rowHtml = r =>
        '<div class="list-item ' + (r["Active"] === false ? "dim" : "") + '" role="button" tabindex="0" data-mod-edit="' + esc(opts.table) + '" data-id="' + esc(r[t.id]) + '">' +
        '<div class="body"><div class="title">' + esc(opts.label ? opts.label(r) : ctx.refLabel(opts.table, r)) + '</div>' +
        (opts.sub && opts.sub(r) ? '<div class="sub">' + esc(opts.sub(r)) + '</div>' : "") +
        (opts.subHtml && opts.subHtml(r) ? '<div class="sub">' + opts.subHtml(r) + '</div>' : "") + '</div>' +
        (r["Active"] === false ? '<span class="pill">Off</span>' : "") + '</div>';
    // opts.sorts: extra sort / group choices (Name is always first); the list's own order otherwise.
    const nameOf = r => opts.label ? opts.label(r) : ctx.refLabel(opts.table, r);
    const listHtml = opts.sorts ? sortList({ key: ctx.key + ":" + opts.table + (opts.list ? ":" + opts.list : ""), rows: rows, rowHtml: rowHtml, def: "name", tie: nameOf,
        first: (a, b) => (b["Active"] !== false) - (a["Active"] !== false), empty: "Nothing here yet.", subtotal: opts.subtotal,
        options: [{ k: "name", label: "Name", value: nameOf }].concat(opts.sorts) })
      : '<div class="card list">' + (rows.map(rowHtml).join("") || '<div class="empty">Nothing here yet.</div>') + '</div>';
    const html =
      (canAdd ? '<div class="actions" style="margin:0 0 12px"><button class="btn primary" data-mod-add="' + esc(opts.table) + '"' +
        (opts.list ? ' data-list="' + esc(opts.list) + '"' : "") + '>' + ICONS.plus + 'Add</button></div>' : "") +
      listHtml +
      (t.kind === "list" ? '<p class="hint">Deleting one that’s used on old entries turns it off instead, so those entries keep it.</p>' : "");
    return { title: opts.title, back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Sortable lists: "Sort by" + direction above a list; a "group" choice makes sections with
  // subtotals. The choice is remembered per list on this device.
  // opts: { key, rows, rowHtml(row), options: [{ k, label, value(row), dir: "asc"|"desc",
  //         group(row) → section name, groupOrder: [names] }], def, tie(row) → name for ties,
  //         first(a, b) → e.g. ended ones last, subtotal(rows) → text for a section header,
  //         empty: text, wrap(innerHtml) → card html (default card list) }
  // ------------------------------------------------------------------
  let SORTS = {};
  try { SORTS = JSON.parse(localStorage.getItem("hh_sort") || "{}") || {}; } catch (e) { SORTS = {}; }
  function sortChoice(key, options, def) {
    const saved = SORTS[key] || {};
    const opt = options.find(o => o.k === saved.by) || options.find(o => o.k === def) || options[0];
    const dir = saved.by === opt.k && (saved.dir === "asc" || saved.dir === "desc") ? saved.dir : (opt.dir || "asc");
    return { opt: opt, dir: dir };
  }
  function cmpVals(a, b) {
    const blank = v => v === "" || v === null || v === undefined || (typeof v === "number" && isNaN(v));
    if (blank(a) && blank(b)) return 0;
    if (blank(a)) return 1;
    if (blank(b)) return -1;
    if (typeof a === "number" && typeof b === "number") return a - b;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  }
  function sortBar(key, options, ch) {
    if (options.length < 2) return "";
    return '<div class="sort-bar"><label for="sort_' + esc(key) + '">Sort by</label><select id="sort_' + esc(key) + '" data-sort-key="' + esc(key) + '">' +
      options.map(o => '<option value="' + esc(o.k) + '"' + (o.k === ch.opt.k ? " selected" : "") + '>' + esc(o.label) + '</option>').join("") + '</select>' +
      '<button type="button" class="icon-btn sort-dir" data-sort-dir="' + esc(key) + '" data-dir="' + ch.dir + '" aria-label="' + (ch.dir === "asc" ? "Ascending: tap for descending" : "Descending: tap for ascending") + '">' +
      (ch.dir === "asc" ? "↑" : "↓") + '</button></div>';
  }
  function sortList(o) {
    const ch = sortChoice(o.key, o.options, o.def), opt = ch.opt, sign = ch.dir === "desc" ? -1 : 1;
    const tie = o.tie || (() => "");
    const val = opt.value || tie;
    const first = o.first || (() => 0);
    const wrap = o.wrap || (inner => '<div class="card list">' + inner + '</div>');
    const sorted = o.rows.slice().sort((a, b) => first(a, b) || sign * cmpVals(val(a), val(b)) || cmpVals(tie(a), tie(b)));
    let body;
    if (!o.rows.length) body = '<div class="card"><div class="empty">' + esc(o.empty || "Nothing here yet.") + '</div></div>';
    else if (opt.group) {
      const names = [];
      sorted.forEach(r => { const g = opt.group(r) || "Not set"; if (names.indexOf(g) === -1) names.push(g); });
      const order = opt.groupOrder || [];
      names.sort((a, b) => {
        const ia = order.indexOf(a), ib = order.indexOf(b);
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
        return (a === "Not set") - (b === "Not set") || sign * cmpVals(a, b);
      });
      body = names.map(g => {
        const rs = sorted.filter(r => (opt.group(r) || "Not set") === g)
          .sort((a, b) => first(a, b) || (opt.inner ? sign * cmpVals(opt.inner(a), opt.inner(b)) : 0) || cmpVals(tie(a), tie(b)));
        const st = o.subtotal ? o.subtotal(rs) : "";
        return C.section(g + " (" + rs.length + ")", wrap(rs.map(o.rowHtml).join("")), st ? '<span class="sort-sub">' + esc(st) + '</span>' : "");
      }).join("");
      if (o.subtotal && names.length > 1) body += '<p class="sort-total">' + esc("Total · " + o.subtotal(o.rows)) + '</p>';
    } else {
      const st = o.subtotal ? o.subtotal(o.rows) : "";
      body = (st ? '<p class="sort-total top">' + esc(plural(o.rows.length, o.noun || "item") + " · " + st) + '</p>' : "") + wrap(sorted.map(o.rowHtml).join(""));
    }
    return sortBar(o.key, o.options, ch) + body;
  }
  const plural = (n, w) => n + " " + (n === 1 ? w : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : w + "s");
  document.addEventListener("change", e => {
    const sel = e.target.closest && e.target.closest("[data-sort-key]");
    if (!sel) return;
    SORTS[sel.dataset.sortKey] = { by: sel.value };
    try { localStorage.setItem("hh_sort", JSON.stringify(SORTS)); } catch (err) { }
    C.render();
  });
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-sort-dir]");
    if (!b) return;
    const k = b.dataset.sortDir, sel = document.querySelector('[data-sort-key="' + k + '"]');
    SORTS[k] = { by: sel ? sel.value : (SORTS[k] || {}).by, dir: b.dataset.dir === "asc" ? "desc" : "asc" };
    try { localStorage.setItem("hh_sort", JSON.stringify(SORTS)); } catch (err) { }
    C.render();
  });

  // ------------------------------------------------------------------
  // Deleted items (admins): restore or delete permanently
  // ------------------------------------------------------------------
  const deletedCache = {};
  function deletedView(ctx) {
    const d = deletedCache[ctx.key];
    if (!d) {
      C.api("modDeleted", { module: ctx.key }).then(r => { deletedCache[ctx.key] = r.deleted; C.render(); }).catch(C.handleError);
      return { title: "Deleted items", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    const html = d.length ? '<div class="card list">' + d.map(x =>
      '<div class="list-item"><div class="body"><div class="title">' + esc(x.title) + '</div>' +
      '<div class="sub">' + esc(x.tableLabel + " · deleted " + fmtDayTime(x.deletedAt) + " by " + userLabel(ctx, x.deletedBy)) + '</div>' +
      '<div class="actions"><button class="btn" data-del-restore="' + esc(x.table) + '" data-id="' + esc(x.id) + '">Restore</button>' +
      '<button class="btn danger" data-del-purge="' + esc(x.table) + '" data-id="' + esc(x.id) + '" data-title="' + esc(x.title) + '">Delete permanently</button></div></div></div>').join("") + '</div>'
      : '<div class="card"><div class="empty">Nothing has been deleted.</div></div>';
    return { title: "Deleted items", back: true, html: html + '<p class="hint">Deleted entries are hidden everywhere until you restore them. Permanent deletes are always written to the Change Log.</p>' };
  }

  // Phone fields: tidy to (###) ###-#### when you leave the box.
  document.addEventListener("focusout", e => {
    const i = e.target;
    if (i && i.matches && i.matches('.field input[type="tel"]') && i.value.trim()) i.value = phone(i.value);
  });

  // Several-people pickers: keep the hidden value in step with the tick boxes.
  document.addEventListener("change", e => {
    const c = e.target;
    if (!c || !c.dataset || !c.dataset.usersFor) return;
    const field = c.closest(".field"), hidden = field && field.querySelector('input[type="hidden"][name="' + c.dataset.usersFor + '"]');
    if (hidden) hidden.value = $$('input[data-users-for]', field).filter(x => x.checked).map(x => x.value).join(",");
  });

  // Clicks for the shared screens (each module passes its ctx via HH_MOD.current).
  document.addEventListener("click", async e => {
    const ctx = HH_MOD.current;
    if (!ctx || e.target.closest("a.tel-link")) return;
    const add = e.target.closest("[data-mod-add]");
    if (add) { recordForm(ctx, add.dataset.modAdd, "", add.dataset.list ? { prefill: { "List": add.dataset.list }, lockList: true } : {}); return; }
    const edit = e.target.closest("[data-mod-edit]");
    if (edit) { recordForm(ctx, edit.dataset.modEdit, edit.dataset.id, ctx.formOpts ? ctx.formOpts(edit.dataset.modEdit, edit.dataset.id) : {}); return; }
    const rest = e.target.closest("[data-del-restore]");
    if (rest) {
      try { await ctx.save("modRestore", { table: rest.dataset.delRestore, id: rest.dataset.id }, "Restored"); delete deletedCache[ctx.key]; C.render(); }
      catch (err) { toast(err.message, true); }
      return;
    }
    const purge = e.target.closest("[data-del-purge]");
    if (purge) {
      if (!(await confirmSheet({ title: "Delete permanently?", message: purge.dataset.title + " will be removed from the sheet for good. This can't be undone.", submitLabel: "Delete permanently", danger: true }))) return;
      try { await ctx.save("modPurge", { table: purge.dataset.delPurge, id: purge.dataset.id }, "Deleted permanently"); delete deletedCache[ctx.key]; C.render(); }
      catch (err) { toast(err.message, true); }
    }
  });

  const HH_MOD = window.HH_MOD = {
    current: null,
    money: money, parseIso: parseIso, isoDay: isoDay, fmtDay: fmtDay, fmtTime: fmtTime, fmtDayTime: fmtDayTime,
    userName: userName, userLabel: userLabel, phone: phone, phoneLink: phoneLink,
    can: can, tableCan: tableCan, fieldHtml: fieldHtml, recordForm: recordForm, confirmSheet: confirmSheet, chooseSheet: chooseSheet,
    listView: listView, deletedView: deletedView, sortList: sortList, cmpVals: cmpVals, sortChoice: sortChoice, sortBar: sortBar, clearDeleted: key => { delete deletedCache[key]; },
    dropSort: dropSort, dropCmp: dropCmp, listOptions: listOptions, usersByName: usersByName,
    fileHtml: fileHtml, clearFileStore: clearFileStore, uploadFile: uploadFile, pickedFiles: pickedFiles, wireFiles: wireFiles, fileNamePreview: fileNamePreview, filePicker: filePicker, addMedia: addMedia, photosToPdf: photosToPdf, prepareFile: prepareFile, wireAddNew: wireAddNew, addNew: addNew, addListValue: addListValue, shownValue: shownValue
  };
})();
