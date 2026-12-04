// Liest einen einzelnen Eintrag aus einer ZIP-Datei (z. B. export.zip der Health-App), ohne Fremdbibliothek.
// Die Datei wird nie ganz geladen: Nur das Inhaltsverzeichnis und der gesuchte Eintrag werden gelesen,
// entpackt wird als Strom (DecompressionStream). ZIP64 für sehr große Dateien wird unterstützt.

const lies = async (blob, von, bis) => new DataView(await blob.slice(von, bis).arrayBuffer());
const u64 = (v, o) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;
const VOLL32 = 0xFFFFFFFF;

export async function istZip(blob) {
  if (blob.size < 4) return false;
  return (await lies(blob, 0, 4)).getUint32(0, true) === 0x04034b50;
}

// Liefert alle Einträge: { name, methode, gepackt, groesse, offset }.
export async function zipEintraege(blob) {
  const ende = Math.max(0, blob.size - 65557);
  const schwanz = await lies(blob, ende, blob.size);
  let p = -1;
  for (let i = schwanz.byteLength - 22; i >= 0; i--) if (schwanz.getUint32(i, true) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error('Kein ZIP-Inhaltsverzeichnis gefunden');
  let anzahl = schwanz.getUint16(p + 10, true);
  let cdGroesse = schwanz.getUint32(p + 12, true);
  let cdOffset = schwanz.getUint32(p + 16, true);
  if (anzahl === 0xFFFF || cdGroesse === VOLL32 || cdOffset === VOLL32) {
    const zeiger = p - 20;
    if (zeiger < 0 || schwanz.getUint32(zeiger, true) !== 0x07064b50) throw new Error('ZIP64-Verweis fehlt');
    const z64Offset = u64(schwanz, zeiger + 8);
    const z = await lies(blob, z64Offset, z64Offset + 56);
    anzahl = u64(z, 32);
    cdGroesse = u64(z, 40);
    cdOffset = u64(z, 48);
  }
  const cd = await lies(blob, cdOffset, cdOffset + cdGroesse);
  const namen = new TextDecoder('utf-8');
  const eintraege = [];
  let o = 0;
  for (let n = 0; n < anzahl && o + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(o, true) !== 0x02014b50) break;
    const methode = cd.getUint16(o + 10, true);
    let gepackt = cd.getUint32(o + 20, true);
    let groesse = cd.getUint32(o + 24, true);
    const nameLaenge = cd.getUint16(o + 28, true);
    const extraLaenge = cd.getUint16(o + 30, true);
    const kommentar = cd.getUint16(o + 32, true);
    let offset = cd.getUint32(o + 42, true);
    const name = namen.decode(new Uint8Array(cd.buffer, cd.byteOffset + o + 46, nameLaenge));
    // ZIP64-Zusatzfeld: enthält nur die Werte, die im Kopf auf 0xFFFFFFFF stehen, in fester Reihenfolge.
    let e = o + 46 + nameLaenge;
    const extraEnde = e + extraLaenge;
    while (e + 4 <= extraEnde) {
      const id = cd.getUint16(e, true);
      const laenge = cd.getUint16(e + 2, true);
      if (id === 0x0001) {
        let f = e + 4;
        if (groesse === VOLL32) { groesse = u64(cd, f); f += 8; }
        if (gepackt === VOLL32) { gepackt = u64(cd, f); f += 8; }
        if (offset === VOLL32) { offset = u64(cd, f); }
      }
      e += 4 + laenge;
    }
    eintraege.push({ name, methode, gepackt, groesse, offset });
    o = extraEnde + kommentar;
  }
  return eintraege;
}

// Entpackter Inhalt eines Eintrags als ReadableStream von Bytes.
export async function zipStrom(blob, eintrag) {
  const kopf = await lies(blob, eintrag.offset, eintrag.offset + 30);
  if (kopf.getUint32(0, true) !== 0x04034b50) throw new Error('ZIP-Eintrag beschädigt');
  const start = eintrag.offset + 30 + kopf.getUint16(26, true) + kopf.getUint16(28, true);
  const roh = blob.slice(start, start + eintrag.gepackt).stream();
  if (eintrag.methode === 0) return roh;
  if (eintrag.methode === 8) return roh.pipeThrough(new DecompressionStream('deflate-raw'));
  throw new Error(`Packverfahren ${eintrag.methode} wird nicht unterstützt`);
}
