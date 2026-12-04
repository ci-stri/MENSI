// Datensicherung als Datei: alles aus der Datenbank in eine JSON-Datei und zurück.
import { alle, lege } from './db.js';

export async function erstelleSicherung(jetzt = new Date()) {
  return {
    app: 'MENSI',
    format: 1,
    erstellt: jetzt.toISOString(),
    tage: await alle('tage'),
    medikamente: await alle('medikamente'),
    einstellungen: await alle('einstellungen'),
  };
}

export function istSicherung(daten) {
  return Boolean(daten && daten.app === 'MENSI' && daten.format === 1
    && Array.isArray(daten.tage) && daten.tage.every((t) => typeof t.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.datum))
    && Array.isArray(daten.medikamente) && Array.isArray(daten.einstellungen));
}

// Welche Tage einer Sicherung übernommen werden: Tage, die es in der App noch nicht gibt,
// und Tage, die in der Sicherung neuer sind. Neuere Einträge in der App werden nie überschrieben.
export function zuUebernehmen(sicherungsTage, appTage) {
  const vorhanden = new Map(appTage.map((t) => [t.datum, t]));
  return sicherungsTage.filter((t) => {
    const app = vorhanden.get(t.datum);
    return !app || (t.geaendert || '') > (app.geaendert || '');
  });
}

export async function spieleEin(daten) {
  if (!istSicherung(daten)) throw new Error('Keine gültige MENSI-Sicherung');
  const tage = zuUebernehmen(daten.tage, await alle('tage'));
  for (const t of tage) await lege('tage', t);
  for (const m of daten.medikamente) await lege('medikamente', m);
  for (const e of daten.einstellungen) if (e.schluessel !== 'letzteSicherung') await lege('einstellungen', e);
  return { tage: tage.length, uebersprungen: daten.tage.length - tage.length, medikamente: daten.medikamente.length };
}
