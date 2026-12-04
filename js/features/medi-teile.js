// Kleine Bausteine, die „Heute" und die Medikamenten-Ansicht gemeinsam nutzen.
import { FORMEN } from '../logik.js';

export function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

const SONSTIGES = '__sonstiges';

// Auswahlfeld für die Form. „Sonstiges …" öffnet direkt darunter ein Eingabefeld für eine eigene Form
// (kein Systemfenster, das in Homescreen-Apps blockiert sein kann).
// Ein eigener oder unbekannter gespeicherter Wert bleibt wählbar.
export function formAuswahl(wert, beiAenderung, beschriftung) {
  const s = el('select');
  s.setAttribute('aria-label', beschriftung || 'Form');
  const option = (text, w = text) => Object.assign(el('option', '', text), { value: w });
  s.appendChild(option('Form wählen', ''));
  for (const f of FORMEN) s.appendChild(option(f));
  const eigene = (text) => {
    if (![...s.options].some((o) => o.value === text)) s.insertBefore(option(text), s.querySelector(`option[value="${SONSTIGES}"]`));
  };
  s.appendChild(option('Sonstiges …', SONSTIGES));
  if (wert) eigene(wert);
  s.value = wert || '';
  let vorher = s.value;
  let eingabe = null;

  function uebernimm() {
    const text = eingabe.value.trim();
    eingabe.closest('.eigene-form').remove();
    eingabe = null;
    if (!text) { s.value = vorher; return; }
    eigene(text);
    s.value = text;
    vorher = text;
    if (beiAenderung) beiAenderung(text);
  }

  s.addEventListener('change', () => {
    if (s.value === SONSTIGES) {
      if (eingabe) return;
      const reihe = el('div', 'reihe eigene-form');
      eingabe = el('input');
      eingabe.type = 'text';
      eingabe.placeholder = 'Welche Form? z. B. Brausetablette';
      eingabe.setAttribute('aria-label', 'Eigene Form');
      const ok = el('button', 'bearb', 'OK');
      ok.type = 'button';
      ok.addEventListener('click', uebernimm);
      eingabe.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); uebernimm(); } });
      reihe.append(eingabe, ok);
      // Unter der Zeile mit dem Auswahlfeld einfügen.
      (s.closest('label') || s).after(reihe);
      eingabe.focus();
      return;
    }
    if (eingabe) { eingabe.closest('.eigene-form').remove(); eingabe = null; }
    vorher = s.value;
    if (beiAenderung) beiAenderung(s.value);
  });
  return s;
}

// Notiz als gekürzte Zeile mit „…"; Antippen klappt den ganzen Text auf und wieder zu.
export function notizZeile(text) {
  const n = el('small', 'notiz', text);
  n.title = 'Antippen zeigt die ganze Notiz';
  return n;
}

// true, wenn ein Tipp die Notiz getroffen hat (dann nichts anderes auslösen).
export function istNotizTipp(e) {
  const n = e.target.closest('.notiz');
  if (!n) return false;
  n.classList.toggle('voll');
  e.stopPropagation();
  return true;
}
