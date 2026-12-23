const krox_werkzeuge = (() => {
  const liste = [
    ["suche", "im web suchen", "/suche"],
    ["rechnen", "rechnen", "/rechne"],
    ["einheit", "einheiten umrechnen", "/wandle"],
    ["zeit", "datum und zeit", "/zeit"],
    ["wetter", "wetter", "/wetter"],
    ["wiki", "wikipedia", "/wiki"],
    ["seite", "webseite lesen", "/lies"],
    ["wuerfel", "würfeln und auswählen", "/wuerfel"],
    ["merken", "sich dinge merken", "/merk"],
  ];
  const SCHLUESSEL = "kroxai_werkzeuge";

  const feld = document.getElementById("tool-list");
  const zaehler = document.getElementById("tool-count");
  const eingabe = document.getElementById("user-input");

  let an = new Set(liste.map(([id]) => id));

  try {
    const alt = JSON.parse(localStorage.getItem(SCHLUESSEL));
    if (Array.isArray(alt)) an = new Set(alt);
  } catch {}

  const merk = () => {
    zaehler.textContent = an.size;
    try {
      localStorage.setItem(SCHLUESSEL, JSON.stringify([...an]));
    } catch {}
  };

  for (const [id, titel, kuerzel] of liste) {
    const zeile = document.createElement("div");
    const label = document.createElement("label");
    const haken = document.createElement("input");
    const knopf = document.createElement("button");

    zeile.className = "tool-row";
    haken.type = "checkbox";
    haken.checked = an.has(id);
    haken.addEventListener("change", () => {
      haken.checked ? an.add(id) : an.delete(id);
      merk();
    });

    knopf.type = "button";
    knopf.textContent = kuerzel;
    knopf.addEventListener("click", () => {
      eingabe.value = `${kuerzel} ${eingabe.value}`;
      document.getElementById("tool-menu").open = false;
      eingabe.focus();
    });

    label.append(haken, ` ${titel}`);
    zeile.append(label, knopf);
    feld.appendChild(zeile);
  }
  merk();

  return { aktiv: () => [...an] };
})();
