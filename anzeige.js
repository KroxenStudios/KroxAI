const krox_anzeige = (() => {
  const INLINE = /`([^`\n]+)`|\*\*([^\n]+?)\*\*|\*(?!\s)([^*\n]+?)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?])/g;

  const knoten = (art, text) => {
    const k = document.createElement(art);
    if (text !== undefined) k.textContent = text;
    return k;
  };

  function verweis(ziel, text) {
    const a = knoten("a", text);
    a.href = ziel;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }

  function fuelle(eltern, text) {
    let ab = 0;
    for (const t of text.matchAll(INLINE)) {
      eltern.append(text.slice(ab, t.index));
      const [ganz, code, fett, schraeg, name, ziel, nackt] = t;
      if (code) eltern.append(knoten("code", code));
      else if (fett) eltern.append(knoten("strong", fett));
      else if (schraeg) eltern.append(knoten("em", schraeg));
      else eltern.append(verweis(ziel ?? nackt, name ?? nackt));
      ab = t.index + ganz.length;
    }
    eltern.append(text.slice(ab));
    return eltern;
  }

  function codeblock(sprache, zeilen) {
    const huelle = knoten("div");
    const knopf = knoten("button", "kopieren");
    const pre = knoten("pre");
    const inhalt = zeilen.join("\n");

    huelle.className = "codeblock";
    knopf.type = "button";
    knopf.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(inhalt);
        knopf.textContent = "kopiert";
      } catch {
        knopf.textContent = "ging nicht";
      }
    });
    pre.append(knoten("code", inhalt));
    huelle.append(knoten("span", sprache || "code"), knopf, pre);
    return huelle;
  }

  function zeichne(ziel, text) {
    const raus = document.createDocumentFragment();
    let absatz = null;
    let liste = null;
    let block = null;

    for (const zeile of text.split("\n")) {
      const zaun = zeile.match(/^\s*```\s*([\w+#.-]*)/);
      if (block) {
        if (zaun) {
          raus.append(codeblock(block.sprache, block.zeilen));
          block = null;
        } else block.zeilen.push(zeile);
        continue;
      }
      if (zaun) {
        block = { sprache: zaun[1], zeilen: [] };
        absatz = liste = null;
        continue;
      }

      const punkt = zeile.match(/^\s*(?:([-*•])|(\d+)\.)\s+(.*)$/);
      const kopf = zeile.match(/^#{1,6}\s+(.*)$/);

      if (punkt) {
        const art = punkt[2] ? "ol" : "ul";
        if (liste?.localName !== art) {
          liste = knoten(art);
          if (punkt[2]) liste.start = Number(punkt[2]);
          raus.append(liste);
        }
        liste.append(fuelle(knoten("li"), punkt[3]));
        absatz = null;
      } else if (kopf) {
        raus.append(fuelle(knoten("h4"), kopf[1]));
        absatz = liste = null;
      } else if (!zeile.trim()) {
        absatz = null;
      } else {
        if (!absatz) {
          absatz = knoten("p");
          raus.append(absatz);
        } else absatz.append("\n");
        fuelle(absatz, zeile);
        liste = null;
      }
    }
    if (block) raus.append(codeblock(block.sprache, block.zeilen));
    ziel.replaceChildren(raus);
  }

  return { zeichne };
})();
