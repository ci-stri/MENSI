// Medikamente: regelmäßige Checkliste (nach Uhrzeit gruppiert) und zusätzliche Einnahmen des Tages.
// Einnahmen liegen im Tagesdokument (tag.einnahmen), regelmäßige Medikamente im Speicher „medikamente".
// Form und Notiz gehören zum Medikament (Einstellung „medInfo", nach Namen) und erscheinen bei jeder Einnahme wieder.
import { alle, lege, ladeEinstellung, speichereEinstellung } from '../db.js';
import {
  aktivAm, faelligAm, gruppiereNachZeit, mitVorlage, schalteInListe, tagesSchluessel, vorgabeZeit,
  rhythmusText, infoVon, mitInfo, baueMedInfo, sichtbareVorlagen, favoritenZuerst, FORMEN, STANDARD_VORLAGEN,
} from '../logik.js';
import { erinnerungsKalender } from '../kalender.js';
import { teile } from '../teilen.js';

const HAKEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
const STERN = '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>';
const GLOCKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>';

export function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Auswahlfeld für die Form; ein unbekannter gespeicherter Wert bleibt wählbar.
export function formAuswahl(wert, beiAenderung, beschriftung) {
  const s = el('select');
  s.setAttribute('aria-label', beschriftung || 'Form');
  s.appendChild(Object.assign(el('option', '', 'Form wählen'), { value: '' }));
  for (const f of [...FORMEN, ...(wert && !FORMEN.includes(wert) ? [wert] : [])]) {
    s.appendChild(Object.assign(el('option', '', f), { value: f }));
  }
  s.value = wert || '';
  if (beiAenderung) s.addEventListener('change', () => beiAenderung(s.value));
  return s;
}

// Notiz als gekürzte Zeile mit „…"; Antippen klappt den ganzen Text auf und wieder zu.
export function notizZeile(text) {
  const n = el('small', 'notiz', text);
  n.title = 'Antippen zeigt die ganze Notiz';
  return n;
}
export function istNotizTipp(e) {
  const n = e.target.closest('.notiz');
  if (!n) return false;
  n.classList.toggle('voll');
  e.stopPropagation();
  return true;
}

export function initMedikamente(speichern, melde) {
  const $ = (id) => document.getElementById(id);
  let tag = { datum: '' };
  let medikamente = [];
  let vorlagen = [...STANDARD_VORLAGEN];
  let favoriten = [];
  let info = {};
  let bearbeiten = false;
  let alleVorlagen = false;
  let offen = null; // id der aufgeklappten zusätzlichen Einnahme
  let rhythmus = { art: 'taeglich' };

  const einnahmen = () => tag.einnahmen || [];

  function setzeEinnahmen(liste) {
    if (liste.length) tag.einnahmen = liste; else delete tag.einnahmen;
    zeichne();
    return speichern();
  }

  async function sicher(aktion) {
    try {
      await aktion();
    } catch (fehler) {
      console.error(fehler);
      melde('Speichern fehlgeschlagen. Bitte noch einmal versuchen.', true);
    }
  }

  function merkeVorlage(name) {
    const neu = mitVorlage(vorlagen, name);
    if (neu === vorlagen) return;
    vorlagen = neu;
    sicher(() => speichereEinstellung('vorlagen', vorlagen));
  }

  // Ändert Form oder Notiz eines Medikaments: gilt für alle Tage und alle Einträge gleichen Namens.
  function aendereInfo(name, aenderung) {
    info = mitInfo(info, name, aenderung);
    return sicher(async () => {
      await speichereEinstellung('medInfo', info);
      if ('notiz' in aenderung) {
        for (const m of medikamente.filter((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase())) {
          m.notiz = aenderung.notiz;
          await lege('medikamente', m);
        }
      }
    });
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
        const klein = [i.form, r].filter(Boolean).join(' · ');
        const zeile = el('div', 'eintrag');
        const knopf = hauptKnopf(m.name, klein, i.notiz || m.notiz, Boolean(einnahme));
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
        if (einnahme && !bearbeiten) {
          zeile.appendChild(uhrzeitFeld(einnahme.zeit, (wert) => { einnahme.zeit = wert; setzeEinnahmen([...einnahmen()]); },
            `Uhrzeit der Einnahme von ${m.name}`));
        }
        if (bearbeiten) {
          const weg = el('button', 'weg', '×');
          weg.setAttribute('aria-label', `${m.name} um ${m.zeit} ab diesem Tag entfernen`);
          weg.addEventListener('click', () => sicher(async () => {
            m.bis = tag.datum;
            await lege('medikamente', m);
            zeichne();
          }));
          zeile.appendChild(weg);
        }
        box.appendChild(zeile);
        if (bearbeiten) {
          const feld = el('div', 'unterzeile');
          const notiz = el('input');
          notiz.type = 'text';
          notiz.placeholder = 'Notiz, z. B. nach dem Essen';
          notiz.setAttribute('aria-label', `Notiz zu ${m.name}`);
          notiz.value = i.notiz ?? m.notiz ?? '';
          notiz.addEventListener('change', () => aendereInfo(m.name, { notiz: notiz.value.trim() }).then(() => { zeichne(); melde('Gespeichert'); }));
          feld.append(formAuswahl(i.form, (f) => aendereInfo(m.name, { form: f }).then(zeichne), `Form von ${m.name}`), notiz);
          box.appendChild(feld);
        }
      }
    }
    if (!sichtbar.length) {
      const aktiv = medikamente.some((m) => aktivAm(m, tag.datum));
      box.appendChild(el('p', '', aktiv ? 'An diesem Tag ist kein regelmäßiges Medikament fällig.' : 'Noch keine regelmäßigen Medikamente. Über „Bearbeiten" anlegen.'));
    }
  }

  function zeichneSpontan() {
    const box = $('spontan');
    box.textContent = '';
    const liste = einnahmen().filter((e) => e.art === 'spontan');
    for (const e of liste) {
      const klein = [e.zeit || 'Uhrzeit fehlt', e.form].filter(Boolean).join(' · ');
      const knopf = hauptKnopf(e.name, klein, e.notiz, true);
      knopf.setAttribute('aria-expanded', offen === e.id);
      knopf.addEventListener('click', (ev) => { if (istNotizTipp(ev)) return; offen = offen === e.id ? null : e.id; zeichne(); });
      const zeile = el('div', 'eintrag');
      zeile.appendChild(knopf);
      box.appendChild(zeile);
      if (offen !== e.id) continue;

      const feld = el('div', 'feld');
      const zeitZeile = el('label', 'zeile mitte', 'Uhrzeit ');
      zeitZeile.appendChild(uhrzeitFeld(e.zeit, (wert) => { e.zeit = wert; setzeEinnahmen([...einnahmen()]); }, `Uhrzeit der Einnahme von ${e.name}`));
      const formZeile = el('label', 'zeile mitte', 'Form ');
      formZeile.appendChild(formAuswahl(e.form, (f) => {
        e.form = f;
        aendereInfo(e.name, { form: f });
        setzeEinnahmen([...einnahmen()]);
      }, `Form von ${e.name}`));
      const notiz = el('input');
      notiz.type = 'text';
      notiz.placeholder = 'Notiz (optional)';
      notiz.setAttribute('aria-label', `Notiz zu ${e.name}`);
      notiz.value = e.notiz || '';
      notiz.addEventListener('change', () => {
        e.notiz = notiz.value.trim();
        // Die Notiz gehört zum Medikament und erscheint bei künftigen Einnahmen wieder.
        aendereInfo(e.name, { notiz: e.notiz });
        setzeEinnahmen([...einnahmen()]);
      });
      const weg = el('button', 'breit', 'Einnahme entfernen');
      weg.addEventListener('click', () => { offen = null; setzeEinnahmen(einnahmen().filter((x) => x.id !== e.id)); });
      feld.append(zeitZeile, formZeile, notiz, weg);
      box.appendChild(feld);
    }
    $('spontan-leer').hidden = liste.length > 0;
    $('spontan-titel').textContent = tag.datum === tagesSchluessel(new Date()) ? 'Heute zusätzlich' : 'Zusätzlich an diesem Tag';
  }

  function zeichneVorlagen() {
    const taeglich = $('vorlagen-taeglich');
    const spontan = $('vorlagen-spontan');
    taeglich.textContent = '';
    spontan.textContent = '';
    for (const name of favoritenZuerst(vorlagen, favoriten)) {
      const i = infoVon(info, name);
      const a = el('button', '', name);
      a.addEventListener('click', () => {
        $('neu-name').value = name;
        $('neu-notiz').value = i.notiz || '';
        $('neu-form').value = i.form || '';
      });
      taeglich.appendChild(a);
    }
    // Einzelne Einnahme: nur Favoriten, der Rest über „Weitere". Im Bearbeiten-Modus alle.
    const { liste, versteckt } = sichtbareVorlagen(vorlagen, favoriten, alleVorlagen || bearbeiten);
    for (const name of liste) {
      const i = infoVon(info, name);
      const istFavorit = favoriten.includes(name);
      const paar = el('span', `paar${istFavorit ? ' favorit' : ''}`);
      const b = el('button', 'name', name);
      const klein = [i.form, i.notiz].filter(Boolean).join(' · ');
      if (klein) b.appendChild(el('small', '', klein));
      b.addEventListener('click', () => trageSpontanEin(name));
      const stern = el('button', 'stern');
      if (bearbeiten) {
        stern.textContent = '×';
        stern.classList.add('loeschen');
        stern.setAttribute('aria-label', `${name} aus der Liste löschen`);
        stern.addEventListener('click', () => {
          vorlagen = vorlagen.filter((v) => v !== name);
          favoriten = favoriten.filter((v) => v !== name);
          zeichneVorlagen();
          sicher(async () => {
            await speichereEinstellung('vorlagen', vorlagen);
            await speichereEinstellung('favoriten', favoriten);
          });
        });
      } else {
        stern.innerHTML = STERN;
        stern.setAttribute('aria-pressed', istFavorit);
        stern.setAttribute('aria-label', `${name} als Favorit ${istFavorit ? 'entfernen' : 'merken'}`);
        stern.addEventListener('click', () => {
          favoriten = schalteInListe(favoriten, name);
          zeichneVorlagen();
          sicher(() => speichereEinstellung('favoriten', favoriten));
        });
      }
      paar.append(b, stern);
      spontan.appendChild(paar);
    }
    const mehr = $('vorlagen-mehr');
    const zeigeMehr = !bearbeiten && (versteckt > 0 || alleVorlagen) && favoriten.some((f) => vorlagen.includes(f));
    mehr.hidden = !zeigeMehr;
    mehr.textContent = alleVorlagen ? 'Nur Favoriten zeigen' : `Weitere Medikamente (${versteckt})`;
    mehr.setAttribute('aria-expanded', alleVorlagen);
  }

  function zeichne() {
    zeichneTaeglich();
    zeichneSpontan();
    zeichneVorlagen();
    $('taeglich-neu').hidden = !bearbeiten;
    $('vorlagen-hinweis').hidden = !bearbeiten;
    if (bearbeiten) { $('spontan-neu').hidden = false; $('spontan-auf').setAttribute('aria-expanded', true); }
    $('medi-edit').textContent = bearbeiten ? 'Fertig' : 'Bearbeiten';
    $('medi-edit').classList.toggle('an', bearbeiten);
    $('medi-edit').setAttribute('aria-pressed', bearbeiten);
    $('kalender-ok').hidden = !medikamente.some((m) => m.erinnern && aktivAm(m, tagesSchluessel(new Date())));
  }

  function trageSpontanEin(name) {
    const i = infoVon(info, name);
    const zeit = vorgabeZeit(tag.datum, new Date());
    const neu = { id: crypto.randomUUID(), medId: null, name, zeit, form: i.form || '', notiz: i.notiz || '', art: 'spontan' };
    // An früheren Tagen fehlt die Uhrzeit: Eintrag gleich aufklappen, damit sie nachgetragen werden kann.
    if (!zeit) offen = neu.id;
    return setzeEinnahmen([...einnahmen(), neu]);
  }

  // ---- Hinzufügen eines regelmäßigen Medikaments ----
  const formFeld = $('neu-form');
  formFeld.replaceWith(Object.assign(formAuswahl(''), { id: 'neu-form' }));

  function zeichneRhythmus() {
    for (const b of $('neu-rhythmus').children) {
      const an = b.dataset.rhythmus === rhythmus.art;
      b.classList.toggle('an', an);
      b.setAttribute('aria-pressed', an);
    }
    $('neu-intervall-zeile').hidden = rhythmus.art !== 'intervall';
    $('neu-wochentage').hidden = rhythmus.art !== 'wochentage';
    for (const b of $('neu-wochentage').children) {
      const an = rhythmus.art === 'wochentage' && rhythmus.tage.includes(Number(b.dataset.tag));
      b.classList.toggle('an', an);
      b.setAttribute('aria-pressed', an);
    }
  }
  $('neu-rhythmus').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const art = b.dataset.rhythmus;
    rhythmus = art === 'intervall' ? { art, tage: Number($('neu-intervall').value) || 2 }
      : art === 'wochentage' ? { art, tage: [] } : { art };
    zeichneRhythmus();
  });
  $('neu-intervall').addEventListener('change', () => {
    rhythmus = { art: 'intervall', tage: Math.min(60, Math.max(2, Number($('neu-intervall').value) || 2)) };
    $('neu-intervall').value = rhythmus.tage;
  });
  $('neu-wochentage').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { rhythmus = { art: 'wochentage', tage: schalteInListe(rhythmus.tage, Number(b.dataset.tag)) }; zeichneRhythmus(); }
  });

  $('medi-edit').addEventListener('click', () => { bearbeiten = !bearbeiten; zeichne(); });
  $('vorlagen-mehr').addEventListener('click', () => { alleVorlagen = !alleVorlagen; zeichneVorlagen(); });

  $('neu-ok').addEventListener('click', () => sicher(async () => {
    const name = $('neu-name').value.trim();
    if (!name) { $('neu-name').focus(); return; }
    if (rhythmus.art === 'wochentage' && !rhythmus.tage.length) { melde('Bitte mindestens einen Wochentag wählen.'); return; }
    const notiz = $('neu-notiz').value.trim();
    const form = $('neu-form').value;
    const neu = {
      id: crypto.randomUUID(), name, zeit: $('neu-zeit').value || '08:00', erinnern: $('neu-wecker').checked,
      notiz, rhythmus: { ...rhythmus }, von: tag.datum, bis: null,
    };
    await lege('medikamente', neu);
    medikamente.push(neu);
    merkeVorlage(name);
    const aenderung = {};
    if (notiz) aenderung.notiz = notiz;
    if (form) aenderung.form = form;
    if (Object.keys(aenderung).length) await aendereInfo(name, aenderung);
    $('neu-name').value = '';
    $('neu-notiz').value = '';
    $('neu-form').value = '';
    rhythmus = { art: 'taeglich' };
    zeichneRhythmus();
    zeichne();
  }));

  $('spontan-auf').addEventListener('click', () => {
    const feld = $('spontan-neu');
    feld.hidden = !feld.hidden;
    $('spontan-auf').setAttribute('aria-expanded', !feld.hidden);
  });

  $('sp-ok').addEventListener('click', () => {
    const name = $('sp-name').value.trim();
    if (!name) { $('sp-name').focus(); return; }
    merkeVorlage(name);
    $('sp-name').value = '';
    // Neues Medikament: gleich aufklappen, damit Form und Notiz eingetragen werden können.
    const vorher = einnahmen().length;
    trageSpontanEin(name);
    const neu = einnahmen()[vorher];
    if (neu && !infoVon(info, name).form) { offen = neu.id; zeichne(); }
  });

  $('kalender-ok').addEventListener('click', async () => {
    const heute = new Date();
    const aktive = medikamente.filter((m) => aktivAm(m, tagesSchluessel(heute)));
    try {
      await teile(new File([erinnerungsKalender(aktive, heute)], 'mensi-erinnerungen.ics', { type: 'text/calendar' }));
    } catch (fehler) {
      console.error(fehler);
      melde('Kalenderdatei konnte nicht geteilt werden.', true);
    }
  });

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
