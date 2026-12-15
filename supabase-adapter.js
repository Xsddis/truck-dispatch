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
    "#loginOverlay{position:fixed;inset:0;z-index:100;background:#eaf5ff;display:flex;align-items:center;justify-content:center;padding:16px;font-family:Inter,system-ui,sans-serif;color:#17202b}" +
    "#loginOverlay[hidden]{display:none!important}" +
    "#loginOverlay .card{background:#fff;border:1px solid #d5dbe3;border-radius:10px;padding:24px;width:100%;max-width:380px;display:grid;gap:12px}" +
    "#loginOverlay h1{margin:0;font-size:22px}" +
    "#loginOverlay p{margin:0;color:#5b6776;font-size:13px}" +
    "#loginOverlay label{display:grid;gap:4px;font-size:13px;font-weight:600}" +
    "#loginOverlay input{font:inherit;padding:9px 10px;border:1px solid #d5dbe3;border-radius:6px}" +
    "#loginOverlay button{font:inherit;font-weight:600;padding:9px 12px;border-radius:6px;border:1px solid #d5dbe3;background:#fff;cursor:pointer}" +
    "#loginOverlay button.primary{background:#f97316;border-color:#f97316;color:#fff}" +
    "#loginOverlay .msg{font-size:13px;min-height:18px}" +
    "#loginOverlay .msg.bad{color:#b42318}#loginOverlay .msg.good{color:#1b7a46}";
  document.head.appendChild(css);

  var ov = document.createElement("div");
  ov.id = "loginOverlay";
  ov.innerHTML =
    '<form class="card" id="loginForm" autocomplete="on">' +
    "<h1>XSD Truck Dispatch</h1>" +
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
