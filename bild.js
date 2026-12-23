const krox_bild = (() => {
  const KANTEN = { text: 2048, beschreiben: 1280 };

  const $ = (id) => document.getElementById(id);
  const wahl = $("image-input");
  const leiste = $("image-bar");
  const art = $("image-mode");
  const vorschau = $("image-preview");

  let datei = null;

  function leeren() {
    datei = null;
    wahl.value = "";
    leiste.hidden = true;
    URL.revokeObjectURL(vorschau.src);
    vorschau.removeAttribute("src");
  }

  function nimm(neu) {
    if (!neu?.type.startsWith("image/") || $("send-button").disabled) return false;
    URL.revokeObjectURL(vorschau.src);
    datei = neu;
    vorschau.src = URL.createObjectURL(neu);
    leiste.hidden = false;
    $("user-input").focus();
    return true;
  }

  async function verpacken(quelle, kante) {
    const roh = await createImageBitmap(quelle);
    const f = Math.min(1, kante / Math.max(roh.width, roh.height));
    const flaeche = document.createElement("canvas");
    flaeche.width = Math.round(roh.width * f);
    flaeche.height = Math.round(roh.height * f);
    const stift = flaeche.getContext("2d");
    stift.fillStyle = "#fff";
    stift.fillRect(0, 0, flaeche.width, flaeche.height);
    stift.drawImage(roh, 0, 0, flaeche.width, flaeche.height);
    return flaeche.toDataURL("image/jpeg", 0.92);
  }

  $("image-button").addEventListener("click", () => wahl.click());
  $("image-remove").addEventListener("click", leeren);
  wahl.addEventListener("change", () => nimm(wahl.files[0]));

  document.addEventListener("paste", (e) => {
    const fund = [...(e.clipboardData?.files ?? [])].find((d) => d.type.startsWith("image/"));
    if (fund && nimm(fund)) e.preventDefault();
  });
  document.addEventListener("dragover", (e) => {
    if (e.dataTransfer.types.includes("Files")) e.preventDefault();
  });
  document.addEventListener("drop", (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    nimm(e.dataTransfer.files[0]);
  });

  return {
    nimm,
    hat: () => datei !== null,
    nurText: () => art.value === "text",
    async lies(basis, frage) {
      const modus = art.value;
      const image = await verpacken(datei, KANTEN[modus]);
      const antwort = await fetch(new URL("/api/image-to-text", basis), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          modus === "text"
            ? { image, mode: "text" }
            : frage
              ? { image, question: frage.slice(0, 1000) }
              : { image, caption_length: "long" }
        ),
      });
      if (!antwort.ok) throw new Error(`bildanalyse: ${antwort.status}`);
      const daten = await antwort.json();
      leeren();
      const rest = daten.abgeschnitten ? "\n[abgeschnitten, der rest war zu lang]" : "";
      return daten.text ? daten.text + rest : (daten.answer ?? daten.caption);
    },
  };
})();
