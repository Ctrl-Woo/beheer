// Test van de rekenmotor. Draaien: node test.js
const T = require('./engine.js'), assert = require('assert');
let n = 0; const is = (naam, a, b) => { assert.strictEqual(a, b, naam); n++; };
const t = (p, key, nu, ctx) => T.bereken(p, ctx || {}, nu).termijnen.find(x => x.key === key);
const P = (soort, events, extra) => Object.assign({ id: 'p', verzoekId: 'v', soort, events: events.map((e, i) => Object.assign({ id: 'e' + i }, e)) }, extra);
const o = datum => ({ soort: 'ontvangst', datum });

is('Pasen 2026', T.pasen(2026), '2026-04-05');
is('Koningsdag op zondag schuift naar 26 april', T.feestdag('2025-04-26'), 'Koningsdag');
is('maandeinde', T.addMonths('2026-01-31', 1), '2026-02-28');
is('Woo: 4 weken', t(P('primair', [o('2026-06-01')]), 'beslissen', '2026-06-10').einde, '2026-06-29');
is('Woo: einde op zondag wordt maandag', t(P('primair', [o('2026-06-07')]), 'beslissen', '2026-06-10').einde, '2026-07-06');
is('Woo: verdaging op tijd', t(P('primair', [o('2026-06-01'), { soort: 'verdaging', datum: '2026-06-20' }]), 'beslissen', '2026-06-21').einde, '2026-07-13');
is('Woo: verdaging te laat telt niet', t(P('primair', [o('2026-06-01'), { soort: 'verdaging', datum: '2026-07-02' }]), 'beslissen', '2026-07-03').einde, '2026-06-29');
is('AVG: 1 maand', t(P('primair', [o('2026-06-01')]), 'beslissen', '2026-06-10', { regime: 'avg' }).einde, '2026-07-01');
const ig = P('primair', [o('2026-06-01'), { soort: 'ingebrekestelling', datum: '2026-07-01', ontvangen: '2026-07-01' }]);
is('ingebrekestelling: 2 weken', t(ig, 'na-ingebrekestelling', '2026-07-02').einde, '2026-07-15');
is('Woo: geen bestuurlijke dwangsom', T.bereken(ig, { regime: 'woo' }, '2026-08-20').dwangsom, undefined);
is('AVG: wel bestuurlijke dwangsom', T.bereken(P('primair', [o('2026-06-01'), { soort: 'ingebrekestelling', datum: '2026-07-02', ontvangen: '2026-07-02' }]), { regime: 'avg' }, '2026-08-01').dwangsom.soort, 'bestuurlijk');
is('te vroege ingebrekestelling telt niet', t(P('primair', [o('2026-06-01'), { soort: 'ingebrekestelling', datum: '2026-06-29' }]), 'na-ingebrekestelling', '2026-07-20'), undefined);
const bz = x => P('bezwaar', [{ soort: 'ingediend', datum: '2026-06-10' }], Object.assign({ besluitDatum: '2026-06-01' }, x));
is('bezwaar: 6 weken', t(bz(), 'bezwaar-maken', '2026-06-20').einde, '2026-07-13');
is('beslissen op bezwaar: 6 weken na bezwaartermijn', t(bz(), 'beslissen-bezwaar', '2026-06-20').einde, '2026-08-24');
is('idem met adviescommissie: 12 weken', t(bz({ adviescommissie: true }), 'beslissen-bezwaar', '2026-06-20').einde, '2026-10-05');
is('beroep niet tijdig: 8 weken', t(P('beroep_nt', [{ soort: 'ingediend', datum: '2026-06-01' }]), 'uitspraak-nt', '2026-06-20').einde, '2026-07-27');
is('nadere stukken: 10 dagen voor zitting', t(P('beroep', [{ soort: 'zitting', datum: '2026-09-21' }]), 'nadere-stukken', '2026-08-01').einde, '2026-09-11');
is('redelijke termijn bezwaar en beroep: 2 jaar', T.evrm([Object.assign(bz(), { id: 'b' }), P('beroep', [], { id: 'c', vorigeId: 'b' })], '2026-12-01')[0].normEinde, '2028-06-10');
is('ontbrekende datum loopt niet vast', T.bereken(P('primair', [{ soort: 'ontvangst' }]), {}, '2026-06-01').termijnen.length, 0);
console.log(n + ' tests geslaagd');
