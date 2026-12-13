/* Ayers Household - Financial screens
 * Financial home (this month, bills due and income coming in the next N days, with a tick to mark
 * them paid), bills and income (grouped, with upcoming and past entries), loans (balance, payoff),
 * accounts (collapsed by institution and account; last 4, plus a suffix for accounts), Plan / Save For (options with cost lines), the yearly month grid,
 * and the dropdown lists. Data comes from financial.load; simple adds and edits use the shared
 * module engine (modules.js).
 */
(function () {
  "use strict";
  const C = window.HH_CORE, M = window.HH_MOD;
  const { esc, $, $$, toast, ICONS, svg, section, plural } = C;

  const fin = { data: null, loading: false, error: "", days: null, allHistory: {}, report: null, reportYear: null, reportLoading: false, openRows: {}, method: {}, open: {}, acctView: (() => { try { return Object.assign({ who: "", sort: "name", hideZero: false }, JSON.parse(localStorage.getItem("hh_fin_acctview") || "{}")); } catch (e) { return { who: "", sort: "name", hideZero: false }; } })(),
    buSort: (() => { try { return localStorage.getItem("hh_fin_busort") || "name"; } catch (e) { return "name"; } })(),
    paidDays: (() => { try { return Number(localStorage.getItem("hh_fin_paiddays")) || 30; } catch (e) { return 30; } })(),
    paidFrom: (() => { try { return localStorage.getItem("hh_fin_paidfrom") || ""; } catch (e) { return ""; } })(),
    paidSort: (() => { try { return localStorage.getItem("hh_fin_paidsort") || "paid-new"; } catch (e) { return "paid-new"; } })(),
    balShut: (() => { try { return JSON.parse(localStorage.getItem("hh_fin_balshut") || "{}") || {}; } catch (e) { return {}; } })() };
  const IC = {
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    bill: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
    income: svg('<path d="M12 4v12M7 11l5 5 5-5"/><path d="M5 20h14"/>'),
    loan: svg('<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>'),
    account: svg('<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>'),
    plan: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>'),
    report: svg('<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>'),
    tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3),
    file: svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>')
  };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  // Bills and income work the same way; these name the parts that differ.
  const KINDS = {
    bills:  { items: "bills",  entries: "entries",  id: "Bill ID",   paid: "Paid",     open: "Due",      area: "bills",  one: "bill",          path: "bill", list: "bills",  title: "Bills",  verb: "Paid",     undo: "Not paid" },
    income: { items: "income", entries: "deposits", id: "Income ID", paid: "Received", open: "Expected", area: "income", one: "income source", path: "inc",  list: "income", title: "Income", verb: "Received", undo: "Not received" }
  };

  // ------------------------------------------------------------------
  // Data helpers
  // ------------------------------------------------------------------
  const D = () => fin.data;
  const rows = t => (D() && D()[t]) || [];
  const byId = (t, id) => { const s = ctx.schema(t); return s ? rows(t).find(r => r[s.id] === id) || null : null; };
  const money = n => M.money(n) || "$0.00";
  const day = s => s ? M.fmtDay(s, { weekday: undefined, year: "numeric" }) : "";
  const shortDay = s => s ? M.fmtDay(s, { weekday: "short" }) : "";
  const see = area => M.can(ctx, area, "view");
  const can = (t, op, row, values) => M.tableCan(ctx, t, op, row, values);
  const today = () => D().today;
  const addDays = (iso, n) => { const d = M.parseIso(iso); d.setDate(d.getDate() + n); return M.isoDay(d); };
  const monthName = ym => { const m = /^(\d{4})-(\d{2})/.exec(ym || ""); return m ? MONTHS[+m[2] - 1] + " " + m[1] : ""; };
  const unpaid = e => e["Status"] === "Scheduled" || e["Status"] === "Due" || e["Status"] === "Expected";
  const listVals = name => rows("lists").filter(l => l["List"] === name && l["Active"] !== false)
    .sort((a, b) => (Number(a["Sort"]) || 999) - (Number(b["Sort"]) || 999) || String(a["Value"]).localeCompare(String(b["Value"]))).map(l => l["Value"]);
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"));
  const kindOfEntries = table => table === "deposits" ? KINDS.income : KINDS.bills;
  const itemOf = (K, e) => byId(K.items, e[K.id]);
  const entriesOf = (K, id) => rows(K.entries).filter(e => e[K.id] === id);

  const skipMonths = it => String(it["Skip Months"] || "").split(/[,;\s]+/).map(x => MONTHS.map(m => m.toLowerCase()).indexOf(x.slice(0, 3).toLowerCase()) + 1).filter(n => n > 0);
  function freqText(it) {
    const sk = skipMonths(it);
    return freqBase(it) + (sk.length ? " (not " + sk.map(m => MONTHS[m - 1]).join(", ") + ")" : "");
  }
  function freqBase(it) {
    const s = String(it["Start Date"] || ""), d = +s.slice(8, 10);
    const wd = M.parseIso(s) ? M.parseIso(s).toLocaleDateString(undefined, { weekday: "short" }) : "";
    switch (it["Frequency"]) {
      case "Weekly": return "Weekly (" + wd + ")";
      case "Every 2 weeks": return "Every 2 weeks (" + wd + ")";
      case "Twice a month": return "Twice a month (" + ord(d) + " & " + ord(Number(it["Second Day"]) || 0) + ")";
      case "Monthly": return "Monthly on the " + ord(d);
      case "Last weekday of the month": return "Last weekday of each month";
      case "Every 2 months": return "Every 2 months on the " + ord(d);
      case "Quarterly": return "Quarterly on the " + ord(d);
      case "Every 6 months": return "Every 6 months on the " + ord(d);
      case "Annually": return "Annually (" + M.fmtDay(s, { weekday: undefined }) + ")";
      case "Every N months": return "Every " + (Number(it["Every N Months"]) || "?") + " months on the " + ord(d);
      case "One-time": return "One-time (" + day(s) + ")";
    }
    return it["Frequency"] || "";
  }
  const nextOpen = (K, id) => entriesOf(K, id).filter(unpaid).sort((a, b) => String(a["Due Date"]).localeCompare(String(b["Due Date"])))[0];
  const ended = it => it["End Date"] && it["End Date"] < today();

  function payoffText(s, loan) {
    if (!s) return "";
    if (s.basis === "done") return "Paid off";
    if (s.basis === "none") return "Link its payment bill to estimate the payoff";
    if (s.basis === "never") return "The payment doesn't cover the interest";
    return "Paid off about " + monthName(s.payoff) + (s.basis === "rate" ? " (at " + loan["Interest Rate"] + "% APR)" : "");
  }
  // "Visa ••1234 · Chris"
  const cardLabel = c => [(c["Network"] ? c["Network"] + " " : "") + "••" + c["Last 4"], c["Cardholder"] ? M.userName(ctx, c["Cardholder"]) : ""].filter(Boolean).join(" · ");
  const instName = id => { const i = byId("institutions", id); return i ? i["Name"] : ""; };
  // Which loan or goal a bill belongs to (its payment / automatic transfer), as a sentence.
  function ownedBy(b) {
    if (b["Loan ID"]) { const l = byId("loans", b["Loan ID"]); return "This is the payment bill for " + (l ? l["Loan ID"] + " " + l["Name"] : b["Loan ID"]) + ". Changes here change the loan too, and the reverse."; }
    if (b["Pays Account ID"]) { const a = byId("accounts", b["Pays Account ID"]); return "This is the payment bill for " + (a ? a["Account ID"] + " " + a["Nickname"] : b["Pays Account ID"]) + "."; }
    const p = rows("plans").find(x => x["Bill ID"] === b["Bill ID"]);
    return p ? "This is the automatic transfer for " + p["Plan ID"] + " " + p["Goal"] + ". Changes here change the goal too, and the reverse." : "";
  }
  // An account's payment bill (the bill whose Pays account is this account).
  const payBill = a => rows("bills").find(b => b["Pays Account ID"] === a["Account ID"] && !b["Deleted"]) || null;
  // The day of the month a payment is due: from the payment bill when there is one, else the account's due day.
  const payDay = a => { const b = payBill(a); return b && String(b["Start Date"] || "").length >= 10 && ["Monthly", "Every N months"].indexOf(b["Frequency"]) !== -1 ? +String(b["Start Date"]).slice(8, 10) : Number(a["Payment Due Day"]) || 0; };
  // The one bill form, opened from an account: linked to it and filled in from what the account knows.
  function addPayBill(a) {
    const day = Number(a["Payment Due Day"]), t = new Date();
    let start = "";
    if (day >= 1 && day <= 31) {
      let y = t.getFullYear(), m = t.getMonth();
      const on = () => { const last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(day, last)); };
      let d = on(); if (M.isoDay(d) < M.isoDay(t)) { m++; d = on(); }
      start = M.isoDay(d);
    }
    M.recordForm(ctx, "bills", "", { title: "Add bill · " + a["Nickname"], hide: ["Pays Account ID", "Loan ID", "Plan ID"],
      prefill: { "Pays Account ID": a["Account ID"], "Name": a["Nickname"] + " payment", "Group": "Expenses", "Category": a["Kind"] === "Credit Card" ? "Credit Card" : a["Kind"] === "Loan" ? "Loan" : "", "Frequency": "Monthly", "Start Date": start } });
  }
  const bar = p => '<div class="fin-bar"><span style="width:' + Math.round(Math.max(0, Math.min(1, p || 0)) * 100) + '%"></span></div>';

  async function load(silent) {
    fin.loading = true; if (!silent) fin.error = "";
    try { fin.data = await C.api("financial.load"); if (fin.days === null) fin.days = fin.data.days; }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { fin.loading = false; C.handleError(err); return; }
      fin.error = err.message;
    } finally { fin.loading = false; }
    if (C.parseRoute().name === "financial") C.render();
  }

  const ctx = {
    key: "financial",
    data: () => fin.data,
    applyData: d => { fin.data = d; },
    schema: t => fin.data.schema[t],
    rows: t => rows(t),
    refLabel: (t, r) => {
      switch (t) {
        case "bills": case "income": case "loans": case "vehicles": return r["Name"];
        case "accounts": return r["Nickname"] + (r["Kind"] ? " · " + r["Kind"] : "");
        case "institutions": return r["Name"];
        case "cards": return cardLabel(r);
        case "plans": return r["Goal"];
        case "options": return r["Option"];
        case "lists": return r["Value"];
        default: return r[ctx.schema(t).fields[0].name] || "";
      }
    },
    title: (t, r) => {
      if (t === "entries" || t === "deposits") { const K = kindOfEntries(t), it = itemOf(K, r); return (it ? it["Name"] : r[K.id]) + " · " + day(r["Due Date"]); }
      if (t === "loanpays") return r["Kind"] + " · " + day(r["Date"]);
      return ctx.refLabel(t, r);
    },
    singular: t => ({ bills: "bill", income: "income source", entries: "bill entry", deposits: "income entry", loans: "loan", loanpays: "loan payment",
      accounts: "account", institutions: "institution", cards: "card", limits: "limit change", balhist: "balance entry", promos: "promo", promopays: "promo payment", plans: "goal", options: "option", lists: "list value" }[t] || "entry"),
    afterCreate: (t, id, values, form) => {
      const cb = form && form.querySelector("[data-fin-addbill]");
      if (t === "accounts" && cb && cb.checked && !cb.closest("[hidden]")) addPayBill(Object.assign({}, values, { "Account ID": id }));
    },
    formOpts: t => ({ entries: { hide: ["Bill ID"] }, deposits: { hide: ["Income ID"] }, loanpays: { hide: ["Loan ID"] }, limits: { hide: ["Account ID"] }, balhist: { hide: ["Account ID"] }, promopays: { hide: ["Promo ID"] } }[t] || {}),
    // A loan's or goal's bill: every field is editable here (it keeps the loan or goal in step); only
    // the link itself is set on the loan or goal. An account with a payment bill uses the bill's dates.
    hideField: (t, name, values, row) => (t === "bills" && row && (row["Loan ID"] || rows("plans").some(p => p["Bill ID"] === row["Bill ID"])) && ["Pays Account ID", "Plan ID"].indexOf(name) !== -1) ||
      (t === "accounts" && name === "Payment Due Day" && row && !!payBill(row)),
    // Paid From: only the account kinds an admin picked (Financial ▸ Dropdown lists).
    refFilter: (f, r) => !(f.ref === "accounts" && f.label === "Paid From") || !Array.isArray(D().paidFromKinds) || D().paidFromKinds.indexOf(r["Kind"]) !== -1,
    onFormReady: (t, form, row) => {
      const fieldOf = n => { const el = form.querySelector('[name="' + n + '"]'); return el && el.closest(".field"); };
      if (t === "bills") {
        // Card: only the cards on the Paid From account.
        const acct = form.querySelector('select[name="Account ID"]'), card = form.querySelector('select[name="Card ID"]');
        if (acct && card) {
          const all = Array.from(card.options).map(o => ({ v: o.value, t: o.textContent }));
          const fill = () => {
            const keep = card.value;
            card.innerHTML = all.filter(o => !o.v || o.v === "__new__" || !acct.value || (byId("cards", o.v) || {})["Account ID"] === acct.value)
              .map(o => '<option value="' + esc(o.v) + '">' + esc(o.t) + '</option>').join("");
            if (Array.from(card.options).some(o => o.value === keep)) card.value = keep;
          };
          acct.addEventListener("change", fill); fill();
        }
        if (row && ownedBy(row)) form.querySelector(".sheet-body").insertAdjacentHTML("afterbegin", '<p class="hint fin-owned">' + esc(ownedBy(row)) + '</p>');
      }
      if (t === "accounts") {
        // A new account: "Add a payment bill next" opens the bill form, linked to it, once it's saved.
        if (!row && can("bills", "add")) {
          const notes = fieldOf("Notes");
          const html = '<div class="field fin-addbill"><label class="check"><input type="checkbox" data-fin-addbill> Add a payment bill next</label><p class="hint">Opens the bill form for this account after it’s added (amount, due date, autopay, Paid From).</p></div>';
          if (notes) notes.insertAdjacentHTML("beforebegin", html); else form.querySelector(".sheet-body").insertAdjacentHTML("beforeend", html);
        }
        const sync = () => {
          const k = (form.querySelector('[name="Kind"]') || {}).value;
          const ab = form.querySelector(".fin-addbill"); if (ab) ab.hidden = ["Credit Card", "Loan", "Other"].indexOf(k) === -1;
          ["Credit Limit"].forEach(n => { const x = fieldOf(n); if (x) x.hidden = k !== "Credit Card"; });
          ["Statement Day", "APR"].forEach(n => { const x = fieldOf(n); if (x) x.hidden = !(k === "Credit Card" || k === "Loan"); });
          const due = fieldOf("Payment Due Day"); if (due && !(row && payBill(row))) due.hidden = !(k === "Credit Card" || k === "Loan");
        };
        form.addEventListener("change", sync); sync();
        if (row && payBill(row)) form.querySelector(".sheet-body").insertAdjacentHTML("afterbegin", '<p class="hint fin-owned">Payment: ' + esc(payBill(row)["Bill ID"] + " " + payBill(row)["Name"]) + ' — change its amount, dates, autopay and Paid From on the bill.</p>');
      }
      if (t === "plans") {
        const sync = () => {
          const on = (form.querySelector('[name="Transfer On"]') || {}).checked;
          ["Transfer Amount", "Transfer Frequency", "First Transfer Date", "Transfer Account ID"].forEach(n => { const x = fieldOf(n); if (x) x.hidden = !on; });
        };
        form.addEventListener("change", sync); sync();
      }
      if (t === "loans") {
        // Payment: worked out from amount, APR and term until you type your own.
        const pay = form.querySelector('[name="Payment"]');
        let auto = pay && !pay.value;
        const calc = () => {
          const v = n => (form.querySelector('[name="' + n + '"]') || {}).value;
          const amt = Number(v("Original Amount") || v("Starting Balance")) || 0, months = Number(v("Term Months")) || 0;
          const ppy = { "Every 2 weeks": 26, "Weekly": 52 }[v("Payment Frequency")] || 12, n = Math.round(months * ppy / 12), r = (Number(v("Interest Rate")) || 0) / 100 / ppy;
          return amt > 0 && n > 0 ? Math.round((r > 0 ? amt * r / (1 - Math.pow(1 + r, -n)) : amt / n) * 100) / 100 : "";
        };
        if (pay) {
          pay.addEventListener("input", () => { auto = !pay.value; });
          form.addEventListener("input", e => { if (auto && e.target !== pay) { const c = calc(); pay.value = c === "" ? "" : c.toFixed(2); } });
        }
      }
      if (t === "bills" || t === "income") {
        // "Last weekday of the month": pick the first month instead of a day; the date becomes that
        // month's last weekday (Mon–Fri).
        const word = t === "income" ? "received" : "due";
        const start = form.querySelector('input[name="Start Date"]'), sf = start && start.closest(".field");
        let mf = null;
        if (sf && !start.disabled) {
          sf.insertAdjacentHTML("afterend", '<div class="field fin-lwd" hidden><label for="fin_lwd_month">First month ' + word + '</label><input type="month" id="fin_lwd_month">' +
            '<div class="hint">Pick the month of the first payment. It’s ' + word + ' on the last weekday (Mon–Fri) of each month, starting then.</div><div class="hint fin-lwd-day"></div></div>');
          mf = sf.nextElementSibling;
          const mi = mf.querySelector("input");
          const lastWeekday = ym => { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1); return M.isoDay(d); };
          mi.addEventListener("input", () => {
            if (!/^\d{4}-\d{2}$/.test(mi.value)) return;
            start.value = lastWeekday(mi.value);
            mf.querySelector(".fin-lwd-day").textContent = "First one: " + M.fmtDay(start.value, { year: "numeric" });
          });
        }
        // Months not paid: a tick for each month instead of typing.
        const skipIn = form.querySelector('input[name="Skip Months"]');
        if (skipIn && !skipIn.disabled) {
          skipIn.type = "hidden";
          const have = skipMonths({ "Skip Months": skipIn.value });
          skipIn.insertAdjacentHTML("afterend", '<div class="fin-months" role="group" aria-label="' + esc(t === "income" ? "Months with no payment" : "Months not paid") + '">' +
            MONTHS.map((m, i) => '<label class="fin-month"><input type="checkbox" value="' + m + '"' + (have.indexOf(i + 1) !== -1 ? " checked" : "") + '><span>' + m + '</span></label>').join("") + '</div>');
          const box = skipIn.nextElementSibling;
          box.addEventListener("change", e => {
            e.stopPropagation();
            skipIn.value = Array.from(box.querySelectorAll("input:checked")).map(x => x.value).join(", ");
            skipIn.dispatchEvent(new Event("input", { bubbles: true }));
          });
        }
        const sync = () => {
          const f = (form.querySelector('[name="Frequency"]') || {}).value;
          const sk = fieldOf("Skip Months"); if (sk) sk.hidden = f === "One-time" || f === "Annually";
          const a = fieldOf("Every N Months"); if (a) a.hidden = f !== "Every N months";
          const b = fieldOf("Second Day"); if (b) b.hidden = f !== "Twice a month";
          if (mf) {
            const lwd = f === "Last weekday of the month";
            sf.hidden = lwd; mf.hidden = !lwd;
            const mi = mf.querySelector("input");
            if (lwd && !mi.value) { mi.value = (start.value || M.isoDay(new Date())).slice(0, 7); mi.dispatchEvent(new Event("input")); }
          }
          const on = (form.querySelector('[name="Reminder"]') || {}).checked;
          ["Reminder To", "Reminder Days"].forEach(n => { const x = fieldOf(n); if (x) x.hidden = !on; });
        };
        form.addEventListener("change", sync); sync();
      }
    },
    save: async (action, payload, msg) => {
      C.busy(true);
      let res;
      try { res = await C.api(action, Object.assign({ module: "financial", reload: true }, payload)); }
      catch (err) {
        if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
        if (err.code === "FORBIDDEN") { fin.data = null; setTimeout(() => load(), 0); }
        throw err;
      } finally { C.busy(false); }
      toast((typeof msg === "function" ? msg(res) : msg) || "Saved");
      if (res && res.moduleData) fin.data = res.moduleData; else await load();
      fin.report = null;
      C.render();
      return res || true;
    },
    reload: () => load(),
    // A new default amount: update the upcoming unpaid entries too?
    confirm: async q => {
      if (q.kind === "finLimit") return limitWhy(q);
      if (q.kind !== "finAmount") return null;
      const a = await M.chooseSheet({
        title: "Update upcoming entries?",
        message: plural(q.count, "upcoming unpaid entry", "upcoming unpaid entries") + " for " + q.name + (q.count === 1 ? " is " : " are ") + "still " + money(q.from) +
          ". Change " + (q.count === 1 ? "it" : "them") + " to " + money(q.to) + " too? Paid entries never change.",
        choices: [{ value: "yes", label: "Update " + (q.count === 1 ? "it" : "them"), primary: true }, { value: "no", label: "Leave " + (q.count === 1 ? "it" : "them") }]
      });
      return a === null ? null : { updateFuture: a === "yes" };
    }
  };

  // ------------------------------------------------------------------
  // Credit limit history
  // ------------------------------------------------------------------
  const limitReasons = () => ((ctx.schema("limits") || { fields: [] }).fields.find(f => f.name === "Reason") || {}).options || [];
  // A changed limit on the account: when and why (saved to the limit history). Cancel = don't save.
  function limitWhy(q) {
    return new Promise(resolve => {
      let answered = false;
      const up = q.from === null || q.to > q.from, today = M.isoDay(new Date());
      const reasons = limitReasons().filter(r => r !== "Starting limit" && r !== "Account opened");
      const pick = q.from === null ? "" : up ? "Requested increase" : "Decreased by issuer";
      C.openSheet({
        title: "Credit limit " + (q.from === null ? "set" : up ? "increased" : "decreased"),
        submitLabel: "Save",
        body: '<p class="confirm-msg">' + esc(q.name + ": " + (q.from === null ? "" : money(q.from) + " → ") + money(q.to)) + '</p>' +
          '<div class="field"><label for="fl_date">Effective date <span class="req">*</span></label><input type="date" id="fl_date" name="date" value="' + today + '" max="' + today + '" required></div>' +
          '<div class="field"><label for="fl_reason">Reason</label><select id="fl_reason" name="reason"><option value="">Choose…</option>' +
            reasons.map(r => '<option' + (r === pick ? " selected" : "") + '>' + esc(r) + '</option>').join("") + '</select></div>' +
          '<div class="field"><label for="fl_notes">Notes</label><input type="text" id="fl_notes" name="notes" placeholder="e.g. Called and asked; approved same day"></div>' +
          '<p class="hint">Saved to this card’s credit limit history.</p>',
        onClose: () => { if (!answered) resolve(null); },
        onSubmit: async v => { answered = true; resolve({ limitChange: { date: v.date, reason: v.reason || "", notes: v.notes || "" } }); return true; }
      });
    });
  }
  // The account's limit history, newest first, with the change from the one before.
  function limitHistoryHtml(a) {
    const idNum = r => Number(String(r["Limit ID"]).replace(/\D/g, "")) || 0;
    const hist = rows("limits").filter(r => r["Account ID"] === a["Account ID"]).sort((x, y) => String(y["Date"]).slice(0, 10).localeCompare(String(x["Date"]).slice(0, 10)) || idNum(y) - idNum(x));
    const k = "l:" + a["Account ID"];
    const canAdd = can("limits", "add");
    if (!hist.length && !canAdd) return "";
    // The change from the entry before it (worked out here, not stored).
    const rowHtml = (r, i) => {
      const prev = hist[i + 1] ? Number(hist[i + 1]["Credit Limit"]) : null, now = Number(r["Credit Limit"]);
      const ch = prev === null ? "" : now > prev ? '<span class="fin-lim-up">▲ ' + esc(money(now - prev)) + '</span>' : now < prev ? '<span class="fin-lim-down">▼ ' + esc(money(prev - now)) + '</span>' : '<span class="fin-lim-same">no change</span>';
      return '<div class="fin-lim-row"' + (can("limits", "edit", r) ? ' role="button" tabindex="0" data-mod-edit="limits" data-id="' + esc(r["Limit ID"]) + '"' : "") + '>' +
        '<div class="fin-lim-top"><b>' + esc(money(now)) + '</b>' + ch + '</div>' +
        '<div class="sub">' + esc([day(r["Date"]), r["Reason"], r["Notes"]].filter(Boolean).join(" · ")) + '</div></div>';
    };
    return '<div class="fin-lim">' + (hist.length ? '<button type="button" class="fin-toggle' + (fin.open[k] ? " on" : "") + '" data-fin="toggle" data-key="' + esc(k) + '" aria-expanded="' + !!fin.open[k] + '"><span class="fin-chev">' + ICONS.next + '</span>Limit history · ' + plural(hist.length, "entry", "entries") + '</button>' : '<span class="sub">No limit history yet</span>') +
      (canAdd ? '<button type="button" class="link-btn" data-fin="add-limit" data-id="' + esc(a["Account ID"]) + '">+ Limit change</button>' : "") +
      (fin.open[k] && hist.length ? '<div class="fin-lim-list">' + hist.map(rowHtml).join("") + '</div>' : "") + '</div>';
  }

  // ------------------------------------------------------------------
  // Marking paid / received (shows at once; the server confirms)
  // ------------------------------------------------------------------
  async function mark(table, id, to) {
    const K = kindOfEntries(table);
    const e = rows(K.entries).find(x => x["Entry ID"] === id);
    if (!e) return;
    const was = { s: e["Status"], p: e["Paid Date"] };
    if (to === "paid") { e["Status"] = K.paid; e["Paid Date"] = today(); }
    else if (to === "skip") { e["Status"] = "Skipped"; e["Paid Date"] = ""; }
    else { e["Status"] = e["Due Date"] > today() ? "Scheduled" : K.open; e["Paid Date"] = ""; }
    C.render();
    try {
      const r = await C.api("financial.mark", { module: "financial", table: table, id: id, to: to, reload: true });
      if (r.moduleData) fin.data = r.moduleData;
      fin.report = null;
      toast(to === "paid" ? K.verb : to === "skip" ? "Skipped" : K.undo, false);
      C.state.homeStale = true;
      C.render();
    } catch (err) {
      e["Status"] = was.s; e["Paid Date"] = was.p; C.render();
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return C.authStop(err);
      toast(err.message, true);
    }
  }

  // One entry as a list row: tick (paid / received), name or date, amount, status.
  function entryRow(table, e, opts) {
    opts = opts || {};
    const K = kindOfEntries(table), it = itemOf(K, e);
    const done = e["Status"] === K.paid, skipped = e["Status"] === "Skipped";
    const editable = can(table, "edit", e);
    const late = unpaid(e) && e["Due Date"] < today(), isToday = unpaid(e) && e["Due Date"] === today();
    const name = opts.showName ? (it ? it["Name"] : (table === "deposits" ? "Deleted income" : "Deleted bill") + " (" + e[K.id] + ")") : day(e["Due Date"]);
    const sub = [opts.showName ? shortDay(e["Due Date"]) : "",
      done && e["Paid Date"] ? K.verb + " " + day(e["Paid Date"]) : "", skipped ? "Skipped" : "",
      unpaid(e) && it && it["Autopay"] === true ? (table === "deposits" ? "Automatic" : "Autopay") : "",
      e["Confirmation"] ? "Conf. " + e["Confirmation"] : "", e["Hockey Expense ID"] ? "On Travel Hockey" : ""].filter(Boolean).join(" · ");
    return '<div class="list-item fin-entry' + (done ? " done" : "") + (skipped ? " skipped" : "") + (late ? " late" : "") + '">' +
      (editable && !skipped ? '<button class="sh-check' + (done ? " on" : "") + '" data-fin="mark" data-table="' + table + '" data-id="' + esc(e["Entry ID"]) + '" data-to="' + (done ? "unpaid" : "paid") + '" aria-pressed="' + done + '" aria-label="' + esc((done ? K.undo + ": " : "Mark " + K.paid.toLowerCase() + ": ") + (it ? it["Name"] : "") + " " + day(e["Due Date"])) + '">' + (done ? IC.check : "") + '</button>'
        : '<span class="sh-check off' + (done ? " on" : "") + '" aria-hidden="true">' + (done ? IC.check : "") + '</span>') +
      '<div class="body" role="button" tabindex="0" data-mod-edit="' + table + '" data-id="' + esc(e["Entry ID"]) + '"><div class="title">' + esc(name) + (e["Statement"] ? ' <span class="fin-fileicon" title="Statement attached">' + IC.file + '</span>' : "") + '</div>' +
        (sub ? '<div class="sub">' + esc(sub) + '</div>' : "") + '</div>' +
      (late ? '<span class="pill vh-over">Overdue</span>' : isToday ? '<span class="pill vh-soon">Today</span>' : "") +
      '<div class="vh-cost">' + esc(money(e["Amount"])) + '</div></div>';
  }

  // ------------------------------------------------------------------
  // Screens
  // ------------------------------------------------------------------
  const tile = (href, icon, label, info) => '<a class="home-link" href="' + href + '"><span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
    (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';

  // The month a payment counts in: income marked "Counts toward next month" moves a payment in the
  // last N days of a month (admin setting) to the next month.
  function countMonth(e, K) {
    const d = String(e["Due Date"]).slice(0, 10), it = K === KINDS.income ? byId("income", e["Income ID"]) : null;
    if (!it || it["Next Month"] !== true || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return d.slice(0, 7);
    const y = +d.slice(0, 4), m = +d.slice(5, 7), n = Number(D().nextMonthDays) || 7;
    if (+d.slice(8, 10) <= new Date(y, m, 0).getDate() - n) return d.slice(0, 7);
    return m === 12 ? (y + 1) + "-01" : y + "-" + String(m + 1).padStart(2, "0");
  }
  function monthTotals(ym) {
    const sum = (list, K) => list.filter(e => countMonth(e, K) === ym && e["Status"] !== "Skipped").reduce((s, e) => s + (Number(e["Amount"]) || 0), 0);
    return { income: sum(rows("deposits"), KINDS.income), bills: sum(rows("entries"), KINDS.bills) };
  }

  // ------------------------------------------------------------------
  // Number lookup (admins + people switched on): matched here on the device by the last 4 digits.
  // What's typed is never sent, saved or logged; results show the stored last 4, not the typed digits.
  // ------------------------------------------------------------------
  const lookupOn = () => Array.isArray(D().lookup);
  function cardNetwork(d) {
    if (d.length < 13) return "";
    if (/^4/.test(d)) return "Visa";
    if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(d)) return "Mastercard";
    if (/^3[47]/.test(d)) return "American Express";
    if (/^(6011|65|64[4-9])/.test(d)) return "Discover";
    return "";
  }
  function luhnOk(d) {
    let sum = 0, alt = false;
    for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } sum += n; alt = !alt; }
    return sum % 10 === 0;
  }
  const netKey = n => String(n || "").toLowerCase().replace(/american express/, "amex").replace(/[^a-z]/g, "");
  // Matches as you type. Digits: a card's / account's last 4 containing them (first keystrokes), or a
  // longer typed number ending in them (a full number). An account's suffix (1234 S:00) doesn't get in the
  // way: 1234 finds it. Typing letters too (S:00) narrows by the whole saved text.
  const lkNorm = v => String(v || "").toLowerCase().replace(/[\s•.\-]/g, "");
  function lookupResults(raw) {
    const q = String(raw || "").trim(), d = /^[\d\s\-.]+$/.test(q) ? q.replace(/\D/g, "") : "";
    if (!q) return '<p class="hint fin-lk-note">Start typing a card or account number — matches show as you type. It stays on this device: it isn’t sent, saved or logged.</p>';
    const net = cardNetwork(d);
    const hits = [];
    D().lookup.forEach(x => {
      const base = (/\d+/.exec(String(x.last4)) || [""])[0];
      let rank = -1;
      if (d) {
        if (base && (d === base || (d.length > base.length && d.endsWith(base)))) rank = 0;
        else if (base.indexOf(d) !== -1) rank = 1;
      } else if (lkNorm(x.last4).indexOf(lkNorm(q)) !== -1) rank = 0;
      if (rank >= 0) hits.push(Object.assign({ rank: rank, off: !!(net && x.kind === "Card" && x.network && netKey(x.network) !== netKey(net)) }, x));
    });
    hits.sort((a, b) => (a.rank - b.rank) || (a.off - b.off) || ((b.active !== false) - (a.active !== false)) || (a.kind === "Card" ? -1 : 1) || String(a.last4).localeCompare(String(b.last4)));
    const warn = net && d.length >= 13 && !luhnOk(d) ? '<p class="hint fin-lk-warn">That doesn’t look like a valid card number (check digit) — a digit may be mistyped. Matching on the last 4 anyway.</p>' : "";
    if (!hits.length) return warn + '<div class="card"><div class="empty">No card or account on file matches.</div></div>';
    const exact = hits.filter(x => x.rank === 0).length;
    return warn + '<div class="card list fin-lk-list">' + hits.map(x => '<div class="list-item' + (x.off || x.active === false || x.status === "Closed" ? " dim" : "") + '"><span class="thumb">' + (x.kind === "Card" ? IC.account : IC.loan) + '</span><div class="body">' +
      '<div class="title">' + esc(x.institution || "(no institution)") + '</div>' +
      '<div class="sub">' + esc([x.kind === "Card" ? [x.network, x.type, "card"].filter(Boolean).join(" ") : (x.type || "Account"), x.account].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="sub fin-lk-who">' + esc(x.people.join(", ") || "No person set") + (x.status && x.status !== "Active" ? " · " + esc(x.status) : x.active === false ? " · turned off" : "") + '</div>' +
      (x.off ? '<div class="sub fin-lk-warn">Typed number looks like ' + esc(net) + '; this card is ' + esc(x.network) + '.</div>' : "") + '</div>' +
      '<div class="fin-lk-last4">••' + esc(x.last4) + '</div></div>').join("") + '</div>' +
      (exact > 1 ? '<p class="hint">' + esc(exact + " match — confirm by institution, person and suffix.") + '</p>' : "");
  }
  const lookupBox = big => (fin.lkHash !== location.hash ? (fin.lk = "") : "") + '<div class="fin-lookup' + (big ? " big" : "") + '"><div class="fin-lk-field">' + IC.search +
    '<input type="text" inputmode="numeric" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore data-fin-lookup aria-label="Card or account number" placeholder="Look up a card or account number" value="' + esc(fin.lk || "") + '">' +
    '<button type="button" class="icon-btn" data-fin="lk-clear" aria-label="Clear"' + (fin.lk ? "" : " hidden") + '>' + ICONS.close + '</button></div>' +
    '<div class="fin-lk-out">' + (big || fin.lk ? lookupResults(fin.lk || "") : "") + '</div></div>';
  // What's typed is kept in memory only while on this screen (so a refresh doesn't wipe it); leaving clears it.
  function viewLookup() {
    if (!lookupOn()) return { title: "Number lookup", back: true, html: '<div class="card"><div class="empty">Number lookup isn’t switched on for you. Ask Chris.</div></div>' };
    return { title: "Number lookup", back: true, html: lookupBox(true) };
  }

  function viewHome() {
    const t = today(), days = fin.days || D().days, until = addDays(t, days);
    // This month or next month (the switch on the month card).
    const cur = t.slice(0, 7), nxt = (+cur.slice(5, 7) === 12 ? (+cur.slice(0, 4) + 1) + "-01" : cur.slice(0, 5) + String(+cur.slice(5, 7) + 1).padStart(2, "0"));
    const isNext = fin.monthView === 1, ym = isNext ? nxt : cur, tot = monthTotals(ym);
    const stats = [];
    if (see("income")) stats.push(["Income", money(tot.income)]);
    if (see("bills")) {
      // Bills split three ways: paid in the month, still to come in the month, and overdue (any month, as of today).
      const bl = rows("entries").filter(e => e["Status"] !== "Skipped");
      const amt = list => list.reduce((x, e) => x + (Number(e["Amount"]) || 0), 0);
      const inMonth = bl.filter(e => String(e["Due Date"]).slice(0, 7) === ym);
      const overdue = amt(bl.filter(e => unpaid(e) && e["Due Date"] < t));
      stats.push(["Paid bills", money(amt(inMonth.filter(e => e["Status"] === KINDS.bills.paid)))]);
      stats.push(["Upcoming bills", money(amt(inMonth.filter(e => unpaid(e) && e["Due Date"] >= t)))]);
      stats.push(["Overdue bills", money(overdue), overdue > 0 ? "neg" : ""]);
    }
    if (see("income") && see("bills")) stats.push(["Left", money(tot.income - tot.bills), tot.income - tot.bills < 0 ? "neg" : ""]);
    const mswitch = '<div class="fin-mswitch" role="group" aria-label="Month">' +
      [[0, "This month", cur], [1, "Next month", nxt]].map(x => '<button type="button" class="' + ((fin.monthView || 0) === x[0] ? "on" : "") + '" data-fin="mview" data-v="' + x[0] + '" aria-pressed="' + ((fin.monthView || 0) === x[0]) + '">' + esc(x[1]) + ' <span>' + esc(monthName(x[2]).slice(0, 3)) + '</span></button>').join("") + '</div>';
    const hero = stats.length ? '<div class="card hero fin-hero"><div class="fin-mtop"><div class="meta">' + esc(monthName(ym)) + '</div>' + mswitch + '</div><div class="fin-stats">' +
      stats.map(s => '<div class="fin-stat ' + (s[2] || "") + '"><span>' + esc(s[0]) + '</span><b>' + esc(s[1]) + '</b></div>').join("") + '</div>' +
      (isNext && see("bills") ? '<div class="hint fin-mnote">Overdue is as of today.</div>' : "") + '</div>' : "";
    const choices = [3, 7, 14, 30, 60, 90];
    if (choices.indexOf(days) === -1) choices.push(days);
    const win = '<div class="fin-window"><label for="fin_days">Show the next</label><select id="fin_days" data-fin="days">' +
      choices.sort((a, b) => a - b).map(n => '<option value="' + n + '"' + (n === days ? " selected" : "") + '>' + plural(n, "day") + (n === D().days ? " (my default)" : "") + '</option>').join("") + '</select>' +
      (days !== D().days ? '<button class="link-btn" data-fin="default-days">Make this my default</button>' : "") + '</div>';
    const due = (table) => {
      const K = kindOfEntries(table);
      // Unpaid entries of a bill or income that's gone aren't due any more.
      return rows(K.entries).filter(e => unpaid(e) && e["Due Date"] <= until && itemOf(K, e)).sort((a, b) => String(a["Due Date"]).localeCompare(String(b["Due Date"])) || String((itemOf(K, a) || {})["Name"]).localeCompare(String((itemOf(K, b) || {})["Name"])));
    };
    let body = "";
    if (see("bills")) {
      const list = due("entries");
      const total = list.reduce((s, e) => s + (Number(e["Amount"]) || 0), 0);
      body += section("Bills due", '<div class="card list">' + (list.map(e => entryRow("entries", e, { showName: true })).join("") ||
        '<div class="empty">Nothing due in the next ' + plural(days, "day") + '.</div>') + '</div>', list.length ? '<span class="fin-sum">' + esc(money(total)) + '</span>' : "");
    }
    if (see("income")) {
      const list = due("deposits");
      body += section("Income coming in", '<div class="card list">' + (list.map(e => entryRow("deposits", e, { showName: true })).join("") ||
        '<div class="empty">Nothing expected in the next ' + plural(days, "day") + '.</div>') + '</div>');
    }
    const n = (t2) => rows(t2).length;
    const tiles = [
      see("bills") ? tile("#/financial/bills", IC.bill, "Bills", plural(rows("bills").filter(b => !ended(b)).length, "bill")) : "",
      see("income") ? tile("#/financial/income", IC.income, "Income", plural(rows("income").filter(b => !ended(b)).length, "source")) : "",
      see("loans") ? tile("#/financial/loans", IC.loan, "Loans", plural(n("loans"), "loan")) : "",
      see("accounts") ? tile("#/financial/accounts", IC.account, "Accounts", plural(n("accounts"), "account")) : "",
      see("plans") ? tile("#/financial/plans", IC.plan, "Plan / Save For", plural(rows("plans").filter(p => p["Status"] === "Active").length, "goal")) : "",
      see("reports") ? tile("#/financial/report", IC.report, "Reports", "Month by month") : ""
    ].join("");
    const lists = can("lists", "add", null, { "List": "Category" }) ? section("Lists & settings", '<div class="card list"><a class="list-item" href="#/financial/lists"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">Dropdown lists</div><div class="sub">Groups, categories, people</div></div><span class="thumb">' + ICONS.next + '</span></a></div>') : "";
    const next = see("bills") || see("income") ? '<div class="fin-next">' + win + body + '</div>' : "";
    const html = (lookupOn() ? lookupBox(false) : "") + hero + next + (tiles ? '<div class="home-grid fin-tiles">' + tiles + '</div>' : "") + lists +
      (C.isAdmin() ? '<p class="hint"><a href="#/financial/deleted">Deleted items</a></p>' : "");
    return { title: "Financial", back: true, html: html };
  }

  // Bills or income, grouped.
  function viewItems(K) {
    const all = rows(K.items);
    const itemRow = it => {
      const nx = nextOpen(K, it[K.id]);
      const sub = [money(it["Amount"]), freqText(it), ended(it) ? "Ended " + day(it["End Date"]) : nx ? "Next " + shortDay(nx["Due Date"]) : ""].filter(Boolean).join(" · ");
      return '<a class="list-item' + (ended(it) ? " dim" : "") + '" href="#/financial/' + K.path + '/' + encodeURIComponent(it[K.id]) + '"><div class="body"><div class="title">' + esc(it["Name"]) + '</div>' +
        '<div class="sub">' + esc(sub) + '</div></div>' +
        (it["Autopay"] === true ? '<span class="pill">' + (K === KINDS.income ? "Auto" : "Autopay") + '</span>' : "") +
        (it["Reminder"] === true ? '<span class="pill">Reminder</span>' : "") + '<span class="thumb">' + ICONS.next + '</span></a>';
    };
    const paidLink = K === KINDS.bills && can("entries", "edit") ? '<a class="btn" href="#/financial/paid">Update paid amounts</a>' : "";
    const add = can(K.items, "add") || paidLink ? '<div class="actions" style="margin:0 0 8px">' + (can(K.items, "add") ? '<button class="btn primary" data-mod-add="' + K.items + '">' + ICONS.plus + 'Add ' + K.one + '</button>' : "") + paidLink + '</div>' : "";
    // Sort / group: Group (bills), Category, Paid from / Deposited to, Amount, Next date, Name.
    const nextOf = it => { const nx = nextOpen(K, it[K.id]); return nx ? String(nx["Due Date"]).slice(0, 10) : ""; };
    const acctName = it => { const a = byId("accounts", it["Account ID"]); return a ? a["Nickname"] : ""; };
    const opts = (K === KINDS.bills ? [{ k: "group", label: "Group", group: b => b["Group"] || "Expenses", groupOrder: listVals("Group") }, { k: "category", label: "Category", group: b => b["Category"] }] : [])
      .concat([{ k: "account", label: K === KINDS.bills ? "Paid from" : "Deposited to", group: acctName },
        { k: "amount", label: "Amount", value: it => Number(it["Amount"]) || 0, dir: "desc" },
        { k: "monthly", label: "Monthly cost", value: it => ended(it) ? 0 : (Number(it["Amount"]) || 0) * perMonth(it), dir: "desc" },
        { k: "next", label: K === KINDS.bills ? "Next due" : "Next received", value: nextOf },
        { k: "name", label: "Name", value: it => it["Name"] }]);
    let html = add + M.sortList({
      key: "financial:" + K.items, rows: all, rowHtml: itemRow, options: opts, def: K === KINDS.bills ? "group" : "name",
      tie: it => it["Name"], first: (a, b) => ended(a) - ended(b), noun: K.one,
      subtotal: rs => money(rs.filter(b => !ended(b)).reduce((x, b) => x + (Number(b["Amount"]) || 0) * perMonth(b), 0)) + " / mo",
      empty: K === KINDS.bills ? "No bills yet." : "No income sources yet."
    });
    html += '<p class="hint">Entries are made 3 months ahead (and the next one for anything billed less often). Each one turns ' +
      (K === KINDS.bills ? "Due on its date, or Paid if it's on autopay" : "Expected on its date, or Received if it comes in automatically") + '.</p>';
    return { title: K.title, back: true, html: html };
  }
  function perMonth(it) { return perMonthBase(it) * (12 - skipMonths(it).length) / 12; }
  function perMonthBase(it) {
    switch (it["Frequency"]) {
      case "Weekly": return 52 / 12; case "Every 2 weeks": return 26 / 12; case "Twice a month": return 2; case "Monthly": return 1; case "Last weekday of the month": return 1;
      case "Every 2 months": return 1 / 2; case "Quarterly": return 1 / 3; case "Every 6 months": return 1 / 6; case "Annually": return 1 / 12;
      case "Every N months": return 1 / (Number(it["Every N Months"]) || 1);
    }
    return 0;
  }

  const kv = pairs => { const p = pairs.filter(x => x[1] !== "" && x[1] !== undefined && x[1] !== null); return p.length ? '<div class="card kv">' + p.map(x => '<div class="k">' + esc(x[0]) + '</div><div>' + (x[2] ? x[1] : esc(x[1])) + '</div>').join("") + '</div>' : ""; };
  const link = (href, text) => '<a href="' + href + '">' + esc(text) + '</a>';

  function viewItem(K, id) {
    const it = byId(K.items, id);
    if (!it) return { title: K.title, back: true, html: '<div class="card"><div class="empty">That ' + K.one + ' isn’t here any more.</div></div>' };
    const es = entriesOf(K, id);
    const open = es.filter(unpaid).sort((a, b) => String(a["Due Date"]).localeCompare(String(b["Due Date"])));
    const past = es.filter(e => !unpaid(e)).sort((a, b) => String(b["Due Date"]).localeCompare(String(a["Due Date"])));
    const shown = fin.allHistory[id] ? past : past.slice(0, 12);
    const acct = it["Account ID"] ? byId("accounts", it["Account ID"]) : null;
    const loan = it["Loan ID"] ? byId("loans", it["Loan ID"]) : null;
    const plan = it["Plan ID"] ? byId("plans", it["Plan ID"]) : null;
    const owner = K === KINDS.bills ? ownedBy(it) : "";
    const ownerLink = it["Loan ID"] ? "#/financial/loan/" + encodeURIComponent(it["Loan ID"]) : (rows("plans").find(x => x["Bill ID"] === id) ? "#/financial/plan/" + encodeURIComponent(rows("plans").find(x => x["Bill ID"] === id)["Plan ID"]) : "");
    const card = it["Card ID"] ? byId("cards", it["Card ID"]) : null;
    const hero = '<div class="card hero"><h2>' + esc(it["Name"]) + '</h2><div class="meta">' + esc([it[K.id], it["Group"], it["Category"]].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="fin-amount">' + esc(money(it["Amount"])) + ' <span>' + esc(freqText(it)) + '</span></div>' +
      (owner ? '<p class="hint fin-owned">' + esc(owner) + ' <a href="' + ownerLink + '">Open</a></p>' : "") +
      (can(K.items, "edit", it) ? '<div class="actions"><button class="btn" data-mod-edit="' + K.items + '" data-id="' + esc(id) + '">Edit</button>' +
        (can(K.entries, "add") ? '<button class="btn" data-fin="add-entry" data-kind="' + (K === KINDS.bills ? "bills" : "income") + '" data-id="' + esc(id) + '">' + ICONS.plus + 'One-off entry</button>' : "") + '</div>' : "") + '</div>';
    const details = kv([
      [K === KINDS.bills ? "Autopay" : "Automatic", it["Autopay"] === true ? "Yes" : "No"],
      ["Paid by", it["Paid By"]],
      [K === KINDS.bills ? "Paid from" : "Deposited to", acct ? acct["Nickname"] : ""],
      ["Card", card ? cardLabel(card) : ""],
      ["Loan", loan ? link("#/financial/loan/" + encodeURIComponent(loan["Loan ID"]), loan["Name"]) : "", true],
      ["Saving toward", plan ? link("#/financial/plan/" + encodeURIComponent(plan["Plan ID"]), plan["Goal"]) : "", true],
      ["Reminder", it["Reminder"] === true ? "Task to " + String(it["Reminder To"] || "USR-1").split(",").filter(Boolean).map(id => M.userName(ctx, id)).join(", ") + ", " + plural(Number(it["Reminder Days"] === "" ? 3 : it["Reminder Days"]), "day") + " before" : ""],
      ["First due", day(it["Start Date"])], ["Last due", day(it["End Date"])], ["Notes", it["Notes"]]
    ]);
    const table = K.entries;
    const html = hero + details +
      section("Upcoming", '<div class="card list">' + (open.map(e => entryRow(table, e)).join("") || '<div class="empty">Nothing upcoming.</div>') + '</div>') +
      section("History", '<div class="card list">' + (shown.map(e => entryRow(table, e)).join("") || '<div class="empty">Nothing ' + K.paid.toLowerCase() + ' yet.</div>') + '</div>' +
        (past.length > shown.length ? '<button class="link-btn" data-fin="all-history" data-id="' + esc(id) + '">Show all ' + past.length + '</button>' : ""));
    return { title: it["Name"], back: true, html: html };
  }

  function viewLoans() {
    const st = l => D().loanStatus[l["Loan ID"]] || {};
    const loanRow = l => {
      const s = st(l);
      return '<a class="list-item fin-loanrow" href="#/financial/loan/' + encodeURIComponent(l["Loan ID"]) + '"><div class="body"><div class="title">' + esc(l["Name"]) + ' <span class="fin-right">' + esc(money(s.remaining)) + '</span></div>' +
        bar(s.progress) + '<div class="sub">' + esc([instName(l["Institution ID"]), payoffText(s, l), s.monthly ? money(s.monthly) + " / mo" : ""].filter(Boolean).join(" · ")) + '</div></div></a>';
    };
    const html = (can("loans", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-mod-add="loans">' + ICONS.plus + 'Add loan</button></div>' : "") +
      M.sortList({ key: "financial:loans", rows: rows("loans"), rowHtml: loanRow, def: "name", tie: l => l["Name"], noun: "loan",
        first: (a, b) => (st(a).basis === "done") - (st(b).basis === "done"),
        options: [{ k: "name", label: "Name", value: l => l["Name"] }, { k: "remaining", label: "Balance left", value: l => Number(st(l).remaining) || 0, dir: "desc" },
          { k: "payment", label: "Monthly payment", value: l => Number(st(l).monthly) || 0, dir: "desc" }, { k: "rate", label: "Interest rate", value: l => Number(l["Interest Rate"]) || 0, dir: "desc" },
          { k: "progress", label: "Paid off %", value: l => Number(st(l).progress) || 0, dir: "desc" }, { k: "lender", label: "Lender", group: l => instName(l["Institution ID"]) }],
        subtotal: rs => money(rs.reduce((x, l) => x + (Number(st(l).remaining) || 0), 0)) + " left · " + money(rs.reduce((x, l) => x + (Number(st(l).monthly) || 0), 0)) + " / mo",
        empty: "No loans yet." });
    return { title: "Loans", back: true, html: html };
  }

  function viewLoan(id) {
    const l = byId("loans", id);
    if (!l) return { title: "Loan", back: true, html: '<div class="card"><div class="empty">That loan isn’t here any more.</div></div>' };
    const s = D().loanStatus[id] || {};
    const veh = l["Vehicle ID"] ? byId("vehicles", l["Vehicle ID"]) : null;
    const acct = l["Account ID"] ? byId("accounts", l["Account ID"]) : null;
    const bills = (s.bills || []).map(b => byId("bills", b)).filter(Boolean);
    const from = s.from || l["Balance Date"] || "";
    const billIds = {}; rows("bills").filter(b => b["Loan ID"] === id).forEach(b => billIds[b["Bill ID"]] = true);
    const pays = rows("entries").filter(e => billIds[e["Bill ID"]] && e["Status"] === "Paid" && (e["Paid Date"] || e["Due Date"]) >= from)
      .map(e => ({ date: e["Paid Date"] || e["Due Date"], html: entryRow("entries", e, { showName: true }) }))
      .concat(rows("loanpays").filter(p => p["Loan ID"] === id).map(p => ({ date: p["Date"], html:
        '<div class="list-item" role="button" tabindex="0" data-mod-edit="loanpays" data-id="' + esc(p["Loan Payment ID"]) + '"><span class="thumb">' + IC.loan + '</span><div class="body"><div class="title">' + esc(p["Kind"]) + '</div><div class="sub">' + esc([day(p["Date"]), p["Notes"]].filter(Boolean).join(" · ")) + '</div></div><div class="vh-cost">' + esc(money(p["Amount"])) + '</div></div>' })))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const html = '<div class="card hero"><h2>' + esc(l["Name"]) + '</h2><div class="meta">' + esc([l["Loan ID"], instName(l["Institution ID"])].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="fin-amount">' + esc(money(s.remaining)) + ' <span>left</span></div>' + bar(s.progress) +
      '<div class="meta">' + esc("Paid down " + money(s.paid) + " of " + money(s.start) + (from ? " since " + day(from) : "") + (s.interest ? " · interest paid " + money(s.interest) : "")) + '</div>' +
      '<div class="meta"><b>' + esc(payoffText(s, l)) + '</b></div>' +
      '<div class="actions">' + (can("loans", "edit", l) ? '<button class="btn" data-mod-edit="loans" data-id="' + esc(id) + '">Edit</button>' : "") +
        (can("loanpays", "add") ? '<button class="btn" data-fin="add-loanpay" data-id="' + esc(id) + '">' + ICONS.plus + 'Extra payment / adjustment</button>' : "") + '</div></div>' +
      kv([["Payment", l["Payment"] !== "" ? money(l["Payment"]) + " · " + (l["Payment Frequency"] || "Monthly") + (l["Autopay"] === true ? " · autopay" : "") : ""],
        ["First payment", day(l["First Payment Date"])], ["Original amount", l["Original Amount"] !== "" ? money(l["Original Amount"]) : ""],
        ["Loan start", day(l["Start Date"])], ["Term", l["Term Months"] ? plural(Number(l["Term Months"]), "month") : ""],
        ["Current balance", l["Starting Balance"] !== "" ? money(l["Starting Balance"]) + " as of " + day(l["Balance Date"]) : ""],
        ["Monthly payment", s.monthly ? money(s.monthly) : ""], ["Interest rate", l["Interest Rate"] !== "" ? l["Interest Rate"] + "% APR" : ""],
        ["Vehicle", veh ? link("#/vehicles/v/" + encodeURIComponent(veh["Vehicle ID"]), veh["Name"]) : "", true],
        ["Account", acct ? acct["Nickname"] : ""], ["Paid off", day(l["Paid Off Date"])], ["Notes", l["Notes"]]]) +
      section("Payment bills", '<div class="card list">' + (bills.map(b => '<a class="list-item" href="#/financial/bill/' + encodeURIComponent(b["Bill ID"]) + '"><div class="body"><div class="title">' + esc(b["Name"]) + '</div><div class="sub">' + esc(money(b["Amount"]) + " · " + freqText(b)) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") ||
        '<div class="empty">No payment bill yet. Edit the loan and add the payment and first payment date: its bill is made for you.</div>') + '</div>') +
      section("Payments", '<div class="card list">' + (pays.map(p => p.html).join("") || '<div class="empty">No payments since ' + esc(day(from)) + '.</div>') + '</div>');
    return { title: l["Name"], back: true, html: html };
  }

  // ------------------------------------------------------------------
  // Promotional purchases
  // ------------------------------------------------------------------
  const promoSt = id => (D().promoStatus || {})[id] || {};
  const promoPillCls = st => ({ "Active": "", "Paid off": "ok", "Expired": "late", "Closed": "" }[st] || "");
  const promoPill = st => '<span class="pill fin-promo-pill ' + promoPillCls(st) + '">' + esc(st || "Active") + '</span>';
  // One line under a promo: what's left, the end date, and the monthly amount to finish a month early.
  function promoSub(p) {
    const s = promoSt(p["Promo ID"]);
    return [p["Promo Type"], s.status === "Active" && s.daysLeft !== null ? "ends " + day(p["Promo End Date"]) + " (" + plural(s.daysLeft, "day") + ")" : s.status === "Expired" ? "ended " + day(p["Promo End Date"]) : "",
      s.monthly ? "pay " + money(s.monthly) + "/mo" : ""].filter(Boolean).join(" · ");
  }
  const promoOpen = p => { const st = promoSt(p["Promo ID"]).status; return st === "Active" || st === "Expired"; };
  function promoRow(p, showCard) {
    const s = promoSt(p["Promo ID"]), a = byId("accounts", p["Account ID"]);
    return '<a class="list-item fin-promo-row' + (promoOpen(p) ? "" : " dim") + '" href="#/financial/promo/' + encodeURIComponent(p["Promo ID"]) + '"><div class="body">' +
      '<div class="title">' + esc(p["Description"]) + (showCard && a ? ' <span class="fin-promo-card">· ' + esc(a["Nickname"]) + '</span>' : "") + '</div>' +
      '<div class="sub' + (s.status === "Expired" || (s.daysLeft !== null && s.daysLeft <= 30 && s.status === "Active") ? " fin-stale" : "") + '">' + esc(promoSub(p)) + '</div></div>' +
      '<div class="fin-promo-amt"><b>' + esc(money(s.remaining)) + '</b>' + promoPill(s.status) + '</div></a>';
  }
  // An account's promos (open ones first), with + Promo.
  function promosHtml(a) {
    const list = rows("promos").filter(p => p["Account ID"] === a["Account ID"]).sort((x, y) => (promoOpen(y) - promoOpen(x)) || String(x["Promo End Date"]).localeCompare(String(y["Promo End Date"])));
    const canAdd = can("promos", "add");
    if (!list.length && !canAdd) return "";
    const k = "p:" + a["Account ID"], open = list.filter(promoOpen);
    return '<div class="fin-lim">' + (list.length ? '<button type="button" class="fin-toggle' + (fin.open[k] ? " on" : "") + '" data-fin="toggle" data-key="' + esc(k) + '" aria-expanded="' + !!fin.open[k] + '"><span class="fin-chev">' + ICONS.next + '</span>Promotions · ' +
        (open.length ? esc(money(open.reduce((x, p) => x + (promoSt(p["Promo ID"]).remaining || 0), 0))) + " left" : plural(list.length, "past promo")) + '</button>' : '<span class="sub">No promotions</span>') +
      (canAdd ? '<button type="button" class="link-btn" data-fin="add-promo" data-id="' + esc(a["Account ID"]) + '">+ Promo</button>' : "") +
      (fin.open[k] && list.length ? '<div class="fin-lim-list list">' + list.map(p => promoRow(p, false)).join("") + '</div>' : "") + '</div>';
  }
  function viewPromo(id) {
    const p = byId("promos", id);
    if (!p) return { title: "Promotion", back: true, html: '<div class="card"><div class="empty">That promotion isn’t here any more.</div></div>' };
    const s = promoSt(id), a = byId("accounts", p["Account ID"]);
    const pays = rows("promopays").filter(x => x["Promo ID"] === id).sort((x, y) => String(y["Date"]).localeCompare(String(x["Date"])));
    const plan = s.status === "Active" && s.monthly ? "Pay " + money(s.monthly) + " a month to pay it off by " + day(s.target) + " (" + plural(s.months, "payment") + "), a month before the promo ends."
      : s.status === "Expired" ? "The promo ended " + day(p["Promo End Date"]) + " with " + money(s.remaining) + " left." : s.status === "Paid off" ? "Paid off." : "";
    const warn = s.backInterest && promoOpen(p) ? '<div class="notice fin-promo-warn">Deferred interest: if any of it is left after ' + esc(day(p["Promo End Date"])) + ', about <b>' + esc(money(s.backInterest)) + '</b> of interest back to ' + esc(day(p["Purchase Date"])) + ' would be charged.</div>' : "";
    const html = '<div class="card hero"><h2>' + esc(p["Description"]) + ' ' + promoPill(s.status) + '</h2><div class="meta">' + esc([p["Promo ID"], a ? a["Nickname"] : "", p["Promo Type"]].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="fin-amount">' + esc(money(s.remaining)) + ' <span>left</span></div>' + bar(s.progress) +
      '<div class="meta">' + esc("Paid " + money(s.paid) + " of " + money(p["Original Amount"]) + (p["Balance"] !== "" && p["Balance"] !== undefined && p["Balance Date"] ? " · balance " + money(p["Balance"]) + " as of " + day(p["Balance Date"]) : "")) + '</div>' +
      (plan ? '<div class="meta"><b>' + esc(plan) + '</b></div>' : "") + warn + (a ? promoBillHtml(a).replace('class="sub', 'class="meta') : "") +
      '<div class="actions">' + (can("promopays", "add") && promoOpen(p) ? '<button class="btn primary" data-fin="add-promopay" data-id="' + esc(id) + '">' + ICONS.plus + 'Log payment</button>' : "") +
        (can("promos", "edit", p) ? '<button class="btn" data-fin="promo-balance" data-id="' + esc(id) + '">Update balance</button><button class="btn" data-mod-edit="promos" data-id="' + esc(id) + '">Edit</button>' : "") + '</div></div>' +
      kv([["Account", a ? a["Nickname"] : ""], ["Merchant", p["Merchant"]], ["Purchase date", day(p["Purchase Date"])], ["Original amount", money(p["Original Amount"])],
        ["Promo APR", p["Promo APR"] !== "" && p["Promo APR"] !== undefined ? p["Promo APR"] + "%" : ""], ["Promo ends", day(p["Promo End Date"]) + (s.status === "Active" && s.daysLeft !== null ? " (" + plural(s.daysLeft, "day") + ")" : "")],
        ["APR after", p["Regular APR"] !== "" && p["Regular APR"] !== undefined ? p["Regular APR"] + "%" : ""], ["Fee", s.fee ? money(s.fee) + " (" + p["Fee Percent"] + "%)" : ""],
        ["Status", p["Status"] && p["Status"] !== "Auto" ? s.status + " (set by hand)" : s.status], ["Notes", p["Notes"]]]) +
      section("Payments", '<div class="card list">' + (pays.map(x => '<div class="list-item" role="button" tabindex="0" data-mod-edit="promopays" data-id="' + esc(x["Promo Payment ID"]) + '"><div class="body"><div class="title">' + esc(day(x["Date"])) + '</div>' +
        (x["Notes"] ? '<div class="sub">' + esc(x["Notes"]) + '</div>' : "") + '</div><div class="vh-cost">' + esc(money(x["Amount"])) + '</div></div>').join("") || '<div class="empty">No payments logged yet.</div>') + '</div>');
    return { title: "Promotion", back: true, html: html };
  }

  // Credit use above this shows a warning (it can lower credit scores).
  const UTIL_WARN = 30;
  // Accounts screen view choices (remembered on this device): whose accounts, hide $0 balances, sort.
  const acctHasBal = a => a["Balance"] !== "" && a["Balance"] !== undefined && a["Balance"] !== null;
  const acctShown = a => {
    const v = fin.acctView;
    if (v.who && String(a["Owners"] || "").split(",").map(x => x.trim()).indexOf(v.who) === -1) return false;
    if (v.hideZero && acctHasBal(a) && Math.abs(Number(a["Balance"]) || 0) < 0.005) return false;
    return true;
  };
  const ownersLabel = a => String(a["Owners"] || "").split(",").map(x => x.trim()).filter(Boolean).map(id => String(M.userName(ctx, id)).split(" ")[0]).join(" & ") || "No owner";
  function acctViewBar() {
    const v = fin.acctView, owners = {};
    rows("accounts").forEach(a => String(a["Owners"] || "").split(",").map(x => x.trim()).filter(Boolean).forEach(id => owners[id] = true));
    const who = Object.keys(owners).sort((a, b) => String(M.userName(ctx, a)).localeCompare(String(M.userName(ctx, b))));
    return '<div class="fin-view-bar">' +
      '<label><span>Whose</span><select data-fin-view="who"><option value="">Everyone</option>' + who.map(id => '<option value="' + esc(id) + '"' + (v.who === id ? " selected" : "") + '>' + esc(M.userName(ctx, id)) + '</option>').join("") + '</select></label>' +
      '<label><span>Sort</span><select data-fin-view="sort">' + [["name", "Name"], ["high", "Balance: high to low"], ["low", "Balance: low to high"]].map(o => '<option value="' + o[0] + '"' + (v.sort === o[0] ? " selected" : "") + '>' + o[1] + '</option>').join("") + '</select></label>' +
      '<label class="check"><input type="checkbox" data-fin-view="hideZero"' + (v.hideZero ? " checked" : "") + '> Hide $0 balances</label></div>';
  }

  // ------------------------------------------------------------------
  // Balance history, quick update, promo payoff vs the payment bill
  // ------------------------------------------------------------------
  // What the account's open promos need each month, and whether its payment bill covers it.
  function promoNeed(a) {
    const list = rows("promos").filter(p => p["Account ID"] === a["Account ID"] && promoSt(p["Promo ID"]).status === "Active" && promoSt(p["Promo ID"]).monthly > 0);
    return { list: list, total: list.reduce((x, p) => x + promoSt(p["Promo ID"]).monthly, 0) };
  }
  function promoBillHtml(a) {
    const need = promoNeed(a);
    if (!need.total) return "";
    const pb = payBill(a), pay = pb && Number(pb["Amount"]) > 0 ? Number(pb["Amount"]) : 0;
    const short = pay && pay + 0.005 < need.total;
    return '<div class="sub' + (short ? " fin-util-warn" : "") + '">' + esc("Promos need " + money(need.total) + "/mo" + (pay ? (short ? " — the " + money(pay) + " payment bill is " + money(need.total - pay) + " short" : " — the " + money(pay) + " payment bill covers it") : "")) + '</div>';
  }
  // A tiny line of the balances over time (newest on the right).
  function sparkline(vals) {
    if (vals.length < 2) return "";
    const w = 220, h = 40, min = Math.min.apply(null, vals), max = Math.max.apply(null, vals), span = max - min || 1;
    const pts = vals.map((v, i) => (i * (w - 4) / (vals.length - 1) + 2).toFixed(1) + "," + (h - 4 - (v - min) / span * (h - 8)).toFixed(1)).join(" ");
    const last = pts.split(" ").pop().split(",");
    return '<svg class="fin-spark" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Balance over time, from ' + esc(money(vals[0])) + ' to ' + esc(money(vals[vals.length - 1])) + '">' +
      '<polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + last[0] + '" cy="' + last[1] + '" r="3" fill="currentColor"/></svg>';
  }
  function balHistHtml(a) {
    const hist = rows("balhist").filter(r => r["Account ID"] === a["Account ID"]).sort((x, y) => String(x["Date"]).localeCompare(String(y["Date"])));
    const canAdd = can("balhist", "add");
    if (!hist.length && !canAdd) return "";
    const k = "b:" + a["Account ID"];
    const rowsHtml = hist.slice().reverse().map((r, i, arr) => {
      const prev = arr[i + 1], now = Number(r["Balance"]);
      const ch = prev ? now - Number(prev["Balance"]) : null;
      return '<div class="fin-lim-row"' + (can("balhist", "edit", r) ? ' role="button" tabindex="0" data-mod-edit="balhist" data-id="' + esc(r["Balance Entry ID"]) + '"' : "") + '>' +
        '<div class="fin-lim-top"><b>' + esc(money(now)) + '</b>' + (ch === null || Math.abs(ch) < 0.005 ? "" : '<span class="fin-lim-same">' + (ch > 0 ? "+" : "−") + esc(money(Math.abs(ch))) + '</span>') + '</div>' +
        '<div class="sub">' + esc([day(r["Date"]), r["Notes"]].filter(Boolean).join(" · ")) + '</div></div>';
    }).join("");
    return '<div class="fin-lim">' + (hist.length ? '<button type="button" class="fin-toggle' + (fin.open[k] ? " on" : "") + '" data-fin="toggle" data-key="' + esc(k) + '" aria-expanded="' + !!fin.open[k] + '"><span class="fin-chev">' + ICONS.next + '</span>Balance history · ' + plural(hist.length, "entry", "entries") + '</button>' : '<span class="sub">No balance history yet</span>') +
      (canAdd ? '<button type="button" class="link-btn" data-fin="add-balhist" data-id="' + esc(a["Account ID"]) + '">+ Past balance</button>' : "") +
      (fin.open[k] && hist.length ? '<div class="fin-lim-list">' + (hist.length >= 2 ? '<div class="fin-spark-box">' + sparkline(hist.map(r => Number(r["Balance"]))) + '</div>' : "") + rowsHtml + '</div>' : "") + '</div>';
  }
  // Every active account with a box for its new balance and the statement date; Save changes only those typed in.
  const BU_SORTS = [["name", "Account A–Z"], ["name-desc", "Account Z–A"], ["high", "Balance high to low"], ["low", "Balance low to high"], ["oldest", "Oldest balance first"], ["kind", "Type"], ["inst", "Institution"]];
  function viewBalUpdate() {
    const today = D().today || M.isoDay(new Date());
    if (!can("accounts", "edit")) return { title: "Update Balances", back: true, html: '<div class="card"><div class="empty">You can view accounts but not change them.</div></div>' };
    const sort = BU_SORTS.some(o => o[0] === fin.buSort) ? fin.buSort : "name";
    const accts = rows("accounts").filter(a => a["Active"] !== false && acctShown(a));
    const nm = (x, y) => String(x["Nickname"]).localeCompare(String(y["Nickname"]));
    const bal = a => acctHasBal(a) ? Number(a["Balance"]) || 0 : null;
    const kinds = ["Checking", "Savings", "Credit Card", "Loan", "Retirement", "Other"];
    accts.sort({
      "name": nm, "name-desc": (x, y) => nm(y, x),
      "high": (x, y) => ((bal(y) === null ? -Infinity : bal(y)) - (bal(x) === null ? -Infinity : bal(x))) || nm(x, y),
      "low": (x, y) => ((bal(x) === null ? Infinity : bal(x)) - (bal(y) === null ? Infinity : bal(y))) || nm(x, y),
      "oldest": (x, y) => String(x["Balance Date"] || "").slice(0, 10).localeCompare(String(y["Balance Date"] || "").slice(0, 10)) || nm(x, y),
      "kind": (x, y) => ((kinds.indexOf(x["Kind"]) + 7) % 7 - (kinds.indexOf(y["Kind"]) + 7) % 7) || nm(x, y),
      "inst": (x, y) => instName(x["Institution ID"]).localeCompare(instName(y["Institution ID"])) || nm(x, y)
    }[sort]);
    const mdY = d => { const s = String(d || "").slice(0, 10); return s.length === 10 ? s.slice(5, 7) + "/" + s.slice(8, 10) + "/" + s.slice(2, 4) : ""; };
    const row = a => '<div class="fin-bu-row" data-id="' + esc(a["Account ID"]) + '"><div class="fin-bu-name"><b>' + esc(a["Nickname"]) + '</b><span>' +
        esc([a["Kind"], a["Account Last 4"] ? "••" + a["Account Last 4"] : ""].filter(Boolean).join(" · ")) + '</span>' +
        '<span class="fin-bu-now">' + (acctHasBal(a) ? '<b>' + esc(money(a["Balance"])) + '</b>' + (a["Balance Date"] ? '<span>' + esc(mdY(a["Balance Date"])) + '</span>' : "") : "No Balance") + '</span></div>' +
      '<div class="fin-bu-in"><label><span class="sr-only">New balance for ' + esc(a["Nickname"]) + '</span><input type="number" step="0.01" inputmode="decimal" placeholder="New balance" data-bu="bal"></label>' +
      '<label><span class="sr-only">As of</span><input type="date" value="' + today + '" max="' + today + '" data-bu="date"></label></div></div>';
    const html = '<div class="fin-view-bar"><label><span>Sort</span><select data-fin-bu-sort>' + BU_SORTS.map(o => '<option value="' + o[0] + '"' + (o[0] === sort ? " selected" : "") + '>' + o[1] + '</option>').join("") + '</select></label>' +
        (fin.acctView.who ? '<span class="hint">' + esc(M.userName(ctx, fin.acctView.who)) + '’s accounts</span>' : "") + '</div>' +
      '<div class="card fin-bu">' + (accts.map(row).join("") || '<div class="empty">No accounts.</div>') + '</div>' +
      '<div class="actions"><button class="btn primary" data-fin="bu-save">Save balances</button><a class="btn" href="#/financial/accounts">Cancel</a></div>';
    return { title: "Update Balances", back: true, html: html };
  }

  // Paid bills from the last N days, each with its amount ready to change to what was really paid.
  const PAID_DAYS = [7, 14, 30, 60, 90];
  const PAID_SORTS = [["paid-new", "Paid date (newest)"], ["paid-old", "Paid date (oldest)"], ["due-new", "Due date (newest)"], ["name", "Bill name (A–Z)"],
    ["amt-high", "Amount (high to low)"], ["amt-low", "Amount (low to high)"], ["acct", "Paid from"]];
  function viewPaidAmounts() {
    const today = D().today || M.isoDay(new Date());
    const days = PAID_DAYS.indexOf(Number(fin.paidDays)) !== -1 ? Number(fin.paidDays) : 30;
    const from = M.isoDay(new Date(M.parseIso(today).getTime() - days * 86400000));
    const paidOn = e => String(e["Paid Date"] || e["Due Date"] || "").slice(0, 10);
    // Paid from: the bill's account (or its card's account); filter by a whole institution or one account.
    const acctOf = e => { const b = byId("bills", e["Bill ID"]) || {}; if (b["Account ID"]) return b["Account ID"]; const c = byId("cards", b["Card ID"]); return c ? c["Account ID"] || "" : ""; };
    const instOf = aid => (byId("accounts", aid) || {})["Institution ID"] || "";
    const inRange = rows("entries").filter(e => e["Status"] === "Paid" && paidOn(e) >= from && paidOn(e) <= today);
    const pf = fin.paidFrom || "";
    const pick = e => { const a = acctOf(e); return !pf || (pf === "none" ? !a : pf.indexOf("i:") === 0 ? instOf(a) === pf.slice(2) : a === pf.slice(2)); };
    const bname = e => String((byId("bills", e["Bill ID"]) || {})["Name"] || "");
    const sortKey = PAID_SORTS.some(o => o[0] === fin.paidSort) ? fin.paidSort : "paid-new";
    const byName = (a, b) => bname(a).localeCompare(bname(b), undefined, { numeric: true, sensitivity: "base" });
    const amtOf = e => Number(e["Amount"]) || 0, acctLabel = e => { const a = acctOf(e); return a ? ((byId("accounts", a) || {})["Nickname"] || a) : "~"; };
    const list = inRange.filter(pick).sort({
      "paid-new": (a, b) => paidOn(b).localeCompare(paidOn(a)) || byName(a, b),
      "paid-old": (a, b) => paidOn(a).localeCompare(paidOn(b)) || byName(a, b),
      "due-new": (a, b) => String(b["Due Date"]).slice(0, 10).localeCompare(String(a["Due Date"]).slice(0, 10)) || byName(a, b),
      "name": (a, b) => byName(a, b) || paidOn(b).localeCompare(paidOn(a)),
      "amt-high": (a, b) => (amtOf(b) - amtOf(a)) || byName(a, b),
      "amt-low": (a, b) => (amtOf(a) - amtOf(b)) || byName(a, b),
      "acct": (a, b) => acctLabel(a).localeCompare(acctLabel(b)) || paidOn(b).localeCompare(paidOn(a)) || byName(a, b)
    }[sortKey]);
    const mdY = d => { const x = String(d || "").slice(0, 10); return x.length === 10 ? x.slice(5, 7) + "/" + x.slice(8, 10) + "/" + x.slice(2, 4) : ""; };
    const amt = v => v === "" || v === null || v === undefined ? "" : (Math.round(Number(v) * 100) / 100).toFixed(2);
    const row = e => {
      const b = byId("bills", e["Bill ID"]) || {}, edit = can("entries", "edit", e), a = acctOf(e);
      return '<div class="fin-bu-row fin-pa-row" data-id="' + esc(e["Entry ID"]) + '"><div class="fin-bu-name"><b>' + esc(b["Name"] || "Deleted bill") + '</b><span>' +
          esc(["Paid " + mdY(paidOn(e)), "Due " + mdY(e["Due Date"]), b["Autopay"] === true ? "Autopay" : ""].filter(Boolean).join(" · ")) + '</span>' +
          (a ? '<span>' + esc([aname(a), iname(instOf(a))].filter(Boolean).join(" · ")) + '</span>' : "") + '</div>' +
        '<div class="fin-bu-in">' + (edit ? '<label><span class="sr-only">Amount paid for ' + esc(b["Name"] || "") + '</span><input type="number" step="0.01" min="0" inputmode="decimal" value="' + esc(amt(e["Amount"])) + '" data-pa="amt" data-orig="' + esc(amt(e["Amount"])) + '"></label>'
          : '<span class="fin-pa-ro">' + esc(money(e["Amount"])) + '</span>') + '</div></div>';
    };
    // Filter choices: each institution (all its accounts) with its accounts under it, from the bills paid in this range.
    const used = {}; let noAcct = false;
    inRange.forEach(e => { const a = acctOf(e); if (a) used[a] = true; else noAcct = true; });
    if (pf.indexOf("a:") === 0) used[pf.slice(2)] = true;
    const insts = {};
    Object.keys(used).forEach(a => { const i = instOf(a); (insts[i] = insts[i] || []).push(a); });
    if (pf.indexOf("i:") === 0 && !insts[pf.slice(2)]) insts[pf.slice(2)] = [];
    const iname = i => instName(i) || "No institution", aname = a => (byId("accounts", a) || {})["Nickname"] || a;
    const opt = (v, label) => '<option value="' + esc(v) + '"' + (v === pf ? " selected" : "") + '>' + esc(label) + '</option>';
    const fromSel = '<label><span>Paid from</span><select data-fin-pa-from><option value="">All accounts</option>' +
      Object.keys(insts).sort((x, y) => M.dropCmp(iname(x), iname(y))).map(i => '<optgroup label="' + esc(iname(i)) + '">' + opt("i:" + i, "All " + iname(i)) +
        insts[i].sort((x, y) => M.dropCmp(aname(x), aname(y))).map(a => opt("a:" + a, aname(a))).join("") + '</optgroup>').join("") +
      (noAcct || pf === "none" ? opt("none", "No account set") : "") + '</select></label>';
    const sortSel = '<label><span>Sort</span><select data-fin-pa-sort>' + PAID_SORTS.map(o => '<option value="' + o[0] + '"' + (o[0] === sortKey ? " selected" : "") + '>' + o[1] + '</option>').join("") + '</select></label>';
    const html = '<div class="fin-view-bar fin-pa-bar"><label><span>Paid in the last</span><select data-fin-pa-days>' + PAID_DAYS.map(n => '<option value="' + n + '"' + (n === days ? " selected" : "") + '>' + n + ' days</option>').join("") + '</select></label>' + fromSel + sortSel +
        '<span class="hint">' + esc(plural(list.length, "payment")) + '</span></div>' +
      '<p class="hint">Change any amount to what was actually paid, then save them all at once.</p>' +
      '<div class="card fin-bu">' + (list.map(row).join("") || '<div class="empty">No bills paid in the last ' + days + ' days' + (pf ? ' from that account' : '') + '.</div>') + '</div>' +
      (list.some(e => can("entries", "edit", e)) ? '<div class="actions"><button class="btn primary" data-fin="pa-save">Save amounts</button><a class="btn" href="#/financial/bills">Cancel</a></div>' : "");
    return { title: "Update paid amounts", back: true, html: html };
  }

  // Institutions, each with its accounts; each account with its cards.
  function viewAccounts() {
    const act = r => r["Active"] !== false;
    const insts = rows("institutions").slice().sort((a, b) => (act(b) - act(a)) || String(a["Name"]).localeCompare(String(b["Name"])));
    const cardRow = c => '<div class="list-item fin-card' + (!act(c) || c["Status"] === "Closed" ? " dim" : "") + '" role="button" tabindex="0" data-mod-edit="cards" data-id="' + esc(c["Card ID"]) + '">' +
      '<div class="body"><div class="title">' + esc(cardLabel(c)) + '</div><div class="sub">' + esc([c["Card Type"], c["Status"] === "Closed" ? "Closed" : ""].filter(Boolean).join(" · ")) + '</div></div></div>';
    // Collapsed by default: an institution shows "2 Accounts", an account "2 Cards Assigned"; tap to open.
    const open = k => !!fin.open[k];
    const toggle = (k, label) => '<button type="button" class="fin-toggle' + (open(k) ? " on" : "") + '" data-fin="toggle" data-key="' + esc(k) + '" aria-expanded="' + open(k) + '">' +
      '<span class="fin-chev">' + ICONS.next + '</span>' + esc(label) + '</button>';
    const acctRow = a => {
      const cards = rows("cards").filter(c => c["Account ID"] === a["Account ID"]).sort((x, y) => (act(y) - act(x)) || String(x["Last 4"]).localeCompare(String(y["Last 4"])));
      const owners = String(a["Owners"] || "").split(",").filter(Boolean).map(id => M.userName(ctx, id)).join(", ");
      const sub = [a["Kind"], a["Account Last 4"] ? "Acct ••" + a["Account Last 4"] : "", owners,
        a["Kind"] === "Credit Card" && a["Credit Limit"] !== "" ? "Limit " + money(a["Credit Limit"]) : "",
        a["Payment Due Day"] ? "Due the " + ord(Number(a["Payment Due Day"])) : "", a["APR"] !== "" && a["APR"] !== undefined ? a["APR"] + "% APR" : ""].filter(Boolean).join(" · ");
      const k = "a:" + a["Account ID"];
      return '<div class="fin-acct' + (act(a) ? "" : " dim") + '"><div class="list-item"><span class="thumb">' + IC.account + '</span>' +
        '<div class="body"><div class="title" role="button" tabindex="0" data-mod-edit="accounts" data-id="' + esc(a["Account ID"]) + '">' + esc(a["Nickname"]) + '</div>' +
        (open(k) ? '<div class="sub">' + esc(sub) + '</div>' + (a["Balance"] !== "" && a["Balance"] !== undefined ? '<div class="sub">' + esc("Balance " + money(a["Balance"]) + (a["Balance Date"] ? " as of " + day(a["Balance Date"]) : "")) + '</div>' : "") +
          (() => { const b = payBill(a);
            if (b) return '<div class="sub fin-paybill">Payment bill: <a href="#/financial/bill/' + encodeURIComponent(b["Bill ID"]) + '">' + esc(b["Name"]) + '</a>' + esc(" · " + money(b["Amount"]) + " · " + freqText(b) + (b["Autopay"] === true ? " · Autopay" : "")) +
              (can("bills", "edit", b) ? ' <button type="button" class="link-btn" data-mod-edit="bills" data-id="' + esc(b["Bill ID"]) + '">Edit bill</button>' : "") + '</div>';
            return can("bills", "add") && ["Credit Card", "Loan", "Other"].indexOf(a["Kind"]) !== -1 ? '<div class="sub fin-paybill">No payment bill <button type="button" class="link-btn" data-fin="add-paybill" data-id="' + esc(a["Account ID"]) + '">+ Add bill</button></div>' : ""; })() +
          (a["Kind"] === "Credit Card" || rows("limits").some(r => r["Account ID"] === a["Account ID"]) ? limitHistoryHtml(a) : "") +
          promoBillHtml(a) +
          (["Credit Card", "Loan", "Other"].indexOf(a["Kind"]) !== -1 || rows("promos").some(r => r["Account ID"] === a["Account ID"]) ? promosHtml(a) : "") +
          balHistHtml(a) : "") +
        toggle(k, cards.length ? plural(cards.length, "Card") + " Assigned" : "No cards assigned") + '</div>' +
        (act(a) ? "" : '<span class="pill">Off</span>') +
        (can("cards", "add") ? '<button class="link-btn" data-fin="add-card" data-id="' + esc(a["Account ID"]) + '">+ Card</button>' : "") + '</div>' +
        (cards.length && open(k) ? '<div class="fin-cards">' + cards.map(cardRow).join("") + '</div>' : "") + '</div>';
    };
    // Balances quick view: active accounts grouped (cash, cards, loans, other) with totals and
    // available credit. Groups start open; each collapses on its own, or all at once (remembered).
    const balancesHtml = (() => {
      const allActive = rows("accounts").filter(act);
      if (!allActive.length) return "";
      const accts = allActive.filter(acctShown);
      const has = a => a["Balance"] !== "" && a["Balance"] !== undefined && a["Balance"] !== null;
      const bal = a => has(a) ? Number(a["Balance"]) || 0 : 0;
      const stale = a => !has(a) || !a["Balance Date"] || (Date.now() - new Date(String(a["Balance Date"]).slice(0, 10) + "T12:00:00").getTime()) > 30 * 86400000;
      const groups = [
        { k: "cash", label: "Checking & savings", rs: accts.filter(a => a["Kind"] === "Checking" || a["Kind"] === "Savings") },
        { k: "cards", label: "Credit cards", rs: accts.filter(a => a["Kind"] === "Credit Card") },
        { k: "loans", label: "Loans", rs: accts.filter(a => a["Kind"] === "Loan") },
        { k: "other", label: "Retirement & other", rs: accts.filter(a => ["Checking", "Savings", "Credit Card", "Loan"].indexOf(a["Kind"]) === -1) }
      ].filter(g => g.rs.length);
      const byName = (a, b) => String(a["Nickname"]).localeCompare(String(b["Nickname"]));
      const sorter = fin.acctView.sort === "high" ? ((a, b) => (bal(b) - bal(a)) || byName(a, b)) : fin.acctView.sort === "low" ? ((a, b) => (bal(a) - bal(b)) || byName(a, b)) : byName;
      groups.forEach(g => g.rs.sort(sorter));
      const pSort = fin.acctView.sort === "high" ? ((x, y) => (promoSt(y["Promo ID"]).remaining || 0) - (promoSt(x["Promo ID"]).remaining || 0)) : fin.acctView.sort === "low" ? ((x, y) => (promoSt(x["Promo ID"]).remaining || 0) - (promoSt(y["Promo ID"]).remaining || 0)) : ((x, y) => String(x["Promo End Date"]).localeCompare(String(y["Promo End Date"])));
      const promosOpen = rows("promos").filter(p => promoOpen(p) && accts.some(a => a["Account ID"] === p["Account ID"])).sort(pSort);
      const sum = rs => rs.reduce((x, a) => x + bal(a), 0);
      const cards = (groups.find(g => g.k === "cards") || { rs: [] }).rs, limited = cards.filter(a => Number(a["Credit Limit"]) > 0);
      const limit = limited.reduce((x, a) => x + Number(a["Credit Limit"]), 0), avail = limited.reduce((x, a) => x + Number(a["Credit Limit"]) - bal(a), 0);
      const pct = (used, of) => of > 0 ? Math.max(0, Math.round(used / of * 100)) : 0;
      const g = k => groups.find(x => x.k === k);
      // Each tile opens a breakdown by owner (hover, or tap on a phone), each owner with their accounts.
      const byOwner = (rs, val, note) => {
        const m = {};
        rs.forEach(a => { const k = ownersLabel(a); (m[k] = m[k] || []).push(a); });
        return Object.keys(m).map(k => ({ k: k, rs: m[k], v: m[k].reduce((x, a) => x + val(a), 0) })).sort((x, y) => (y.v - x.v) || x.k.localeCompare(y.k))
          .map(o => '<div class="fin-pop-row"><div class="fin-pop-top"><b>' + esc(o.k) + '</b><b>' + esc(money(o.v)) + '</b></div>' +
            (note ? '<div class="fin-pop-note">' + esc(note(o.rs)) + '</div>' : "") +
            o.rs.slice().sort((x, y) => val(y) - val(x)).map(a => '<div class="fin-pop-acct"><span>' + esc(a["Nickname"]) + '</span><span>' + esc(money(val(a))) + '</span></div>').join("") + '</div>').join("");
      };
      const tile = (key, label, value, cls, note, pop) => '<div class="fin-bal-tile' + (pop ? " has-pop" : "") + '"' + (pop ? ' role="button" tabindex="0" aria-haspopup="true" aria-expanded="false" data-fin-pop="' + key + '"' : "") + '><span>' + label + '</span><b' + (cls ? ' class="' + cls + '"' : "") + '>' + value + '</b><em>' + note + '</em>' +
        (pop ? '<span class="fin-pop-hint">Details</span><div class="fin-pop" role="dialog" aria-label="' + esc(label) + ' by owner"><div class="fin-pop-head">' + esc(label) + ' by owner</div>' + pop + '</div>' : "") + '</div>';
      const availOf = a => Number(a["Credit Limit"]) - bal(a);
      const tiles = [];
      if (g("cash")) tiles.push(tile("cash", "Cash", money(sum(g("cash").rs)), "pos", "Checking + savings", byOwner(g("cash").rs, bal)));
      if (cards.length) tiles.push(tile("cards", "Owed on cards", money(sum(cards)), sum(cards) > 0.005 ? "neg" : "", plural(cards.length, "card"), byOwner(cards, bal)));
      if (limited.length) { const used = pct(limit - avail, limit);
        tiles.push(tile("avail", "Available credit", money(avail), "", (used > UTIL_WARN ? '<span class="fin-util-warn">' : "<span>") + used + "% used of " + money(limit) + (used > UTIL_WARN ? " · over " + UTIL_WARN + "%" : "") + "</span>",
        byOwner(limited, availOf, rs => { const l = rs.reduce((x, a) => x + Number(a["Credit Limit"]), 0), u = rs.reduce((x, a) => x + bal(a), 0); return pct(u, l) + "% used of " + money(l) + (pct(u, l) > UTIL_WARN ? " · over " + UTIL_WARN + "%" : ""); }))); }
      if (g("loans")) tiles.push(tile("loans", "Owed on loans", money(sum(g("loans").rs)), sum(g("loans").rs) > 0.005 ? "neg" : "", plural(g("loans").rs.length, "loan"), byOwner(g("loans").rs, bal)));
      const short = d => { const iso = String(d || "").slice(0, 10); return iso && iso.slice(0, 4) === String(new Date().getFullYear()) ? M.fmtDay(iso, { weekday: undefined }) : day(iso); };
      const asOf = a => !has(a) ? '<span class="fin-stale">No balance yet</span>' : stale(a) ? '<span class="fin-stale">as of ' + esc(short(a["Balance Date"]) || "?") + ' · update</span>' : "as of " + esc(short(a["Balance Date"]));
      const editAttrs = a => can("accounts", "edit") ? ' role="button" tabindex="0" data-mod-edit="accounts" data-id="' + esc(a["Account ID"]) + '"' : "";
      const subOf = a => [esc(a["Kind"]), a["Account Last 4"] ? esc("••" + a["Account Last 4"]) : "", asOf(a), payDay(a) ? esc("due the " + ord(payDay(a))) : ""].filter(Boolean).join(" · ");
      const rowHtml = (a, k) => {
        const owe = k === "cards" || k === "loans";
        const amt = '<b class="fin-bal-amt' + (owe && bal(a) > 0.005 ? " neg" : "") + '">' + (has(a) ? money(bal(a)) : "—") + '</b>';
        if (k === "cards" && Number(a["Credit Limit"]) > 0) {
          const lim = Number(a["Credit Limit"]), used = pct(bal(a), lim);
          return '<div class="fin-bal-row is-card"' + editAttrs(a) + '><div class="fin-bal-top"><div class="title">' + esc(a["Nickname"]) + '</div>' + amt + '</div><div class="sub">' + subOf(a) + '</div>' +
            '<div class="fin-bal-bar' + (used > UTIL_WARN ? " warn" : "") + '" aria-hidden="true"><i style="width:' + Math.min(100, used) + '%"></i></div>' +
            '<div class="fin-bal-avail"><span' + (used > UTIL_WARN ? ' class="fin-util-warn"' : "") + '>' + used + '% used of ' + money(lim) + (used > UTIL_WARN ? " · over " + UTIL_WARN + "%" : "") + '</span><b>' + money(lim - bal(a)) + ' available</b></div></div>';
        }
        return '<div class="fin-bal-row"' + editAttrs(a) + '><div class="fin-bal-top"><div class="title">' + esc(a["Nickname"]) + '</div>' + amt + '</div><div class="sub">' + subOf(a) + '</div></div>';
      };
      const allShut = groups.every(x => fin.balShut[x.k]) && (!promosOpen.length || fin.balShut.promos);
      const promoGroup = () => {
        if (!promosOpen.length) return "";
        const shut = !!fin.balShut.promos, left = promosOpen.reduce((x, p) => x + (promoSt(p["Promo ID"]).remaining || 0), 0);
        return '<div class="card list fin-bal-group"><button type="button" class="fin-bal-head" data-fin="bal-toggle" data-key="promos" aria-expanded="' + !shut + '">' +
          '<span class="fin-chev' + (shut ? "" : " on") + '">' + ICONS.next + '</span><span class="fin-bal-label">Promotions <em>' + promosOpen.length + '</em></span><span class="fin-bal-sum">' + esc(money(left) + " left") + '</span></button>' +
          (shut ? "" : promosOpen.map(p => promoRow(p, true)).join("")) + '</div>';
      };
      const groupHtml = x => {
        const shut = !!fin.balShut[x.k];
        const right = x.k === "cards" && limited.length ? money(avail) + " available" : x.k === "loans" ? money(sum(x.rs)) + " owed" : money(sum(x.rs));
        return '<div class="card list fin-bal-group"><button type="button" class="fin-bal-head" data-fin="bal-toggle" data-key="' + x.k + '" aria-expanded="' + !shut + '">' +
          '<span class="fin-chev' + (shut ? "" : " on") + '">' + ICONS.next + '</span><span class="fin-bal-label">' + esc(x.label) + ' <em>' + x.rs.length + '</em></span><span class="fin-bal-sum">' + esc(right) + '</span></button>' +
          (shut ? "" : x.rs.map(a => rowHtml(a, x.k)).join("")) + '</div>';
      };
      // Payments this month: the payment bills' payments due this month (paid or not), each one a tap
      // away from its bill. Accounts with no payment this month (no payment bill yet, or one that
      // starts later) aren't counted or called overdue; one line lists them.
      const paysHtml = (() => {
        const today = D().today || M.isoDay(new Date()), ym = today.slice(0, 7);
        const items = [], none = [];
        accts.forEach(a => {
          const b = payBill(a);
          const es = b ? rows("entries").filter(x => x["Bill ID"] === b["Bill ID"] && !x["Deleted"] && x["Status"] !== "Skipped" && String(x["Due Date"]).slice(0, 7) === ym) : [];
          es.forEach(e => items.push({ a: a, b: b, e: e, date: String(e["Due Date"]).slice(0, 10), amt: Number(e["Amount"]) || 0, paid: e["Status"] === "Paid" }));
          if (!es.length && (b || payDay(a))) none.push({ a: a, b: b });
        });
        if (!items.length && !none.length) return "";
        const total = items.reduce((x, i) => x + i.amt, 0), paid = items.filter(i => i.paid).reduce((x, i) => x + i.amt, 0);
        const next = items.filter(i => !i.paid).sort((x, y) => x.date.localeCompare(y.date)).slice(0, 3);
        const row = i => '<a class="fin-pays-row' + (i.date < today ? " late" : "") + '" href="#/financial/bill/' + encodeURIComponent(i.b["Bill ID"]) + '"><span>' + esc(M.fmtDay(i.date, { weekday: undefined })) + (i.date < today ? " · overdue" : "") + '</span><span class="fin-pays-name">' + esc(i.a["Nickname"]) + (i.b["Autopay"] === true ? ' <em>autopay</em>' : "") + '</span><b>' + esc(money(i.amt)) + '</b></a>';
        const noneOpen = !!fin.open["paysnone"];
        const noneHtml = none.length ? '<button type="button" class="link-btn fin-pays-none" data-fin="toggle" data-key="paysnone" aria-expanded="' + noneOpen + '">' + plural(none.length, "account") + (none.length === 1 ? " isn’t" : " aren’t") + ' billed in the app this month</button>' +
          (noneOpen ? none.map(n => n.b ? '<a class="fin-pays-row" href="#/financial/bill/' + encodeURIComponent(n.b["Bill ID"]) + '"><span>' + esc(n.b["Start Date"] && String(n.b["Start Date"]).slice(0, 10) > today ? "starts " + M.fmtDay(String(n.b["Start Date"]).slice(0, 10), { weekday: undefined }) : "no payment") + '</span><span class="fin-pays-name">' + esc(n.a["Nickname"]) + '</span><b>' + esc(money(n.b["Amount"])) + '</b></a>'
            : '<div class="fin-pays-row"><span>no bill</span><span class="fin-pays-name">' + esc(n.a["Nickname"]) + '</span>' + (can("bills", "add") ? '<button type="button" class="link-btn" data-fin="add-paybill" data-id="' + esc(n.a["Account ID"]) + '">+ Add bill</button>' : "") + '</div>').join("") : "") : "";
        return '<div class="card fin-pays"><div class="fin-pays-head"><span>Payments this month</span><b>' + esc(money(total)) + '</b></div>' +
          '<div class="fin-pays-sub">' + esc(money(paid) + " paid · " + money(total - paid) + " left") + '</div>' +
          (next.length ? next.map(row).join("") : items.length ? '<div class="fin-pays-row"><span>All paid for this month.</span></div>' : "") + noneHtml + '</div>';
      })();
      const hiddenN = allActive.length - accts.length;
      const filterNote = hiddenN ? '<p class="hint fin-filter-note">' + plural(hiddenN, "account") + ' hidden by your choices above. <button type="button" class="link-btn" data-fin="view-reset">Show all</button></p>' : "";
      return acctViewBar() + '<div class="section-head fin-bal-headrow"><h3>Balances</h3>' + (can("accounts", "edit") ? '<a class="link-btn fin-bal-upd" href="#/financial/balances">Update Balances</a>' : "") + '<button type="button" class="link-btn" data-fin="bal-all" data-open="' + (allShut ? "1" : "") + '">' + (allShut ? "Expand all" : "Collapse all") + '</button></div>' +
        filterNote + (tiles.length ? '<div class="fin-bal-tiles">' + tiles.join("") + '</div>' : "") + paysHtml + groups.map(groupHtml).join("") + promoGroup() +
        '<p class="hint">Balances are typed in by hand' + (can("accounts", "edit") ? " — tap an account to update it" : "") + '. Ones older than 30 days show in orange. Accounts turned off aren’t counted.</p>';
    })();
    // Sort / group: by institution (the tree), or every account by kind, owner, name or balance.
    const sortOpts = [{ k: "institution", label: "Institution" }, { k: "kind", label: "Account kind", group: a => a["Kind"] },
      { k: "owner", label: "Owner", group: a => String(a["Owners"] || "").split(",").filter(Boolean).map(id => M.userName(ctx, id)).join(", ") || "(no owner)" },
      { k: "name", label: "Account name", value: a => a["Nickname"] }, { k: "balance", label: "Balance", value: a => a["Balance"] === "" ? "" : Number(a["Balance"]), dir: "desc" }];
    const sch = M.sortChoice("financial:accounts", sortOpts, "institution");
    const listHeader = balancesHtml ? '<div class="section-head fin-list-title"><h3>All accounts</h3></div>' : "";
    const addBtn = can("institutions", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-mod-add="institutions">' + ICONS.plus + 'Add institution</button></div>' : "";
    if (sch.opt.k !== "institution") {
      const balSum = rs => { const b = rs.filter(a => a["Balance"] !== "" && a["Balance"] !== undefined); return b.length ? money(b.reduce((x, a) => x + Number(a["Balance"]), 0)) + " balance" : ""; };
      const listHtml = addBtn + M.sortList({ key: "financial:accounts", rows: rows("accounts").filter(acctShown), options: sortOpts, def: "institution", tie: a => a["Nickname"], noun: "account",
        first: (a, b) => act(b) - act(a), subtotal: balSum, empty: "No accounts yet.",
        rowHtml: a => acctRow(a) + '<div class="fin-acct-inst">' + esc(instName(a["Institution ID"])) + '</div>', wrap: inner => '<div class="card list fin-inst">' + inner + '</div>' }) +
        '<p class="hint">Cards keep only their last 4 digits; accounts keep their last 4, plus a suffix when two share it (1234 S:00). No passwords or expiration dates.</p>';
      return { title: "Accounts", back: true, html: (lookupOn() ? lookupBox(false) : "") + balancesHtml + listHeader + listHtml };
    }
    const instIds = rows("institutions").filter(i => rows("accounts").some(a => a["Institution ID"] === i["Institution ID"])).map(i => i["Institution ID"]);
    const instAllOpen = instIds.length && instIds.every(id => fin.open["i:" + id]);
    const html = addBtn + M.sortBar("financial:accounts", sortOpts, sch) +
      (instIds.length ? '<div class="fin-bal-headrow fin-inst-all"><span></span><button type="button" class="link-btn" data-fin="inst-all" data-open="' + (instAllOpen ? "" : "1") + '">' + (instAllOpen ? "Collapse all" : "Expand all") + '</button></div>' : "") +
      (insts.filter(i => !(fin.acctView.who || fin.acctView.hideZero) || rows("accounts").some(a => a["Institution ID"] === i["Institution ID"] && acctShown(a))).map(i => {
        const accts = rows("accounts").filter(a => a["Institution ID"] === i["Institution ID"] && acctShown(a)).sort((a, b) => (act(b) - act(a)) || String(a["Nickname"]).localeCompare(String(b["Nickname"])));
        const k = "i:" + i["Institution ID"];
        const head = '<div class="fin-inst-head"><div class="body"><b role="button" tabindex="0" data-mod-edit="institutions" data-id="' + esc(i["Institution ID"]) + '">' + esc(i["Name"]) + '</b>' +
          '<span class="sub">' + [esc(i["Type"] || ""), i["Phone"] ? M.phoneLink(i["Phone"]) : "", i["Website"] ? '<a href="' + esc(i["Website"]) + '" target="_blank" rel="noopener">Web link</a>' : ""].filter(Boolean).join(" · ") + '</span>' +
          (accts.length ? toggle(k, plural(accts.length, "Account")) : '<span class="sub fin-nocards">No accounts yet</span>') + '</div>' +
          (can("accounts", "add") ? '<button class="link-btn" data-fin="add-account" data-id="' + esc(i["Institution ID"]) + '">+ Account</button>' : "") + '</div>';
        return '<div class="card list fin-inst' + (act(i) ? "" : " dim") + '">' + head + (open(k) ? accts.map(acctRow).join("") : "") + '</div>';
      }).join("") || '<div class="card"><div class="empty">No institutions yet. Add a bank, credit union or card issuer first, then its accounts.</div></div>') +
      '<p class="hint">Cards keep only their last 4 digits; accounts keep their last 4, plus a suffix when two share it (1234 S:00). No passwords or expiration dates.</p>';
    return { title: "Accounts", back: true, html: (lookupOn() ? lookupBox(false) : "") + balancesHtml + listHeader + html };
  }

  function viewPlans() {
    const ps0 = p => D().planStatus[p["Plan ID"]] || {};
    const planRow = p => {
        const s = ps0(p);
        return '<a class="list-item fin-loanrow' + (p["Status"] !== "Active" ? " dim" : "") + '" href="#/financial/plan/' + encodeURIComponent(p["Plan ID"]) + '"><div class="body"><div class="title">' + esc(p["Goal"]) +
          ' <span class="fin-right">' + esc(money(s.saved) + (s.target !== null && s.target !== undefined ? " of " + money(s.target) : "")) + '</span></div>' + bar(s.progress) +
          '<div class="sub">' + esc([p["Status"] !== "Active" ? p["Status"] : "", p["Target Date"] ? "By " + day(p["Target Date"]) : "", p["Transfer On"] === true ? "Auto " + money(p["Transfer Amount"]) + " " + String(p["Transfer Frequency"] || "Monthly").toLowerCase() : "", s.needed !== null && s.needed !== undefined ? money(s.needed) + " / mo needed" : ""].filter(Boolean).join(" · ")) + '</div></div></a>';
    };
    const html = (can("plans", "add") ? '<div class="actions" style="margin:0 0 8px"><button class="btn primary" data-mod-add="plans">' + ICONS.plus + 'Add goal</button></div>' : "") +
      M.sortList({ key: "financial:plans", rows: rows("plans"), rowHtml: planRow, def: "target", tie: p => p["Goal"], noun: "goal",
        first: (a, b) => (a["Status"] !== "Active") - (b["Status"] !== "Active"),
        options: [{ k: "target", label: "Target date", value: p => p["Target Date"] }, { k: "name", label: "Goal", value: p => p["Goal"] },
          { k: "saved", label: "Saved so far", value: p => Number(ps0(p).saved) || 0, dir: "desc" }, { k: "progress", label: "Progress %", value: p => Number(ps0(p).progress) || 0, dir: "desc" },
          { k: "needed", label: "Needed each month", value: p => Number(ps0(p).needed) || 0, dir: "desc" }, { k: "status", label: "Status", group: p => p["Status"] }],
        subtotal: rs => money(rs.reduce((x, p) => x + (Number(ps0(p).saved) || 0), 0)) + " saved",
        empty: "No goals yet." });
    return { title: "Plan / Save For", back: true, html: html };
  }

  function viewPlan(id) {
    const p = byId("plans", id);
    if (!p) return { title: "Plan / Save For", back: true, html: '<div class="card"><div class="empty">That goal isn’t here any more.</div></div>' };
    const s = D().planStatus[id] || {};
    const opts = rows("options").filter(o => o["Plan ID"] === id).sort((a, b) => (b["Chosen"] === true) - (a["Chosen"] === true) || (Number(a["Total"]) || 0) - (Number(b["Total"]) || 0));
    const chosen = opts.find(o => o["Chosen"] === true);
    const bills = (s.bills || []).map(b => byId("bills", b)).filter(Boolean);
    const optHtml = opts.map(o => {
      const ls = rows("optlines").filter(l => l["Option ID"] === o["Option ID"]).sort((a, b) => (Number(a["Sort"]) || 0) - (Number(b["Sort"]) || 0));
      return '<div class="card fin-option' + (o["Chosen"] === true ? " chosen" : "") + '"><div class="fin-opt-head" role="button" tabindex="0" data-fin="edit-option" data-id="' + esc(o["Option ID"]) + '"><b>' + esc(o["Option"]) + '</b>' +
        (o["Chosen"] === true ? '<span class="pill vh-ok">Chosen</span>' : "") + '<span class="fin-right">' + esc(money(o["Total"])) + '</span></div>' +
        (ls.length ? '<div class="fin-opt-lines">' + ls.map(l => '<div><span>' + esc(l["Item"] + (Number(l["Quantity"]) !== 1 ? " × " + l["Quantity"] : "")) + '</span><span>' + esc(money((Number(l["Price"]) || 0) * (Number(l["Quantity"]) || 0))) + '</span></div>').join("") + '</div>' : "") +
        (o["Notes"] ? '<div class="sub">' + esc(o["Notes"]) + '</div>' : "") + '</div>';
    }).join("");
    const html = '<div class="card hero"><h2>' + esc(p["Goal"]) + '</h2><div class="meta">' + esc([p["Plan ID"], p["Status"] !== "Active" ? p["Status"] : ""].filter(Boolean).join(" · ")) + '</div>' +
      '<div class="fin-amount">' + esc(money(s.saved)) + ' <span>' + esc(s.target !== null && s.target !== undefined ? "of " + money(s.target) : "saved") + '</span></div>' + bar(s.progress) +
      neededHtml(p, s) +
      (can("plans", "edit", p) ? '<div class="actions"><button class="btn" data-mod-edit="plans" data-id="' + esc(id) + '">Edit</button></div>' : "") + '</div>' +
      kv([["Target", p["Target Amount"] !== "" ? money(p["Target Amount"]) : chosen ? money(chosen["Total"]) + " (chosen option)" : ""], ["Target date", day(p["Target Date"])],
        ["Saved before tracking", p["Starting Saved"] !== "" ? money(p["Starting Saved"]) : ""], ["Transfers and savings bills", s.contributions ? money(s.contributions) : ""],
        ["Automatic transfer", p["Transfer On"] === true ? money(p["Transfer Amount"]) + " · " + (p["Transfer Frequency"] || "Monthly") + " from " + day(p["First Transfer Date"]) +
          (p["Transfer Account ID"] && byId("accounts", p["Transfer Account ID"]) ? " · from " + byId("accounts", p["Transfer Account ID"])["Nickname"] : "") : ""],
        ["Planned each month", p["Monthly Contribution"] !== "" ? money(p["Monthly Contribution"]) : ""], ["Notes", p["Notes"]]]) +
      section("Options", optHtml || '<div class="card"><div class="empty">No options yet. Add one for each choice you’re comparing.</div></div>',
        can("options", "add") ? '<button class="link-btn" data-fin="add-option" data-id="' + esc(id) + '">+ Option</button>' : "") +
      section("Savings bills", '<div class="card list">' + (bills.map(b => '<a class="list-item" href="#/financial/bill/' + encodeURIComponent(b["Bill ID"]) + '"><div class="body"><div class="title">' + esc(b["Name"]) + '</div><div class="sub">' + esc(money(b["Amount"]) + " · " + freqText(b)) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") ||
        '<div class="empty">No savings bill linked. Pick this goal under “Saving toward” on a savings bill so its payments count.</div>') + '</div>');
    return { title: p["Goal"], back: true, html: html };
  }

  // How much to save by a method (default: how the transfer runs) to reach the target by its date.
  const METHODS = [["Daily", 1], ["Weekly", 7], ["Every 2 weeks", 14], ["Twice a month", 30.4375 / 2], ["Monthly", 30.4375]];
  function neededHtml(p, s) {
    if (s.target === null || s.target === undefined || !p["Target Date"]) return "";
    const left = Math.max(0, s.target - s.saved);
    if (!left) return '<div class="meta"><b>Target reached</b></div>';
    const tf = p["Transfer Frequency"], def = p["Transfer On"] === true ? (tf === "Weekly" || tf === "Every 2 weeks" ? tf : "Monthly") : "Monthly";
    const m = fin.method[p["Plan ID"]] || def;
    const days = Math.max(1, Math.round((M.parseIso(p["Target Date"]) - M.parseIso(today())) / 86400000));
    const step = (METHODS.find(x => x[0] === m) || METHODS[4])[1];
    const times = Math.max(1, Math.floor(days / step));
    return '<div class="fin-needed"><b>' + esc(money(left / times)) + '</b> <select data-fin="method" data-id="' + esc(p["Plan ID"]) + '" aria-label="How often">' +
      METHODS.map(x => '<option' + (x[0] === m ? " selected" : "") + '>' + x[0] + '</option>').join("") + '</select> <span>' +
      esc("to reach it by " + day(p["Target Date"]) + (s.pastDate ? " (date has passed)" : "") + " · " + money(left) + " to go") + '</span></div>';
  }

  // Option editor: name, chosen, cost lines (item, price, quantity) with a running total.
  function optionForm(planId, optionId) {
    const o = optionId ? byId("options", optionId) : null;
    let lines = o ? rows("optlines").filter(l => l["Option ID"] === optionId).sort((a, b) => (Number(a["Sort"]) || 0) - (Number(b["Sort"]) || 0)).map(l => Object.assign({}, l)) : [{}, {}, {}];
    if (!lines.length) lines = [{}];
    const editable = o ? can("options", "edit", o) : can("options", "add");
    const lineRow = (l, i) => '<div class="fin-optline" data-i="' + i + '"' + (l["Line ID"] ? ' data-id="' + esc(l["Line ID"]) + '"' : "") + '>' +
      '<input type="text" data-l="Item" placeholder="Item" value="' + esc(l["Item"] || "") + '" aria-label="Item ' + (i + 1) + '">' +
      '<div class="suffix-wrap money-wrap"><span class="prefix">$</span><input type="number" step="0.01" inputmode="decimal" data-l="Price" value="' + esc(l["Price"] === undefined ? "" : l["Price"]) + '" aria-label="Price ' + (i + 1) + '"></div>' +
      '<input type="number" step="any" inputmode="decimal" data-l="Quantity" placeholder="Qty" value="' + esc(l["Quantity"] === undefined ? "" : l["Quantity"]) + '" aria-label="Quantity ' + (i + 1) + '">' +
      '<button type="button" class="icon-btn" data-ol="remove" aria-label="Remove line">' + ICONS.close + '</button></div>';
    const read = form => $$(".fin-optline", form).map(el => {
      const x = {}; if (el.dataset.id) x.id = el.dataset.id;
      $$("[data-l]", el).forEach(i => x[i.dataset.l] = i.value);
      return x;
    });
    const body = '<div class="field"><label for="fo_name">Option <span class="req">*</span></label><input type="text" id="fo_name" name="Option" required value="' + esc(o ? o["Option"] : "") + '" placeholder="e.g. Signature (1) Deluxe (4)"></div>' +
      '<div class="field"><label class="check"><input type="checkbox" name="Chosen"' + (o && o["Chosen"] === true ? " checked" : "") + '> Chosen (sets the goal’s target)</label></div>' +
      '<div class="field"><label>Costs</label><div class="fin-optlines">' + lines.map(lineRow).join("") + '</div>' +
      '<div class="vh-line-add"><button type="button" class="link-btn" data-ol="add">+ Add a line</button><span class="vh-total">Total <b>$0.00</b></span></div>' +
      '<div class="hint">Quantity blank = 1. Lines with no item and no price are left off.</div></div>' +
      '<div class="field"><label for="fo_notes">Notes</label><textarea id="fo_notes" name="Notes">' + esc(o ? o["Notes"] || "" : "") + '</textarea></div>' +
      (o && can("options", "delete", o) ? '<div class="danger-zone"><button type="button" class="btn danger" data-ol="delete">Delete option</button></div>' : "");
    let formEl;
    C.openSheet({
      title: o ? (editable ? "Edit option" : o["Option"]) : "Add option", body: body, submitLabel: o ? "Save" : "Add", noSubmit: !editable,
      onReady: (form, close) => {
        formEl = form;
        const box = $(".fin-optlines", form);
        const total = () => { const s = read(form).reduce((a, l) => a + (Number(l.Price) || 0) * (l.Quantity === "" ? 1 : Number(l.Quantity) || 0), 0); $(".vh-total b", form).textContent = money(s); };
        const keep = () => { lines = read(form).map(l => Object.assign({}, l, l.id ? { "Line ID": l.id } : {})); };
        form.addEventListener("input", total);
        form.addEventListener("click", async e => {
          const b = e.target.closest("[data-ol]");
          if (!b) return;
          if (b.dataset.ol === "remove") { keep(); lines.splice(+b.closest(".fin-optline").dataset.i, 1); box.innerHTML = lines.map(lineRow).join(""); total(); }
          else if (b.dataset.ol === "add") { keep(); lines.push({}); box.innerHTML = lines.map(lineRow).join(""); total(); const last = box.lastElementChild.querySelector("input"); if (last) last.focus(); }
          else if (b.dataset.ol === "delete") {
            if (!(await M.confirmSheet({ title: "Delete option?", message: "Delete " + o["Option"] + " and its cost lines?", submitLabel: "Delete", danger: true }))) return;
            try { await ctx.save("modDelete", { table: "options", id: optionId }, "Deleted"); close(); } catch (err) { toast(err.message, true); }
          }
        });
        if (!editable) $$("input, textarea", form).forEach(i => i.disabled = true);
        total();
      },
      onSubmit: async v => {
        const r = await ctx.save("financial.saveOption", { optionId: optionId || undefined, values: { "Plan ID": planId, "Option": v["Option"], "Chosen": v["Chosen"] === true, "Notes": v["Notes"] || "" }, lines: read(formEl) },
          o ? "Option saved" : "Option added");
        return !!r;
      }
    });
  }

  // Month grid for a year.
  // Reports show whole dollars, always rounded up ($21.01 → $22); totals add up the rounded amounts so
  // the grid adds up across and down.
  const up = v => { const c = Math.round((Number(v) || 0) * 100) / 100; return c > 0 ? Math.ceil(c) : c < 0 ? -Math.ceil(-c) : 0; };
  function roundReport(R) {
    const sum = a => a.reduce((x, y) => x + y, 0);
    const sections = R.sections.map(s => {
      const rows2 = s.rows.map(r => { const cells = r.cells.map(up); return Object.assign({}, r, { cells: cells, total: sum(cells) }); });
      return Object.assign({}, s, { rows: rows2, total: s.total.map((v, i) => rows2.length ? sum(rows2.map(r => r.cells[i])) : up(v)) });
    });
    const inc = sections.find(s => s.kind === "income"), bills = sections.filter(s => s.kind === "bills");
    const remaining = R.remaining.map((v, i) => (inc ? inc.total[i] : 0) - sum(bills.map(b => b.total[i])));
    const other = R.other.map(o => { const cells = o.cells.map(up); return Object.assign({}, o, { cells: cells, total: sum(cells) }); });
    return Object.assign({}, R, { sections: sections, remaining: remaining, remainingTotal: sum(remaining), other: other });
  }
  function viewReport() {
    const y = fin.reportYear || +today().slice(0, 4);
    let R = D().report && D().report.year === y ? D().report : (fin.report && fin.report.year === y ? fin.report : null);
    if (!R) {
      if (!fin.reportLoading) {
        fin.reportLoading = true;
        C.api("financial.report", { year: y }).then(r => { fin.report = r.report; fin.reportLoading = false; C.render(); })
          .catch(err => { fin.reportLoading = false; toast(err.message, true); });
      }
      return { title: "Reports", back: true, html: yearNav(y) + '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    R = roundReport(R);
    const cell = (v, proj) => '<td class="' + (proj ? "proj" : "") + (v < 0 ? " neg" : "") + '">' + (v ? esc(fmt(v)) : "") + '</td>';
    const fmt = v => (v < 0 ? "-" : "") + "$" + Math.round(Math.abs(v)).toLocaleString();
    const curM = R.year === +today().slice(0, 4) ? +today().slice(5, 7) - 1 : -1;
    const head = '<tr><th class="fin-rh">' + R.year + '</th>' + MONTHS.map((m, i) => '<th' + (i === curM ? ' class="cur"' : "") + '>' + m + '</th>').join("") + '<th>Total</th></tr>';
    const linkTo = (s, r) => '#/financial/' + (s.kind === "income" ? "inc" : "bill") + '/' + encodeURIComponent(r.id);
    let body = "";
    R.sections.forEach(s => {
      body += '<tr class="fin-grp"><th class="fin-rh">' + esc(s.name) + '</th>' + s.total.map(v => cell(v)).join("") + cell(s.total.reduce((a, b) => a + b, 0)) + '</tr>';
      s.rows.forEach(r => { body += '<tr><th class="fin-rh fin-item"><a href="' + linkTo(s, r) + '">' + esc(r.name) + '</a></th>' + r.cells.map((v, i) => cell(v, r.proj[i])).join("") + cell(r.total) + '</tr>'; });
    });
    body += '<tr class="fin-grp fin-rem"><th class="fin-rh">Remaining</th>' + R.remaining.map(v => cell(v)).join("") + cell(R.remainingTotal) + '</tr>';
    const table = '<div class="fin-gridwrap fin-desk"><table class="fin-grid"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
    const other = R.other.length ? section("Other modules", '<div class="fin-gridwrap fin-desk"><table class="fin-grid"><thead>' + head + '</thead><tbody>' +
      R.other.map(o => '<tr><th class="fin-rh fin-item">' + esc(o.name) + '</th>' + o.cells.map(v => cell(v)).join("") + cell(o.total) + '</tr>').join("") + '</tbody></table></div>' +
      '<p class="hint">Logged in those modules; shown on their own so nothing counts twice.</p>') : "";
    // Start the grid scrolled to this month (the months before it are often empty).
    setTimeout(() => $$(".fin-gridwrap").forEach(w => { const th = $("th.cur", w); if (th && !w.dataset.scrolled) { w.dataset.scrolled = "1"; w.scrollLeft = Math.max(0, th.offsetLeft - $(".fin-rh", w).offsetWidth - 8); } }), 0);
    const html = yearNav(y) + (R.sections.some(s => s.rows.length) ? table + reportList(R) : '<div class="card"><div class="empty">Nothing for ' + R.year + ' yet.</div></div>') +
      '<p class="hint">Whole dollars, rounded up. Remaining = income minus every bill group. <span class="proj-key">Gray</span> amounts are projected from the schedule (no entry made yet). Skipped entries count as $0.</p>' + other;
    return { title: "Reports", back: true, html: html };
  }
  // Phones: each line shows its year total; tap it to see the months as rows.
  function reportList(R) {
    const fmt = v => (v < 0 ? "-" : "") + "$" + Math.round(Math.abs(v)).toLocaleString();
    const sum = a => a.reduce((x, y) => x + y, 0);
    const line = (key, name, cells, proj, total, cls, href) => {
      const open = !!fin.openRows[key];
      return '<div class="fin-ml ' + (cls || "") + (open ? " open" : "") + '"><button class="fin-ml-row" data-fin="row" data-key="' + esc(key) + '" aria-expanded="' + open + '">' +
        '<span class="fin-ml-name">' + esc(name) + '</span><span class="fin-ml-tot' + (total < 0 ? " neg" : "") + '">' + esc(fmt(total)) + '</span><span class="fin-ml-chev" aria-hidden="true">' + ICONS.next + '</span></button>' +
        (open ? '<div class="fin-ml-months">' + cells.map((v, i) => '<div class="' + (proj && proj[i] ? "proj" : "") + (v < 0 ? " neg" : "") + '"><span>' + MONTHS[i] + '</span><span>' + (v ? esc(fmt(v)) : "–") + '</span></div>').join("") +
          (href ? '<a class="fin-ml-link" href="' + href + '">Open</a>' : "") + '</div>' : "") + '</div>';
    };
    let out = "";
    R.sections.forEach(s => {
      out += '<div class="card fin-mlcard">' + line("g:" + s.name, s.name, s.total, null, sum(s.total), "grp") +
        s.rows.map(r => line("r:" + r.id, r.name, r.cells, r.proj, r.total, "item", "#/financial/" + (s.kind === "income" ? "inc" : "bill") + "/" + encodeURIComponent(r.id))).join("") + '</div>';
    });
    out += '<div class="card fin-mlcard">' + line("remaining", "Remaining", R.remaining, null, R.remainingTotal, "grp rem") + '</div>';
    if (R.other.length) out += '<h3 class="fin-ml-h">Other modules</h3><div class="card fin-mlcard">' + R.other.map(o => line("o:" + o.name, o.name, o.cells, null, o.total, "item")).join("") + '</div>';
    return '<div class="fin-mlist">' + out + '</div>';
  }
  const yearNav = y => '<div class="fin-yearnav"><button class="btn" data-fin="year" data-y="' + (y - 1) + '" aria-label="Previous year">‹</button><b>' + y + '</b><button class="btn" data-fin="year" data-y="' + (y + 1) + '" aria-label="Next year">›</button></div>';

  function viewLists() {
    const names = [["Group", "Groups (Expenses, Non-Essential, Savings…) — Sort sets their order"], ["Category", "Bill categories"], ["Person", "Paid by / account owner"]];
    const kinds = ((ctx.schema("accounts").fields.find(f => f.name === "Kind") || {}).options || []), on = D().paidFromKinds || [];
    const paidFrom = C.isAdmin() && Array.isArray(D().paidFromKinds) ? section("Paid From shows these account kinds", '<div class="card fin-pf">' + kinds.map(k => '<label class="check"><input type="checkbox" data-fin-pf value="' + esc(k) + '"' + (on.indexOf(k) !== -1 ? " checked" : "") + '> ' + esc(k) + '</label>').join("") +
      '<div class="hint">Admins only. A bill already paid from another kind keeps it.</div></div>') : "";
    const nm = Number(D().nextMonthDays) || 7;
    const nextMonth = C.isAdmin() && D().nextMonthDays !== undefined ? section("Income that counts toward next month", '<div class="card fin-pf"><label for="fin_nm">A payment in the last</label>' +
      '<select id="fin_nm" data-fin-nm>' + Array.from({ length: 15 }, (_, i) => i + 1).map(n => '<option value="' + n + '"' + (n === nm ? " selected" : "") + '>' + plural(n, "day") + '</option>').join("") + '</select><span>of a month counts in the next month.</span>' +
      '<div class="hint">For income sources with “Counts toward next month” ticked. Admins only.</div></div>') : "";
    return { title: "Dropdown lists", back: true, html: '<div class="card list">' + names.map(n => '<a class="list-item" href="#/financial/list/' + encodeURIComponent(n[0]) + '"><span class="thumb">' + IC.tag + '</span><div class="body"><div class="title">' + esc(n[0]) + '</div>' +
      '<div class="sub">' + esc(listVals(n[0]).join(", ") || n[1]) + '</div></div><span class="thumb">' + ICONS.next + '</span></a>').join("") + '</div>' + paidFrom + nextMonth };
  }

  function view(args) {
    M.current = ctx;
    if (fin.error) return { title: "Financial", back: true, html: '<div class="card"><div class="empty">' + esc(fin.error) + '</div></div><div class="actions"><button class="btn" data-fin="retry">Try again</button></div>' };
    if (!fin.data) {
      if (!fin.loading) load();
      return { title: "Financial", back: true, html: '<div class="card"><div class="empty"><div class="spinner"></div></div></div>' };
    }
    switch (args[0] || "") {
      case "bills": return viewItems(KINDS.bills);
      case "bill": return viewItem(KINDS.bills, args[1]);
      case "income": return viewItems(KINDS.income);
      case "inc": return viewItem(KINDS.income, args[1]);
      case "loans": return viewLoans();
      case "loan": return viewLoan(args[1]);
      case "accounts": return viewAccounts();
      case "promo": return viewPromo(args[1]);
      case "balances": return viewBalUpdate();
      case "paid": return viewPaidAmounts();
      case "lookup": return viewLookup();
      case "plans": return viewPlans();
      case "plan": return viewPlan(args[1]);
      case "report": return viewReport();
      case "lists": return viewLists();
      case "list": return M.listView(ctx, { table: "lists", list: args[1], title: args[1], sub: r => args[1] === "Group" && r["Sort"] !== "" ? "Order " + r["Sort"] : "",
        sort: args[1] === "Group" ? ((a, b) => (Number(a["Sort"]) || 999) - (Number(b["Sort"]) || 999)) : undefined });
      case "deleted": return M.deletedView(ctx);
      default: return viewHome();
    }
  }
  C.registerModule("financial", view, () => { fin.data = null; fin.loading = false; fin.report = null; fin.days = null; M.clearDeleted("financial"); });

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  document.addEventListener("click", async e => {
    if (e.target.closest("[data-act='refresh']") && C.parseRoute().name === "financial") { fin.data = null; fin.report = null; M.clearDeleted("financial"); }
    // Balance tile details: tap opens (no redraw), tap again or anywhere else closes.
    const popTile = e.target.closest("[data-fin-pop]");
    if (!e.target.closest(".fin-pop")) $$(".fin-bal-tile.open").forEach(x => { if (x !== popTile) { x.classList.remove("open"); x.setAttribute("aria-expanded", "false"); } });
    if (popTile && !e.target.closest(".fin-pop")) {
      const on = popTile.classList.toggle("open"); popTile.setAttribute("aria-expanded", String(on));
      if (on) { const pop = popTile.querySelector(".fin-pop"); pop.classList.toggle("left", popTile.getBoundingClientRect().left > window.innerWidth / 2); C.reveal(pop, popTile); }
      return;
    }
    const el = e.target.closest("[data-fin]");
    if (!el || el.tagName === "SELECT" || C.parseRoute().name !== "financial") return;
    const d = el.dataset;
    switch (d.fin) {
      case "retry": fin.error = ""; C.render(); break;
      case "mview": fin.monthView = Number(d.v) || 0; C.render(); break;
      case "toggle": {
        fin.open[d.key] = !fin.open[d.key]; C.render();
        if (fin.open[d.key]) {
          // The first line that just appeared: an institution's first account, an account's first card,
          // or the first entry of a limit history / promotions list.
          const t = document.querySelector('[data-fin="toggle"][data-key="' + CSS.escape(d.key) + '"]');
          const box = t && (t.closest(".fin-lim") || t.closest(".fin-acct") || t.closest(".fin-inst"));
          const first = box && (box.classList.contains("fin-lim") ? box.querySelector(".fin-lim-list > *") : box.classList.contains("fin-acct") ? box.querySelector(".fin-cards > *") || t : box.querySelector(".fin-acct"));
          C.reveal(first, t);
        }
        break;
      }
      case "bal-toggle": case "bal-all": {
        if (d.fin === "bal-toggle") fin.balShut[d.key] = !fin.balShut[d.key];
        else ["cash", "cards", "loans", "other", "promos"].forEach(k => { fin.balShut[k] = !d.open; });
        try { localStorage.setItem("hh_fin_balshut", JSON.stringify(fin.balShut)); } catch (e) { /* storage off */ }
        C.render();
        if (d.fin === "bal-toggle" && !fin.balShut[d.key]) {
          const h = document.querySelector('[data-fin="bal-toggle"][data-key="' + CSS.escape(d.key) + '"]');
          C.reveal(h && h.nextElementSibling, h);
        }
        break;
      }
      case "view-reset": fin.acctView = { who: "", sort: fin.acctView.sort, hideZero: false }; try { localStorage.setItem("hh_fin_acctview", JSON.stringify(fin.acctView)); } catch (x) { /* storage off */ } C.render(); break;
      case "add-paybill": { const a = byId("accounts", d.id); if (a) addPayBill(a); break; }
      case "add-balhist": {
        const a = byId("accounts", d.id);
        fin.open["b:" + d.id] = true;
        M.recordForm(ctx, "balhist", "", { prefill: { "Account ID": d.id }, hide: ["Account ID"], title: "Past balance · " + ((a || {})["Nickname"] || "") });
        break;
      }
      case "pa-save": {
        const updates = $$(".fin-pa-row").map(r => { const i = r.querySelector('[data-pa="amt"]'); return i ? { id: r.dataset.id, amount: i.value.trim(), orig: i.dataset.orig } : null; })
          .filter(u => u && u.amount !== u.orig);
        if (updates.some(u => u.amount === "")) { toast("An amount is blank – type what was paid (0 if nothing).", true); break; }
        if (!updates.length) { toast("Nothing changed.", true); break; }
        el.disabled = true;
        try {
          const r = await ctx.save("financial.setAmounts", { updates: updates.map(u => ({ id: u.id, amount: u.amount })) }, res => plural(res.updated || 0, "amount") + " saved");
          if (r) C.render();
        } catch (err) { toast(err.message, true); } finally { el.disabled = false; }
        break;
      }
      case "bu-save": {
        const updates = $$(".fin-bu-row").map(r => ({ id: r.dataset.id, balance: r.querySelector('[data-bu="bal"]').value, date: r.querySelector('[data-bu="date"]').value })).filter(u => u.balance !== "");
        if (!updates.length) { toast("Type at least one balance.", true); break; }
        el.disabled = true;
        try {
          const r = await ctx.save("financial.setBalances", { updates: updates }, res => plural(res.updated || 0, "balance") + " saved");
          if (r) location.hash = "#/financial/accounts";
        } catch (err) { toast(err.message, true); } finally { el.disabled = false; }
        break;
      }
      case "add-promo": {
        const a = byId("accounts", d.id);
        fin.open["p:" + d.id] = true;
        M.recordForm(ctx, "promos", "", { prefill: { "Account ID": d.id, "Purchase Date": M.isoDay(new Date()) }, hide: ["Account ID", "Balance", "Balance Date", "Status"], title: "Add promo · " + ((a || {})["Nickname"] || "") });
        break;
      }
      case "add-promopay": {
        const p = byId("promos", d.id), s = promoSt(d.id);
        M.recordForm(ctx, "promopays", "", { prefill: { "Promo ID": d.id, "Date": M.isoDay(new Date()), "Amount": s.monthly || "" }, hide: ["Promo ID"], title: "Log payment · " + ((p || {})["Description"] || "") });
        break;
      }
      case "promo-balance": {
        const p = byId("promos", d.id);
        if (!p) break;
        const keep = ["Balance", "Balance Date"];
        M.recordForm(ctx, "promos", d.id, { hide: ctx.schema("promos").fields.map(f => f.name).filter(n => keep.indexOf(n) === -1), prefill: {}, title: "Update balance · " + p["Description"] });
        break;
      }
      case "add-limit": {
        const a = byId("accounts", d.id);
        fin.open["l:" + d.id] = true;
        M.recordForm(ctx, "limits", "", { prefill: { "Account ID": d.id, "Date": M.isoDay(new Date()) }, hide: ["Account ID"], title: "Limit change · " + ((a || {})["Nickname"] || "") });
        break;
      }
      case "inst-all": rows("institutions").forEach(i => { fin.open["i:" + i["Institution ID"]] = !!d.open; }); C.render(); break;
      case "lk-clear": {
        const box = el.closest(".fin-lookup"), i = box.querySelector("[data-fin-lookup]");
        i.value = ""; fin.lk = ""; el.hidden = true; box.querySelector(".fin-lk-out").innerHTML = box.classList.contains("big") ? lookupResults("") : ""; i.focus();
        break;
      }
      case "mark": mark(d.table, d.id, d.to); break;
      case "all-history": fin.allHistory[d.id] = true; C.render(); break;
      case "add-entry": {
        const K = KINDS[d.kind], it = byId(K.items, d.id);
        M.recordForm(ctx, K.entries, "", { prefill: { [K.id]: d.id, "Due Date": today(), "Amount": it ? it["Amount"] : "", "Status": K.open }, hide: [K.id], title: "One-off entry · " + (it ? it["Name"] : "") });
        break;
      }
      case "add-account": fin.open["i:" + d.id] = true; M.recordForm(ctx, "accounts", "", { prefill: { "Institution ID": d.id }, title: "Add account · " + instName(d.id) }); break;
      case "add-card": { fin.open["a:" + d.id] = true; const a = byId("accounts", d.id); M.recordForm(ctx, "cards", "", { prefill: { "Account ID": d.id, "Cardholder": String((a || {})["Owners"] || "").split(",")[0] || C.state.me.id }, hide: ["Account ID"], title: "Add card · " + ((a || {})["Nickname"] || "") }); break; }
      case "add-loanpay": M.recordForm(ctx, "loanpays", "", { prefill: { "Loan ID": d.id, "Date": today() }, hide: ["Loan ID"], title: "Extra payment / adjustment" }); break;
      case "add-option": optionForm(d.id, ""); break;
      case "edit-option": { const o = byId("options", d.id); if (o) optionForm(o["Plan ID"], d.id); break; }
      case "year": fin.reportYear = +d.y; C.render(); break;
      case "row": fin.openRows[d.key] = !fin.openRows[d.key]; C.render(); break;
      case "default-days":
        try {
          C.busy(true);
          const r = await C.api("financial.setDays", { module: "financial", days: fin.days });
          D().days = r.days; toast("Saved as your default"); C.render();
        } catch (err) { toast(err.message, true); } finally { C.busy(false); }
        break;
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") $$(".fin-bal-tile.open").forEach(x => { x.classList.remove("open"); x.setAttribute("aria-expanded", "false"); });
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-fin-pop]")) { e.preventDefault(); e.target.click(); return; }
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target.closest && e.target.closest("[data-fin='edit-option']");
    if (el) { e.preventDefault(); el.click(); }
  });
  document.addEventListener("input", e => {
    const i = e.target.closest && e.target.closest("[data-fin-lookup]");
    if (!i || !fin.data) return;
    const box = i.closest(".fin-lookup");
    fin.lk = i.value; fin.lkHash = location.hash;
    box.querySelector('[data-fin="lk-clear"]').hidden = !i.value;
    box.querySelector(".fin-lk-out").innerHTML = i.value.trim() || box.classList.contains("big") ? lookupResults(i.value) : "";
  });
  // Update paid amounts: outline the boxes that differ from what's saved.
  document.addEventListener("input", e => {
    const t = e.target;
    if (t && t.matches && t.matches('.fin-pa-row [data-pa="amt"]')) t.classList.toggle("changed", t.value.trim() !== t.dataset.orig);
  });
  document.addEventListener("change", async e => {
    const t = e.target;
    if (!t || !t.matches || C.parseRoute().name !== "financial") return;
    if (t.matches("[data-fin='days']")) { fin.days = +t.value; C.render(); }
    if (t.matches("[data-fin-pa-sort]")) {
      // Keep anything already typed in while re-sorting.
      const typed = {}; $$(".fin-pa-row [data-pa]").forEach(i => typed[i.closest(".fin-pa-row").dataset.id] = i.value);
      fin.paidSort = t.value; try { localStorage.setItem("hh_fin_paidsort", t.value); } catch (x) { /* storage off */ }
      C.render();
      $$(".fin-pa-row [data-pa]").forEach(i => { const v = typed[i.closest(".fin-pa-row").dataset.id]; if (v !== undefined) { i.value = v; i.classList.toggle("changed", v.trim() !== i.dataset.orig); } });
    }
    if (t.matches("[data-fin-pa-days], [data-fin-pa-from]")) {
      const days = t.matches("[data-fin-pa-days]");
      if ($$(".fin-pa-row [data-pa]").some(i => i.value.trim() !== i.dataset.orig) && !(await M.confirmSheet({ title: "Discard changes?", message: "Amounts you've changed here aren't saved yet. Show different payments anyway?", submitLabel: "Discard", danger: true }))) { t.value = days ? String(fin.paidDays) : fin.paidFrom; return; }
      if (days) { fin.paidDays = Number(t.value) || 30; try { localStorage.setItem("hh_fin_paiddays", String(fin.paidDays)); } catch (x) { /* storage off */ } }
      else { fin.paidFrom = t.value; try { localStorage.setItem("hh_fin_paidfrom", t.value); } catch (x) { /* storage off */ } }
      C.render();
    }
    if (t.matches("[data-fin-bu-sort]")) {
      // Keep anything already typed in while re-sorting.
      const typed = {}; $$(".fin-bu-row").forEach(r => typed[r.dataset.id] = [r.querySelector('[data-bu="bal"]').value, r.querySelector('[data-bu="date"]').value]);
      fin.buSort = t.value; try { localStorage.setItem("hh_fin_busort", t.value); } catch (x) { /* storage off */ }
      C.render();
      $$(".fin-bu-row").forEach(r => { const v = typed[r.dataset.id]; if (v) { r.querySelector('[data-bu="bal"]').value = v[0]; r.querySelector('[data-bu="date"]').value = v[1]; } });
    }
    if (t.matches("[data-fin-view]")) {
      fin.acctView[t.dataset.finView] = t.type === "checkbox" ? t.checked : t.value;
      try { localStorage.setItem("hh_fin_acctview", JSON.stringify(fin.acctView)); } catch (x) { /* storage off */ }
      C.render();
    }
    if (t.matches("[data-fin='method']")) { fin.method[t.dataset.id] = t.value; C.render(); }
    if (t.matches("[data-fin-nm]")) ctx.save("financial.setNextMonth", { days: +t.value }, "Saved").catch(err => { toast(err.message, true); C.render(); });
    if (t.matches("[data-fin-pf]")) {
      const kinds = $$("[data-fin-pf]").filter(x => x.checked).map(x => x.value);
      if (!kinds.length) { t.checked = true; toast("Keep at least one account kind.", true); return; }
      ctx.save("financial.setPaidFrom", { kinds: kinds }, "Paid From updated").catch(err => { toast(err.message, true); C.render(); });
    }
  });
})();
