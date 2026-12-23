/**
 * chat-frontend
 * enter sendet, strg+enter fügt zeilenumbruch ein.
 */

const WORKER_URL = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? location.origin
  : "https://kroxai-intern.kroxai.workers.dev";

const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");
const modelSelect = document.getElementById("model-select");
const webSearchInput = document.getElementById("web-search");

const DAILY_MESSAGE_LIMIT = 20;
const MESSAGE_COUNT_COOKIE = "kroxai_message_count";
const LIMIT_COOKIE = "kroxai_daily_limit";
const SUPPORTED_VERSIONS = new Set(["1.0", "1.1"]);
const VERLAUF_LAENGE = 30;

let isProcessing = false;

if (
  !chatMessages ||
  !userInput ||
  !sendButton ||
  !typingIndicator ||
  !modelSelect ||
  !webSearchInput
) {
  console.error("Chat konnte nicht gestartet werden: Ein UI-Element fehlt.");
} else {
  if (!SUPPORTED_VERSIONS.has(modelSelect.value)) {
    modelSelect.value = "1.1";
  }

  userInput.addEventListener("input", function () {
    this.style.height = "auto";
    this.style.height = `${this.scrollHeight}px`;
  });

  userInput.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;

    event.preventDefault();

    if (event.ctrlKey) {
      const start = this.selectionStart;
      const end = this.selectionEnd;

      this.setRangeText("\n", start, end, "end");
      this.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }

    sendMessage();
  });

  sendButton.addEventListener("click", sendMessage);
  krox_speicher.start(zeigeChat);
}

function zeigeChat(nachrichten) {
  chatMessages.replaceChildren();
  for (const n of nachrichten) {
    addMessageToChat(n.role, n.zeigen ?? n.content, n.benutzt);
  }
}

function getCookie(name) {
  const prefix = `${name}=`;
  const entry = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(prefix));

  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null;
}

function setCookieUntilMidnight(name, value) {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);

  const maxAge = Math.max(1, Math.floor((midnight - now) / 1000));
  const secure = location.protocol === "https:" ? "; Secure" : "";

  document.cookie =
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}; ` +
    `Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
}

function getDailyMessageCount() {
  const count = Number.parseInt(getCookie(MESSAGE_COUNT_COOKIE) || "0", 10);
  return Number.isFinite(count) && count >= 0 ? count : 0;
}

function recordDailyMessage() {
  const newCount = getDailyMessageCount() + 1;
  setCookieUntilMidnight(MESSAGE_COUNT_COOKIE, String(newCount));

  if (newCount >= DAILY_MESSAGE_LIMIT) {
    setCookieUntilMidnight(LIMIT_COOKIE, "1");
  }

  return newCount <= DAILY_MESSAGE_LIMIT;
}

async function fetchKroxAiWebsite(path = "") {
  const safePath = path
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");

  const apiPath = safePath
    ? `/api/sites/KroxAI/${safePath}`
    : "/api/sites/KroxAI/";

  const response = await fetch(new URL(apiPath, WORKER_URL), {
    method: "GET",
  });

  if (!response.ok) {
    throw new Error(`website-API-fehler: ${response.status}`);
  }

  return response;
}

function getChatEndpoint() {
  const version = modelSelect.value;

  if (!SUPPORTED_VERSIONS.has(version)) {
    throw new Error(`nicht unterstützte KroxAI-Version: ${version}`);
  }

  return new URL(`/api/chat/${version}`, WORKER_URL);
}

async function sendMessage() {
  const message = userInput.value.trim();

  const mitBild = krox_bild.hat();
  const abschreiben = mitBild && krox_bild.nurText();

  if ((message === "" && !mitBild) || isProcessing) return;

  if (
    getCookie(LIMIT_COOKIE) === "1" ||
    getDailyMessageCount() >= DAILY_MESSAGE_LIMIT
  ) {
    setCookieUntilMidnight(LIMIT_COOKIE, "1");
    addMessageToChat(
      "assistant",
      "Das Tageslimit von 20 Nachrichten ist erreicht."
    );
    return;
  }

  if (!recordDailyMessage()) {
    addMessageToChat(
      "assistant",
      "Das Tageslimit von 20 Nachrichten ist erreicht. Versuch es morgen wieder."
    );
    return;
  }

  isProcessing = true;
  userInput.disabled = true;
  sendButton.disabled = true;
  modelSelect.disabled = true;
  webSearchInput.disabled = true;
  krox_speicher.sperre(true);

  addMessageToChat("user", mitBild ? `[bild] ${message}`.trim() : message);

  userInput.value = "";
  userInput.style.height = "auto";

  if (typeof startRequestTimer === "function") {
    startRequestTimer();
  } else {
    typingIndicator.classList.add("visible");
  }

  try {
    let inhalt = message;
    let gesehen = "";
    if (mitBild) {
      setzeStatus(abschreiben ? "liest den text" : "schaut sich das bild an");
      gesehen = await krox_bild.lies(WORKER_URL, message);
      inhalt = abschreiben
        ? message || "lies den text aus dem bild"
        : `${message || "was ist auf dem bild?"}\n\n[bild: ${gesehen}]`;
    }
    krox_speicher.fuege(
      mitBild
        ? { role: "user", content: inhalt, zeigen: `[bild] ${message}`.trim() }
        : { role: "user", content: inhalt }
    );

    if (abschreiben) {
      const block = `\`\`\`text\n${gesehen.replaceAll("```", "~~~")}\n\`\`\``;
      addMessageToChat("assistant", block);
      krox_speicher.fuege({ role: "assistant", content: block });
      return;
    }

    const assistantMessageEl = addMessageToChat("assistant", "");
    assistantMessageEl.hidden = true;
    const assistantTextEl = assistantMessageEl.querySelector(".inhalt");

    const response = await fetch(getChatEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: krox_speicher
          .nachrichten()
          .slice(-VERLAUF_LAENGE)
          .map(({ role, content }) => ({ role, content })),
        memory: krox_werkzeuge.aktiv().includes("merken") ? krox_speicher.fakten() : [],
        status: true,
        think: document.getElementById("think-mode").value === "gruendlich",
        web_search: webSearchInput.checked,
        tools: krox_werkzeuge.aktiv(),
      }),
    });

    if (!response.ok) {
      throw new Error(
        `Serverfehler: ${response.status} ${response.statusText}`
      );
    }

    if (!response.body) {
      throw new Error("Die Serverantwort enthält keinen Datenstrom.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let responseText = "";
    let buffer = "";
    let receivedDone = false;
    let benutzt = [];
    let geplant = false;

    function showAssistantText() {
      if (geplant) return;
      geplant = true;
      requestAnimationFrame(() => {
        geplant = false;
        assistantMessageEl.hidden = false;
        krox_anzeige.zeichne(assistantTextEl, responseText);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      });
    }

    function processEvents(events) {
      for (const data of events) {
        if (data === "[DONE]") {
          receivedDone = true;
          continue;
        }

        try {
          const jsonData = JSON.parse(data);
          let content = "";

          if (jsonData.status) setzeStatus(jsonData.status);
          if (jsonData.benutzt) {
            benutzt = jsonData.benutzt;
            markiere(assistantMessageEl, benutzt);
          }
          if (jsonData.gedanken) zeigeGedanken(assistantMessageEl, jsonData.gedanken);
          if (jsonData.merken) krox_speicher.merke(jsonData.merken);
          if (jsonData.fehler) responseText = jsonData.fehler;
          if (jsonData.fehler) showAssistantText();

          if (typeof jsonData.response === "string") {
            content = jsonData.response;
          } else if (
            typeof jsonData.choices?.[0]?.delta?.content === "string"
          ) {
            content = jsonData.choices[0].delta.content;
          }

          if (content) {
            responseText += content;
            showAssistantText();
          }
        } catch (error) {
          console.error(
            "Die Serverantwort konnte nicht gelesen werden:",
            error
          );
        }
      }
    }

    while (!receivedDone) {
      const { done, value } = await reader.read();

      if (done) {
        buffer += decoder.decode();
        const parsed = consumeSseEvents(`${buffer}\n\n`);
        processEvents(parsed.events);
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const parsed = consumeSseEvents(buffer);
      buffer = parsed.buffer;
      processEvents(parsed.events);
    }

    if (responseText) {
      krox_speicher.fuege({ role: "assistant", content: responseText, benutzt });
    }
  } catch (error) {
    console.error("Fehler beim Senden der Nachricht:", error);
    addMessageToChat(
      "assistant",
      "Die Nachricht konnte nicht gesendet werden."
    );
  } finally {
    setzeStatus("antwort wird generiert");
    krox_speicher.sperre(false);
    if (typeof stopRequestTimer === "function") {
      stopRequestTimer();
    } else {
      typingIndicator.classList.remove("visible");
    }

    isProcessing = false;
    userInput.disabled = false;
    sendButton.disabled = false;
    modelSelect.disabled = false;
    webSearchInput.disabled = false;
    userInput.focus();
  }
}

function zeigeGedanken(messageEl, text) {
  const klappe = document.createElement("details");
  const titel = document.createElement("summary");
  const inhalt = document.createElement("p");
  klappe.className = "tool-note";
  titel.textContent = "gedanken";
  inhalt.textContent = text;
  klappe.append(titel, inhalt);
  messageEl.prepend(klappe);
}

function setzeStatus(text) {
  typingIndicator.querySelector("span:nth-child(2)").textContent = text;
}

function markiere(messageEl, benutzt) {
  if (!benutzt?.length) return;
  const marke = document.createElement("small");
  marke.className = "tool-note";
  marke.textContent = `benutzt: ${[...new Set(benutzt)].join(", ")}`;
  messageEl.prepend(marke);
}

function addMessageToChat(role, content, benutzt) {
  const messageEl = document.createElement("div");
  messageEl.className = `message ${role}-message`;

  const inhalt = document.createElement("div");
  inhalt.className = "inhalt";
  if (role === "assistant") {
    krox_anzeige.zeichne(inhalt, content);
  } else {
    const paragraph = document.createElement("p");
    paragraph.textContent = content;
    inhalt.appendChild(paragraph);
  }

  messageEl.appendChild(inhalt);
  markiere(messageEl, benutzt);
  chatMessages.appendChild(messageEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return messageEl;
}

function consumeSseEvents(buffer) {
  let normalized = buffer.replace(/\r/g, "");
  const events = [];
  let eventEndIndex;

  while ((eventEndIndex = normalized.indexOf("\n\n")) !== -1) {
    const rawEvent = normalized.slice(0, eventEndIndex);
    normalized = normalized.slice(eventEndIndex + 2);

    const dataLines = rawEvent
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trimStart());

    if (dataLines.length > 0) {
      events.push(dataLines.join("\n"));
    }
  }

  return { events, buffer: normalized };
}
