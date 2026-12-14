/**
 * Chat-Frontend
 * Enter sendet, Strg+Enter fügt einen Zeilenumbruch ein.
 */

const chatMessages = document.getElementById("chat-messages");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const typingIndicator = document.getElementById("typing-indicator");

let chatHistory = [];
let isProcessing = false;

if (!chatMessages || !userInput || !sendButton || !typingIndicator) {
  console.error("Chat konnte nicht gestartet werden: Ein UI-Element fehlt.");
} else {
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
}

async function sendMessage() {
  const message = userInput.value.trim();

  if (message === "" || isProcessing) return;

  isProcessing = true;
  userInput.disabled = true;
  sendButton.disabled = true;

  addMessageToChat("user", message);

  userInput.value = "";
  userInput.style.height = "auto";

  if (typeof startRequestTimer === "function") {
    startRequestTimer();
  } else {
    typingIndicator.classList.add("visible");
  }

  chatHistory.push({ role: "user", content: message });

  try {
    const assistantMessageEl = document.createElement("div");
    assistantMessageEl.className = "message assistant-message";

    const assistantTextEl = document.createElement("p");
    assistantMessageEl.appendChild(assistantTextEl);
    chatMessages.appendChild(assistantMessageEl);

    chatMessages.scrollTop = chatMessages.scrollHeight;

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: chatHistory,
      }),
    });

    if (!response.ok) {
      throw new Error(`Serverfehler: ${response.status} ${response.statusText}`);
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
          console.error("Die Serverantwort konnte nicht gelesen werden:", error);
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
      "Die Nachricht konnte nicht gesendet werden. Prüfe die Browser-Konsole und den Server."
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
