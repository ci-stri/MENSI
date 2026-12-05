// Reine Logik der Schmerzeingabe, ohne Browser-Abhängigkeit (wird in tests/ geprüft).

export const TAGESZEITEN = ['morgens', 'mittags', 'abends', 'nachts'];

// ohneStaerke: Schmerz vorhanden, Stärke unbekannt (aus Health übernommen).
export function leererSchmerz() {
  return { schmerzfrei: false, ohneStaerke: false, von: null, bis: null, tageszeiten: [], dauerStunden: null, orte: [] };
}

// Erster Tap setzt eine Stärke, zweiter Tap spannt eine Spanne auf,
// derselbe Wert noch einmal löscht, ein Tap bei bestehender Spanne beginnt neu.
export function waehleStaerke(s, n) {
  const neu = { ...s, schmerzfrei: false, ohneStaerke: false };
  if (s.von === null || s.von !== s.bis) {
    neu.von = neu.bis = n;
  } else if (n === s.von) {
    neu.von = neu.bis = null;
  } else {
    neu.von = Math.min(s.von, n);
    neu.bis = Math.max(s.bis, n);
  }
  return neu;
}

// „Schmerzfrei" schließt alle anderen Angaben aus.
export function schalteSchmerzfrei(s) {
  return s.schmerzfrei ? leererSchmerz() : { ...leererSchmerz(), schmerzfrei: true };
}

export function schalteInListe(liste, wert) {
  return liste.includes(wert) ? liste.filter((x) => x !== wert) : [...liste, wert];
}

export function aendereDauer(stunden, schritt) {
  const neu = (stunden ?? 0) + schritt;
  if (neu <= 0) return null;
  return Math.min(24, neu);
}

export function istLeer(s) {
  return !s.schmerzfrei && !s.ohneStaerke && s.von === null && s.tageszeiten.length === 0 && s.dauerStunden === null && s.orte.length === 0;
}

export function staerkeText(s) {
  if (s.schmerzfrei) return '0';
  if (s.von === null) return s.ohneStaerke ? 'ja' : '–';
  return s.von === s.bis ? String(s.von) : `${s.von}–${s.bis}`;
}

export function dauerText(stunden) {
  if (stunden === null || stunden === undefined) return 'offen';
  if (stunden >= 24) return 'ganzer Tag';
  return `${stunden} Std.`;
}

// Datum als lokaler Tagesschlüssel JJJJ-MM-TT.
export function tagesSchluessel(d) {
  const zwei = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

export function plusTage(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

// ---- Medikamente ----

export const STANDARD_VORLAGEN = [
  'Ibuprofen 200 mg', 'Ibuprofen 400 mg', 'Ibuprofen 800 mg',
  'Paracetamol 500 mg', 'Naproxen 250 mg', 'Buscopan 10 mg',
];

// Ein tägliches Medikament gilt ab „von" (einschließlich) bis „bis" (ausschließlich).
export function aktivAm(medikament, tag) {
  return medikament.von <= tag && (!medikament.bis || tag < medikament.bis);
}

// Gruppen nach Uhrzeit: pro Uhrzeit gibt es später genau eine Erinnerung.
export function gruppiereNachZeit(medikamente) {
  const gruppen = new Map();
  for (const m of medikamente) {
    if (!gruppen.has(m.zeit)) gruppen.set(m.zeit, []);
    gruppen.get(m.zeit).push(m);
  }
  return [...gruppen.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([zeit, liste]) => ({ zeit, medikamente: liste }));
}

export function mitVorlage(vorlagen, name) {
  const gesucht = name.trim().toLowerCase();
  return vorlagen.some((v) => v.toLowerCase() === gesucht) ? vorlagen : [...vorlagen, name.trim()];
}

// Favoriten zuerst, sonst bleibt die Reihenfolge erhalten.
export function favoritenZuerst(vorlagen, favoriten) {
  const istFavorit = (v) => favoriten.includes(v);
  return [...vorlagen.filter(istFavorit), ...vorlagen.filter((v) => !istFavorit(v))];
}

// Darreichungsform: wird pro Medikament (nach Namen) gemerkt.
export const FORMEN = ['Tablette', 'Kapsel', 'Saft', 'Tropfen', 'Pulver', 'Zäpfchen', 'Spray', 'Pflaster', 'Spritze', 'Creme'];
export const WOCHENTAGE_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const ausSchluessel = (s) => { const [j, m, t] = s.split('-').map(Number); return new Date(j, m - 1, t); };

// Rhythmus eines regelmäßigen Medikaments. Ohne Angabe (ältere Einträge): täglich.
// { art: 'taeglich' } | { art: 'intervall', tage: N } (ab Starttag alle N Tage) | { art: 'wochentage', tage: [0..6] } (0 = Sonntag)
export function faelligAm(m, tag) {
  if (!aktivAm(m, tag)) return false;
  const r = m.rhythmus || { art: 'taeglich' };
  if (r.art === 'intervall') {
    const abstand = Math.round((ausSchluessel(tag) - ausSchluessel(m.von)) / 86400000);
    return abstand % Math.max(1, r.tage) === 0;
  }
  if (r.art === 'wochentage') return r.tage.includes(ausSchluessel(tag).getDay());
  return true;
}

export function rhythmusText(r) {
  if (!r || r.art === 'taeglich') return 'täglich';
  if (r.art === 'intervall') return r.tage === 2 ? 'jeden 2. Tag' : `alle ${r.tage} Tage`;
  const montagZuerst = [1, 2, 3, 4, 5, 6, 0].filter((t) => r.tage.includes(t));
  return montagZuerst.map((t) => WOCHENTAGE_KURZ[t]).join(', ');
}

export function zeitText(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Uhrzeit einer neuen Einnahme: am heutigen Tag die aktuelle Uhrzeit, an früheren Tagen die geplante (oder leer).
export function vorgabeZeit(tag, jetzt = new Date(), geplant = '') {
  return tag === tagesSchluessel(jetzt) ? zeitText(jetzt) : geplant;
}

// Angaben zu einem Medikament (Notiz, Form), nach Namen gemerkt, unabhängig von Groß-/Kleinschreibung.
export const infoSchluessel = (name) => name.trim().toLowerCase();
export const infoVon = (info, name) => info[infoSchluessel(name)] || {};
export function mitInfo(info, name, aenderung) {
  const k = infoSchluessel(name);
  return { ...info, [k]: { ...info[k], ...aenderung } };
}
// Erste Fassung der Angaben aus den früheren Notizen (Vorlagen und tägliche Medikamente).
export function baueMedInfo(vorlagenNotizen, medikamente) {
  let info = {};
  for (const m of medikamente) if (m.notiz) info = mitInfo(info, m.name, { notiz: m.notiz });
  for (const [name, notiz] of Object.entries(vorlagenNotizen || {})) if (notiz) info = mitInfo(info, name, { notiz });
  return info;
}

// Kopierte Medikamentenliste (z. B. per Live Text aus Foto oder PDF) in Einträge zerlegen:
// eine Zeile = ein Medikament. Aufzählungszeichen und Nummern fallen weg, Zeilen ohne Buchstaben,
// reine Überschriften und doppelte Namen ebenso. Eine erkennbare Form (auch „Filmtabletten") wird übernommen.
const UEBERSCHRIFTEN = /^(medikamente|medikamentenliste|medikationsplan|medikation|arzneimittel|wirkstoff|name|dosis|dosierung|form|hinweise?|bemerkungen?|einnahme|seite \d+( von \d+)?)\s*:?$/i;
export function liesMedikamentenliste(text) {
  const ergebnis = [];
  for (const roh of String(text || '').split(/\r?\n/)) {
    const name = roh.replace(/^\s*(?:[-–—•*·▪◦●]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim();
    if (name.length < 3 || !/\p{L}{2}/u.test(name) || UEBERSCHRIFTEN.test(name)) continue;
    if (ergebnis.some((e) => infoSchluessel(e.name) === infoSchluessel(name))) continue;
    const klein = name.toLowerCase();
    const form = FORMEN.find((f) => klein.includes(f.toLowerCase())) || '';
    ergebnis.push({ name, form });
  }
  return ergebnis;
}

// Einzelne Einnahmen: nur Favoriten zeigen, solange es welche gibt; der Rest auf Wunsch.
export function sichtbareVorlagen(vorlagen, favoriten, alleZeigen) {
  const sortiert = favoritenZuerst(vorlagen, favoriten);
  const favs = sortiert.filter((v) => favoriten.includes(v));
  if (alleZeigen || !favs.length) return { liste: sortiert, versteckt: 0 };
  return { liste: favs, versteckt: sortiert.length - favs.length };
}
