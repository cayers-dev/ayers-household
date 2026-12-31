/* Ayers Household - Collectibles screens
 * Each person's collections (cards, Funko Pops, die-cast…) as checklists: every item in the set,
 * ticked when you have at least one copy. Copies keep their own condition, signed, grade, storage,
 * price and "extra to trade". Owners choose who sees each collection and who else can change it;
 * admins see everything. collectibles.load already leaves out what this person may not see (and
 * prices where they're hidden), so these screens never hide anything themselves.
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, $$, toast, ICONS, svg, section, plural } = C;

  const cv = { data: null, loading: false, error: "", filter: {}, find: {}, findTimer: 0, checkoff: {}, undo: null, undoTimer: 0, q: "",
    ai: null, scan: null, listCol: "", wantOnly: false };
  let VIEW = {};
  try { VIEW = JSON.parse(localStorage.getItem("hh_col_view") || "{}") || {}; } catch (e) { VIEW = {}; }
  const IC = {
    box: C.moduleIcon("collectibles"),
    car: svg('<path d="M3 15l2-5h11l3 5v3H3z"/><circle cx="7" cy="18" r="1.8"/><circle cx="16" cy="18" r="1.8"/>'),
    pop: svg('<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3.5"/>'),
    card: svg('<rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M9 16h6"/>'),
    bag: svg('<path d="M6 8h12l-1 12H7z"/><path d="M9 8a3 3 0 0 1 6 0"/>'),
    check: svg('<path d="M5 12l4 4 10-10"/>'),
    scan: svg('<path d="M4 6v12M7 6v12M11 6v12M14 6v12M18 6v12M20 6v12"/>'),
    spark: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>'),
    trade: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
    shield: svg('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/>'),
    list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    grid: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>'),
    rows: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>')
  };

  const D = () => cv.data;
  const all = t => (D() && D()[t]) || [];
  const rows = t => all(t).filter(r => !r["Deleted"]);
  const enc = encodeURIComponent;
  const me = () => D().me;
  const first = n => String(n || "").split(" ")[0];
  const who = id => { const u = (D().users || []).find(x => x.id === id); return u ? u.name : id || ""; };
  const pill = (text, cls) => '<span class="pill ' + (cls || "") + '">' + esc(text) + '</span>';
  const gone = (title, text) => ({ title: title, back: true, html: '<div class="card"><div class="empty">' + esc(text) + '</div></div>' });
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const driveId = url => { const m = /\/d\/([A-Za-z0-9_-]{10,})/.exec(String(url || "")); return m ? m[1] : ""; };
  const pic = (url, cls) => driveId(url) ? '<img class="' + cls + '" alt="" data-file-id="' + esc(driveId(url)) + '" data-file-mod="collectibles">' : "";
  const num = v => Number(v) || 0;
  const digits = s => String(s || "").replace(/\D/g, "");

  // ------------------------------------------------------------------
  // Lookups
  // ------------------------------------------------------------------
  const colById = id => rows("collections").find(c => c["Collection ID"] === id) || null;
  const itemById = id => rows("items").find(i => i["Item ID"] === id) || null;
  const isCards = c => /card/i.test(String((c && c["Category"]) || ""));
  const mine = c => c["Owner"] === me();
  const canChange = cid => (D().canChange || []).indexOf(cid) !== -1;
  const priced = cid => (D().noPrices || []).indexOf(cid) === -1;
  function copyMap() {
    const m = {};
    rows("copies").forEach(c => { (m[c["Item ID"]] = m[c["Item ID"]] || []).push(c); });
    return m;
  }
  const itemsOf = cid => rows("items").filter(i => i["Collection ID"] === cid);
  const label = i => [i["Name"], i["Variant"]].filter(Boolean).join(" · ");
  const status = (i, cm) => (cm[i["Item ID"]] || []).length ? "Have" : i["Want"] === true ? "Want" : "Uncollected";
  const catIcon = c => /card/i.test(c["Category"]) ? IC.card : /funko|pop/i.test(c["Category"]) ? IC.pop : /die-?cast|car/i.test(c["Category"]) ? IC.car : /loungefly|bag/i.test(c["Category"]) ? IC.bag : IC.box;
  const natCmp = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
  const itemCmp = (a, b) => (!!b["Number"] - !!a["Number"]) || natCmp(a["Number"], b["Number"]) || natCmp(a["Name"], b["Name"]) || natCmp(a["Variant"], b["Variant"]);
  function groupOf(c, i) {
    const by = c["Group By"] || "Series";
    if (by === "None") return "";
    if (by === "Team") return i["Team"] || "(no team)";
    if (by === "Year") return String(i["Year"] || "(no year)");
    return i["Series"] || "(no series)";
  }
  function stats(cid, cm) {
    const its = itemsOf(cid), have = its.filter(i => (cm[i["Item ID"]] || []).length).length;
    const want = its.filter(i => !(cm[i["Item ID"]] || []).length && i["Want"] === true).length;
    const copies = its.reduce((a, i) => a.concat(cm[i["Item ID"]] || []), []);
    return { total: its.length, have: have, want: want, pct: its.length ? Math.round(have / its.length * 100) : 0,
      extras: copies.filter(c => c["For Trade"] === true).length, signed: copies.filter(c => c["Signed"] === true).length,
      value: copies.reduce((s, c) => s + num(c["Value"]), 0) };
  }
  const visText = c => c["Visibility"] === "Only me" ? "Only me" : c["Visibility"] === "Chosen people" ? "Chosen people" : "Everyone can see";
  const wished = i => i["Wish ID"] && (D().wishes || {})[i["Wish ID"]] === "Wanted";
  const copyTags = (c, col) => [c["Signed"] === true ? pill("Signed", "warn") : "", c["Grader"] || c["Grade"] ? pill([c["Grader"], c["Grade"]].filter(Boolean).join(" "), "edit") : "",
    c["In Box"] === "Yes" ? pill("In box") : c["In Box"] === "No" ? pill("Out of box") : "", c["For Trade"] === true ? pill("Extra to trade", "good") : "", c["Insure"] === true ? pill("Insured") : ""].join("");
  const kept = c => [c["Room"], c["Spot"]].filter(Boolean).join(" › ");
  const copyLine = (c, col) => [c["Condition"], kept(c) ? "kept in " + kept(c) : "", c["Signed Note"],
    priced(col) && c["Price Paid"] !== "" ? "paid " + M.money(c["Price Paid"]) + (c["Where Bought"] ? " at " + c["Where Bought"] : "") : "",
    priced(col) && c["Value"] !== "" ? "value " + M.money(c["Value"]) : ""].filter(Boolean).join(" · ");

  async function load() {
    cv.loading = true; cv.error = "";
    try { cv.data = await C.api("collectibles.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { cv.loading = false; C.handleError(err); return; }
      cv.error = err.message;
    } finally { cv.loading = false; }
    if (C.parseRoute().name === "collectibles") C.render();
  }

  // Which collection a form is about (for card / non-card fields, hidden prices).
  function colOfForm(t, values, row) {
    const v = Object.assign({}, row || {}, values || {});
    if (t === "items") return colById(v["Collection ID"]);
    if (t === "copies") { const i = itemById(v["Item ID"]); return i ? colById(i["Collection ID"]) : null; }
    return null;
  }
  const SHARE = ["Visibility", "Visible To", "Editing", "Editors", "Hide Prices"];
  const ctx = {
    key: "collectibles",
    data: () => cv.data,
    applyData: d => { cv.data = d; },
    schema: t => cv.data.schema[t],
    rows: (t, withDeleted) => withDeleted ? all(t) : rows(t),
    refLabel: (t, r) => t === "collections" ? r["Name"] : t === "items" ? label(r) : t === "lists" ? r["Value"] : ctx.title(t, r),
    title: (t, r) => t === "collections" ? r["Name"] : t === "items" ? label(r) : t === "lists" ? r["Value"] : t === "copies" ? "Copy" : "",
    singular: t => ({ collections: "collection", items: "item", copies: "copy", lists: "list value" }[t] || "entry"),
    xrefChoices: () => (D().rooms || []).map(r => ({ value: r, label: r })),
    formOpts: t => t === "items" ? { hide: ["Collection ID"] } : t === "copies" ? { hide: ["Item ID"] } : {},
    hideField: (t, name, values, row) => {
      if (t === "collections") return !!row && !mine(row) && !D().admin && SHARE.indexOf(name) !== -1;
      const c = colOfForm(t, values, row), cards = isCards(c);
      if (t === "items") return (!cards && (name === "Team" || name === "Position")) || (cards && (name === "UPC" || name === "Box Code"));
      if (t === "copies") return (cards && name === "In Box") || (!cards && ["Grader", "Grade", "Cert Number"].indexOf(name) !== -1) ||
        (!!c && !priced(c["Collection ID"]) && (name === "Price Paid" || name === "Value"));
      return false;
    },
    onFormReady: (t, form, row) => {
      if (t !== "collections") return;
      // Your own name isn't a choice (you always see and change your own collection).
      const owner = row ? row["Owner"] : me();
      $$('[data-users-for][value="' + owner + '"]', form).forEach(b => b.closest("label").remove());
      const fieldOf = n => { const el = $('[name="' + n + '"]', form); return el && el.closest(".field"); };
      const sync = () => {
        const vis = $('[name="Visibility"]', form), ed = $('[name="Editing"]', form);
        const a = fieldOf("Visible To"), b = fieldOf("Editors");
        if (a && vis) a.hidden = vis.value !== "Chosen people";
        if (b && ed) b.hidden = ed.value !== "Me and chosen people";
      };
      form.addEventListener("change", e => { if (e.target && (e.target.name === "Visibility" || e.target.name === "Editing")) sync(); });
      sync();
      if (row && !mine(row) && !D().admin) $(".sheet-body", form).insertAdjacentHTML("beforeend", '<p class="hint">Only ' + esc(first(who(row["Owner"]))) + ' can change who sees or changes this collection.</p>');
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "collectibles", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN" || err.code === "STALE") { cv.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      if (msg !== null) toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) cv.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load(),
    // A new collection opens straight away; a new item goes to its page.
    afterCreate: (t, id) => { if (t === "collections") location.hash = "#/collectibles/c/" + enc(id); }
  };

  // ------------------------------------------------------------------
  // Home
  // ------------------------------------------------------------------
  function colCard(c, cm, sub) {
    const s = stats(c["Collection ID"], cm);
    return '<a class="list-item col-card" href="#/collectibles/c/' + enc(c["Collection ID"]) + '">' +
      (c["Cover"] ? pic(c["Cover"], "col-cover") : '<span class="col-cover col-icon">' + catIcon(c) + '</span>') +
      '<div class="body"><div class="title">' + esc(c["Name"]) + '</div><div class="sub">' + esc(sub) + '</div>' +
      '<div class="fin-bar"><span style="width:' + s.pct + '%"></span></div>' +
      '<div class="sub">' + esc(s.have + " of " + s.total + " · " + s.pct + "%" + (s.want ? " · " + s.want + " wanted" : "") + (s.extras ? " · " + s.extras + " to trade" : "")) + '</div></div></a>';
  }
  function viewHome() {
    const cm = copyMap(), cols = rows("collections").slice().sort((a, b) => natCmp(a["Name"], b["Name"]));
    const own = cols.filter(mine), others = cols.filter(c => !mine(c));
    // Shared with me = what I'd see without being an admin; the rest only admins see.
    const sharedToMe = c => c["Visibility"] === "Everyone" || (c["Editing"] === "Me and chosen people" && String(c["Editors"] || "").indexOf(me()) !== -1) ||
      (c["Visibility"] === "Chosen people" && String(c["Visible To"] || "").indexOf(me()) !== -1);
    const shared = others.filter(c => !D().admin || sharedToMe(c)), adminOnly = D().admin ? others.filter(c => !sharedToMe(c)) : [];
    let html = '<label class="col-search"><span class="sr-only">Search collections and items</span>' + IC.search +
      '<input type="search" data-col-search placeholder="Search collections and items" value="' + esc(cv.q) + '" autocomplete="off"></label><div id="col-results">' + searchHtml() + '</div>';
    html += '<div class="actions col-top">' + (M.can(ctx, "collectibles", "add") ? '<button class="btn primary" data-col="new-col">' + ICONS.plus + 'New collection</button>' : "") +
      '<a class="btn" href="#/collectibles/scan">' + IC.scan + 'Scan barcode</a></div>';
    html += section("My collections", own.length ? '<div class="card list">' + own.map(c => colCard(c, cm, [c["Category"], visText(c)].join(" · "))).join("") + '</div>' :
      '<div class="card"><div class="empty">No collections yet. Tap New collection to start one.</div></div>');
    if (shared.length) html += section("Shared with me", '<div class="card list">' + shared.map(c => colCard(c, cm, [c["Category"], first(who(c["Owner"])) + "’s"].join(" · "))).join("") + '</div>');
    if (adminOnly.length) html += section("Everyone’s collections", '<div class="card list">' + adminOnly.map(c => colCard(c, cm, [c["Category"], first(who(c["Owner"])) + "’s", c["Visibility"] === "Only me" ? "private" : "shared with chosen people"].join(" · "))).join("") + '</div>', pill("Admin", "edit"));
    const trade = rows("copies").filter(c => c["For Trade"] === true).length, insured = rows("copies").filter(c => c["Insure"] === true).length;
    const link = (href, icon, title, sub) => '<a class="list-item" href="' + href + '"><span class="thumb">' + icon + '</span><div class="body"><div class="title">' + esc(title) + '</div>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : "") + '</div><span class="thumb">' + ICONS.next + '</span></a>';
    const links = [link("#/collectibles/uncollected", IC.list, "Uncollected List Items", "Share, print or send to Shopping"),
      link("#/collectibles/trade", IC.trade, "Duplicates to trade", trade ? plural(trade, "copy", "copies") : "None marked"),
      insured ? link("#/collectibles/insured", IC.shield, "Insured items", plural(insured, "copy", "copies")) : "",
      M.tableCan(ctx, "lists", "add", null, { "List": "Category" }) ? link("#/collectibles/lists", IC.tag, "Dropdown lists", "Categories, conditions, graders") : ""].join("");
    html += section("Lists", '<div class="card list">' + links + '</div>');
    if (C.isAdmin()) html += '<p class="hint"><a href="#/collectibles/deleted">Deleted items</a></p>';
    return { title: "Collectibles", back: true, html: html };
  }
  function searchHtml() {
    const q = cv.q.trim().toLowerCase();
    if (q.length < 2) return "";
    const d = digits(q);
    const cm = copyMap();
    const hits = rows("items").filter(i => [i["Name"], i["Variant"], i["Number"], i["Series"], i["Team"]].join(" ").toLowerCase().indexOf(q) !== -1 ||
      (d.length >= 6 && digits(i["UPC"]).indexOf(d) !== -1)).sort(itemCmp).slice(0, 30);
    const cols = rows("collections").filter(c => c["Name"].toLowerCase().indexOf(q) !== -1);
    if (!hits.length && !cols.length) return '<div class="card"><div class="empty">Nothing matches “' + esc(cv.q) + '”.</div></div>';
    return '<div class="card list">' + cols.map(c => '<a class="list-item" href="#/collectibles/c/' + enc(c["Collection ID"]) + '"><span class="thumb">' + catIcon(c) + '</span><div class="body"><div class="title">' + esc(c["Name"]) + '</div><div class="sub">Collection</div></div></a>').join("") +
      hits.map(i => itemRow(i, cm, true)).join("") + '</div>';
  }

  // ------------------------------------------------------------------
  // Collection
  // ------------------------------------------------------------------
  function itemRow(i, cm, showCol) {
    const cps = cm[i["Item ID"]] || [], st = status(i, cm), c = colById(i["Collection ID"]);
    const sub = [i["Number"] ? "#" + i["Number"] : "", i["Series"], isCards(c) ? i["Team"] : "", showCol && c ? c["Name"] : "",
      cps.length > 1 ? "×" + cps.length : "", cps.filter(x => x["Signed"] === true).length ? cps.filter(x => x["Signed"] === true).length + " signed" : "",
      cps.filter(x => x["Grader"] || x["Grade"]).map(x => [x["Grader"], x["Grade"]].filter(Boolean).join(" ")).join(", ")].filter(Boolean).join(" · ");
    return '<a class="list-item" href="#/collectibles/i/' + enc(i["Item ID"]) + '"><span class="col-box' + (st === "Have" ? " on" : "") + '">' + (st === "Have" ? IC.check : "") + '</span>' +
      '<div class="body"><div class="title">' + esc(label(i)) + '</div>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : "") + '</div>' +
      (st === "Want" ? pill("Want", "warn") : wished(i) && st !== "Have" ? pill("On wishlist", "good") : "") + '</a>';
  }
  function tileHtml(i, cm, tick) {
    const cps = cm[i["Item ID"]] || [], st = status(i, cm), c = colById(i["Collection ID"]);
    const inner = '<span class="col-pic-wrap">' + (i["Photo"] ? pic(i["Photo"], "col-pic") : '<span class="col-pic col-icon">' + catIcon(c) + '</span>') +
      '<span class="col-ck">' + (st === "Have" ? IC.check : "") + '</span>' + (cps.length > 1 ? '<span class="col-x">×' + cps.length + '</span>' : "") + '</span>' +
      '<span class="col-tname">' + esc(i["Number"] && isCards(c) ? "#" + i["Number"] + " " + i["Name"] : i["Name"]) + '</span>' +
      (i["Variant"] ? '<span class="col-tsub">' + esc(i["Variant"]) + '</span>' : "") + (st === "Want" ? '<span class="col-tsub col-want">Want</span>' : "");
    const cls = "col-tile" + (st === "Have" ? " have" : "");
    return tick ? '<button type="button" class="' + cls + '" data-col="tick" data-id="' + esc(i["Item ID"]) + '" aria-pressed="' + (st === "Have") + '" aria-label="' + esc(label(i)) + (st === "Have" ? ", have it" : ", not yet") + '">' + inner + '</button>'
      : '<a class="' + cls + '" href="#/collectibles/i/' + enc(i["Item ID"]) + '">' + inner + '</a>';
  }
  const FILTERS = [["all", "All"], ["have", "Have"], ["uncollected", "Uncollected"], ["want", "Want"], ["extras", "Extras"]];
  // The search box inside a collection: every word must match somewhere on the item, in any order.
  // "#213" or "213" finds the item's number (as you type it); 6 or more digits also look at the UPC.
  const plain = s => String(s === undefined || s === null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
  const bare = s => plain(s).replace(/^#/, "").replace(/^0+(?=\d)/, "");
  function finder(q) {
    const words = plain(q).split(/\s+/).filter(w => w && w !== "#");
    if (!words.length) return null;
    return i => {
      const text = plain([i["Name"], i["Variant"], i["Series"], i["Team"], i["Position"], i["Notes"]].join(" ")), number = plain(i["Number"]);
      const tokens = text.split(/[^a-z0-9]+/), starts = w => bare(number).indexOf(bare(w)) === 0;
      return words.every(w => {
        if (w.charAt(0) === "#") return starts(w);
        // A plain number is the item's number, its year or a whole word, so "201" doesn't bring up everything from 2019.
        if (/^\d+$/.test(w)) return starts(w) || String(i["Year"]) === w || tokens.indexOf(w) !== -1 || (w.length >= 6 && digits(i["UPC"]).indexOf(w) !== -1);
        return text.indexOf(w) !== -1 || number.indexOf(w) !== -1;
      });
    };
  }
  function viewCollection(cid) {
    const c = colById(cid);
    if (!c) return gone("Collection", "That collection isn’t here (or it isn’t shared with you).");
    const cm = copyMap(), s = stats(cid, cm), edit = canChange(cid);
    let html = '<div class="card col-sum"><div class="col-sum-top"><span class="col-big">' + s.have + ' <span>of ' + s.total + '</span></span><span class="col-pct">' + s.pct + '%</span></div>' +
      '<div class="fin-bar"><span style="width:' + s.pct + '%"></span></div><div class="sub">' +
      esc([c["Category"], c["Maker"], c["Year"], mine(c) ? visText(c) : first(who(c["Owner"])) + "’s", priced(cid) && s.value ? "value " + M.money(s.value) : "", s.signed ? s.signed + " signed" : ""].filter(Boolean).join(" · ")) + '</div>' +
      (!edit ? '<div class="sub">You can view this collection.</div>' : "") + '</div>';
    if (edit) {
      html += '<div class="actions col-top"><button class="btn primary" data-col="add-item" data-id="' + esc(cid) + '">' + ICONS.plus + 'Add item</button>' +
        (D().ai.ready ? '<a class="btn" href="#/collectibles/ai/' + enc(cid) + '">' + IC.spark + 'Find items with AI</a>' : "") +
        (D().ai.ready && c["AI Request"] ? '<button class="btn" data-col="new-releases" data-id="' + esc(cid) + '">Check for new releases</button>' : "") +
        '<button class="btn" data-mod-edit="collections" data-id="' + esc(cid) + '">Edit</button></div>';
    }
    if (s.total) html += '<label class="col-search col-find"><span class="sr-only">Search this collection</span>' + IC.search +
      '<input type="search" data-col-find="' + esc(cid) + '" placeholder="Search this collection" value="' + esc(cv.find[cid] || "") + '" autocomplete="off" enterkeyhint="search"></label>';
    html += '<div id="col-list">' + listHtml(c, cm, edit) + '</div>';
    if (c["Notes"]) html += section("Notes", '<div class="card"><div class="vh-notes">' + esc(c["Notes"]) + '</div></div>');
    html += undoHtml();
    return { title: c["Name"], back: true, html: html };
  }
  // Everything under the search box (filters with their counts, view buttons, the items), so typing only redraws this part.
  function listHtml(c, cm, edit) {
    const cid = c["Collection ID"], everything = itemsOf(cid).sort(itemCmp), q = (cv.find[cid] || "").trim(), hit = finder(q), its = hit ? everything.filter(hit) : everything;
    const f = cv.filter[cid] || "all", grid = (VIEW[cid] || "grid") === "grid", tick = !!cv.checkoff[cid] && edit;
    const pass = i => f === "all" || (f === "have" ? status(i, cm) === "Have" : f === "want" ? status(i, cm) === "Want" : f === "uncollected" ? status(i, cm) !== "Have" :
      (cm[i["Item ID"]] || []).some(x => x["For Trade"] === true));
    const count = k => its.filter(i => k === "all" || (k === "have" ? status(i, cm) === "Have" : k === "want" ? status(i, cm) === "Want" : k === "uncollected" ? status(i, cm) !== "Have" : (cm[i["Item ID"]] || []).some(x => x["For Trade"] === true))).length;
    const shown = its.filter(pass);
    let html = '<div class="segmented" data-no-swipe>' + FILTERS.map(x => '<button type="button" class="' + (f === x[0] ? "on" : "") + '" data-col="filter" data-id="' + esc(cid) + '" data-v="' + x[0] + '">' + x[1] + " " + count(x[0]) + '</button>').join("") + '</div>';
    html += '<div class="col-bar"><span class="sub">' + esc((c["Group By"] && c["Group By"] !== "None" ? "Grouped by " + c["Group By"].toLowerCase() + " · " : "") + "sorted by number, then name") + '</span>' +
      (edit && grid ? '<button type="button" class="btn small' + (tick ? " primary" : "") + '" data-col="checkoff" data-id="' + esc(cid) + '">' + (tick ? "Done" : "Quick check-off") + '</button>' : "") +
      '<span class="col-views"><button type="button" aria-label="Grid view" class="' + (grid ? "on" : "") + '" data-col="view" data-id="' + esc(cid) + '" data-v="grid">' + IC.grid + '</button>' +
      '<button type="button" aria-label="List view" class="' + (grid ? "" : "on") + '" data-col="view" data-id="' + esc(cid) + '" data-v="list">' + IC.rows + '</button></span></div>';
    if (tick) html += '<div class="col-note">' + IC.check + '<span><b>Quick check-off is on.</b> Tap a picture to mark it Have, or tap again to take it off.</span></div>';
    if (!shown.length) html += '<div class="card"><div class="empty">' + esc(hit && !its.length ? "Nothing in this collection matches “" + q + "”." : hit ? "No matches for “" + q + "” with this filter. Try All." : its.length ? "Nothing here with this filter." : edit ? "No items yet. Add them one at a time, or let AI find the whole set." : "No items yet.") + '</div></div>';
    const groups = [];
    shown.forEach(i => { const g = groupOf(c, i); if (groups.indexOf(g) === -1) groups.push(g); });
    groups.sort((a, b) => (a.charAt(0) === "(") - (b.charAt(0) === "(") || natCmp(a, b));
    groups.forEach(g => {
      const list = shown.filter(i => groupOf(c, i) === g), all = its.filter(i => groupOf(c, i) === g);
      const body = grid ? '<div class="col-grid">' + list.map(i => tileHtml(i, cm, tick)).join("") + '</div>' : '<div class="card list">' + list.map(i => itemRow(i, cm)).join("") + '</div>';
      html += g ? section(g, body, '<span class="sort-sub">' + all.filter(i => status(i, cm) === "Have").length + " of " + all.length + '</span>') : body;
    });
    return html;
  }
  function undoHtml() {
    const u = cv.undo;
    return u ? '<div class="col-undo" role="status"><span>' + esc(u.text) + '</span><button type="button" data-col="undo">Undo</button></div>' : "";
  }

  // ------------------------------------------------------------------
  // Item
  // ------------------------------------------------------------------
  function viewItem(iid) {
    const i = itemById(iid);
    if (!i) return gone("Item", "That item isn’t here any more (or it isn’t shared with you).");
    const c = colById(i["Collection ID"]), cid = i["Collection ID"], cm = copyMap(), cps = (cm[iid] || []).slice().sort((a, b) => natCmp(a["Copy ID"], b["Copy ID"]));
    const st = status(i, cm), edit = canChange(cid), cards = isCards(c);
    const btns = [i["Reference Link"] && /^https?:\/\//i.test(i["Reference Link"]) ? '<a class="btn" href="' + esc(i["Reference Link"]) + '" target="_blank" rel="noopener noreferrer">Reference image</a>' : "",
      st !== "Have" && mine(c) && D().links.gifts ? (wished(i) ? '<span class="pill good">On your wishlist</span>' : '<button class="btn" data-col="wish" data-id="' + esc(iid) + '">+ Add to my wishlist</button>') : "",
      edit ? '<button class="btn" data-mod-edit="items" data-id="' + esc(iid) + '">Edit</button>' : ""].join("");
    let html = '<div class="card hero col-hero">' + (i["Photo"] ? M.fileHtml(ctx, i["Photo"], "col-hero-pic") : '<span class="col-hero-pic col-icon">' + catIcon(c) + '</span>') +
      '<h2>' + esc(cards && i["Number"] ? "#" + i["Number"] + " " + i["Name"] : i["Name"]) + '</h2><div class="meta">' + esc([i["Series"], i["Variant"], c["Name"]].filter(Boolean).join(" · ")) + '</div>' +
      (btns ? '<div class="actions">' + btns + '</div>' : "") + '</div>';
    html += edit ? '<div class="segmented col-status" data-no-swipe>' + ["Have", "Want", "Uncollected"].map(x => '<button type="button" class="' + (st === x ? "on" : "") + '" data-col="status" data-id="' + esc(iid) + '" data-v="' + x + '">' + x + '</button>').join("") + '</div>'
      : '<div class="col-tags">' + pill(st, st === "Have" ? "good" : st === "Want" ? "warn" : "") + '</div>';
    html += kv([["Number", i["Number"]], ["Series or sub-set", i["Series"]], ["Variant or parallel", i["Variant"]], ["Team", cards ? i["Team"] : ""], ["Position", cards ? i["Position"] : ""],
      ["Year", i["Year"]], ["UPC", !cards ? i["UPC"] : ""], ["Box code", !cards ? i["Box Code"] : ""], ["Added", [i["Source"], who(i["Added By"])].filter(Boolean).join(" · ")]]);
    const copyHtml = cps.map((x, n) => '<div class="list-item col-copy"' + (edit ? ' role="button" tabindex="0" data-mod-edit="copies" data-id="' + esc(x["Copy ID"]) + '"' : "") + '><div class="body">' +
      '<div class="title">Copy ' + (n + 1) + '</div><div class="col-tags">' + copyTags(x, cid) + '</div>' + (copyLine(x, cid) ? '<div class="sub">' + esc(copyLine(x, cid)) + '</div>' : "") +
      (x["Notes"] ? '<div class="sub">' + esc(x["Notes"]) + '</div>' : "") + '</div>' + (x["Photo"] ? pic(x["Photo"], "thumb") : "") + '</div>').join("");
    html += section("Copies" + (cps.length ? " (" + cps.length + ")" : ""), '<div class="card list">' + (copyHtml || '<div class="empty">' + (st === "Have" ? "" : "Not collected yet.") + '</div>') +
      (edit ? '<div class="list-item"><button class="link-btn" data-col="add-copy" data-id="' + esc(iid) + '">+ Add copy</button></div>' : "") + '</div>',
      cps.length > 1 ? '<span class="sort-sub">counts once toward the set</span>' : "");
    if (!priced(cid)) html += '<p class="hint col-lock">' + ICONS.lock + ' Prices are hidden.</p>';
    if (i["Notes"]) html += section("Notes", '<div class="card"><div class="vh-notes">' + esc(i["Notes"]) + '</div></div>');
    return { title: c["Name"], back: true, html: html };
  }

  // ------------------------------------------------------------------
  // AI lookup
  // ------------------------------------------------------------------
  function viewAi(cid) {
    const c = colById(cid);
    if (!c || !canChange(cid)) return gone("Find items with AI", "Only the owner of this collection can add to it.");
    if (!D().ai.ready) return gone("Find items with AI", "AI lookup isn’t set up yet (it needs the Gemini key in the script’s settings).");
    const a = cv.ai && cv.ai.cid === cid ? cv.ai : (cv.ai = { cid: cid, q: c["AI Request"] || "", res: null, picked: {}, busy: false });
    let html = '<p class="sub">Adding to <b>' + esc(c["Name"]) + '</b> · ' + esc(c["Category"]) + '</p>' +
      '<div class="col-aiq"><label class="sr-only" for="col_aiq">What to look for</label><input id="col_aiq" data-col-aiq value="' + esc(a.q) + '" placeholder="Lilo &amp; Stitch Funko Pops" maxlength="200">' +
      '<button class="btn primary" data-col="ai-search"' + (a.busy ? " disabled" : "") + '>' + (a.busy ? "Searching…" : "Search") + '</button></div>' +
      '<p class="hint">' + esc(D().ai.left + " AI searches left today (shared with Drinks Tried)") + '</p>';
    if (a.busy) html += '<div class="card"><div class="empty"><div class="spinner"></div></div></div>';
    if (a.res && !a.busy) {
      if (!a.res.fits) html += '<div class="col-warn">' + esc(a.res.note) + ' Nothing was added.</div>';
      else {
        const fresh = a.res.results.filter(r => !r.have), old = a.res.results.filter(r => r.have);
        const n = fresh.filter((r, k) => a.picked[a.res.results.indexOf(r)]).length;
        html += '<div class="card col-pad"><div class="title"><b>Found ' + a.res.results.length + ' · ' + fresh.length + ' new · ' + old.length + ' already here</b></div>' +
          '<div class="sub">Check the list before adding. AI results can be incomplete or wrong. Nothing already here is changed.</div></div>';
        if (a.res.results.length) {
          html += '<div class="card list">' + (fresh.length ? '<label class="list-item col-ai-all"><input type="checkbox" data-col="ai-all"' + (n === fresh.length ? " checked" : "") + '><span class="body"><b>' + fresh.length + ' new · ' + n + ' selected</b></span></label>' : "") +
            a.res.results.map((r, k) => '<label class="list-item' + (r.have ? " dim" : "") + '"><input type="checkbox" data-col="ai-pick" data-k="' + k + '"' + (r.have ? " disabled" : a.picked[k] ? " checked" : "") + '>' +
              '<span class="body"><span class="title">' + esc([r.name, r.variant].filter(Boolean).join(" · ")) + '</span><span class="sub">' + esc([r.number ? "#" + r.number : "", r.series, r.team, r.year, r.exclusive ? r.exclusive + " exclusive" : ""].filter(Boolean).join(" · ")) + '</span></span>' +
              pill(r.have ? "Already here" : "New", r.have ? "" : "good") + '</label>').join("") + '</div>';
          html += '<div class="actions"><a class="btn" href="#/collectibles/c/' + enc(cid) + '">Cancel</a><button class="btn primary" data-col="ai-add"' + (n ? "" : " disabled") + '>' + (n ? "Add " + plural(n, "item") : "Nothing selected") + '</button></div>';
        }
      }
    }
    return { title: "Find items with AI", back: true, html: html };
  }
  async function aiSearch(cid, q) {
    const a = cv.ai;
    a.q = q; a.busy = true; a.res = null; C.render();
    try {
      const r = await C.api("collectibles.find", { collectionId: cid, q: q });
      a.res = r; a.q = r.q; a.picked = {};
      r.results.forEach((x, k) => { if (!x.have) a.picked[k] = true; });
      D().ai.left = r.left;
    } catch (err) { toast(err.message, true); }
    finally { a.busy = false; C.render(); }
  }

  // ------------------------------------------------------------------
  // Lists: uncollected, duplicates, insured
  // ------------------------------------------------------------------
  function viewUncollected() {
    const cols = rows("collections").slice().sort((a, b) => (mine(b) - mine(a)) || natCmp(a["Name"], b["Name"]));
    if (!cols.length) return gone("Uncollected List Items", "No collections yet.");
    if (!colById(cv.listCol)) cv.listCol = cols[0]["Collection ID"];
    const c = colById(cv.listCol), cm = copyMap();
    const list = itemsOf(c["Collection ID"]).filter(i => status(i, cm) !== "Have" && (!cv.wantOnly || i["Want"] === true)).sort(itemCmp);
    let html = '<div class="field"><label for="col_lc">Collection</label><select id="col_lc" data-col-listcol>' + cols.map(x => '<option value="' + esc(x["Collection ID"]) + '"' + (x === c ? " selected" : "") + '>' + esc(x["Name"] + (mine(x) ? "" : " (" + first(who(x["Owner"])) + "’s)")) + '</option>').join("") + '</select></div>' +
      '<label class="check col-wantonly"><input type="checkbox" data-col="want-only"' + (cv.wantOnly ? " checked" : "") + '> Only items marked Want</label>' +
      '<div class="actions col-top no-print"><button class="btn primary" data-col="share-list">Share</button><button class="btn" data-col="print">Print</button>' +
      (D().links.shopping ? '<button class="btn" data-col="to-shop">To Shopping</button>' : "") + '</div>';
    html += '<h2 class="col-print-title">' + esc(c["Name"]) + " · " + plural(list.length, "uncollected item") + '</h2>';
    html += list.length ? '<div class="card list">' + list.map(i => '<div class="list-item"><div class="body"><a class="title" href="#/collectibles/i/' + enc(i["Item ID"]) + '">' + esc(label(i)) + '</a><div class="sub">' +
      esc([i["Number"] ? "#" + i["Number"] : "", i["Series"], i["Want"] === true ? "Want" : ""].filter(Boolean).join(" · ")) + '</div></div>' +
      (mine(c) && D().links.gifts ? (wished(i) ? '<span class="pill good">On wishlist</span>' : '<button class="btn small no-print" data-col="wish" data-id="' + esc(i["Item ID"]) + '">+ Wishlist</button>') : "") + '</div>').join("") + '</div>'
      : '<div class="card"><div class="empty">' + (cv.wantOnly ? "Nothing marked Want." : "You have everything in this collection.") + '</div></div>';
    return { title: "Uncollected List Items", back: true, html: html };
  }
  function viewTrade() {
    const list = rows("copies").filter(c => c["For Trade"] === true).map(c => ({ c: c, i: itemById(c["Item ID"]) })).filter(x => x.i)
      .map(x => Object.assign(x, { col: colById(x.i["Collection ID"]) })).filter(x => x.col && (canChange(x.col["Collection ID"]) || mine(x.col)));
    const html = '<div class="actions col-top no-print"><button class="btn" data-col="print">Print</button></div>' + M.sortList({ key: "collectibles:trade", rows: list, noun: "copy",
      rowHtml: x => '<a class="list-item" href="#/collectibles/i/' + enc(x.i["Item ID"]) + '"><div class="body"><div class="title">' + esc(label(x.i)) + '</div><div class="sub">' +
        esc([x.col["Name"], x.i["Series"], x.c["Signed"] === true ? "signed" : "unsigned", x.c["Grader"] || x.c["Grade"] ? [x.c["Grader"], x.c["Grade"]].filter(Boolean).join(" ") : isCards(x.col) ? "ungraded" : "", x.c["Condition"]].filter(Boolean).join(" · ")) + '</div></div>' + pill("1 extra", "good") + '</a>',
      def: "col", tie: x => label(x.i), empty: "No copies are marked Extra to trade. A second copy you add is marked for you.",
      options: [{ k: "col", label: "Collection", group: x => x.col["Name"] }, { k: "name", label: "Name", value: x => label(x.i) }] });
    return { title: "Duplicates to trade", back: true, html: html };
  }
  function viewInsured() {
    const list = rows("copies").filter(c => c["Insure"] === true).map(c => ({ c: c, i: itemById(c["Item ID"]) })).filter(x => x.i).map(x => Object.assign(x, { col: colById(x.i["Collection ID"]) })).filter(x => x.col);
    const val = x => priced(x.col["Collection ID"]) ? num(x.c["Value"]) : 0;
    const html = '<div class="actions col-top no-print"><button class="btn" data-col="print">Print</button></div>' + M.sortList({ key: "collectibles:insured", rows: list, noun: "copy",
      subtotal: rs => M.money(rs.reduce((s, x) => s + val(x), 0)),
      rowHtml: x => '<a class="list-item" href="#/collectibles/i/' + enc(x.i["Item ID"]) + '">' + (x.c["Photo"] || x.i["Photo"] ? pic(x.c["Photo"] || x.i["Photo"], "thumb") : '<span class="thumb">' + catIcon(x.col) + '</span>') +
        '<div class="body"><div class="title">' + esc(label(x.i)) + '</div><div class="sub">' + esc([x.col["Name"], x.i["Number"] ? "#" + x.i["Number"] : "", copyLine(x.c, x.col["Collection ID"])].filter(Boolean).join(" · ")) + '</div></div></a>',
      def: "col", tie: x => label(x.i), empty: "No copies are marked List on Home insurance.",
      options: [{ k: "col", label: "Collection", group: x => x.col["Name"] }, { k: "value", label: "Value", value: val, dir: "desc" }] }) +
      '<p class="hint">Copies marked “List on Home insurance”, with photos and values, for your Home policy.</p>';
    return { title: "Insured items", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Scan a barcode
  // ------------------------------------------------------------------
  function viewScan() {
    const s = cv.scan || (cv.scan = { code: "", busy: false });
    const can = "BarcodeDetector" in window;
    let html = '<div class="card col-scan"><p class="sub">' + (can ? "Take a photo of the barcode on the box, or type the number." : "This browser can’t read barcodes from photos. Type the number from the box.") + '</p>' +
      (can ? '<label class="btn primary col-scanbtn">' + IC.scan + (s.busy ? "Reading…" : "Take a photo of the barcode") + '<input type="file" accept="image/*" capture="environment" data-col-scanfile hidden></label>' : "") +
      '<div class="col-aiq"><label class="sr-only" for="col_code">Barcode number</label><input id="col_code" inputmode="numeric" data-col-code value="' + esc(s.code) + '" placeholder="Barcode number"><button class="btn" data-col="find-code">Find</button></div></div>';
    const d = digits(s.code);
    if (d.length >= 6) {
      const cm = copyMap();
      const hits = rows("items").filter(i => { const u = digits(i["UPC"]); return u.length >= 6 && (u.indexOf(d) !== -1 || d.indexOf(u) !== -1); });
      if (hits.length) {
        html += section("Found", '<div class="card list">' + hits.map(i => {
          const c = colById(i["Collection ID"]), n = (cm[i["Item ID"]] || []).length;
          return '<div class="list-item"><div class="body"><div class="title">' + esc(label(i)) + '</div><div class="sub">' + esc(c["Name"]) + '</div>' +
            (n ? '<div class="col-warn small">Already in ' + esc(c["Name"]) + '. You have ' + n + '.</div>' : "") +
            '<div class="actions"><a class="btn" href="#/collectibles/i/' + enc(i["Item ID"]) + '">Open item</a>' +
            (canChange(c["Collection ID"]) ? '<button class="btn primary" data-col="' + (n ? "add-copy" : "have") + '" data-id="' + esc(i["Item ID"]) + '">' + (n ? "Add copy " + (n + 1) : "Mark Have") + '</button>' : "") + '</div></div></div>';
        }).join("") + '</div>');
      } else {
        const mineCols = rows("collections").filter(c => canChange(c["Collection ID"]));
        html += '<div class="card col-pad"><div class="empty">' + esc("“" + s.code + "” isn’t in any collection you can see.") + '</div>' +
          (mineCols.length ? '<div class="field"><label for="col_newin">Add it to</label><select id="col_newin">' + mineCols.map(c => '<option value="' + esc(c["Collection ID"]) + '">' + esc(c["Name"]) + '</option>').join("") + '</select></div>' +
            '<div class="actions"><button class="btn primary" data-col="new-from-code">Add new item</button></div>' : "") + '</div>';
      }
    }
    return { title: "Scan barcode", back: true, html: html };
  }
  async function readBarcode(file) {
    const s = cv.scan;
    s.busy = true; C.render();
    try {
      const det = new window.BarcodeDetector({ formats: ["upc_a", "upc_e", "ean_13", "ean_8", "code_128", "code_39"] });
      const bmp = await createImageBitmap(file);
      const found = await det.detect(bmp);
      if (!found.length) toast("No barcode found. Try again closer, with good light, or type the number.", true);
      else s.code = found[0].rawValue;
    } catch (err) { toast("Couldn’t read that photo. Type the number instead.", true); }
    finally { s.busy = false; C.render(); }
  }

  // ------------------------------------------------------------------
  // Views
  // ------------------------------------------------------------------
  function viewLists() {
    const vals = n => M.listOptions(ctx, n).join(", ") || "Empty";
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + [["Category", "Categories"], ["Condition", "Conditions"], ["Grader", "Graders"]].map(x =>
      '<a class="list-item" href="#/collectibles/list/' + x[0] + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + x[1] + '</div><div class="sub">' + esc(vals(x[0])) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' };
  }
  function view(args) {
    M.current = ctx;
    if (cv.error) return { title: "Collectibles", back: true, html: '<div class="card"><div class="empty">' + esc(cv.error) + '</div></div><div class="actions"><button class="btn" data-col="retry">Try again</button></div>' };
    if (!cv.data) {
      if (!cv.loading) load();
      return { title: "Collectibles", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "c": return viewCollection(args[1]);
      case "i": return viewItem(args[1]);
      case "ai": return viewAi(args[1]);
      case "uncollected": return viewUncollected();
      case "trade": return viewTrade();
      case "insured": return viewInsured();
      case "scan": return viewScan();
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: { Category: "Categories", Condition: "Conditions", Grader: "Graders" }[args[1]] || args[1] });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("collectibles", view, () => { cv.data = null; cv.loading = false; cv.ai = null; M.clearDeleted("collectibles"); });

  // ------------------------------------------------------------------
  // Check-off (shown at once; the server catches up, Undo for a few seconds)
  // ------------------------------------------------------------------
  function setUndo(u) {
    clearTimeout(cv.undoTimer);
    cv.undo = u;
    if (u) cv.undoTimer = setTimeout(() => { cv.undo = null; const b = $(".col-undo"); if (b) b.remove(); }, 8000);
  }
  async function tick(iid, have, withUndo) {
    const i = itemById(iid);
    if (!i) return;
    const before = D().copies.slice();
    if (have) D().copies.push({ "Copy ID": "new-" + iid, "Item ID": iid, "For Trade": false, "Deleted": false });
    else D().copies = D().copies.filter(c => c["Item ID"] !== iid || c["Deleted"]);
    C.render();
    try {
      const r = await C.api("collectibles.toggle", { itemId: iid, have: have });
      if (have) {
        const tmp = D().copies.find(c => c["Copy ID"] === "new-" + iid);
        if (tmp) tmp["Copy ID"] = r.copyId;
        if (withUndo) setUndo({ text: label(i) + " marked Have", itemId: iid, added: r.copyId });
      } else if (withUndo) setUndo({ text: label(i) + " taken off", itemId: iid, removed: r.removed, copies: before.filter(c => (r.removed || []).indexOf(c["Copy ID"]) !== -1) });
      C.state.homeStale = true;
      C.render();
    } catch (err) {
      D().copies = before; C.render();
      toast(err.message, true);
      if (err.code === "FORBIDDEN" || err.code === "STALE") { cv.data = null; load(); }
    }
  }
  async function undo() {
    const u = cv.undo;
    if (!u) return;
    setUndo(null);
    try {
      if (u.added) await tick(u.itemId, false, false);
      else if (u.removed && u.removed.length) {
        await C.api("collectibles.restoreCopies", { ids: u.removed });
        D().copies = D().copies.concat(u.copies.map(c => Object.assign({}, c, { "Deleted": false })));
        C.render();
      }
    } catch (err) { toast(err.message, true); }
  }
  // The item page's Have / Want / Uncollected.
  async function setStatus(iid, v) {
    const i = itemById(iid), cm = copyMap(), n = (cm[iid] || []).length;
    if (!i) return;
    if (v === "Have") {
      if (!n) await ctx.save("collectibles.toggle", { itemId: iid, have: true }, "Marked Have");
      if (i["Want"] === true) await ctx.save("modUpdate", { table: "items", id: iid, values: { "Want": false } }, null);
      return;
    }
    if (n && !(await M.confirmSheet({ title: "Take off your " + plural(n, "copy", "copies") + "?", message: "Their details (condition, storage, price) go too. An admin can bring them back from Deleted items.", submitLabel: "Take off", danger: true }))) return;
    if (n) await ctx.save("collectibles.toggle", { itemId: iid, have: false }, null);
    const owner = (colById(i["Collection ID"]) || {})["Owner"], whose = owner === D().me ? "your" : first(who(owner)) + "’s";
    if ((v === "Want") !== (i["Want"] === true)) await ctx.save("modUpdate", { table: "items", id: iid, values: { "Want": v === "Want" } },
      v === "Want" ? (D().links.gifts ? "Marked Want · on " + whose + " wishlist" : "Marked Want") : "Marked Uncollected");
    else toast("Marked " + v);
  }
  function shareText() {
    const c = colById(cv.listCol), cm = copyMap();
    const list = itemsOf(c["Collection ID"]).filter(i => status(i, cm) !== "Have" && (!cv.wantOnly || i["Want"] === true)).sort(itemCmp);
    return c["Name"] + " – still to collect (" + list.length + "):\n" + list.map(i => "• " + label(i) + (i["Number"] ? " #" + i["Number"] : "") + (i["Series"] ? " (" + i["Series"] + ")" : "")).join("\n");
  }

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  document.addEventListener("input", e => {
    if (C.parseRoute().name !== "collectibles") return;
    if (e.target.matches && e.target.matches("[data-col-search]")) { cv.q = e.target.value; const box = $("#col-results"); if (box) box.innerHTML = searchHtml(); }
    if (e.target.matches && e.target.matches("[data-col-find]")) {
      const cid = e.target.dataset.colFind;
      cv.find[cid] = e.target.value;
      // Big sets (2,000 Pops) take a moment to draw, so wait for a pause in typing.
      clearTimeout(cv.findTimer);
      cv.findTimer = setTimeout(() => { const box = $("#col-list"), c = D() && colById(cid), inp = $("[data-col-find]"); if (box && c && inp && inp.dataset.colFind === cid) box.innerHTML = listHtml(c, copyMap(), canChange(cid)); }, 180);
    }
    if (e.target.matches && e.target.matches("[data-col-aiq]") && cv.ai) cv.ai.q = e.target.value;
    if (e.target.matches && e.target.matches("[data-col-code]") && cv.scan) cv.scan.code = e.target.value;
  });
  document.addEventListener("change", e => {
    if (C.parseRoute().name !== "collectibles") return;
    if (e.target.matches("[data-col-listcol]")) { cv.listCol = e.target.value; C.render(); }
    if (e.target.matches("[data-col-scanfile]") && e.target.files[0]) readBarcode(e.target.files[0]);
  });
  document.addEventListener("keydown", e => {
    if (C.parseRoute().name !== "collectibles" || e.key !== "Enter") return;
    if (e.target.matches && e.target.matches("[data-col-aiq]")) { e.preventDefault(); const b = $('[data-col="ai-search"]'); if (b) b.click(); }
    if (e.target.matches && e.target.matches("[data-col-code]")) { e.preventDefault(); C.render(); }
  });
  document.addEventListener("click", async e => {
    if (C.parseRoute().name !== "collectibles") return;
    if (e.target.closest("[data-act='refresh']")) { cv.data = null; cv.ai = null; M.clearDeleted("collectibles"); }
    const el = e.target.closest("[data-col]");
    if (!el) return;
    const d = el.dataset;
    try {
      switch (d.col) {
        case "retry": cv.error = ""; C.render(); break;
        case "new-col": e.preventDefault(); M.recordForm(ctx, "collections", ""); break;
        case "add-item": M.recordForm(ctx, "items", "", { prefill: { "Collection ID": d.id }, hide: ["Collection ID"] }); break;
        // A second (or later) copy starts out as an extra to trade (untick to keep it).
        case "add-copy": M.recordForm(ctx, "copies", "", { prefill: { "Item ID": d.id, "For Trade": (copyMap()[d.id] || []).length > 0 }, hide: ["Item ID"] }); break;
        case "have": await ctx.save("collectibles.toggle", { itemId: d.id, have: true }, "Marked Have"); break;
        case "filter": cv.filter[d.id] = d.v; C.render(); break;
        case "view": VIEW[d.id] = d.v; try { localStorage.setItem("hh_col_view", JSON.stringify(VIEW)); } catch (err) { } C.render(); break;
        case "checkoff": cv.checkoff[d.id] = !cv.checkoff[d.id]; setUndo(null); C.render(); break;
        case "tick": { e.preventDefault(); const cm = copyMap(); await tick(d.id, !(cm[d.id] || []).length, true); break; }
        case "undo": await undo(); break;
        case "status": await setStatus(d.id, d.v); break;
        case "wish": await ctx.save("collectibles.wish", { itemId: d.id }, r => r && r.already ? "Already on your wishlist" : "Added to your wishlist"); break;
        case "new-releases": { const c = colById(d.id); cv.ai = { cid: d.id, q: c["AI Request"], res: null, picked: {}, busy: false }; location.hash = "#/collectibles/ai/" + enc(d.id); setTimeout(() => aiSearch(d.id, c["AI Request"]), 0); break; }
        case "ai-search": { const q = ($("[data-col-aiq]") || {}).value || ""; if (!q.trim()) { toast("Type what to look for.", true); return; } await aiSearch(cv.ai.cid, q.trim()); break; }
        case "ai-pick": cv.ai.picked[d.k] = el.checked; C.render(); break;
        case "ai-all": cv.ai.res.results.forEach((r, k) => { if (!r.have) cv.ai.picked[k] = el.checked; }); C.render(); break;
        case "ai-add": {
          const a = cv.ai, items = a.res.results.filter((r, k) => !r.have && a.picked[k]);
          if (!items.length) return;
          await ctx.save("collectibles.addFound", { collectionId: a.cid, q: a.q, items: items }, r => plural(r.added, "item") + " added" + (r.skipped ? " (" + r.skipped + " already there)" : ""));
          const cid = a.cid; cv.ai = null;
          location.hash = "#/collectibles/c/" + enc(cid);
          break;
        }
        case "want-only": cv.wantOnly = el.checked; C.render(); break;
        case "print": window.print(); break;
        case "share-list": {
          const text = shareText();
          if (navigator.share) { try { await navigator.share({ title: colById(cv.listCol)["Name"], text: text }); } catch (err) { /* cancelled */ } }
          else { try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into a message."); } catch (err) { toast("Couldn’t copy. Use Print instead.", true); } }
          break;
        }
        case "to-shop": {
          const c = colById(cv.listCol), cm = copyMap();
          const ids = itemsOf(c["Collection ID"]).filter(i => status(i, cm) !== "Have" && (!cv.wantOnly || i["Want"] === true)).sort(itemCmp).map(i => i["Item ID"]);
          if (!ids.length) return;
          if (ids.length > 100) { toast("That’s more than 100 items. Tick “Only items marked Want” first.", true); return; }
          if (!(await M.confirmSheet({ title: "Add " + plural(ids.length, "item") + " to the Shopping List?", message: "Each goes on as its own line, with the collection’s name.", submitLabel: "Add" }))) return;
          C.busy(true);
          try { const r = await C.api("collectibles.shop", { itemIds: ids }); toast(plural(r.added, "item") + " added to the Shopping List" + (r.already ? " (" + r.already + " already on it)" : "")); C.state.homeStale = true; }
          finally { C.busy(false); }
          break;
        }
        case "find-code": C.render(); break;
        case "new-from-code": {
          const sel = $("#col_newin");
          if (sel) M.recordForm(ctx, "items", "", { prefill: { "Collection ID": sel.value, "UPC": cv.scan.code }, hide: ["Collection ID"] });
          break;
        }
      }
    } catch (err) { toast(err.message, true); }
  });
})();
