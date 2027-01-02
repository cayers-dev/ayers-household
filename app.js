/* Ayers Household - mobile web app (Core)
 * Talks to the Apps Script API (config.js -> apiUrl) with a Google sign-in, then the app's own session.
 * Access comes from the Core sheet: Users (Admin box) and Permissions (role per module / area).
 * Same look and behaviour as Ayers Aquariums.
 */
(function () {
  "use strict";

  const CFG = window.HH_CONFIG || {};
  const TOKEN_KEY = "hh_id_token";     // Google sign-in pass (only until the server gives a session)
  const SESSION_KEY = "hh_session";    // the app's own session: { token, exp }
  const APP_VERSION = "120";
  const SESSION_HOURS = 24;            // signed out after this long without use (same as Api.gs sessionMinutes)

  const state = {
    token: null, session: null, sessionExp: 0,
    me: null, modules: [], roles: [], roleCan: {}, dueSoon: [], tasks: [], admin: null,
    booting: false, authMessage: "", notAllowedEmail: "", gisReady: false,
    log: null, logModule: "", logLoading: false,
    permEdit: null          // unsaved permission picks on the Permissions screen: { userId, picks: { "module/area": role } }
  };

  // ------------------------------------------------------------------
  // Utilities
  // ------------------------------------------------------------------
  const esc = v => String(v === null || v === undefined ? "" : v)
    .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const plural = (k, one, many) => k + " " + (k === 1 ? one : (many || one + "s"));
  function parseJwt(t) {
    try {
      const p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const json = decodeURIComponent(atob(p).split("").map(c => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join(""));
      return JSON.parse(json);
    } catch (e) { return null; }
  }
  function tokenValid(t) {
    const p = t && parseJwt(t);
    return !!(p && p.exp && p.exp * 1000 > Date.now() + 60 * 1000);
  }
  function fmtStamp(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/.exec(String(s || ""));
    if (!m) return s || "";
    const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) +
      (m[4] ? " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "");
  }
  let toastTimer;
  function toast(msg, isError) {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "show" + (isError ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = ""; }, isError ? Math.min(12000, Math.max(4500, String(msg).length * 60)) : 2200);
  }

  // ------------------------------------------------------------------
  // Pop-ups: while one is open, everything behind it is inert, Tab stays inside,
  // and focus goes back where it was when it closes.
  // ------------------------------------------------------------------
  const modals = [];
  function modalOpen(el, focusEl) {
    const inerted = [];
    Array.from(document.body.children).forEach(c => {
      if (c === el || c.id === "toast" || c.tagName === "SCRIPT" || c.inert) return;
      c.inert = true; inerted.push(c);
    });
    modals.push({ el: el, inerted: inerted, prev: document.activeElement });
    const target = focusEl || el;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    el.addEventListener("keydown", e => {
      if (e.key !== "Tab") return;
      const items = $$('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', el)
        .filter(x => x.offsetParent !== null && !x.closest("[hidden]"));
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement) || document.activeElement === target)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }
  new MutationObserver(() => {
    for (let i = modals.length - 1; i >= 0; i--) {
      const m = modals[i];
      if (document.body.contains(m.el)) continue;
      m.inerted.forEach(c => { c.inert = false; });
      modals.splice(i, 1);
      if (i === modals.length && m.prev && document.body.contains(m.prev) && !m.prev.closest("[inert]")) {
        try { m.prev.focus({ preventScroll: true }); } catch (e) { /* gone */ }
      }
    }
  }).observe(document.body, { childList: true });

  function busy(on) {
    let el = $(".busy");
    if (on && !el) {
      el = document.createElement("div");
      el.className = "busy";
      el.setAttribute("role", "alert"); el.setAttribute("aria-label", "Working");
      el.innerHTML = '<div class="busy-box"><div class="spinner"></div></div>';
      document.body.appendChild(el);
      modalOpen(el, $(".busy-box", el));
    } else if (!on && el) el.remove();
  }

  // ------------------------------------------------------------------
  // Icons (same drawing style as Ayers Aquariums)
  // ------------------------------------------------------------------
  const svg = (body, w) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  const ICONS = {
    home: svg('<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>'),
    back: svg('<path d="M15 18l-6-6 6-6"/>', 2.2),
    next: svg('<path d="M9 18l6-6-6-6"/>', 2.2),
    refresh: svg('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>', 2),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 2.2),
    plus: svg('<path d="M12 5v14M5 12h14"/>', 2.2),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>', 2.6),
    account: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>'),
    users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.8c1.8.7 3 2.5 3.5 5.2"/>'),
    lock: svg('<rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
    admin: svg('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.4-7.5 9.5-4.3-1.1-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2 2 4-4"/>'),
    grid: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
    link: svg('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>'),
    sheet: svg('<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 9h16M4 14.5h16M10 9v11.5"/>'),
    folder: svg('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'),
    code: svg('<path d="M8.5 8L4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13"/>'),
    history: svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 7.5V12l3 2"/>'),
    clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    // Module icons
    vehicles: svg('<path d="M5 16V11.5l1.8-4.2A2 2 0 0 1 8.6 6h6.8a2 2 0 0 1 1.8 1.3L19 11.5V16"/><path d="M3.5 16h17v2.5h-17z"/><path d="M5 11.5h14"/><circle cx="7.5" cy="14" r=".6"/><circle cx="16.5" cy="14" r=".6"/>'),
    hockey: svg('<path d="M15 3L8.5 16.5"/><path d="M8.5 16.5H4.5a1.5 1.5 0 0 0 0 3h5.2a2 2 0 0 0 1.8-1.1L13 15"/><ellipse cx="18" cy="18.5" rx="3" ry="1.5"/>'),
    inventory: svg('<path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4"/><path d="M12 11.5v9"/>'),
    financial: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/>'),
    tasks: svg('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>'),
    work: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M3 12.5h18"/>'),
    homeMaint: svg('<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M14.5 12.5a2.5 2.5 0 0 0-3.3 3.2l-2.2 2.2 1.1 1.1 2.2-2.2a2.5 2.5 0 0 0 3.2-3.3l-1.4 1.4-1.2-.3-.3-1.2z"/>'),
    shopping: svg('<path d="M4 7h16l-1.6 11.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8.5 7V5.5a3.5 3.5 0 0 1 7 0V7"/>'),
    insurance: svg('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2 2 4-4"/>'),
    drinks: svg('<path d="M6 3.5h12l-1.5 7a4.6 4.6 0 0 1-9 0z"/><path d="M12 15v5.5M8.5 20.5h7"/>'),
    gifts: svg('<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8.5h14V12M12 8v12.5"/><path d="M12 8C9 8 7 6.8 7 5.2S9.5 3 12 8c2.5-5 5-4.4 5-2.8S15 8 12 8z"/>'),
    collectibles: svg('<rect x="3.5" y="10" width="17" height="10.5" rx="1.5"/><path d="M3.5 14h17"/><path d="M8 10V6.5a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 6.5V10"/><path d="M10.5 17h3"/>'),
    electrical: svg('<rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M12.8 6.5L9.5 12.5h3l-1.3 5 3.3-6h-3z"/>'),
    pets: svg('<ellipse cx="12" cy="16" rx="4.2" ry="3.4"/><circle cx="6.2" cy="10.6" r="1.8"/><circle cx="9.4" cy="6.8" r="1.8"/><circle cx="14.6" cy="6.8" r="1.8"/><circle cx="17.8" cy="10.6" r="1.8"/>')
  };
  const MODULE_ICON = { vehicles: "vehicles", hockey: "hockey", inventory: "inventory", financial: "financial",
                        tasks: "tasks", work: "work", home: "homeMaint", shopping: "shopping", pets: "pets", drinks: "drinks", insurance: "insurance", gifts: "gifts", collectibles: "collectibles", electrical: "electrical" };
  const moduleIcon = key => ICONS[MODULE_ICON[key]] || ICONS.grid;
  // A module whose key would clash with an app screen gets its own route ("home" is the Home screen).
  const MODULE_ROUTE = { home: "house" };
  const routeOf = key => MODULE_ROUTE[key] || key;
  const moduleOfRoute = r => Object.keys(MODULE_ROUTE).find(k => MODULE_ROUTE[k] === r) || r;

  // What each role means, in plain words (Permissions screen and Account).
  const ROLE_TEXT = {
    "Admin": "Everything in every module, plus users, permissions, permanent deletes and restoring deleted items.",
    "Editor": "Add, edit, inactivate and delete any record; add new dropdown values.",
    "Data Entry": "Add records using existing dropdown values; edit or delete only what they added.",
    "Viewer": "See everything, change nothing.",
    "No Access": "Hidden."
  };
  const isAdmin = () => !!(state.me && state.me.admin);

  // ------------------------------------------------------------------
  // Server calls
  // ------------------------------------------------------------------
  async function api(action, payload) {
    const useSession = !!(state.session && state.sessionExp > Date.now() + 30 * 1000);
    if (!useSession && !(state.token && tokenValid(state.token))) {
      const e = new Error("You were signed out after " + SESSION_HOURS + " hours without using the app. Please sign in again.");
      e.code = "AUTH"; throw e;
    }
    let res;
    try {
      res = await fetch(CFG.apiUrl, {
        method: "POST",
        body: JSON.stringify(Object.assign({ action: action }, useSession ? { session: state.session } : { idToken: state.token }, payload || {}))
      });
    } catch (err) {
      const e = new Error("Can't reach the server. Check your connection and try again.");
      e.code = "NETWORK"; throw e;
    }
    let json;
    try { json = await res.json(); } catch (err) {
      const e = new Error("The server sent an unexpected response."); e.code = "ERROR"; throw e;
    }
    if (json && json.session) setSession(json.session);
    if (json && json.fileSigs) window.HH_FILESIGS = Object.assign(window.HH_FILESIGS || {}, json.fileSigs);   // signed picture links
    if (json && json.perm) notePerm(json.perm);
    if (!json.ok) {
      const e = new Error(json.message || "Something went wrong.");
      e.code = json.code; e.email = json.email; e.confirm = json.confirm; throw e;
    }
    return json;
  }

  // ---------- Access changes reach open apps ----------
  // Every reply carries a fingerprint of the person's permissions. When it changes
  // (an admin changed their access), module screens drop what they loaded and reload.
  // Besides every reply, a light check runs when the screen changes (at most every 30 seconds).
  const MODULE_RESETS = {};
  let lastPermCheck = 0;
  function notePerm(p) {
    if (!state.permStamp) { state.permStamp = p; return; }
    if (p === state.permStamp) return;
    state.permStamp = p;
    Object.keys(MODULE_RESETS).forEach(k => { try { MODULE_RESETS[k](); } catch (e) { /* ignore */ } });
    toast("Your access has changed. The app has updated.");
    setTimeout(refreshInBackground, 0);
  }
  function checkPerms(force) {
    if (!state.me || document.visibilityState !== "visible") return;
    if (!force && Date.now() - lastPermCheck < 30000) return;
    lastPermCheck = Date.now();
    api("whoami").catch(err => { if (err.code === "AUTH") lockIfExpired(true); });
  }
  // Checked at sign-in (every reply carries it) and whenever the screen changes; no timer.
  window.addEventListener("hashchange", () => { if (!lockIfExpired()) checkPerms(); });

  // ---------- Signed out after 24 hours without use ----------
  // The session lasts SESSION_HOURS from the last time the app talked to the server. When it runs out
  // the app closes to the sign-in screen right away (on a timer, and the moment it's opened or
  // brought back), instead of leaving the old screen up until something fails. The screen you
  // were on is kept, so signing in goes straight back to it. An open form keeps its entries:
  // a sign-in box appears over it instead.
  const EXPIRED_MSG = "You were signed out after " + SESSION_HOURS + " hours without using the app. Sign in to pick up where you left off.";
  let reauthAsked = false;   // the sign-in box over a form is offered once ("Not now" lets you keep working)
  function sessionLive() {
    return !!((state.session && state.sessionExp > Date.now() + 5 * 1000) || (state.token && tokenValid(state.token)));
  }
  function lockIfExpired(force) {
    if (!state.me || state.booting) return false;
    if (!force && sessionLive()) return false;
    if ($(".sheet-backdrop")) { if (!reauthAsked) { reauthAsked = true; clearToken(); if (!$(".reauth")) showReauth(EXPIRED_MSG); } return true; }
    clearToken();
    $$(".reauth, .file-viewer, .vc-upload").forEach(el => el.remove());
    Object.keys(MODULE_RESETS).forEach(k => { try { MODULE_RESETS[k](); } catch (e) { /* ignore */ } });
    state.me = null; state.admin = null; state.log = null; state.authMessage = EXPIRED_MSG;
    render();
    return true;
  }
  setInterval(() => lockIfExpired(), 20 * 1000);
  ["focus", "pageshow"].forEach(ev => window.addEventListener(ev, () => lockIfExpired()));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") lockIfExpired(); });
  // A tap on the old screen after the time is up goes to sign-in instead of doing anything.
  ["click", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, e => {
    if (state.me && !sessionLive() && !$(".sheet-backdrop") && !(e.target.closest && e.target.closest(".reauth"))) {
      if (lockIfExpired()) { e.preventDefault(); e.stopPropagation(); }
    }
  }, { capture: true, passive: false }));

  function handleError(err) {
    if (err.code === "AUTH" && state.me && $(".sheet-backdrop")) { clearToken(); showReauth(err.message); return; }
    if (err.code === "AUTH" || err.code === "SETUP") {
      clearToken(); state.me = null; state.authMessage = err.message; render();
    } else if (err.code === "NOT_ALLOWED") {
      clearToken(); forgetBoot(); state.me = null; state.notAllowedEmail = err.email || "";
      if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
      render();
    } else {
      toast(err.message, true);
    }
  }

  function authStop(err) {
    handleError(err);
    if (err.code === "AUTH" && state.me) throw new Error("Your sign-in expired. Sign in again (your entries are kept), then tap Save.");
    return true;
  }

  function showReauth(msg) {
    if ($(".reauth")) return;
    const el = document.createElement("div");
    el.className = "reauth";
    el.innerHTML = '<div class="reauth-box"><h3>Sign in to continue</h3><p>' + esc(msg || "Your sign-in expired.") + '</p>' +
      '<p class="hint">What you entered is kept. After signing in, tap Save again.</p><div class="reauth-btn"></div>' +
      '<button type="button" class="btn" data-reauth-close>Not now</button></div>';
    document.body.appendChild(el);
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    modalOpen(el, $(".reauth-box", el));
    $("[data-reauth-close]", el).addEventListener("click", () => el.remove());
    if (window.google && google.accounts && state.gisReady) {
      google.accounts.id.renderButton($(".reauth-btn", el), { theme: "filled_blue", size: "large", text: "signin_with", shape: "pill" });
      google.accounts.id.prompt();
    } else {
      $(".reauth-btn", el).innerHTML = '<p class="form-error-inline">Google sign-in didn’t load. Check your connection.</p>';
    }
  }

  // The last Home data is kept on this device for when the server can't be reached
  // (it's cleared when you sign out).
  const BOOT_KEY = "hh_boot";
  function saveBoot(r) {
    try { localStorage.setItem(BOOT_KEY, JSON.stringify({ at: Date.now(), email: String(r.user.email || "").toLowerCase(), data: r })); } catch (e) { /* storage full or off */ }
  }
  function cachedBoot(email) {
    try {
      const c = JSON.parse(localStorage.getItem(BOOT_KEY) || "null");
      if (!c || !c.data || !c.data.user || Date.now() - c.at > 14 * 86400000) return null;
      if (email && c.email !== String(email).toLowerCase()) return null;
      return c.data;
    } catch (e) { return null; }
  }
  function forgetBoot() { try { localStorage.removeItem(BOOT_KEY); } catch (e) { /* ignore */ } }

  function applyBootstrap(r) {
    saveBoot(r);
    state.me = r.user;
    state.modules = r.modules || [];
    state.roles = r.roles || ["Editor", "Data Entry", "Viewer", "No Access"];
    state.roleCan = r.roleCan || {};
    state.dueSoon = r.dueSoon || [];
    state.tasks = r.tasks || [];
    state.taskDays = r.taskDays || 7;
    state.admin = r.admin || null;
  }

  async function refresh(silent) {
    try {
      if (!silent) busy(true);
      applyBootstrap(await api("bootstrap", silent ? {} : { fresh: true }));
      state.log = null;
      render();
      if (!silent) toast("Up to date");
      pullGoogleTasks();
    } catch (err) { handleError(err); } finally { busy(false); }
  }

  // Saves, then reloads in the background (thin bar at the top meanwhile).
  async function write(action, payload, successMsg) {
    busy(true);
    let res;
    try { res = await api(action, payload); }
    catch (err) {
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) return authStop(err);
      throw err;
    } finally { busy(false); }
    toast((typeof successMsg === "function" ? successMsg(res) : successMsg) || "Saved");
    refreshInBackground();
    return res || true;
  }

  let syncSeq = 0;
  async function refreshInBackground(failMsg) {
    const mine = ++syncSeq;
    document.body.classList.add("syncing");
    try {
      const data = await api("bootstrap");
      if (mine !== syncSeq) return;
      applyBootstrap(data);
      render();
    } catch (err) {
      if (mine !== syncSeq) return;
      if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) handleError(err);
      else toast(typeof failMsg === "string" ? failMsg : "Saved, but the screen couldn’t refresh. Tap refresh to update.", true);
    } finally {
      if (mine === syncSeq) document.body.classList.remove("syncing");
    }
  }

  // ------------------------------------------------------------------
  // Auth
  // ------------------------------------------------------------------
  function setToken(t) { reauthAsked = false; state.token = t; try { localStorage.setItem(TOKEN_KEY, t); } catch (e) { /* storage off */ } }
  function clearToken() {
    state.token = null; state.session = null; state.sessionExp = 0;
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }
  function setSession(token) {
    reauthAsked = false;
    state.session = token; state.sessionExp = Date.now() + (SESSION_HOURS * 60 - 1) * 60 * 1000;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ token: token, exp: state.sessionExp })); } catch (e) { /* storage off */ }
  }
  function loadSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (s && s.token && s.exp > Date.now()) { state.session = s.token; state.sessionExp = s.exp; }
    } catch (e) { /* ignore */ }
  }

  function gisLoaded() {
    if (!window.google || !google.accounts || !CFG.clientId || CFG.clientId.indexOf("PASTE_") === 0) return;
    google.accounts.id.initialize({
      client_id: CFG.clientId, callback: onCredential, auto_select: true,
      itp_support: true, use_fedcm_for_prompt: true, cancel_on_tap_outside: false
    });
    state.gisReady = true;
    if (!state.me && !state.booting) renderSignIn();
  }

  function onCredential(resp) {
    if (!resp || !resp.credential) return;
    setToken(resp.credential);
    state.authMessage = ""; state.notAllowedEmail = "";
    const re = $(".reauth");
    if (re && state.me) { re.remove(); toast("Signed in again. Tap Save to finish."); refreshInBackground(); return; }
    boot();
  }

  // Opening the app: the loading screen stays up until Home has today's data, so an old Home
  // never shows and then jumps. The copy kept on this device is only used when the server
  // can't be reached.
  async function boot() {
    const jwt = !state.session && state.token ? parseJwt(state.token) : null;
    state.booting = true;
    render();
    try { applyBootstrap(await api("bootstrap")); }
    catch (err) {
      state.booting = false;
      const last = ["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) === -1 ? cachedBoot(jwt ? jwt.email : (state.me ? state.me.email : "")) : null;
      if (last) {
        state.me = last.user;
        state.modules = last.modules || []; state.roles = last.roles || state.roles; state.roleCan = last.roleCan || {};
        state.dueSoon = last.dueSoon || []; state.tasks = last.tasks || []; state.taskDays = last.taskDays || 7; state.admin = last.admin || null;
        render();
        toast("Couldn’t reach the server — showing what was here last. Tap refresh to try again.", true);
        return;
      }
      handleError(err); return;
    }
    state.booting = false;
    render();
    pullGoogleTasks();
  }

  // Changes made in Google Tasks come in after Home is showing (the server checks at most every 10 minutes).
  function pullGoogleTasks() {
    if (!state.modules.some(m => m.key === "tasks" && m.status === "Active")) return;
    api("tasks.pull", { module: "tasks", every: "home" }).then(r => {
      if (r && r.changed) { if (MODULE_RESETS.tasks) MODULE_RESETS.tasks(); refreshInBackground(); }
    }).catch(() => { /* quietly try again next time */ });
  }

  function signOut() {
    clearToken(); forgetBoot();
    if (window.HH_MOD && HH_MOD.clearFileStore) HH_MOD.clearFileStore();   // photos kept on this device go too
    window.HH_FILESIGS = {};
    state.me = null; state.admin = null; state.log = null;
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    location.hash = "";
    render();
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------
  // Inside a module, every screen but the module's own home gets a button back to that home
  // (the module's icon), so you never have to tap Back through several screens.
  function modHomeBtn(route) {
    if (!MODULE_VIEWS[route.name] || !route.args.length) return "";
    const key = moduleOfRoute(route.name), m = state.modules.find(x => x.key === key);
    if (!m) return "";
    return '<a class="icon-btn mod-home-btn" data-act="mod-home" data-key="' + esc(key) + '" href="#/' + route.name + '" aria-label="' + esc(m.name) + ' home" title="' + esc(m.name) + ' home">' + moduleIcon(key) + '</a>';
  }

  const SPLASH = '<div class="signin splash"><img src="icons/icon-192.png" alt=""><h1>Ayers Household</h1><div class="spinner"></div><p>Loading…</p></div>';
  function render() {
    if (state.booting) {
      $("#app").innerHTML = SPLASH;
      return;
    }
    if (!state.me) { renderSignIn(); return; }
    renderShell();
  }

  function renderSignIn() {
    const notConfigured = !CFG.clientId || CFG.clientId.indexOf("PASTE_") === 0 || !CFG.apiUrl || CFG.apiUrl.indexOf("PASTE_") === 0;
    let notice = "";
    if (notConfigured) notice = '<div class="notice">The app isn\'t fully set up yet (sign-in client ID or server address missing).</div>';
    else if (state.notAllowedEmail) notice = '<div class="notice">' + esc(state.notAllowedEmail) + ' isn\'t on the Ayers Household user list. Ask Chris to add you, or sign in with a different Google account.</div>';
    else if (state.authMessage) notice = '<div class="notice">' + esc(state.authMessage) + '</div>';
    $("#app").innerHTML =
      '<div class="signin"><img src="icons/icon-192.png" alt=""><h1>Ayers Household</h1>' +
      '<p>Sign in with the Google account Chris added to the app.</p>' + notice + '<div id="gsi-button"></div></div>';
    if (state.gisReady && !notConfigured) {
      const dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      google.accounts.id.renderButton($("#gsi-button"), {
        type: "standard", theme: dark ? "filled_black" : "outline", size: "large",
        shape: "pill", text: "signin_with", logo_alignment: "left", width: 280
      });
      if (!state.notAllowedEmail) google.accounts.id.prompt();
    }
  }

  function parseRoute() {
    const h = location.hash.replace(/^#\/?/, "");
    const parts = h.split("/").filter(Boolean).map(decodeURIComponent);
    return { name: parts[0] || "home", args: parts.slice(1) };
  }

  // ------------------------------------------------------------------
  // Step through records: every list remembers the order of the record links it shows
  // ("#/financial/bill/BIL-3" → group "financial/bill"), and a record page from that list gets
  // ‹ 3 / 12 › in the top bar, swipe left / right and the arrow keys to go to the next one.
  // Works for any screen that links to records this way, so new sections get it automatically.
  // ------------------------------------------------------------------
  let ORDERS = {};
  try { ORDERS = JSON.parse(sessionStorage.getItem("hh_orders") || "{}") || {}; } catch (e) { ORDERS = {}; }
  const hashParts = h => String(h || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  function rememberOrders(root) {
    const here = hashParts(location.hash).join("/");
    const groups = {};
    $$('a[href^="#/"]', root).forEach(a => {
      const p = hashParts(a.getAttribute("href"));
      if (p.length < 2) return;
      const key = p.slice(0, -1).join("/"), id = p[p.length - 1];
      (groups[key] = groups[key] || []).indexOf(id) === -1 && groups[key].push(id);
    });
    let changed = false;
    Object.keys(groups).forEach(k => {
      if (groups[k].length < 2) return;
      if (here === k || here.indexOf(k + "/") === 0) return;   // on one of its records: keep the list's order
      ORDERS[k] = groups[k]; changed = true;
    });
    if (changed) { try { sessionStorage.setItem("hh_orders", JSON.stringify(ORDERS)); } catch (e) { } }
  }
  // The step for the current route: { pos, total, prev, next } or null.
  function stepFor(hash) {
    const p = hashParts(hash);
    for (let k = p.length - 1; k >= 1; k--) {
      const key = p.slice(0, k).join("/"), id = p[k], list = ORDERS[key];
      const i = list ? list.indexOf(id) : -1;
      if (i === -1) continue;
      const suffix = p.slice(k + 1).map(encodeURIComponent).join("/");
      const href = j => "#/" + p.slice(0, k).map(encodeURIComponent).join("/") + "/" + encodeURIComponent(list[j]) + (suffix ? "/" + suffix : "");
      return { pos: i + 1, total: list.length, prev: i > 0 ? href(i - 1) : "", next: i < list.length - 1 ? href(i + 1) : "" };
    }
    return null;
  }
  const stepNavHtml = st => !st || st.total < 2 ? "" :
    '<div class="step-nav"><button class="icon-btn" data-act="step" data-to="' + esc(st.prev) + '" aria-label="Previous"' + (st.prev ? "" : " disabled") + '>' + ICONS.back + '</button>' +
    '<span class="step-pos">' + st.pos + ' / ' + st.total + '</span>' +
    '<button class="icon-btn" data-act="step" data-to="' + esc(st.next) + '" aria-label="Next"' + (st.next ? "" : " disabled") + '>' + ICONS.next + '</button></div>';
  function goStep(to) { if (to) { location.replace(to); } }

  function renderShell() {
    const route = parseRoute();
    const adminOnly = ["admin", "users", "perms", "modules", "log", "links"];
    if (adminOnly.indexOf(route.name) !== -1 && !isAdmin()) route.name = "home";
    let view;
    switch (route.name) {
      case "module":  view = viewModule(route.args[0]); break;
      case "account": view = viewAccount(); break;
      case "admin":   view = viewAdmin(); break;
      case "users":   view = viewUsers(); break;
      case "perms":   view = route.args[0] ? viewPermsUser(route.args[0]) : viewPerms(); break;
      case "modules": view = viewModulesAdmin(); break;
      case "log":     view = viewLog(); break;
      case "links":   view = viewLinks(); break;
      default:
        view = MODULE_VIEWS[route.name] && state.modules.some(m => m.key === moduleOfRoute(route.name))
          ? MODULE_VIEWS[route.name](route.args) : viewHome();
    }
    const tab = ["users", "perms", "modules", "log", "links"].indexOf(route.name) !== -1 ? "admin" :
                (route.name === "module" || MODULE_VIEWS[route.name]) ? "home" : route.name;
    const tabs = [["home", "Home", "home"]].concat(isAdmin() ? [["admin", "Admin", "admin"]] : []).concat([["account", "Account", "account"]]);
    // Same page re-drawn (a toggle, a save, a background refresh): stay where you were.
    // A new page starts at the top.
    const y = window.scrollY, samePage = state.lastHash === location.hash;
    $("#app").innerHTML =
      '<header class="topbar">' +
        (view.back ? '<button class="icon-btn" data-act="back" aria-label="Back">' + ICONS.back + '</button>' : '<span style="width:6px"></span>') +
        '<h1>' + esc(view.title) + '</h1>' +
        (view.back && !view.noStep ? stepNavHtml(state.step = stepFor(location.hash)) : (state.step = null, "")) +
        modHomeBtn(route) +
        '<button class="icon-btn" data-act="refresh" aria-label="Refresh">' + ICONS.refresh + '</button>' +
      '</header>' +
      '<main class="view' + (view.wide ? " wide" : "") + '">' + view.html + '</main>' +
      '<nav class="tabbar">' +
        tabs.map(t => '<a href="#/' + t[0] + '" class="' + (tab === t[0] ? "active" : "") + '">' + ICONS[t[2]] + '<span>' + t[1] + '</span></a>').join("") +
      '</nav>';
    if (view.after) view.after();
    rememberOrders($("main.view"));
    window.scrollTo(0, view.keepScroll || samePage ? y : 0);
    state.lastHash = location.hash;
  }

  // After opening a section: if its first new line is below the screen, scroll just enough to show
  // it, never pushing the header that opened it off the top.
  function reveal(target, opener) {
    if (!target) return;
    const bar = $(".tabbar"), top = $(".topbar");
    const bottom = window.innerHeight - (bar ? bar.offsetHeight : 0) - 8, ceiling = (top ? top.offsetHeight : 0) + 8;
    const r = target.getBoundingClientRect();
    if (r.bottom <= bottom) return;
    let by = r.bottom - bottom;
    if (opener) by = Math.min(by, Math.max(0, opener.getBoundingClientRect().top - ceiling));
    if (by > 0) window.scrollBy({ top: by, behavior: "smooth" });
  }

  // A tile on a home-style grid.
  const tile = (href, icon, label, info, extraClass) =>
    '<a class="home-link' + (extraClass ? " " + extraClass : "") + '" href="' + href + '">' +
      '<span class="home-icon">' + icon + '</span><span class="home-text"><span class="home-label">' + esc(label) + '</span>' +
      (info ? '<span class="home-info">' + esc(info) + '</span>' : "") + '</span></a>';
  const section = (title, inner, headExtra) =>
    '<div class="section"><div class="section-head"><h3>' + esc(title) + '</h3>' + (headExtra || "") + '</div>' + inner + '</div>';

  // ---------- Home ----------
  function viewHome() {
    // A module saved something since Home was loaded: refresh Due Soon quietly.
    if (state.homeStale) { state.homeStale = false; setTimeout(refreshInBackground, 0); }
    const days = state.me.dueSoonDays || 30;
    const all = state.dueSoon || [];
    // Your own items (or ones that belong to no one) unless "Show everyone's" is ticked.
    const mine = d => !d.owner || d.owner === state.me.id;
    const others = all.some(d => !mine(d));
    // The tick box stays for admins and editors even when nobody else has anything due right now.
    const canAll = others || isAdmin() || state.modules.some(m => m.role === "Editor");
    const showAll = canAll && dueShowAll();
    const due = showAll ? all : all.filter(mine);
    const dueRow = d => '<a class="list-item" href="' + esc(d.href || "#/") + '"><div class="body"><div class="title">' + esc(d.title) + '</div>' +
      '<div class="sub">' + esc([d.when, d.module].filter(Boolean).join(" · ")) + '</div></div></a>';
    let dueHtml;
    if (!due.length) {
      dueHtml = '<div class="card"><div class="empty">' + (showAll ? "Nothing due for anyone in the next " + plural(days, "day") + "."
        : others ? "Nothing of yours due in the next " + plural(days, "day") + ". Tick Show everyone’s to see the rest of the household."
        : "Nothing due in the next " + plural(days, "day") + ". Bills, service, insurance and other reminders show here as each module is added.") + '</div></div>';
    } else if (showAll) {
      // One group per person: you first, then by name, then items that belong to no one.
      const groups = {};
      due.forEach(d => { const k = d.owner || ""; (groups[k] = groups[k] || { name: d.owner === state.me.id ? "Mine" : d.ownerName || "Everyone", items: [] }).items.push(d); });
      const keys = Object.keys(groups).sort((a, b) => (b === state.me.id) - (a === state.me.id) || (a === "") - (b === "") || groups[a].name.localeCompare(groups[b].name));
      dueHtml = keys.map(k => '<div class="due-owner">' + esc(groups[k].name) + '</div><div class="card list">' + groups[k].items.map(dueRow).join("") + '</div>').join("");
    } else {
      dueHtml = '<div class="card list">' + due.map(dueRow).join("") + '</div>';
    }
    const dueHead = (canAll ? '<label class="due-toggle"><input type="checkbox" data-act="due-all"' + (showAll ? " checked" : "") + '> Show everyone’s</label>' : "") +
      '<button class="link-btn" data-act="due-days">Next ' + plural(days, "day") + '</button>';
    const tasks = state.tasks || [];
    const tasksOn = state.modules.some(m => m.key === "tasks" && m.status === "Active" && MODULE_VIEWS.tasks);
    const taskWhen = t => {
      if (!t.due) return "";
      const d = new Date(t.due + "T12:00:00"), today = new Date(); today.setHours(12, 0, 0, 0);
      const diff = Math.round((d - today) / 86400000);
      const day = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff < 0 ? "Overdue · " + d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      const tm = t.time ? (" " + ((+t.time.slice(0, 2) % 12) || 12) + ":" + t.time.slice(3, 5) + (+t.time.slice(0, 2) < 12 ? " AM" : " PM")) : "";
      return day + tm;
    };
    const tasksHtml = tasks.length
      ? '<div class="card list">' + tasks.map(t => '<div class="list-item home-task' + (t.priority === "High" ? " high" : "") + '">' +
          '<button class="sh-check" data-act="task-done" data-id="' + esc(t.id) + '" aria-label="Complete ' + esc(t.title) + '"></button>' +
          '<a class="body" href="' + esc(t.href) + '"><div class="title">' + esc(t.title) + '</div>' +
          '<div class="sub' + (t.overdue ? " overdue" : "") + '">' + esc([taskWhen(t), t.priority === "High" ? "High priority" : "", t.steps ? t.stepsDone + " of " + t.steps + " steps" : "", t.shared ? "Household" : ""].filter(Boolean).join(" · ")) + '</div></a></div>').join("") + '</div>' +
          '<p class="hint"><a href="#/tasks">See all tasks</a></p>'
      : '<div class="card"><div class="empty">' + (tasksOn ? 'Nothing due in the next ' + plural(state.taskDays || 7, "day") + '. <a href="#/tasks">See all tasks</a>' : "Your task list shows here once the Tasks module is set up.") + '</div></div>';
    const tiles = state.modules.map(m => {
      const built = m.status === "Active" && MODULE_VIEWS[routeOf(m.key)];
      const info = m.status === "Off" ? "Off (admins only)" : !built ? "Coming soon" : (m.summary || (m.role === "Admin" ? "" : m.role));
      return tile(built ? "#/" + routeOf(m.key) : "#/module/" + encodeURIComponent(m.key), moduleIcon(m.key), m.name, info, built ? "" : "dim");
    }).join("");
    const html =
      section("Due soon", dueHtml, dueHead) +
      section("My tasks", tasksHtml, tasksOn ? '<a class="link-btn" href="#/tasks">Next ' + plural(state.taskDays || 7, "day") + '</a>' : "") +
      section("Modules", state.modules.length ? '<div class="home-grid">' + tiles + '</div>'
        : '<div class="card"><div class="empty">You don\'t have access to any modules yet. Ask Chris to set your permissions.</div></div>');
    return { title: "Ayers Household", html: html };
  }

  // "Show everyone's" on Home: remembered on this device.
  function dueShowAll() { try { return localStorage.getItem("hh-due-all") === "1"; } catch (e) { return !!state.dueAll; } }
  function setDueShowAll(on) { state.dueAll = on; try { localStorage.setItem("hh-due-all", on ? "1" : "0"); } catch (e) { /* in memory only */ } }

  function dueDaysForm() {
    const days = state.me.dueSoonDays || 30;
    openSheet({
      title: "Due soon window",
      body: '<div class="field"><label for="f_days">Show items due in the next (days)</label>' +
        '<input type="number" id="f_days" name="days" min="1" max="365" step="1" inputmode="numeric" value="' + esc(days) + '" required></div>' +
        '<p class="hint">Just for you. ' + (state.admin ? "The default for everyone else is set on Admin ▸ Modules & settings." : "") + '</p>',
      onSubmit: async v => {
        const n = Math.round(Number(v.days));
        if (!(n >= 1 && n <= 365)) throw new Error("Pick between 1 and 365 days.");
        await write("setMyDueSoon", { days: n }, "Due soon: next " + plural(n, "day"));
      }
    });
  }

  // ---------- A module (placeholder until each module is built) ----------
  function viewModule(key) {
    const m = state.modules.find(x => x.key === key);
    if (!m) return { title: "Not found", back: true, html: '<div class="card"><div class="empty">That module isn\'t available to you.</div></div>' };
    const areaRows = (m.areas || []).map(a =>
      '<div class="list-item"><div class="body"><div class="title">' + esc(a.name) + '</div>' +
      (a.description ? '<div class="sub">' + esc(a.description) + '</div>' : "") + '</div>' +
      '<span class="pill' + (a.role === "Editor" || a.role === "Admin" ? " edit" : "") + '">' + esc(a.role) + '</span></div>').join("");
    const html =
      '<div class="card kv">' +
        '<div class="k">Module</div><div>' + esc(m.name) + '</div>' +
        '<div class="k">Status</div><div>' + esc(m.status) + '</div>' +
        '<div class="k">Your access</div><div>' + esc(m.role) + '<div class="hint">' + esc(ROLE_TEXT[m.role] || "") + '</div></div>' +
      '</div>' +
      (m.description ? '<p class="hint" style="margin:12px 4px">' + esc(m.description) + '</p>' : "") +
      (areaRows ? section("Areas", '<div class="card list">' + areaRows + '</div>') : "") +
      (m.status !== "Active" ? '<div class="card" style="margin-top:12px"><div class="empty">This module is still being built. Its screens will appear here when it\'s ready.</div></div>' : "");
    return { title: m.name, back: true, html: html };
  }

  // ---------- Account ----------
  function viewAccount() {
    const me = state.me;
    const mods = state.modules.map(m => '<div class="list-item"><span class="thumb">' + moduleIcon(m.key) + '</span><div class="body"><div class="title">' + esc(m.name) + '</div>' +
      '<div class="sub">' + esc(m.status === "Active" ? "" : m.status) + '</div></div><span class="pill' + (m.role === "Editor" || m.role === "Admin" ? " edit" : "") + '">' + esc(m.role) + '</span></div>').join("");
    return {
      title: "Account",
      html: '<div class="card kv">' +
        '<div class="k">Name</div><div>' + esc(me.name || "") + '</div>' +
        '<div class="k">Email</div><div>' + esc(me.email) + '</div>' +
        '<div class="k">User ID</div><div>' + esc(me.id) + '</div>' +
        '<div class="k">Admin</div><div>' + (me.admin ? "Yes" : "No") + '</div>' +
        '<div class="k">Due soon</div><div>Next ' + esc(plural(me.dueSoonDays || 30, "day")) + ' <button class="link-btn" data-act="due-days">Change</button></div>' +
        '<div class="k">App version</div><div>' + esc(APP_VERSION) + '</div></div>' +
        section("Your modules", mods ? '<div class="card list">' + mods + '</div>' : '<div class="card"><div class="empty">None yet.</div></div>') +
        '<div class="actions"><button class="btn" data-act="refresh">Refresh data</button><button class="btn danger" data-act="sign-out">Sign out</button></div>' +
        '<p class="hint" style="margin-top:16px"><b>Add to your home screen:</b> on iPhone, tap Share → Add to Home Screen. On Android, tap the ⋮ menu → Add to Home screen (or Install app).</p>'
    };
  }

  // ---------- Admin ----------
  function viewAdmin() {
    const A = state.admin || { users: [], perms: [], allModules: [], settings: {} };
    const active = A.users.filter(u => u.active).length;
    const html = '<div class="home-grid">' +
      tile("#/users", ICONS.users, "Users", active + " active" + (A.users.length > active ? " · " + (A.users.length - active) + " off" : "")) +
      tile("#/perms", ICONS.lock, "Permissions", "Role per module and area") +
      tile("#/modules", ICONS.grid, "Modules & settings", plural(A.allModules.length, "module")) +
      tile("#/log", ICONS.history, "Change log", A.settings.changeLog ? "On" : "Off") +
      tile("#/links", ICONS.link, "Links", "Google Sheets, Drive folders and code") +
      '</div>' +
      '<div class="card" style="margin-top:12px"><label class="check switch-row"><input type="checkbox" data-act="toggle-changelog"' + (A.settings.changeLog ? " checked" : "") + '> ' +
        '<span><b>Change log</b><span class="hint">Every add, edit and permission change is written to the Change Log tab. Permanent deletes are recorded either way.</span></span></label></div>' +
      shareCard(A);
    return { title: "Admin", html: html };
  }

  // ---------- Links (Admin) ----------
  // Every sheet and folder the app uses, found by the server (so new ones appear on their own).
  function viewLinks() {
    const L = state.links;
    if (!L && !state.linksLoading) loadLinks(false);
    if (!L) return { title: "Links", back: true, html: state.linksError ? '<div class="card"><div class="empty">' + esc(state.linksError) + '</div><div class="actions"><button class="btn" data-act="links-refresh">Try again</button></div></div>' : '<div class="card"><div class="empty">Finding sheets and folders…</div></div>' };
    const icon = k => k === "sheet" ? ICONS.sheet : k === "folder" ? ICONS.folder : k === "code" || k === "script" ? ICONS.code : ICONS.link;
    const row = l => l.kind === "error"
      ? '<div class="list-item dim"><span class="thumb">' + ICONS.folder + '</span><div class="body"><div class="title">' + esc(l.label) + '</div><div class="sub">' + esc(l.note) + '</div></div></div>'
      : '<div class="list-item link-row"><span class="thumb">' + icon(l.kind) + '</span><a class="body" href="' + esc(l.url) + '" target="_blank" rel="noopener"><div class="title">' + esc(l.label) + '</div>' +
        '<div class="sub">' + esc({ sheet: "Google Sheet", folder: "Drive folder", script: "Apps Script", code: "GitHub" }[l.kind] || "Link") + '</div></a>' +
        '<button class="link-btn" data-act="copy-url" data-url="' + esc(l.url) + '" aria-label="Copy link to ' + esc(l.label) + '">Copy</button></div>';
    const groups = L.groups.map(g => {
      const links = g.name === "App" ? [{ label: "The app (share link)", kind: "link", url: appUrl() }].concat(g.links) : g.links;
      return section(g.name + (g.status && g.status !== "Active" ? " · " + g.status : ""), '<div class="card list">' + links.map(row).join("") + '</div>');
    }).join("");
    return { title: "Links", back: true, html: groups +
      '<p class="hint">Found automatically: each module’s spreadsheet and Drive folder (from Modules & settings), plus the sheets and folders inside those folders, so new ones show up here on their own. Checked ' + esc(L.checkedAt) + '.</p>' +
      '<div class="actions"><button class="btn" data-act="links-refresh">Look again</button></div>' };
  }
  async function loadLinks(refresh) {
    state.linksLoading = true; state.linksError = "";
    try { const r = await api("links", { refresh: !!refresh }); state.links = { groups: r.groups, checkedAt: r.checkedAt }; if (refresh) toast("Links up to date"); }
    catch (err) { if (["AUTH", "NOT_ALLOWED", "SETUP"].indexOf(err.code) !== -1) { state.linksLoading = false; return handleError(err); } state.linksError = err.message; }
    finally { state.linksLoading = false; }
    if (parseRoute().name === "links") render();
  }

  // ---------- Share the app (Admin) ----------
  const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, "");
  function shareMail(to) {
    const body = "Here's the link to the Ayers Household app:\n" + appUrl() + "\n\n" +
      "Open it on your phone and sign in with your Google account (it has to be the one on the app's user list).\n" +
      "Then add it to your Home Screen so it opens like an app: on iPhone tap Share, then Add to Home Screen; on Android open the menu and tap Install app or Add to Home screen.";
    return "mailto:" + encodeURIComponent(to || "") + "?subject=" + encodeURIComponent("Ayers Household app") + "&body=" + encodeURIComponent(body);
  }
  function shareCard(A) {
    const withEmail = (A.users || []).filter(u => u.active && u.email).sort((a, b) => a.name.localeCompare(b.name));
    return section("Share the app",
      '<div class="card share-card"><div class="share-link"><input type="text" readonly value="' + esc(appUrl()) + '" aria-label="App link" data-act="select-link"></div>' +
      '<div class="actions"><button class="btn primary" data-act="copy-link">' + ICONS.check + 'Copy link</button>' +
      (navigator.share ? '<button class="btn" data-act="share-link">Share…</button>' : "") + '</div>' +
      '<div class="share-email"><label for="share_to">Or email it</label><div class="share-row"><select id="share_to"><option value="">Choose in my mail app</option>' +
      withEmail.map(u => '<option value="' + esc(u.email) + '">' + esc(u.name + " (" + u.email + ")") + '</option>').join("") + '</select>' +
      '<a class="btn" data-act="email-link" href="' + esc(shareMail("")) + '">Email</a></div>' +
      '<div class="hint">Opens your mail app with the link and how to add it to a phone\'s Home Screen. Only people on the Users list can sign in.</div></div></div>');
  }

  // ---------- Users ----------
  function viewUsers() {
    const A = state.admin;
    const users = A.users.slice().sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
    const rows = users.map(u =>
      '<div class="list-item user-row ' + (u.active ? "" : "dim") + '" data-act="edit-user" data-id="' + esc(u.id) + '" role="button" tabindex="0">' +
      '<div class="body"><div class="title">' + esc(u.id + " " + u.name) + '</div>' +
      '<div class="sub">' + esc(u.email || "No email yet") + '</div></div>' +
      '<span class="pill ' + (u.admin ? "edit" : "") + '">' + esc(!u.active ? "Off" : u.admin ? "Admin" : "User") + '</span></div>').join("");
    return {
      title: "Users", back: true,
      html: '<div class="actions" style="margin:0 0 12px"><button class="btn primary" data-act="add-user">' + ICONS.plus + 'Add user</button></div>' +
        '<div class="card list">' + (rows || '<div class="empty">No users.</div>') + '</div>' +
        '<p class="hint">Admins can do everything in every module. Everyone else gets what you set on <a href="#/perms">Permissions</a>.</p>'
    };
  }

  function userForm(id) {
    const A = state.admin;
    const u = id ? A.users.find(x => x.id === id) : null;
    const self = u && u.id === state.me.id;
    openSheet({
      title: u ? "Edit " + u.id + " " + u.name : "Add user",
      body:
        '<div class="field"><label for="f_name">Name <span class="req">*</span></label><input type="text" id="f_name" name="name" value="' + esc(u ? u.name : "") + '" required></div>' +
        '<div class="field"><label for="f_email">Google email</label><input type="email" id="f_email" name="email" inputmode="email" autocomplete="off" value="' + esc(u ? u.email : "") + '"' + (self ? " readonly" : "") + '>' +
          '<div class="hint">The Google account they sign in with.' + (self ? " You can't change your own email here." : "") + '</div></div>' +
        '<div class="field"><label class="check"><input type="checkbox" name="admin"' + (u && u.admin ? " checked" : "") + (self ? " disabled" : "") + '> Admin (everything, every module)</label></div>' +
        '<div class="field"><label class="check"><input type="checkbox" name="active"' + (!u || u.active ? " checked" : "") + (self ? " disabled" : "") + '> Can sign in</label></div>' +
        (u && !u.admin ? '<p class="hint"><a href="#/perms/' + encodeURIComponent(u.id) + '" data-close>Set ' + esc(u.name) + '\'s permissions →</a></p>' : ""),
      onSubmit: async v => {
        const payload = { id: u ? u.id : "", name: v.name, email: self ? u.email : v.email,
                          admin: self ? true : !!v.admin, active: self ? true : !!v.active };
        const res = await write("saveUser", { user: payload }, u ? "User saved" : "User added");
        if (res && !u && !payload.admin) location.hash = "#/perms/" + encodeURIComponent(res.userId);
      }
    });
  }

  // ---------- Permissions ----------
  const permKey = (m, a) => m + "/" + (a || "");
  function permsOf(userId) {
    const out = {};
    (state.admin.perms || []).filter(p => p.userId === userId).forEach(p => { out[permKey(p.module, p.area)] = p.role; });
    return out;
  }
  // Short summary for the user list: "Editor in 7 modules", "Data Entry in 6 modules".
  function permSummary(u) {
    if (u.admin) return "Admin: everything";
    const p = permsOf(u.id);
    const counts = {};
    state.admin.allModules.forEach(m => {
      const r = p[permKey(m.key, "")] || "No Access";
      if (r !== "No Access") counts[r] = (counts[r] || 0) + 1;
    });
    const parts = Object.keys(counts).map(r => r + " in " + plural(counts[r], "module"));
    const areaOverrides = Object.keys(p).filter(k => !/\/$/.test(k)).length;
    return (parts.join(", ") || "No access yet") + (areaOverrides ? " · " + plural(areaOverrides, "area setting") : "");
  }

  function viewPerms() {
    const A = state.admin;
    const users = A.users.slice().sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
    const rows = users.map(u =>
      '<a class="list-item ' + (u.active ? "" : "dim") + '" href="#/perms/' + encodeURIComponent(u.id) + '"><div class="body">' +
      '<div class="title">' + esc(u.id + " " + u.name) + '</div><div class="sub">' + esc(permSummary(u)) + '</div></div>' +
      '<span class="thumb">' + ICONS.next + '</span></a>').join("");
    const legend = state.roles.concat(["Admin"]).map(r => '<div class="k">' + esc(r) + '</div><div>' + esc(ROLE_TEXT[r]) + '</div>').join("");
    return {
      title: "Permissions", back: true,
      html: '<div class="card list">' + rows + '</div>' +
        section("What the roles mean", '<div class="card kv">' + legend + '</div>') +
        '<p class="hint">You can also change these on the Permissions tab of the Core sheet. No row for a module means No Access.</p>'
    };
  }

  // Areas that are an on / off switch rather than a role (never inherited from the module's role).
  const SWITCH_AREAS = { "financial/lookup": "Look up card and account numbers. Admins always have it." };
  function viewPermsUser(userId) {
    const A = state.admin;
    const u = A.users.find(x => x.id === userId);
    if (!u) return { title: "Permissions", back: true, html: '<div class="card"><div class="empty">That user no longer exists.</div></div>' };
    if (u.admin) {
      return { title: u.name, back: true, html: '<div class="card"><div class="empty">' + esc(u.id + " " + u.name) +
        ' is an Admin, so they can do everything in every module. Turn off Admin on <a href="#/users">Users</a> to set module permissions instead.</div></div>' };
    }
    if (!state.permEdit || state.permEdit.userId !== userId) state.permEdit = { userId: userId, picks: permsOf(userId), open: {} };
    const picks = state.permEdit.picks;
    const opt = (val, label, cur) => '<option value="' + esc(val) + '"' + (val === cur ? " selected" : "") + '>' + esc(label) + '</option>';
    const blocks = A.allModules.map(m => {
      const modRole = picks[permKey(m.key, "")] || "No Access";
      const areas = (A.areas || []).filter(a => a.module === m.key);
      const overrides = areas.filter(a => picks[permKey(m.key, a.key)]).length;
      const open = state.permEdit.open[m.key] !== undefined ? state.permEdit.open[m.key] : overrides > 0;
      return '<div class="card perm-card">' +
        '<div class="perm-row"><span class="thumb">' + moduleIcon(m.key) + '</span>' +
          '<label class="perm-label" for="p_' + esc(m.key) + '"><b>' + esc(m.name) + '</b>' + (m.status !== "Active" ? '<span class="hint">' + esc(m.status) + '</span>' : "") + '</label>' +
          '<select id="p_' + esc(m.key) + '" data-act="perm-pick" data-module="' + esc(m.key) + '" data-area="">' +
            state.roles.map(r => opt(r, r, modRole)).join("") + '</select></div>' +
        (areas.length ? '<button type="button" class="link-btn perm-toggle" data-act="perm-areas" data-module="' + esc(m.key) + '">' +
            (open ? "Hide areas" : "Set areas separately") + (overrides ? " (" + overrides + " set)" : "") + '</button>' +
          (open ? '<div class="perm-areas">' + areas.map(a => {
            const cur = picks[permKey(m.key, a.key)] || "";
            const sw = SWITCH_AREAS[m.key + "/" + a.key];
            return '<div class="perm-row"><label class="perm-label" for="p_' + esc(m.key + "_" + a.key) + '">' + esc(a.name) + (sw ? '<span class="hint">' + esc(sw) + '</span>' : "") + '</label>' +
              '<select id="p_' + esc(m.key + "_" + a.key) + '" data-act="perm-pick" data-module="' + esc(m.key) + '" data-area="' + esc(a.key) + '">' +
              (sw ? opt("", "Off", cur && cur !== "No Access" ? "Editor" : "") + opt("Editor", "On", cur && cur !== "No Access" ? "Editor" : "")
                : opt("", "Same: " + modRole, cur) + state.roles.map(r => opt(r, r, cur)).join("")) + '</select></div>';
          }).join("") + '</div>' : "") : "") +
        '</div>';
    }).join("");
    const dirty = JSON.stringify(sortObj(picks)) !== JSON.stringify(sortObj(permsOf(userId)));
    return {
      title: u.name, back: true, keepScroll: true, noStep: true,   // unsaved picks would be lost
      html: '<p class="hint" style="margin:0 4px 10px">' + esc(u.id + " " + u.name) + (u.active ? "" : " (can't sign in right now)") + '. Pick a role for each module; open a module\'s areas to give a different role for part of it.</p>' +
        blocks +
        '<div class="actions perm-save"><button class="btn primary" data-act="perm-save"' + (dirty ? "" : " disabled") + '>' + ICONS.check + 'Save permissions</button>' +
        (dirty ? '<button class="btn" data-act="perm-reset">Undo changes</button>' : "") + '</div>'
    };
  }
  const sortObj = o => Object.keys(o).sort().reduce((a, k) => { if (o[k]) a[k] = o[k]; return a; }, {});

  async function savePerms() {
    const pe = state.permEdit;
    if (!pe) return;
    const rows = Object.keys(pe.picks).filter(k => pe.picks[k]).map(k => {
      const i = k.indexOf("/");
      return { module: k.slice(0, i), area: k.slice(i + 1), role: pe.picks[k] };
    });
    try {
      const res = await write("savePermissions", { userId: pe.userId, rows: rows },
        r => r.changed ? "Permissions saved (" + plural(r.changed, "change") + ")" : "No changes");
      if (res) state.permEdit = null;
    } catch (err) { toast(err.message, true); }
  }

  // ---------- Modules & settings ----------
  function viewModulesAdmin() {
    const A = state.admin;
    const rows = A.allModules.map(m =>
      '<div class="list-item ' + (m.status === "Off" ? "dim" : "") + '" data-act="edit-module" data-key="' + esc(m.key) + '" role="button" tabindex="0">' +
      '<span class="thumb">' + moduleIcon(m.key) + '</span><div class="body"><div class="title">' + esc(m.name) + '</div>' +
      '<div class="sub">' + esc(m.description) + '</div></div><span class="pill' + (m.status === "Active" ? " edit" : "") + '">' + esc(m.status) + '</span></div>').join("");
    return {
      title: "Modules & settings", back: true,
      html: '<div class="card list">' + rows + '</div>' +
        '<p class="hint">Coming soon: visible but not built yet. Off: hidden from everyone but admins.</p>' +
        section("Settings", '<div class="card list"><div class="list-item" data-act="edit-due-default" role="button" tabindex="0"><span class="thumb">' + ICONS.clock + '</span>' +
          '<div class="body"><div class="title">Due soon default</div><div class="sub">Next ' + esc(plural(A.settings.dueSoonDefault || 30, "day")) +
          ' for anyone who hasn\'t picked their own</div></div></div></div>')
    };
  }

  function moduleForm(key) {
    const m = state.admin.allModules.find(x => x.key === key);
    if (!m) return;
    openSheet({
      title: "Edit " + m.name,
      body:
        '<div class="field"><label for="f_mname">Name <span class="req">*</span></label><input type="text" id="f_mname" name="name" value="' + esc(m.name) + '" required></div>' +
        '<div class="field"><label for="f_mstatus">Status</label><select id="f_mstatus" name="status">' +
          ["Active", "Coming soon", "Off"].map(s => '<option' + (s === m.status ? " selected" : "") + '>' + s + '</option>').join("") + '</select></div>' +
        '<div class="field"><label for="f_mdesc">Description</label><textarea id="f_mdesc" name="description">' + esc(m.description) + '</textarea></div>' +
        '<div class="field"><label for="f_msort">Order on Home</label><input type="number" id="f_msort" name="sort" step="1" inputmode="numeric" value="' + esc(m.sort) + '"></div>',
      onSubmit: async v => { await write("saveModule", { module: Object.assign({ key: key }, v) }, "Module saved"); }
    });
  }

  function dueDefaultForm() {
    const cur = state.admin.settings.dueSoonDefault || 30;
    openSheet({
      title: "Due soon default",
      body: '<div class="field"><label for="f_dd">Days ahead</label><input type="number" id="f_dd" name="days" min="1" max="365" step="1" inputmode="numeric" value="' + esc(cur) + '" required></div>' +
        '<p class="hint">Used by anyone who hasn\'t set their own window on Home.</p>',
      onSubmit: async v => { await write("saveSetting", { name: "Due Soon Days (default)", value: v.days }, "Default saved"); }
    });
  }

  // ---------- Change log ----------
  function viewLog() {
    const A = state.admin;
    if (!state.log && !state.logLoading) loadLog();
    const modOpts = '<option value="">All</option><option value="__core"' + (state.logModule === "__core" ? " selected" : "") + '>Core (users, permissions)</option>' +
      A.allModules.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map(m => '<option value="' + esc(m.key) + '"' + (state.logModule === m.key ? " selected" : "") + '>' + esc(m.name) + '</option>').join("");
    let body;
    if (!state.log) body = '<div class="card"><div class="empty"><div class="spinner"></div></div></div>';
    else {
      const rows = state.log.rows.filter(r => !state.logModule || (state.logModule === "__core" ? !r.module : r.module === state.logModule));
      body = rows.length ? '<div class="card list">' + rows.map(r =>
        '<div class="list-item log-row"><div class="body"><div class="title">' + esc(r.action + " · " + r.table + (r.record ? " · " + r.record : "")) + '</div>' +
        (r.changes ? '<div class="log-changes">' + esc(r.changes) + '</div>' : "") +
        '<div class="sub">' + esc(fmtStamp(r.at) + " · " + [r.userId, r.userName].filter(Boolean).join(" ")) + '</div></div></div>').join("") + '</div>' +
        '<p class="hint">Showing the newest ' + rows.length + ' of ' + state.log.total + '. The full log is on the Change Log tab of the Core sheet.</p>'
        : '<div class="card"><div class="empty">No entries yet.</div></div>';
    }
    return {
      title: "Change log", back: true,
      html: '<div class="card"><label class="check switch-row"><input type="checkbox" data-act="toggle-changelog"' + (A.settings.changeLog ? " checked" : "") + '> ' +
          '<span><b>Logging is ' + (A.settings.changeLog ? "on" : "off") + '</b><span class="hint">Turning it off is recorded. Permanent deletes are logged either way.</span></span></label></div>' +
        '<div class="field" style="margin:12px 0"><label for="f_logmod">Module</label><select id="f_logmod" data-act="log-module">' + modOpts + '</select></div>' +
        body
    };
  }

  async function loadLog() {
    state.logLoading = true;
    try {
      const r = await api("changeLog", { limit: 300 });
      state.log = { rows: r.log, total: r.total };
      if (state.admin) state.admin.settings.changeLog = r.changeLog;
    } catch (err) { handleError(err); state.log = { rows: [], total: 0 }; }
    finally { state.logLoading = false; }
    if (parseRoute().name === "log") render();
  }

  // ------------------------------------------------------------------
  // Forms (bottom sheet, same as Ayers Aquariums)
  // ------------------------------------------------------------------
  function collect(form) {
    const out = {};
    $$("input[name], select[name], textarea[name]", form).forEach(el => {
      if (el.disabled || el.readOnly) return;
      out[el.name] = el.type === "checkbox" ? el.checked : el.value;
    });
    return out;
  }

  function openSheet(opts) {
    const back = document.createElement("div");
    back.className = "sheet-backdrop";
    back.innerHTML =
      '<form class="sheet" novalidate>' +
        '<div class="sheet-head"><h2>' + esc(opts.title) + '</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + ICONS.close + '</button></div>' +
        '<div class="sheet-body"><div class="form-error" hidden></div>' + opts.body + '</div>' +
        '<div class="sheet-foot"><button type="button" class="btn" data-close>' + esc(opts.cancelLabel || "Cancel") + '</button>' +
        (opts.noSubmit ? "" : '<button type="submit" class="btn ' + (opts.danger ? "danger" : "primary") + '">' + esc(opts.submitLabel || "Save") + '</button>') + '</div>' +
      '</form>';
    document.body.appendChild(back);
    document.body.style.overflow = "hidden";
    const form = $("form", back);
    form.setAttribute("role", "dialog"); form.setAttribute("aria-modal", "true"); form.setAttribute("aria-label", opts.title || "Form");
    modalOpen(back, form);
    const close = () => { back.remove(); if (!$(".sheet-backdrop")) document.body.style.overflow = ""; if (opts.onClose) opts.onClose(); };
    form._close = close;
    $$("[data-close]", back).forEach(b => b.addEventListener("click", close));
    // Clicking outside the pop-up doesn't close it (nothing typed is lost); use Cancel or ✕.
    if (opts.onReady) opts.onReady(form, close);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const errBox = $(".form-error", form);
      errBox.hidden = true;
      const missing = $$("[required]", form).filter(el => !el.disabled && String(el.value).trim() === "")
        .map(el => { const l = el.id && $("label[for='" + el.id + "']", form); return l ? l.textContent.replace(/\s*\*\s*$/, "") : el.name; });
      if (missing.length) { errBox.textContent = "Please fill in: " + missing.join(", ") + "."; errBox.hidden = false; return; }
      try {
        const ok = await opts.onSubmit(collect(form), form);
        if (ok !== false) close();
      } catch (err) {
        errBox.textContent = err.message || String(err);
        errBox.hidden = false;
        $(".sheet-body", form).scrollTop = 0;
      }
    });
  }

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  // Swipe left / right on a record page (not inside something that scrolls sideways or a form).
  let swipe = null;
  document.addEventListener("touchstart", e => {
    if (!state.step || e.touches.length !== 1 || $(".sheet-backdrop")) { swipe = null; return; }
    const t = e.target;
    if (t.closest("input, select, textarea, .segmented, .fin-gridwrap, .wk-ts-wrap, .hk-scroll, [data-no-swipe]") || !t.closest("main.view")) { swipe = null; return; }
    swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  document.addEventListener("touchend", e => {
    if (!swipe || !state.step) return;
    const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
    const ok = Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - swipe.t < 700;
    swipe = null;
    if (ok) goStep(dx < 0 ? state.step.next : state.step.prev);
  }, { passive: true });
  document.addEventListener("keydown", e => {
    if (!state.step || e.altKey || e.ctrlKey || e.metaKey || $(".sheet-backdrop") || (e.target && e.target.closest && e.target.closest("input, select, textarea, [contenteditable]"))) return;
    if (e.key === "ArrowLeft") goStep(state.step.prev);
    if (e.key === "ArrowRight") goStep(state.step.next);
  });
  document.addEventListener("change", e => {
    if (e.target && e.target.id === "share_to") { const a = $("[data-act='email-link']"); if (a) a.href = shareMail(e.target.value); }
  });
  document.addEventListener("click", e => {
    const el = e.target.closest("[data-act]");
    if (!el || el.tagName === "SELECT" || (el.tagName === "INPUT" && el.type === "checkbox" && e.type === "click" && el.dataset.act !== "toggle-changelog")) return;
    const d = el.dataset;
    switch (d.act) {
      case "back": if (history.length > 1) history.back(); else location.hash = "#/"; break;
      case "refresh": refresh(); break;
      // Module home button: go to the module's home with fresh data.
      case "mod-home": if (MODULE_RESETS[d.key]) { try { MODULE_RESETS[d.key](); } catch (x) { /* ignore */ } } refreshInBackground(); break;
      case "sign-out": signOut(); break;
      case "due-days": dueDaysForm(); break;
      case "task-done": {
        el.disabled = true; el.classList.add("on");
        api("tasks.complete", { module: "tasks", id: d.id, done: true })
          .then(() => { toast("Done"); if (MODULE_RESETS.tasks) MODULE_RESETS.tasks(); refreshInBackground(); })
          .catch(err => { el.disabled = false; el.classList.remove("on"); handleError(err); });
        break;
      }
      case "add-user": userForm(""); break;
      case "edit-user": userForm(d.id); break;
      case "edit-module": moduleForm(d.key); break;
      case "edit-due-default": dueDefaultForm(); break;
      case "perm-areas": {
        state.permEdit.open[d.module] = !$$('select[data-module="' + d.module + '"]:not([data-area=""])').length;
        render(); break;
      }
      case "perm-save": savePerms(); break;
      case "perm-reset": state.permEdit = null; render(); break;
      case "step": goStep(d.to); break;
      case "copy-link": {
        const done = () => toast("Link copied");
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(appUrl()).then(done).catch(() => { const i = $("[data-act='select-link']"); i.select(); document.execCommand("copy"); done(); });
        else { const i = $("[data-act='select-link']"); i.select(); document.execCommand("copy"); done(); }
        break;
      }
      case "links-refresh": state.links = null; state.linksError = ""; render(); loadLinks(true); break;
      case "copy-url": {
        const url = el.dataset.url, done = () => toast("Link copied");
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(() => toast(url));
        else toast(url);
        break;
      }
      case "share-link": navigator.share({ title: "Ayers Household", text: "The Ayers Household app — sign in with your Google account:", url: appUrl() }).catch(() => {}); break;
      case "select-link": el.select(); break;
      case "toggle-changelog": {
        const on = el.checked;
        state.admin.settings.changeLog = on;
        state.log = null;
        write("setChangeLog", { on: on }, on ? "Change log on" : "Change log off").catch(err => toast(err.message, true));
        break;
      }
    }
  });
  // Rows that act like buttons answer the keyboard too.
  document.addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener("change", e => {
    const t = e.target;
    if (t.matches("[data-act='perm-pick']")) {
      const k = permKey(t.dataset.module, t.dataset.area);
      state.permEdit.picks[k] = t.value;
      if (!t.value) delete state.permEdit.picks[k];
      if (t.dataset.area) state.permEdit.open[t.dataset.module] = true;
      render();
    }
    if (t.matches("[data-act='log-module']")) { state.logModule = t.value; render(); }
    if (t.matches("[data-act='due-all']")) { setDueShowAll(t.checked); render(); }
  });
  window.addEventListener("hashchange", () => {
    if (!state.me) return;
    const r = parseRoute();
    if (!(r.name === "perms" && state.permEdit && r.args[0] === state.permEdit.userId)) state.permEdit = null;
    render();
  });

  // ------------------------------------------------------------------
  // Start
  // ------------------------------------------------------------------
  window.HH = { gisLoaded: gisLoaded };

  // Module screens (modules.js, hockey.js...) register here and use these core helpers.
  const MODULE_VIEWS = {};
  // ------------------------------------------------------------------
  // Searchable dropdowns: a long dropdown in a form (9+ choices) becomes a box you can type in to
  // filter the choices, instead of scrolling a long list. The real <select> stays (out of sight)
  // and keeps the value, so forms read it as before; changing it in code updates the box.
  // ------------------------------------------------------------------
  const SS_MIN = 9;
  function enhanceSelects(root) {
    (root || document).querySelectorAll("select:not([multiple]):not([data-ss]):not([data-no-search])").forEach(sel => {
      if (!sel.closest(".sheet") && !sel.classList.contains("ss-on")) return;
      if ([...sel.options].filter(o => o.value !== "").length < SS_MIN) return;
      searchSelect(sel);
    });
  }
  function searchSelect(sel) {
    sel.dataset.ss = "1";
    const wrap = document.createElement("div");
    wrap.className = "ss";
    wrap.innerHTML = '<div class="ss-box"><input type="text" class="ss-input" autocomplete="off" autocorrect="off" spellcheck="false" role="combobox" aria-expanded="false" aria-autocomplete="list">' +
      '<span class="ss-caret" aria-hidden="true"></span></div><div class="ss-list" role="listbox" hidden></div>';
    sel.parentNode.insertBefore(wrap, sel.nextSibling);
    sel.classList.add("ss-native");
    sel.tabIndex = -1;
    const input = wrap.querySelector(".ss-input"), list = wrap.querySelector(".ss-list");
    const label = sel.id && document.querySelector('label[for="' + sel.id + '"]');
    if (label) { input.id = sel.id + "__ss"; label.htmlFor = input.id; }
    input.setAttribute("aria-label", sel.getAttribute("aria-label") || (label ? label.textContent.replace(/\*/g, "").trim() : "Choose"));
    let active = -1, items = [];
    const textOf = o => o ? o.textContent.trim() : "";
    const current = () => sel.options[sel.selectedIndex];
    const show = () => { const o = current(); input.value = o && o.value !== "" ? textOf(o) : ""; input.placeholder = o && o.value === "" && textOf(o) ? textOf(o) : "Type to search…"; };
    const sync = () => { wrap.hidden = sel.hidden; input.disabled = sel.disabled; show(); };
    function build(q) {
      q = String(q || "").trim().toLowerCase();
      items = []; let html = "", lastGroup = null;
      [...sel.options].forEach(o => {
        const special = /^__/.test(o.value);
        if (o.value === "" && !textOf(o)) return;
        if (q && !special && textOf(o).toLowerCase().indexOf(q) === -1) return;
        const g = o.parentNode && o.parentNode.tagName === "OPTGROUP" ? o.parentNode.label : null;
        if (g !== lastGroup) { if (g) html += '<div class="ss-group">' + esc(g) + '</div>'; lastGroup = g; }
        items.push(o);
        // "+ Add new…" shows what you typed: "+ Add “Brake fluid”".
        const shown = o.value === "" ? "(none)" : o.value === "__new__" && q ? "＋ Add “" + String(input.value).trim() + "”" : textOf(o);
        html += '<div class="ss-opt' + (o.selected && o.value !== "" ? " on" : "") + (special ? " special" : "") + '" role="option" data-i="' + (items.length - 1) + '">' + esc(shown) + '</div>';
      });
      list.innerHTML = html || '<div class="ss-none">No matches</div>';
      active = -1;
    }
    const open = q => { build(q); list.hidden = false; input.setAttribute("aria-expanded", "true"); };
    const closeList = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); show(); };
    const pick = o => {
      if (!o) return;
      if (o.value === "__new__") sel.dataset.addText = String(input.value || "").trim();
      if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); }
      list.hidden = true; input.setAttribute("aria-expanded", "false"); show();
    };
    const mark = i => { const els = list.querySelectorAll(".ss-opt"); els.forEach(e => e.classList.remove("hl")); active = Math.max(-1, Math.min(i, els.length - 1)); if (els[active]) { els[active].classList.add("hl"); els[active].scrollIntoView({ block: "nearest" }); } };
    // On focus the box empties (the current choice shows as the hint) so typing filters right away,
    // without selecting the text (which pops up the phone's copy / paste bar).
    const fresh = () => { const o = current(); input.placeholder = o && o.value !== "" ? textOf(o) : "Type to search…"; input.value = ""; open(""); };
    input.addEventListener("focus", fresh);
    input.addEventListener("click", () => { if (list.hidden) fresh(); });
    wrap.querySelector(".ss-caret").addEventListener("click", () => { if (list.hidden) { input.focus(); fresh(); } else closeList(); });
    input.addEventListener("input", () => open(input.value));
    input.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) open(""); mark(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); mark(active - 1); }
      else if (e.key === "Enter") { if (!list.hidden) { e.preventDefault(); const real = items.filter(o => !/^__/.test(o.value) && o.value !== ""); pick(items[active] || (input.value.trim() ? real[0] || items.find(o => o.value === "__new__") : null) || null); if (list.hidden === false) closeList(); } }
      else if (e.key === "Escape") { if (!list.hidden) { e.preventDefault(); e.stopPropagation(); closeList(); } }
      else if (e.key === "Tab") closeList();
    });
    list.addEventListener("mousedown", e => e.preventDefault());
    list.addEventListener("click", e => { const el = e.target.closest(".ss-opt"); if (el) pick(items[+el.dataset.i]); });
    // The list closes on a tap outside it (not on blur: on a phone the box can lose focus before
    // the tap on a choice lands, which made the list vanish and the screen jump).
    // A tap that started on the box isn't "outside", even if the form shifted under the finger as the
    // list opened (the browser then reports the tap on the area around the box).
    let downIn = false;
    document.addEventListener("pointerdown", e => { downIn = wrap.contains(e.target); }, true);
    document.addEventListener("click", e => { if (!list.hidden && !wrap.contains(e.target) && !(downIn && e.target.contains(wrap))) closeList(); }, true);
    sel.addEventListener("change", show);
    // Code that sets the value directly (no change event) still updates the box.
    ["value", "selectedIndex"].forEach(k => {
      const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, k);
      Object.defineProperty(sel, k, { configurable: true, get() { return d.get.call(sel); }, set(v) { d.set.call(sel, v); show(); } });
    });
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "disabled"] });
    sync();
  }
  // Type-ahead boxes (a job title, anything with suggestions): the matching suggestions show right
  // under the box as you type (a phone's built-in suggestion list only opened from a small arrow).
  // Typing your own value still works.
  function enhanceSuggest(root) {
    (root || document).querySelectorAll("input[list]:not([data-sg])").forEach(input => {
      if (!input.closest(".sheet") && !input.classList.contains("sg-on")) return;
      const dlId = input.getAttribute("list");
      input.dataset.sg = "1";
      input.removeAttribute("list");
      input.setAttribute("autocomplete", "off");
      // A box with a down arrow, like the other dropdowns: tap it to see every suggestion.
      const box = document.createElement("div");
      box.className = "ss-box sg-box";
      input.parentNode.insertBefore(box, input);
      box.appendChild(input);
      const caret = document.createElement("span");
      caret.className = "ss-caret sg-caret";
      box.appendChild(caret);
      input.classList.add("sg-input");
      const list = document.createElement("div");
      list.className = "ss-list sg-list";
      list.setAttribute("role", "listbox");
      list.hidden = true;
      box.parentNode.insertBefore(list, box.nextSibling);
      let items = [], active = -1;
      const values = () => { const dl = document.getElementById(dlId); return dl ? [...dl.options].map(o => o.value).filter(Boolean) : []; };
      const hide = () => { list.hidden = true; active = -1; };
      // data-sg-add="job titles": people who may add list values get "＋ Add “…” to job titles";
      // picking it marks the box (data-add-new) so the save adds the value to the list.
      const addTo = input.dataset.sgAdd || "";
      // Empty box: every suggestion (A–Z). Typed: the matches, best first.
      function update(opening) {
        const raw = input.value.trim(), q = raw.toLowerCase();
        if (input.dataset.addNew && input.dataset.addNew !== raw) delete input.dataset.addNew;
        const all = values();
        if (!q) {
          if (!opening || !all.length) { hide(); return; }
          items = all.slice().sort((a, b) => a.localeCompare(b));
        } else {
          items = all.filter(v => v.toLowerCase().indexOf(q) !== -1)
            .sort((a, b) => (a.toLowerCase().indexOf(q) === 0 ? 0 : 1) - (b.toLowerCase().indexOf(q) === 0 ? 0 : 1) || a.localeCompare(b));
          if (!opening) items = items.slice(0, 8);
        }
        const exact = all.some(v => v.toLowerCase() === q);
        const canAdd = addTo && q && !exact && input.dataset.addNew !== raw;
        if ((!items.length || (!opening && items.length === 1 && items[0].toLowerCase() === q)) && !canAdd) { hide(); return; }
        list.innerHTML = items.map((v, i) => '<div class="ss-opt" role="option" data-i="' + i + '">' + esc(v) + '</div>').join("") +
          (canAdd ? '<div class="ss-opt special" role="option" data-add="1">＋ Add “' + esc(raw) + '” to ' + esc(addTo) + '</div>' : "");
        list.hidden = false; active = -1;
      }
      const pick = v => { input.value = v; input.dispatchEvent(new Event("change", { bubbles: true })); hide(); };
      const addNew = () => { const raw = input.value.trim(); input.value = raw; input.dataset.addNew = raw; input.dispatchEvent(new Event("change", { bubbles: true })); hide(); };
      const mark = i => { const els = list.querySelectorAll(".ss-opt"); els.forEach(e => e.classList.remove("hl")); active = Math.max(-1, Math.min(i, els.length - 1)); if (els[active]) els[active].classList.add("hl"); };
      input.addEventListener("input", () => update(false));
      input.addEventListener("focus", () => update(true));
      input.addEventListener("click", () => { if (list.hidden) update(true); });
      caret.addEventListener("click", () => { if (list.hidden) { input.focus(); update(true); } else hide(); });
      input.addEventListener("keydown", e => {
        if (list.hidden) return;
        if (e.key === "ArrowDown") { e.preventDefault(); mark(active + 1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); mark(active - 1); }
        else if (e.key === "Enter" && active >= 0) { e.preventDefault(); const el = list.querySelectorAll(".ss-opt")[active]; if (el && el.dataset.add) addNew(); else pick(items[active]); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
        else if (e.key === "Tab") hide();
      });
      list.addEventListener("mousedown", e => e.preventDefault());
      list.addEventListener("click", e => { const el = e.target.closest(".ss-opt"); if (!el) return; if (el.dataset.add) addNew(); else pick(items[+el.dataset.i]); });
      // A tap that started on the box isn't "outside", even if the form shifted under the finger as the
      // list opened (the browser then reports the tap on the area around the box).
      let downIn = false;
      document.addEventListener("pointerdown", e => { downIn = box.contains(e.target); }, true);
      document.addEventListener("click", e => { if (!list.hidden && !box.contains(e.target) && !list.contains(e.target) && !(downIn && e.target.contains(box))) hide(); }, true);
    });
  }
  new MutationObserver(muts => { if (muts.some(m => m.addedNodes.length)) { enhanceSelects(document); enhanceSuggest(document); } }).observe(document.body, { childList: true, subtree: true });

  window.HH_CORE = {
    state: state, api: api, write: write, refreshInBackground: refreshInBackground, reveal: reveal, handleError: handleError, authStop: authStop,
    render: render, toast: toast, busy: busy, openSheet: openSheet, collect: collect, esc: esc, $: $, $$: $$,
    plural: plural, ICONS: ICONS, svg: svg, tile: tile, section: section, moduleIcon: moduleIcon, isAdmin: isAdmin, ROLE_TEXT: ROLE_TEXT,
    parseRoute: parseRoute,
    registerModule: (key, viewFn, resetFn) => { MODULE_VIEWS[key] = viewFn; if (resetFn) MODULE_RESETS[key] = resetFn; },
    checkPerms: checkPerms, enhanceSelects: enhanceSelects,
    // Put the cursor in a box on a computer (not a phone, where it would pop up the keyboard). Does
    // nothing if you've already started in another box (it's often called a moment after a form opens).
    focusIfKeyboard: el => { try {
      const a = document.activeElement;
      if (a && a !== el && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
      if (el && !window.matchMedia("(pointer: coarse)").matches) el.focus();
    } catch (e) { /* ignore */ } }
  };

  // Reload when a newer version is published.
  let reloading = false;
  async function checkForUpdate() {
    try {
      const res = await fetch("version.json?x=" + Date.now(), { cache: "no-store" });
      if (!res.ok) return;
      const v = (await res.json()).version;
      if (!v || v === APP_VERSION) return;
      if ($(".sheet-backdrop")) { toast("A new version is ready. It will load next time you open the app."); return; }
      let tried = "";
      try { tried = sessionStorage.getItem("hh_reloaded_for") || ""; } catch (e) { /* ignore */ }
      if (tried === v) return;
      try { sessionStorage.setItem("hh_reloaded_for", v); } catch (e) { /* ignore */ }
      reloading = true;
      if (state.me && !state.booting) { state.booting = true; render(); }
      if (navigator.serviceWorker) { try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (e) { /* ignore */ } }
      location.reload();
    } catch (e) { /* offline: try again later */ }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  try { state.token = localStorage.getItem(TOKEN_KEY); } catch (e) { state.token = null; }
  loadSession();
  // A newer version loads behind the loading screen first (waits at most 2 seconds), so the
  // app doesn't open and then reload itself.
  (async () => {
    await Promise.race([checkForUpdate(), new Promise(r => setTimeout(r, 2000))]);
    if (reloading) return;
    if (state.session || (state.token && tokenValid(state.token))) boot();
    else { clearToken(); render(); }
  })();
  if (window.google && google.accounts && google.accounts.id) gisLoaded();
})();
