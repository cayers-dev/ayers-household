/* Ayers Household - Electrical Panel screens
 * The panel as you see it: one row per breaker space, one line per handle (1a top, 1b bottom of a
 * tandem), joined handles noted on both lines, amps on each line. Each breaker has what it controls
 * (by room), details and a test log. Edit layout changes one space at a time. Print makes a
 * full-page directory and / or long strip labels that line up with the breakers, with a QR code.
 * Chris and Brittany change things; everyone else views (electrical.load says who can).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, $$, toast, ICONS, svg, section, plural } = C;

  const ev = { data: null, loading: false, error: "", q: "" };
  let PREF = {};
  try { PREF = JSON.parse(localStorage.getItem("hh_ep") || "{}") || {}; } catch (e) { PREF = {}; }
  const savePref = () => { try { localStorage.setItem("hh_ep", JSON.stringify(PREF)); } catch (e) { /* private mode */ } };
  if (!PREF.mode) PREF.mode = "diagram";
  const IC = {
    bolt: C.moduleIcon("electrical"),
    pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>'),
    print: svg('<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    link: svg('<path d="M10 14l4-4"/><path d="M8.5 11.5l-2 2a3 3 0 0 0 4 4l2-2M15.5 12.5l2-2a3 3 0 0 0-4-4l-2 2"/>')
  };

  const D = () => ev.data;
  const all = t => (D() && D()[t]) || [];
  const rows = t => all(t).filter(r => !r["Deleted"]);
  const enc = encodeURIComponent;
  const pill = (text, cls) => '<span class="pill ' + (cls || "") + '">' + esc(text) + '</span>';
  const gone = (title, text) => ({ title: title, back: true, html: '<div class="card"><div class="empty">' + esc(text) + '</div></div>' });
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const num = v => Number(v) || 0;
  const natCmp = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
  const canEdit = () => !!(D().caps.panel && D().caps.panel.edit);
  const canAdd = () => !!(D().caps.panel && D().caps.panel.add);

  // ------------------------------------------------------------------
  // Lookups
  // ------------------------------------------------------------------
  const panelById = id => rows("panels").find(p => p["Panel ID"] === id) || null;
  const brkById = id => rows("breakers").find(b => b["Breaker ID"] === id) || null;
  const POS_ORDER = { "": 0, a: 1, b: 2 };
  const pos = b => String(b["Position"] || "");
  const slot = b => String(b["Space"]) + pos(b);
  const brkCmp = (a, b) => num(a["Space"]) - num(b["Space"]) || POS_ORDER[pos(a)] - POS_ORDER[pos(b)];
  const brksOf = pid => rows("breakers").filter(b => b["Panel ID"] === pid).sort(brkCmp);
  const inSpace = (pid, s) => brksOf(pid).filter(b => num(b["Space"]) === s);
  const panelsSorted = () => rows("panels").slice().sort((a, b) => (a["Kind"] === "Main" ? 0 : 1) - (b["Kind"] === "Main" ? 0 : 1) || natCmp(a["Name"], b["Name"]));
  const mainPanel = () => panelsSorted()[0] || null;
  const fedBy = bid => rows("panels").filter(p => p["Fed From"] === bid);
  const partner = b => b && b["Joined With"] ? brkById(b["Joined With"]) : null;
  const ampsText = b => b["Amps"] !== "" && b["Amps"] !== undefined ? b["Amps"] + " A" : "";
  const subsOf = pid => { const ids = brksOf(pid).map(b => b["Breaker ID"]); return rows("panels").filter(p => ids.indexOf(p["Fed From"]) !== -1); };
  // A quad: both handles of one space joined crosswise with both of the next (5a + 6b outer, 5b + 6a inner).
  function quadSide(b) {
    const p = partner(b);
    if (!p || !pos(b) || !pos(p) || pos(b) === pos(p)) return "";
    const other = inSpace(b["Panel ID"], num(b["Space"])).find(x => x !== b && pos(x));
    const op = partner(other);
    if (!other || !op || num(op["Space"]) !== num(p["Space"]) || pos(op) === pos(p)) return "";
    const top = num(b["Space"]) < num(p["Space"]) ? b : p;
    return (top === b ? pos(b) === "a" : pos(b) === "b") ? "Outer" : "Inner";
  }
  function joinNote(b) {
    const p = partner(b);
    if (!p) return "";
    const q = quadSide(b);
    return (q ? q + ", joined" : "Joined") + " with " + slot(p);
  }
  const shortJoin = b => { const p = partner(b); return p ? "w/ " + slot(p) + (b["Backfed"] === true ? " · backfed" : "") : (b["Backfed"] === true ? "backfed" : ""); };
  // One circuit = a handle plus the handle it's joined with.
  const circuitIds = b => [b["Breaker ID"]].concat(partner(b) ? [b["Joined With"]] : []);
  const controlsOf = b => rows("controls").filter(c => circuitIds(b).indexOf(c["Breaker ID"]) !== -1);
  const ctlText = c => [c["Type"] + (num(c["Count"]) > 1 ? " ×" + num(c["Count"]) : ""), c["What"]].filter(Boolean).join(" ");
  const controlsLine = b => controlsOf(b).map(c => ctlText(c) + (c["Room"] ? " (" + c["Room"] + ")" : "")).join(", ");
  function stats(pid) {
    const list = brksOf(pid), seen = {}, seenC = {};
    let circuits = 0, confirm = 0;
    list.forEach(b => {
      if (!seen[b["Breaker ID"]]) { circuits++; seen[b["Breaker ID"]] = true; if (b["Joined With"]) seen[b["Joined With"]] = true; }
      if (b["Confirm"] === true && !seenC[b["Breaker ID"]]) { confirm++; seenC[b["Breaker ID"]] = true; if (b["Joined With"]) seenC[b["Joined With"]] = true; }
    });
    const used = {};
    list.forEach(b => { used[num(b["Space"])] = true; });
    return { circuits: circuits, confirm: confirm, empty: Math.max(0, num(panelOf(pid)["Spaces"]) - Object.keys(used).length) };
  }
  const panelOf = pid => panelById(pid) || {};
  function updatedOf(pid) {
    const p = panelOf(pid);
    const stamps = [p["Updated At"], p["Added At"]].concat(brksOf(pid).map(b => b["Updated At"] || b["Added At"])).filter(Boolean).map(String).sort();
    return stamps.length ? stamps[stamps.length - 1].slice(0, 10) : "";
  }
  const label = b => b ? slot(b) + " · " + b["Label"] : "";
  const confirmText = b => /not readable|no label/i.test(b["Label"]) ? "??" : b["Label"] + " (?)";
  const appUrl = pid => location.origin + location.pathname + "#/electrical/p/" + enc(pid);

  async function load() {
    ev.loading = true; ev.error = "";
    try { ev.data = await C.api("electrical.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { ev.loading = false; C.handleError(err); return; }
      ev.error = err.message;
    } finally { ev.loading = false; }
    if (C.parseRoute().name === "electrical") C.render();
  }

  const LAYOUT = ["Panel ID", "Space", "Position", "Joined With"];
  const ctx = {
    key: "electrical",
    data: () => ev.data,
    applyData: d => { ev.data = d; },
    schema: t => ev.data.schema[t],
    rows: (t, withDeleted) => withDeleted ? all(t) : rows(t),
    refLabel: (t, r) => t === "panels" ? r["Name"] : t === "breakers" ? (panelsSorted().length > 1 ? panelOf(r["Panel ID"])["Name"] + " " : "") + label(r) : t === "lists" ? r["Value"] : ctx.title(t, r),
    title: (t, r) => t === "panels" ? r["Name"] : t === "breakers" ? label(r) : t === "lists" ? r["Value"] : t === "controls" ? [r["Type"], r["What"]].filter(Boolean).join(" · ") : t === "log" ? (r["Kind"] || "Log") : "",
    singular: t => ({ panels: "panel", breakers: "breaker", controls: "entry", log: "log entry", lists: "list value" }[t] || "entry"),
    // Fed from: a breaker in another panel.
    refFilter: (f, r) => f.name !== "Fed From" || !ev.formPanel || r["Panel ID"] !== ev.formPanel,
    refSort: (t, a, b) => natCmp(a.label, b.label),
    xrefChoices: f => f.name === "Room" ? (D().rooms || []).map(r => ({ value: r, label: r })) :
      f.name === "Inventory Item" ? (D().inv || []).map(x => ({ value: x.id, label: x.name + (x.room ? " · " + x.room : "") })) :
      f.name === "Home Project" ? (D().projects || []).map(x => ({ value: x.id, label: x.name })) : [],
    hideField: (t, name, values, row) => {
      if (t === "breakers") return LAYOUT.indexOf(name) !== -1;
      if (t === "controls") return name === "Breaker ID" || (name === "Inventory Item" && !D().links.inventory);
      if (t === "log") return name === "Breaker ID";
      return false;
    },
    onFormReady: (t, form) => {
      if (t !== "panels") return;
      const kind = $('[name="Kind"]', form), fed = $('[name="Fed From"]', form);
      const box = fed && fed.closest(".field");
      if (!kind) return;
      const sync = () => { if (box) box.hidden = kind.value !== "Subpanel"; };
      kind.addEventListener("change", sync); sync();
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "electrical", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN" || err.code === "STALE") { ev.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      if (msg !== null) toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) ev.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load(),
    afterCreate: (t, id) => { if (t === "panels") location.hash = "#/electrical/edit/" + enc(id); }
  };

  // ------------------------------------------------------------------
  // Panel (diagram / list / by room)
  // ------------------------------------------------------------------
  function handleLine(b, opts) {
    const feeds = fedBy(b["Breaker ID"]);
    const note = joinNote(b);
    return '<a class="ep-h" href="#/electrical/b/' + enc(b["Breaker ID"]) + '">' +
      '<span class="ep-hn">' + esc(slot(b)) + '</span>' +
      '<span class="ep-hl"><b' + (b["Confirm"] === true ? ' class="ep-confirm"' : "") + '>' + esc(b["Label"]) + '</b>' +
      (note ? ' <small>(' + esc(note) + ')</small>' : "") +
      (b["Backfed"] === true ? ' <span class="pill warn ep-tiny">' + IC.lock + 'Backfed · do not relocate</span>' : "") +
      (b["Confirm"] === true ? ' <span class="pill warn ep-tiny">Confirm</span>' : "") +
      feeds.map(p => ' <span class="pill edit ep-tiny">Feeds ' + esc(p["Name"]) + '</span>').join("") +
      (opts && opts.ctl && controlsLine(b) ? '<span class="ep-ctl">' + esc(controlsLine(b)) + '</span>' : "") + '</span>' +
      (ampsText(b) ? '<span class="ep-amp">' + esc(ampsText(b)) + '</span>' : "") + '</a>';
  }
  function spaceRow(pid, s) {
    const hs = inSpace(pid, s);
    const tieDown = hs.some(b => { const p = partner(b); return p && num(p["Space"]) === s + 1; });
    const tieUp = hs.some(b => { const p = partner(b); return p && num(p["Space"]) === s - 1; });
    return '<div class="ep-space' + (tieDown ? " tie-down" : "") + (tieUp ? " tie-up" : "") + (hs.length ? "" : " empty") + '">' +
      '<span class="ep-sn">' + s + '</span><div class="ep-hs">' +
      (hs.length ? hs.map(b => handleLine(b)).join("") : '<span class="ep-empty">Empty</span>') + '</div></div>';
  }
  function diagramHtml(p) {
    const n = num(p["Spaces"]), two = num(p["Columns"]) === 2;
    const nums = [];
    for (let s = 1; s <= n; s++) nums.push(s);
    const head = '<div class="ep-main"><b>MAIN' + (p["Main Amps"] ? " · " + esc(p["Main Amps"]) + " A" : "") + '</b>' + (p["Main Note"] ? '<span>' + esc(p["Main Note"]) + '</span>' : "") + '</div>';
    const col = list => '<div class="ep-col">' + list.map(s => spaceRow(p["Panel ID"], s)).join("") + '</div>';
    return '<div class="ep-diagram' + (two ? " two" : "") + '">' + head +
      (two ? '<div class="ep-cols">' + col(nums.filter(s => s % 2)) + col(nums.filter(s => !(s % 2))) + '</div>' : col(nums)) + '</div>' +
      '<p class="hint">Laid out as the breakers sit in the panel. Each row is one breaker space; each line is one handle, top (a) to bottom (b). The bar on the right joins handles that work together. Tap a breaker for what it controls.</p>';
  }
  function listHtml(p) {
    const list = brksOf(p["Panel ID"]);
    if (!list.length) return '<div class="card"><div class="empty">No breakers yet.</div></div>';
    return '<div class="card list">' + list.map(b => '<a class="list-item" href="#/electrical/b/' + enc(b["Breaker ID"]) + '"><span class="ep-slot">' + esc(slot(b)) + '</span>' +
      '<div class="body"><div class="title">' + esc(b["Label"]) + (b["Confirm"] === true ? " " + pill("Confirm", "warn") : "") + '</div>' +
      '<div class="sub">' + esc([ampsText(b), joinNote(b), controlsLine(b) || "Nothing logged yet"].filter(Boolean).join(" · ")) + '</div></div></a>').join("") + '</div>';
  }
  function roomHtml(p) {
    const list = brksOf(p["Panel ID"]), ids = list.map(b => b["Breaker ID"]);
    const ctl = rows("controls").filter(c => ids.indexOf(c["Breaker ID"]) !== -1);
    const groups = {};
    ctl.forEach(c => { (groups[c["Room"] || "(no room)"] = groups[c["Room"] || "(no room)"] || []).push(c); });
    const names = Object.keys(groups).sort((a, b) => (a.charAt(0) === "(") - (b.charAt(0) === "(") || natCmp(a, b));
    let html = names.map(r => section(r, '<div class="card list">' + groups[r].map(c => {
      const b = brkById(c["Breaker ID"]);
      return '<a class="list-item" href="#/electrical/b/' + enc(c["Breaker ID"]) + '"><span class="ep-slot">' + esc(b ? slot(b) : "") + '</span><div class="body"><div class="title">' + esc(ctlText(c)) + '</div>' +
        '<div class="sub">' + esc([b ? b["Label"] : "", b ? ampsText(b) : "", c["Protection"]].filter(Boolean).join(" · ")) + '</div></div></a>';
    }).join("") + '</div>')).join("");
    const none = list.filter(b => !controlsOf(b).length);
    if (none.length) html += section("Nothing logged yet", '<div class="card list">' + none.map(b => '<a class="list-item" href="#/electrical/b/' + enc(b["Breaker ID"]) + '"><span class="ep-slot">' + esc(slot(b)) + '</span><div class="body"><div class="title">' + esc(b["Label"]) + '</div><div class="sub">' + esc(ampsText(b)) + '</div></div></a>').join("") + '</div>',
      '<span class="sort-sub">' + plural(none.length, "handle") + '</span>');
    return html || '<div class="card"><div class="empty">Nothing logged yet.</div></div>';
  }
  function searchHtml() {
    const q = ev.q.trim().toLowerCase();
    if (q.length < 2) return "";
    const inv = {};
    (D().inv || []).forEach(x => { inv[x.id] = x.name; });
    const hits = rows("breakers").filter(b => {
      const text = [slot(b), b["Label"], b["Printed Label"], b["Notes"]].concat(controlsOf(b).map(c => [c["Type"], c["What"], c["Room"], inv[c["Inventory Item"]], c["Notes"]].join(" "))).join(" ").toLowerCase();
      return text.indexOf(q) !== -1;
    }).sort((a, b) => natCmp(panelOf(a["Panel ID"])["Name"], panelOf(b["Panel ID"])["Name"]) || brkCmp(a, b));
    if (!hits.length) return '<div class="card"><div class="empty">Nothing matches “' + esc(ev.q) + '”.</div></div>';
    const many = rows("panels").length > 1;
    return section(plural(hits.length, "breaker"), '<div class="card list">' + hits.map(b => '<a class="list-item" href="#/electrical/b/' + enc(b["Breaker ID"]) + '"><span class="ep-slot">' + esc(slot(b)) + '</span><div class="body"><div class="title">' + esc(b["Label"]) + '</div>' +
      '<div class="sub">' + esc([many ? panelOf(b["Panel ID"])["Name"] : "", ampsText(b), controlsLine(b)].filter(Boolean).join(" · ")) + '</div></div></a>').join("") + '</div>');
  }
  function panelPicker(p, base) {
    const list = panelsSorted();
    const picker = list.length > 1 ? '<label class="ep-pick"><span class="sr-only">Panel</span><select data-ep-panel="' + esc(base) + '">' +
      list.map(x => '<option value="' + esc(x["Panel ID"]) + '"' + (x === p ? " selected" : "") + '>' + esc(x["Name"]) + '</option>').join("") + '</select></label>' : '<b class="ep-pname">' + esc(p["Name"]) + '</b>';
    return picker;
  }
  const MODES = [["diagram", "Diagram"], ["list", "List"], ["room", "By room"]];
  function viewPanel(pid) {
    const p = pid ? panelById(pid) : mainPanel();
    if (!p) {
      if (!pid) return { title: "Electrical Panel", back: true, html: '<div class="card"><div class="empty">No panels yet.</div></div>' +
        (canAdd() ? '<div class="actions"><button class="btn primary" data-ep="new-panel" data-kind="Main">' + ICONS.plus + 'Add panel</button></div>' : "") };
      return gone("Electrical Panel", "That panel isn’t here any more.");
    }
    const s = stats(p["Panel ID"]), up = updatedOf(p["Panel ID"]);
    const feed = p["Fed From"] ? brkById(p["Fed From"]) : null;
    const subs = subsOf(p["Panel ID"]);
    let html = '<div class="card ep-sum"><div class="ep-sum-top">' + panelPicker(p, "p") +
      (canAdd() ? '<button class="link-btn" data-ep="new-panel" data-kind="Subpanel">+ Add subpanel</button>' : "") + '</div>' +
      '<div class="sub">' + esc([up ? "Updated " + M.fmtDay(up, { year: "numeric", weekday: undefined }) : "", p["Make"], p["Main Amps"] ? p["Main Amps"] + " A main" + (p["Main Note"] ? " (" + p["Main Note"] + ")" : "") : "", plural(num(p["Spaces"]), "space"), p["Location"]].filter(Boolean).join(" · ")) + '</div>' +
      (feed ? '<div class="sub">Fed from <a href="#/electrical/b/' + enc(feed["Breaker ID"]) + '">' + esc(panelOf(feed["Panel ID"])["Name"] + " " + label(feed)) + '</a></div>' : "") +
      (subs.length ? '<div class="sub">Feeds ' + subs.map(x => '<a href="#/electrical/p/' + enc(x["Panel ID"]) + '">' + esc(x["Name"]) + '</a>').join(", ") + '</div>' : "") +
      '<div class="ep-stats"><span><b>' + s.circuits + '</b>circuits</span><span class="' + (s.confirm ? "warn" : "") + '"><b>' + s.confirm + '</b>to confirm</span><span><b>' + s.empty + '</b>empty spaces</span></div></div>';
    html += '<div class="actions ep-top"><a class="btn" href="#/electrical/print/' + enc(p["Panel ID"]) + '">' + IC.print + 'Print</a>' +
      (canEdit() ? '<a class="btn" href="#/electrical/edit/' + enc(p["Panel ID"]) + '">' + IC.pencil + 'Edit layout</a>' : "") + '</div>';
    html += '<label class="col-search"><span class="sr-only">Find a breaker</span>' + IC.search +
      '<input type="search" data-ep-search placeholder="Find a breaker: room, outlet, appliance" value="' + esc(ev.q) + '" autocomplete="off"></label><div id="ep-results">' + searchHtml() + '</div>';
    const mode = PREF.mode;
    html += '<div class="segmented" data-no-swipe>' + MODES.map(m => '<button type="button" class="' + (mode === m[0] ? "on" : "") + '" data-ep="mode" data-v="' + m[0] + '">' + m[1] + '</button>').join("") + '</div>';
    html += mode === "list" ? listHtml(p) : mode === "room" ? roomHtml(p) : diagramHtml(p);
    if (p["Notes"]) html += section("Notes", '<div class="card"><div class="vh-notes">' + esc(p["Notes"]) + '</div></div>');
    const links = [canEdit() ? '<button class="link-btn" data-mod-edit="panels" data-id="' + esc(p["Panel ID"]) + '">Panel details</button>' : "",
      M.tableCan(ctx, "lists", "add", null, { "List": "Control Type" }) ? '<a href="#/electrical/lists">Dropdown lists</a>' : "",
      C.isAdmin() ? '<a href="#/electrical/deleted">Deleted items</a>' : ""].filter(Boolean);
    if (links.length) html += '<p class="hint ep-links">' + links.join(" · ") + '</p>';
    return { title: "Electrical Panel", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Breaker (circuit) page
  // ------------------------------------------------------------------
  const fileThumb = url => /\/d\/([A-Za-z0-9_-]{10,})/.test(String(url || "")) ? M.fileHtml(ctx, url, "ep-photo") : "";
  function viewBreaker(bid) {
    const b = brkById(bid);
    if (!b) return gone("Breaker", "That breaker isn’t here any more.");
    const p = panelOf(b["Panel ID"]), mate = partner(b), edit = canEdit();
    const where = "Space " + b["Space"] + (pos(b) === "a" ? ", top handle" : pos(b) === "b" ? ", bottom handle" : "");
    let html = '<div class="card hero ep-hero"><div class="ep-hero-top"><span class="ep-big">' + esc(slot(b)) + '</span><h2>' + esc(b["Label"]) + '</h2>' +
      (edit ? '<button class="icon-btn" data-ep="rename" data-id="' + esc(bid) + '" aria-label="Rename">' + IC.pencil + '</button>' : "") + '</div>' +
      '<div class="meta">' + esc([ampsText(b), p["Name"], where].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="col-tags">' + (mate ? '<a class="pill edit" href="#/electrical/b/' + enc(mate["Breaker ID"]) + '">' + IC.link + esc(joinNote(b)) + '</a>' : "") +
      (b["Backfed"] === true ? pill("Backfed · do not relocate", "warn") : "") + (b["Brand"] ? pill(b["Brand"]) : "") + (b["Protection"] ? pill(b["Protection"]) : "") +
      fedBy(bid).map(x => '<a class="pill good" href="#/electrical/p/' + enc(x["Panel ID"]) + '">Feeds ' + esc(x["Name"]) + '</a>').join("") + '</div></div>';
    if (b["Confirm"] === true) html += '<div class="col-warn ep-warn"><span>The label needs confirming. Turn this breaker off and note what goes dark.</span>' +
      (edit ? '<button class="btn small" data-ep="confirmed" data-id="' + esc(bid) + '">Mark confirmed</button>' : "") + '</div>';
    // What it controls, by room (a 2-pole circuit's entries are shared by both handles).
    const ctl = controlsOf(b), groups = {};
    ctl.forEach(c => { (groups[c["Room"] || ""] = groups[c["Room"] || ""] || []).push(c); });
    const inv = {};
    (D().inv || []).forEach(x => { inv[x.id] = x.name; });
    const names = Object.keys(groups).sort((x, y) => (x === "") - (y === "") || natCmp(x, y));
    const ctlHtml = names.map(r => '<div class="ep-room">' + esc(r || "No room") + '</div>' + groups[r].map(c =>
      '<div class="list-item" role="button" tabindex="0" data-mod-edit="controls" data-id="' + esc(c["Control ID"]) + '"><div class="body"><div class="title">' + esc(ctlText(c)) + '</div>' +
      '<div class="sub">' + esc([c["Protection"], c["Confirmed"] === true ? "confirmed" : "", c["Inventory Item"] ? "Inventory: " + (inv[c["Inventory Item"]] || c["Inventory Item"]) : "", c["Notes"]].filter(Boolean).join(" · ")) + '</div></div>' +
      (c["Photo"] ? fileThumb(c["Photo"]) : "") + '</div>').join("")).join("");
    html += section("What it controls", '<div class="card list">' + (ctlHtml || '<div class="empty">Nothing logged yet.</div>') +
      (edit ? '<div class="list-item"><button class="link-btn" data-ep="add-ctl" data-id="' + esc(bid) + '">+ Add what it controls</button></div>' : "") + '</div>',
      mate ? '<span class="sort-sub">shared with ' + esc(slot(mate)) + '</span>' : "");
    const proj = b["Home Project"] ? (D().projects || []).find(x => x.id === b["Home Project"]) : null;
    html += section("Details", (kv([["What the door label says", b["Printed Label"]], ["Wire", b["Wire"]], ["Dedicated circuit", b["Dedicated"] === true ? "Yes" : ""],
      ["Linked home project", proj ? '<a href="#/house/project/' + enc(proj.id) + '">' + esc(proj.name) + '</a>' : b["Home Project"] ? esc(b["Home Project"]) : "", true],
      ["Notes", b["Notes"]]]) || '<div class="card"><div class="empty">No details yet.</div></div>') +
      (edit ? '<div class="actions"><button class="btn" data-mod-edit="breakers" data-id="' + esc(bid) + '">Edit details</button></div>' : ""));
    const pics = [b["Photo"]].concat(ctl.map(c => c["Photo"])).concat(rows("log").filter(l => circuitIds(b).indexOf(l["Breaker ID"]) !== -1).map(l => l["Photo"])).filter(Boolean);
    if (pics.length) html += section("Photos", '<div class="ep-photos">' + pics.map(fileThumb).join("") + '</div>');
    const log = rows("log").filter(l => circuitIds(b).indexOf(l["Breaker ID"]) !== -1).sort((x, y) => String(y["Date"]).localeCompare(String(x["Date"])) || natCmp(y["Log ID"], x["Log ID"]));
    html += section("Log", '<div class="card list">' + (log.map(l => '<div class="list-item" role="button" tabindex="0" data-mod-edit="log" data-id="' + esc(l["Log ID"]) + '"><div class="body">' +
      '<div class="title">' + esc(l["Kind"]) + ' · ' + esc(M.fmtDay(String(l["Date"]).slice(0, 10), { year: "numeric" })) + '</div>' + (l["Note"] ? '<div class="sub">' + esc(l["Note"]) + '</div>' : "") +
      '<div class="sub">' + esc(M.userName(ctx, l["Added By"])) + '</div></div></div>').join("") || '<div class="empty">Nothing logged yet.</div>') +
      (edit ? '<div class="list-item"><button class="link-btn" data-ep="add-log" data-id="' + esc(bid) + '">+ Log a test or change</button></div>' : "") + '</div>');
    return { title: p["Name"] || "Breaker", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Edit layout
  // ------------------------------------------------------------------
  function typeOf(pid, s) {
    const hs = inSpace(pid, s);
    if (!hs.length) return "Empty";
    if (hs.some(b => pos(b))) {
      const q = hs.map(quadSide).filter(Boolean);
      if (q.length === 2) { const p = partner(hs[0]); return "Quad, " + (num(p["Space"]) > s ? "top" : "bottom") + " half"; }
      return "Tandem";
    }
    const p = partner(hs[0]);
    return p ? "2-pole, " + (num(p["Space"]) > s ? "top" : "bottom") + " half" : "Single";
  }
  function viewEdit(pid) {
    const p = panelById(pid);
    if (!p) return gone("Edit layout", "That panel isn’t here any more.");
    if (!canEdit()) return gone("Edit layout", "Only Chris and Brittany can change the layout.");
    const n = num(p["Spaces"]);
    let html = '<div class="card ep-sum"><div class="ep-sum-top">' + panelPicker(p, "edit") + '<button class="link-btn" data-mod-edit="panels" data-id="' + esc(pid) + '">Panel details</button></div>' +
      '<div class="sub">' + esc([p["Main Amps"] ? p["Main Amps"] + " A main" : "", plural(n, "space"), num(p["Columns"]) === 2 ? "2 columns" : "1 column", p["Space Height"] ? p["Space Height"] + " in per space" : "space height not measured"].filter(Boolean).join(" · ")) + '</div></div>';
    let list = "";
    for (let s = 1; s <= n; s++) {
      const hs = inSpace(pid, s);
      list += '<button type="button" class="list-item ep-erow" data-ep="space" data-id="' + esc(pid) + '" data-s="' + s + '"><span class="ep-sn">' + s + '</span><div class="body">' +
        '<div class="sub">' + esc(typeOf(pid, s)) + '</div>' +
        hs.map(b => '<div class="ep-eline"><span>' + esc(slot(b)) + '. <b>' + esc(b["Label"]) + '</b>' + (joinNote(b) ? ' <small>(' + esc(joinNote(b)) + ')</small>' : "") + '</span>' + (ampsText(b) ? '<span class="ep-amp">' + esc(ampsText(b)) + '</span>' : "") + '</div>').join("") +
        '</div><span class="thumb">' + IC.pencil + '</span></button>';
    }
    html += section("Spaces", '<div class="card list">' + list + '</div>');
    html += '<p class="hint">Tap a space to change it: single, tandem (two handles) or empty; what each handle is labeled, its amps, and the handle it’s joined with. Moving a breaker to another space keeps everything logged under it. Each change goes in the breaker’s log.</p>';
    return { title: "Edit layout", back: true, noStep: true, html: html };
  }
  function spaceSheet(pid, s) {
    const p = panelById(pid);
    const hs = inSpace(pid, s);
    const curType = !hs.length ? "Empty" : hs.some(b => pos(b)) ? "Tandem" : "Single";
    const by = {};
    hs.forEach(b => { by[pos(b)] = b; });
    const others = brksOf(pid).filter(b => num(b["Space"]) !== s);
    const brands = M.listOptions(ctx, "Brand");
    const empties = [];
    for (let x = 1; x <= num(p["Spaces"]); x++) if (x !== s && !inSpace(pid, x).length) empties.push(x);
    const state = { type: curType };
    const handleHtml = (k, b) => {
      const n = "h_" + (k || "w") + "_";
      const v = b || {};
      const head = k === "" ? "Space " + s : k === "a" ? s + "a · top handle" : s + "b · bottom handle";
      return '<fieldset class="ep-fs"><legend>' + esc(head) + '</legend>' +
        '<div class="field"><label for="' + n + 'L">Label <span class="req">*</span></label><input type="text" id="' + n + 'L" name="' + n + 'Label" value="' + esc(v["Label"] || "") + '" required></div>' +
        '<div class="ep-2"><div class="field"><label for="' + n + 'A">Amps</label><input id="' + n + 'A" type="number" inputmode="numeric" name="' + n + 'Amps" value="' + esc(v["Amps"] === undefined ? "" : v["Amps"]) + '"></div>' +
        '<div class="field"><label for="' + n + 'B">Brand</label><select id="' + n + 'B" name="' + n + 'Brand"><option value=""></option>' + brands.concat(v["Brand"] && brands.indexOf(v["Brand"]) === -1 ? [v["Brand"]] : []).map(o => '<option' + (o === v["Brand"] ? " selected" : "") + '>' + esc(o) + '</option>').join("") + '</select></div></div>' +
        '<div class="field"><label for="' + n + 'J">Handle joined with (2-pole)</label><select id="' + n + 'J" name="' + n + 'Joined With"><option value="">Not joined</option>' +
        others.map(o => '<option value="' + esc(o["Breaker ID"]) + '"' + (o["Breaker ID"] === v["Joined With"] ? " selected" : "") + '>' + esc(label(o)) + '</option>').join("") + '</select>' +
        '<div class="hint">Both handles show the join and keep their own label and amps.</div></div>' +
        '<label class="check"><input type="checkbox" name="' + n + 'Backfed"' + (v["Backfed"] === true ? " checked" : "") + '> Backfed (solar) · lock position</label>' +
        '<label class="check"><input type="checkbox" name="' + n + 'Confirm"' + (v["Confirm"] === true ? " checked" : "") + '> Label needs confirming</label></fieldset>';
    };
    const handlesFor = type => type === "Single" ? handleHtml("", by[""] || by["a"]) : type === "Tandem" ? handleHtml("a", by["a"] || by[""]) + handleHtml("b", by["b"]) : '<p class="hint">Space ' + s + ' will show as Empty (blank cover).</p>';
    const body = '<div class="segmented ep-types" role="radiogroup" aria-label="Breaker type">' + ["Single", "Tandem", "Empty"].map(t => '<button type="button" role="radio" aria-checked="' + (t === curType) + '" class="' + (t === curType ? "on" : "") + '" data-type="' + t + '">' + t + '</button>').join("") + '</div>' +
      '<p class="hint ep-typehint">Single = one handle. Tandem = two handles in one space (a top, b bottom). For a 2-pole or quad, join the handles to the ones in the next space.</p>' +
      '<div data-ep-handles>' + handlesFor(curType) + '</div>' +
      (hs.length && empties.length ? '<div class="field"><label for="ep_move">Move this space to</label><select id="ep_move" name="move"><option value="">Keep in space ' + s + '</option>' + empties.map(x => '<option value="' + x + '">Space ' + x + ' (empty)</option>').join("") + '</select></div>' : "") +
      '<div class="field"><label for="ep_why">Why it changed (goes in the log)</label><input type="text" id="ep_why" name="why" placeholder="New circuit added by electrician"></div>';
    C.openSheet({
      title: "Space " + s, body: body, submitLabel: "Save space",
      onReady: form => {
        const box = $("[data-ep-handles]", form);
        $$("[data-type]", form).forEach(btn => btn.addEventListener("click", () => {
          state.type = btn.dataset.type;
          $$("[data-type]", form).forEach(x => { const on = x === btn; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
          box.innerHTML = handlesFor(state.type);
        }));
      },
      onSubmit: async v => {
        const keys = state.type === "Single" ? [""] : state.type === "Tandem" ? ["a", "b"] : [];
        const handles = {};
        keys.forEach(k => {
          const n = "h_" + (k || "w") + "_";
          handles[k] = { "Label": v[n + "Label"], "Amps": v[n + "Amps"], "Brand": v[n + "Brand"], "Joined With": v[n + "Joined With"], "Backfed": v[n + "Backfed"] === true, "Confirm": v[n + "Confirm"] === true };
        });
        const going = state.type === "Empty" ? hs : state.type === "Single" ? hs.filter(b => pos(b) === "b") : [];
        if (going.length && !(await M.confirmSheet({ title: "Remove " + going.map(slot).join(" and ") + "?", message: "What it controls and its log stay with it in Deleted items (an admin can bring it back).", submitLabel: "Remove", danger: true }))) return false;
        await ctx.save("electrical.saveSpace", { panelId: pid, space: s, type: state.type, handles: handles, why: v.why || "" }, "Space " + s + " saved");
        if (v.move) await ctx.save("electrical.moveSpace", { panelId: pid, from: s, to: Number(v.move), why: v.why || "" }, "Moved to space " + v.move);
        return true;
      }
    });
  }
  function renameSheet(bid) {
    const b = brkById(bid);
    if (!b) return;
    C.openSheet({
      title: "Rename " + slot(b), submitLabel: "Save",
      body: '<div class="field"><label for="ep_lab">Label <span class="req">*</span></label><input type="text" id="ep_lab" name="Label" value="' + esc(b["Label"]) + '" required></div>' +
        (b["Confirm"] === true ? '<label class="check"><input type="checkbox" name="done" checked> Label confirmed</label>' : "") +
        '<div class="field"><label for="ep_why2">Why it changed (goes in the log)</label><input type="text" id="ep_why2" name="why"></div>',
      onReady: form => { const el = $("#ep_lab", form); C.focusIfKeyboard(el); if (el) el.select && setTimeout(() => el.select(), 50); },
      onSubmit: async v => {
        const values = { "Label": v.Label };
        if (b["Confirm"] === true && v.done === true) values["Confirm"] = false;
        await ctx.save("modUpdate", { table: "breakers", id: bid, values: values, why: v.why || "" }, "Renamed");
        return true;
      }
    });
  }

  // ------------------------------------------------------------------
  // Print: full-page directory and / or strip labels, for a panel (and the panels it feeds)
  // ------------------------------------------------------------------
  const PRINT = { full: true, strips: true, subs: true, qr: true, width: 1.8, height: "" };
  function printPanels(p) {
    const out = [p];
    if (PRINT.subs) { const walk = x => subsOf(x["Panel ID"]).forEach(s => { if (out.indexOf(s) === -1) { out.push(s); walk(s); } }); walk(p); }
    return out;
  }
  // The QR code goes in as a picture (an image prints the same in every browser).
  const qrHtml = (p, inch) => PRINT.qr && window.HH_QR ? '<div class="ep-qr"><img alt="QR code" style="width:' + inch + 'in;height:' + inch + 'in" src="data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(window.HH_QR.svg(appUrl(p["Panel ID"]), Math.round(inch * 96))) + '"></div>' : "";
  const heightOf = p => { const h = Number(PRINT.height || p["Space Height"]); return h >= 0.4 && h <= 3 ? h : 1; };
  function directoryPage(p) {
    const list = brksOf(p["Panel ID"]), n = num(p["Spaces"]);
    const up = updatedOf(p["Panel ID"]);
    const feed = p["Fed From"] ? brkById(p["Fed From"]) : null;
    const box = Math.max(0.22, Math.min(0.42, 7.4 / Math.max(n, 1)));
    let mini = "";
    for (let s = 1; s <= n; s++) {
      const hs = inSpace(p["Panel ID"], s);
      mini += '<div class="ep-mbox' + (hs.length ? "" : " empty") + '" style="height:' + box + 'in"><b>' + s + '</b><span>' + esc(hs.length ? hs.map(b => b["Confirm"] === true ? "?" : b["Label"]).join(" / ") : "Empty") + '</span></div>';
    }
    const rowsHtml = list.map(b => '<tr><td class="ep-ts">' + esc(slot(b)) + '</td><td>' + esc(b["Amps"] || "") + '</td><td><b>' + esc(b["Confirm"] === true ? "[CONFIRM LABEL]" : b["Label"]) + '</b></td>' +
      '<td>' + esc([joinNote(b), b["Backfed"] === true ? "backfed, do not relocate" : "", fedBy(b["Breaker ID"]).map(x => "feeds " + x["Name"]).join(", "), controlsLine(b)].filter(Boolean).join(" · ")) + '</td></tr>').join("");
    const empties = [];
    for (let s = 1; s <= n; s++) if (!inSpace(p["Panel ID"], s).length) empties.push(s);
    const backfed = list.filter(b => b["Backfed"] === true);
    return '<section class="ep-page ep-dir"><header><div><h1>ELECTRICAL PANEL DIRECTORY</h1><div class="ep-dsub">' + esc([p["Name"], p["Make"], p["Main Amps"] ? p["Main Amps"] + " A main" + (p["Main Note"] ? " (" + p["Main Note"] + ")" : "") : "", p["Location"]].filter(Boolean).join(" · ")) + '</div>' +
      (feed ? '<div class="ep-dsub">Fed from ' + esc(panelOf(feed["Panel ID"])["Name"] + " " + label(feed)) + '</div>' : "") +
      '<div class="ep-dsub">Updated ' + esc(up ? M.fmtDay(up, { year: "numeric", weekday: undefined }) : "") + ' · Ayers Household</div></div>' +
      (PRINT.qr ? '<div class="ep-qrwrap"><span>Scan for full details, photos and the test log</span>' + qrHtml(p, 1) + '</div>' : "") + '</header>' +
      '<div class="ep-dbody"><div class="ep-mini"><div class="ep-mhead">AS INSTALLED</div>' + (p["Main Amps"] ? '<div class="ep-mbox main"><b>MAIN ' + esc(p["Main Amps"]) + '</b></div>' : "") + mini + '</div>' +
      '<table class="ep-table"><thead><tr><th>SLOT</th><th>AMPS</th><th>CIRCUIT</th><th>CONTROLS</th></tr></thead><tbody>' + rowsHtml +
      (empties.length ? '<tr><td class="ep-ts">' + esc(empties.join(", ")) + '</td><td></td><td><b>Empty</b></td><td></td></tr>' : "") + '</tbody></table></div>' +
      '<footer><span>' + esc(backfed.length ? "Solar / backfed breaker (" + backfed.map(slot).join(", ") + ") is backfed. Do not relocate." : "a = top handle, b = bottom handle of a tandem breaker.") + '</span><span>Printed from Ayers Household › Electrical Panel</span></footer></section>';
  }
  // Strips: each column of the panel becomes one long strip, split into pieces that fit a page.
  function stripPieces(p) {
    const h = heightOf(p), n = num(p["Spaces"]), two = num(p["Columns"]) === 2;
    const cols = two ? [[], []] : [[]];
    for (let s = 1; s <= n; s++) (two ? cols[(s + 1) % 2] : cols[0]).push(s);
    // Letter paper inside 0.25 in margins is 10.5 in tall; the strip's heading and top / bottom marks take 0.46 in.
    const maxPer = Math.max(1, Math.floor((10.5 - 0.46) / h + 1e-6));
    const pieces = [];
    cols.forEach((spaces, ci) => {
      const count = Math.ceil(spaces.length / maxPer), per = Math.ceil(spaces.length / count);
      for (let k = 0; k < count; k++) pieces.push({ p: p, col: two ? (ci ? "right" : "left") : "", spaces: spaces.slice(k * per, (k + 1) * per), k: k, of: count, h: h });
    });
    return pieces;
  }
  function stripPiece(x) {
    const w = stripWidth();
    const first = x.k === 0, last = x.k === x.of - 1;
    const cell = s => {
      const hs = inSpace(x.p["Panel ID"], s);
      return '<div class="ep-cell' + (hs.length ? "" : " empty") + '" style="height:' + x.h + 'in">' + (hs.length ? hs.map(b =>
        '<div class="ep-cl"><span class="ep-cll"><b>' + esc(slot(b)) + '. ' + esc(b["Confirm"] === true ? confirmText(b) : b["Label"]) + '</b>' + (shortJoin(b) ? ' <small>(' + esc(shortJoin(b)) + ')</small>' : "") + '</span><span class="ep-cla">' + esc(b["Amps"] ? b["Amps"] + "A" : "") + '</span></div>').join("") :
        '<div class="ep-cl"><span class="ep-cll"><b>' + s + '. Empty</b></span></div>') + '</div>';
    };
    return '<div class="ep-strip" style="width:' + w + 'in"><div class="ep-shead">' + esc([x.of > 1 ? "Strip " + (x.k + 1) + " of " + x.of : "Strip", x.col ? x.col : "", x.spaces[0] + "–" + x.spaces[x.spaces.length - 1]].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="ep-smark">' + (first ? "▲ Top of panel" : "▲ Tape under strip " + x.k) + '</div>' +
      '<div class="ep-sbody' + (first ? "" : " joined-top") + (last ? "" : " joined-bottom") + '">' + x.spaces.map(cell).join("") + '</div>' +
      '<div class="ep-smark">' + (last ? "▼ Bottom of panel" : "Tape strip " + (x.k + 2) + " here ▼") + '</div></div>';
  }
  const stripWidth = () => Number(PRINT.width) >= 0.8 && Number(PRINT.width) <= 4 ? Number(PRINT.width) : 1.8;
  // Strips sit side by side, with the instructions and QR code down the right side (2.2 in), one panel per page.
  const stripsPerPage = () => Math.max(1, Math.floor((8.0 - 2.2 + 0.3) / (stripWidth() + 0.3)));
  function stripPages(panels) {
    const per = stripsPerPage(), out = [];
    panels.forEach(p => {
      const pieces = stripPieces(p), up = updatedOf(p["Panel ID"]);
      for (let i = 0; i < pieces.length; i += per) {
        out.push('<section class="ep-page ep-strips"><div class="ep-srow">' + pieces.slice(i, i + per).map(stripPiece).join("") +
          '<div class="ep-sside"><h2>Strip labels · ' + esc(p["Name"]) + '</h2>' +
          '<p>Cut along the long dashed edges only. Each dashed line across is the top of a breaker space (' + esc(heightOf(p).toFixed(2)) + ' in).</p>' +
          (pieces.length > 1 ? '<p>Tape the top of each strip under the bottom of the one before it, at the solid lines.</p>' : "") +
          '<p>a = top handle, b = bottom handle. “w/ 6b” = joined with space 6, bottom handle.</p>' +
          '<p><b>Print at 100% (Actual size), not “Fit to page”.</b></p>' +
          (PRINT.qr ? '<div class="ep-sqr">' + qrHtml(p, 1) + '<span>Scan for what each breaker controls, photos and the test log.</span></div>' : "") +
          '<p class="ep-sfoot">Updated ' + esc(up ? M.fmtDay(up, { year: "numeric", weekday: undefined }) : "") + ' · Ayers Household › Electrical Panel</p></div></div></section>');
      }
    });
    return out.join("");
  }
  function viewPrint(pid) {
    const p = panelById(pid);
    if (!p) return gone("Print", "That panel isn’t here any more.");
    if (PRINT.pid !== pid) { PRINT.pid = pid; PRINT.height = p["Space Height"] || ""; }
    const panels = printPanels(p), subs = subsOf(pid);
    const h = heightOf(p);
    const pieces = PRINT.strips ? panels.reduce((a, x) => a + stripPieces(x).length, 0) : 0;
    const pageCount = (PRINT.full ? panels.length : 0) + (PRINT.strips ? panels.reduce((a, x) => a + Math.ceil(stripPieces(x).length / stripsPerPage()), 0) : 0);
    let html = '<div class="ep-noprint">' + section("What to print", '<div class="card list ep-opts">' +
      '<label class="list-item check"><input type="checkbox" data-ep-opt="full"' + (PRINT.full ? " checked" : "") + '><div class="body"><div class="title">Full-page directory</div><div class="sub">8.5 × 11 · diagram, circuits, what each controls</div></div></label>' +
      '<label class="list-item check"><input type="checkbox" data-ep-opt="strips"' + (PRINT.strips ? " checked" : "") + '><div class="body"><div class="title">Strip labels</div><div class="sub">Long strips that line up with the breakers, numbered 1a, 1b…</div></div></label>' +
      (subs.length ? '<label class="list-item check"><input type="checkbox" data-ep-opt="subs"' + (PRINT.subs ? " checked" : "") + '><div class="body"><div class="title">Include the panels it feeds</div><div class="sub">' + esc(subs.map(x => x["Name"]).join(", ")) + ' (each on its own pages)</div></div></label>' : "") +
      '<label class="list-item check"><input type="checkbox" data-ep-opt="qr"' + (PRINT.qr ? " checked" : "") + '><div class="body"><div class="title">QR code</div><div class="sub">Opens this panel in the app</div></div></label></div>');
    if (PRINT.strips) html += section("Strip size", '<div class="card ep-pad"><div class="ep-2"><div class="field"><label for="ep_h">Height per space (in)</label><input id="ep_h" type="number" step="0.01" min="0.4" max="3" inputmode="decimal" data-ep-size="height" value="' + esc(PRINT.height === "" ? "" : PRINT.height) + '" placeholder="1.00"></div>' +
      '<div class="field"><label for="ep_w">Strip width (in)</label><input id="ep_w" type="number" step="0.05" min="0.8" max="4" inputmode="decimal" data-ep-size="width" value="' + esc(PRINT.width) + '"></div></div>' +
      '<p class="hint">' + esc(p["Space Height"] ? "Measured: " + p["Space Height"] + " in per space." : "Not measured yet, so 1.00 in is used. Measure the top of space 1 to the top of space 11 and divide by 10.") + ' A strip longer than a page prints in pieces you tape end to end.</p>' +
      (canEdit() && PRINT.height !== "" && Number(PRINT.height) !== Number(p["Space Height"]) ? '<button class="btn small" data-ep="save-height" data-id="' + esc(pid) + '">Save ' + esc(PRINT.height) + ' in for this panel</button>' : "") + '</div>');
    html += '<div class="actions ep-printbar"><button class="btn primary" data-ep="print"' + (pageCount ? "" : " disabled") + '>' + IC.print + 'Print ' + plural(pageCount, "page") + '</button></div>' +
      '<p class="hint">Print at 100% (“Actual size”), not “Fit to page”, so the strips line up with the breakers (' + h.toFixed(2) + ' in per space).</p>' +
      section("Preview", "") + '</div>';
    html += '<div class="ep-pages">' + (PRINT.full ? panels.map(directoryPage).join("") : "") + (PRINT.strips ? stripPages(panels) : "") + '</div>';
    return { title: "Print", back: true, noStep: true, html: html };
  }
  // Pages print portrait on letter paper (other screens print landscape).
  function pageStyle(on) {
    let el = document.getElementById("ep-page-style");
    if (on && !el) { el = document.createElement("style"); el.id = "ep-page-style"; el.textContent = "@media print { @page { size: letter portrait; margin: 0.25in; } }"; document.head.appendChild(el); }
    if (!on && el) el.remove();
  }

  // ------------------------------------------------------------------
  // Views
  // ------------------------------------------------------------------
  function viewLists() {
    const vals = n => M.listOptions(ctx, n).join(", ") || "Empty";
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + [["Control Type", "What it controls: types"], ["Protection", "Protection"], ["Brand", "Breaker brands"]].map(x =>
      '<a class="list-item" href="#/electrical/list/' + enc(x[0]) + '"><div class="body"><div class="title">' + x[1] + '</div><div class="sub">' + esc(vals(x[0])) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' };
  }
  function view(args) {
    M.current = ctx;
    pageStyle(args[0] === "print");
    document.body.classList.toggle("ep-printing", args[0] === "print");
    if (ev.error) return { title: "Electrical Panel", back: true, html: '<div class="card"><div class="empty">' + esc(ev.error) + '</div></div><div class="actions"><button class="btn" data-ep="retry">Try again</button></div>' };
    if (!ev.data) {
      if (!ev.loading) load();
      return { title: "Electrical Panel", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "p": return viewPanel(args[1]);
      case "b": return viewBreaker(args[1]);
      case "edit": return viewEdit(args[1]);
      case "print": return viewPrint(args[1]);
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1] });
      case "deleted": return M.deletedView(ctx);
      default: return viewPanel("");
    }
  }
  C.registerModule("electrical", view, () => { ev.data = null; ev.loading = false; M.clearDeleted("electrical"); });
  window.addEventListener("hashchange", () => { if (C.parseRoute().name !== "electrical") { pageStyle(false); document.body.classList.remove("ep-printing"); } });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  document.addEventListener("input", e => {
    if (C.parseRoute().name !== "electrical") return;
    if (e.target.matches && e.target.matches("[data-ep-search]")) { ev.q = e.target.value; const box = $("#ep-results"); if (box) box.innerHTML = searchHtml(); }
  });
  document.addEventListener("change", e => {
    if (C.parseRoute().name !== "electrical") return;
    const t = e.target;
    if (t.matches("[data-ep-panel]")) { location.hash = "#/electrical/" + t.dataset.epPanel + "/" + enc(t.value); return; }
    if (t.matches("[data-ep-opt]")) { PRINT[t.dataset.epOpt] = t.checked; C.render(); return; }
    if (t.matches("[data-ep-size]")) { PRINT[t.dataset.epSize] = t.value === "" ? (t.dataset.epSize === "width" ? 1.8 : "") : Number(t.value); C.render(); }
  });
  document.addEventListener("click", async e => {
    if (C.parseRoute().name !== "electrical") return;
    if (e.target.closest("[data-act='refresh']")) { ev.data = null; M.clearDeleted("electrical"); }
    const el = e.target.closest("[data-ep]");
    if (!el) return;
    const d = el.dataset;
    try {
      switch (d.ep) {
        case "retry": ev.error = ""; C.render(); break;
        case "mode": PREF.mode = d.v; savePref(); C.render(); break;
        case "new-panel": ev.formPanel = ""; M.recordForm(ctx, "panels", "", { prefill: { "Kind": d.kind, "Spaces": d.kind === "Subpanel" ? 8 : 20, "Columns": 1 } }); break;
        case "space": spaceSheet(d.id, Number(d.s)); break;
        case "rename": renameSheet(d.id); break;
        case "confirmed": await ctx.save("modUpdate", { table: "breakers", id: d.id, values: { "Confirm": false }, why: "Label confirmed" }, "Marked confirmed"); break;
        case "add-ctl": M.recordForm(ctx, "controls", "", { prefill: { "Breaker ID": d.id, "Count": 1 }, hide: ["Breaker ID"], title: "Add what it controls" }); break;
        case "add-log": M.recordForm(ctx, "log", "", { prefill: { "Breaker ID": d.id, "Kind": "Test" }, hide: ["Breaker ID"], title: "Log a test or change" }); break;
        case "save-height": await ctx.save("modUpdate", { table: "panels", id: d.id, values: { "Space Height": PRINT.height } }, "Saved"); break;
        case "print": window.print(); break;
      }
    } catch (err) { toast(err.message, true); }
  });
  // "Fed from" choices leave out the panel's own breakers.
  document.addEventListener("click", e => {
    if (C.parseRoute().name !== "electrical") return;
    const ed = e.target.closest('[data-mod-edit="panels"]');
    if (ed) ev.formPanel = ed.dataset.id;
  }, true);
})();
