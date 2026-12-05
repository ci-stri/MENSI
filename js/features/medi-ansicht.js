// Medikamenten-Ansicht: hier werden Medikamente angelegt, beschrieben (Form, Notiz) und entfernt.
// „Heute" trägt nur Einnahmen ein. Form und Notiz gehören zum Medikament (Einstellung „medInfo", nach Namen).
import { alle, lege, ladeEinstellung, speichereEinstellung } from '../db.js';
import {
  gruppiereNachZeit, favoritenZuerst, schalteInListe, mitVorlage, tagesSchluessel, plusTage, rhythmusText,
  infoVon, infoSchluessel, mitInfo, baueMedInfo, liesMedikamentenliste, STANDARD_VORLAGEN,
} from '../logik.js';
import { alsDatum } from '../bericht.js';
import { erinnerungsKalender } from '../kalender.js';
import { teile } from '../teilen.js';
import { el, formAuswahl, notizZeile, istNotizTipp } from './medi-teile.js';

const STERN = '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/></svg>';

export function initMediAnsicht(melde) {
  const $ = (id) => document.getElementById(id);
  let medikamente = [];
  let vorlagen = [];
  let favoriten = [];
  let info = {};
  let tage = [];
  let rhythmus = { art: 'taeglich' };
  let bearbeitet = null; // regelmäßiges Medikament, das gerade im Formular bearbeitet wird

  const heute = () => tagesSchluessel(new Date());
  const laufend = () => medikamente.filter((m) => !m.bis);
  const gleicherName = (a, b) => infoSchluessel(a) === infoSchluessel(b);

  async function sicher(aktion, meldung = 'Gespeichert') {
    try {
      await aktion();
      if (meldung) melde(meldung);
    } catch (fehler) {
      console.error(fehler);
      melde('Speichern fehlgeschlagen. Bitte noch einmal versuchen.', true);
    }
  }

  // Form oder Notiz ändern: gilt für alle Tage und alle Einträge gleichen Namens.
  function aendereInfo(name, aenderung) {
    info = mitInfo(info, name, aenderung);
    return sicher(async () => {
      await speichereEinstellung('medInfo', info);
      if ('notiz' in aenderung) {
        for (const m of medikamente.filter((x) => gleicherName(x.name, name))) {
          m.notiz = aenderung.notiz;
          await lege('medikamente', m);
        }
      }
    });
  }

  function merkeVorlage(name) {
    const neu = mitVorlage(vorlagen, name);
    if (neu === vorlagen) return Promise.resolve();
    vorlagen = neu;
    return speichereEinstellung('vorlagen', vorlagen);
  }

  // ---- Regelmäßige Einnahme ----
  function zeichnePlan() {
    const box = $('plan');
    box.textContent = '';
    const liste = laufend();
    for (const gruppe of gruppiereNachZeit(liste)) {
      for (const m of gruppe.medikamente) {
        const zeile = el('div', 'eintrag');
        const text = el('div', 'haupt an ruhig');
        const inhalt = el('span', 'text', `${m.zeit} · ${m.name}`);
        const i = infoVon(info, m.name);
        const ab = m.von > heute() ? `ab ${alsDatum(m.von).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}` : '';
        const klein = [rhythmusText(m.rhythmus), i.form, m.erinnern ? 'mit Erinnerung' : '', ab].filter(Boolean).join(' · ');
        inhalt.appendChild(el('small', '', klein));
        const notiz = i.notiz ?? m.notiz;
        if (notiz) inhalt.appendChild(notizZeile(notiz));
        text.appendChild(inhalt);
        text.addEventListener('click', istNotizTipp);
        langDruck(text, () => bearbeite(m));
        text.setAttribute('aria-description', 'Lange drücken zum Bearbeiten');
        const weg = el('button', 'weg', '×');
        weg.setAttribute('aria-label', `${m.name} um ${m.zeit} aus dem Plan nehmen`);
        weg.addEventListener('click', () => {
          if (!window.confirm(`${m.name} (${m.zeit}) aus dem Plan nehmen?\nBisherige Einnahmen bleiben erhalten.`)) return;
          // Heute schon genommen: Der heutige Tag bleibt, ab morgen erscheint es nicht mehr.
          const heuteTag = tage.find((t) => t.datum === heute());
          const genommen = ((heuteTag && heuteTag.einnahmen) || []).some((e) => e.medId === m.id);
          m.bis = genommen ? tagesSchluessel(plusTage(new Date(), 1)) : heute();
          sicher(async () => {
            await lege('medikamente', m);
            zeichne();
          }, genommen ? 'Ab morgen nicht mehr im Plan' : 'Aus dem Plan genommen');
        });
        zeile.append(text, weg);
        box.appendChild(zeile);
      }
    }
    if (!liste.length) box.appendChild(el('p', '', 'Kein regelmäßiges Medikament eingetragen.'));
    $('plan-hinweis').hidden = !liste.length;
    $('kalender-ok').hidden = !liste.some((m) => m.erinnern);
    $('kalender-hinweis').hidden = $('kalender-ok').hidden;
  }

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

  function zeichneVorschlaege() {
    const box = $('vorlagen-taeglich');
    box.textContent = '';
    for (const name of favoritenZuerst(vorlagen, favoriten)) {
      const b = el('button', '', name);
      b.addEventListener('click', () => {
        const i = infoVon(info, name);
        $('neu-name').value = name;
        $('neu-notiz').value = i.notiz || '';
        for (const e of $('taeglich-neu').querySelectorAll('.eigene-form')) e.remove();
        neuForm.replaceWith(neuForm = formAuswahl(i.form || '', null, 'Form des Medikaments'));
      });
      box.appendChild(b);
    }
  }

  // Langes Drücken (ca. 0,5 s, ohne zu wischen) löst die Aktion aus; Rechtsklick ebenso.
  function langDruck(ziel, aktion) {
    let uhr = null;
    let start = null;
    const stopp = () => { clearTimeout(uhr); uhr = null; ziel.classList.remove('drueckt'); };
    ziel.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.notiz')) return;
      start = { x: e.clientX, y: e.clientY };
      ziel.classList.add('drueckt');
      uhr = setTimeout(() => {
        stopp();
        if (navigator.vibrate) navigator.vibrate(15);
        aktion();
      }, 500);
    });
    ziel.addEventListener('pointermove', (e) => {
      if (uhr && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) stopp();
    });
    for (const art of ['pointerup', 'pointercancel', 'pointerleave']) ziel.addEventListener(art, stopp);
    ziel.addEventListener('contextmenu', (e) => { e.preventDefault(); stopp(); aktion(); });
  }

  // Formular mit den Angaben eines regelmäßigen Medikaments füllen.
  function bearbeite(m) {
    bearbeitet = m;
    leereFormular();
    const i = infoVon(info, m.name);
    $('neu-name').value = m.name;
    $('neu-notiz').value = i.notiz ?? m.notiz ?? '';
    neuForm.replaceWith(neuForm = formAuswahl(i.form || '', null, 'Form des Medikaments'));
    $('neu-zeit').value = m.zeit;
    $('neu-von').value = m.von;
    $('neu-wecker').checked = Boolean(m.erinnern);
    rhythmus = m.rhythmus ? structuredClone(m.rhythmus) : { art: 'taeglich' };
    if (rhythmus.art === 'intervall') $('neu-intervall').value = rhythmus.tage;
    zeichneRhythmus();
    zeigeFormular(true);
    $('taeglich-neu').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function zeigeFormular(offen) {
    $('taeglich-neu').hidden = !offen;
    $('plan-auf').setAttribute('aria-expanded', offen);
    $('plan-auf').hidden = offen && Boolean(bearbeitet);
    $('neu-titel').hidden = !bearbeitet;
    $('neu-titel').textContent = bearbeitet ? `${bearbeitet.name} bearbeiten` : '';
    $('vorlagen-taeglich').hidden = Boolean(bearbeitet);
    $('neu-ok').textContent = bearbeitet ? 'Speichern' : 'Hinzufügen';
    $('neu-abbrechen').hidden = !bearbeitet;
    $('neu-mehrmals').hidden = Boolean(bearbeitet);
  }

  // Das Auswahlfeld für die Form wird beim Start durch eines mit „Sonstiges …" ersetzt.
  let neuForm = $('neu-form');
  neuForm.replaceWith(neuForm = formAuswahl('', null, 'Form des Medikaments'));

  function leereFormular() {
    for (const e of $('taeglich-neu').querySelectorAll('.eigene-form')) e.remove();
    $('neu-name').value = '';
    $('neu-notiz').value = '';
    neuForm.replaceWith(neuForm = formAuswahl('', null, 'Form des Medikaments'));
    $('neu-von').value = heute();
    $('neu-zeit').value = '08:00';
    $('neu-wecker').checked = true;
    $('neu-intervall').value = 2;
    rhythmus = { art: 'taeglich' };
    zeichneRhythmus();
  }

  $('plan-auf').addEventListener('click', () => {
    bearbeitet = null;
    const offen = $('taeglich-neu').hidden;
    zeigeFormular(offen);
    if (offen) { leereFormular(); zeichneVorschlaege(); }
  });
  $('neu-abbrechen').addEventListener('click', () => {
    bearbeitet = null;
    leereFormular();
    zeigeFormular(false);
  });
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

  $('neu-ok').addEventListener('click', () => {
    const name = $('neu-name').value.trim();
    if (!name) { $('neu-name').focus(); return; }
    if (rhythmus.art === 'wochentage' && !rhythmus.tage.length) { melde('Bitte mindestens einen Wochentag wählen.'); return; }
    const notiz = $('neu-notiz').value.trim();
    const form = neuForm.value;
    if (bearbeitet) { speichereAenderung(name, notiz, form); return; }
    const neu = {
      id: crypto.randomUUID(), name, zeit: $('neu-zeit').value || '08:00', erinnern: $('neu-wecker').checked,
      notiz, rhythmus: { ...rhythmus }, von: $('neu-von').value || heute(), bis: null,
    };
    sicher(async () => {
      await lege('medikamente', neu);
      medikamente.push(neu);
      await merkeVorlage(name);
      const aenderung = {};
      if (notiz) aenderung.notiz = notiz;
      if (form) aenderung.form = form;
      if (Object.keys(aenderung).length) {
        info = mitInfo(info, name, aenderung);
        await speichereEinstellung('medInfo', info);
      }
      leereFormular();
      zeigeFormular(false);
      zeichne();
    }, `${name} hinzugefügt`);
  });

  // Bearbeiten ändert den bestehenden Eintrag (gleiche id), damit bisherige Einnahmen zugeordnet bleiben.
  function speichereAenderung(name, notiz, form) {
    const m = bearbeitet;
    Object.assign(m, {
      name, zeit: $('neu-zeit').value || '08:00', erinnern: $('neu-wecker').checked,
      notiz, rhythmus: { ...rhythmus }, von: $('neu-von').value || m.von,
    });
    sicher(async () => {
      await lege('medikamente', m);
      await merkeVorlage(name);
      info = mitInfo(info, name, { notiz, form });
      await speichereEinstellung('medInfo', info);
      bearbeitet = null;
      leereFormular();
      zeigeFormular(false);
      zeichne();
    }, `${name} geändert`);
  }

  $('kalender-ok').addEventListener('click', async () => {
    const jetzt = new Date();
    try {
      await teile(new File([erinnerungsKalender(laufend(), jetzt)], 'mensi-erinnerungen.ics', { type: 'text/calendar' }));
    } catch (fehler) {
      console.error(fehler);
      melde('Kalenderdatei konnte nicht geteilt werden.', true);
    }
  });

  // ---- Alle Medikamente: Stern, Form, Notiz, Löschen ----
  function zeichneVorlagen() {
    const box = $('vorlagen-liste');
    box.textContent = '';
    // Medikamente aus dem Plan stehen immer in der Liste, damit Form und Notiz dort änderbar sind.
    const imPlan = (name) => laufend().some((m) => gleicherName(m.name, name));
    const namen = [...vorlagen];
    for (const m of laufend()) if (!namen.some((n) => gleicherName(n, m.name))) namen.push(m.name);
    for (const name of favoritenZuerst(namen, favoriten)) {
      const karte = el('div', 'vorlage');
      const kopf = el('div', 'eintrag');
      const istFavorit = favoriten.includes(name);
      const stern = el('button', `stern-knopf${istFavorit ? ' an' : ''}`);
      stern.innerHTML = STERN;
      stern.setAttribute('aria-pressed', istFavorit);
      stern.setAttribute('aria-label', `${name} als Favorit ${istFavorit ? 'entfernen' : 'merken'}`);
      stern.addEventListener('click', () => {
        favoriten = schalteInListe(favoriten, name);
        zeichneVorlagen();
        sicher(() => speichereEinstellung('favoriten', favoriten));
      });
      const titel = el('strong', 'text', name);
      if (imPlan(name)) titel.appendChild(el('small', '', 'regelmäßig'));
      kopf.append(stern, titel);
      if (!imPlan(name)) {
        const weg = el('button', 'weg', '×');
        weg.setAttribute('aria-label', `${name} löschen`);
        weg.addEventListener('click', () => {
          if (!window.confirm(`${name} aus der Liste löschen?\nBisherige Einnahmen bleiben erhalten.`)) return;
          vorlagen = vorlagen.filter((v) => v !== name);
          favoriten = favoriten.filter((v) => v !== name);
          zeichneVorlagen();
          sicher(async () => {
            await speichereEinstellung('vorlagen', vorlagen);
            await speichereEinstellung('favoriten', favoriten);
          }, 'Gelöscht');
        });
        kopf.appendChild(weg);
      }
      const notizFeld = el('label', 'beschriftet', 'Notiz');
      const notiz = el('input');
      notiz.type = 'text';
      notiz.placeholder = 'z. B. bei starken Krämpfen';
      notizFeld.appendChild(notiz);
      notiz.value = infoVon(info, name).notiz ?? '';
      notiz.addEventListener('change', () => aendereInfo(name, { notiz: notiz.value.trim() }).then(zeichnePlan));
      const form = formAuswahl(infoVon(info, name).form, (f) => aendereInfo(name, { form: f }).then(zeichnePlan), `Form von ${name}`);
      const formFeld = el('label', 'zeile mitte', 'Form ');
      formFeld.appendChild(form);
      karte.append(kopf, formFeld, notizFeld);
      box.appendChild(karte);
    }
    if (!namen.length) box.appendChild(el('p', '', 'Die Liste ist leer.'));
  }

  // Neues Medikament mit Form und Notiz gleich beim Hinzufügen.
  let spForm = $('sp-form');
  const leereSpForm = () => {
    for (const e of $('sp-neu').querySelectorAll('.eigene-form')) e.remove();
    spForm.replaceWith(spForm = formAuswahl('', null, 'Form des neuen Medikaments'));
  };
  leereSpForm();

  $('sp-ok').addEventListener('click', () => {
    const name = $('sp-name').value.trim();
    if (!name) { $('sp-name').focus(); return; }
    const aenderung = {};
    if (spForm.value) aenderung.form = spForm.value;
    if ($('sp-notiz').value.trim()) aenderung.notiz = $('sp-notiz').value.trim();
    $('sp-name').value = '';
    $('sp-notiz').value = '';
    leereSpForm();
    sicher(async () => {
      await merkeVorlage(name);
      if (Object.keys(aenderung).length) {
        info = mitInfo(info, name, aenderung);
        await speichereEinstellung('medInfo', info);
      }
      zeichne();
    }, `${name} hinzugefügt`);
  });

  // Liste aus Foto oder PDF: Text per Live Text kopieren, hier einfügen, Vorschau prüfen, übernehmen.
  let funde = [];
  const bekannt = (name) => vorlagen.some((v) => gleicherName(v, name)) || laufend().some((m) => gleicherName(m.name, name));
  function zeichneVorschau() {
    const box = $('liste-vorschau');
    box.textContent = '';
    funde = liesMedikamentenliste($('liste-text').value).map((f) => ({ ...f, an: !bekannt(f.name) }));
    for (const f of funde) {
      const zeile = el('label', 'haekchen');
      const haken = el('input');
      haken.type = 'checkbox';
      haken.checked = f.an;
      haken.disabled = bekannt(f.name);
      haken.addEventListener('change', () => { f.an = haken.checked; zaehle(); });
      const text = el('span', '', f.name);
      const zusatz = [f.form, bekannt(f.name) ? 'schon in der Liste' : ''].filter(Boolean).join(' · ');
      if (zusatz) text.append(' ', el('small', '', `(${zusatz})`));
      zeile.append(haken, text);
      box.appendChild(zeile);
    }
    zaehle();
  }
  function zaehle() {
    const n = funde.filter((f) => f.an).length;
    $('liste-ok').hidden = !funde.length;
    $('liste-ok').disabled = !n;
    $('liste-ok').textContent = n === 1 ? '1 Medikament übernehmen' : `${n} Medikamente übernehmen`;
  }
  $('liste-auf').addEventListener('click', () => {
    const feld = $('liste-neu');
    feld.hidden = !feld.hidden;
    $('liste-auf').setAttribute('aria-expanded', !feld.hidden);
    if (!feld.hidden) $('liste-text').focus();
  });
  $('liste-text').addEventListener('input', zeichneVorschau);
  $('liste-ok').addEventListener('click', () => {
    const gewaehlt = funde.filter((f) => f.an);
    if (!gewaehlt.length) return;
    sicher(async () => {
      for (const f of gewaehlt) {
        vorlagen = mitVorlage(vorlagen, f.name);
        if (f.form && !infoVon(info, f.name).form) info = mitInfo(info, f.name, { form: f.form });
      }
      await speichereEinstellung('vorlagen', vorlagen);
      await speichereEinstellung('medInfo', info);
      $('liste-text').value = '';
      zeichneVorschau();
      $('liste-neu').hidden = true;
      $('liste-auf').setAttribute('aria-expanded', false);
      zeichne();
    }, gewaehlt.length === 1 ? `${gewaehlt[0].name} übernommen` : `${gewaehlt.length} Medikamente übernommen`);
  });

  function zeichneVerlauf() {
    const box = $('verlauf');
    box.textContent = '';
    const ab = tagesSchluessel(plusTage(new Date(), -30));
    const liste = tage.filter((t) => t.datum >= ab && (t.einnahmen || []).some((e) => e.art === 'spontan'))
      .sort((a, b) => b.datum.localeCompare(a.datum));
    for (const t of liste) {
      const zeile = el('div', 'zeile fein');
      zeile.append(
        el('span', '', alsDatum(t.datum).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })),
        el('span', 'rechts', t.einnahmen.filter((e) => e.art === 'spontan').map((e) => e.name + (e.zeit ? ` (${e.zeit})` : '')).join(', ')),
      );
      box.appendChild(zeile);
    }
    if (!liste.length) box.appendChild(el('p', '', 'Keine einzelnen Einnahmen in den letzten 30 Tagen.'));
  }

  function zeichne() {
    zeichnePlan();
    zeichneVorlagen();
    zeichneVerlauf();
  }

  return {
    async zeige() {
      try {
        medikamente = await alle('medikamente');
        tage = await alle('tage');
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
