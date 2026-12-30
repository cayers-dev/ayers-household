/* Ayers Household - Wishlist & Gifts screens
 * Everyone's wishlists (claim a wish so nobody buys it twice), gifts to give, budgets by person and
 * occasion, and people outside the family. Data comes from gifts.load, which already leaves out
 * anything this person mustn't see (gifts for them, private gifts, wishes hidden from them), so
 * these screens never have to hide a surprise themselves.
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, toast, ICONS, svg, section, plural } = C;

  const gv = { data: null, loading: false, error: "", show: "open" };
  const IC = {
    gift: C.moduleIcon("gifts"),
    star: svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'),
    money: ICONS.financial, people: ICONS.users, person: ICONS.account,
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>')
  };
  const STATUS = ["Idea", "To buy", "Bought", "Wrapped", "Given"];
  const SCLASS = { "Idea": "", "To buy": "warn", "Bought": "edit", "Wrapped": "good", "Given": "good" };
  const PRIORITY = ["Really want", "Would like", "Nice to have"];
  const BOUGHT = ["Bought", "Wrapped", "Given"];

  const D = () => gv.data;
  const rows = t => ((D() && D()[t]) || []).filter(r => !r["Deleted"]);
  const byId = (t, id) => { const s = ctx.schema(t); return rows(t).find(r => r[s.id] === id) || null; };
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);
  const sees = area => M.can(ctx, area, "view");
  const me = () => D().me;
  const year = () => Number(D().today.slice(0, 4));
  const first = n => String(n || "").split(" ")[0];
  const enc = encodeURIComponent;
  const pill = (text, cls) => '<span class="pill ' + (cls || "") + '">' + esc(text) + '</span>';
  const gone = (title, text) => ({ title: title, back: true, html: '<div class="card"><div class="empty">' + esc(text) + '</div></div>' });
  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const num = v => Number(v) || 0;
  const sum = (list, f) => list.reduce((n, r) => n + num(r[f || "Price"]), 0);
  // Only real web addresses become links.
  const webLink = (url, label) => /^https?:\/\//i.test(String(url || "")) ? '<a class="btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>' : "";
  const linkRow = (href, icon, title, sub) => '<a class="list-item" href="' + href + '"><span class="thumb">' + icon + '</span><div class="body"><div class="title">' + esc(title) + '</div>' +
    (sub ? '<div class="sub">' + esc(sub) + '</div>' : "") + '</div><span class="thumb">' + ICONS.next + '</span></a>';
  // A family member or someone outside it (deleted people keep their name on old gifts).
  function who(id) {
    const u = (D().users || []).find(x => x.id === id);
    if (u) return u.name;
    const p = (D().people || []).find(x => x["Person ID"] === id);
    return p ? p["Name"] : id || "";
  }
  const occasionOf = r => [r["Occasion"], r["Occasion"] && r["Year"] ? r["Year"] : ""].filter(Boolean).join(" ");

  async function load() {
    gv.loading = true; gv.error = "";
    try { gv.data = await C.api("gifts.load"); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { gv.loading = false; C.handleError(err); return; }
      gv.error = err.message;
    } finally { gv.loading = false; }
    if (C.parseRoute().name === "gifts") C.render();
  }

  const ctx = {
    key: "gifts",
    data: () => gv.data,
    applyData: d => { gv.data = d; },
    schema: t => gv.data.schema[t],
    rows: t => rows(t),
    refLabel: (t, r) => t === "people" ? r["Name"] : t === "lists" ? r["Value"] : ctx.title(t, r),
    title: (t, r) => t === "budgets" ? who(r["For"]) + " · " + occasionOf(r) : t === "people" ? r["Name"] : t === "lists" ? r["Value"] : r["Item"],
    singular: t => ({ wishes: "wish", gifts: "gift", budgets: "budget", people: "person", lists: "list value" }[t] || "entry"),
    defaults: t => t === "gifts" || t === "budgets" ? { "Year": year() } : {},
    // Who a gift or budget can be for: the family (not yourself), then people outside it.
    xrefChoices: () => (D().users || []).filter(u => u.id !== me()).map(u => ({ value: u.id, label: u.name }))
      .concat(rows("people").map(p => ({ value: p["Person ID"], label: p["Name"] + (p["Relationship"] ? " (" + p["Relationship"] + ")" : "") }))),
    hideField: (t, name, values, row) => (t === "wishes" && name === "Status" && !row) ||
      (t === "gifts" && name === "For" && !!(row && row["Wish ID"])) ||
      (t === "gifts" && name === "Private" && !!(row && row["Added By"] !== me())),
    onFormReady: (t, form) => {
      if (t === "wishes") {
        const own = $('[data-users-for="Hidden From"][value="' + me() + '"]', form);
        if (own) own.closest("label").remove();
      }
      if (t === "gifts" || t === "budgets") {
        // "+ Add new…" under For opens the person form for someone outside the family.
        const sel = $('select[name="For"]', form), a = sel && M.addNew(ctx, { ref: "people" });
        if (a && a.opt) { sel.dataset.addMod = "gifts"; sel.dataset.addRef = "people"; sel.insertAdjacentHTML("beforeend", a.opt); }
      }
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "gifts", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { gv.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) gv.data = res.moduleData; else await load();
      C.state.homeStale = true;
      C.render();
      return res || true;
    },
    reload: () => load()
  };

  // ------------------------------------------------------------------
  // Home
  // ------------------------------------------------------------------
  const wanted = id => rows("wishes").filter(w => w["Owner"] === id && w["Status"] !== "Got it");
  function viewHome() {
    const btn = (table, icon, label, info) => '<a class="home-link" href="#/gifts" role="button" data-gft="add" data-table="' + table + '"><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span><span class="home-info">' + esc(info) + '</span></span></a>';
    const tiles = (sees("wishlists") && can("wishes", "add") ? btn("wishes", IC.star, "Add to my wishlist", "Something you'd like") : "") +
      (sees("gifts") && can("gifts", "add") ? btn("gifts", IC.gift, "Add a gift", "An idea or something you bought") : "");
    let html = tiles ? '<div class="home-grid vh-tiles">' + tiles + '</div>' : "";
    if (sees("wishlists")) {
      const people = M.usersByName(ctx).sort((a, b) => (b.id === me()) - (a.id === me()));
      html += section("Wishlists", '<div class="card list">' + people.map(u => {
        const list = wanted(u.id), claimed = list.filter(w => D().claims[w["Wish ID"]]).length;
        return linkRow("#/gifts/wishlist/" + enc(u.id), u.id === me() ? IC.star : IC.person, u.id === me() ? "My wishlist" : u.name,
          (list.length ? plural(list.length, "item") : "Nothing yet") + (claimed ? " · " + claimed + " claimed" : ""));
      }).join("") + '</div>');
    }
    const links = [];
    if (sees("gifts")) {
      const n = s => rows("gifts").filter(g => s.indexOf(g["Status"]) !== -1).length;
      links.push(linkRow("#/gifts/gifts", IC.gift, "Gifts to give", [[n(["Idea"]), "idea"], [n(["To buy"]), "to buy"], [n(["Bought", "Wrapped"]), "ready"]].filter(x => x[0]).map(x => x[1] === "idea" ? plural(x[0], "idea") : x[0] + " " + x[1]).join(" · ") || "Nothing planned"));
    }
    if (sees("budgets")) {
      const now = rows("budgets").filter(b => num(b["Year"]) === year());
      links.push(linkRow("#/gifts/budgets", IC.money, "Budgets", now.length ? year() + ": " + M.money(now.reduce((s, b) => s + spentOn(b).spent, 0)) + " spent of " + M.money(sum(now, "Budget")) : "None set for " + year()));
    }
    if (sees("gifts")) links.push(linkRow("#/gifts/people", IC.people, "People outside the family", rows("people").length ? plural(rows("people").length, "person", "people") : "Grandparents, friends, teachers…"));
    if (links.length) html += section("Giving", '<div class="card list">' + links.join("") + '</div>');
    if (sees("gifts") && can("lists", "add")) html += section("Lists & settings", '<div class="card list">' + linkRow("#/gifts/lists", IC.tag, "Dropdown lists", "Occasions and relationships") + '</div>');
    if (C.isAdmin()) html += '<p class="hint"><a href="#/gifts/deleted">Deleted items</a></p>';
    return { title: "Wishlist & Gifts", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Wishlists
  // ------------------------------------------------------------------
  function claimText(c) {
    if (!c) return "";
    const verb = c.status === "Given" ? "Given" : BOUGHT.indexOf(c.status) !== -1 ? "Bought" : "Claimed";
    return verb + (c.by === me() ? " by you" : c.by ? " by " + first(who(c.by)) : "");
  }
  const picId = url => { const m = /\/d\/([A-Za-z0-9_-]{10,})/.exec(String(url || "")); return m ? m[1] : ""; };
  function wishRow(w) {
    const mine = w["Owner"] === me(), c = D().claims[w["Wish ID"]];
    const hidden = mine && w["Hidden From"] ? "Hidden from " + w["Hidden From"].split(",").map(id => first(who(id))).join(", ") : "";
    return '<a class="list-item' + (c && c.by !== me() ? " dim" : "") + '" href="#/gifts/wish/' + enc(w["Wish ID"]) + '">' + (picId(w["Photo"]) ? '<img class="thumb" alt="" data-file-id="' + esc(picId(w["Photo"])) + '" data-file-mod="gifts">' : '<span class="thumb">' + IC.star + '</span>') + '<div class="body"><div class="title">' + esc(w["Item"]) + '</div>' +
      '<div class="sub">' + esc([M.money(w["Price"]), w["Store"], w["Details"], hidden].filter(Boolean).join(" · ")) + '</div></div>' +
      (c ? pill(claimText(c), c.by === me() ? "edit" : "") : w["Priority"] === "Really want" ? pill("Really want", "good") : "") + '</a>';
  }
  function viewWishlist(id) {
    const u = (D().users || []).find(x => x.id === id);
    if (!u || !sees("wishlists")) return gone("Wishlist", "That wishlist isn’t here.");
    const mine = id === me(), list = wanted(id), got = rows("wishes").filter(w => w["Owner"] === id && w["Status"] === "Got it");
    const html = (mine && can("wishes", "add") ? '<div class="actions" style="margin:0 0 12px"><button class="btn primary" data-gft="add" data-table="wishes">' + ICONS.plus + 'Add</button></div>' : "") +
      M.sortList({ key: "gifts:wishes", rows: list, rowHtml: wishRow, def: "priority", tie: w => w["Item"], noun: "item",
        empty: mine ? "Your wishlist is empty. Tap Add to put something on it." : first(u.name) + " hasn’t added anything yet.",
        options: [{ k: "priority", label: "How much it’s wanted", group: w => w["Priority"] || "Not set", groupOrder: PRIORITY },
          { k: "name", label: "Name", value: w => w["Item"] }, { k: "price", label: "Price", value: w => w["Price"] === "" ? "" : num(w["Price"]) },
          { k: "store", label: "Store", group: w => w["Store"] || "(no store)" }, { k: "added", label: "Newest", value: w => w["Added At"], dir: "desc" }] }) +
      (mine && got.length ? section("Got it (" + got.length + ")", '<div class="card list">' + got.map(wishRow).join("") + '</div>') : "") +
      '<p class="hint">' + (mine ? "Others can claim these so nothing is bought twice. The app never shows you what’s been claimed." : esc(first(u.name)) + " can’t see what’s been claimed.") + '</p>';
    return { title: mine ? "My wishlist" : first(u.name) + "’s wishlist", back: true, html: html };
  }
  function viewWish(id) {
    const w = byId("wishes", id);
    if (!w) return gone("Wish", "That isn’t on the wishlist any more.");
    const mine = w["Owner"] === me(), c = D().claims[id], got = w["Status"] === "Got it";
    const btns = [
      !mine && !c && !got && can("gifts", "add") ? '<button class="btn primary" data-gft="claim" data-id="' + esc(id) + '">I’ll get this</button>' : "",
      c && c.giftId && byId("gifts", c.giftId) ? '<a class="btn' + (c.by === me() ? " primary" : "") + '" href="#/gifts/gift/' + enc(c.giftId) + '">Open the gift</a>' : "",
      webLink(w["Link"], "Open link"),
      mine && can("wishes", "edit", w) ? '<button class="btn" data-gft="got" data-id="' + esc(id) + '" data-to="' + (got ? "Wanted" : "Got it") + '">' + (got ? "Put back on my list" : "I got it") + '</button><button class="btn" data-mod-edit="wishes" data-id="' + esc(id) + '">Edit</button>' : ""].join("");
    const html = '<div class="card hero vh-hero">' + (w["Photo"] ? M.fileHtml(ctx, w["Photo"], "col-hero-pic") : "") + '<h2>' + esc(w["Item"]) + '</h2><div class="meta">' + esc((mine ? "On your wishlist" : first(who(w["Owner"])) + "’s wishlist") + (w["Priority"] ? " · " + w["Priority"] : "")) + '</div>' +
      (c ? '<div class="gft-tags">' + pill(claimText(c), c.by === me() ? "edit" : "warn") + '</div>' : got ? '<div class="gft-tags">' + pill("Got it", "good") + '</div>' : "") +
      (btns ? '<div class="actions">' + btns + '</div>' : "") + '</div>' +
      kv([["About how much", M.money(w["Price"])], ["Store", w["Store"]], ["Size, color, model", w["Details"]],
        ["Hidden from", mine ? String(w["Hidden From"] || "").split(",").filter(Boolean).map(who).join(", ") : ""], ["Added", M.fmtDay(w["Added At"], { weekday: undefined, year: "numeric" })]]) +
      (w["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(w["Notes"]) + '</div></div>') : "");
    return { title: mine ? "My wishlist" : first(who(w["Owner"])) + "’s wishlist", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Gifts to give
  // ------------------------------------------------------------------
  function giftRow(g) {
    return '<a class="list-item" href="#/gifts/gift/' + enc(g["Gift ID"]) + '"><span class="thumb">' + (g["Private"] === true ? ICONS.lock : IC.gift) + '</span><div class="body"><div class="title">' + esc(g["Item"]) + '</div>' +
      '<div class="sub">' + esc(["For " + who(g["For"]), occasionOf(g), M.money(g["Price"]), g["Added By"] !== me() ? "added by " + first(who(g["Added By"])) : ""].filter(Boolean).join(" · ")) + '</div></div>' + pill(g["Status"], SCLASS[g["Status"]]) + '</a>';
  }
  function viewGifts() {
    if (!sees("gifts")) return gone("Gifts to give", "You don’t have access to gifts.");
    const all = rows("gifts"), given = all.filter(g => g["Status"] === "Given");
    const list = gv.show === "all" ? all : gv.show === "given" ? given : all.filter(g => g["Status"] !== "Given");
    const html = (can("gifts", "add") ? '<div class="actions" style="margin:0 0 12px"><button class="btn primary" data-gft="add" data-table="gifts">' + ICONS.plus + 'Add</button></div>' : "") +
      '<div class="segmented" data-no-swipe>' + [["open", "To give"], ["given", "Given"], ["all", "All"]].map(x => '<button type="button" class="' + (gv.show === x[0] ? "on" : "") + '" data-gft="show" data-v="' + x[0] + '">' + x[1] + '</button>').join("") + '</div>' +
      M.sortList({ key: "gifts:gifts", rows: list, rowHtml: giftRow, def: "for", tie: g => g["Item"], noun: "gift", subtotal: rs => sum(rs) ? M.money(sum(rs)) : "",
        empty: gv.show === "given" ? "Nothing given yet." : "No gifts yet. Tap Add, or claim something from a wishlist.",
        options: [{ k: "for", label: "Person", group: g => who(g["For"]) }, { k: "occasion", label: "Occasion", group: g => occasionOf(g) || "(no occasion)" },
          { k: "status", label: "Status", group: g => g["Status"], groupOrder: STATUS }, { k: "store", label: "Store", group: g => g["Store"] || "(no store)" },
          { k: "name", label: "Name", value: g => g["Item"] }, { k: "price", label: "Price", value: g => g["Price"] === "" ? "" : num(g["Price"]) }] }) +
      '<p class="hint">The person a gift is for never sees it here.</p>';
    return { title: "Gifts to give", back: true, html: html };
  }
  function viewGift(id) {
    const g = byId("gifts", id);
    if (!g) return gone("Gift", "That gift isn’t here any more.");
    const w = g["Wish ID"] ? rows("wishes").find(x => x["Wish ID"] === g["Wish ID"] && x["Owner"] === g["For"]) : null;
    const edit = can("gifts", "edit", g);
    // The owner may have changed their mind; whoever is buying should know.
    const note = g["Wish ID"] && g["Status"] !== "Given" ? !w ? "This isn’t on " + first(who(g["For"])) + "’s wishlist any more." : w["Status"] === "Got it" ? first(who(g["For"])) + " says they already have this." : "" : "";
    const btns = [webLink(g["Link"], "Open link"), w ? '<a class="btn" href="#/gifts/wish/' + enc(w["Wish ID"]) + '">See the wish</a>' : "",
      edit ? '<button class="btn" data-mod-edit="gifts" data-id="' + esc(id) + '">Edit</button>' : "",
      g["Wish ID"] && g["Status"] !== "Given" && can("gifts", "delete", g) ? '<button class="btn" data-gft="unclaim" data-id="' + esc(id) + '">Unclaim</button>' : ""].join("");
    const html = (note ? '<div class="gft-note">' + esc(note) + '</div>' : "") +
      '<div class="card hero vh-hero"><h2>' + esc(g["Item"]) + '</h2><div class="meta">' + esc(["For " + who(g["For"]), occasionOf(g)].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="gft-tags">' + pill(g["Status"], SCLASS[g["Status"]]) + (g["Private"] === true ? pill("Only you can see this") : "") + (g["Wish ID"] ? pill("From their wishlist", "edit") : "") + '</div>' +
      (btns ? '<div class="actions">' + btns + '</div>' : "") + '</div>' +
      (edit ? section("Where it’s at", '<div class="segmented" data-no-swipe>' + STATUS.map(s => '<button type="button" class="' + (g["Status"] === s ? "on" : "") + '" data-gft="status" data-id="' + esc(id) + '" data-v="' + esc(s) + '">' + esc(s) + '</button>').join("") + '</div>') : "") +
      kv([["Price", M.money(g["Price"])], ["Store", g["Store"]], ["Added by", who(g["Added By"])]]) +
      (g["Notes"] ? section("Notes", '<div class="card"><div class="vh-notes">' + esc(g["Notes"]) + '</div></div>') : "");
    return { title: "Gift", back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Budgets
  // ------------------------------------------------------------------
  // Bought gifts count as spent; To buy as planned. Ideas don't count. Only gifts from people who share the budgets.
  function spentOn(b) {
    const list = rows("gifts").filter(g => g["For"] === b["For"] && g["Occasion"] === b["Occasion"] && num(g["Year"]) === num(b["Year"]) && D().budgetPeople.indexOf(g["Added By"]) !== -1);
    return { spent: sum(list.filter(g => BOUGHT.indexOf(g["Status"]) !== -1)), planned: sum(list.filter(g => g["Status"] === "To buy")) };
  }
  function budgetRow(b) {
    const s = spentOn(b), total = num(b["Budget"]), left = Math.round((total - s.spent) * 100) / 100, over = left < 0;
    return '<div class="list-item" role="button" tabindex="0" data-mod-edit="budgets" data-id="' + esc(b["Budget ID"]) + '"><div class="body"><div class="title">' + esc(who(b["For"])) + '</div>' +
      '<div class="fin-bar' + (over ? " gft-over" : "") + '"><span style="width:' + Math.round(Math.min(1, total ? s.spent / total : s.spent ? 1 : 0) * 100) + '%"></span></div>' +
      '<div class="sub">' + esc([M.money(s.spent) + " spent of " + M.money(total), s.planned ? M.money(s.planned) + " still to buy" : "", b["Notes"]].filter(Boolean).join(" · ")) + '</div></div>' +
      pill(over ? M.money(-left) + " over" : M.money(left) + " left", over ? "bad" : "good") + '</div>';
  }
  function viewBudgets() {
    if (!sees("budgets")) return gone("Budgets", "You don’t have access to budgets.");
    const html = (can("budgets", "add") ? '<div class="actions" style="margin:0 0 12px"><button class="btn primary" data-gft="add" data-table="budgets">' + ICONS.plus + 'Add</button></div>' : "") +
      M.sortList({ key: "gifts:budgets", rows: rows("budgets"), rowHtml: budgetRow, def: "occasion", tie: b => who(b["For"]), noun: "budget",
        subtotal: rs => M.money(rs.reduce((n, b) => n + spentOn(b).spent, 0)) + " of " + M.money(sum(rs, "Budget")),
        empty: "No budgets yet. Add one for a person and an occasion.",
        options: [{ k: "occasion", label: "Occasion", group: occasionOf }, { k: "year", label: "Year", group: b => String(b["Year"]), dir: "desc" }, { k: "for", label: "Person", group: b => who(b["For"]) }] }) +
      '<p class="hint">Counts gifts with the same person, occasion and year. Gifts you can’t see (private ones, or ones for you) aren’t included.</p>';
    return { title: "Budgets", back: true, html: html };
  }

  function viewLists() {
    const vals = n => M.listOptions(ctx, n);
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + [["Occasion", "Occasions"], ["Relationship", "Relationships"]].map(x => linkRow("#/gifts/list/" + x[0], IC.tag, x[1], vals(x[0]).join(", ") || "Empty")).join("") + '</div>' };
  }

  function view(args) {
    M.current = ctx;
    if (gv.error) return { title: "Wishlist & Gifts", back: true, html: '<div class="card"><div class="empty">' + esc(gv.error) + '</div></div><div class="actions"><button class="btn" data-gft="retry">Try again</button></div>' };
    if (!gv.data) {
      if (!gv.loading) load();
      return { title: "Wishlist & Gifts", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "wishlist": return viewWishlist(args[1]);
      case "wish": return viewWish(args[1]);
      case "gifts": return viewGifts();
      case "gift": return viewGift(args[1]);
      case "budgets": return viewBudgets();
      case "people": return sees("gifts") ? M.listView(ctx, { table: "people", title: "People outside the family",
        sub: p => [p["Relationship"], p["Birthday"] ? "birthday " + M.fmtDay(p["Birthday"], { weekday: undefined }) : ""].filter(Boolean).join(" · "),
        sorts: [{ k: "rel", label: "Relationship", group: p => p["Relationship"] || "Not set" }] }) : gone("People", "You don’t have access to gifts.");
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1] === "Occasion" ? "Occasions" : "Relationships" });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("gifts", view, () => { gv.data = null; gv.loading = false; M.clearDeleted("gifts"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  document.addEventListener("click", async e => {
    if (C.parseRoute().name !== "gifts") return;
    if (e.target.closest("[data-act='refresh']")) { gv.data = null; M.clearDeleted("gifts"); }
    const el = e.target.closest("[data-gft]");
    if (!el) return;
    const d = el.dataset;
    try {
      switch (d.gft) {
        case "retry": gv.error = ""; C.render(); break;
        case "add": e.preventDefault(); M.recordForm(ctx, d.table, ""); break;
        case "show": gv.show = d.v; C.render(); break;
        case "got": await ctx.save("modUpdate", { table: "wishes", id: d.id, values: { "Status": d.to } }, d.to === "Got it" ? "Moved to Got it" : "Back on your list"); break;
        case "status": await ctx.save("modUpdate", { table: "gifts", id: d.id, values: { "Status": d.v } }, "Marked " + d.v); break;
        case "claim": {
          const w = byId("wishes", d.id); if (!w) return;
          const how = await M.chooseSheet({ title: "Get this for " + first(who(w["Owner"])) + "?", message: first(who(w["Owner"])) + " won’t know. Should the others see that it’s you?",
            choices: [{ value: "open", label: "Show it’s me", primary: true }, { value: "private", label: "Just show “Claimed”" }] });
          if (!how) return;
          const r = await ctx.save("gifts.claim", { id: d.id, private: how === "private" }, "Claimed");
          // Straight to the occasion and price, which a wish doesn't know.
          if (r && r.id) location.hash = "#/gifts/gift/" + enc(r.id);
          break;
        }
        case "unclaim": {
          if (!(await M.confirmSheet({ title: "Unclaim this?", message: "It goes off your gifts, and someone else can claim it.", submitLabel: "Unclaim", danger: true }))) return;
          await ctx.save("modDelete", { table: "gifts", id: d.id }, "Unclaimed");
          location.replace("#/gifts/gifts");
          break;
        }
      }
    } catch (err) { toast(err.message, true); }
  });
})();
