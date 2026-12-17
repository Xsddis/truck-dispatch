/* Truck Dispatch - Supabase adapter
 * Gives the page the same small "claude.use('db' | 'user' | 'downloads')" interface it had on claude.ai,
 * but backed by Supabase (login + database). Also shows the login screen.
 * You normally never need to edit this file. Settings are in config.js.
 */
(function () {
  var cfg = window.APP_CONFIG || {};
  var configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) && !/YOUR_/.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY);
  var TABLES = ["orders", "customers", "transporters", "pickups", "deptmap", "transporter_tokens"];
  var sb = null, me = null, entered = false;

  function fail(e) {
    var m = (e && e.message) || String(e || "Unknown error");
    if (/row-level security|permission denied/i.test(m)) m = "Not allowed";
    throw new Error(m);
  }

  /* ---------------- login screen ---------------- */
  var css = document.createElement("style");
  css.textContent =
    "#loginOverlay{position:fixed;inset:0;z-index:100;background:linear-gradient(180deg,#13254a 0,#13254a 42%,#f3f5f9 42%);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Inter,system-ui,sans-serif;color:#0f1f3a}" +
    "#loginOverlay[hidden]{display:none!important}" +
    "#loginOverlay .card::before{content:'';position:absolute;inset:0;background:url(data:image/png;base64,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) no-repeat center 62%/78% auto;opacity:.07;pointer-events:none;z-index:-1}" +
    "#loginOverlay .card{position:relative;isolation:isolate}" +
    "#loginOverlay .card{background:#fff;border:1px solid #dde3ec;border-radius:12px;padding:28px 24px 24px;width:100%;max-width:380px;display:grid;gap:12px;box-shadow:0 10px 30px rgba(19,37,74,.18)}" +
    "#loginOverlay .lg-brand{display:flex;align-items:center;gap:10px;margin-bottom:4px}" +
    "#loginOverlay .lg-ico{width:38px;height:38px;border-radius:9px;background:#1b365d;color:#fff;display:grid;place-items:center}" +
    "#loginOverlay .lg-brand b{display:block;font-size:12px;letter-spacing:.08em;color:#1b365d}" +
    "#loginOverlay h1{margin:0;font-size:20px;color:#13254a}" +
    "#loginOverlay input:focus{outline:2px solid #2a5bd7;outline-offset:0;border-color:#2a5bd7}" +
    "#loginOverlay p{margin:0;color:#5b6776;font-size:13px}" +
    "#loginOverlay label{display:grid;gap:4px;font-size:13px;font-weight:600}" +
    "#loginOverlay input{font:inherit;padding:9px 10px;border:1px solid #d5dbe3;border-radius:6px}" +
    "#loginOverlay button{font:inherit;font-weight:600;padding:9px 12px;border-radius:6px;border:1px solid #d5dbe3;background:#fff;cursor:pointer}" +
    "#loginOverlay button.primary{background:#1b365d;border-color:#1b365d;color:#fff}#loginOverlay button.primary:hover{background:#13254a}" +
    "#loginOverlay .msg{font-size:13px;min-height:18px}" +
    "#loginOverlay .msg.bad{color:#b42318}#loginOverlay .msg.good{color:#1b7a46}";
  document.head.appendChild(css);

  var ov = document.createElement("div");
  ov.id = "loginOverlay";
  ov.innerHTML =
    '<form class="card" id="loginForm" autocomplete="on">' +
    '<div class="lg-brand"><span class="lg-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg></span><div><b>XSD LOGISTICS</b><h1>Truck Dispatch</h1></div></div>' +
    "<p>Sign in with your company email.</p>" +
    '<label>Email<input id="lgEmail" type="email" autocomplete="username" required></label>' +
    '<label>Password<input id="lgPass" type="password" autocomplete="current-password"></label>' +
    '<button class="primary" type="submit" id="lgGo">Sign in</button>' +
    '<button type="button" id="lgLink">Email me a sign-in link instead</button>' +
    '<button type="button" id="lgForgot">Forgot password</button>' +
    '<div class="msg" id="lgMsg"></div>' +
    "</form>";
  document.body.appendChild(ov);
  ov.hidden = true;
  function $(id) { return document.getElementById(id); }
  function msg(t, kind) { var m = $("lgMsg"); m.textContent = t || ""; m.className = "msg " + (kind || ""); }
  function showLogin(text) { ov.hidden = false; if (text) msg(text, "bad"); }
  function hideLogin() { ov.hidden = true; }

  function wireLogin() {
    $("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var em = $("lgEmail").value.trim(), pw = $("lgPass").value;
      if (!pw) { msg("Enter your password, or use the sign-in link button.", "bad"); return; }
      msg("Signing in…");
      sb.auth.signInWithPassword({ email: em, password: pw }).then(function (r) {
        if (r.error) { msg(/invalid/i.test(r.error.message) ? "Wrong email or password." : r.error.message, "bad"); return; }
        enter(r.data.session);
      });
    });
    $("lgLink").addEventListener("click", function () {
      var em = $("lgEmail").value.trim();
      if (!em) { msg("Enter your email first.", "bad"); return; }
      msg("Sending…");
      sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: false, emailRedirectTo: location.href.split("#")[0] } }).then(function (r) {
        if (r.error) msg(/not allowed|signups|not found/i.test(r.error.message) ? "This email has not been added. Ask the dispatcher." : r.error.message, "bad");
        else msg("Check your email and open the link.", "good");
      });
    });
    $("lgForgot").addEventListener("click", function () {
      var em = $("lgEmail").value.trim();
      if (!em) { msg("Enter your email first.", "bad"); return; }
      msg("Sending…");
      sb.auth.resetPasswordForEmail(em, { redirectTo: location.href.split("#")[0] }).then(function (r) {
        if (r.error) msg(r.error.message, "bad"); else msg("Check your email for the reset link.", "good");
      });
    });
  }

  /* ---------------- database ---------------- */
  function fetchAll(name) {
    var out = [];
    function page(from) {
      return sb.from(name).select("id,data").order("id").range(from, from + 999).then(function (r) {
        if (r.error) fail(r.error);
        out = out.concat(r.data || []);
        return r.data && r.data.length === 1000 ? page(from + 1000) : out;
      });
    }
    return page(0);
  }

  var loaders = {};
  function refreshTable(t) { (loaders[t] || []).forEach(function (f) { f(); }); }

  function snapshot(name, cb, errCb) {
    var alive = true, busy = false, again = false, t = null;
    function load() {
      if (busy) { again = true; return; }
      busy = true;
      fetchAll(name).then(function (rows) {
        busy = false;
        if (alive) cb(rows);
        if (again) { again = false; load(); }
      }, function (e) {
        busy = false;
        if (alive && errCb) errCb(e);
      });
    }
    (loaders[name] = loaders[name] || []).push(load);
    load();
    var ch = sb.channel("rt-" + name + "-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: name }, function () { clearTimeout(t); t = setTimeout(load, 250); })
      .subscribe();
    var poll = setInterval(load, 20000); // safety net if live updates are not enabled
    function vis() { if (!document.hidden) load(); }
    document.addEventListener("visibilitychange", vis);
    return function () { alive = false; loaders[name] = (loaders[name] || []).filter(function (f) { return f !== load; }); clearInterval(poll); document.removeEventListener("visibilitychange", vis); sb.removeChannel(ch); };
  }

  function splitPath(path) {
    var i = path.indexOf("/");
    var t = path.slice(0, i), id = path.slice(i + 1);
    if (TABLES.indexOf(t) < 0 || !id) fail("Unknown path " + path);
    return { t: t, id: id };
  }

  var RPCS = ["backup_days", "backup_get", "deleted_orders"];
  var db = {
    rpc: function (name, args) {
      if (RPCS.indexOf(name) < 0) fail("Unknown function " + name);
      return sb.rpc(name, args || {}).then(function (r) { if (r.error) fail(r.error); return r.data; });
    },
    collection: function (name) {
      if (TABLES.indexOf(name) < 0) fail("Unknown collection " + name);
      return {
        onSnapshot: function (cb, errCb) { return snapshot(name, cb, errCb); },
        get: function () { return fetchAll(name); }
      };
    },
    doc: function (path) {
      var p = splitPath(path);
      return {
        set: function (data) {
          return sb.from(p.t).upsert({ id: p.id, data: data, updated_at: new Date().toISOString() }).select("id").then(function (r) {
            if (r.error) fail(r.error);
            if (!r.data || !r.data.length) fail("Not allowed");
            refreshTable(p.t);
          });
        },
        update: function (patch) {
          return sb.rpc("doc_update", { tbl: p.t, doc_id: p.id, patch: patch }).then(function (r) {
            if (r.error) fail(r.error);
            if (!r.data) fail("Not allowed, or this order no longer exists");
            refreshTable(p.t);
          });
        },
        delete: function () {
          return sb.from(p.t).delete().eq("id", p.id).select("id").then(function (r) {
            if (r.error) fail(r.error);
            if (!r.data || !r.data.length) fail("Not allowed");
            refreshTable(p.t);
          });
        }
      };
    }
  };

  /* ---------------- user ---------------- */
  var user = {
    canEdit: function () { return sb.rpc("is_dispatcher").then(function (r) { return !r.error && !!r.data; }); },
    isOwner: function () { return user.canEdit(); },
    id: function () { return Promise.resolve(me && me.id); },
    me: function () {
      return Promise.resolve({
        id: me.id,
        email: me.email,
        name: (me.user_metadata && me.user_metadata.name) || (me.email || "").split("@")[0]
      });
    },
    profiles: function (ids) {
      return sb.from("profiles").select("id,email,name").in("id", ids).then(function (r) {
        var o = {};
        (r.data || []).forEach(function (p) { o[p.id] = { name: p.name || p.email, email: p.email }; });
        return o;
      });
    }
  };

  /* ---------------- downloads ---------------- */
  var downloads = {
    save: function (o) {
      return new Promise(function (res) {
        var blob = o.data instanceof Blob ? o.data : new Blob([o.data]);
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = o.filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); res(); }, 500);
      });
    }
  };

  function use(name) {
    if (name === "db") return Promise.resolve(db);
    if (name === "user") return Promise.resolve(user);
    if (name === "downloads") return Promise.resolve(downloads);
    return Promise.resolve(null);
  }

  /* ---------------- start ---------------- */
  function enter(session) {
    if (!session) return;
    me = session.user;
    hideLogin();
    if (entered) return;
    entered = true;
    window.claude = { use: use };
    var so = $("signOut");
    if (so) {
      so.hidden = false;
      so.onclick = function () { sb.auth.signOut().then(function () { location.reload(); }); };
    }
    if (typeof window.__bootApp === "function") window.__bootApp();
  }

  function start() {
    if (!configured) { showLogin("Not set up yet: open config.js and fill in SUPABASE_URL and SUPABASE_ANON_KEY (see the setup guide)."); $("loginForm").style.opacity = ".5"; return; }
    if (!window.supabase) { showLogin("Could not load the Supabase library. Check your internet connection and refresh."); return; }
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    wireLogin();
    sb.auth.onAuthStateChange(function (ev, session) {
      if (ev === "PASSWORD_RECOVERY") {
        var np = window.prompt("Enter a new password (at least 8 characters):");
        if (np && np.length >= 8) {
          sb.auth.updateUser({ password: np }).then(function (r) { alert(r.error ? r.error.message : "Password changed."); });
        }
      }
      if (ev === "SIGNED_IN" && session && !entered) enter(session);
      if (ev === "SIGNED_OUT" && entered) location.reload();
    });
    sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (s) enter(s); else showLogin();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
