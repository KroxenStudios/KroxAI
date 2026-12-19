/**
 * chat-frontend
 * enter sendet, strg+enter fügt zeilenumbruch ein.
 */

const WORKER_URL = "https://kroxai-intern.kroxai.workers.dev";
const ACCOUNT_TOKEN_KEY = "krox-token";

const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");
const modelSelect = document.getElementById("model-select");
const imageButton = document.getElementById("image-button");
const imageInput = document.getElementById("image-input");
const imagePreview = document.getElementById("image-preview");
const imagePreviewThumbnail = document.getElementById("image-preview-thumbnail");
const imageFileName = document.getElementById("image-file-name");
const removeImageButton = document.getElementById("remove-image-button");

const DAILY_MESSAGE_LIMIT = 100;
const MESSAGE_COUNT_COOKIE = "kroxai_message_count";
const LIMIT_COOKIE = "kroxai_daily_limit";
const MAX_IMAGE_FILE_SIZE = 7 * 1024 * 1024;
const SUPPORTED_VERSIONS = new Set(["1.0", "1.1"]);

let chatHistory = [];
let isProcessing = false;
let isImageLoading = false;
let selectedImageDataUrl = null;
let pendingMessage = null;
let pendingAlreadyInHistory = false;

if (
  !chatMessages ||
  !userInput ||
  !sendButton ||
  !typingIndicator ||
  !modelSelect ||
  !imageButton ||
  !imageInput ||
  !imagePreview ||
  !imagePreviewThumbnail ||
  !imageFileName ||
  !removeImageButton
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

  userInput.addEventListener("paste", handleImagePaste);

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
  imageButton.addEventListener("click", () => imageInput.click());
  imageInput.addEventListener("change", handleImageSelection);
  removeImageButton.addEventListener("click", clearSelectedImage);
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

function getAccountToken() {
  try {
    return localStorage.getItem(ACCOUNT_TOKEN_KEY);
  } catch (error) {
    console.error("Der Konto-Token konnte nicht gelesen werden:", error);
    return null;
  }
}

function handleImageSelection() {
  const file = imageInput.files?.[0];
  if (!file) return;

  loadImageFile(file);
}

function handleImagePaste(event) {
  const clipboardItems = Array.from(event.clipboardData?.items ?? []);
  const imageItem = clipboardItems.find((item) =>
    item.type.startsWith("image/")
  );
  const imageFile =
    imageItem?.getAsFile() ??
    Array.from(event.clipboardData?.files ?? []).find((file) =>
      file.type.startsWith("image/")
    );

  if (!imageFile) return;

  event.preventDefault();
  const file = imageFile.name
    ? imageFile
    : new File(
        [imageFile],
        `eingefügtes-bild.${imageFile.type.split("/")[1] || "png"}`,
        { type: imageFile.type }
      );
  loadImageFile(file);
}

function loadImageFile(file) {
  if (!file.type.startsWith("image/")) {
    addMessageToChat("assistant", "Bitte wähle eine Bilddatei aus.");
    imageInput.value = "";
    return;
  }

  if (file.size > MAX_IMAGE_FILE_SIZE) {
    addMessageToChat(
      "assistant",
      "Das Bild ist zu groß. Die maximale Dateigröße beträgt 7 MiB."
    );
    imageInput.value = "";
    return;
  }

  isImageLoading = true;
  sendButton.disabled = true;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    if (typeof reader.result !== "string") {
      addMessageToChat("assistant", "Das Bild konnte nicht geladen werden.");
      isImageLoading = false;
      sendButton.disabled = isProcessing;
      return;
    }

    selectedImageDataUrl = reader.result;
    imagePreviewThumbnail.src = reader.result;
    imageFileName.textContent = file.name;
    imagePreview.hidden = false;
    isImageLoading = false;
    sendButton.disabled = isProcessing;
  });
  reader.addEventListener("error", () => {
    addMessageToChat("assistant", "Das Bild konnte nicht geladen werden.");
    isImageLoading = false;
    sendButton.disabled = isProcessing;
  });
  reader.readAsDataURL(file);
}

function clearSelectedImage() {
  selectedImageDataUrl = null;
  imagePreviewThumbnail.removeAttribute("src");
  imageFileName.textContent = "";
  imagePreview.hidden = true;
  imageInput.value = "";
}

async function sendMessage() {
  const message = userInput.value.trim();

  if (
    (message === "" && !selectedImageDataUrl) ||
    isProcessing ||
    isImageLoading
  )
    return;

  if (selectedImageDataUrl && message.length > 1000) {
    addMessageToChat(
      "assistant",
      "Die Frage zum Bild darf höchstens 1000 Zeichen lang sein."
    );
    return;
  }

  const accountToken = getAccountToken();
  if (!accountToken) {
    pendingMessage = message;
    pendingAlreadyInHistory = false;
    userInput.value = "";
    userInput.style.height = "auto";
    window.KroxAuth?.requireLogin();
    return;
  }

  await sendPendingMessage(message, false);
}

async function sendPendingMessage(message, alreadyInHistory) {
  const accountToken = getAccountToken();
  const imageDataUrl = selectedImageDataUrl;

  if (!alreadyInHistory) {
    if (
      getCookie(LIMIT_COOKIE) === "1" ||
      getDailyMessageCount() >= DAILY_MESSAGE_LIMIT
    ) {
      setCookieUntilMidnight(LIMIT_COOKIE, "1");
      addMessageToChat(
        "assistant",
        "Das Tageslimit von 100 Nachrichten ist erreicht."
      );
      return;
    }

    if (!recordDailyMessage()) {
      addMessageToChat(
        "assistant",
        "Das Tageslimit von 100 Nachrichten ist erreicht. Versuch es morgen wieder."
      );
      return;
    }
  }

  isProcessing = true;
  userInput.disabled = true;
  sendButton.disabled = true;
  modelSelect.disabled = true;
  imageButton.disabled = true;
  removeImageButton.disabled = true;

  if (!alreadyInHistory) {
    if (imageDataUrl) {
      addImageMessage(imageDataUrl, message);
    } else {
      addMessageToChat("user", message);
    }
  }

  if (!alreadyInHistory) {
    userInput.value = "";
    userInput.style.height = "auto";
  }

  if (typeof startRequestTimer === "function") {
    startRequestTimer();
  } else {
    typingIndicator.classList.add("visible");
  }

  if (!alreadyInHistory && !imageDataUrl) {
    chatHistory.push({ role: "user", content: message });
  }

  try {
    const assistantMessageEl = document.createElement("div");
    assistantMessageEl.className = "message assistant-message";

    const assistantTextEl = document.createElement("p");
    assistantMessageEl.appendChild(assistantTextEl);
    chatMessages.appendChild(assistantMessageEl);

    if (imageDataUrl) {
      const response = await fetch(new URL("/api/image-to-text", WORKER_URL), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accountToken}`,
        },
        body: JSON.stringify({
          image: imageDataUrl,
          ...(message ? { question: message } : {}),
        }),
      });

      if (!response.ok) {
        if (response.status === 401) {
          pendingMessage = message;
          pendingAlreadyInHistory = true;
          assistantMessageEl.remove();
          window.KroxAuth?.requireLogin();
          return;
        }
        throw new Error(
          `Serverfehler: ${response.status} ${response.statusText}`
        );
      }

      const result = await response.json();
      const imageResponseText = result.answer || result.caption;
      if (typeof imageResponseText !== "string") {
        throw new Error("Die Serverantwort enthält keine Bildanalyse.");
      }

      assistantTextEl.textContent = imageResponseText;
      clearSelectedImage();
      return;
    }

    const response = await fetch(getChatEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accountToken}`,
      },
      body: JSON.stringify({
        messages: chatHistory,
      }),
    });

    if (!response.ok) {
      if (response.status === 401) {
        pendingMessage = message;
        pendingAlreadyInHistory = true;
        assistantMessageEl.remove();
        window.KroxAuth?.requireLogin();
        return;
      }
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

    function showAssistantText() {
      assistantTextEl.textContent = responseText;
      chatMessages.scrollTop = chatMessages.scrollHeight;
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
      chatHistory.push({ role: "assistant", content: responseText });
    }
  } catch (error) {
    console.error("Fehler beim Senden der Nachricht:", error);
    addMessageToChat(
      "assistant",
      "Die Nachricht konnte nicht gesendet werden."
    );
  } finally {
    if (typeof stopRequestTimer === "function") {
      stopRequestTimer();
    } else {
      typingIndicator.classList.remove("visible");
    }

    isProcessing = false;
    userInput.disabled = false;
    sendButton.disabled = false;
    modelSelect.disabled = false;
    imageButton.disabled = false;
    removeImageButton.disabled = false;
    userInput.focus();
  }
}

function addMessageToChat(role, content) {
  const messageEl = document.createElement("div");
  messageEl.className = `message ${role}-message`;

  const paragraph = document.createElement("p");
  paragraph.textContent = content;

  messageEl.appendChild(paragraph);
  chatMessages.appendChild(messageEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addImageMessage(imageDataUrl, question) {
  const messageEl = document.createElement("div");
  messageEl.className = "message user-message";

  const image = document.createElement("img");
  image.className = "chat-image";
  image.src = imageDataUrl;
  image.alt = "gesendetes bild";

  messageEl.appendChild(image);
  if (question) {
    const paragraph = document.createElement("p");
    paragraph.textContent = question;
    messageEl.appendChild(paragraph);
  }
  chatMessages.appendChild(messageEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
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

window.addEventListener("krox-auth-success", () => {
  if (pendingMessage === null) return;

  const message = pendingMessage;
  const alreadyInHistory = pendingAlreadyInHistory;
  pendingMessage = null;
  pendingAlreadyInHistory = false;
  sendPendingMessage(message, alreadyInHistory);
});

const accountScript = document.createElement("script");
accountScript.src = new URL("auth.js", location.href).href;
accountScript.onerror = () =>
  console.error("Der Konto-Dialog konnte nicht geladen werden.");
document.body.appendChild(accountScript);
