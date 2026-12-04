import test from 'node:test';
import assert from 'node:assert/strict';
import { faelligAm, rhythmusText, vorgabeZeit, baueMedInfo, mitInfo, infoVon, sichtbareVorlagen, leererSchmerz } from '../js/logik.js';
import { erinnerungsKalender } from '../js/kalender.js';
import { uebernimm } from '../js/health.js';
import { zuUebernehmen } from '../js/sicherung.js';
import { tagesKurzfassung } from '../js/bericht.js';

test('Rhythmus: täglich, alle N Tage ab Starttag, bestimmte Wochentage', () => {
  const basis = { von: '2026-11-02', bis: null }; // Montag
  assert.equal(faelligAm(basis, '2026-11-05'), true);
  const alle3 = { ...basis, rhythmus: { art: 'intervall', tage: 3 } };
  assert.deepEqual(['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-08'].map((d) => faelligAm(alle3, d)), [true, false, true, true]);
  assert.equal(faelligAm(alle3, '2026-11-01'), false);
  const moDo = { ...basis, rhythmus: { art: 'wochentage', tage: [4, 1] } };
  assert.deepEqual(['2026-11-02', '2026-11-03', '2026-11-05'].map((d) => faelligAm(moDo, d)), [true, false, true]);
  assert.equal(rhythmusText(moDo.rhythmus), 'Mo, Do');
  assert.equal(rhythmusText({ art: 'intervall', tage: 2 }), 'jeden 2. Tag');
  assert.equal(rhythmusText(undefined), 'täglich');
});

test('Kalender: Wochentage und Abstände als eigene Regeln, täglich behält die alte Kennung', () => {
  const medis = [
    { id: 'a', name: 'A', zeit: '08:00', erinnern: true, von: '2026-11-01', bis: null },
    { id: 'b', name: 'B', zeit: '08:00', erinnern: true, von: '2026-11-02', bis: null, rhythmus: { art: 'wochentage', tage: [1, 4] } },
    { id: 'c', name: 'C', zeit: '09:00', erinnern: true, von: '2026-11-14', bis: null, rhythmus: { art: 'intervall', tage: 3 } },
  ];
  const ics = erinnerungsKalender(medis, new Date(2026, 10, 15), new Date(Date.UTC(2026, 10, 15)));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 3);
  assert.ok(ics.includes('UID:mensi-medikamente-0800@mensi'));
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TH'));
  assert.ok(ics.includes('DTSTART:20261116T080000')); // nächster Montag
  assert.ok(ics.includes('RRULE:FREQ=DAILY;INTERVAL=3'));
  assert.ok(ics.includes('DTSTART:20261117T090000')); // 14. + 3
});

test('Uhrzeit einer Einnahme: heute jetzt, früher die geplante', () => {
  const jetzt = new Date(2026, 11, 4, 9, 7);
  assert.equal(vorgabeZeit('2026-12-04', jetzt, '08:00'), '09:07');
  assert.equal(vorgabeZeit('2026-12-03', jetzt, '08:00'), '08:00');
  assert.equal(vorgabeZeit('2026-12-03', jetzt), '');
});

test('Angaben zum Medikament gehören zum Namen, unabhängig von Schreibweise', () => {
  let info = baueMedInfo({ 'Ibuprofen 400 mg': 'bei Krämpfen' }, [{ name: 'Magnesium', notiz: 'abends' }]);
  assert.equal(infoVon(info, 'ibuprofen 400 MG ').notiz, 'bei Krämpfen');
  info = mitInfo(info, 'Magnesium', { form: 'Pulver' });
  assert.deepEqual(infoVon(info, 'magnesium'), { notiz: 'abends', form: 'Pulver' });
});

test('Einzelne Einnahme: nur Favoriten, Rest auf Wunsch; ohne Favoriten alle', () => {
  const v = ['A', 'B', 'C'];
  assert.deepEqual(sichtbareVorlagen(v, ['C'], false), { liste: ['C'], versteckt: 2 });
  assert.deepEqual(sichtbareVorlagen(v, ['C'], true), { liste: ['C', 'A', 'B'], versteckt: 0 });
  assert.deepEqual(sichtbareVorlagen(v, [], false), { liste: v, versteckt: 0 });
});

test('Health: was in MENSI gelöscht wurde, kommt beim erneuten Import nicht zurück', () => {
  const health = { blutung: 'mittel', schmerz: true, symptome: ['Übelkeit'] };
  const erst = uebernimm({ datum: '2026-01-10' }, health, leererSchmerz);
  assert.equal(erst.neu, true);
  const bearbeitet = { ...erst, symptome: [] };
  delete bearbeitet.blutung;
  assert.equal(uebernimm(bearbeitet, health, leererSchmerz), null);
  // Tag mit eigenen Angaben: nichts wird überschrieben, nur gemerkt.
  const eigen = uebernimm({ datum: '2026-01-11', blutung: 'leicht' }, { blutung: 'stark', symptome: [] }, leererSchmerz);
  assert.equal(eigen.blutung, 'leicht');
  assert.equal(eigen.neu, false);
});

test('Sicherung einspielen: nur fehlende oder neuere Tage', () => {
  const app = [{ datum: '2026-01-01', geaendert: '2026-02-01' }, { datum: '2026-01-02', geaendert: '2026-01-05' }];
  const sich = [{ datum: '2026-01-01', geaendert: '2026-01-15' }, { datum: '2026-01-02', geaendert: '2026-01-20' }, { datum: '2026-01-03' }];
  assert.deepEqual(zuUebernehmen(sich, app).map((t) => t.datum), ['2026-01-02', '2026-01-03']);
});

test('Kurzfassung eines Tages', () => {
  const z = tagesKurzfassung({
    datum: '2026-01-01', schmerz: { ...leererSchmerz(), von: 3, bis: 7, tageszeiten: ['abends'], dauerStunden: 4 }, blutung: 'mittel',
    einnahmen: [{ name: 'Ibuprofen 400 mg' }, { name: 'Ibuprofen 400 mg' }], symptome: ['A', 'B', 'C', 'D', 'E'], notiz: 'x'.repeat(80),
  });
  assert.deepEqual(z.map(([n]) => n), ['Schmerz', 'Blutung', 'Medikamente', 'Symptome', 'Notiz']);
  assert.equal(z[0][1], 'Stärke 3–7 · am stärksten abends · 4 Std.');
  assert.equal(z[2][1], '2: Ibuprofen');
  assert.equal(z[3][1], 'A, B, C und 2 weitere');
  assert.ok(z[4][1].endsWith('…'));
  assert.deepEqual(tagesKurzfassung(undefined), []);
});
