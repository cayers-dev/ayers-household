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
  // Choices for a link (ref) field: active, not deleted, plus the current value.
  function refChoices(ctx, f, current) {
    const rt = ctx.schema(f.ref);
    return ctx.rows(f.ref).filter(r => !r["Deleted"] && (r["Active"] !== false || r[rt.id] === current) && (!ctx.refFilter || r[rt.id] === current || ctx.refFilter(f, r)))
      .map(r => ({ value: r[rt.id], label: ctx.refLabel(f.ref, r) + (r["Active"] === false ? " (off)" : "") }))
      .sort((a, b) => ctx.refSort ? ctx.refSort(f.ref, a, b) : a.label.localeCompare(b.label));
  }
  function listChoices(ctx, f, current) {
    const opts = (f.options || []).slice();
    if (current && opts.indexOf(current) === -1) opts.unshift(current);
    return opts.map(o => ({ value: o, label: o }));
  }
  // Can this person add a new choice to the field's list from inside a form?
  function canAddChoice(ctx, f) {
    if (f.type === "ref") return (ctx.schema(f.ref).kind === "list" || ctx.schema(f.ref).addNew === true) && tableCan(ctx, f.ref, "add");
    if (f.type === "list") return tableCan(ctx, "lists", "add", null, { "List": f.list });
    return false;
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
      return '<div class="field file-field"><label>' + label + '</label>' +
        (v ? '<div class="file-current">' + fileHtml(ctx, v, "file-thumb") + '</div>' : "") +
        (ro ? "" : filePicker(f.name, v ? "Replace" : "Add photo or file", v ? '<button type="button" class="link-btn" data-file-clear="' + esc(f.name) + '">Remove</button>' : "")) +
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
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + ' data-field="' + esc(f.name) + '" data-prev="' + esc(v) + '">' +
          '<option value="">' + (f.required ? "Choose…" : "") + '</option>' +
          choices.map(c => '<option value="' + esc(c.value) + '"' + (String(c.value) === String(v) ? " selected" : "") + '>' + esc(c.label) + '</option>').join("") +
          (canAddChoice(ctx, f) ? '<option value="' + NEW + '">＋ Add new…</option>' : "") + '</select>';
        break;
      }
      case "users": {
        // Tick boxes, one per person; the hidden input holds "USR-1,USR-2".
        const users = (ctx.data().users || []), picked = String(v).split(",").filter(Boolean);
        return '<div class="field"><label>' + label + (f.required ? ' <span class="req">*</span>' : "") + '</label><div class="users-pick">' +
          users.map(u => '<label class="check"><input type="checkbox" data-users-for="' + esc(f.name) + '" value="' + esc(u.id) + '"' + (picked.indexOf(u.id) !== -1 ? " checked" : "") + '> ' + esc(u.name) + '</label>').join("") +
          '</div><input type="hidden" name="' + esc(f.name) + '" value="' + esc(picked.join(",")) + '">' + hint + '</div>';
      }
      case "user": {
        const users = (ctx.data().users || []);
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + '><option value="">' + (f.required ? "Choose…" : "") + '</option>' +
          users.map(u => '<option value="' + esc(u.id) + '"' + (u.id === v ? " selected" : "") + '>' + esc(u.name) + '</option>').join("") + '</select>';
        break;
      }
      case "choice":
        input = '<select id="' + id + '" name="' + esc(f.name) + '"' + req + '>' + (f.required ? "" : '<option value=""></option>') +
          (f.options || []).map(o => '<option value="' + esc(o) + '"' + (String(o) === String(v || f.default || "") ? " selected" : "") + '>' + esc(o) + '</option>').join("") + '</select>';
        break;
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

  // "+ Add new…" in a dropdown: opens that list's form on top; the new choice is picked when saved.
  function wireAddNew(ctx, table, form) {
    $$("select[data-field]", form).forEach(sel => {
      sel.addEventListener("change", () => {
        if (sel.value !== NEW) { sel.dataset.prev = sel.value; return; }
        const f = ctx.schema(table).fields.find(x => x.name === sel.dataset.field);
        const prev = sel.dataset.prev || "";
        sel.value = prev;
        const onCreated = async newId => {
          await ctx.reload();
          const f2 = ctx.schema(table).fields.find(x => x.name === f.name);
          const fresh = document.createElement("div");
          fresh.innerHTML = fieldHtml(ctx, table, f2, f.type === "ref" ? newId : newId, {});
          const newSel = $("select", fresh);
          sel.innerHTML = newSel.innerHTML;
          sel.value = newId; sel.dataset.prev = newId;
          sel.dispatchEvent(new Event("input", { bubbles: true }));
        };
        if (f.type === "ref") recordForm(ctx, f.ref, "", { onCreated: onCreated });
        else recordForm(ctx, "lists", "", { prefill: { "List": f.list }, lockList: true, onCreated: (id, values) => onCreated(values["Value"]) });
      });
    });
  }

  // ------------------------------------------------------------------
  // Files (photos, cards, receipts): picked in a form, uploaded after the record is saved.
  // Shown through the module's "<module>.file" action so they stay private to app users.
  // ------------------------------------------------------------------
  const driveId = url => { const m = /\/d\/([A-Za-z0-9_-]{10,})/.exec(String(url || "")); return m ? m[1] : ""; };
  const fileCache = {};   // fileId -> { url (blob), mime, name } | { loading } | { error }
  function fileHtml(ctx, url, cls) {
    const id = driveId(url);
    if (!id) return "";
    const c = fileCache[id];
    if (c && c.mime === "application/pdf") return '<button type="button" class="btn file-pdf" data-file-open="' + esc(id) + '">' + ICONS.next + ' Open PDF</button>';
    return '<img class="' + esc(cls || "file-thumb") + '" alt="" data-file-id="' + esc(id) + '" data-file-mod="' + esc(ctx.key) + '"' + (c && c.url ? ' src="' + c.url + '"' : "") +
      ' role="button" tabindex="0" data-file-open="' + esc(id) + '">';
  }
  function hydrateFiles(root) {
    $$("img[data-file-id]", root || document).forEach(img => {
      const id = img.dataset.fileId, c = fileCache[id];
      if (c && c.url) { if (img.getAttribute("src") !== c.url) img.src = c.url; return; }
      // A photo that didn't load is tried again after a few seconds (up to 4 times).
      if (c && !(c.error && c.tries < 4 && Date.now() - c.at > 8000)) return;
      const tries = c ? c.tries : 0;
      img.classList.remove("file-missing");
      fileCache[id] = { loading: true, tries: tries + 1 };
      C.api(img.dataset.fileMod + ".file", { fileId: id }).then(r => {
        const bin = atob(r.file.data), arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([arr], { type: r.file.mimeType }));
        fileCache[id] = { url: url, mime: r.file.mimeType, name: r.file.name };
        if (r.file.mimeType === "application/pdf") C.render();
        else $$('img[data-file-id="' + id + '"]').forEach(x => { x.src = url; });
      }).catch(() => {
        fileCache[id] = { error: true, tries: tries + 1, at: Date.now() };
        $$('img[data-file-id="' + id + '"]').forEach(x => x.classList.add("file-missing"));
        setTimeout(() => hydrateFiles(), 9000);
      });
    });
  }
  new MutationObserver(() => hydrateFiles()).observe(document.documentElement, { childList: true, subtree: true });
  function openFile(id) {
    const c = fileCache[id];
    if (c && c.error) { delete fileCache[id]; hydrateFiles(); toast("Loading that file again…"); return; }
    if (!c || !c.url) { toast("Still loading, try again in a moment."); return; }
    if (c.mime === "application/pdf") { window.open(c.url, "_blank"); return; }
    const v = document.createElement("div");
    v.className = "file-viewer";
    v.innerHTML = '<img alt="" src="' + c.url + '"><button type="button" class="icon-btn" aria-label="Close">' + ICONS.close + '</button>';
    document.body.appendChild(v);
    v.addEventListener("click", () => v.remove());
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
  // files: one File (photo or PDF) or several photos (joined into one PDF).
  async function uploadFile(ctx, table, id, field, files) {
    files = Array.isArray(files) ? files : [files];
    const f = files.length > 1 ? await photosToPdf(files) : await prepareFile(files[0]);
    C.busy(true);
    try {
      const r = await C.api(ctx.key + ".upload", { module: ctx.key, table: table, id: id, field: field, file: f, reload: true });
      if (r.moduleData && ctx.applyData) ctx.applyData(r.moduleData);
      toast(files.length > 1 ? "Saved as one PDF (" + files.length + " pages)" : "File saved");
      C.render();
      return r;
    } finally { C.busy(false); }
  }
  // A picker: "Add photo or file" (several at once is fine), then "+ Add page" for more (camera: one photo per tap).
  function filePicker(key, label, extra) {
    return '<div class="file-actions file-pick" data-file-key="' + esc(key) + '"><label class="btn file-btn"><input type="file" accept="image/*,application/pdf" multiple data-file-input="' + esc(key) + '"> <span class="file-btn-l">' + esc(label) + '</span></label>' +
      (extra || "") + '<span class="file-picked"></span><button type="button" class="link-btn file-reset" hidden>Clear</button></div>';
  }
  function pickedFiles(form) {
    return form ? $$(".file-pick", form).filter(p => p._files && p._files.length).map(p => ({ field: p.dataset.fileKey, file: p._files, files: p._files })) : [];
  }
  function wireFiles(ctx, form, rec) {
    $$(".file-pick", form).forEach(p => {
      const show = () => {
        const n = (p._files || []).length, s = p.querySelector(".file-picked"), l = p.querySelector(".file-btn-l");
        s.textContent = !n ? "" : n === 1 ? p._files[0].name + " (saved with the form)" : n + " pages – saved as one PDF";
        p.querySelector(".file-reset").hidden = !n;
        if (n) l.textContent = "+ Add page";
      };
      p.addEventListener("change", e => {
        const i = e.target;
        if (!i.matches("input[type=file]") || !i.files || !i.files.length) return;
        p._files = (p._files || []).concat(Array.from(i.files));
        i.value = "";
        show();
      });
      p.querySelector(".file-reset").addEventListener("click", () => { p._files = []; show(); p.querySelector(".file-btn-l").textContent = "Add photo or file"; });
    });
    $$("[data-file-clear]", form).forEach(b => b.addEventListener("click", async () => {
      if (!rec) return;
      if (!(await confirmSheet({ title: "Remove file?", message: "The file is unlinked here. It stays in the Vehicles folder in Drive.", submitLabel: "Remove", danger: true }))) return;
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
        wireFiles(ctx, form, row ? { table: table, id: id, close: close } : null);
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
    fileHtml: fileHtml, uploadFile: uploadFile, pickedFiles: pickedFiles, wireFiles: wireFiles, filePicker: filePicker, photosToPdf: photosToPdf, prepareFile: prepareFile, wireAddNew: wireAddNew, shownValue: shownValue
  };
})();
