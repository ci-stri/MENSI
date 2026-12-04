// Medikamente unter „Heute": nur Einnahmen eintragen. Regelmäßige abhaken, einzelne aus der Liste wählen,
// Uhrzeit nachträglich ändern. Anlegen und Beschreiben der Medikamente geschieht in der Medikamenten-Ansicht.
// Einnahmen liegen im Tagesdokument (tag.einnahmen), regelmäßige Medikamente im Speicher „medikamente".
import { alle, ladeEinstellung } from '../db.js';
import {
  aktivAm, faelligAm, gruppiereNachZeit, tagesSchluessel, vorgabeZeit, rhythmusText,
  infoVon, baueMedInfo, sichtbareVorlagen, STANDARD_VORLAGEN,
} from '../logik.js';
import { el, notizZeile, istNotizTipp } from './medi-teile.js';

const HAKEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
const GLOCKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>';

export function initMedikamente(speichern, melde) {
  const $ = (id) => document.getElementById(id);
  let tag = { datum: '' };
  let medikamente = [];
  let vorlagen = [...STANDARD_VORLAGEN];
  let favoriten = [];
  let info = {};
  let alleVorlagen = false;
  let offen = null; // id der aufgeklappten zusätzlichen Einnahme

  const einnahmen = () => tag.einnahmen || [];

  function setzeEinnahmen(liste) {
    if (liste.length) tag.einnahmen = liste; else delete tag.einnahmen;
    zeichne();
    return speichern();
  }

  function hauptKnopf(name, klein, notiz, an) {
    const b = el('button', `haupt${an ? ' an' : ''}`);
    const haken = el('span', 'haken');
    haken.innerHTML = HAKEN;
    const text = el('span', 'text', name);
    if (klein) text.appendChild(el('small', '', klein));
    if (notiz) text.appendChild(notizZeile(notiz));
    b.append(haken, text);
    return b;
  }

  function uhrzeitFeld(wert, beiAenderung, beschriftung) {
    const z = el('input', 'uhr');
    z.type = 'time';
    z.value = wert || '';
    z.setAttribute('aria-label', beschriftung);
    z.addEventListener('change', () => beiAenderung(z.value));
    return z;
  }

  function zeichneTaeglich() {
    const box = $('taeglich');
    box.textContent = '';
    // Fällige Medikamente und solche, die an dem Tag genommen wurden (auch wenn sie nicht fällig waren).
    const sichtbar = medikamente.filter((m) => faelligAm(m, tag.datum) || einnahmen().some((e) => e.medId === m.id));
    for (const gruppe of gruppiereNachZeit(sichtbar)) {
      const kopf = el('div', 'zeit-kopf');
      kopf.appendChild(el('span', '', gruppe.zeit));
      if (gruppe.medikamente.some((m) => m.erinnern)) {
        const glocke = el('span');
        glocke.innerHTML = GLOCKE;
        const anzahl = gruppe.medikamente.filter((m) => m.erinnern).length;
        kopf.append(glocke, el('small', '', anzahl > 1 ? `eine Erinnerung für ${anzahl} Medikamente` : 'mit Erinnerung'));
      }
      box.appendChild(kopf);
      for (const m of gruppe.medikamente) {
        const einnahme = einnahmen().find((e) => e.medId === m.id);
        const i = infoVon(info, m.name);
        const r = m.rhythmus && m.rhythmus.art !== 'taeglich' ? rhythmusText(m.rhythmus) : '';
        const zeile = el('div', 'eintrag');
        const knopf = hauptKnopf(m.name, [i.form, r].filter(Boolean).join(' · '), i.notiz ?? m.notiz, Boolean(einnahme));
        knopf.setAttribute('aria-pressed', Boolean(einnahme));
        knopf.addEventListener('click', (e) => {
          if (istNotizTipp(e)) return;
          setzeEinnahmen(einnahme
            ? einnahmen().filter((x) => x.medId !== m.id)
            : [...einnahmen(), {
              id: crypto.randomUUID(), medId: m.id, name: m.name, zeit: vorgabeZeit(tag.datum, new Date(), m.zeit),
              geplant: m.zeit, form: i.form || '', art: 'taeglich',
            }]);
        });
        zeile.appendChild(knopf);
        // Uhrzeit der tatsächlichen Einnahme, nachträglich änderbar.
        if (einnahme) {
          zeile.appendChild(uhrzeitFeld(einnahme.zeit, (wert) => { einnahme.zeit = wert; setzeEinnahmen([...einnahmen()]); },
            `Uhrzeit der Einnahme von ${m.name}`));
        }
        box.appendChild(zeile);
      }
    }
    if (!sichtbar.length) {
      const aktiv = medikamente.some((m) => aktivAm(m, tag.datum));
      box.appendChild(el('p', '', aktiv ? 'An diesem Tag ist kein regelmäßiges Medikament fällig.' : 'Noch keine regelmäßigen Medikamente. Anlegen unter „Medikamente".'));
    }
  }

  function zeichneSpontan() {
    const box = $('spontan');
    box.textContent = '';
    const liste = einnahmen().filter((e) => e.art === 'spontan');
    for (const e of liste) {
      const i = infoVon(info, e.name);
      const klein = [e.zeit || 'Uhrzeit fehlt', i.form || e.form].filter(Boolean).join(' · ');
      const knopf = hauptKnopf(e.name, klein, i.notiz || e.notiz, true);
      knopf.setAttribute('aria-expanded', offen === e.id);
      knopf.addEventListener('click', (ev) => { if (istNotizTipp(ev)) return; offen = offen === e.id ? null : e.id; zeichne(); });
      const zeile = el('div', 'eintrag');
      zeile.appendChild(knopf);
      box.appendChild(zeile);
      if (offen !== e.id) continue;

      // Aufgeklappt: nur Angaben zu dieser Einnahme (Uhrzeit, Entfernen).
      const feld = el('div', 'feld');
      const zeitZeile = el('label', 'zeile mitte', 'Uhrzeit der Einnahme ');
      zeitZeile.appendChild(uhrzeitFeld(e.zeit, (wert) => { e.zeit = wert; setzeEinnahmen([...einnahmen()]); }, `Uhrzeit der Einnahme von ${e.name}`));
      const weg = el('button', 'breit', 'Einnahme entfernen');
      weg.addEventListener('click', () => { offen = null; setzeEinnahmen(einnahmen().filter((x) => x.id !== e.id)); });
      feld.append(zeitZeile, weg);
      box.appendChild(feld);
    }
    $('spontan-leer').hidden = liste.length > 0;
    $('spontan-titel').textContent = tag.datum === tagesSchluessel(new Date()) ? 'Heute zusätzlich' : 'Zusätzlich an diesem Tag';
  }

  // Einzelne Einnahme: Favoriten (Stern in der Medikamenten-Ansicht), der Rest über „Weitere".
  function zeichneVorlagen() {
    const box = $('vorlagen-spontan');
    box.textContent = '';
    const { liste, versteckt } = sichtbareVorlagen(vorlagen, favoriten, alleVorlagen);
    for (const name of liste) {
      const i = infoVon(info, name);
      const b = el('button', `name${favoriten.includes(name) ? ' favorit' : ''}`, name);
      const klein = [i.form, i.notiz].filter(Boolean).join(' · ');
      if (klein) b.appendChild(el('small', '', klein));
      b.addEventListener('click', () => trageSpontanEin(name));
      box.appendChild(b);
    }
    if (!liste.length) box.appendChild(el('p', '', 'Noch keine Medikamente angelegt.'));
    const mehr = $('vorlagen-mehr');
    mehr.hidden = !(versteckt > 0 || alleVorlagen) || !favoriten.some((f) => vorlagen.includes(f));
    mehr.textContent = alleVorlagen ? 'Nur Favoriten zeigen' : `Weitere Medikamente (${versteckt})`;
    mehr.setAttribute('aria-expanded', alleVorlagen);
  }

  function zeichne() {
    zeichneTaeglich();
    zeichneSpontan();
    zeichneVorlagen();
  }

  function trageSpontanEin(name) {
    const i = infoVon(info, name);
    const zeit = vorgabeZeit(tag.datum, new Date());
    const neu = { id: crypto.randomUUID(), medId: null, name, zeit, form: i.form || '', notiz: i.notiz || '', art: 'spontan' };
    // An früheren Tagen fehlt die Uhrzeit: Eintrag gleich aufklappen, damit sie nachgetragen werden kann.
    if (!zeit) offen = neu.id;
    return setzeEinnahmen([...einnahmen(), neu]);
  }

  $('spontan-auf').addEventListener('click', () => {
    const feld = $('spontan-neu');
    feld.hidden = !feld.hidden;
    $('spontan-auf').setAttribute('aria-expanded', !feld.hidden);
  });
  $('vorlagen-mehr').addEventListener('click', () => { alleVorlagen = !alleVorlagen; zeichneVorlagen(); });
  $('zu-medis').addEventListener('click', () => document.querySelector('.leiste [data-ansicht="medikamente"]').click());

  return {
    async zeige(neuerTag) {
      tag = neuerTag;
      offen = null;
      try {
        medikamente = await alle('medikamente');
        vorlagen = (await ladeEinstellung('vorlagen')) || [...STANDARD_VORLAGEN];
        favoriten = (await ladeEinstellung('favoriten')) || [];
        info = (await ladeEinstellung('medInfo')) || baueMedInfo(await ladeEinstellung('vorlagenNotizen'), medikamente);
      } catch (fehler) {
        console.error(fehler);
        melde('Medikamente konnten nicht geladen werden.', true);
      }
      zeichne();
    },
  };
}
