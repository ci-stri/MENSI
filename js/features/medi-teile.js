// Kleine Bausteine, die „Heute" und die Medikamenten-Ansicht gemeinsam nutzen.
import { FORMEN } from '../logik.js';

export function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

const SONSTIGES = '__sonstiges';

// Auswahlfeld für die Form. „Sonstiges …" fragt in einem Fenster nach einer eigenen Form.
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
  s.addEventListener('change', () => {
    if (s.value === SONSTIGES) {
      const text = (window.prompt('Welche Form hat das Medikament?', '') || '').trim();
      if (!text) { s.value = vorher; return; }
      eigene(text);
      s.value = text;
    }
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
