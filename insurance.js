/* Ayers Household - Insurance screens
 * Insurance home (policies by type, ID cards, claims, renewals coming up), one policy (contacts with
 * tap-to-call, what it covers, the current term with its coverages and payments, the payment bill,
 * documents, beneficiaries, claims, past terms, Renew and Replace), one term, claims (every claim,
 * vehicle accidents included: steps, checklist, other parties, money, photos, communication log,
 * repair and rental), ID cards (the current auto card for each vehicle, past cards), and the lists.
 * Data comes from insurance.load; adds and edits use the shared module engine (modules.js).
 * Access follows each policy's type: Auto, Life, Health (health, dental, vision) and General areas;
 * claims are in the Claims area (and a Life or Health claim also needs that type).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $$, toast, ICONS, svg, section, plural } = C;

  const st = { data: null, loading: false, error: "", showPast: false, from: "", to: "", pastPolicies: false };
  const IC = {
    shield: svg('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/>'),
    card: svg('<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 9.5h18M6.5 14.5h4"/>'),
    doc: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'),
    claim: svg('<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/>'),
    phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
    person: svg('<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>'),
    house: svg('<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/>'),
    car: svg('<path d="M4 16v-4l2-5h12l2 5v4z"/><circle cx="7.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="16.5" r="1.6"/>'),
    paw: svg('<ellipse cx="12" cy="16" rx="4.2" ry="3.4"/><circle cx="6.2" cy="10.6" r="1.8"/><circle cx="9.4" cy="6.8" r="1.8"/><circle cx="14.6" cy="6.8" r="1.8"/><circle cx="17.8" cy="10.6" r="1.8"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    people: svg('<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15 14.5a4.5 4.5 0 0 1 6 4.5"/>'),
    chat: svg('<path d="M4 5h16v11H8l-4 4z"/>'),
    bill: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>')
  };
  const TYPE_AREA = { "Auto": "auto", "Life": "life", "Health": "health", "Dental": "health", "Vision": "health" };
  const KIND_FOR_TYPE = { "Auto": "Vehicle", "Home": "Property", "Renters": "Property", "Earthquake": "Property", "Flood": "Property", "Umbrella": "Person",
    "Life": "Person", "Health": "Person", "Dental": "Person", "Vision": "Person", "Pet": "Pet" };
  const KIND_FIELD = { "Vehicle": ["Vehicle ID"], "Pet": ["Pet ID"], "Person": ["Person", "Name"], "Property": ["Address"] };

  const D = () => st.data;
  const rows = t => (D() && D()[t]) || [];
  const byId = (t, id) => { const s = ctx.schema(t); return s && id ? rows(t).find(r => r[s.id] === id) || null : null; };
  const day = s => s ? M.fmtDay(s, { weekday: undefined, year: "numeric" }) : "";
  const today = () => D().today;
  const mdy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? m[2] + "/" + m[3] + "/" + m[1].slice(2) : ""; };
  const listVals = name => rows("lists").filter(l => l["List"] === name && l["Active"] !== false).map(l => l["Value"]);
  const typeOrder = () => listVals("Policy Type");   // home groups: the list's own order (not a dropdown)
  const carrierName = id => { const c = byId("carriers", id); return c ? c["Name"] : ""; };
  const polName = p => p ? [carrierName(p["Carrier"]), p["Type"]].filter(Boolean).join(" ") : "";
  const vehName = id => { const v = (D().vehicles || []).find(x => x.id === id); return v ? v.name : id || ""; };
  const petName = id => { const v = (D().pets || []).find(x => x.id === id); return v ? v.name : id || ""; };
  const bill = id => (D().bills || []).find(b => b.id === id) || null;
  const areaOfType = type => TYPE_AREA[String(type || "")] || "general";
  const typeIcon = type => ({ Auto: IC.car, Home: IC.house, Renters: IC.house, Earthquake: IC.house, Flood: IC.house, Pet: IC.paw, Life: IC.person, Health: IC.person, Dental: IC.person, Vision: IC.person }[type] || IC.shield);
  const money = v => v === "" || v === null || v === undefined ? "" : M.money(v);

  // Terms of a policy, oldest first; the one in effect today (else the latest that started, else the first).
  const termsOf = pid => rows("terms").filter(t => t["Policy ID"] === pid).sort((a, b) => String(a["Start Date"]).localeCompare(String(b["Start Date"])));
  function currentTerm(pid) {
    const ts = termsOf(pid), d = today();
    const on = ts.filter(t => t["Start Date"] <= d && t["End Date"] >= d);
    if (on.length) return on[on.length - 1];
    const past = ts.filter(t => t["Start Date"] <= d);
    return past.length ? past[past.length - 1] : ts[0] || null;
  }
  const termState = t => !t ? "" : t["End Date"] < today() ? "Expired" : t["Start Date"] > today() ? "Upcoming" : "In effect";
  const monthsBetween = (a, b) => { const x = String(a).split("-").map(Number), y = String(b).split("-").map(Number); return Math.max(1, Math.round((y[0] - x[0]) * 12 + (y[1] - x[1]) + (y[2] - x[2]) / 30)); };
  const addMonths = (iso, n) => { const p = String(iso).split("-").map(Number); const d = new Date(p[0], p[1] - 1 + n, p[2]); return M.isoDay(d); };
  const payText = t => {
    if (!t || t["Premium"] === "" || t["Premium"] === undefined) return "";
    const n = Number(t["Payments"]) || 0;
    return money(t["Premium"]) + " for the term" + (n > 1 ? " · " + n + " payments of " + M.money(Math.round(Number(t["Premium"]) / n * 100) / 100) : n === 1 ? " · paid in full" : "") + (t["Payment Plan"] && n !== 1 ? " · " + t["Payment Plan"] : "");
  };
  const coveredLabel = c => c["Kind"] === "Vehicle" ? vehName(c["Vehicle ID"]) : c["Kind"] === "Pet" ? petName(c["Pet ID"]) : c["Kind"] === "Person" ? (c["Person"] ? M.userName(ctx, c["Person"]) : c["Name"]) : c["Address"] || c["Name"];
  const coveredNow = c => !(c["End Date"] && c["End Date"] < today());
  // What a claim is about: its vehicle, else its policy.
  const claimName = c => c["Vehicle ID"] ? vehName(c["Vehicle ID"]) : polName(byId("policies", c["Policy ID"])) || "Claim";
  const placeOf = id => (D().places || []).find(x => x.id === id) || null;

  // Access: a record follows its policy's type (Auto, Life, Health… areas); claims and anything on
  // a claim are in the Claims area (a Life or Health claim also needs that type). Mirrors the server.
  const CLAIM_TABLES = ["claims", "cparties", "cmoney", "clog"];
  const isClaimRec = (table, m) => CLAIM_TABLES.indexOf(table) !== -1 || (table === "docs" && !!m["Claim ID"]);
  function policyOf(table, m) {
    if (table === "policies") return m;
    let pid = m["Policy ID"];
    if (!pid && m["Term ID"]) pid = (byId("terms", m["Term ID"]) || {})["Policy ID"];
    if (!pid && m["Claim ID"]) pid = (byId("claims", m["Claim ID"]) || {})["Policy ID"];
    return byId("policies", pid);
  }
  function areaFor(table, row, values) {
    if (table === "carriers" || table === "lists") return "general";
    const m = Object.assign({}, row || {}, values || {});
    if (isClaimRec(table, m)) return "claims";
    const p = policyOf(table, m);
    return areaOfType(p ? p["Type"] : "");
  }
  function areaCan(table, op, row, values) {
    const area = areaFor(table, row, values), me = C.state.me, m = Object.assign({}, row || {}, values || {});
    if (isClaimRec(table, m)) { const p = policyOf(table, m); if (p && !M.can(ctx, areaOfType(p["Type"]), "view")) return false; }
    if (op === "view") return M.can(ctx, area, "view");
    if (op === "add") return M.can(ctx, area, "add");
    const own = row && row["Added By"] === me.id;
    if (op === "edit") return M.can(ctx, area, "edit") || (own && M.can(ctx, area, "editOwn"));
    return M.can(ctx, area, "delete") || (own && M.can(ctx, area, "deleteOwn"));
  }
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);

  async function load() {
    st.loading = true; st.error = "";
    try { st.data = await C.api("insurance.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { st.loading = false; C.handleError(err); return; }
      st.error = err.message;
    } finally { st.loading = false; }
    if (C.parseRoute().name === "insurance") C.render();
  }

  const ctx = {
    key: "insurance",
    data: () => st.data,
    applyData: d => { st.data = d; },
    schema: t => st.data.schema[t],
    rows: t => rows(t),
    allow: (t, op, row, values) => (t === "carriers" || t === "lists") ? false : areaCan(t, op, row, values),
    locked: (t, row, values) => (t === "carriers" || t === "lists") ? false : !areaCan(t, row ? "edit" : "add", row, values),
    refLabel: (t, r) => {
      switch (t) {
        case "carriers": return r["Name"];
        case "policies": return polName(r) + (r["Status"] && r["Status"] !== "Active" ? " (" + r["Status"].toLowerCase() + ")" : "");
        case "terms": return r["Policy Number"] + " · " + mdy(r["Start Date"]) + " – " + mdy(r["End Date"]);
        case "claims": return claimName(r) + " · " + day(r["Loss Date"]);
        case "lists": return r["Value"];
        default: return r[ctx.schema(t).fields[0].name] || "";
      }
    },
    title: (t, r) => {
      switch (t) {
        case "terms": return "Term " + mdy(r["Start Date"]) + " – " + mdy(r["End Date"]);
        case "covered": return coveredLabel(r) || r["Kind"];
        case "coverages": return r["Coverage"];
        case "docs": return r["Type"] + (r["Vehicle ID"] ? " · " + vehName(r["Vehicle ID"]) : "");
        case "beneficiaries": return r["Name"];
        case "cparties": return r["Name"] + (r["Role"] ? " · " + r["Role"] : "");
        case "cmoney": return r["Kind"] + " · " + r["Category"];
        case "clog": return [r["Type"], r["With"]].filter(Boolean).join(" · ");
        default: return ctx.refLabel(t, r);
      }
    },
    singular: t => ({ carriers: "carrier", policies: "policy", terms: "term", covered: "covered item", coverages: "coverage", docs: "document", beneficiaries: "beneficiary", claims: "claim", cparties: "person", cmoney: "money entry", clog: "log entry", lists: "list value" }[t] || "entry"),
    xrefChoices: (f, v) => {
      const pick = (list, keep) => list.filter(x => keep(x) || x.id === v).map(x => ({ value: x.id, label: x.name }));
      if (f.module === "vehicles" && f.table === "places") return (D().places || []).filter(x => x.active || x.id === v).map(x => ({ value: x.id, label: x.name + (x.type ? " · " + x.type : "") }));
      if (f.module === "vehicles") return pick(D().vehicles || [], x => x.status !== "Sold");
      if (f.module === "pets") return pick(D().pets || [], x => (x.status || "Active") === "Active");
      if (f.module === "financial") return (D().bills || []).map(b => ({ value: b.id, label: b.name + (b.amount !== "" ? " · " + M.money(b.amount) : "") }));
      return [];
    },
    hideField: (t, name, values, row) => (t === "terms" && name === "Task Done" && !(row && row["Renewal Task"] === true)) ||
      (t === "policies" && name === "Replaced By" && !(row && row["Status"] === "Replaced")) ||
      (t === "docs" && ["Policy ID", "Term ID", "Claim ID"].indexOf(name) !== -1) ||
      (["terms", "covered", "beneficiaries"].indexOf(t) !== -1 && name === "Policy ID") ||
      (["cparties", "cmoney", "clog"].indexOf(t) !== -1 && name === "Claim ID") ||
      (t === "coverages" && name === "Term ID"),
    onFormReady: (t, form, row) => {
      const fieldOf = n => { const el = form.querySelector('[name="' + n + '"]'); return el && el.closest(".field"); };
      if (t === "terms") {
        const box = fieldOf("Renewal Task");
        if (box) box.insertAdjacentHTML("beforebegin", '<div class="vh-formhead">Renewal task</div>');
        const end = form.querySelector('[name="End Date"]'), td = form.querySelector('[name="Task Date"]'), on = form.querySelector('[name="Renewal Task"]');
        // Task date follows the expiration date (30 days before) until it's changed by hand.
        const back = iso => { const p = String(iso).split("-").map(Number); return M.isoDay(new Date(p[0], p[1] - 1, p[2] - (D().renewDays || 30))); };
        let touched = !!(row && row["Task Date"]);
        if (td) td.addEventListener("input", () => { touched = true; });
        const follow = () => { if (end && td && end.value && !touched) td.value = back(end.value); };
        if (end) { end.addEventListener("change", follow); end.addEventListener("input", follow); }
        const sync = () => { const yes = !!(on && on.checked); ["Task Date", "Task For"].forEach(n => { const f = fieldOf(n); if (f) f.hidden = !yes; }); if (yes) follow(); if (td) td.required = yes; };
        form.addEventListener("change", sync); sync();
      }
      if (t === "covered") {
        // Show only what the chosen kind needs (vehicle, pet, person or address).
        const kind = form.querySelector('[name="Kind"]');
        const sync = () => { const k = kind ? kind.value : ""; ["Vehicle ID", "Pet ID", "Person", "Name", "Address"].forEach(n => { const f = fieldOf(n); if (f) f.hidden = (KIND_FIELD[k] || []).indexOf(n) === -1 && !(n === "Name" && k === "Property"); }); };
        if (kind) kind.addEventListener("change", sync); sync();
      }
      if (t === "claims") {
        // Recovery only matters when the repair is going through our insurance.
        const sync = () => { const r = form.querySelector('[name="Repair Through"]'), f = fieldOf("Recovery"); if (r && f) f.hidden = r.value !== "Our insurance"; };
        form.addEventListener("change", sync); sync();
      }
      if (t === "cmoney") {
        const sync = () => { const k = (form.querySelector('[name="Kind"]') || {}).value, f = fieldOf("Reimbursable"); if (f) f.hidden = k !== "Cost"; };
        form.addEventListener("change", sync); sync();
      }
      if (t === "docs") {
        const type = form.querySelector('[name="Type"]');
        const sync = () => { const f = fieldOf("Vehicle ID"); if (f) f.hidden = !(type && type.value === "ID card"); };
        if (type) type.addEventListener("change", sync); sync();
      }
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "insurance", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { st.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) st.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load()
  };

  // ------------------------------------------------------------------
  // Forms
  // ------------------------------------------------------------------
  // New policy: then its first term (dates, premium, payments), with a payment bill made next if wanted.
  function addPolicy(type) {
    M.recordForm(ctx, "policies", "", { prefill: { "Type": type || "Auto", "Status": "Active" }, hide: ["Status", "Replaced By", "Bill ID"], title: "Add insurance policy",
      onCreated: id => { location.hash = "#/insurance/p/" + encodeURIComponent(id); setTimeout(() => termForm(id, true), 400); } });
  }
  // A term: new (first or renewal) or existing. Renewing carries dates forward and the same policy
  // number, premium and payments (all changeable); the server brings the coverages over.
  function termForm(pid, first, termId) {
    const p = byId("policies", pid), last = termsOf(pid).slice(-1)[0];
    if (termId) { M.recordForm(ctx, "terms", termId, {}); return; }
    let prefill = { "Policy ID": pid, "Renewal Task": true, "Task For": (C.state.me || {}).id || "", "Payment Plan": "Monthly" };
    if (last) {
      const len = monthsBetween(last["Start Date"], last["End Date"]);
      prefill = Object.assign(prefill, { "Policy Number": last["Policy Number"], "Start Date": last["End Date"], "End Date": addMonths(last["End Date"], len),
        "Premium": last["Premium"], "Payment Plan": last["Payment Plan"], "Payments": last["Payments"], "Task For": last["Task For"] || prefill["Task For"] });
    }
    const wantBill = p && !p["Bill ID"] && D().canAddBill && can("policies", "edit", p);
    st.billNext = !!wantBill;
    M.recordForm(ctx, "terms", "", { prefill: prefill, hide: ["Policy ID"],
      title: last ? "Renew · " + polName(p) : "First term · " + polName(p),
      extraBody: (last ? '<p class="hint">The new term starts with this term’s coverages and the ID cards carry on until new ones are added. Change the policy number if the carrier gave a new one.</p>' : "") +
        (wantBill ? '<label class="check ins-billnext"><input type="checkbox" data-ins-bill checked> Make a payment bill in Financial from this term (amount per payment, months not paid)</label>' : ""),
      onCreated: async termId => {
        if (wantBill && st.billNext) {
          try { await ctx.save("insurance.makeBill", { policyId: pid, termId: termId }, "Payment bill made in Financial"); } catch (err) { toast(err.message, true); }
        }
      } });
  }
  // Switching carriers: a new policy of the same type; this one is marked Replaced (by it).
  function replacePolicy(pid) {
    const p = byId("policies", pid);
    const items = rows("covered").filter(c => c["Policy ID"] === pid && coveredNow(c));
    st.carry = items.length > 0;
    M.recordForm(ctx, "policies", "", { prefill: { "Type": p["Type"], "Status": "Active", "Named Insured": p["Named Insured"] }, hide: ["Status", "Replaced By", "Bill ID"],
      title: "Replace with a new policy",
      extraBody: '<p class="hint">' + esc(polName(p)) + ' will be marked Replaced. Its terms, documents and claims stay with it.</p>' +
        (items.length ? '<label class="check"><input type="checkbox" data-ins-carry checked> Bring over what’s covered (' + esc(items.map(coveredLabel).join(", ")) + ')</label>' : ""),
      onCreated: async id => {
        try {
          if (st.carry) for (const c of items) {
            await C.api("modAdd", { module: "insurance", table: "covered", values: { "Policy ID": id, "Kind": c["Kind"], "Vehicle ID": c["Vehicle ID"], "Pet ID": c["Pet ID"], "Person": c["Person"], "Name": c["Name"], "Address": c["Address"], "Notes": c["Notes"] } });
          }
          await ctx.save("modUpdate", { table: "policies", id: pid, values: { "Status": "Replaced", "Replaced By": id } }, "Old policy marked Replaced");
        } catch (err) { toast(err.message, true); }
        location.hash = "#/insurance/p/" + encodeURIComponent(id);
        setTimeout(() => termForm(id, true), 400);
      } });
  }
  function addCovered(pid) {
    const p = byId("policies", pid);
    M.recordForm(ctx, "covered", "", { prefill: { "Policy ID": pid, "Kind": KIND_FOR_TYPE[p["Type"]] || "Person" }, title: "Add what’s covered · " + polName(p) });
  }
  // Photos / scans / files for a policy, a term or a claim: each file becomes its own document.
  let uploading = false;
  const CLAIM_DOC_TYPES = ["Damage photo", "Scene photo", "Police report", "Estimate", "Invoice", "Rental agreement", "Letter / email", "Check / payment", "Claim letter"];
  function addDocs(o) {
    let kinds = M.listOptions(ctx, "Document Type");
    // On a claim, the claim kinds come first.
    if (o.claimId) kinds = kinds.filter(k => CLAIM_DOC_TYPES.indexOf(k) !== -1).concat(kinds.filter(k => CLAIM_DOC_TYPES.indexOf(k) === -1));
    const kind = o.kind || (o.claimId ? "Damage photo" : o.termId ? "Declarations page" : "Full policy");
    M.addMedia({ title: o.title || "Add a document", kindLabel: "Document type", kinds: kinds, kind: kinds.indexOf(kind) !== -1 ? kind : kinds[0],
      previewName: (k) => M.fileNamePreview(ctx, "docs", "File", "", docValues(o, k)) })
      .then(r => { if (r) uploadDocs(o, r.kind, r.files, r.name); });
  }
  function docValues(o, k) {
    // A full policy belongs to the whole policy; the rest to the term (or the claim).
    const policyLevel = k === "Full policy" && !o.claimId;
    return { "Policy ID": o.policyId, "Term ID": policyLevel ? "" : o.termId || "", "Claim ID": o.claimId || "", "Type": k, "Vehicle ID": o.vehicleId || "", "Date": M.isoDay(new Date()) };
  }
  // Several files at once. Every file is read and shrunk first (phones can lose access to picked photos
  // part-way through), then each becomes its own document. A failed step is tried again; one file that
  // won't go doesn't stop the rest. The screen stays on while it works. Data reloads once at the end.
  async function uploadDocs(o, kind, files, name) {
    const noun = files.every(f => /^image\//.test(f.type)) ? "photo" : "file";
    if (uploading) { toast("Files are still uploading – wait for them to finish.", true); return; }
    uploading = true;
    const bar = document.createElement("div");
    bar.className = "vc-upload"; bar.setAttribute("role", "status");
    document.body.appendChild(bar);
    const say = t => { bar.textContent = t; };
    let lock = null;
    try { lock = navigator.wakeLock ? await navigator.wakeLock.request("screen") : null; } catch (e) { lock = null; }
    const visible = () => document.visibilityState === "visible" ? Promise.resolve() :
      new Promise(r => { const f = () => { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange", f); r(); } }; document.addEventListener("visibilitychange", f); });
    const attempt = async fn => {
      for (let i = 0; ; i++) {
        await visible();
        try { return await fn(); }
        catch (err) { if (i >= 2 || ["AUTH", "FORBIDDEN", "NOT_ALLOWED", "INVALID"].indexOf(err.code) !== -1) throw err; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
      }
    };
    const ready = [], failed = [];
    let added = 0, lastErr = "";
    try {
      for (let i = 0; i < files.length; i++) {
        say("Getting " + noun + " " + (i + 1) + " of " + files.length + " ready…");
        try { ready.push(await M.prepareFile(files[i])); } catch (err) { failed.push(files[i].name || noun + " " + (i + 1)); lastErr = err.message; }
      }
      for (let i = 0; i < ready.length; i++) {
        say("Uploading " + noun + " " + (i + 1) + " of " + ready.length + " – keep the app open");
        try {
          const id = (await attempt(() => C.api("modAdd", { module: "insurance", table: "docs", values: docValues(o, kind) }))).id;
          await attempt(() => C.api("insurance.upload", { module: "insurance", table: "docs", id: id, field: "File", file: ready[i], name: ready.length === 1 ? name || "" : "" }));
          added++;
        } catch (err) { failed.push(ready[i].name || noun + " " + (i + 1)); lastErr = err.message; }
      }
    } finally {
      say("Finishing up…");
      try { await load(); } catch (e) { /* shown on the next screen */ }
      bar.remove();
      if (lock) try { lock.release(); } catch (e) { /* ignore */ }
      uploading = false;
      C.state.homeStale = true;
      C.render();
    }
    if (!failed.length) toast(plural(added, noun === "photo" ? "photo" : "document") + " added");
    else toast(added + " of " + files.length + " " + noun + "s added. " + plural(failed.length, noun) + " didn't upload" + (lastErr ? " (" + lastErr + ")" : "") +
      ". Tap “+ Add” to add " + (failed.length === 1 ? "it" : "them") + " again" + (ready.length > added ? "; a tile that says “No file yet” can take its file too." : "."), true);
  }

  // ------------------------------------------------------------------
  // Pieces
  // ------------------------------------------------------------------
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const tileBtn = (href, icon, label, info, cls) => '<a class="home-link ' + (cls || "") + '" href="' + href + '"><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
    (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';
  const mail = v => v ? '<a href="mailto:' + esc(v) + '">' + esc(v) + '</a>' : "";
  const link = v => v ? '<a href="' + esc(v) + '" target="_blank" rel="noopener">' + esc(String(v).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")) + '</a>' : "";
  const empty = s => '<div class="card"><div class="empty">' + esc(s) + '</div></div>';
  const docRow = d => '<div class="list-item" role="button" tabindex="0" data-mod-edit="docs" data-id="' + esc(d["Document ID"]) + '">' + (d["File"] ? M.fileHtml(ctx, d["File"], "thumb") : '<span class="thumb">' + IC.doc + '</span>') +
    '<div class="body"><div class="title">' + esc(d["Type"] + (d["Vehicle ID"] ? " · " + vehName(d["Vehicle ID"]) : "")) + '</div><div class="sub">' + esc([day(d["Date"]), d["File"] ? "" : "No file yet", d["Notes"]].filter(Boolean).join(" · ")) + '</div></div></div>';
  const docList = (ds, none) => '<div class="card list">' + (ds.map(docRow).join("") || '<div class="empty">' + esc(none || "No documents yet.") + '</div>') + '</div>';
  const policyRow = p => {
    const t = currentTerm(p["Policy ID"]), nowCovered = rows("covered").filter(c => c["Policy ID"] === p["Policy ID"] && coveredNow(c)).map(coveredLabel).filter(Boolean);
    const soon = t && p["Status"] === "Active" && t["End Date"] <= M.isoDay(new Date(M.parseIso(today()).getTime() + 30 * 86400000));
    return '<a class="list-item' + (p["Status"] === "Active" ? "" : " dim") + '" href="#/insurance/p/' + encodeURIComponent(p["Policy ID"]) + '"><span class="thumb">' + typeIcon(p["Type"]) + '</span><div class="body">' +
      '<div class="title">' + esc(polName(p)) + '</div><div class="sub">' + esc([t ? t["Policy Number"] : "No term yet", t ? mdy(t["Start Date"]) + " – " + mdy(t["End Date"]) : "", p["Status"] !== "Active" ? p["Status"] : ""].filter(Boolean).join(" · ")) + '</div>' +
      (nowCovered.length ? '<div class="sub">' + esc(nowCovered.join(", ")) + '</div>' : "") + '</div>' +
      (t && t["End Date"] < today() && p["Status"] === "Active" ? '<span class="pill vh-over">Expired</span>' : soon ? '<span class="pill vh-soon">Renews soon</span>' : "") + '</a>';
  };

  // ------------------------------------------------------------------
  // Screens
  // ------------------------------------------------------------------
  function viewHome() {
    const order = typeOrder(), pos = t => { const i = order.indexOf(t); return i === -1 ? 99 : i; };
    const all = rows("policies"), live = all.filter(p => p["Status"] === "Active"), past = all.filter(p => p["Status"] !== "Active");
    const types = live.map(p => p["Type"]).filter((t, i, a) => a.indexOf(t) === i).sort((a, b) => pos(a) - pos(b) || a.localeCompare(b));
    const nCards = Object.keys(idCards().current).length;
    const openClaims = rows("claims").filter(c => !claimClosed(c)).length;
    const tiles = (M.can(ctx, "auto", "view") ? tileBtn("#/insurance/cards", IC.card, "ID cards", plural(nCards, "current card"), "ins-cards-btn") : "") +
      (M.can(ctx, "claims", "view") ? tileBtn("#/insurance/claims", IC.claim, "Claims", openClaims ? plural(openClaims, "open claim") : "None open", "ins-claims-btn") : "");
    const anyAdd = ["general", "auto", "life", "health"].some(a => M.can(ctx, a, "add"));
    const html = '<div class="home-grid vh-tiles">' + tiles + '</div>' +
      (anyAdd ? '<div class="actions" style="margin:0 0 4px"><button class="btn primary" data-ins="add-policy">' + ICONS.plus + 'Add policy</button></div>' : "") +
      (types.length ? types.map(t => section(t, '<div class="card list">' + live.filter(p => p["Type"] === t).sort((a, b) => polName(a).localeCompare(polName(b))).map(policyRow).join("") + '</div>')).join("")
        : empty("No policies yet.")) +
      (past.length ? '<label class="check vh-pasttoggle"><input type="checkbox" data-ins="pastpol"' + (st.pastPolicies ? " checked" : "") + '> Show cancelled and replaced policies (' + past.length + ')</label>' +
        (st.pastPolicies ? '<div class="card list">' + past.sort((a, b) => pos(a["Type"]) - pos(b["Type"])).map(policyRow).join("") + '</div>' : "") : "") +
      section("Lists & settings", '<div class="card list">' + [["#/insurance/carriers", "Carriers", "Insurance companies and their websites"], ["#/insurance/lists", "Dropdown lists", "Policy types, coverages, document types, claim steps…"]]
        .map(l => '<a class="list-item" href="' + l[0] + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(l[1]) + '</div><div class="sub">' + esc(l[2]) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>') +
      (C.isAdmin() ? '<p class="hint"><a href="#/insurance/deleted">Deleted items</a></p>' : "");
    return { title: "Insurance", back: true, html: html };
  }

  function viewPolicy(pid) {
    const p = byId("policies", pid);
    if (!p) return { title: "Policy", back: true, html: empty("That policy isn’t here any more (or you don’t have access to it).") };
    const edit = can("policies", "edit", p), car = byId("carriers", p["Carrier"]);
    const t = currentTerm(pid), ts = termsOf(pid).slice().reverse();
    const ph = n => p[n] ? M.phoneLink(p[n]) : "";
    const head = '<div class="card hero"><h2>' + esc(polName(p)) + '</h2><div class="meta">' + esc([p["Policy ID"], t ? "Policy " + t["Policy Number"] : "", p["Status"]].filter(Boolean).join(" · ")) + '</div>' +
      (p["Status"] === "Replaced" && p["Replaced By"] ? '<div class="meta">Replaced by <a href="#/insurance/p/' + encodeURIComponent(p["Replaced By"]) + '">' + esc(polName(byId("policies", p["Replaced By"])) || p["Replaced By"]) + '</a></div>' : "") +
      '<div class="actions">' + (edit ? '<button class="btn" data-mod-edit="policies" data-id="' + esc(pid) + '">Edit</button>' : "") +
      (can("terms", "add", null, { "Policy ID": pid }) ? '<button class="btn primary" data-ins="renew" data-id="' + esc(pid) + '">' + (ts.length ? "Renew" : "Add first term") + '</button>' : "") +
      (edit && p["Status"] === "Active" && can("policies", "add", null, { "Type": p["Type"] }) ? '<button class="btn" data-ins="replace" data-id="' + esc(pid) + '">Switch carriers</button>' : "") + '</div></div>';
    // Who to call.
    const contacts = kv([["Roadside assistance", ph("Roadside Phone"), true], ["Claims", ph("Claims Phone"), true], ["Customer service", ph("Service Phone"), true],
      ["Agent", [esc(p["Agent Name"] || ""), ph("Agent Phone"), mail(p["Agent Email"])].filter(Boolean).join(" · "), true], ["Website", car ? link(car["Website"]) : "", true]]);
    const numbers = kv([["Account / member #", p["Account Number"]], ["Group #", p["Group Number"]], ["Named insured", p["Named Insured"]], ["Policy #", t ? t["Policy Number"] : ""]]);
    // What it covers.
    const cov = rows("covered").filter(c => c["Policy ID"] === pid).sort((a, b) => (coveredNow(b) - coveredNow(a)) || coveredLabel(a).localeCompare(coveredLabel(b)));
    const covHtml = '<div class="card list">' + (cov.map(c => '<div class="list-item' + (coveredNow(c) ? "" : " dim") + '" role="button" tabindex="0" data-mod-edit="covered" data-id="' + esc(c["Covered ID"]) + '"><span class="thumb">' +
      ({ Vehicle: IC.car, Pet: IC.paw, Property: IC.house }[c["Kind"]] || IC.person) + '</span><div class="body"><div class="title">' + esc(coveredLabel(c) || c["Kind"]) + '</div><div class="sub">' +
      esc([c["Kind"] === "Property" && c["Name"] ? c["Name"] : "", c["Start Date"] ? "from " + day(c["Start Date"]) : "", c["End Date"] ? (coveredNow(c) ? "until " : "ended ") + day(c["End Date"]) : "", c["Notes"]].filter(Boolean).join(" · ")) + '</div></div></div>').join("") ||
      '<div class="empty">Nothing added yet.</div>') + '</div>';
    // The current term.
    let termHtml = empty("No term yet. Add the policy period (dates and premium).");
    if (t) {
      const cv = rows("coverages").filter(c => c["Term ID"] === t["Term ID"]);
      termHtml = '<div class="card list"><a class="list-item" href="#/insurance/term/' + encodeURIComponent(t["Term ID"]) + '"><div class="body"><div class="title">' + esc(mdy(t["Start Date"]) + " – " + mdy(t["End Date"])) + '</div>' +
          '<div class="sub">' + esc(payText(t)) + '</div>' + (t["Renewal Task"] === true && t["Task Date"] ? '<div class="sub">Renewal task ' + esc(day(t["Task Date"])) + (t["Task Done"] === true ? " · done" : "") + '</div>' : "") + '</div>' +
          '<span class="pill' + (termState(t) === "In effect" ? " vh-ok" : termState(t) === "Expired" ? " vh-over" : "") + '">' + esc(termState(t)) + '</span></a>' +
        cv.map(c => '<div class="list-item" role="button" tabindex="0" data-mod-edit="coverages" data-id="' + esc(c["Coverage ID"]) + '"><div class="body"><div class="title">' + esc(c["Coverage"]) + '</div><div class="sub">' +
          esc([c["Limit"] ? "Limit " + c["Limit"] : "", c["Deductible"] !== "" ? M.money(c["Deductible"]) + " deductible" : "", c["Premium"] !== "" ? M.money(c["Premium"]) : ""].filter(Boolean).join(" · ")) + '</div></div></div>').join("") +
        (can("coverages", "add", null, { "Term ID": t["Term ID"] }) ? '<div class="list-item"><button class="link-btn" data-ins="add-coverage" data-id="' + esc(t["Term ID"]) + '">+ Add coverage</button></div>' : "") + '</div>';
    }
    // ID cards (auto): one per vehicle on this term.
    let cardsHtml = "";
    if (p["Type"] === "Auto" && t) {
      const vids = cov.filter(c => c["Kind"] === "Vehicle" && coveredNow(c)).map(c => c["Vehicle ID"]);
      const cc = idCards();
      cardsHtml = section("ID cards", '<div class="card list">' + (vids.map(vid => {
        const x = cc.byPolicyVehicle[pid + "|" + vid];
        return '<a class="list-item" href="#/insurance/card/' + encodeURIComponent(vid) + '">' + (x && x.doc["File"] ? M.fileHtml(ctx, x.doc["File"], "thumb") : '<span class="thumb">' + IC.card + '</span>') +
          '<div class="body"><div class="title">' + esc(vehName(vid)) + '</div><div class="sub">' + esc(!x ? "No card yet" : x.earlier ? "Card from an earlier term" : !x.doc["File"] ? "No image yet" : "This term") + '</div></div><span class="thumb">' + ICONS.next + '</span></a>';
      }).join("") || '<div class="empty">Add the vehicles this policy covers.</div>') + '</div>');
    }
    // Payment bill (Financial).
    const b = bill(p["Bill ID"]);
    const billHtml = b ? '<div class="card list"><a class="list-item" href="#/financial/bill/' + encodeURIComponent(b.id) + '"><span class="thumb">' + IC.bill + '</span><div class="body"><div class="title">' + esc(b.name) + '</div><div class="sub">' +
        esc([M.money(b.amount), b.frequency, b.skip ? "not paid " + b.skip : "", b.autopay ? "Autopay" : ""].filter(Boolean).join(" · ")) + '</div></div><span class="thumb">' + ICONS.next + '</span></a></div>'
      : p["Bill ID"] ? '<div class="card"><div class="empty">Bill ' + esc(p["Bill ID"]) + ' (in Financial)</div></div>'
      : '<div class="card"><div class="empty">No payment bill linked.' + (D().canAddBill && edit && t ? ' <button class="link-btn" data-ins="make-bill" data-id="' + esc(pid) + '">Make one from this term</button>' : "") + '</div></div>';
    // Documents: the whole policy's, then this term's.
    const pdocs = rows("docs").filter(d => d["Policy ID"] === pid && !d["Term ID"] && !d["Claim ID"]);
    const tdocs = t ? rows("docs").filter(d => d["Term ID"] === t["Term ID"] && d["Type"] !== "ID card" && !d["Claim ID"]) : [];
    const canDoc = can("docs", "add", null, { "Policy ID": pid });
    const docsHtml = (pdocs.length || tdocs.length ? '<div class="card list">' + pdocs.concat(tdocs).map(docRow).join("") + '</div>' : empty("No documents yet."));
    // Home / Renters: collectibles marked "List on Home insurance" (Collectibles).
    const ci = D().collectInsured;
    const collectHtml = ci && ci.count && (p["Type"] === "Home" || p["Type"] === "Renters") ? section("Collectibles listed", '<div class="card list"><a class="list-item" href="#/collectibles/insured"><span class="thumb">' + C.moduleIcon("collectibles") + '</span><div class="body"><div class="title">' +
      esc(ci.count + (ci.count === 1 ? " copy" : " copies") + " marked List on Home insurance") + '</div><div class="sub">' + esc(ci.value ? "Estimated value " + M.money(ci.value) : "Photos and values in Collectibles") + '</div></div><span class="thumb">' + ICONS.next + '</span></a></div>') : "";
    // Life: beneficiaries.
    const bens = rows("beneficiaries").filter(x => x["Policy ID"] === pid).sort((a, b) => String(a["Kind"]).localeCompare(String(b["Kind"]), undefined) * -1 || a["Name"].localeCompare(b["Name"]));
    const benHtml = p["Type"] !== "Life" ? "" : section("Beneficiaries", '<div class="card list">' + (bens.map(x => '<div class="list-item" role="button" tabindex="0" data-mod-edit="beneficiaries" data-id="' + esc(x["Beneficiary ID"]) + '"><span class="thumb">' + IC.person + '</span><div class="body"><div class="title">' + esc(x["Name"]) +
        (x["Share"] !== "" ? ' <span class="vh-every">' + esc(x["Share"] + "%") + '</span>' : "") + '</div><div class="sub">' + esc([x["Kind"], x["Relationship"], x["Notes"]].filter(Boolean).join(" · ")) + '</div></div></div>').join("") || '<div class="empty">No beneficiaries yet.</div>') + '</div>' +
        (["Primary", "Contingent"].map(k => { const s = bens.filter(x => x["Kind"] === k && x["Share"] !== ""); const sum = s.reduce((a, x) => a + Number(x["Share"]), 0); return s.length && Math.round(sum) !== 100 ? '<p class="hint vh-over-text">' + esc(k) + ' shares add up to ' + esc(sum) + '%, not 100%.</p>' : ""; }).join("")),
      can("beneficiaries", "add", null, { "Policy ID": pid }) ? '<button class="link-btn" data-ins="add-ben" data-id="' + esc(pid) + '">+ Add</button>' : "");
    // Claims on this policy.
    const cls = rows("claims").filter(c => c["Policy ID"] === pid).sort((a, b) => (claimClosed(a) - claimClosed(b)) || String(b["Loss Date"]).localeCompare(String(a["Loss Date"])));
    const claimsHtml = '<div class="card list">' + (cls.map(claimRow).join("") || '<div class="empty">No claims.</div>') + '</div>';
    // Past terms.
    const pastHtml = ts.filter(x => !t || x["Term ID"] !== t["Term ID"]).map(x => '<a class="list-item" href="#/insurance/term/' + encodeURIComponent(x["Term ID"]) + '"><div class="body"><div class="title">' + esc(mdy(x["Start Date"]) + " – " + mdy(x["End Date"])) + '</div><div class="sub">' +
      esc([x["Policy Number"], payText(x)].filter(Boolean).join(" · ")) + '</div></div><span class="pill">' + esc(termState(x)) + '</span></a>').join("");
    const html = head +
      (contacts ? section("Contacts", contacts) : "") + (numbers ? section("Numbers", numbers) : "") +
      section("What’s covered", covHtml, can("covered", "add", null, { "Policy ID": pid }) ? '<button class="link-btn" data-ins="add-covered" data-id="' + esc(pid) + '">+ Add</button>' : "") +
      section("Current term", termHtml) + cardsHtml +
      section("Payment bill", billHtml) +
      section("Documents", docsHtml, canDoc ? '<button class="link-btn" data-ins="add-doc" data-id="' + esc(pid) + '" data-term="' + esc(t ? t["Term ID"] : "") + '">+ Add</button>' : "") +
      benHtml + collectHtml +
      (M.can(ctx, "claims", "view") ? section("Claims", claimsHtml, can("claims", "add", null, { "Policy ID": pid }) ? '<button class="link-btn" data-ins="add-claim" data-id="' + esc(pid) + '">+ Add</button>' : "") : "") +
      (pastHtml ? section("Other terms", '<div class="card list">' + pastHtml + '</div>') : "") +
      (p["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(p["Notes"]) + '</div></div>') : "");
    return { title: polName(p), back: true, html: html };
  }


  function viewTerm(id) {
    const t = byId("terms", id);
    if (!t) return { title: "Term", back: true, html: empty("That term isn’t here any more.") };
    const p = byId("policies", t["Policy ID"]), pid = t["Policy ID"];
    const cv = rows("coverages").filter(c => c["Term ID"] === id);
    const docs = rows("docs").filter(d => d["Term ID"] === id && !d["Claim ID"]);
    const html = '<div class="card hero"><h2>' + esc(mdy(t["Start Date"]) + " – " + mdy(t["End Date"])) + '</h2><div class="meta">' + esc([t["Term ID"], polName(p), "Policy " + t["Policy Number"], termState(t)].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="actions">' + (can("terms", "edit", t) ? '<button class="btn" data-mod-edit="terms" data-id="' + esc(id) + '">Edit</button>' : "") + '<a class="btn" href="#/insurance/p/' + encodeURIComponent(pid) + '">Open the policy</a></div></div>' +
      kv([["Premium", payText(t)], ["Renewal task", t["Renewal Task"] === true ? [day(t["Task Date"]), t["Task For"] ? M.userName(ctx, t["Task For"]) : "household", t["Task Done"] === true ? "done" : ""].filter(Boolean).join(" · ") : ""], ["Notes", t["Notes"]]]) +
      section("Coverages", '<div class="card list">' + (cv.map(c => '<div class="list-item" role="button" tabindex="0" data-mod-edit="coverages" data-id="' + esc(c["Coverage ID"]) + '"><div class="body"><div class="title">' + esc(c["Coverage"]) + '</div><div class="sub">' +
        esc([c["Limit"] ? "Limit " + c["Limit"] : "", c["Deductible"] !== "" ? M.money(c["Deductible"]) + " deductible" : "", c["Premium"] !== "" ? M.money(c["Premium"]) : ""].filter(Boolean).join(" · ")) + '</div></div></div>').join("") || '<div class="empty">No coverages listed.</div>') + '</div>',
        can("coverages", "add", null, { "Term ID": id }) ? '<button class="link-btn" data-ins="add-coverage" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Documents", docList(docs), can("docs", "add", null, { "Policy ID": pid }) ? '<button class="link-btn" data-ins="add-doc" data-id="' + esc(pid) + '" data-term="' + esc(id) + '">+ Add</button>' : "");
    return { title: "Term", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Claims
  // ------------------------------------------------------------------
  const CLOSED = ["Closed", "Total loss", "Denied", "Withdrawn", "Paid"];
  const claimClosed = c => CLOSED.indexOf(c["Status"]) !== -1;
  const claimSteps = () => ((ctx.schema("claims").fields.find(f => f.name === "Status") || {}).options || []);
  const checkItems = () => rows("lists").filter(l => l["List"] === "Claim Checklist" && l["Active"] !== false).sort((a, b) => (Number(a["Sort"]) || 99) - (Number(b["Sort"]) || 99)).map(l => l["Value"]);
  const checked = c => String(c["Checklist"] || "").split("|").map(x => x.trim()).filter(Boolean);
  const isAutoClaim = c => !!(c["Vehicle ID"] || (byId("policies", c["Policy ID"]) || {})["Type"] === "Auto");
  // Money on a claim: costs, payments received, out of pocket, still owed to us.
  function claimMoney(id) {
    const ms = rows("cmoney").filter(m => m["Claim ID"] === id), sum = l => Math.round(l.reduce((a, m) => a + (Number(m["Amount"]) || 0), 0) * 100) / 100;
    const costs = sum(ms.filter(m => m["Kind"] === "Cost")), paid = sum(ms.filter(m => m["Kind"] !== "Cost")), reimb = sum(ms.filter(m => m["Kind"] === "Cost" && m["Reimbursable"] === true));
    return { list: ms, costs: costs, paid: paid, net: Math.round((costs - paid) * 100) / 100, owed: Math.max(0, Math.round((reimb - paid) * 100) / 100) };
  }
  const SECT = {
    loss: ["Loss Date", "Loss Time", "Location", "Description", "Damage", "Injuries", "Police Agency", "Police Report", "Officer"],
    accident: ["Vehicle ID", "Loss Date", "Loss Time", "Location", "Driver", "Description", "Damage", "Injuries", "Fault", "Police Agency", "Police Report", "Officer"],
    insurance: ["Policy ID", "Claim With", "Repair Through", "Recovery", "Claim Number", "Deductible", "Adjuster Name", "Adjuster Phone", "Adjuster Email", "Their Insurer", "Their Claim Number", "Their Adjuster", "Their Adjuster Phone", "Their Adjuster Email"],
    ours: ["Policy ID", "Claim Number", "Deductible", "Adjuster Name", "Adjuster Phone", "Adjuster Email"],
    repair: ["Shop", "Estimate", "Supplements", "Repair Cost", "Drop Off Date", "Expected Pickup", "Pickup Date"],
    rental: ["Rental Company", "Rental Start", "Rental End", "Rental Rate", "Rental Covered", "Rental Max Days", "Rental Paid By"],
    other: ["Follow Up Date", "Notes"]
  };
  // Start a claim (accident fields for a vehicle; loss fields otherwise), or edit one part of it.
  function claimForm(id, part, prefill) {
    const row = id ? byId("claims", id) : null, base = Object.assign({}, prefill || {}, row || {});
    const auto = isAutoClaim(base);
    const show = part ? SECT[part] : (auto ? SECT.accident : SECT.loss).concat(["Status", "Policy ID"]);
    const all = ctx.schema("claims").fields.map(f => f.name);
    M.recordForm(ctx, "claims", id || "", {
      prefill: prefill, hide: all.filter(n => show.indexOf(n) === -1),
      title: id ? { accident: "Accident details", loss: "What happened", insurance: "Insurance", ours: "Our insurer", repair: "Repair", rental: "Rental car", other: "Follow-up & notes" }[part] : auto ? "Start an accident claim" : "Start a claim",
      onCreated: nid => { location.hash = "#/insurance/claim/" + encodeURIComponent(nid); }
    });
  }
  // A new claim: for a vehicle (its auto policy fills in from the date), else pick the policy.
  async function newClaim(vid) {
    const live = (D().vehicles || []).filter(v => v.status !== "Sold");
    const day0 = M.isoDay(new Date());
    let kind = vid || !rows("policies").some(p => p["Type"] !== "Auto") ? "veh" : !live.length ? "other" : null;
    if (!kind) kind = await M.chooseSheet({ title: "Start a claim", message: "What is the claim for?",
      choices: [{ value: "veh", label: "A vehicle accident", primary: true }, { value: "other", label: "Another policy (home, life, pet…)" }] });
    if (kind === "veh") claimForm("", "", { "Vehicle ID": vid || (live[0] || {}).id || "", "Loss Date": day0, "Status": "Accident" });
    else if (kind === "other") claimForm("", "", { "Loss Date": day0, "Status": "Reported" });
  }
  function claimRow(c) {
    const m = claimMoney(c["Claim ID"]);
    const sub = [c["Claim ID"], day(c["Loss Date"]), c["Location"], c["Claim Number"] ? "Our # " + c["Claim Number"] : "", c["Their Claim Number"] ? "Their # " + c["Their Claim Number"] : "", m.owed ? M.money(m.owed) + " owed to us" : ""].filter(Boolean).join(" · ");
    return '<a class="list-item' + (claimClosed(c) ? " dim" : "") + '" href="#/insurance/claim/' + encodeURIComponent(c["Claim ID"]) + '"><span class="thumb">' + (c["Vehicle ID"] ? IC.car : IC.claim) + '</span><div class="body"><div class="title">' + esc(claimName(c)) + '</div>' +
      '<div class="sub">' + esc(sub) + '</div></div><span class="pill' + (claimClosed(c) ? "" : " vh-soon") + '">' + esc(c["Status"]) + '</span></a>';
  }
  function viewClaims() {
    const cs = rows("claims");
    const html = (can("claims", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-ins="new-claim">' + ICONS.plus + 'Start a claim</button></div>' : "") +
      M.sortList({ key: "insurance:claims", rows: cs, rowHtml: claimRow, def: "open", tie: c => c["Loss Date"], noun: "claim", empty: "No claims yet.",
        options: [{ k: "open", label: "Open / closed", group: c => claimClosed(c) ? "Closed" : "Open", groupOrder: ["Open", "Closed"] },
          { k: "date", label: "Date", value: c => c["Loss Date"], dir: "desc" }, { k: "status", label: "Step", group: c => c["Status"], groupOrder: claimSteps() },
          { k: "what", label: "Vehicle / policy", group: c => claimName(c) }, { k: "owed", label: "Still owed to us", value: c => claimMoney(c["Claim ID"]).owed, dir: "desc" }],
        subtotal: rs => { const o = rs.reduce((a, c) => a + claimMoney(c["Claim ID"]).owed, 0); return o ? M.money(o) + " owed to us" : ""; } });
    return { title: "Claims", back: true, html: html };
  }
  function viewClaim(id) {
    const c = byId("claims", id);
    if (!c) return { title: "Claim", back: true, html: empty("That claim isn’t here any more (or you don’t have access to it).") };
    const edit = can("claims", "edit", c), auto = isAutoClaim(c), p = byId("policies", c["Policy ID"]);
    const steps = claimSteps(), main = steps.filter(x => CLOSED.indexOf(x) === -1 || x === "Closed"), at = main.indexOf(c["Status"]);
    const stepper = '<div class="vc-steps">' + main.map((x, i) => '<span class="vc-step' + (i < at ? " done" : i === at ? " on" : "") + '">' + esc(x) + '</span>').join("") +
      (main.indexOf(c["Status"]) === -1 ? '<span class="vc-step on side">' + esc(c["Status"]) + '</span>' : "") + '</div>';
    const addStep = edit ? M.addNew(ctx, { list: "Claim Status" }) : { attrs: "", opt: "" };
    const statusSel = edit ? '<select class="wk-status" data-ins-status="' + esc(id) + '" aria-label="Step"' + addStep.attrs + '>' + steps.map(x => '<option' + (x === c["Status"] ? " selected" : "") + '>' + esc(x) + '</option>').join("") + addStep.opt + '</select>' : '<span class="pill">' + esc(c["Status"]) + '</span>';
    const f = n => M.shownValue(ctx, ctx.schema("claims").fields.find(x => x.name === n), c[n]);
    const ph = n => c[n] ? M.phoneLink(c[n]) : "";
    const editBtn = part => edit ? '<button class="link-btn" data-ins="claim-edit" data-part="' + part + '" data-id="' + esc(id) + '">Edit</button>' : "";
    const mm = claimMoney(id);
    // Rental: days so far and what's not covered.
    let rentalNote = "";
    if (c["Rental Start"]) {
      const end = c["Rental End"] && c["Rental End"] < today() ? c["Rental End"] : today();
      const days = Math.max(0, Math.round((M.parseIso(end) - M.parseIso(c["Rental Start"])) / 86400000) + 1);
      const over = c["Rental Max Days"] !== "" && days > Number(c["Rental Max Days"]) ? days - Number(c["Rental Max Days"]) : 0;
      const gap = c["Rental Rate"] !== "" && c["Rental Covered"] !== "" ? Math.max(0, Number(c["Rental Rate"]) - Number(c["Rental Covered"])) : 0;
      rentalNote = plural(days, "day") + " so far" + (over ? " · " + plural(over, "day") + " past the covered limit" : "") + (gap ? " · " + M.money(gap) + "/day not covered" : "");
    }
    const ck = checked(c), items = checkItems();
    const checkHtml = '<div class="card vc-check">' + items.map(x => '<label class="check"><input type="checkbox" data-ins-check="' + esc(x) + '" data-id="' + esc(id) + '"' + (ck.indexOf(x) !== -1 ? " checked" : "") + (edit ? "" : " disabled") + '> ' + esc(x) + '</label>').join("") + '</div>';
    const parties = rows("cparties").filter(x => x["Claim ID"] === id);
    const partyHtml = '<div class="card list">' + (parties.map(x => '<div class="list-item" role="button" tabindex="0" data-mod-edit="cparties" data-id="' + esc(x["Party ID"]) + '"><span class="thumb">' + IC.people + '</span><div class="body">' +
      '<div class="title">' + esc(x["Name"]) + ' <span class="vh-every">' + esc(x["Role"]) + '</span></div><div class="sub">' + [x["Phone"] ? M.phoneLink(x["Phone"]) : "", esc(x["Email"] || ""), esc([x["Insurer"], x["Policy Number"] ? "Policy " + x["Policy Number"] : "", x["Claim Number"] ? "Claim " + x["Claim Number"] : ""].filter(Boolean).join(" · "))].filter(Boolean).join(" · ") + '</div>' +
      (x["Vehicle"] || x["Plate"] ? '<div class="sub">' + esc([x["Vehicle"], x["Plate"] ? "Plate " + x["Plate"] : ""].filter(Boolean).join(" · ")) + '</div>' : "") + '</div></div>').join("") || '<div class="empty">No other parties or witnesses yet.</div>') + '</div>';
    const moneyHtml = '<div class="card hk-kv vc-money"><div><span>Costs</span><b>' + M.money(mm.costs) + '</b></div><div><span>Received</span><b class="pos">' + M.money(mm.paid) + '</b></div>' +
      '<div><span>Out of pocket</span><b class="' + (mm.net > 0.005 ? "neg" : "pos") + '">' + M.money(mm.net) + '</b></div><div><span>Still owed to us</span><b class="' + (mm.owed > 0.005 ? "neg" : "") + '">' + M.money(mm.owed) + '</b></div></div>' +
      M.sortList({ key: "insurance:cmoney", rows: mm.list, def: "date", tie: m => m["Date"], noun: "entry", empty: "No costs or payments yet.",
        options: [{ k: "date", label: "Date", value: m => m["Date"], dir: "desc" }, { k: "kind", label: "Cost / payment", group: m => m["Kind"] }, { k: "category", label: "Category", group: m => m["Category"] }, { k: "amount", label: "Amount", value: m => Number(m["Amount"]) || 0, dir: "desc" }],
        rowHtml: m => '<div class="list-item" role="button" tabindex="0" data-mod-edit="cmoney" data-id="' + esc(m["Money ID"]) + '"><div class="body"><div class="title">' + esc(m["Category"]) + ' <span class="vh-every">' + esc(m["Kind"] === "Cost" ? "Cost" : "Received") + '</span></div>' +
          '<div class="sub">' + esc([day(m["Date"]), m["Who"], m["Kind"] === "Cost" && m["Reimbursable"] === true ? "to be paid back" : "", m["Notes"]].filter(Boolean).join(" · ")) + '</div></div>' +
          '<div class="vh-cost ' + (m["Kind"] === "Cost" ? "" : "pos") + '">' + esc((m["Kind"] === "Cost" ? "" : "+") + M.money(m["Amount"])) + '</div></div>' });
    const docs = rows("docs").filter(x => x["Claim ID"] === id).sort((a, b) => String(b["Date"] || b["Added At"]).localeCompare(String(a["Date"] || a["Added At"])));
    const docHtml = docs.length ? '<div class="vc-docs">' + docs.map(x => '<div class="vc-doc">' + (x["File"] ? M.fileHtml(ctx, x["File"], "vc-doc-img") : edit ? '<label class="vc-doc-img vc-nofile">' + IC.doc + '<span>No file yet – tap to add</span><input type="file" accept="image/*,application/pdf" data-ins-docfile="' + esc(x["Document ID"]) + '" hidden></label>' : '<div class="vc-doc-img vc-nofile">' + IC.doc + '</div>') +
      '<div class="vc-doc-cap" role="button" tabindex="0" data-mod-edit="docs" data-id="' + esc(x["Document ID"]) + '"><b>' + esc(x["Type"]) + '</b><span>' + esc([day(x["Date"]), x["Notes"]].filter(Boolean).join(" · ")) + '</span></div></div>').join("") + '</div>'
      : empty("No photos or documents yet.");
    const log = rows("clog").filter(l => l["Claim ID"] === id).sort((a, b) => String(b["When"]).localeCompare(String(a["When"])));
    const fus = [];
    if (c["Follow Up Date"] && c["Follow Up Done"] !== true) fus.push({ table: "claims", id: id, date: c["Follow Up Date"], text: "Follow up on the claim" });
    log.filter(l => l["Follow Up Date"] && l["Follow Up Done"] !== true).forEach(l => fus.push({ table: "clog", id: l["Log ID"], date: l["Follow Up Date"], text: "Follow up: " + String(l["Summary"] || "").slice(0, 60) }));
    fus.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const logHtml = '<div class="card list">' + (log.map(l => '<div class="list-item" role="button" tabindex="0" data-mod-edit="clog" data-id="' + esc(l["Log ID"]) + '"><span class="thumb">' + IC.chat + '</span><div class="body">' +
      '<div class="title">' + esc([l["Type"], l["With"]].filter(Boolean).join(" · ")) + '</div><div class="sub">' + esc(M.fmtDayTime(l["When"])) + '</div>' +
      '<div class="sub wk-sum">' + esc(l["Summary"] || "") + '</div>' + (l["Follow Up Date"] ? '<div class="sub">' + esc("Follow up " + day(l["Follow Up Date"]) + (l["Follow Up Done"] === true ? " (done)" : "")) + '</div>' : "") +
      (l["Files"] ? '<div class="sub">📎 file attached</div>' : "") + '</div></div>').join("") || '<div class="empty">Nothing logged yet.</div>') + '</div>';
    const shop = placeOf(c["Shop"]), rental = placeOf(c["Rental Company"]);
    const ourPolicy = p ? '<a href="#/insurance/p/' + encodeURIComponent(p["Policy ID"]) + '">' + esc(polName(p) + (currentTerm(p["Policy ID"]) ? " · " + currentTerm(p["Policy ID"])["Policy Number"] : "")) + '</a>' : esc(c["Policy ID"] || "");
    const html = '<div class="card hero"><h2>' + esc(claimName(c)) + '</h2><div class="meta">' + esc([c["Claim ID"], (auto ? "Accident " : "Loss ") + day(c["Loss Date"]) + (c["Loss Time"] ? " " + M.fmtTime("T" + c["Loss Time"]) : ""), c["Location"], c["Closed Date"] ? "Closed " + day(c["Closed Date"]) : ""].filter(Boolean).join(" · ")) + '</div>' +
        '<div class="actions">' + statusSel + '</div>' + stepper + '</div>' +
      (fus.length ? section("Follow-ups", '<div class="card list">' + fus.map(x => '<div class="list-item">' + (edit ? '<button class="sh-check" data-ins="claim-fu" data-table="' + x.table + '" data-id="' + esc(x.id) + '" aria-label="Mark done"></button>' : "") +
        '<div class="body"><div class="title">' + esc(x.text) + '</div><div class="sub ' + (x.date < today() ? "wk-over" : "") + '">' + esc((x.date < today() ? "Overdue since " : "By ") + day(x.date)) + '</div></div></div>').join("") + '</div>') : "") +
      section(auto ? "Accident" : "What happened", kv([["Vehicle", c["Vehicle ID"] ? vehName(c["Vehicle ID"]) : ""], ["Driver", auto ? f("Driver") : ""], ["What happened", c["Description"]], ["Damage", c["Damage"]], ["Injuries", c["Injuries"] === true ? "Yes" : ""],
        ["Fault", auto && c["Fault"] !== "Unknown" ? c["Fault"] : ""], ["Police", [c["Police Agency"], c["Police Report"] ? "Report # " + c["Police Report"] : "", c["Officer"] ? "Officer " + c["Officer"] : ""].filter(Boolean).join(" · ")]]) || empty("No details yet."), editBtn(auto ? "accident" : "loss")) +
      (auto && c["Repair Through"] === "Our insurance" && /^(Them|Shared)$/.test(c["Fault"]) && ["Recovered", "Not needed"].indexOf(c["Recovery"]) === -1 ?
        '<div class="card vc-note">Repair is going through our insurance, but fault is ' + (c["Fault"] === "Them" ? "theirs" : "shared") + '. Our insurer recovers it from ' + esc(c["Their Insurer"] || "their insurer") +
        ' and our deductible should come back when they do. Recovery: <b>' + esc(c["Recovery"] || "Not started") + '</b></div>' : "") +
      section("Insurance", kv([["Our policy", ourPolicy, true], ["Claims phone", p && p["Claims Phone"] ? M.phoneLink(p["Claims Phone"]) : "", true], ["Claim with", auto ? c["Claim With"] : ""], ["Repair paid through", auto ? c["Repair Through"] : ""],
        ["Recovery from their insurer", auto && c["Repair Through"] === "Our insurance" ? c["Recovery"] : ""],
        ["Our claim #", c["Claim Number"]], ["Deductible", money(c["Deductible"])], ["Our adjuster", [esc(c["Adjuster Name"] || ""), ph("Adjuster Phone"), esc(c["Adjuster Email"] || "")].filter(Boolean).join(" · "), true],
        ["Their insurer", auto ? c["Their Insurer"] : ""], ["Their claim #", auto ? c["Their Claim Number"] : ""], ["Their adjuster", auto ? [esc(c["Their Adjuster"] || ""), ph("Their Adjuster Phone"), esc(c["Their Adjuster Email"] || "")].filter(Boolean).join(" · ") : "", true]]) ||
        empty("No insurance details yet."), editBtn(auto ? "insurance" : "ours")) +
      (auto ? section("Repair", kv([["Body shop", shop ? shop.name : ""], ["Shop phone", shop && shop.phone ? M.phoneLink(shop.phone) : "", true],
        ["Estimate", money(c["Estimate"])], ["Supplements", money(c["Supplements"])], ["Final cost", money(c["Repair Cost"])], ["Dropped off", day(c["Drop Off Date"])], ["Expected pick-up", day(c["Expected Pickup"])], ["Picked up", day(c["Pickup Date"])]]) ||
        empty("No repair details yet."), editBtn("repair")) +
      section("Rental car", kv([["Company", rental ? rental.name : ""], ["Dates", c["Rental Start"] ? day(c["Rental Start"]) + " – " + (c["Rental End"] ? day(c["Rental End"]) : "?") : ""], ["Daily rate", money(c["Rental Rate"])],
        ["Covered", [c["Rental Covered"] !== "" ? M.money(c["Rental Covered"]) + "/day" : "", c["Rental Max Days"] !== "" ? "up to " + plural(Number(c["Rental Max Days"]), "day") : ""].filter(Boolean).join(", ")], ["Paid by", c["Rental Paid By"] === "Self" ? "Self (insurance isn’t covering it)" : c["Rental Paid By"]], ["So far", rentalNote]]) ||
        empty("No rental."), editBtn("rental")) : "") +
      section("Checklist (" + ck.filter(x => items.indexOf(x) !== -1).length + " of " + items.length + ")", checkHtml) +
      section("Other parties & witnesses", partyHtml, can("cparties", "add", null, { "Claim ID": id }) && edit ? '<button class="link-btn" data-ins="claim-add" data-table="cparties" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Money", moneyHtml, can("cmoney", "add", null, { "Claim ID": id }) && edit ? '<button class="link-btn" data-ins="claim-add" data-table="cmoney" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Photos & documents", docHtml, can("docs", "add", null, { "Claim ID": id }) && edit ? '<button class="link-btn vc-addphotos" data-ins="add-claim-doc" data-id="' + esc(id) + '">+ Add</button>' : "") +
      section("Communication log", logHtml, can("clog", "add", null, { "Claim ID": id }) && edit ? '<button class="link-btn" data-ins="claim-add" data-table="clog" data-id="' + esc(id) + '">+ Log</button>' : "") +
      section("Follow-up & notes", kv([["Next follow-up", day(c["Follow Up Date"]) + (c["Follow Up Done"] === true ? " (done)" : "")], ["Notes", c["Notes"]]]) || empty("No follow-up set."), editBtn("other")) +
      (can("claims", "delete", c) ? '<div class="danger-zone"><button class="btn danger" data-ins="claim-delete" data-id="' + esc(id) + '">Delete claim</button></div>' : "");
    return { title: auto ? "Accident claim" : "Claim", back: true, html: html };
  }

  // ID cards: for each vehicle, the active auto policy's current term; that term's card, else the latest card from
  // an earlier term (cards carry on until new ones are added). Mirrors the server (insVehicleCards_).
  function idCards() {
    const out = { current: {}, byPolicyVehicle: {}, currentDocs: {} };
    rows("policies").filter(p => p["Type"] === "Auto" && p["Status"] === "Active").forEach(p => {
      const ts = termsOf(p["Policy ID"]), cur = currentTerm(p["Policy ID"]);
      if (!cur) return;
      const order = {}; ts.forEach((t, i) => order[t["Term ID"]] = i);
      const cards = rows("docs").filter(d => d["Policy ID"] === p["Policy ID"] && d["Type"] === "ID card" && d["Vehicle ID"]);
      rows("covered").filter(c => c["Policy ID"] === p["Policy ID"] && c["Kind"] === "Vehicle" && coveredNow(c)).forEach(c => {
        const vid = c["Vehicle ID"];
        const mine = cards.filter(d => d["Vehicle ID"] === vid && (order[d["Term ID"]] === undefined || order[d["Term ID"]] <= order[cur["Term ID"]]))
          .sort((a, b) => ((order[b["Term ID"]] ?? -1) - (order[a["Term ID"]] ?? -1)) || String(b["Date"]).localeCompare(String(a["Date"])));
        const x = { policy: p, term: cur, doc: mine[0] || null, earlier: !!(mine[0] && mine[0]["Term ID"] && mine[0]["Term ID"] !== cur["Term ID"]) };
        if (x.doc) { out.byPolicyVehicle[p["Policy ID"] + "|" + vid] = x; out.currentDocs[x.doc["Document ID"]] = true; }
        const prev = out.current[vid];
        if (!prev || prev.term["End Date"] < cur["End Date"]) out.current[vid] = x;
      });
    });
    return out;
  }
  const cardLabel = (vid, p, t) => '<b class="vh-cl-v">' + esc(vehName(vid)) + '</b><span class="vh-cl-d">' + esc(t ? mdy(t["Start Date"]) + " – " + mdy(t["End Date"]) : "") + '</span>' +
    '<span class="vh-cl-p">' + esc([carrierName(p["Carrier"]), t ? t["Policy Number"] : ""].filter(Boolean).join(", ")) + '</span>';

  function viewCards() {
    const cc = idCards();
    const vids = Object.keys(cc.current).sort((a, b) => vehName(a).localeCompare(vehName(b)));
    const tile = vid => { const x = cc.current[vid]; return '<a class="card vh-cardtile" href="#/insurance/card/' + encodeURIComponent(vid) + '">' +
      (x.doc && x.doc["File"] ? M.fileHtml(ctx, x.doc["File"], "vh-cardimg") : '<div class="vh-cardimg vh-noimg">' + IC.card + '<span>No image yet</span></div>') +
      '<div class="vh-cardcap vh-cl">' + cardLabel(vid, x.policy, x.term) + (x.earlier ? '<span class="vh-cl-e">Card from the last term</span>' : "") + '</div></a>'; };
    const noCard = (D().vehicles || []).filter(v => v.status !== "Sold" && !cc.current[v.id]);
    // Past cards: every other ID card, filtered by the date it was entered.
    let past = rows("docs").filter(d => d["Type"] === "ID card" && d["Vehicle ID"] && !cc.currentDocs[d["Document ID"]]);
    const entry = d => String(d["Added At"] || "").slice(0, 10);
    if (st.from) past = past.filter(d => entry(d) >= st.from);
    if (st.to) past = past.filter(d => entry(d) <= st.to);
    past.sort((a, b) => entry(b).localeCompare(entry(a)));
    const pastHtml = st.showPast ? '<div class="vh-filter"><label>Entered from <input type="date" data-ins="from" value="' + esc(st.from) + '"></label><label>to <input type="date" data-ins="to" value="' + esc(st.to) + '"></label></div>' +
      '<div class="card list">' + (past.map(d => { const t = byId("terms", d["Term ID"]), p = byId("policies", d["Policy ID"]) || {};
        return '<a class="list-item" href="#/insurance/doc/' + encodeURIComponent(d["Document ID"]) + '">' + (d["File"] ? M.fileHtml(ctx, d["File"], "thumb") : '<span class="thumb">' + IC.card + '</span>') +
          '<div class="body vh-cl">' + cardLabel(d["Vehicle ID"], p, t) + '<span class="vh-cl-e">Entered ' + esc(mdy(entry(d))) + '</span></div>' + (t ? '<span class="pill">' + esc(termState(t)) + '</span>' : "") + '</a>'; }).join("") ||
        '<div class="empty">No past cards' + (st.from || st.to ? " entered in those dates" : "") + '.</div>') + '</div>' : "";
    const html = (vids.length ? '<div class="vh-cardgrid">' + vids.map(tile).join("") + '</div>' : empty("No current insurance cards.")) +
      (noCard.length ? '<p class="hint">No current card: ' + esc(noCard.map(v => v.name).join(", ")) + '</p>' : "") +
      '<label class="check vh-pasttoggle"><input type="checkbox" data-ins="past"' + (st.showPast ? " checked" : "") + '> Show past cards</label>' + pastHtml;
    return { title: "Insurance ID cards", back: true, html: html };
  }

  // One vehicle's current card (big), with the numbers to call.
  function viewCard(vid) {
    const x = idCards().current[vid];
    if (!x) return { title: vehName(vid) || "ID card", back: true, html: empty("No active auto policy covers " + (vehName(vid) || "this vehicle") + ". Add it to a policy under What’s covered.") };
    const p = x.policy, t = x.term, d = x.doc;
    const editDoc = d && !x.earlier && can("docs", "edit", d);
    const html = (d && d["File"] ? '<div class="card vh-file">' + M.fileHtml(ctx, d["File"], "vh-cardbig") + '</div>' : empty("No card image yet.")) +
      (x.earlier ? '<p class="hint">This card is from the last term; add the new one when it comes.</p>' : "") +
      kv([["Vehicle", vehName(vid)], ["Carrier", carrierName(p["Carrier"])], ["Policy", t["Policy Number"]], ["Effective", day(t["Start Date"])], ["Expires", day(t["End Date"])], ["Status", termState(t)],
        ["Roadside", p["Roadside Phone"] ? M.phoneLink(p["Roadside Phone"]) : "", true], ["Claims", p["Claims Phone"] ? M.phoneLink(p["Claims Phone"]) : "", true]]) +
      '<div class="actions">' + (editDoc ? '<button class="btn" data-mod-edit="docs" data-id="' + esc(d["Document ID"]) + '">' + (d["File"] ? "Change card image" : "Add card image") + '</button>'
        : can("docs", "add", null, { "Policy ID": p["Policy ID"] }) ? '<button class="btn" data-ins="add-card" data-id="' + esc(p["Policy ID"]) + '" data-term="' + esc(t["Term ID"]) + '" data-veh="' + esc(vid) + '">Add this term’s card</button>' : "") +
        '<a class="btn" href="#/insurance/p/' + encodeURIComponent(p["Policy ID"]) + '">Open the policy</a></div>';
    return { title: vehName(vid), back: true, html: html };
  }

  function viewDoc(id) {
    const d = byId("docs", id);
    if (!d) return { title: "Document", back: true, html: empty("That document isn’t here any more.") };
    const p = byId("policies", d["Policy ID"]), t = byId("terms", d["Term ID"]);
    const html = (d["File"] ? '<div class="card vh-file">' + M.fileHtml(ctx, d["File"], "vh-cardbig") + '</div>' : empty("No file yet.")) +
      kv([["Policy", polName(p)], ["Term", t ? mdy(t["Start Date"]) + " – " + mdy(t["End Date"]) + " · " + t["Policy Number"] : "Whole policy"], ["Vehicle", d["Vehicle ID"] ? vehName(d["Vehicle ID"]) : ""], ["Date", day(d["Date"])], ["Notes", d["Notes"]]]) +
      '<div class="actions">' + (can("docs", "edit", d) ? '<button class="btn" data-mod-edit="docs" data-id="' + esc(id) + '">Edit</button>' : "") + '<a class="btn" href="#/insurance/p/' + encodeURIComponent(d["Policy ID"]) + '">Open the policy</a></div>';
    return { title: d["Type"], back: true, html: html };
  }

  function viewLists() {
    const names = ["Policy Type", "Payment Plan", "Coverage", "Document Type", "Claim Status", "Claim Checklist", "Claim Money", "Claim Contact Type"];
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + names.map(n => '<a class="list-item" href="#/insurance/list/' + encodeURIComponent(n) + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(n) + '</div>' +
      '<div class="sub">' + esc(M.listOptions(ctx, n).join(", ") || "Empty") + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' };
  }

  function view(args) {
    M.current = ctx;
    if (st.error) return { title: "Insurance", back: true, html: empty(st.error) + '<div class="actions"><button class="btn" data-ins="retry">Try again</button></div>' };
    if (!st.data) {
      if (!st.loading) load();
      return { title: "Insurance", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "p": return viewPolicy(args[1]);
      case "term": return viewTerm(args[1]);
      case "claim": return viewClaim(args[1]);
      case "claims":
        // #/insurance/claims/new/VEH-4: start a claim for that vehicle (from Vehicles).
        if (args[1] === "new") { const vid = args[2] || ""; setTimeout(() => { location.replace("#/insurance/claims"); if (can("claims", "add")) newClaim(vid); }, 0); }
        return viewClaims();
      case "cards": return viewCards();
      case "card": return viewCard(args[1]);
      case "doc": return viewDoc(args[1]);
      case "carriers": return M.listView(ctx, { table: "carriers", title: "Carriers", label: r => r["Name"], subHtml: r => link(r["Website"]) });
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1] });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("insurance", view, () => { st.data = null; st.loading = false; M.clearDeleted("insurance"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  document.addEventListener("click", async e => {
    if (e.target.closest("[data-act='refresh']") && C.parseRoute().name === "insurance") { st.data = null; M.clearDeleted("insurance"); }
    const el = e.target.closest("[data-ins]");
    if (!el || el.tagName === "INPUT" || C.parseRoute().name !== "insurance") return;
    const d = el.dataset;
    switch (d.ins) {
      case "retry": st.error = ""; C.render(); break;
      case "add-policy": addPolicy(); break;
      case "renew": termForm(d.id); break;
      case "replace": replacePolicy(d.id); break;
      case "add-covered": addCovered(d.id); break;
      case "add-coverage": M.recordForm(ctx, "coverages", "", { prefill: { "Term ID": d.id }, title: "Add coverage" }); break;
      case "add-ben": M.recordForm(ctx, "beneficiaries", "", { prefill: { "Policy ID": d.id, "Kind": "Primary" }, title: "Add beneficiary" }); break;
      case "add-claim": claimForm("", "", { "Policy ID": d.id, "Loss Date": M.isoDay(new Date()), "Status": "Reported" }); break;
      case "new-claim": newClaim(""); break;
      case "claim-edit": claimForm(d.id, d.part); break;
      case "claim-add": {
        const now = new Date(), stamp = M.isoDay(now) + "T" + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
        const pre = { cparties: {}, cmoney: { "Date": M.isoDay(now) }, clog: { "When": stamp } }[d.table] || {};
        M.recordForm(ctx, d.table, "", { prefill: Object.assign({ "Claim ID": d.id }, pre), title: { cparties: "Add person", cmoney: "Add cost or payment", clog: "Log a call, email or note" }[d.table] });
        break;
      }
      case "claim-fu":
        try { await ctx.save("insurance.claimFollowUp", { table: d.table, id: d.id, done: true }, "Follow-up done"); } catch (err) { toast(err.message, true); }
        break;
      case "claim-delete": {
        if (!(await M.confirmSheet({ title: "Delete claim?", message: "Delete this claim? An admin can bring it back.", submitLabel: "Delete", danger: true }))) return;
        try { await ctx.save("modDelete", { table: "claims", id: d.id }, "Deleted"); location.hash = "#/insurance/claims"; } catch (err) { toast(err.message, true); }
        break;
      }
      case "add-doc": addDocs({ policyId: d.id, termId: d.term || "" }); break;
      case "add-claim-doc": { const c = byId("claims", d.id); addDocs({ policyId: c["Policy ID"], claimId: d.id, title: "Add to this claim", kind: isAutoClaim(c) ? "Damage photo" : "Claim letter" }); break; }
      case "add-card": addDocs({ policyId: d.id, termId: d.term, vehicleId: d.veh, kind: "ID card", title: "ID card · " + vehName(d.veh) }); break;
      case "make-bill":
        el.disabled = true;
        try { await ctx.save("insurance.makeBill", { policyId: d.id }, "Payment bill made in Financial"); } catch (err) { el.disabled = false; toast(err.message, true); }
        break;
    }
  });
  document.addEventListener("change", async e => {
    const t = e.target;
    if (!t.matches || C.parseRoute().name !== "insurance") return;
    // Claims: step dropdown, checklist ticks, a file for a document tile that has none.
    if (t.dataset.insStatus) {
      try { await ctx.save("modUpdate", { table: "claims", id: t.dataset.insStatus, values: { "Status": t.value } }, "Step: " + t.value); } catch (err) { toast(err.message, true); C.render(); }
    }
    if (t.dataset.insCheck) {
      try { await ctx.save("insurance.claimCheck", { id: t.dataset.id, item: t.dataset.insCheck, done: t.checked }, t.checked ? "Checked" : "Unchecked"); } catch (err) { toast(err.message, true); C.render(); }
    }
    if (t.dataset.insDocfile && t.files && t.files.length) {
      try { await M.uploadFile(ctx, "docs", t.dataset.insDocfile, "File", t.files[0]); } catch (err) { toast(err.message, true); }
      t.value = "";
    }
    if (t.matches("[data-ins-bill]")) st.billNext = t.checked;
    if (t.matches("[data-ins-carry]")) st.carry = t.checked;
    if (t.matches("[data-ins='past']")) { st.showPast = t.checked; C.render(); }
    if (t.matches("[data-ins='pastpol']")) { st.pastPolicies = t.checked; C.render(); }
    if (t.matches("[data-ins='from']")) { st.from = t.value; C.render(); }
    if (t.matches("[data-ins='to']")) { st.to = t.value; C.render(); }
  });
})();
