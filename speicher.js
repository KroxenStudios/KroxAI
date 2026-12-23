const krox_speicher = (() => {
  const CHATS = "kroxai_chats";
  const WISSEN = "kroxai_gedaechtnis";
  const HOECHSTENS_CHATS = 40;
  const HOECHSTENS_FAKTEN = 40;

  const lade = (schluessel) => {
    try {
      const alt = JSON.parse(localStorage.getItem(schluessel));
      return Array.isArray(alt) ? alt : [];
    } catch {
      return [];
    }
  };

  let chats = lade(CHATS);
  let fakten = lade(WISSEN);
  let offen = null;
  let zeigeChat = () => {};
  let gesperrt = false;

  const $ = (id) => document.getElementById(id);

  function sichern(schluessel, wert) {
    for (;;) {
      try {
        localStorage.setItem(schluessel, JSON.stringify(wert));
        return;
      } catch {
        if (schluessel !== CHATS || wert.length < 2) return;
        wert.pop();
      }
    }
  }

  function zeile(text, waehlen, weg) {
    const reihe = document.createElement("div");
    const haupt = document.createElement("button");
    const kreuz = document.createElement("button");
    reihe.className = "tool-row";
    haupt.type = kreuz.type = "button";
    haupt.className = "eintrag";
    haupt.textContent = text;
    haupt.disabled = !waehlen;
    if (waehlen) haupt.addEventListener("click", waehlen);
    kreuz.textContent = "löschen";
    kreuz.addEventListener("click", (e) => {
      e.stopPropagation();
      weg();
    });
    reihe.append(haupt, kreuz);
    return reihe;
  }

  function maleChats() {
    $("chat-list").replaceChildren(
      ...chats.map((c) => {
        const reihe = zeile(
          c.titel,
          () => oeffne(c),
          () => {
            if (gesperrt) return;
            chats = chats.filter((x) => x !== c);
            sichern(CHATS, chats);
            if (c === offen) neu();
            maleChats();
          }
        );
        if (c === offen) reihe.classList.add("offen");
        return reihe;
      })
    );
  }

  function maleWissen() {
    $("memory-count").textContent = fakten.length;
    $("memory-list").replaceChildren(
      ...fakten.map((f, i) =>
        zeile(f, null, () => {
          fakten.splice(i, 1);
          sichern(WISSEN, fakten);
          maleWissen();
        })
      )
    );
  }

  function oeffne(chat) {
    if (gesperrt) return;
    offen = chat;
    $("chat-menu").open = false;
    zeigeChat(offen.nachrichten);
    maleChats();
  }

  function neu() {
    oeffne({ titel: "neuer chat", nachrichten: [] });
  }

  function merke(fakt) {
    const sauber = String(fakt).trim().slice(0, 200);
    if (!sauber || fakten.includes(sauber)) return;
    fakten = [...fakten, sauber].slice(-HOECHSTENS_FAKTEN);
    sichern(WISSEN, fakten);
    maleWissen();
  }

  $("new-chat").addEventListener("click", neu);
  $("memory-add").addEventListener("submit", (e) => {
    e.preventDefault();
    merke($("memory-input").value);
    $("memory-input").value = "";
  });
  document.addEventListener("click", (e) => {
    for (const menu of document.querySelectorAll("details.tool-menu[open]")) {
      if (e.target.isConnected && !menu.contains(e.target)) menu.open = false;
    }
  });

  return {
    merke,
    fakten: () => [...fakten],
    nachrichten: () => offen.nachrichten,
    sperre: (an) => {
      gesperrt = an;
      $("new-chat").disabled = an;
    },
    fuege(nachricht) {
      offen.nachrichten.push(nachricht);
      if (!chats.includes(offen)) {
        offen.titel = (nachricht.zeigen ?? nachricht.content).slice(0, 40);
      }
      chats = [offen, ...chats.filter((c) => c !== offen)].slice(0, HOECHSTENS_CHATS);
      sichern(CHATS, chats);
      maleChats();
    },
    start(zeigen) {
      zeigeChat = zeigen;
      maleWissen();
      chats[0] ? oeffne(chats[0]) : neu();
    },
  };
})();
