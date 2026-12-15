(() => {
  const ACCOUNT_API = "https://krox-accounts.kroxenstudios.workers.dev";
  const TOKEN_KEY = "krox-token";
  const USER_KEY = "krox-user";
  const ERROR_TEXT = {
    login_falsch: "Benutzername oder Passwort falsch.",
    zu_viele_versuche: "Zu viele Versuche. Bitte später erneut probieren.",
    name_vergeben: "Dieser Benutzername ist schon vergeben.",
    name_ungueltig: "Benutzername: 3–20 Zeichen aus a–z, 0–9, _ und -.",
    name_reserviert: "Dieser Name ist reserviert.",
    code_ungueltig: "Dieser Wiederherstellungscode ist ungültig, abgelaufen oder aufgebraucht.",
  };

  const screen = document.createElement("section");
  screen.className = "krox-auth-screen";
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-modal", "true");
  screen.setAttribute("aria-labelledby", "krox-auth-title");
  screen.hidden = true;

  const style = document.createElement("style");
  style.textContent = `
    .krox-auth-screen { position: fixed; z-index: 20; inset: 0; display: grid; place-items: center; overflow-y: auto; padding: 20px; background: rgba(0,0,0,.94); color: #f5f5f7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .krox-auth-screen[hidden] { display: none; }
    .krox-auth-panel { width: min(100%, 420px); padding: 28px; border: 1px solid #383838; border-radius: 18px; background: #090909; box-shadow: 0 24px 80px #000; }
    .krox-auth-panel h2 { margin: 0 0 10px; font-size: 1.4rem; }
    .krox-auth-panel p { color: #aaa; line-height: 1.5; }
    .krox-auth-panel form { display: grid; gap: 12px; margin-top: 20px; }
    .krox-auth-panel label { display: grid; gap: 6px; color: #ddd; font-size: .9rem; }
    .krox-auth-panel input { width: 100%; padding: 12px; border: 1px solid #383838; border-radius: 10px; outline: none; background: #050505; color: #f5f5f7; font: inherit; }
    .krox-auth-panel input:focus { border-color: #aaa; box-shadow: 0 0 0 3px rgba(255,255,255,.08); }
    .krox-auth-panel button { min-height: 42px; padding: 9px 14px; border: 1px solid #eee; border-radius: 10px; background: #eee; color: #080808; font: inherit; font-weight: 600; cursor: pointer; }
    .krox-auth-panel button:disabled { opacity: .55; cursor: wait; }
    .krox-auth-links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
    .krox-auth-links button { min-height: 0; padding: 4px 0; border: 0; background: transparent; color: #ddd; font-size: .9rem; text-decoration: underline; text-underline-offset: 3px; }
    .krox-auth-error { color: #ff9a9a !important; }
    .krox-auth-code { display: block; margin: 16px 0; padding: 14px; border: 1px solid #444; border-radius: 10px; background: #050505; color: #fff; font: 1rem ui-monospace, monospace; overflow-wrap: anywhere; user-select: all; }
    .krox-auth-account { display: flex; align-items: center; gap: 10px; margin-left: auto; color: #ddd; font-size: .85rem; }
    .krox-auth-account button { padding: 6px 10px; border: 1px solid #444; border-radius: 8px; background: #171717; color: #fff; font: inherit; cursor: pointer; }
    @media (max-width: 560px) { .krox-auth-panel { padding: 22px; } .krox-auth-account { font-size: .72rem; } }
  `;
  document.head.append(style);
  document.body.append(screen);

  const localGet = (key) => {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      console.error("Der Kontospeicher ist nicht verfügbar:", error);
      return null;
    }
  };

  const localSet = (key, value) => {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      console.error("Die Kontodaten konnten nicht gespeichert werden:", error);
      return false;
    }
  };

  const localDelete = (key) => {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.error("Die Kontodaten konnten nicht gelöscht werden:", error);
    }
  };

  async function request(method, path, body, token = null) {
    let response;
    try {
      response = await fetch(`${ACCOUNT_API}${path}`, {
        method,
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      const networkError = new Error("netz");
      networkError.cause = error;
      throw networkError;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "server");
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async function deriveKey(password, username) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: new TextEncoder().encode(
          `krox-accounts-v1:${username.toLowerCase()}`
        ),
        iterations: 310000,
      },
      key,
      256
    );
    return [...new Uint8Array(bits)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  function element(tag, attributes = {}, text = "") {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
      if (name === "className") node.className = value;
      else node.setAttribute(name, value);
    }
    if (text) node.textContent = text;
    return node;
  }

  function setStatus(username) {
    const status = document.querySelector(".status");
    if (!status) return;

    const account = element("div", { className: "krox-auth-account" });
    account.append(element("span", {}, `angemeldet als ${username}`));
    const logout = element("button", { type: "button" }, "Abmelden");
    logout.addEventListener("click", async () => {
      const token = localGet(TOKEN_KEY);
      try {
        if (token) await request("POST", "/logout", undefined, token);
      } catch (error) {
        console.error("Die Abmeldung am Kontoserver ist fehlgeschlagen:", error);
      }
      localDelete(TOKEN_KEY);
      localDelete(USER_KEY);
      showForm("login", "Du wurdest abgemeldet.");
    });
    account.append(logout);
    status.replaceChildren(account);
  }

  function enterChat(username) {
    screen.hidden = true;
    const accountName = username || localGet(USER_KEY) || "Konto";
    setStatus(accountName);
    window.dispatchEvent(
      new CustomEvent("krox-auth-success", {
        detail: { username: accountName },
      })
    );
  }

  function saveSession(data) {
    if (typeof data.token !== "string" || !data.token || typeof data.username !== "string") {
      throw new Error("server");
    }
    if (!localSet(TOKEN_KEY, data.token) || !localSet(USER_KEY, data.username)) {
      throw new Error("speicher");
    }
  }

  function errorText(error) {
    if (error.message === "netz") return "Der Kontoserver ist nicht erreichbar. Bitte prüfe deine Verbindung.";
    if (error.message === "speicher") return "Der Browser kann deine Anmeldung nicht speichern. Bitte erlaube Website-Speicher.";
    if (error.message === "login_falsch" && typeof error.data?.left === "number") {
      return error.data.left > 0
        ? `Benutzername oder Passwort falsch. Noch ${error.data.left} Versuche.`
        : "Benutzername oder Passwort falsch. Die Anmeldung ist vorübergehend gesperrt.";
    }
    if (error.message === "zu_viele_versuche") return "Zu viele Versuche. Bitte später erneut probieren.";
    return ERROR_TEXT[error.message] || "Die Anmeldung ist fehlgeschlagen. Bitte versuche es erneut.";
  }

  function showRecoveryCode(code) {
    screen.replaceChildren();
    const panel = element("div", { className: "krox-auth-panel" });
    panel.append(
      element("h2", { id: "krox-auth-title" }, "Wiederherstellungscode sichern"),
      element("p", {}, "Bewahre diesen Code sicher auf. Er wird nur jetzt angezeigt und wird zum Zurücksetzen deines Passworts benötigt."),
      element("code", { className: "krox-auth-code" }, code)
    );
    const actions = element("div", { className: "krox-auth-links" });
    const copy = element("button", { type: "button" }, "Code kopieren");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code);
        copy.textContent = "Kopiert ✓";
      } catch (error) {
        console.error("Der Wiederherstellungscode konnte nicht kopiert werden:", error);
        copy.textContent = "Bitte manuell speichern";
      }
    });
    const continueButton = element("button", { type: "button" }, "Zum Chat");
    continueButton.addEventListener("click", () => enterChat(localGet(USER_KEY)));
    actions.append(copy, continueButton);
    panel.append(actions);
    screen.append(panel);
    screen.hidden = false;
    continueButton.focus();
  }

  function showForm(mode = "login", notice = "") {
    screen.replaceChildren();
    const panel = element("div", { className: "krox-auth-panel" });
    const titles = {
      login: "Bei KroxAI anmelden",
      register: "Konto erstellen",
      recover: "Passwort zurücksetzen",
    };
    panel.append(
      element("h2", { id: "krox-auth-title" }, titles[mode]),
      element("p", {}, "Melde dich mit deinem Junkwing-Konto an oder erstelle ein KroxenStudios-Konto.")
    );

    if (notice) panel.append(element("p", { role: "status" }, notice));
    const error = element("p", { className: "krox-auth-error", role: "alert" });
    error.hidden = true;
    panel.append(error);

    const form = element("form", {});
    const username = element("input", {
      id: "krox-auth-username",
      name: "username",
      type: "text",
      autocomplete: "username",
      maxlength: "20",
      required: "required",
      autocapitalize: "none",
      spellcheck: "false",
    });
    username.placeholder = "Benutzername";
    form.append(element("label", { for: username.id }, "Benutzername"), username);

    let recoveryInput = null;
    if (mode === "recover") {
      recoveryInput = element("input", {
        id: "krox-auth-recovery",
        name: "recovery",
        type: "text",
        autocomplete: "off",
        required: "required",
        spellcheck: "false",
      });
      recoveryInput.placeholder = "Wiederherstellungscode";
      form.append(element("label", { for: recoveryInput.id }, "Wiederherstellungscode"), recoveryInput);
    }

    const password = element("input", {
      id: "krox-auth-password",
      name: "password",
      type: "password",
      autocomplete: mode === "login" ? "current-password" : "new-password",
      minlength: mode === "login" ? "1" : "8",
      required: "required",
    });
    password.placeholder = mode === "recover" ? "Neues Passwort" : "Passwort";
    form.append(element("label", { for: password.id }, password.placeholder), password);

    let repeat = null;
    if (mode === "register" || mode === "recover") {
      repeat = element("input", {
        id: "krox-auth-repeat",
        name: "repeat-password",
        type: "password",
        autocomplete: "new-password",
        minlength: "8",
        required: "required",
      });
      repeat.placeholder = "Passwort wiederholen";
      form.append(element("label", { for: repeat.id }, repeat.placeholder), repeat);
    }

    const submit = element("button", { type: "submit" }, titles[mode]);
    form.append(submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = username.value.trim().toLowerCase();
      if (repeat && password.value !== repeat.value) {
        error.textContent = "Die Passwörter stimmen nicht überein.";
        error.hidden = false;
        return;
      }
      if (repeat && password.value.length < 8) {
        error.textContent = "Das Passwort braucht mindestens 8 Zeichen.";
        error.hidden = false;
        return;
      }

      submit.disabled = true;
      error.hidden = true;
      try {
        const key = await deriveKey(password.value, name);
        let data;
        if (mode === "login") {
          data = await request("POST", "/login", { username: name, key });
        } else if (mode === "register") {
          data = await request("POST", "/register", { username: name, key });
        } else {
          data = await request("POST", "/recover", {
            username: name,
            recovery: recoveryInput.value.trim(),
            newKey: key,
          });
        }

        saveSession(data);
        if (mode !== "login" && typeof data.recovery === "string") {
          showRecoveryCode(data.recovery);
          return;
        }
        enterChat(data.username);
      } catch (requestError) {
        error.textContent = errorText(requestError);
        error.hidden = false;
        submit.disabled = false;
      }
    });

    panel.append(form);
    const links = element("div", { className: "krox-auth-links" });
    const link = (nextMode, text) => {
      const button = element("button", { type: "button" }, text);
      button.addEventListener("click", () => showForm(nextMode));
      return button;
    };
    if (mode === "login") {
      links.append(link("register", "Neues Konto erstellen"), link("recover", "Passwort vergessen?"));
    } else {
      links.append(link("login", "Zurück zur Anmeldung"));
    }
    panel.append(links);
    screen.append(panel);
    screen.hidden = false;
    username.focus();
  }

  window.KroxAuth = {
    token: () => localGet(TOKEN_KEY),
    requireLogin: () => showForm("login"),
  };

  async function initialize() {
    const token = localGet(TOKEN_KEY);
    if (!token) {
      showForm("login");
      return;
    }

    try {
      const account = await request("GET", "/me", undefined, token);
      const username = typeof account.username === "string" ? account.username : localGet(USER_KEY);
      if (!username) throw new Error("server");
      localSet(USER_KEY, username);
      enterChat(username);
    } catch (error) {
      if (error.status === 401) {
        localDelete(TOKEN_KEY);
        localDelete(USER_KEY);
        showForm("login", "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.");
        return;
      }
      showForm("login", "Deine Anmeldung konnte nicht geprüft werden. Prüfe deine Verbindung und melde dich erneut an.");
      console.error("Die gespeicherte Anmeldung konnte nicht geprüft werden:", error);
    }
  }

  initialize();
})();
