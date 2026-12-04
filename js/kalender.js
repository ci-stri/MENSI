// Erzeugt Kalenderdateien (iCalendar) mit täglichen Erinnerungen.
// Feste Kennungen (UID) sorgen dafür, dass eine erneute Übernahme Termine ersetzt statt verdoppelt.
import { gruppiereNachZeit, faelligAm, tagesSchluessel, plusTage } from './logik.js';

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

const zwei = (n) => String(n).padStart(2, '0');
const text = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

function kalender(termine, start, jetzt) {
  const stempel = jetzt.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const zeilen = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MENSI//Erinnerungen//DE', 'CALSCALE:GREGORIAN'];
  for (const t of termine) {
    const s = t.start || start;
    const tag = `${s.getFullYear()}${zwei(s.getMonth() + 1)}${zwei(s.getDate())}`;
    zeilen.push(
      'BEGIN:VEVENT',
      `UID:${t.uid}@mensi`,
      `DTSTAMP:${stempel}`,
      `DTSTART:${tag}T${t.zeit.replace(':', '')}00`,
      'DURATION:PT5M',
      `RRULE:${t.regel || 'FREQ=DAILY'}`,
      `SUMMARY:${text(t.titel)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${text(t.titel)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  zeilen.push('END:VCALENDAR');
  return zeilen.join('\r\n') + '\r\n';
}

// Ein Termin pro Uhrzeit und Rhythmus, auch wenn mehrere Medikamente dieselbe Uhrzeit haben.
function rhythmusRegel(m) {
  const r = m.rhythmus || { art: 'taeglich' };
  if (r.art === 'intervall') return { schluessel: `i${r.tage}-${m.von}`, regel: `FREQ=DAILY;INTERVAL=${r.tage}` };
  if (r.art === 'wochentage') return { schluessel: `w${[...r.tage].sort().join('')}`, regel: `FREQ=WEEKLY;BYDAY=${[...r.tage].sort().map((t) => BYDAY[t]).join(',')}` };
  return { schluessel: '', regel: 'FREQ=DAILY' };
}

export function erinnerungsKalender(medikamente, start, jetzt = new Date()) {
  const termine = [];
  const nachRegel = new Map();
  for (const m of medikamente.filter((x) => x.erinnern)) {
    const { schluessel } = rhythmusRegel(m);
    if (!nachRegel.has(schluessel)) nachRegel.set(schluessel, []);
    nachRegel.get(schluessel).push(m);
  }
  for (const [schluessel, liste] of nachRegel) {
    const { regel } = rhythmusRegel(liste[0]);
    // Erster fälliger Tag ab heute, damit Termine mit Abstand im richtigen Takt liegen.
    let erster = start;
    for (let i = 0; i < 60 && !faelligAm(liste[0], tagesSchluessel(erster)); i++) erster = plusTage(erster, 1);
    for (const gruppe of gruppiereNachZeit(liste)) {
      termine.push({
        uid: `mensi-medikamente-${gruppe.zeit.replace(':', '')}${schluessel ? `-${schluessel}` : ''}`,
        zeit: gruppe.zeit,
        start: erster,
        regel,
        titel: `Medikamente: ${gruppe.medikamente.map((m) => m.name).join(', ')}`,
      });
    }
  }
  termine.sort((a, b) => a.zeit.localeCompare(b.zeit));
  return kalender(termine, start, jetzt);
}

// Erinnerung an den Tageseintrag: abends und am Folgemorgen. Leere Uhrzeit = keine Erinnerung.
export function eintragsKalender(abends, morgens, start, jetzt = new Date()) {
  const termine = [];
  if (abends) termine.push({ uid: 'mensi-eintrag-abends', zeit: abends, titel: 'MENSI: Tageseintrag' });
  if (morgens) termine.push({ uid: 'mensi-eintrag-morgens', zeit: morgens, titel: 'MENSI: Eintrag von gestern nachtragen?' });
  return kalender(termine, start, jetzt);
}
