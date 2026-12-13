/* Ayers Household - Drinks Tried screens
 * Drinks home (want to try, drinks with each person's rating, search and sorting), one drink
 * (ratings, history, canned versions), the Rate it form, and the AI search for canned / bottled
 * versions sold in stores. Data comes from drinks.load; adds and edits of drinks use the shared
 * module engine (modules.js).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, toast, ICONS, svg, section, plural } = C;

  const dv = { data: null, loading: false, error: "", q: "", type: "", ai: null };
  const IC = {
    glass: svg('<path d="M6 3.5h12l-1.5 7a4.6 4.6 0 0 1-9 0z"/><path d="M12 15v5.5M8.5 20.5h7"/>'),
    can: svg('<rect x="7" y="4" width="10" height="16" rx="2"/><path d="M7 7.5h10M7 16.5h10"/>'),
    star: svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    cart: svg('<path d="M4 7h16l-1.6 11.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8.5 7V5.5a3.5 3.5 0 0 1 7 0V7"/>')
  };
  const RATINGS = ["Love it", "Like it", "It's OK", "Dislike", "Never again"];
  const RCLASS = { "Love it": "good", "Like it": "edit", "It's OK": "", "Dislike": "warn", "Never again": "bad" };

  const D = () => dv.data;
  const rows = t => (D() && D()[t]) || [];
  const byId = (t, id) => { const s = ctx.schema(t); return s ? rows(t).find(r => r[s.id] === id) || null : null; };
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);
  const day = s => s ? M.fmtDay(s, { weekday: undefined, year: "numeric" }) : "";
  const me = () => D().me;
  const name = id => M.userName(ctx, id);
  const first = n => String(n || "").split(" ")[0];
  const pill = r => r ? '<span class="pill ' + (RCLASS[r] || "") + '">' + esc(r) + '</span>' : "";
  const thumb = d => d["Label Photo"] ? M.fileHtml(ctx, d["Label Photo"], "thumb") : '<span class="thumb">' + IC.glass + '</span>';
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const tileBtn = (attrs, icon, label, info) => '<a class="home-link" ' + attrs + '><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
    (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';
  const abv = d => d["ABV"] !== "" && d["ABV"] !== undefined ? d["ABV"] + "% ABV" : "";
  const triesOf = id => rows("tries").filter(t => t["Drink ID"] === id).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])) || String(b["Try ID"]).localeCompare(String(a["Try ID"]), undefined, { numeric: true }));
  // Each person's newest rating of a drink: { "USR-1": try, ... }
  function latest(id) {
    const out = {};
    triesOf(id).forEach(t => { if (!out[t["Person"]]) out[t["Person"]] = t; });
    return out;
  }
  const wantsOf = id => rows("wants").filter(w => w["Drink ID"] === id);
  const iWant = id => wantsOf(id).some(w => w["Person"] === me());
  const sub = d => [d["Brand"], d["Type"], d["Flavor"], abv(d)].filter(Boolean).join(" · ");

  async function load() {
    dv.loading = true; dv.error = "";
    try { dv.data = await C.api("drinks.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { dv.loading = false; C.handleError(err); return; }
      dv.error = err.message;
    } finally { dv.loading = false; }
    if (C.parseRoute().name === "drinks") C.render();
  }

  const ctx = {
    key: "drinks",
    data: () => dv.data,
    applyData: d => { dv.data = d; },
    schema: t => dv.data.schema[t],
    rows: t => rows(t),
    refLabel: (t, r) => t === "drinks" ? r["Drink ID"] + " " + r["Name"] : t === "lists" ? r["Value"] : (r[ctx.schema(t).fields[0].name] || ""),
    title: (t, r) => t === "drinks" ? r["Name"] : t === "tries" ? (r["Rating"] || "Rating") + " · " + day(r["Date"]) : ctx.refLabel(t, r),
    singular: t => ({ drinks: "drink", tries: "rating", lists: "list value" }[t] || "entry"),
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "drinks", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { dv.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) dv.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load()
  };

  // ------------------------------------------------------------------
  // Home
  // ------------------------------------------------------------------
  function drinkRow(d, extra) {
    const L = latest(d["Drink ID"]), mine = L[me()];
    const others = Object.keys(L).filter(p => p !== me()).map(p => first(name(p)) + ": " + L[p]["Rating"]);
    const wanters = wantsOf(d["Drink ID"]).map(w => w["Person"] === me() ? "you" : first(name(w["Person"])));
    const s2 = [sub(d), others.join(", "), extra || (wanters.length && !Object.keys(L).length ? "Want to try: " + wanters.join(", ") : "")].filter(Boolean).join(" · ");
    return '<a class="list-item" href="#/drinks/drink/' + encodeURIComponent(d["Drink ID"]) + '">' + thumb(d) +
      '<div class="body"><div class="title">' + esc(d["Name"]) + '</div><div class="sub">' + esc(s2) + '</div></div>' +
      (mine ? pill(mine["Rating"]) : iWant(d["Drink ID"]) ? '<span class="pill">Want to try</span>' : "") + '</a>';
  }
  function viewHome() {
    const all = rows("drinks");
    const q = dv.q.trim().toLowerCase();
    const match = d => (!q || [d["Drink ID"], d["Name"], d["Brand"], d["Flavor"], d["Type"], d["Where Sold"]].some(x => String(x || "").toLowerCase().indexOf(q) !== -1)) && (!dv.type || d["Type"] === dv.type);
    const myWants = all.filter(d => iWant(d["Drink ID"]));
    const tried = all.filter(d => !(iWant(d["Drink ID"]) && !latest(d["Drink ID"])[me()]));
    const ai = D().ai || {};
    const tiles = (can("drinks", "add") ? tileBtn('href="#/drinks" role="button" data-drk="log"', IC.plus, "Log a drink", "Drink, rating, when and where") +
      tileBtn('href="#/drinks/find"', IC.can, "Find canned versions", ai.ready ? ai.left + (ai.left === 1 ? " AI search" : " AI searches") + " left today" : "AI search not set up yet") : "");
    const types = (ctx.schema("drinks").fields.find(f => f.name === "Type").options || []).filter(t => all.some(d => d["Type"] === t));
    const chips = types.length > 1 ? '<div class="segmented drk-types" data-no-swipe>' + [""].concat(types).map(t => '<button type="button" class="' + (dv.type === t ? "on" : "") + '" data-drk="type" data-v="' + esc(t) + '">' + esc(t || "All") + '</button>').join("") + '</div>' : "";
    const search = '<div class="field inv-search"><input type="search" placeholder="Search name, brand, flavor…" value="' + esc(dv.q) + '" data-drk-q aria-label="Search drinks"></div>';
    const myRank = d => { const m = latest(d["Drink ID"])[me()]; return m ? RATINGS.indexOf(m["Rating"]) : 9; };
    const lastTried = d => (triesOf(d["Drink ID"])[0] || {})["Date"] || "";
    const list = M.sortList({ key: "drinks:list", rows: tried.filter(match), rowHtml: d => drinkRow(d), def: "mine", tie: d => d["Name"], noun: "drink",
      empty: q || dv.type ? "No drinks match." : "No drinks yet. Tap Log a drink to add one.",
      options: [{ k: "mine", label: "My rating", group: d => { const m = latest(d["Drink ID"])[me()]; return m ? m["Rating"] : "Not rated by me"; }, groupOrder: RATINGS.concat(["Not rated by me"]) },
        { k: "type", label: "Type", group: d => d["Type"] || "(no type)" }, { k: "name", label: "Name", value: d => d["Name"] },
        { k: "recent", label: "Last tried", value: d => lastTried(d), dir: "desc" }, { k: "brand", label: "Brand", group: d => d["Brand"] || "(no brand)" }] });
    const want = myWants.filter(match);
    const links = can("lists", "add") || C.isAdmin() ? '<a class="list-item" href="#/drinks/lists"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">Dropdown lists</div><div class="sub">Types and places tried</div></div><span class="thumb">' + ICONS.next + '</span></a>' : "";
    const html = (tiles ? '<div class="home-grid vh-tiles">' + tiles + '</div>' : "") +
      (want.length ? section("I want to try (" + want.length + ")", '<div class="card list">' + want.map(d => drinkRow(d)).join("") + '</div>') : "") +
      section("Drinks", search + chips + list) +
      (links ? section("Lists & settings", '<div class="card list">' + links + '</div>') : "") +
      (C.isAdmin() ? '<p class="hint"><a href="#/drinks/deleted">Deleted drinks</a></p>' : "");
    return { title: "Drinks Tried", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // One drink
  // ------------------------------------------------------------------
  function viewDrink(id) {
    const d = byId("drinks", id);
    if (!d) return { title: "Drink", back: true, html: '<div class="card"><div class="empty">That drink isn’t here any more.</div></div>' };
    const L = latest(id), mine = L[me()];
    const parent = d["Canned Of"] ? byId("drinks", d["Canned Of"]) : null;
    const btns = [can("tries", "add") ? '<button class="btn primary" data-drk="rate" data-id="' + esc(id) + '">' + (mine ? "Rate again" : "Rate it") + '</button>' : "",
      can("drinks", "add") ? '<a class="btn" href="#/drinks/find/' + encodeURIComponent(id) + '">Find canned versions</a>' : "",
      D().shopping ? '<button class="btn" data-drk="shop" data-id="' + esc(id) + '">Add to shopping</button>' : "",
      can("drinks", "edit", d) ? '<button class="btn" data-mod-edit="drinks" data-id="' + esc(id) + '">Edit</button>' : ""].filter(Boolean).join("");
    const head = '<div class="card hero vh-hero">' + (d["Label Photo"] ? M.fileHtml(ctx, d["Label Photo"], "vh-photo") : "") +
      '<h2>' + esc(d["Name"]) + '</h2><div class="meta">' + esc([d["Drink ID"], d["Brand"], d["Type"]].filter(Boolean).join(" · ")) + '</div>' +
      (mine ? '<div class="drk-mine">Your rating: ' + pill(mine["Rating"]) + (mine["Buy Again"] === true ? ' <span class="pill good">Buy again</span>' : "") + '</div>' : iWant(id) ? '<div class="drk-mine"><span class="pill">On your want to try list</span><button class="link-btn" data-drk="want" data-id="' + esc(id) + '" data-on="0">Remove</button></div>' : "") +
      (btns ? '<div class="actions">' + btns + '</div>' : "") + '</div>';
    const people = Object.keys(L).sort((a, b) => (a === me() ? -1 : b === me() ? 1 : RATINGS.indexOf(L[a]["Rating"]) - RATINGS.indexOf(L[b]["Rating"])));
    const wanters = wantsOf(id).filter(w => !L[w["Person"]]);
    const ratings = people.map(p => '<div class="list-item"><div class="body"><div class="title">' + esc(name(p)) + '</div><div class="sub">' + esc(["Last " + day(L[p]["Date"]), L[p]["Location"], L[p]["Buy Again"] === true ? "would buy again" : ""].filter(Boolean).join(" · ")) + '</div></div>' + pill(L[p]["Rating"]) + '</div>').join("") +
      wanters.map(w => '<div class="list-item dim"><div class="body"><div class="title">' + esc(name(w["Person"])) + '</div><div class="sub">' + esc(w["Source"] || "") + '</div></div><span class="pill">Want to try</span></div>').join("");
    const hist = triesOf(id);
    const histHtml = hist.length ? section("Every time tried (" + hist.length + ")", '<div class="card list">' + hist.map(t => {
      const own = t["Person"] === me();
      return '<div class="list-item"' + (own ? ' role="button" tabindex="0" data-drk="edit-try" data-id="' + esc(t["Try ID"]) + '"' : "") + '><div class="body"><div class="title">' + esc(day(t["Date"]) + " · " + name(t["Person"])) + '</div>' +
        '<div class="sub">' + esc([t["Location"], t["Buy Again"] === true ? "buy again" : "", t["Notes"]].filter(Boolean).join(" · ")) + '</div></div>' + pill(t["Rating"]) + '</div>';
    }).join("") + '</div>' + (hist.some(t => t["Person"] === me()) ? '<p class="hint">Tap one of yours to change it.</p>' : "")) : "";
    const canned = rows("drinks").filter(x => x["Canned Of"] === id);
    const html = head +
      section("Ratings", '<div class="card list">' + (ratings || '<div class="empty">No one has rated it yet.</div>') + '</div>') +
      section("Details", kv([["Flavor", d["Flavor"]], ["Size", d["Size"]], ["ABV", abv(d)], ["Price", d["Price"] !== "" && d["Price"] !== undefined ? M.money(d["Price"]) : ""],
        ["Where sold", d["Where Sold"]], ["Canned version of", parent ? '<a href="#/drinks/drink/' + encodeURIComponent(parent["Drink ID"]) + '">' + esc(parent["Name"]) + '</a>' : "", true], ["Added from", d["Source"]]]) ||
        '<div class="card"><div class="empty">No details yet.</div></div>') +
      (canned.length ? section("Canned versions saved", '<div class="card list">' + canned.map(x => drinkRow(x)).join("") + '</div>') : "") +
      histHtml +
      (d["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(d["Notes"]) + '</div></div>') : "");
    return { title: d["Name"], back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Log a drink: the drink and your rating in one step. opts: { drinkId?, tryId?, keep? }
  //   drinkId  the drink is already chosen (Rate again from its page)
  //   tryId    change one of your own ratings
  //   keep     { Date, Location } carried over by "Save + another"
  // ------------------------------------------------------------------
  // Places you used most recently first, then the rest A–Z.
  function placesInOrder() {
    const all = (ctx.schema("tries").fields.find(f => f.name === "Location").options || []).slice();
    const recent = [];
    rows("tries").filter(t => t["Location"]).sort((a, b) => String(b["Date"]).localeCompare(String(a["Date"])) || String(b["Try ID"]).localeCompare(String(a["Try ID"]), undefined, { numeric: true }))
      .forEach(t => { if (recent.indexOf(t["Location"]) === -1 && all.indexOf(t["Location"]) !== -1) recent.push(t["Location"]); });
    const top = recent.slice(0, 5);
    return { top: top, rest: all.filter(p => top.indexOf(p) === -1).sort((a, b) => a.localeCompare(b)) };
  }
  // Saves a Log a drink form. A server that doesn't have drinks.log yet gets the same thing in steps
  // (add the drink, then rate it or mark it want to try).
  async function logSave(payload, msg) {
    try { return await ctx.save("drinks.log", payload, msg); }
    catch (err) {
      if (err.code !== "BAD_REQUEST" || !/Unknown action/i.test(err.message || "")) throw err;
    }
    let drinkId = payload.drinkId || "", created = false;
    if (!drinkId) {
      const nm = String(payload.drink["Name"]).trim().toLowerCase();
      const same = rows("drinks").filter(d => String(d["Name"]).trim().toLowerCase() === nm);
      if (same.length === 1) drinkId = same[0]["Drink ID"];
      else {
        const vals = {};
        Object.keys(payload.drink).forEach(k => { if (payload.drink[k] !== "" && payload.drink[k] !== undefined) vals[k] = payload.drink[k]; });
        C.busy(true);
        try { drinkId = (await C.api("modAdd", { module: "drinks", table: "drinks", values: vals })).id; } finally { C.busy(false); }
        created = true;
      }
    }
    const r = { drinkId: drinkId, created: created };
    if (payload.want) await ctx.save("drinks.want", { drinkId: drinkId, on: true }, msg(Object.assign({ want: true }, r)));
    else r.tryId = (await ctx.save("drinks.rate", { drinkId: drinkId, tryId: payload.tryId, values: payload.values }, msg(r))).id;
    return r;
  }
  function logForm(opts) {
    opts = opts || {};
    const t = opts.tryId ? byId("tries", opts.tryId) : null;
    const lockedId = t ? t["Drink ID"] : opts.drinkId || "";
    const locked = lockedId ? byId("drinks", lockedId) : null;
    if (lockedId && !locked) return;
    const keep = opts.keep || {};
    const v = t || { "Date": keep["Date"] || M.isoDay(new Date()), "Location": keep["Location"] || "" };
    const NEWP = "__newplace__";
    const pl = placesInOrder(), cur = v["Location"] || "";
    const opt = p => '<option' + (p === cur ? " selected" : "") + '>' + esc(p) + '</option>';
    // Types the family logs most come first; the rest sit behind More….
    const typeList = ctx.schema("drinks").fields.find(f => f.name === "Type").options || [];
    const used = ty => rows("drinks").filter(d => d["Type"] === ty).length;
    const types = typeList.slice().sort((a, b) => used(b) - used(a) || typeList.indexOf(a) - typeList.indexOf(b));
    const chips = types.map((ty, i) => '<button type="button" class="drk-chip" data-ty="' + esc(ty) + '"' + (i >= 4 ? " hidden" : "") + '>' + esc(ty) + '</button>').join("") +
      (types.length > 4 ? '<button type="button" class="drk-chip more" data-ty-more>More…</button>' : "") +
      (M.addNew(ctx, { list: "Type" }).opt ? '<button type="button" class="drk-chip more" data-ty-new>＋ New type</button>' : "");
    const head = locked ? '<div class="drk-locked"><b>' + esc(locked["Name"]) + '</b>' + (sub(locked) ? '<span>' + esc(sub(locked)) + '</span>' : "") + '</div>' :
      '<div class="field drk-namefield"><label for="drk_name">Drink <span class="req">*</span></label>' +
      '<input type="text" id="drk_name" autocomplete="off" maxlength="120" placeholder="Margarita, Hazy IPA, rosé…" aria-autocomplete="list">' +
      '<div class="drk-sugg" hidden></div><div class="drk-picked" hidden></div></div>';
    const newDrink = '<div data-newdrink>' +
      '<div class="field"><label>Type</label><div class="drk-chips">' + chips + '</div></div></div>';
    const body = head + (locked ? "" : newDrink) +
      '<div class="field"><label>How was it? <span class="req">*</span></label><div class="drk-rates">' +
      RATINGS.map(r => '<button type="button" class="drk-rbtn ' + (RCLASS[r] || "plain") + (v["Rating"] === r ? " on" : "") + '" data-rate="' + esc(r) + '">' + esc(r) + '</button>').join("") +
      (t ? "" : '<button type="button" class="drk-rbtn want" data-rate="__want__">Want to try</button>') + '</div></div>' +
      '<div data-tried><div class="drk-two"><div class="field"><label for="drk_date">When</label><input type="date" id="drk_date" name="Date" max="' + esc(D().today) + '" value="' + esc(String(v["Date"] || "").slice(0, 10)) + '"></div>' +
      '<div class="field"><label for="drk_loc">Where</label><select id="drk_loc" name="Location"><option value=""></option>' +
      (cur && pl.top.indexOf(cur) === -1 && pl.rest.indexOf(cur) === -1 ? '<option selected>' + esc(cur) + '</option>' : "") +
      (pl.top.length ? '<optgroup label="Recent">' + pl.top.map(opt).join("") + '</optgroup><optgroup label="All places">' + pl.rest.map(opt).join("") + '</optgroup>' : pl.rest.map(opt).join("")) +
      '<option value="' + NEWP + '">＋ New place…</option></select></div></div>' +
      '<input type="text" name="NewPlace" id="drk_newplace" placeholder="Restaurant, bar, friend\'s house…" maxlength="80" hidden aria-label="New place">' +
      '<div class="field"><label class="check"><input type="checkbox" id="drk_again"' + (v["Buy Again"] === true ? " checked" : "") + '> Buy again</label></div></div>' +
      '<details class="drk-more"' + (t && t["Notes"] ? " open" : "") + '><summary>' + (locked ? "Notes" : "Label photo, brand, flavor, ABV, notes…") + '</summary>' +
      (locked ? "" : '<div data-newdrink><div class="field"><label>Label photo</label>' + M.filePicker("Label Photo", "Take or add a photo") + '</div>' +
        '<div class="drk-two"><div class="field"><label for="drk_brand">Brand</label><input type="text" id="drk_brand" data-d="Brand" maxlength="80"></div>' +
        '<div class="field"><label for="drk_flavor">Flavor</label><input type="text" id="drk_flavor" data-d="Flavor" maxlength="80"></div></div>' +
        '<div class="drk-two"><div class="field"><label for="drk_size">Size</label><input type="text" id="drk_size" data-d="Size" maxlength="60" placeholder="12 oz can"></div>' +
        '<div class="field"><label for="drk_abv">ABV %</label><input type="number" id="drk_abv" data-d="ABV" step="any" min="0" max="100" inputmode="decimal"></div></div>' +
        '<div class="field"><label for="drk_price">Price</label><div class="suffix-wrap money-wrap"><span class="prefix">$</span><input type="number" id="drk_price" data-d="Price" step="0.01" inputmode="decimal"></div></div></div>') +
      '<div class="field"><label for="drk_notes">Notes about this time</label><input type="text" id="drk_notes" name="Notes" maxlength="200" value="' + esc(v["Notes"] || "") + '" placeholder="Too sweet, better cold…"></div></details>' +
      (t ? '<div class="danger-zone"><button type="button" class="btn danger" data-drk-del>Delete this rating</button></div>' : "");
    let picked = "", rating = v["Rating"] || "", type = "", another = false, formEl;
    C.openSheet({
      title: t ? "Change your rating" : locked ? "Rate · " + locked["Name"] : "Log a drink", body: body, submitLabel: "Save",
      onReady: (form, close) => {
        formEl = form;
        M.wireFiles(ctx, form, null, "drinks");
        const name = $("#drk_name", form), sugg = $(".drk-sugg", form), pk = $(".drk-picked", form);
        const tried = $("[data-tried]", form);
        const showNew = on => form.querySelectorAll("[data-newdrink]").forEach(el => { el.hidden = !on; });
        // Typing a name: drinks already in the list come up; picking one rates that drink.
        const pick = id => {
          const d = byId("drinks", id); if (!d) return;
          picked = id; name.value = d["Name"]; name.hidden = true; sugg.hidden = true;
          pk.innerHTML = '<span><b>' + esc(d["Name"]) + '</b> ' + esc([d["Brand"], d["Type"]].filter(Boolean).join(" · ")) + ' · already logged</span><button type="button" class="link-btn" data-unpick>Change</button>';
          pk.hidden = false; showNew(false);
        };
        if (name) {
          // Tap the box: every drink (A–Z); type: the matches.
          const showDr = opening => {
            const q = name.value.trim().toLowerCase();
            if (!q && !opening) { sugg.hidden = true; return; }
            let hits = rows("drinks").filter(d => !q || [d["Name"], d["Brand"], d["Flavor"]].some(x => String(x || "").toLowerCase().indexOf(q) !== -1))
              .sort((a, b) => (q ? (String(a["Name"]).toLowerCase().indexOf(q) === 0 ? 0 : 1) - (String(b["Name"]).toLowerCase().indexOf(q) === 0 ? 0 : 1) : 0) || String(a["Name"]).localeCompare(String(b["Name"])));
            if (q && !opening) hits = hits.slice(0, 8);
            const exact = hits.some(d => String(d["Name"]).toLowerCase() === q);
            sugg.innerHTML = hits.map(d => '<button type="button" data-pick="' + esc(d["Drink ID"]) + '"><b>' + esc(d["Name"]) + '</b> <span>' + esc([d["Brand"], d["Type"]].filter(Boolean).join(" · ")) + '</span></button>').join("") +
              (exact || !q ? "" : '<button type="button" class="new" data-newname>＋ New drink “' + esc(name.value.trim()) + '”</button>');
            sugg.hidden = !sugg.innerHTML;
          };
          name.addEventListener("input", () => showDr(false));
          name.addEventListener("focus", () => showDr(true));
          name.addEventListener("click", () => { if (sugg.hidden) showDr(true); });
          form.addEventListener("click", ev => { if (!sugg.hidden && !name.contains(ev.target) && !sugg.contains(ev.target)) sugg.hidden = true; }, true);
          sugg.addEventListener("click", e => {
            const b = e.target.closest("[data-pick]"); if (b) { pick(b.dataset.pick); return; }
            if (e.target.closest("[data-newname]")) { sugg.hidden = true; }
          });
          pk.addEventListener("click", e => { if (!e.target.closest("[data-unpick]")) return; picked = ""; pk.hidden = true; name.hidden = false; showNew(true); name.focus(); name.select(); });
          setTimeout(() => C.focusIfKeyboard(name), 50);
        }
        form.addEventListener("click", e => {
          const r = e.target.closest("[data-rate]");
          if (r) {
            rating = r.dataset.rate;
            form.querySelectorAll("[data-rate]").forEach(b => b.classList.toggle("on", b === r));
            tried.hidden = rating === "__want__";
          }
          const c = e.target.closest("[data-ty]");
          if (c) { type = type === c.dataset.ty ? "" : c.dataset.ty; form.querySelectorAll("[data-ty]").forEach(b => b.classList.toggle("on", b.dataset.ty === type)); }
          if (e.target.closest("[data-ty-new]")) {
            const btn = e.target.closest("[data-ty-new]");
            M.addListValue(ctx, "drinks", "Type", "", typeList).then(val => {
              if (!val) return;
              let chip = [...form.querySelectorAll("[data-ty]")].find(b => b.dataset.ty === val);
              if (!chip) { btn.insertAdjacentHTML("beforebegin", '<button type="button" class="drk-chip" data-ty="' + esc(val) + '">' + esc(val) + '</button>'); chip = btn.previousElementSibling; }
              chip.hidden = false; type = val;
              form.querySelectorAll("[data-ty]").forEach(b => b.classList.toggle("on", b.dataset.ty === type));
            });
          }
          if (e.target.closest("[data-ty-more]")) { form.querySelectorAll("[data-ty]").forEach(b => { b.hidden = false; }); e.target.closest("[data-ty-more]").remove(); }
        });
        const sel = $("#drk_loc", form), np = $("#drk_newplace", form);
        sel.addEventListener("change", () => { np.hidden = sel.value !== NEWP; if (!np.hidden) np.focus(); });
        // Save + another (new logs only): saves, then a fresh form keeps the date and place.
        if (!t && !locked) {
          const foot = $(".sheet-foot", form);
          const b = document.createElement("button");
          b.type = "button"; b.className = "btn"; b.textContent = "Save + another"; b.dataset.another = "1";
          foot.insertBefore(b, foot.lastElementChild);
          b.addEventListener("click", () => { another = true; form.requestSubmit(); });
        }
        const del = $("[data-drk-del]", form);
        if (del) del.addEventListener("click", async () => {
          if (!(await M.confirmSheet({ title: "Delete this rating?", message: "Your " + t["Rating"] + " from " + day(t["Date"]) + " goes away.", submitLabel: "Delete", danger: true }))) return;
          try { await ctx.save("modDelete", { table: "tries", id: opts.tryId }, "Rating deleted"); close(); } catch (err) { toast(err.message, true); }
        });
      },
      onSubmit: async (vals, form) => {
        const again = another; another = false;
        const nm = locked ? "" : String(($("#drk_name", form) || {}).value || "").trim();
        if (!locked && !picked && !nm) throw new Error("Type the drink's name.");
        if (!rating) throw new Error("Pick how it was (or Want to try).");
        const want = rating === "__want__";
        const loc = vals["Location"] === NEWP ? String(vals["NewPlace"] || "").trim() : vals["Location"];
        if (!want && vals["Location"] === NEWP && !loc) throw new Error("Type the new place, or pick one from the list.");
        const payload = { tryId: opts.tryId || undefined };
        if (locked) payload.drinkId = lockedId;
        else if (picked) payload.drinkId = picked;
        else {
          payload.drink = { "Name": nm, "Type": type };
          form.querySelectorAll("[data-d]").forEach(i => { if (i.value !== "") payload.drink[i.dataset.d] = i.value; });
        }
        if (want) payload.want = true;
        else payload.values = { "Date": vals["Date"] || M.isoDay(new Date()), "Location": loc || "", "Rating": rating, "Buy Again": !!$("#drk_again", form).checked, "Notes": vals["Notes"] || "" };
        const res = await logSave(payload, r => want ? "On your want to try list" : t ? "Rating changed" : (r && r.created ? "Drink added and rated" : "Rated"));
        if (!res) return false;
        const pickedFile = M.pickedFiles(formEl).find(p => p.field === "Label Photo");
        if (pickedFile && res.created) { try { await M.uploadFile(ctx, "drinks", res.drinkId, "Label Photo", pickedFile.file); C.render(); } catch (err) { toast(err.message, true); } }
        if (again) setTimeout(() => logForm({ keep: { "Date": vals["Date"], "Location": want ? "" : loc } }), 50);
        return true;
      }
    });
  }

  // ------------------------------------------------------------------
  // AI search: canned / bottled versions
  // ------------------------------------------------------------------
  async function runFind(drinkId, q) {
    dv.ai = { drinkId: drinkId || "", q: q || "", loading: true, error: "", results: null };
    C.render();
    try {
      const r = await C.api("drinks.find", { module: "drinks", drinkId: drinkId || undefined, q: q || undefined });
      if (!dv.ai || dv.ai.drinkId !== (drinkId || "") || dv.ai.q !== (q || "")) return;
      dv.ai.results = r.results; dv.ai.about = r.about;
      if (D().ai) D().ai.left = r.left;
    } catch (err) {
      if (["AUTH", "NOT_ALLOWED"].indexOf(err.code) !== -1) return C.authStop(err);
      if (dv.ai) dv.ai.error = err.message;
    } finally { if (dv.ai) dv.ai.loading = false; }
    if (C.parseRoute().name === "drinks") C.render();
  }
  function viewFind(drinkId) {
    const ai = D().ai || {};
    const from = drinkId ? byId("drinks", drinkId) : null;
    if (!can("drinks", "add")) return { title: "Find canned versions", back: true, html: '<div class="card"><div class="empty">Your access can’t use the AI search.</div></div>' };
    if (!ai.ready) return { title: "Find canned versions", back: true, html: '<div class="card"><div class="empty">AI search isn’t set up yet. ' + (C.isAdmin() ? "Add GEMINI_API_KEY in the Apps Script project’s Settings ▸ Script Properties, then refresh." : "Ask Chris to finish setting it up.") + '</div></div>' };
    const st = dv.ai && dv.ai.drinkId === (drinkId || "") ? dv.ai : null;
    if (from && !st && ai.left > 0) setTimeout(() => runFind(drinkId, ""), 0);
    const box = from ? '<div class="card"><div class="meta">Canned or bottled drinks like</div><b>' + esc(from["Name"]) + '</b>' + (sub(from) ? '<div class="meta">' + esc(sub(from)) + '</div>' : "") + '</div>' :
      '<form class="drk-findbox" data-drk-findform><input type="search" name="q" maxlength="200" placeholder="Margarita, mojito, IPA like Lagunitas…" value="' + esc(st ? st.q : "") + '" aria-label="Drink to search for"><button class="btn primary" type="submit">Search</button></form>';
    let res = "";
    if (st && st.loading) res = '<div class="card"><div class="empty"><div class="spinner"></div><p>Searching… this can take up to a minute when Google is busy.</p></div></div>';
    else if (st && st.error) res = '<div class="card"><div class="empty">' + esc(st.error) + '</div></div>' + (from ? '<div class="actions"><button class="btn" data-drk="refind" data-id="' + esc(drinkId) + '">Try again</button></div>' : "");
    else if (st && st.results) res = st.results.length ? st.results.map((r, i) => {
      const facts = [r.flavor, r.pack, r.abv !== "" ? r.abv + "% ABV" : "", r.type].filter(Boolean).join(" · ");
      return '<div class="card drk-result"><div class="drk-res-head"><span class="thumb">' + IC.can + '</span><div><b>' + esc([r.brand, r.product].filter(Boolean).join(" ")) + '</b>' +
        (facts ? '<div class="meta">' + esc(facts) + '</div>' : "") + (r.stores ? '<div class="meta">Sold at: ' + esc(r.stores) + '</div>' : "") + '</div></div><div class="actions">' +
        (r.saved ? '<a class="btn" href="#/drinks/drink/' + encodeURIComponent(r.saved) + '">Saved ›</a>' : '<button class="btn primary" data-drk="save-found" data-i="' + i + '">Want to try</button>') +
        (D().shopping ? '<button class="btn" data-drk="shop-found" data-i="' + i + '">Add to shopping</button>' : "") + '</div></div>';
    }).join("") : '<div class="card"><div class="empty">No canned versions found.</div></div>';
    const html = box + res + '<p class="hint">' + esc(ai.left + (ai.left === 1 ? " AI search" : " AI searches") + " left today (" + ai.daily + " a day for the household). Saved searches don’t count again for 6 hours.") + '</p>';
    return { title: "Find canned versions", back: true, html: html };
  }

  function viewLists() {
    const names = ["Type", "Location"], label = { "Type": "Types", "Location": "Places tried" };
    const vals = n => rows("lists").filter(l => l["List"] === n && l["Active"] !== false).map(l => l["Value"]);
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + names.map(n => '<a class="list-item" href="#/drinks/list/' + encodeURIComponent(n) + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(label[n]) + '</div>' +
      '<div class="sub">' + esc(vals(n).join(", ") || "Empty") + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' };
  }

  function view(args) {
    M.current = ctx;
    if (dv.error) return { title: "Drinks Tried", back: true, html: '<div class="card"><div class="empty">' + esc(dv.error) + '</div></div><div class="actions"><button class="btn" data-drk="retry">Try again</button></div>' };
    if (!dv.data) {
      if (!dv.loading) load();
      return { title: "Drinks Tried", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "drink": return viewDrink(args[1]);
      case "find": return viewFind(args[1] || "");
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1] === "Location" ? "Places tried" : "Types" });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("drinks", view, () => { dv.data = null; dv.loading = false; dv.ai = null; M.clearDeleted("drinks"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  let qTimer;
  document.addEventListener("input", e => {
    if (!e.target.matches || !e.target.matches("[data-drk-q]") || C.parseRoute().name !== "drinks") return;
    dv.q = e.target.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      const pos = e.target.selectionStart;
      C.render();
      const el = $("[data-drk-q]");
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } }
    }, 200);
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest && e.target.closest("[data-drk-findform]");
    if (!f) return;
    e.preventDefault();
    const q = String(new FormData(f).get("q") || "").trim();
    if (!q) { toast("Type a drink to search for.", true); return; }
    runFind("", q);
  });
  document.addEventListener("click", async e => {
    if (e.target.closest("[data-act='refresh']") && C.parseRoute().name === "drinks") { dv.data = null; M.clearDeleted("drinks"); }
    const el = e.target.closest("[data-drk]");
    if (!el || C.parseRoute().name !== "drinks") return;
    const d = el.dataset;
    const found = () => (dv.ai && dv.ai.results || [])[Number(d.i)];
    switch (d.drk) {
      case "retry": dv.error = ""; C.render(); break;
      case "type": dv.type = d.v; C.render(); break;
      case "log": e.preventDefault(); logForm({}); break;
      case "rate": logForm({ drinkId: d.id }); break;
      case "edit-try": logForm({ tryId: d.id }); break;
      case "refind": runFind(d.id, ""); break;
      case "want":
        try { await ctx.save("drinks.want", { drinkId: d.id, on: d.on === "1" }, d.on === "1" ? "On your want to try list" : "Off your want to try list"); } catch (err) { toast(err.message, true); }
        break;
      case "shop":
        try { await ctx.save("drinks.shop", { drinkId: d.id }, r => r.already ? "Already on the shopping list" : "Added to the shopping list"); } catch (err) { toast(err.message, true); }
        break;
      case "save-found": {
        const r = found(); if (!r) return;
        el.disabled = true;
        try {
          const res = await ctx.save("drinks.saveFound", { result: r, fromId: dv.ai.drinkId || undefined }, x => x.existed ? "Already saved · on your want to try list" : "Saved to want to try");
          if (res && res.id) { r.saved = res.id; C.render(); }
        } catch (err) { el.disabled = false; toast(err.message, true); }
        break;
      }
      case "shop-found": {
        const r = found(); if (!r) return;
        try { await ctx.save("drinks.shop", { result: r }, x => x.already ? "Already on the shopping list" : "Added to the shopping list"); } catch (err) { toast(err.message, true); }
        break;
      }
    }
  });
})();
