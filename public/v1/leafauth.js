/*!
 * LeafAuth Drop-in Auth SDK v1.0.0
 * Firebase-style Auth Engine with Leaflet-style single-script embeddability.
 */
(function (global) {
  "use strict";

  var DETECTED_BASE_URL = (function () {
    try {
      var script = document.currentScript;
      if (script && script.src) {
        return new URL(script.src, global.location.href).origin;
      }
      var scripts = document.getElementsByTagName("script");
      for (var i = scripts.length - 1; i >= 0; i--) {
        if (scripts[i].src && scripts[i].src.indexOf("leafauth") !== -1) {
          return new URL(scripts[i].src, global.location.href).origin;
        }
      }
    } catch (_) {}
    return global.location ? global.location.origin : "";
  })();

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function decodeJwtExp(token) {
    try {
      var parts = token.split(".");
      if (parts.length !== 3) return 0;
      var payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      return typeof payload.exp === "number" ? payload.exp * 1000 : 0;
    } catch (_) {
      return 0;
    }
  }

  function buildWidgetCss(theme) {
    var dark = theme.surfaceMode === "dark";
    var accent = theme.accentColor || "#0f766e";
    var radius = typeof theme.borderRadius === "number" ? theme.borderRadius : 12;
    var bg = dark ? "#11161d" : "#ffffff";
    var surface = dark ? "#18202a" : "#f8fafc";
    var border = dark ? "#273241" : "#e2e8f0";
    var text = dark ? "#f1f5f9" : "#0f172a";
    var muted = dark ? "#94a3b8" : "#64748b";
    var inputBg = dark ? "#0d1218" : "#ffffff";

    return [
      ":host { display: block; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: " + text + "; box-sizing: border-box; }",
      "*, *::before, *::after { box-sizing: border-box; }",
      ".la-card { width: 100%; max-width: 400px; margin: 0 auto; background: " + bg + "; border: 1px solid " + border + "; border-radius: " + radius + "px; padding: 26px 24px; box-shadow: " + (dark ? "0 18px 42px rgba(0,0,0,0.45)" : "0 12px 32px rgba(15,23,42,0.08)") + "; }",
      ".la-head { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }",
      ".la-logo { width: 38px; height: 38px; border-radius: " + Math.max(6, Math.round(radius * 0.7)) + "px; background: " + accent + "; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 16px; flex-shrink: 0; overflow: hidden; }",
      ".la-logo img { width: 100%; height: 100%; object-fit: cover; }",
      ".la-title { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; color: " + text + "; }",
      ".la-sub { margin: 2px 0 0; font-size: 13px; color: " + muted + "; }",
      ".la-tabs { display: flex; gap: 4px; background: " + surface + "; padding: 4px; border-radius: " + Math.max(6, radius - 2) + "px; border: 1px solid " + border + "; margin-bottom: 18px; }",
      ".la-tab { flex: 1; border: 0; background: transparent; color: " + muted + "; font-size: 12.5px; font-weight: 600; padding: 7px 8px; border-radius: " + Math.max(4, radius - 5) + "px; cursor: pointer; transition: all 0.15s ease; }",
      ".la-tab[data-active='true'] { background: " + bg + "; color: " + text + "; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }",
      ".la-field { margin-bottom: 13px; }",
      ".la-label { display: block; font-size: 12px; font-weight: 600; color: " + text + "; margin-bottom: 5px; }",
      ".la-input { width: 100%; height: 40px; padding: 0 12px; border-radius: " + Math.max(6, radius - 4) + "px; border: 1px solid " + border + "; background: " + inputBg + "; color: " + text + "; font-size: 14px; outline: none; transition: border-color 0.15s, box-shadow 0.15s; }",
      ".la-input:focus { border-color: " + accent + "; box-shadow: 0 0 0 3px color-mix(in srgb, " + accent + " 18%, transparent); }",
      ".la-btn { width: 100%; height: 41px; border: 0; border-radius: " + Math.max(6, radius - 4) + "px; background: " + accent + "; color: #ffffff; font-size: 14px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: opacity 0.15s, transform 0.1s; }",
      ".la-btn:hover { opacity: 0.93; }",
      ".la-btn:active { transform: translateY(1px); }",
      ".la-btn:disabled { opacity: 0.55; cursor: not-allowed; }",
      ".la-btn-sec { background: " + surface + "; color: " + text + "; border: 1px solid " + border + "; }",
      ".la-btn-sec:hover { background: " + border + "; opacity: 1; }",
      ".la-oauth-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin-bottom: 14px; }",
      ".la-oauth-btn { height: 38px; border-radius: " + Math.max(6, radius - 4) + "px; border: 1px solid " + border + "; background: " + inputBg + "; color: " + text + "; font-size: 13px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 7px; }",
      ".la-oauth-btn:hover { background: " + surface + "; }",
      ".la-divider { display: flex; align-items: center; gap: 10px; margin: 14px 0; color: " + muted + "; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.05em; }",
      ".la-divider::before, .la-divider::after { content: ''; flex: 1; height: 1px; background: " + border + "; }",
      ".la-alert { padding: 10px 12px; border-radius: " + Math.max(6, radius - 4) + "px; font-size: 12.5px; margin-bottom: 14px; line-height: 1.45; }",
      ".la-alert-err { background: rgba(220,38,38,0.1); border: 1px solid rgba(220,38,38,0.3); color: " + (dark ? "#fca5a5" : "#b91c1c") + "; }",
      ".la-alert-ok { background: rgba(15,118,110,0.1); border: 1px solid rgba(15,118,110,0.3); color: " + (dark ? "#5eead4" : "#0f766e") + "; }",
      ".la-alert-sandbox { background: rgba(217,119,6,0.12); border: 1px solid rgba(217,119,6,0.35); color: " + (dark ? "#fcd34d" : "#92400e") + "; }",
      ".la-code-pill { display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; font-size: 14px; letter-spacing: 2px; padding: 2px 8px; border-radius: 6px; background: rgba(0,0,0,0.08); margin-left: 4px; }",
      ".la-link-row { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; font-size: 12.5px; }",
      ".la-link { background: none; border: 0; padding: 0; color: " + accent + "; font-size: 12.5px; font-weight: 600; cursor: pointer; }",
      ".la-link:hover { text-decoration: underline; }",
      ".la-user-box { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: " + Math.max(6, radius - 3) + "px; background: " + surface + "; border: 1px solid " + border + "; margin-bottom: 14px; }",
      ".la-avatar { width: 42px; height: 42px; border-radius: 999px; background: " + accent + "; color: #fff; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; }",
      ".la-avatar img { width: 100%; height: 100%; object-fit: cover; }",
      ".la-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 999px; margin-top: 4px; }",
      ".la-badge-ok { background: rgba(16,185,129,0.14); color: " + (dark ? "#6ee7b7" : "#047857") + "; }",
      ".la-badge-warn { background: rgba(245,158,11,0.16); color: " + (dark ? "#fcd34d" : "#b45309") + "; }",
      ".la-actions { display: flex; gap: 8px; margin-top: 10px; }",
      ".la-foot { margin-top: 16px; padding-top: 12px; border-top: 1px solid " + border + "; display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: " + muted + "; }",
      ".la-foot a { color: " + muted + "; text-decoration: none; font-weight: 600; }",
    ].join("\n");
  }

  function LeafAuthClient(options) {
    if (!options || !options.projectKey) {
      throw new Error("LeafAuth.init requires { projectKey: 'pk_live_...' }");
    }
    this.projectKey = options.projectKey;
    this.baseUrl = (options.baseUrl || DETECTED_BASE_URL || "").replace(/\/+$/, "");
    this.storageKey = "leafauth_session_" + this.projectKey;
    this.themeOverride = options.theme || {};
    this.listeners = [];
    this.config = null;
    this.session = this._loadSession();
    this._modalHost = null;

    // Automatically complete OAuth redirect flows if ?leafauth_code=... is in URL
    this._checkRedirectCallback();
  }

  LeafAuthClient.prototype._loadSession = function () {
    try {
      var raw = global.localStorage.getItem(this.storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  };

  LeafAuthClient.prototype._saveSession = function (session) {
    this.session = session;
    try {
      if (session) {
        global.localStorage.setItem(this.storageKey, JSON.stringify(session));
      } else {
        global.localStorage.removeItem(this.storageKey);
      }
    } catch (_) {}
    this._emit();
  };

  LeafAuthClient.prototype._emit = function () {
    var payload = this.session
      ? { user: this.session.user, accessToken: this.session.accessToken, session: this.session }
      : { user: null, accessToken: null, session: null };
    for (var i = 0; i < this.listeners.length; i++) {
      try {
        this.listeners[i](payload);
      } catch (_) {}
    }
  };

  LeafAuthClient.prototype.onAuthStateChange = function (callback) {
    this.listeners.push(callback);
    // Immediately invoke with current state (Firebase style)
    var payload = this.session
      ? { user: this.session.user, accessToken: this.session.accessToken, session: this.session }
      : { user: null, accessToken: null, session: null };
    try {
      callback(payload);
    } catch (_) {}
    var self = this;
    return function unsubscribe() {
      self.listeners = self.listeners.filter(function (fn) {
        return fn !== callback;
      });
    };
  };

  LeafAuthClient.prototype._request = async function (path, options) {
    var opts = options || {};
    var headers = Object.assign(
      {
        "Content-Type": "application/json",
        "X-LeafAuth-Key": this.projectKey,
      },
      opts.headers || {},
    );
    var res = await fetch(this.baseUrl + path, {
      method: opts.method || "POST",
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    var data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      var err = new Error(data.error || "Request failed (" + res.status + ")");
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  };

  LeafAuthClient.prototype.fetchConfig = async function (force) {
    if (this.config && !force) return this.config;
    var cfg = await this._request("/api/v1/projects/" + encodeURIComponent(this.projectKey) + "/config", {
      method: "GET",
    });
    this.config = cfg;
    return cfg;
  };

  LeafAuthClient.prototype.getSession = function () {
    return this.session;
  };

  LeafAuthClient.prototype.getUser = function () {
    return this.session ? this.session.user : null;
  };

  LeafAuthClient.prototype.getToken = async function () {
    if (!this.session) return null;
    var expMs = decodeJwtExp(this.session.accessToken);
    if (expMs && Date.now() < expMs - 30000) {
      return this.session.accessToken;
    }
    if (this.session.refreshToken) {
      var refreshed = await this.refreshSession();
      return refreshed ? refreshed.accessToken : null;
    }
    return this.session.accessToken;
  };

  LeafAuthClient.prototype.refreshSession = async function () {
    if (!this.session || !this.session.refreshToken) return null;
    try {
      var data = await this._request("/api/v1/auth/refresh", {
        body: { refreshToken: this.session.refreshToken },
      });
      this._saveSession(data);
      return data;
    } catch (err) {
      this._saveSession(null);
      throw err;
    }
  };

  LeafAuthClient.prototype.signUp = async function (input) {
    var data = await this._request("/api/v1/auth/signup", { body: input });
    this._saveSession(data);
    return data;
  };

  LeafAuthClient.prototype.signIn = async function (input) {
    var data = await this._request("/api/v1/auth/signin", { body: input });
    this._saveSession(data);
    return data;
  };

  LeafAuthClient.prototype.requestOtp = async function (email) {
    return this._request("/api/v1/auth/otp/request", { body: { email: email } });
  };

  LeafAuthClient.prototype.verifyOtp = async function (input) {
    var data = await this._request("/api/v1/auth/otp/verify", { body: input });
    this._saveSession(data);
    return data;
  };

  LeafAuthClient.prototype.requestEmailVerification = async function (email) {
    return this._request("/api/v1/auth/verify-email/request", { body: { email: email } });
  };

  LeafAuthClient.prototype.confirmEmailVerification = async function (input) {
    var data = await this._request("/api/v1/auth/verify-email/confirm", { body: input });
    if (this.session && data.user) {
      this._saveSession(Object.assign({}, this.session, { user: data.user }));
    }
    return data;
  };

  LeafAuthClient.prototype.requestPasswordReset = async function (email) {
    return this._request("/api/v1/auth/password-reset/request", { body: { email: email } });
  };

  LeafAuthClient.prototype.confirmPasswordReset = async function (input) {
    return this._request("/api/v1/auth/password-reset/confirm", { body: input });
  };

  LeafAuthClient.prototype.updateProfile = async function (patch) {
    var token = await this.getToken();
    if (!token) throw new Error("Not authenticated");
    var data = await this._request("/api/v1/auth/me", {
      method: "PATCH",
      headers: { Authorization: "Bearer " + token },
      body: patch,
    });
    if (this.session && data.user) {
      this._saveSession(Object.assign({}, this.session, { user: data.user }));
    }
    return data.user;
  };

  LeafAuthClient.prototype.signOut = async function (opts) {
    var current = this.session;
    this._saveSession(null);
    if (!current) return;
    try {
      await this._request("/api/v1/auth/logout", {
        headers: current.accessToken ? { Authorization: "Bearer " + current.accessToken } : {},
        body: {
          refreshToken: current.refreshToken,
          allDevices: Boolean(opts && opts.allDevices),
        },
      });
    } catch (_) {}
  };

  LeafAuthClient.prototype._checkRedirectCallback = async function () {
    try {
      var url = new URL(global.location.href);
      var code = url.searchParams.get("leafauth_code");
      if (!code) return;
      url.searchParams.delete("leafauth_code");
      global.history.replaceState({}, document.title, url.toString());
      var data = await this._request("/api/v1/auth/oauth/exchange", { body: { code: code } });
      this._saveSession(data);
    } catch (_) {}
  };

  LeafAuthClient.prototype.signInWithOAuth = function (provider, opts) {
    var self = this;
    var options = opts || {};
    var mode = options.mode === "redirect" ? "redirect" : "popup";
    var url =
      this.baseUrl +
      "/api/v1/auth/oauth/" +
      encodeURIComponent(provider) +
      "?projectKey=" +
      encodeURIComponent(this.projectKey) +
      "&mode=" +
      mode +
      "&openerOrigin=" +
      encodeURIComponent(global.location.origin);

    if (mode === "redirect") {
      url += "&redirectTo=" + encodeURIComponent(options.redirectTo || global.location.href);
      global.location.href = url;
      return Promise.resolve(null);
    }

    return new Promise(function (resolve, reject) {
      var w = 480;
      var h = 620;
      var left = Math.max(0, (global.screen.width - w) / 2);
      var top = Math.max(0, (global.screen.height - h) / 2);
      var popup = global.open(
        url,
        "leafauth_oauth",
        "width=" + w + ",height=" + h + ",left=" + left + ",top=" + top + ",noopener=no",
      );

      if (!popup) {
        reject(new Error("Popup blocked by browser. Please allow popups or use redirect mode."));
        return;
      }

      var settled = false;
      function cleanup() {
        global.removeEventListener("message", onMessage);
        clearInterval(pollTimer);
      }

      async function onMessage(ev) {
        if (!ev.data || ev.data.type !== "leafauth:oauth") return;
        settled = true;
        cleanup();
        if (ev.data.error) {
          reject(new Error(ev.data.error));
          return;
        }
        try {
          var session = await self._request("/api/v1/auth/oauth/exchange", {
            body: { code: ev.data.code },
          });
          self._saveSession(session);
          resolve(session);
        } catch (err) {
          reject(err);
        }
      }

      global.addEventListener("message", onMessage);
      var pollTimer = setInterval(function () {
        if (popup.closed && !settled) {
          cleanup();
          reject(new Error("Sign-in window was closed"));
        }
      }, 400);
    });
  };

  LeafAuthClient.prototype.mount = function (target, mountOpts) {
    var self = this;
    var opts = mountOpts || {};
    var host = typeof target === "string" ? document.querySelector(target) : target;
    if (!host) throw new Error("LeafAuth.mount: container not found (" + target + ")");

    var shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    var state = {
      view: opts.view || "signin", // signin | signup | otp | reset | verify
      loading: false,
      error: "",
      info: "",
      sandboxCode: "",
      otpSent: false,
      resetSent: false,
      email: "",
      config: this.config,
      themeOverride: Object.assign({}, this.themeOverride, opts.theme || {}),
    };

    function getMergedTheme() {
      var base = (state.config && state.config.theme) || {
        brandName: "LeafAuth",
        tagline: "Sign in to continue",
        logoUrl: "",
        accentColor: "#0f766e",
        surfaceMode: "light",
        borderRadius: 12,
        buttonTextSignIn: "Sign in",
        buttonTextSignUp: "Create account",
      };
      return Object.assign({}, base, state.themeOverride);
    }

    function getAuthFlags() {
      return (state.config && state.config.auth) || {
        enableEmailPassword: true,
        enableOtp: true,
        enableEmailVerification: true,
        enablePasswordReset: true,
        enableGoogle: false,
        enableGithub: false,
        allowSignUp: true,
      };
    }

    function render() {
      var theme = getMergedTheme();
      var flags = getAuthFlags();
      var user = self.getUser();
      var initial = (theme.brandName || "L").slice(0, 1).toUpperCase();
      var logoHtml = theme.logoUrl
        ? '<img src="' + escapeHtml(theme.logoUrl) + '" alt="logo" />'
        : escapeHtml(initial);

      var alertHtml = "";
      if (state.error) {
        alertHtml += '<div class="la-alert la-alert-err">' + escapeHtml(state.error) + "</div>";
      }
      if (state.info) {
        alertHtml += '<div class="la-alert la-alert-ok">' + escapeHtml(state.info) + "</div>";
      }
      if (state.sandboxCode) {
        alertHtml +=
          '<div class="la-alert la-alert-sandbox">Sandbox Email Code: <span class="la-code-pill">' +
          escapeHtml(state.sandboxCode) +
          "</span></div>";
      }

      var bodyHtml = "";

      if (user && state.view !== "verify") {
        var uInit = (user.displayName || user.email || "U").slice(0, 1).toUpperCase();
        var avatarHtml = user.avatarUrl
          ? '<img src="' + escapeHtml(user.avatarUrl) + '" alt="avatar" />'
          : escapeHtml(uInit);

        bodyHtml =
          '<div class="la-user-box">' +
          '<div class="la-avatar">' + avatarHtml + "</div>" +
          '<div style="min-width:0;flex:1;">' +
          '<div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
          escapeHtml(user.displayName || user.email.split("@")[0]) +
          "</div>" +
          '<div style="font-size:12.5px;opacity:0.72;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
          escapeHtml(user.email) +
          "</div>" +
          (user.emailVerified
            ? '<span class="la-badge la-badge-ok">Verified email</span>'
            : '<span class="la-badge la-badge-warn">Unverified email</span>') +
          "</div></div>" +
          (!user.emailVerified && flags.enableEmailVerification
            ? '<button type="button" class="la-btn la-btn-sec" data-action="start-verify" style="margin-bottom:8px;">Verify Email Address</button>'
            : "") +
          '<div class="la-actions">' +
          '<button type="button" class="la-btn la-btn-sec" data-action="copy-jwt">Copy JWT</button>' +
          '<button type="button" class="la-btn" data-action="signout">Sign out</button>' +
          "</div>";
      } else if (state.view === "verify") {
        bodyHtml =
          '<form data-form="verify">' +
          '<div class="la-field"><label class="la-label">Email</label>' +
          '<input class="la-input" name="email" type="email" required value="' +
          escapeHtml(state.email || (user && user.email) || "") +
          '" /></div>' +
          '<div class="la-field"><label class="la-label">6-Digit Verification Code</label>' +
          '<input class="la-input" name="code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" required /></div>' +
          '<button class="la-btn" type="submit" ' + (state.loading ? "disabled" : "") + ">" +
          (state.loading ? "Verifying..." : "Confirm Verification") + "</button>" +
          '<div class="la-link-row">' +
          '<button type="button" class="la-link" data-action="resend-verify">Resend code</button>' +
          '<button type="button" class="la-link" data-view="signin">Back</button>' +
          "</div></form>";
      } else {
        // Tabs
        var tabs = '<div class="la-tabs">';
        if (flags.enableEmailPassword) {
          tabs +=
            '<button type="button" class="la-tab" data-view="signin" data-active="' +
            (state.view === "signin") +
            '">Sign In</button>';
          if (flags.allowSignUp) {
            tabs +=
              '<button type="button" class="la-tab" data-view="signup" data-active="' +
              (state.view === "signup") +
              '">Sign Up</button>';
          }
        }
        if (flags.enableOtp) {
          tabs +=
            '<button type="button" class="la-tab" data-view="otp" data-active="' +
            (state.view === "otp") +
            '">Magic Code</button>';
        }
        tabs += "</div>";

        var oauthHtml = "";
        if ((flags.enableGoogle || flags.enableGithub) && (state.view === "signin" || state.view === "signup")) {
          oauthHtml += '<div class="la-oauth-row">';
          if (flags.enableGoogle) {
            oauthHtml +=
              '<button type="button" class="la-oauth-btn" data-oauth="google">' +
              '<svg width="16" height="16" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9z"/></svg>' +
              "Google</button>";
          }
          if (flags.enableGithub) {
            oauthHtml +=
              '<button type="button" class="la-oauth-btn" data-oauth="github">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5C5.6.5.5 5.6.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2.9-.3 1.9-.4 2.9-.4s2 .1 2.9.4c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6 4.6-1.5 7.9-5.8 7.9-10.9C23.5 5.6 18.4.5 12 .5z"/></svg>' +
              "GitHub</button>";
          }
          oauthHtml += '</div><div class="la-divider">or continue with email</div>';
        }

        if (state.view === "signin") {
          bodyHtml =
            tabs +
            oauthHtml +
            '<form data-form="signin">' +
            '<div class="la-field"><label class="la-label">Email</label>' +
            '<input class="la-input" name="email" type="email" autocomplete="email" placeholder="you@example.com" required value="' +
            escapeHtml(state.email) +
            '" /></div>' +
            '<div class="la-field"><label class="la-label">Password</label>' +
            '<input class="la-input" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required /></div>' +
            '<button class="la-btn" type="submit" ' + (state.loading ? "disabled" : "") + ">" +
            (state.loading ? "Signing in..." : escapeHtml(theme.buttonTextSignIn || "Sign in")) +
            "</button>" +
            (flags.enablePasswordReset
              ? '<div class="la-link-row"><span></span><button type="button" class="la-link" data-view="reset">Forgot password?</button></div>'
              : "") +
            "</form>";
        } else if (state.view === "signup") {
          bodyHtml =
            tabs +
            oauthHtml +
            '<form data-form="signup">' +
            '<div class="la-field"><label class="la-label">Full Name</label>' +
            '<input class="la-input" name="displayName" type="text" autocomplete="name" placeholder="Jane Doe" /></div>' +
            '<div class="la-field"><label class="la-label">Email</label>' +
            '<input class="la-input" name="email" type="email" autocomplete="email" placeholder="you@example.com" required value="' +
            escapeHtml(state.email) +
            '" /></div>' +
            '<div class="la-field"><label class="la-label">Password</label>' +
            '<input class="la-input" name="password" type="password" autocomplete="new-password" placeholder="At least 8 characters" minlength="8" required /></div>' +
            '<button class="la-btn" type="submit" ' + (state.loading ? "disabled" : "") + ">" +
            (state.loading ? "Creating account..." : escapeHtml(theme.buttonTextSignUp || "Create account")) +
            "</button></form>";
        } else if (state.view === "otp") {
          bodyHtml =
            tabs +
            '<form data-form="' + (state.otpSent ? "otp-verify" : "otp-request") + '">' +
            '<div class="la-field"><label class="la-label">Email</label>' +
            '<input class="la-input" name="email" type="email" placeholder="you@example.com" required value="' +
            escapeHtml(state.email) +
            '" ' + (state.otpSent ? "readonly" : "") + " /></div>" +
            (state.otpSent
              ? '<div class="la-field"><label class="la-label">6-Digit Magic Code</label>' +
                '<input class="la-input" name="code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" required /></div>'
              : "") +
            '<button class="la-btn" type="submit" ' + (state.loading ? "disabled" : "") + ">" +
            (state.loading
              ? "Please wait..."
              : state.otpSent
                ? "Verify & Sign in"
                : "Send 6-Digit Code") +
            "</button>" +
            (state.otpSent
              ? '<div class="la-link-row"><button type="button" class="la-link" data-action="otp-reset">Use different email</button></div>'
              : "") +
            "</form>";
        } else if (state.view === "reset") {
          bodyHtml =
            '<form data-form="' + (state.resetSent ? "reset-confirm" : "reset-request") + '">' +
            '<div class="la-field"><label class="la-label">Email</label>' +
            '<input class="la-input" name="email" type="email" placeholder="you@example.com" required value="' +
            escapeHtml(state.email) +
            '" ' + (state.resetSent ? "readonly" : "") + " /></div>" +
            (state.resetSent
              ? '<div class="la-field"><label class="la-label">6-Digit Reset Code</label>' +
                '<input class="la-input" name="code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" required /></div>' +
                '<div class="la-field"><label class="la-label">New Password</label>' +
                '<input class="la-input" name="newPassword" type="password" minlength="8" placeholder="At least 8 characters" required /></div>'
              : "") +
            '<button class="la-btn" type="submit" ' + (state.loading ? "disabled" : "") + ">" +
            (state.loading ? "Processing..." : state.resetSent ? "Update Password" : "Send Reset Code") +
            "</button>" +
            '<div class="la-link-row"><button type="button" class="la-link" data-view="signin">Back to Sign In</button></div>' +
            "</form>";
        }
      }

      shadow.innerHTML =
        "<style>" + buildWidgetCss(theme) + "</style>" +
        '<div class="la-card">' +
        '<div class="la-head">' +
        '<div class="la-logo">' + logoHtml + "</div>" +
        '<div><h3 class="la-title">' + escapeHtml(theme.brandName || "LeafAuth") + "</h3>" +
        '<p class="la-sub">' + escapeHtml(theme.tagline || "Sign in to continue") + "</p></div>" +
        "</div>" +
        alertHtml +
        bodyHtml +
        '<div class="la-foot"><span>Secured by <a href="' + escapeHtml(self.baseUrl) + '" target="_blank" rel="noreferrer">LeafAuth</a></span><span>RS256 JWT</span></div>' +
        "</div>";

      // Bind navigation buttons
      shadow.querySelectorAll("[data-view]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.view = btn.getAttribute("data-view");
          state.error = "";
          state.info = "";
          state.sandboxCode = "";
          state.otpSent = false;
          state.resetSent = false;
          render();
        });
      });

      // Bind OAuth buttons
      shadow.querySelectorAll("[data-oauth]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var provider = btn.getAttribute("data-oauth");
          state.error = "";
          state.loading = true;
          render();
          try {
            var session = await self.signInWithOAuth(provider);
            if (session && opts.onAuth) opts.onAuth(session);
          } catch (err) {
            state.error = err.message || "OAuth sign-in failed";
          } finally {
            state.loading = false;
            render();
          }
        });
      });

      // Bind actions
      var signOutBtn = shadow.querySelector("[data-action='signout']");
      if (signOutBtn) {
        signOutBtn.addEventListener("click", async function () {
          await self.signOut();
          state.info = "Signed out";
          state.sandboxCode = "";
          if (opts.onSignOut) opts.onSignOut();
          render();
        });
      }

      var copyJwtBtn = shadow.querySelector("[data-action='copy-jwt']");
      if (copyJwtBtn) {
        copyJwtBtn.addEventListener("click", async function () {
          var tok = await self.getToken();
          if (tok && navigator.clipboard) {
            await navigator.clipboard.writeText(tok);
            state.info = "Access JWT copied to clipboard";
            render();
          }
        });
      }

      var startVerifyBtn = shadow.querySelector("[data-action='start-verify']");
      if (startVerifyBtn) {
        startVerifyBtn.addEventListener("click", async function () {
          var u = self.getUser();
          if (!u) return;
          state.email = u.email;
          state.view = "verify";
          state.loading = true;
          state.error = "";
          render();
          try {
            var res = await self.requestEmailVerification(u.email);
            state.info = "Verification code sent to " + u.email;
            state.sandboxCode = res.sandboxPreviewCode || "";
          } catch (err) {
            state.error = err.message;
          } finally {
            state.loading = false;
            render();
          }
        });
      }

      var resendVerifyBtn = shadow.querySelector("[data-action='resend-verify']");
      if (resendVerifyBtn) {
        resendVerifyBtn.addEventListener("click", async function () {
          if (!state.email) return;
          state.loading = true;
          state.error = "";
          render();
          try {
            var res = await self.requestEmailVerification(state.email);
            state.info = "New verification code sent";
            state.sandboxCode = res.sandboxPreviewCode || "";
          } catch (err) {
            state.error = err.message;
          } finally {
            state.loading = false;
            render();
          }
        });
      }

      var otpResetBtn = shadow.querySelector("[data-action='otp-reset']");
      if (otpResetBtn) {
        otpResetBtn.addEventListener("click", function () {
          state.otpSent = false;
          state.sandboxCode = "";
          state.info = "";
          render();
        });
      }

      // Bind form submission
      var form = shadow.querySelector("form[data-form]");
      if (form) {
        form.addEventListener("submit", async function (e) {
          e.preventDefault();
          var kind = form.getAttribute("data-form");
          var fd = new FormData(form);
          var emailVal = String(fd.get("email") || "").trim();
          if (emailVal) state.email = emailVal;

          state.loading = true;
          state.error = "";
          state.info = "";
          render();

          try {
            if (kind === "signin") {
              var s = await self.signIn({
                email: emailVal,
                password: String(fd.get("password") || ""),
              });
              state.sandboxCode = "";
              if (opts.onAuth) opts.onAuth(s);
            } else if (kind === "signup") {
              var created = await self.signUp({
                displayName: String(fd.get("displayName") || ""),
                email: emailVal,
                password: String(fd.get("password") || ""),
              });
              state.sandboxCode = created.sandboxPreviewCode || "";
              state.info = created.emailVerificationSent
                ? "Account created! Check your email for the verification code."
                : "Account created!";
              if (opts.onAuth) opts.onAuth(created);
            } else if (kind === "otp-request") {
              var otpRes = await self.requestOtp(emailVal);
              state.otpSent = true;
              state.info = "6-digit magic code sent to " + emailVal;
              state.sandboxCode = otpRes.sandboxPreviewCode || "";
            } else if (kind === "otp-verify") {
              var verified = await self.verifyOtp({
                email: emailVal,
                code: String(fd.get("code") || "").trim(),
              });
              state.otpSent = false;
              state.sandboxCode = "";
              if (opts.onAuth) opts.onAuth(verified);
            } else if (kind === "reset-request") {
              var resetRes = await self.requestPasswordReset(emailVal);
              state.resetSent = true;
              state.info = "Reset code sent to " + emailVal;
              state.sandboxCode = resetRes.sandboxPreviewCode || "";
            } else if (kind === "reset-confirm") {
              await self.confirmPasswordReset({
                email: emailVal,
                code: String(fd.get("code") || "").trim(),
                newPassword: String(fd.get("newPassword") || ""),
              });
              state.resetSent = false;
              state.sandboxCode = "";
              state.view = "signin";
              state.info = "Password updated! You can now sign in with your new password.";
            } else if (kind === "verify") {
              await self.confirmEmailVerification({
                email: emailVal,
                code: String(fd.get("code") || "").trim(),
              });
              state.sandboxCode = "";
              state.view = "signin";
              state.info = "Email address verified!";
            }
          } catch (err) {
            state.error = err.message || "Something went wrong";
          } finally {
            state.loading = false;
            render();
          }
        });
      }
    }

    render();

    this.fetchConfig()
      .then(function (cfg) {
        state.config = cfg;
        render();
      })
      .catch(function (err) {
        state.error = err.message || "Could not load LeafAuth project config";
        render();
      });

    var unsub = this.onAuthStateChange(function () {
      render();
    });

    return {
      unmount: function () {
        unsub();
        shadow.innerHTML = "";
      },
      setView: function (nextView) {
        state.view = nextView;
        state.error = "";
        render();
      },
      setTheme: function (nextTheme) {
        state.themeOverride = Object.assign({}, state.themeOverride, nextTheme || {});
        render();
      },
    };
  };

  LeafAuthClient.prototype.openModal = function (opts) {
    this.closeModal();
    var self = this;
    var overlay = document.createElement("div");
    overlay.setAttribute("data-leafauth-modal", "true");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:2147483640;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;";
    var container = document.createElement("div");
    container.style.cssText = "position:relative;width:100%;max-width:400px;";
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.innerHTML = "&times;";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.style.cssText =
      "position:absolute;top:10px;right:12px;z-index:2;border:0;background:transparent;font-size:22px;line-height:1;cursor:pointer;color:#64748b;padding:4px 8px;";
    closeBtn.onclick = function () {
      self.closeModal();
    };
    overlay.onclick = function (e) {
      if (e.target === overlay) self.closeModal();
    };
    var widgetMount = document.createElement("div");
    container.appendChild(closeBtn);
    container.appendChild(widgetMount);
    overlay.appendChild(container);
    document.body.appendChild(overlay);

    var wrappedOpts = Object.assign({}, opts || {}, {
      onAuth: function (session) {
        if (opts && opts.onAuth) opts.onAuth(session);
        if (!opts || opts.closeOnAuth !== false) {
          setTimeout(function () {
            self.closeModal();
          }, 350);
        }
      },
    });
    var handle = this.mount(widgetMount, wrappedOpts);
    this._modalHost = { overlay: overlay, handle: handle };
    return handle;
  };

  LeafAuthClient.prototype.closeModal = function () {
    if (this._modalHost) {
      try {
        this._modalHost.handle.unmount();
      } catch (_) {}
      if (this._modalHost.overlay.parentNode) {
        this._modalHost.overlay.parentNode.removeChild(this._modalHost.overlay);
      }
      this._modalHost = null;
    }
  };

  var LeafAuth = {
    version: "1.0.0",
    init: function (options) {
      return new LeafAuthClient(options);
    },
    autoMount: function () {
      var nodes = document.querySelectorAll("[data-leafauth-key]");
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.getAttribute("data-leafauth-mounted") === "true") continue;
        el.setAttribute("data-leafauth-mounted", "true");
        var key = el.getAttribute("data-leafauth-key");
        var baseUrl = el.getAttribute("data-leafauth-url") || undefined;
        var view = el.getAttribute("data-leafauth-view") || "signin";
        var client = new LeafAuthClient({ projectKey: key, baseUrl: baseUrl });
        client.mount(el, { view: view });
      }
    },
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        LeafAuth.autoMount();
      });
    } else {
      LeafAuth.autoMount();
    }
  }

  global.LeafAuth = LeafAuth;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = LeafAuth;
  }
})(typeof window !== "undefined" ? window : globalThis);
