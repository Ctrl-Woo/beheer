{
'use strict';
const T = window.Termijn;
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vandaag = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fd = s => s ? T.fmt(s) : '—';
// Database levert bevroren (alleen-lezen) objecten, ook geneste zoals events. Werk altijd op een diepe kopie.
const kopie = o => JSON.parse(JSON.stringify(o || {}));

const LISTS = ['zaken', 'verzoeken', 'procedures', 'documenten', 'contacten', 'toezeggingen', 'personen', 'relaties', 'inbox'];
const st = { orgs: [], profiel: {} }; LISTS.forEach(l => st[l] = []);
let db = null, me = null, kanBeheren = false, geladen = 0;

// ---------- vaste lijsten ----------
const PROC = { primair: 'Verzoek (primaire fase)', bezwaar: 'Bezwaar', beroep_nt: 'Beroep niet tijdig', beroep: 'Beroep', hoger_beroep: 'Hoger beroep', klacht: 'Klacht' };
// Onbekende soort mag de pagina nooit laten vastlopen.
const procNaam = s => PROC[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : 'Procedure');
const REGIME = { woo: 'Woo', avg: 'AVG' };
const UITKOMST_BESLUIT = [['', '—'], ['openbaar', 'Openbaar'], ['deels openbaar', 'Deels openbaar'], ['geweigerd', 'Geweigerd'], ['niet aanwezig', 'Geen documenten aanwezig'], ['buiten behandeling', 'Buiten behandeling gesteld'], ['bezwaar gegrond', 'Bezwaar gegrond'], ['bezwaar deels gegrond', 'Bezwaar deels gegrond'], ['bezwaar ongegrond', 'Bezwaar ongegrond'], ['bezwaar niet-ontvankelijk', 'Bezwaar niet-ontvankelijk']];
const UITKOMST_UITSPRAAK = [['', '—'], ['gegrond', 'Gegrond'], ['deels gegrond', 'Deels gegrond'], ['ongegrond', 'Ongegrond'], ['niet-ontvankelijk', 'Niet-ontvankelijk'], ['kennelijk niet-ontvankelijk', 'Kennelijk niet-ontvankelijk'], ['onbevoegd', 'Onbevoegd'], ['geen procesbelang', 'Geen procesbelang (vervallen)'], ['ingetrokken', 'Ingetrokken'], ['vovo toegewezen', 'Voorlopige voorziening toegewezen'], ['vovo afgewezen', 'Voorlopige voorziening afgewezen']];
const D = (l, req) => ({ k: 'datum', l: l || 'Datum', t: 'date', req: req !== false });
const EV = {
  ontvangst: { l: 'Ontvangen door bestuursorgaan', f: [D('Ontvangstdatum'), { k: 'geschat', l: 'Datum is geschat (bijvoorbeeld na doorzending)', t: 'check' }] },
  verdaging: { l: 'Verdaging of verlenging meegedeeld', f: [D('Datum mededeling')] },
  opschorting: { l: 'Opschorting', f: [D('Datum mededeling aan jou'), { k: 'reden', l: 'Reden', t: 'select', o: [['zienswijze', 'Zienswijze derden'], ['aanvulling', 'Aanvulling verzoek'], ['instemming', 'Met jouw instemming']] }, { k: 'termijnTot', l: 'Gestelde zienswijzetermijn loopt tot', t: 'date' }, { k: 'einde', l: 'Einde opschorting (zienswijze/aanvulling binnen of afmelding)', t: 'date' }] },
  besluit: { l: 'Besluit', f: [D('Verzenddatum besluit'), { k: 'ontvangen', l: 'Ontvangen op', t: 'date' }, { k: 'uitkomst', l: 'Uitkomst', t: 'select', o: UITKOMST_BESLUIT }, { k: 'eind', l: 'Eindbesluit (laatste deel)', t: 'check' }, { k: 'afgezien', l: 'Afgezien van bezwaar of beroep', t: 'check' }, { k: 'omschrijving', l: 'Omschrijving of welk deel', t: 'text' }] },
  ingebrekestelling: { l: 'Ingebrekestelling verstuurd', f: [D('Verzonden op'), { k: 'ontvangen', l: 'Ontvangen door bestuursorgaan op', t: 'date' }] },
  ingediend: { l: 'Ingediend', f: [D('Ingediend / ter post op'), { k: 'wijze', l: 'Wijze', t: 'select', o: [['digitaal', 'Digitaal loket'], ['mail', 'E-mail'], ['post', 'Post']] }, { k: 'ontvangen', l: 'Ontvangst bevestigd op', t: 'date' }] },
  uitstel: { l: 'Verder uitstel', f: [D('Datum mededeling'), { k: 'tot', l: 'Uitgesteld tot', t: 'date', req: true }, { k: 'instemming', l: 'Met mijn instemming', t: 'check' }] },
  griffienota: { l: 'Nota griffierecht ontvangen', f: [D('Verzenddatum nota')] },
  griffie_betaald: { l: 'Griffierecht betaald', f: [D()] },
  doorgezonden: { l: 'Beroepschrift doorgezonden aan bestuursorgaan', f: [D()] },
  verweerschrift: { l: 'Verweerschrift ontvangen', f: [D()] },
  zitting: { l: 'Zitting', f: [D('Datum zitting'), { k: 'tijd', l: 'Tijd' }, { k: 'locatie', l: 'Locatie / zaal' }, { k: 'rechters', l: 'Rechter(s), gescheiden door komma', list: 'dl-rechters' }, { k: 'griffier', l: 'Griffier' }] },
  hoorzitting: { l: 'Hoorzitting', f: [D('Datum hoorzitting'), { k: 'tijd', l: 'Tijd' }, { k: 'locatie', l: 'Locatie' }, { k: 'commissie', l: 'Commissie / horende ambtenaren' }] },
  sluiting: { l: 'Onderzoek gesloten', f: [D()] },
  uitspraak: { l: 'Uitspraak', f: [D('Verzenddatum uitspraak'), { k: 'uitkomst', l: 'Uitkomst', t: 'select', o: UITKOMST_UITSPRAAK }, { k: 'termijnTot', l: 'Termijn voor nieuw besluit gesteld door rechter', t: 'date' }, { k: 'geenOpdracht', l: 'Geen opdracht aan bestuursorgaan', t: 'check' }, { k: 'dwangsom', l: 'Rechter legde een dwangsom op', t: 'check' }, { k: 'dwangsomMaxDagen', l: 'Dwangsom: maximaal aantal dagen (maximum gedeeld door bedrag per dag)', t: 'number' }, { k: 'dwangsomVanaf', l: 'Dwangsom loopt vanaf (leeg = dag na de termijn)', t: 'date' }, { k: 'proceskosten', l: 'Proceskostenvergoeding (€)' }, { k: 'griffierecht', l: 'Griffierecht vergoed', t: 'check' }, { k: 'nieuwBesluit', l: 'Nieuw besluit ter uitvoering is genomen', t: 'check' }, { k: 'nieuwBesluitDatum', l: 'Datum besluit ter uitvoering (stopt de dwangsom)', t: 'date' }, { k: 'afgezien', l: 'Berusten (geen verzet of hoger beroep)', t: 'check' }, { k: 'omschrijving', l: 'Toelichting', t: 'text' }] },
  dwangsom_opgevraagd: { l: 'Verbeurde dwangsom opgevraagd', f: [D('Opgevraagd op'), { k: 'betaalTot', l: 'Betalen uiterlijk (termijn in je verzoek)', t: 'date' }] },
  dwangsom_vastgesteld: { l: 'Dwangsom vastgesteld bij beschikking (AVG)', f: [D('Datum beschikking')] },
  dwangsom_stuiting: { l: 'Verjaring dwangsom gestuit', f: [D(), { k: 'wijze', l: 'Hoe', t: 'select', o: [['exploot', 'Betekening door deurwaarder'], ['erkenning', 'Schriftelijke erkenning bestuursorgaan'], ['anders', 'Anders']] }] },
  dwangsom_betaald: { l: 'Dwangsom betaald', f: [D('Ontvangen op')] },
  termijn: { l: 'Gestelde termijn', f: [D('Gesteld op'), { k: 'label', l: 'Omschrijving', t: 'text', req: true }, { k: 'tot', l: 'Uiterlijk', t: 'date', req: true }, { k: 'aanZet', l: 'Aan zet', t: 'select', o: [['jij', 'Ik'], ['bestuursorgaan', 'Bestuursorgaan'], ['rechter', 'Rechter']] }, { k: 'voldaan', l: 'Afgehandeld', t: 'check' }] }
};
const EVP = {
  primair: ['ontvangst', 'verdaging', 'opschorting', 'besluit', 'ingebrekestelling', 'termijn'],
  bezwaar: ['ingediend', 'hoorzitting', 'opschorting', 'verdaging', 'uitstel', 'besluit', 'ingebrekestelling', 'termijn'],
  beroep_nt: ['ingediend', 'zitting', 'uitspraak', 'besluit', 'termijn'],
  beroep: ['ingediend', 'griffienota', 'griffie_betaald', 'doorgezonden', 'verweerschrift', 'zitting', 'sluiting', 'uitspraak', 'termijn'],
  hoger_beroep: ['ingediend', 'griffienota', 'griffie_betaald', 'doorgezonden', 'verweerschrift', 'zitting', 'sluiting', 'uitspraak', 'termijn'],
  klacht: ['ingediend', 'verdaging', 'besluit', 'termijn']
};
const DOCTYPE = ['verzoek', 'ontvangstbevestiging', 'verdagingsbrief', 'besluit', 'inventarislijst', 'ingebrekestelling', 'bezwaarschrift', 'beroepschrift', 'verweerschrift', 'repliek', 'dupliek', 'nadere stukken', 'uitnodiging zitting', 'verslag hoorzitting', 'uitspraak', 'mail', 'overig'];
const RELSOORT = ['voortvloeiend uit', 'samenhangend', 'spiegel', 'zelfde documenten', 'overig'];
const AANZET = { jij: 'Ik', bestuursorgaan: 'Bestuursorgaan', rechter: 'Rechter' };

// ---------- opslag ----------
const pad = l => 'data/users/' + me + '/lists/' + l;
async function bewaar(l, o) { o.id = o.id || nid(); o.bijgewerkt = vandaag(); await db.doc(pad(l) + '/' + o.id).set(JSON.parse(JSON.stringify(o))); return o; }
async function wis(l, id) { await db.doc(pad(l) + '/' + id).delete(); }
const vind = (l, id) => st[l].find(x => x.id === id);
const actief = zid => ((vind('zaken', zid) || {}).status || 'lopend') !== 'afgesloten';

// ---------- berekening ----------
let cacheR = null;
function alles() {
  if (cacheR) return cacheR;
  const t = vandaag(), uit = [];
  st.procedures.filter(p => vind('zaken', p.zaakId)).forEach(p => {
    const v = vind('verzoeken', p.verzoekId) || {}, z = vind('zaken', p.zaakId) || {};
    const r = T.bereken(p, { regime: v.regime || 'woo', procedures: st.procedures }, t);
    uit.push({ p, v, z, r });
  });
  return (cacheR = uit);
}
// Elke procedure staat op zichzelf. Zaak en verzoek zijn alleen nog opslag op de achtergrond (voor de rekenmotor).
const kort = p => procNaam(p.soort).replace(' (primaire fase)', '');
const titel = p => p.titel || `${(vind('zaken', p.zaakId) || {}).naam || 'Procedure'}: ${kort(p).toLowerCase()}${p.kenmerk ? ' ' + p.kenmerk : ''}`;
const orgaanVan = p => (vind('verzoeken', p.verzoekId) || {}).orgaan || '';
const onder = p => [kort(p), orgaanVan(p), p.kenmerk || (p.soort === 'primair' ? (vind('verzoeken', p.verzoekId) || {}).kenmerk : '')].filter(Boolean).join(' · ');
// Eerstvolgende open termijn van één procedure.
function volgende(r) {
  return r.termijnen.filter(tm => !tm.voldaan && tm.einde && !tm.vervangen && !tm.aangehouden).sort((a, b) => a.einde < b.einde ? -1 : 1)[0] || null;
}
function lopend(p) {
  if (!actief(p.zaakId)) return false;
  const x = alles().find(y => y.p.id === p.id); if (!x) return false;
  return !!volgende(x.r) || !(p.afgerond || ['besloten', 'besluit op bezwaar'].includes(x.r.fase));
}
// Bij welke procedure hoort een stuk, contactmoment of toezegging? null = nog niet ingedeeld.
function procVan(o) {
  const p = o.procedureId && vind('procedures', o.procedureId); if (p) return p;
  const ps = st.procedures.filter(q => q.zaakId === o.zaakId); if (ps.length === 1) return ps[0];
  const l = ps.filter(lopend); return l.length === 1 ? l[0] : null;
}
const hoortBij = pid => o => { const p = procVan(o); return !!(p && p.id === pid) || (o.ookBij || []).includes(pid); };
const procKeuze = zid => [['', '—']].concat(st.procedures.filter(p => p.zaakId === zid).map(p => [p.id, titel(p)]));
// Wat ontbreekt er, en welk stuk levert het op? Elk item: {procId, wat, stuur}
function nodig(procId) {
  const uit = [], neg = st.profiel.negeer || [], alleen = procId && vind('procedures', procId);
  const zaken = alleen ? st.zaken.filter(z => z.id === alleen.zaakId) : st.zaken.filter(z => actief(z.id));
  zaken.forEach(z => {
    const voeg = (p, wat, stuur) => { if (!p || (procId && p.id !== procId)) return; const key = p.id + '|' + wat; if (!neg.includes(key) && !neg.includes(z.id + '|' + wat)) uit.push({ procId: p.id, naam: titel(p), wat, stuur, key }); };
    st.verzoeken.filter(v => v.zaakId === z.id).forEach(v => {
      const org = v.orgaan || 'het bestuursorgaan';
      if (!v.kenmerk) voeg(st.procedures.find(p => p.verzoekId === v.id && lopend(p)), `Kenmerk van het verzoek bij ${org}`, 'de ontvangstbevestiging');
      st.procedures.filter(p => p.verzoekId === v.id && !p.afgerond).forEach(p => {
        const evs = p.events || [], heeft = s => evs.filter(e => e.soort === s);
        const add = (wat, stuur) => voeg(p, wat, stuur);
        const naam = procNaam(p.soort);
        evs.filter(e => !e.datum).forEach(e => add(`${naam}: datum van "${(EV[e.soort] || {}).l || e.soort}" ontbreekt`, e.soort === 'uitspraak' ? 'de uitspraak' : 'het betreffende stuk'));
        if (p.ingediendOnbekend && !heeft('ingediend').length) add(`${naam}: datum waarop je het ${p.soort === 'bezwaar' ? 'bezwaarschrift' : 'beroepschrift'} indiende`, 'je ingediende stuk of de ontvangstbevestiging');
        if (p.soort === 'primair') {
          const o = heeft('ontvangst')[0];
          if (!o) add(`Datum waarop ${org} het verzoek ontving`, 'het verzoek en de ontvangstbevestiging');
          else if (o.geschat) add(`Bevestiging van ontvangst door ${org} (datum nu geschat)`, 'de ontvangstbevestiging van het nieuwe bestuursorgaan');
          heeft('opschorting').filter(e => e.reden === 'zienswijze' && !e.termijnTot).forEach(e => add(`Gestelde zienswijzetermijn bij opschorting van ${fd(e.datum)}`, 'de opschortingsbrief'));
          heeft('besluit').forEach(b => { if (!st.documenten.some(d => d.zaakId === z.id && d.type === 'inventarislijst' && d.procedureId === p.id)) add(`Inventarislijst bij besluit van ${fd(b.datum)}`, 'het besluit met inventarislijst'); });
        }
        if (['bezwaar', 'beroep', 'hoger_beroep'].includes(p.soort) && !p.besluitDatum)
          add(`${naam}: verzenddatum van het bestreden ${p.soort === 'hoger_beroep' ? 'uitspraak' : 'besluit'}`, p.soort === 'hoger_beroep' ? 'de uitspraak' : 'het besluit');
        if (p.soort !== 'primair' && !p.kenmerk) add(`${naam}: kenmerk of zaaknummer`, p.soort === 'bezwaar' ? 'de ontvangstbevestiging van het bezwaar' : 'de ontvangstbevestiging van de griffie');
        heeft('ingediend').filter(e => e.wijze === 'post' && !e.ontvangen).forEach(e => add(`${naam}: bevestiging dat je stuk van ${fd(e.datum)} is ontvangen`, 'de ontvangstbevestiging of track-and-trace'));
        heeft('ingebrekestelling').filter(e => !e.ontvangen).forEach(e => add(`${naam}: datum waarop de ingebrekestelling van ${fd(e.datum)} is ontvangen`, 'het verzendbewijs, de leesbevestiging of de ontvangstbevestiging'));
        heeft('uitspraak').filter(e => e.dwangsom && !e.dwangsomMaxDagen && !e.nieuwBesluit && !e.nieuwBesluitDatum).forEach(e => add(`${naam}: maximaal aantal dagen van de dwangsom`, 'de uitspraak (dictum)'));
        heeft('uitspraak').filter(e => e.dwangsom && e.nieuwBesluit && !e.nieuwBesluitDatum && !e.verbeurdTot).forEach(e => add(`${naam}: datum van het besluit ter uitvoering van de uitspraak (stopt de dwangsom)`, 'het nieuwe besluit'));
        if (['beroep', 'hoger_beroep'].includes(p.soort) && heeft('ingediend').length && !heeft('griffienota').length) add(`${naam}: nota griffierecht`, 'de griffienota');
      });
    });
  });
  return uit;
}
const vraagTekst = n => `Voor procedure "${n.naam}" in het Woo-zaaksysteem: hierbij ${n.stuur}. Geef mij: ${n.wat}.`;
function nodigHtml(lijst, toonProc) {
  return lijst.map((n, i) => `<div class="row${toonProc ? ' click' : ''}"${toonProc ? ` data-proc="${esc(n.procId)}"` : ''}><span class="d">?</span><span>${esc(n.wat)}<br><span class="sub">Te vinden in: ${esc(n.stuur)}${toonProc ? ' · ' + esc(n.naam) : ''}</span></span><span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn sm lt" data-act="negeer" data-i="${i}" type="button" title="Niet meer vragen; herstellen kan via Profiel">Negeren</button></span></div>`).join('');
}
let laatsteNodig = [];
function evrmHtml(ks) {
  return ks.map(k => { const tag = k.dagenOver ? `<span class="tag t-red">${k.dagenOver < 31 ? `${k.dagenOver} d` : `${Math.round(k.dagenOver / 30.44)} mnd`} over · € ${k.bedrag}</span>` : (k.nogDagen != null && k.nogDagen <= 90 ? `<span class="tag t-yel">nog ${k.nogDagen} d</span>` : '<span class="tag t-teal">binnen termijn</span>');
    return `<div class="row"><span class="d">${fd(k.normEinde)}</span><span>Redelijke termijn (art. 6 EVRM) · <span class="sub">${esc(k.fase)}${k.dagenOver ? ` · bestuursorgaan ${k.bestuursorgaanMaanden} mnd, rechter ${k.rechterMaanden} mnd` : ''}</span><details><summary>Berekening · ${esc(k.grondslag)}</summary><ol>${k.uitleg.map(u => `<li>${esc(u)}</li>`).join('')}</ol></details></span>${tag}</div>`; }).join('');
}
const VOLGT = { primair: { besluit: 'bezwaar' }, bezwaar: { besluit: 'beroep' }, beroep: { uitspraak: 'hoger_beroep' }, beroep_nt: { uitspraak: 'beroep_nt' } };
const STUK = { bezwaar: 'bezwaarschrift', beroep: 'beroepschrift', hoger_beroep: 'hoger-beroepschrift', beroep_nt: 'beroepschrift wegens niet tijdig beslissen' };
const vragen = {};
function xFeiten(p) {
  const x = alles().find(y => y.p.id === p.id), v = vind('verzoeken', p.verzoekId) || {};
  const evs = (p.events || []).filter(e => e.soort === 'besluit' || e.soort === 'uitspraak').map(e => `${e.soort} ${fd(e.datum)}${e.uitkomst ? ' (' + e.uitkomst + ')' : ''}${e.omschrijving ? ': ' + e.omschrijving : ''}`);
  const laat = x.r.termijnen.filter(t => !t.voldaan && !t.vervangen && t.status === 'verstreken' && t.aanZet !== 'jij').map(t => `${t.label} ${-t.dagenOver} dagen te laat`);
  return [`- ${REGIME[v.regime] || 'Woo'}-verzoek bij ${v.orgaan}${v.kenmerk ? ' (' + v.kenmerk + ')' : ''}${v.onderwerp ? ': ' + v.onderwerp : ''}`,
    `- ${procNaam(p.soort)}${p.kenmerk ? ' ' + p.kenmerk : ''} (${x.r.fase})${evs.length ? '; ' + evs.join('; ') : ''}${laat.length ? '; ' + laat.join('; ') : ''}`].join('\n');
}
function xVraag(p, o) {
  const premium = o.versie === 'premium';
  return [`Schrijf een X-post over procedure "${titel(p)}".`,
    premium ? 'Versie: X Premium, één lange post met kop, kern en bronvermelding.' : 'Versie: standaard, posts van maximaal 280 tekens; zo nodig een korte draad (max. 4 posts).',
    o.insteek ? `Insteek: ${o.insteek}` : 'Insteek: wat het bestuursorgaan doet of nalaat, en waarom dat ertoe doet.',
    'Feiten uit het zaaksysteem:', xFeiten(p),
    'Gebruik ook de laatste analyse uit ons gesprek als die er is. Toon: scherp en feitelijk, in gewone burgertaal. Alleen controleerbare feiten; geen namen of persoonsgegevens van ambtenaren; niets wat als procesargument geheim moet blijven.'].join('\n');
}
function nevenVraag(p, e) {
  const v = vind('verzoeken', p.verzoekId) || {};
  return `Zitting op ${fd(e.datum)} bij ${p.instantie || 'de rechtbank'}${p.kenmerk ? ' (' + p.kenmerk + ')' : ''} in procedure "${titel(p)}" tegen ${v.orgaan || 'het bestuursorgaan'}. Rechter(s): ${e.rechters}.\nZoek de rechter(s) op in het openbare nevenfunctieregister van de Rechtspraak (namenlijst.rechtspraak.nl). Geef per rechter de huidige en eerdere functies en beoordeel of er links zijn met ${v.orgaan || 'het bestuursorgaan'}, het onderwerp van de zaak of betrokken partijen. Vat de bevindingen samen in een korte notitie die ik bij de procedure kan vastleggen.`;
}
function evrmAdvies(k, t) {
  const p = k.rechterId ? vind('procedures', k.rechterId) : null;
  if (!p || k.eind || p.afgerond || p.evrmVerzocht) return null;
  const z = (p.events || []).filter(e => e.soort === 'zitting').sort((a, b) => a.datum < b.datum ? -1 : 1).pop();
  const verwacht = z ? T.add(z.datum, 42) : null;
  if (!(k.dagenOver || (verwacht && verwacht > k.normEinde) || (k.nogDagen != null && k.nogDagen <= 180))) return null;
  return `Redelijke termijn (art. 6 EVRM, ${k.fase}) ${k.dagenOver ? 'overschreden sinds' : 'verloopt op'} ${fd(k.normEinde)}. Vraag de schadevergoeding actief en expliciet aan: in je stukken${z && z.datum > t ? ` (nadere stukken uiterlijk ${fd(T.add(z.datum, -10))})` : ''} en uiterlijk ter zitting${z ? ' op ' + fd(z.datum) : ''}. Na sluiting van het onderzoek is het in deze instantie in de regel te laat. Vink het aan bij de procedure zodra je het verzoek hebt gedaan.`;
}
function claudeVraag(p, e, r) {
  const v = vind('verzoeken', p.verzoekId) || {}, nxt = (VOLGT[p.soort] || {})[e.soort];
  const tm = r.termijnen.find(t => t.bron === e.id) || r.termijnen.find(t => t.key === 'alsnog-beslissen' || t.key === 'nieuw-besluit');
  const typ = e.soort === 'besluit' ? (p.soort === 'bezwaar' ? 'besluit op bezwaar' : (e.eind ? 'besluit' : 'deelbesluit')) : 'uitspraak';
  const regels = [
    `Procedure "${titel(p)}" in het Woo-zaaksysteem (${REGIME[v.regime] || 'Woo'}-verzoek bij ${v.orgaan || 'bestuursorgaan'}${v.kenmerk ? ', kenmerk ' + v.kenmerk : ''}).`,
    `Het gaat om het ${typ} van ${p.instantie || v.orgaan || ''} van ${fd(e.datum)}${p.kenmerk ? ' (' + p.kenmerk + ')' : ''}${e.uitkomst ? ', uitkomst: ' + e.uitkomst : ''}${e.omschrijving ? ' — ' + e.omschrijving : ''}.`,
    tm && !tm.voldaan && tm.einde ? `Vervolgstap: ${tm.label}, uiterlijk ${fd(tm.einde)}.` : '',
    `Hierbij het ${typ}${e.soort === 'besluit' && p.soort === 'primair' ? ' met de inventarislijst en, waar relevant, de openbaar gemaakte documenten' : ''}.`,
    `Analyseer het: volledigheid, weigeringsgronden en lakken, motivering, termijnen en kansen.${nxt ? ' Schrijf daarna een concept-' + STUK[nxt] + '.' : ''}`
  ];
  return regels.filter(Boolean).join('\n');
}

function tagTermijn(tm) {
  if (tm.voldaan) return '<span class="tag">afgehandeld</span>';
  if (tm.vervangen) return `<span class="tag" title="Achterhaald door ${esc(tm.vervangen)}">achterhaald</span>`;
  if (tm.status === 'opgeschort') return '<span class="tag t-blue">opgeschort</span>';
  if (!tm.einde) return '<span class="tag">onbekend</span>';
  const n = tm.dagenOver;
  if (n < 0 && tm.aangehouden) return `<span class="tag">${-n} d te laat · ik wacht</span>`;
  if (n < 0) return `<span class="tag t-red">${-n} d te laat</span>`;
  if (n <= 3) return `<span class="tag t-yel">nog ${n} d</span>`;
  return `<span class="tag t-teal">nog ${n} d</span>`;
}
const uitleg = tm => tm.uitleg && tm.uitleg.length ? `<details><summary>Berekening · ${esc(tm.grondslag)}</summary><ol>${tm.uitleg.map(u => `<li>${esc(u)}</li>`).join('')}</ol></details>` : '';

// ---------- schermen ----------
function dwStatus(d) {
  const st0 = d.status === 'loopt' ? `loopt sinds ${fd(d.vanaf)}, dag ${d.dagNu || d.dagen}${d.maxDagen ? ` van ${d.maxDagen}; maximum bereikt op ${fd(d.maxEinde)}${d.nogDagen != null ? ` (nog ${d.nogDagen} ${d.nogDagen === 1 ? 'dag' : 'dagen'})` : ''}` : '; maximum aantal dagen onbekend'}`
    : d.status === 'nog niet' ? `gaat lopen op ${fd(d.vanaf)} als er dan geen besluit is${d.maxDagen ? ` (maximaal ${d.maxDagen} dagen)` : ''}`
    : d.status === 'niet verbeurd' ? 'niet verbeurd'
    : d.laatsteVerbeurd ? `verbeurd van ${fd(d.vanaf)} t/m ${fd(d.laatsteVerbeurd)} (${d.dagen} ${d.dagen === 1 ? 'dag' : 'dagen'})${d.status === 'maximum bereikt' ? ', maximum bereikt' : ''}`
    : d.status;
  const bet = { betaald: `betaald${d.betaaldOp ? ' op ' + fd(d.betaaldOp) : ''}`, opgevraagd: `opgevraagd op ${fd(d.opgevraagdOp)}, wacht op betaling`, vastgesteld: 'vastgesteld, wacht op betaling', open: 'nog niet opgevraagd', 'verjaard of onbekend': 'betaling onbekend; verjaringstermijn verstreken' }[d.betaling];
  return st0 + (bet ? ' · ' + bet : '') + '.';
}
function dwangsommen() {
  return alles().filter(x => x.r.dwangsom && !['niet verbeurd'].includes(x.r.dwangsom.status) && (x.r.dwangsom.dagen > 0 || ['loopt', 'nog niet'].includes(x.r.dwangsom.status) || x.r.dwangsom.betaling === 'opgevraagd') && !['betaald', 'verjaard of onbekend'].includes(x.r.dwangsom.betaling) && !(x.r.dwangsom.soort === 'bestuurlijk' && x.r.dwangsom.status === 'nog niet'))
    .sort((a, b) => (a.r.dwangsom.vanaf || '') < (b.r.dwangsom.vanaf || '') ? -1 : 1);
}
function start() {
  const rs = alles().filter(x => actief(x.p.zaakId)), t = vandaag();
  const jij = [], zij = [], acties = [], sigs = [];
  rs.forEach(x => {
    x.r.termijnen.forEach(tm => {
      if (tm.voldaan || !tm.einde || tm.vervangen) return;
      const item = Object.assign({ x }, tm);
      if (tm.aanZet === 'jij' && tm.dagenOver >= 0 && tm.dagenOver <= 28) jij.push(item);
      else if (tm.aanZet === 'jij' && tm.dagenOver < 0) jij.push(item);
      else if (tm.aanZet !== 'jij' && tm.status === 'verstreken' && !tm.aangehouden) zij.push(item);
    });
    x.r.acties.forEach(a => acties.push(Object.assign({ x }, a)));
    x.r.signalen.filter(s => s.niveau === 'let op').forEach(s => sigs.push(Object.assign({ x }, s)));
  });
  st.verzoeken.filter(v => actief(v.zaakId) && vind('zaken', v.zaakId)).forEach(v => T.evrm(st.procedures.filter(p => p.verzoekId === v.id), t).forEach(k => {
    if (k.eind) return;
    const x = { p: vind('procedures', k.rechterId || k.beginId) }, adv = evrmAdvies(k, t);
    if (adv) sigs.push({ x, niveau: 'let op', tekst: adv + (k.dagenOver ? ` Indicatief € ${k.bedrag}.` : '') });
    else if (!k.rechterId && k.dagenOver) sigs.push({ x, niveau: 'let op', tekst: `Bezwaarfase duurt langer dan de redelijke termijn van 6 maanden (sinds ${fd(k.normEinde)}). Neem dit mee in een later beroep.` });
  }));
  jij.sort((a, b) => a.einde < b.einde ? -1 : 1); zij.sort((a, b) => a.einde < b.einde ? -1 : 1);
  const klaar = st.documenten.filter(d => vind('zaken', d.zaakId) && actief(d.zaakId) && d.richting === 'uit' && (d.status === 'concept' || d.status === 'definitief'));
  const open = st.toezeggingen.filter(o => vind('zaken', o.zaakId) && actief(o.zaakId) && !o.nagekomen).sort((a, b) => (a.tot || '9') < (b.tot || '9') ? -1 : 1);
  const rij = (d, tekst, sub, tag, p) => `<div class="row${p ? ' click' : ''}"${p ? ` data-proc="${esc(p.id)}"` : ''}><span class="d">${esc(d)}</span><span>${tekst}<br><span class="sub">${sub}</span></span>${tag}</div>`;
  const naam = p => p ? esc(titel(p)) : 'nog niet ingedeeld';
  const ctx = i => `<b>${naam(i.x.p)}</b>${i.x.p.kenmerk ? ' · ' + esc(i.x.p.kenmerk) : ''}`;
  const los = [['documenten', d => d.titel, 'stuk of analyse'], ['contacten', c => [c.persoon, c.samenvatting].filter(Boolean).join(': '), 'contactmoment'], ['toezeggingen', o => o.inhoud, 'toezegging']]
    .flatMap(([l, f, s]) => st[l].filter(o => vind('zaken', o.zaakId) && actief(o.zaakId) && !procVan(o)).map(o => ({ l, o, tekst: f(o), s })));
  $('#main').innerHTML = `
  <h1>${zij.length ? `${zij.length} ${zij.length === 1 ? 'termijn' : 'termijnen'} overschreden door de andere partij` : 'Wat moet er gebeuren?'}</h1>
  <div class="hero">
    <div class="big yel"><b>${jij.length}</b>Ik aan zet, komende 4 weken</div>
    <div class="big red"><b>${zij.length}</b>Zij te laat</div>
    <div class="big blue"><b>${klaar.length}</b>Klaar, niet verzonden</div>
    <div class="big teal"><b>${open.length}</b>Toezeggingen en bevestigingen open</div>
  </div>
  ${sigs.length ? `<div class="card" style="margin-bottom:20px"><h2>Let op <span class="n">${sigs.length}</span></h2>${sigs.map(s => `<div class="sig warn click" data-proc="${esc(s.x.p.id)}"><b>${naam(s.x.p)}:</b> ${esc(s.tekst)}</div>`).join('')}</div>` : ''}
  ${(() => { const ib = st.inbox.filter(i => (i.soort === 'vraag' || i.soort === 'voorstel') && !i.afgehandeld).sort((x, y) => (x.datum || '') < (y.datum || '') ? 1 : -1);
    const vw = st.inbox.filter(i => i.soort === 'verwerkt' && i.datum && i.datum >= T.add(t, -7)).sort((x, y) => (x.datum || '') < (y.datum || '') ? 1 : -1);
    if (!st.profiel.mailKoppeling || (!ib.length && !vw.length)) return '';
    return `<div class="card" style="margin-bottom:20px;border-color:var(--blue)"><h2>Uit je mail <span class="n">${ib.length}</span></h2>${ib.map(i => `<div class="row"><span class="d">${esc(i.soort)}</span><span>${i.zaakId && procVan(i) ? `<a href="#proc-${esc(procVan(i).id)}"><b>${naam(procVan(i))}</b></a>: ` : ''}${esc(i.tekst || '')}<br><span class="sub">${fd(i.datum)}${i.bron ? ' · ' + esc(i.bron) : ''}</span></span><button class="btn sm lt" data-act="ib-ok" data-id="${esc(i.id)}" type="button">Afgehandeld</button></div>`).join('') || '<p class="empty">Geen open vragen of voorstellen.</p>'}
      ${vw.length ? `<details style="margin-top:8px"><summary>Verwerkt in de afgelopen week (${vw.length})</summary>${vw.map(i => `<div class="row"><span class="d">${fd(i.datum)}</span><span>${i.zaakId && vind('zaken', i.zaakId) ? '<b>' + esc((procVan(i) ? titel(procVan(i)) : vind('zaken', i.zaakId).naam)) + '</b>: ' : ''}${esc(i.tekst || '')}</span><span></span></div>`).join('')}</details>` : ''}
      <p class="sub" style="margin-top:8px">Bevestig een voorstel in de chat met Claude; Claude legt het dan vast.</p></div>`; })()}
  ${(laatsteNodig = nodig()).length ? `<div class="card" style="margin-bottom:20px"><h2>Nodig van jou <span class="n">${laatsteNodig.length}</span></h2><p class="sub">Deze gegevens ontbreken. Zoek ze op in het genoemde stuk en vul ze aan bij de procedure.</p>${nodigHtml(laatsteNodig, true)}</div>` : ''}
  ${los.length ? `<div class="card" style="margin-bottom:20px"><h2>Nog niet ingedeeld <span class="n">${los.length}</span></h2><p class="sub">Kies bij welke procedure dit hoort.</p>${los.map(i => `<div class="row"><span class="d">${fd(i.o.datum)}</span><span>${esc(i.tekst)}<br><span class="sub">${i.s} · ${esc(vind('zaken', i.o.zaakId).naam)}</span></span><button class="btn sm lt" data-act="indelen" data-l="${i.l}" data-id="${esc(i.o.id)}" type="button">Indelen</button></div>`).join('')}</div>` : ''}
  <div class="grid">
    <div class="card"><h2>Ik aan zet <span class="n">${jij.length}</span></h2>${jij.map(i => rij(fd(i.einde), esc(i.label), ctx(i), tagTermijn(i), i.x.p)).join('') || '<p class="empty">Niets in de komende vier weken.</p>'}</div>
    <div class="card"><h2>Zij te laat <span class="n">${zij.length}</span></h2>${zij.map(i => rij(fd(i.einde), esc(i.label) + ' · ' + esc(AANZET[i.aanZet] || i.aanZet), ctx(i), tagTermijn(i), i.x.p)).join('') || '<p class="empty">Geen overschrijdingen.</p>'}
      ${acties.length ? `<h3 style="margin-top:14px">Mogelijke stappen</h3>${acties.map(a => rij(a.vanaf <= t ? 'nu' : 'vanaf ' + fd(a.vanaf), esc(a.tekst), ctx(a), '', a.x.p)).join('')}` : ''}</div>
    <div class="card"><h2>Klaar, niet verzonden <span class="n">${klaar.length}</span></h2>${klaar.map(d => rij(d.status, esc(d.titel), naam(procVan(d)) + ' · ' + esc(d.type || ''), '', procVan(d))).join('') || '<p class="empty">Geen concepten die klaarstaan.</p>'}</div>
    <div class="card"><h2>Openstaand <span class="n">${open.length}</span></h2>${open.map(o => rij(o.tot ? fd(o.tot) : 'geen datum', esc(o.inhoud), naam(procVan(o)) + ' · ' + (o.soort === 'bevestiging' ? 'gevraagde bevestiging' : 'toezegging'), o.tot && o.tot < t ? '<span class="tag t-red">verlopen</span>' : '', procVan(o))).join('') || '<p class="empty">Niets open.</p>'}</div>
    ${(() => { const ds = dwangsommen(); return ds.length ? `<div class="card"><h2>Dwangsommen <span class="n">${ds.length}</span></h2>${ds.map(x => rij(x.r.dwangsom.status === 'loopt' ? 'loopt' : x.r.dwangsom.betaling === 'opgevraagd' ? 'opgevraagd' : x.r.dwangsom.status === 'nog niet' ? 'straks' : 'op te vragen', esc(dwStatus(x.r.dwangsom)), naam(x.p) + (x.p.kenmerk ? ' · ' + esc(x.p.kenmerk) : ''), '', x.p)).join('')}</div>` : ''; })()}
  </div>
  ${!st.procedures.length ? '<div class="card" style="margin-top:20px;border-color:var(--teal)"><h2>Welkom</h2><p>Nog geen procedures. Lees eerst <a href="#hulp">Aan de slag</a> (vijf minuten), of begin direct met <b>Nieuwe procedure</b> rechtsboven.</p></div>' : ''}
  <p class="note">Hulpmiddel, geen juridisch advies. Controleer termijnen zelf aan de hand van de berekening bij de procedure.</p>`;
}

function procedures() {
  const f = (window._filter || ''), r = window._regime || '', sf = window._status || 'lopend', so = window._soort || '';
  const rows = alles().filter(x => {
    if (r && (x.v.regime || 'woo') !== r) return false;
    if (so && x.p.soort !== so) return false;
    if (sf !== 'alle' && lopend(x.p) !== (sf === 'lopend')) return false;
    const hooi = [titel(x.p), x.z.naam, onder(x.p), x.p.instantie, x.v.kenmerk, x.v.onderwerp].join(' ').toLowerCase();
    return !f || hooi.includes(f.toLowerCase());
  }).map(x => ({ p: x.p, z: x.z, r: x.r, nx: volgende(x.r) }))
    .sort((a, b) => ((a.nx && a.nx.einde) || '9') === ((b.nx && b.nx.einde) || '9') ? titel(a.p).localeCompare(titel(b.p)) : ((a.nx && a.nx.einde) || '9') < ((b.nx && b.nx.einde) || '9') ? -1 : 1);
  const opt = (v, l, nu) => `<option value="${v}"${nu === v ? ' selected' : ''}>${esc(l)}</option>`;
  $('#main').innerHTML = `<h1>Procedures <span class="n">${rows.length} van ${st.procedures.length}</span></h1>
  <div class="tools"><input id="zk" aria-label="Zoeken" placeholder="Zoek op naam, kenmerk of bestuursorgaan" value="${esc(f)}" style="flex:1 1 260px">
  <select id="sf" aria-label="Status">${opt('lopend', 'Lopend', sf)}${opt('afgerond', 'Afgerond (archief)', sf)}${opt('alle', 'Alles', sf)}</select>
  <select id="so" aria-label="Soort">${opt('', 'Alle soorten', so)}${Object.entries(PROC).map(([k, l]) => opt(k, l.replace(' (primaire fase)', ''), so)).join('')}</select>
  <select id="rg" aria-label="Regime">${opt('', 'Woo en AVG', r)}${opt('woo', 'Woo', r)}${opt('avg', 'AVG', r)}</select></div>
  <div class="card"><div class="scroll"><table class="stack"><thead><tr><th>Procedure</th><th>Stand</th><th>Volgende termijn</th><th>Aan zet</th></tr></thead><tbody>
  ${rows.map(o => `<tr class="click" data-proc="${esc(o.p.id)}"><td data-l="Procedure"><a href="#proc-${esc(o.p.id)}"><b>${esc(titel(o.p))}</b></a><br><span class="sub">${esc(onder(o.p))}${o.z.rol === 'gemachtigde' ? ' · gemachtigde' : ''}</span></td>
  <td data-l="Stand">${esc(o.r.fase)}${o.r.wacht && o.r.wacht.actief ? '<br><span class="tag t-blue">ik wacht</span>' : ''}</td>
  <td data-l="Termijn">${o.nx ? `${fd(o.nx.einde)} ${tagTermijn(o.nx)}<br><span class="sub">${esc(o.nx.label)}</span>` : '—'}</td><td data-l="Aan zet">${o.nx ? esc(AANZET[o.nx.aanZet] || o.nx.aanZet) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Geen procedures gevonden.</td></tr>'}
  </tbody></table></div></div>`;
  $('#zk').addEventListener('input', e => { window._filter = e.target.value; const pos = e.target.selectionStart; procedures(); const n = $('#zk'); n.focus(); n.setSelectionRange(pos, pos); });
  [['#rg', '_regime'], ['#sf', '_status'], ['#so', '_soort']].forEach(([s, k]) => $(s).addEventListener('change', e => { window[k] = e.target.value; procedures(); }));
}

function dossier(id) {
  const p = vind('procedures', id), x = p && alles().find(y => y.p.id === id);
  if (!x) { $('#main').innerHTML = '<p>Procedure niet gevonden.</p><p><a href="#procedures">Terug naar procedures</a></p>'; return; }
  const { v, z, r } = x, t = vandaag(), nx = volgende(r), mijn = hoortBij(id);
  const evs = (p.events || []).slice().sort((a, b) => (a.datum || '0') < (b.datum || '0') ? -1 : 1);
  const nieuwst = (a, b) => (b.datum || '') < (a.datum || '') ? -1 : 1;
  const docsAlle = st.documenten.filter(mijn).sort(nieuwst), analyses = docsAlle.filter(d => d.type === 'analyse'), docs = docsAlle.filter(d => d.type !== 'analyse');
  const cts = st.contacten.filter(mijn).sort(nieuwst), tzs = st.toezeggingen.filter(mijn).sort((a, b) => !!a.nagekomen - !!b.nagekomen);
  const ks = T.evrm(st.procedures.filter(q => q.verzoekId === p.verzoekId), t).filter(k => (k.rechterId || k.beginId) === id);
  const open = r.termijnen.filter(tm => !tm.voldaan && !tm.vervangen), klaar = r.termijnen.filter(tm => tm.voldaan || tm.vervangen);
  const tmRij = tm => `<div class="row"><span class="d">${fd(tm.einde)}${tm.geschat ? ' (geschat)' : ''}</span><span>${esc(tm.label)} · <span class="sub">${esc(AANZET[tm.aanZet] || tm.aanZet)}</span>${uitleg(tm)}</span>${tagTermijn(tm)}</div>`;
  const lijst = (items, f, leeg) => items.length ? items.map(f).join('') : `<p class="empty">${leeg}</p>`;
  const kop = (titelTekst, n, act) => `<div class="ph"><h2 style="margin:0">${titelTekst}${n == null ? '' : ` <span class="n">${n}</span>`}</h2>${act ? `<button class="btn sm" data-act="${act}" data-id="${esc(id)}" style="margin-left:auto" type="button">Toevoegen</button>` : ''}</div>`;
  const evRij = e => `<li><span class="d">${fd(e.datum)}</span><span>${esc((EV[e.soort] || {}).l || e.soort)}${e.uitkomst ? ' · <b>' + esc(e.uitkomst) + '</b>' : ''}${e.eind ? ' (eindbesluit)' : ''}${e.proceskosten ? ' · proceskosten € ' + esc(e.proceskosten) : ''}${e.dwangsom ? ' · dwangsom opgelegd' + (e.dwangsomMaxDagen ? ' (max. ' + esc(e.dwangsomMaxDagen) + ' dagen)' : '') : ''}${e.nieuwBesluitDatum ? ' · besluit ter uitvoering ' + fd(e.nieuwBesluitDatum) : ''}${e.betaalTot ? ' · betalen uiterlijk ' + fd(e.betaalTot) : ''}${e.wijze && e.soort === 'dwangsom_stuiting' ? ' · ' + esc(e.wijze) : ''}${e.omschrijving ? ' · ' + esc(e.omschrijving) : ''}${e.label ? ' · ' + esc(e.label) : ''}${e.geschat ? ' · geschat' : ''}${e.ontvangen ? ' · ontvangen ' + fd(e.ontvangen) : ''}${e.einde ? ' · einde ' + fd(e.einde) : ''}${e.termijnTot ? ' · termijn tot ' + fd(e.termijnTot) : ''}${e.tot ? ' · tot ' + fd(e.tot) : ''}${e.tijd ? ' · ' + esc(e.tijd) : ''}${e.locatie ? ' · ' + esc(e.locatie) : ''}${e.rechters ? ' · rechter(s): ' + esc(e.rechters) : ''}</span><span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${(e.soort === 'besluit' || e.soort === 'uitspraak') ? `${(VOLGT[p.soort] || {})[e.soort] && !e.afgezien && !st.procedures.some(q => q.vorigeId === p.id && (q.besluitEventId === e.id || q.besluitDatum === e.datum)) ? `<button class="btn sm" data-act="vervolg" data-id="${esc(id)}" data-ev="${esc(e.id)}" type="button">Start ${esc(PROC[VOLGT[p.soort][e.soort]].toLowerCase())}</button>` : ''}<button class="btn sm lt" data-act="claude" data-k="${esc(id + '|' + e.id)}" type="button">${(vragen[id + '|' + e.id] = claudeVraag(p, e, r), 'Analyse en concept door Claude')}</button>` : ''}${e.soort === 'zitting' && e.rechters ? `<button class="btn sm lt" data-act="claude" data-k="${esc('nf|' + e.id)}" type="button">${(vragen['nf|' + e.id] = nevenVraag(p, e), 'Nevenfuncties checken door Claude')}</button>` : ''}<button class="btn sm lt" data-act="ev-edit" data-id="${esc(id)}" data-ev="${esc(e.id)}" type="button">Wijzig</button></span></li>`;
  laatsteNodig = nodig(id);
  $('#main').innerHTML = `<p><a href="#procedures">← Procedures</a></p>
  <h1 style="margin-bottom:.2em">${esc(titel(p))}</h1>
  <p class="sub" style="margin:0 0 12px">${esc([REGIME[v.regime] || 'Woo', onder(p), p.instantie && p.instantie !== v.orgaan ? p.instantie : '', p.mailadres ? 'mail via ' + p.mailadres : '', z.rol === 'gemachtigde' ? 'gemachtigde' + (z.opdrachtgever ? ' voor ' + z.opdrachtgever : '') : ''].filter(Boolean).join(' · '))}</p>
  <div class="ph"><span class="tag">${esc(r.fase)}</span>${lopend(p) ? '' : '<span class="tag">archief</span>'}${r.wacht && r.wacht.actief ? `<span class="tag t-blue" title="${esc(r.wacht.reden)}">ik wacht tot ${esc(fd(r.wacht.tot))}</span>` : ''}
    <button class="btn sm" data-act="ev" data-id="${esc(id)}" type="button">Gebeurtenis</button><button class="btn sm lt" data-act="proc-edit" data-id="${esc(id)}" type="button">Wijzig</button></div>
  <details style="margin:0 0 16px"><summary>Meer</summary><div class="ph" style="margin-top:8px"><button class="btn sm lt" data-act="proc-new" type="button">Vervolgprocedure</button><button class="btn sm lt" data-act="verz-edit" type="button">Verzoekgegevens</button>${p.soort === 'primair' ? '<button class="btn sm lt" data-act="doorzend" type="button">Doorgezonden</button>' : ''}<button class="btn sm lt" data-act="achtergrond" type="button">Achtergrond wijzigen</button><button class="btn sm lt" data-act="xpost" type="button">X-post door Claude</button></div></details>
  <div class="card">${kop(nx ? `Volgende: ${esc(nx.label.charAt(0).toLowerCase() + nx.label.slice(1))}` : 'Geen open termijn')}
    ${open.map(tmRij).join('')}
    ${r.acties.map(a => `<div class="sig"><b>${a.vanaf <= t ? 'Nu' : 'Vanaf ' + fd(a.vanaf)}:</b> ${esc(a.tekst)}</div>`).join('')}
    ${r.signalen.map(s => `<div class="sig${s.niveau === 'let op' ? ' warn' : ''}">${esc(s.tekst)}</div>`).join('')}
    ${r.dwangsom ? `<div class="sig${r.dwangsom.status === 'loopt' ? ' warn' : ''}"><b>Dwangsom (${esc(r.dwangsom.soort)}, ${esc(r.dwangsom.grondslag)}):</b> ${esc(dwStatus(r.dwangsom))}</div>` : ''}
    ${ks.map(k => evrmAdvies(k, t)).filter(Boolean).map(s => `<div class="sig warn">${esc(s)}</div>`).join('')}
    ${klaar.length || ks.length ? `<details style="margin-top:8px"><summary>Eerdere termijnen${ks.length ? ' en redelijke termijn' : ''} (${klaar.length + ks.length})</summary>${klaar.map(tmRij).join('')}${evrmHtml(ks)}</details>` : ''}
    ${p.notitie ? `<p style="margin:12px 0 0"><b>Opmerking:</b> ${esc(p.notitie)}</p>` : ''}</div>
  ${laatsteNodig.length ? `<div class="card" style="margin-top:16px;border-color:var(--yel)"><h2>Nodig van jou <span class="n">${laatsteNodig.length}</span></h2>${nodigHtml(laatsteNodig, false)}</div>` : ''}
  <div class="card" style="margin-top:16px">${kop('Verloop', evs.length, 'ev')}<ul class="tl">${evs.map(evRij).join('') || '<li><span class="empty" style="grid-column:1/-1">Nog geen gebeurtenissen.</span></li>'}</ul></div>
  <div class="cols" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))">
    <div class="card">${kop('Stukken', docs.length, 'doc-new')}
      ${lijst(docs, d => `<div class="row click" data-act="doc-edit" data-id="${esc(d.id)}"><span class="d">${fd(d.datum)}</span><span>${esc(d.titel)}<br><span class="sub">${esc(d.type || '')} · ${d.richting === 'in' ? 'inkomend' : 'uitgaand'}${d.locatie ? ' · ' + esc(d.locatie) : ''}</span></span><span class="tag${d.status === 'concept' || d.status === 'definitief' ? ' t-yel' : ''}">${esc(d.status || '')}</span></div>`, 'Nog geen stukken.')}</div>
    <div class="card">${kop('Contactmomenten', cts.length, 'ct-new')}
      ${lijst(cts, c => `<div class="row click" data-act="ct-edit" data-id="${esc(c.id)}"><span class="d">${fd(c.datum)}</span><span>${esc(c.kanaal || '')}${c.persoon ? ' · ' + esc(c.persoon) : ''}<br><span class="sub">${esc(c.samenvatting || '')}</span></span><span></span></div>`, 'Nog geen contactmomenten.')}</div>
    <div class="card">${kop('Toezeggingen', tzs.length, 'tz-new')}
      ${lijst(tzs, o => `<div class="row click" data-act="tz-edit" data-id="${esc(o.id)}"><span class="d">${o.tot ? fd(o.tot) : '—'}</span><span>${esc(o.inhoud)}<br><span class="sub">${o.soort === 'bevestiging' ? 'gevraagde bevestiging' : 'toezegging'}</span></span>${o.nagekomen ? '<span class="tag">nagekomen</span>' : (o.tot && o.tot < t ? '<span class="tag t-red">verlopen</span>' : '<span class="tag t-yel">open</span>')}</div>`, 'Niets vastgelegd.')}</div>
    <div class="card">${kop('Analyses', analyses.length, 'an-new')}
      ${lijst(analyses, d => `<div class="row"><span class="d">${fd(d.datum)}</span><span><b>${esc(d.titel)}</b>${d.notitie ? `<br><span class="sub">${esc(d.notitie)}</span>` : ''}${d.locatie ? `<br>${/^https?:/.test(d.locatie) ? `<a href="${esc(d.locatie)}" target="_blank" rel="noopener">Openen</a>` : `<span class="sub">${esc(d.locatie)}</span>`}` : ''}</span><button class="btn sm lt" data-act="an-edit" data-id="${esc(d.id)}" type="button">Wijzig</button></div>`, 'Nog geen analyses.')}</div>
  </div>
  <div class="card" style="margin-top:16px"><h2>Achtergrond</h2>
    ${[v.onderwerp, z.onderwerp !== v.onderwerp ? z.onderwerp : '', v.doorgezondenVan ? `Doorgezonden door ${(vind('verzoeken', v.doorgezondenVan) || {}).orgaan || 'een ander bestuursorgaan'}${v.deel ? ' (' + v.deel + ')' : ''}.` : '', z.notitie].filter(Boolean).map(s => `<p class="sub" style="margin:0 0 6px">${esc(s)}</p>`).join('')}
    ${orgHint(v.orgaan, v.regime === 'avg' ? ['avg', 'bezwaar', 'post'] : ['woo', 'bezwaar', 'post'])}${p.instantie && p.instantie !== v.orgaan ? orgHint(p.instantie, ['post', 'loket']) : ''}</div>`;
  window._proc = id;
}

function kalender() {
  const rs = alles().filter(x => actief(x.p.zaakId)), items = [];
  rs.forEach(x => {
    x.r.termijnen.filter(tm => !tm.voldaan && tm.einde && !tm.vervangen && !tm.aangehouden).forEach(tm => items.push({ d: tm.einde, t: tm.label, sub: titel(x.p), aan: tm.aanZet, tm, p: x.p.id }));
    (x.p.events || []).filter(e => (e.soort === 'zitting' || e.soort === 'hoorzitting') && e.datum >= vandaag()).forEach(e => items.push({ d: e.datum, t: (e.soort === 'zitting' ? 'Zitting' : 'Hoorzitting') + (e.tijd ? ' ' + e.tijd : ''), sub: titel(x.p), aan: 'rechter', p: x.p.id }));
  });
  items.sort((a, b) => a.d < b.d ? -1 : 1);
  const week = d => { const dt = new Date(d + 'T12:00:00'); const m = new Date(dt); m.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); return m.toISOString().slice(0, 10); };
  const groepen = {}; items.forEach(i => (groepen[week(i.d)] = groepen[week(i.d)] || []).push(i));
  $('#main').innerHTML = `<h1>Kalender</h1>${Object.keys(groepen).map(w => `<div class="card" style="margin-bottom:14px"><h2>Week van ${fd(w)}</h2>${groepen[w].map(i => `<div class="row click" data-proc="${esc(i.p)}"><span class="d">${T.dag(i.d)} ${fd(i.d)}</span><span>${esc(i.t)} · <span class="sub">${esc(AANZET[i.aan] || i.aan)}</span><br><span class="sub">${esc(i.sub || '')}</span></span>${i.tm ? tagTermijn(i.tm) : '<span class="tag t-blue">zitting</span>'}</div>`).join('')}</div>`).join('') || '<p class="empty">Geen openstaande termijnen.</p>'}`;
}

function adresboek() {
  const orgs = st.orgs.slice().sort((a, b) => (a.naam || '') < (b.naam || '') ? -1 : 1);
  const ps = st.personen.slice().sort((a, b) => (a.naam || '') < (b.naam || '') ? -1 : 1);
  $('#main').innerHTML = `<h1>Adresboek</h1>
  <div class="cols">
  <div class="card"><div class="ph"><h2 style="margin:0">Organisaties <span class="n">je eigen lijst</span></h2>${kanBeheren ? '<button class="btn sm" data-act="org-new" style="margin-left:auto" type="button">Toevoegen</button>' : ''}</div>
    ${orgs.map(o => `<div class="row${kanBeheren ? ' click' : ''}" ${kanBeheren ? `data-act="org-edit" data-id="${esc(o.id)}"` : ''}><span></span><span><b>${esc(o.naam)}</b><br><span class="sub">${o.volledigeNaam ? esc(o.volledigeNaam) + '<br>' : ''}${orgRegels(o).join('<br>')}${o.opmerking ? '<br><i>' + esc(o.opmerking) + '</i>' : ''}${o.bron ? `<br>Bron: ${esc(o.bron)}${o.gecontroleerd ? ', gecontroleerd ' + fd(o.gecontroleerd) : ''}` : ''}</span></span><span></span></div>`).join('') || '<p class="empty">Nog geen organisaties.</p>'}</div>
  <div class="card"><div class="ph"><h2 style="margin:0">Personen <span class="n">privé</span></h2><button class="btn sm" data-act="ps-new" style="margin-left:auto" type="button">Toevoegen</button></div>
    ${ps.map(p => `<div class="row click" data-act="ps-edit" data-id="${esc(p.id)}"><span></span><span><b>${esc(p.naam)}</b>${p.functie ? ' · ' + esc(p.functie) : ''}<br><span class="sub">${esc(p.organisatie || '')}${p.email ? ' · ' + esc(p.email) : ''}${p.telefoon ? ' · ' + esc(p.telefoon) : ''}${p.geldigTot ? ' · tot ' + fd(p.geldigTot) : ''}${p.notitie ? '<br>' + esc(p.notitie) : ''}</span></span><span></span></div>`).join('') || '<p class="empty">Nog geen personen.</p>'}</div>
  </div>`;
}

function hulp() {
  const tabel = (rijen) => `<div class="scroll"><table class="stack"><thead><tr><th>${rijen[0][0]}</th><th>${rijen[0][1]}</th></tr></thead><tbody>${rijen.slice(1).map(([k, v]) => `<tr><td data-l="${rijen[0][0]}"><b>${k}</b></td><td data-l="${rijen[0][1]}">${v}</td></tr>`).join('')}</tbody></table></div>`;
  $('#main').innerHTML = `<div style="max-width:820px">
  <h1>Aan de slag</h1>
  <p>Het Woo-zaaksysteem houdt je Woo- en AVG-verzoeken bij: waar elke procedure staat, welke termijn loopt en wie aan zet is. Jij legt vast wat er gebeurt; het systeem rekent de termijnen uit en waarschuwt je.</p>
  <div class="card" style="margin:18px 0"><h2>Voordat je begint</h2>
  <ul><li><b>Alles staat in deze browser.</b> Je invoer wordt niet verstuurd en niemand anders kan erbij. Op een ander apparaat of in een andere browser zie je dus niets.</li>
  <li><b>Maak een back-up.</b> Wis je de browsergegevens, dan ben je alles kwijt. Sla daarom geregeld een back-up op met de knop bovenaan. Dat bestand is niet versleuteld.</li>
  <li><b>Gedeelde computer?</b> Gebruik het daar niet: wie dezelfde browser opent, ziet je zaken.</li>
  <li><b>Hulpmiddel, geen juridisch advies.</b> Controleer belangrijke termijnen altijd zelf aan de hand van de berekening.</li></ul></div>
  <div class="card" style="margin:18px 0"><h2>In vijf stappen</h2><ol>
  <li><b>Vul je profiel in</b> via <a href="#profiel">Profiel</a>.</li>
  <li><b>Maak een procedure aan</b> met <b>Nieuwe procedure</b> rechtsboven: naam, Woo of AVG, bestuursorgaan, kenmerk en de <b>datum van ontvangst</b>. Dan start de beslistermijn.</li>
  <li><b>Elke procedure staat los.</b> Een verzoek, een bezwaar en een beroep hebben elk een eigen pagina, met eigen termijnen, stukken, contactmomenten en toezeggingen.</li>
  <li><b>Leg vast wat er gebeurt</b> met <b>Gebeurtenis</b>: verdaging, opschorting, besluit, ingebrekestelling, zitting, uitspraak. De termijnen werken direct bij.</li>
  <li><b>Kijk dagelijks op het startscherm</b>: wat jij moet doen in de komende vier weken, waar de andere partij te laat is, welke concepten klaarliggen en wat er nodig is.</li></ol>
  <p class="sub">Lopende zaak? Begin bij de laatste gebeurtenis die de termijn bepaalt. Oudere stappen kun je later aanvullen.</p></div>
  <div class="card" style="margin:18px 0"><h2>Termijnen lezen</h2>
  ${tabel([['Label', 'Betekenis'], ['<span class="tag t-teal">nog 12 d</span>', 'loopt, meer dan 3 dagen over'], ['<span class="tag t-yel">nog 2 d</span>', 'loopt af binnen 3 dagen'], ['<span class="tag t-red">5 d te laat</span>', 'verstreken; bij een bestuursorgaan kun je in actie komen'], ['<span class="tag t-blue">opgeschort</span>', 'de termijn ligt stil, bijvoorbeeld voor een zienswijze'], ['<span class="tag">afgehandeld</span>', 'de stap is gezet of de procedure is afgerond']])}
  <p>Klik onder een termijn op <b>Berekening</b> voor elke rekenstap met het wetsartikel. "(geschat)" betekent dat de termijn op een onbevestigde datum rust: wacht dan met een ingebrekestelling. Bij bezwaar, beroep en hoger beroep bewaakt het systeem ook de redelijke termijn (art. 6 EVRM).</p></div>
  <div class="card" style="margin:18px 0"><h2>Samenwerken met Claude (optioneel)</h2><ul>
  <li><b>Analyse en concept door Claude</b>, bij elk besluit en elke uitspraak: kopieert een vraag met procedure, uitkomst en termijn. Plak hem zelf in een chat, met het stuk erbij. Er gaat niets vanzelf naar Claude.</li>
  <li><b>De uitkomst leg je zelf vast</b> bij Stukken of Analyses. Deze versie heeft geen koppeling.</li>
  <li><b>Let op wat je plakt.</b> De vraag bevat gegevens uit je zaak.</li>
  <li><b>Start bezwaar / beroep / hoger beroep</b>: maakt een nieuwe, losse procedure aan. Een beroep niet tijdig of ander vervolg start je met <b>Vervolgprocedure</b>.</li></ul></div>
  <div class="card" style="margin:18px 0"><h2>Veelvoorkomende situaties</h2>
  ${tabel([['Situatie', 'Wat je doet'], ['Verdaging', 'Gebeurtenis <b>Verdaging</b> met de datum van de brief. Te laat verdaagd? Dan telt hij niet en waarschuwt het systeem.'], ['Zienswijze derden', 'Gebeurtenis <b>Opschorting</b>, reden zienswijze, met de gestelde termijn. Vul het einde in bij de afmelding; blijft die uit, dan volgt een melding. Te laat opgeschort? Dan telt zij niet en waarschuwt het systeem.'], ['Besluit in delen', 'Elk deelbesluit apart vastleggen; elk deel krijgt een eigen bezwaartermijn. Vink bij het laatste deel <b>Eindbesluit</b> aan.'], ['Doorgezonden', '<b>Meer</b> → <b>Doorgezonden</b>: maakt een losse procedure bij het andere bestuursorgaan.'], ['Termijn verstreken', 'Het systeem toont <b>Ingebrekestelling mogelijk</b>. Niet op of vóór de laatste dag versturen: dan telt hij niet.'], ['Geen rechtsmiddel', 'Vink <b>Afgezien</b> of <b>Berusten</b> aan bij het besluit of de uitspraak.'], ['Bewust nog geen stap', 'Bij <b>Wijzig</b> van de procedure: vul <b>Bewust wachten tot en met</b> in, met een reden. Tot die datum verdwijnen de mogelijke stappen en telt de overschrijding niet als "zij te laat". Op de datum krijg je een herinnering om de volgende stap te kiezen.'], ['Procedure klaar', '<b>Wijzig</b> → <b>Procedure afgerond</b>. De procedure staat daarna onder <b>Afgerond</b>. Is er een eindbesluit en loopt er geen termijn meer, dan gebeurt dat vanzelf.'], ['Nog niet ingedeeld', 'Weet het systeem niet bij welke procedure iets hoort, dan vraagt het startscherm dat. Kies <b>Indelen</b>.']])}</div>
  <div class="card" style="margin:18px 0"><h2>Goed om te weten</h2><ul>
  <li><b>Dwangsom.</b> Bij een Woo-verzoek geen bestuurlijke dwangsom (art. 8.2 Woo); alleen de rechter kan er een opleggen. Bij een AVG-verzoek aan een bestuursorgaan wel. Het systeem toont geen bedragen, wel de looptijd: wanneer de dwangsom gaat lopen, hoeveel dagen nog tot het maximum en wanneer hij stopt. Leg bij de uitspraak het maximum aantal dagen vast en later de datum van het besluit ter uitvoering. Daarna volgt de actie <b>opvragen</b>, met bewaking van de betaling. Let op de verjaring: elke verbeurde dag verjaart zes maanden later (art. 611g Rv). Een gewone brief stuit die verjaring mogelijk niet; zekerheid geeft betekening door een deurwaarder of een schriftelijke erkenning van het bestuursorgaan.</li>
  <li><b>Verzenddatum telt.</b> Bezwaar- en beroepstermijnen lopen vanaf de verzenddatum van het besluit. Leg ook de ontvangst vast.</li>
  <li><b>Per post.</b> Op tijd als het stuk vóór het einde van de termijn op de post is gedaan en uiterlijk een week later binnenkomt.</li>
  <li><b>Concept is geen stap.</b> Pas een verzonden stuk en de bijbehorende gebeurtenis tellen mee voor de termijnen.</li>
  <li><b>Pagina ververst niet?</b> Ctrl+F5 (Mac: Cmd+Shift+R) of een nieuw tabblad.</li></ul></div></div>`;
}
function profiel() {
  const p = st.profiel || {};
  $('#main').innerHTML = `<h1>Profiel</h1><div class="card" style="max-width:640px"><p class="sub">Je eigen gegevens als verzoeker. Ze staan alleen in deze browser.</p>
  ${[['naam', 'Naam'], ['adres', 'Adres'], ['email', 'E-mail voor correspondentie'], ['andereEmail', 'Andere mailadressen die je in procedures gebruikt (komma-gescheiden)'], ['telefoon', 'Telefoon']].map(([k, l]) => `<div class="f"><label for="pf-${k}">${l}</label><input id="pf-${k}" value="${esc(p[k] || '')}"></div>`).join('')}
  <div class="acts"><button class="btn" id="pf-save" type="button">Opslaan</button></div><p class="sub" id="pf-msg"></p></div>
  ${(p.negeer || []).length ? `<div class="card" style="max-width:640px;margin-top:20px"><h2>Genegeerde vragen <span class="n">${p.negeer.length}</span></h2>${p.negeer.map(k => `<div class="row"><span></span><span>${esc(vind('procedures', k.split('|')[0]) ? titel(vind('procedures', k.split('|')[0])) : (vind('zaken', k.split('|')[0]) || {}).naam || 'procedure')}: ${esc(k.split('|').slice(1).join('|'))}</span><span></span></div>`).join('')}<div class="acts"><button class="btn lt" data-act="negeer-herstel" type="button">Alles weer vragen</button></div></div>` : ''}`;
  $('#pf-save').addEventListener('click', async () => {
    let o = {}; ['naam', 'adres', 'email', 'andereEmail', 'telefoon'].forEach(k => o[k] = $('#pf-' + k).value.trim());
    o = Object.assign({}, st.profiel, o); try { await db.doc('data/users/' + me + '/profiel').set(o); st.profiel = o; $('#pf-msg').textContent = 'Opgeslagen.'; } catch (e) { $('#pf-msg').textContent = 'Opslaan mislukt: ' + (e.message || e); }
  });
}

// Mailadressen uit het eigen profiel (geen vaste adressen in de code).
function mijnAdressen(huidig) {
  const p = st.profiel || {};
  const l = [p.email].concat(String(p.andereEmail || '').split(',')).concat(huidig ? [huidig] : []).map(s => (s || '').trim()).filter(Boolean);
  return [...new Set(l)];
}

// ---------- formulieren ----------
function formulier(titel, velden, waarden, opslaan, verwijder) {
  waarden = waarden || {};
  const veld = f => {
    const v = waarden[f.k], id = 'fv-' + f.k;
    if (f.t === 'check') return `<div class="f ck"><input type="checkbox" id="${id}"${v ? ' checked' : ''}><label for="${id}">${esc(f.l)}</label></div>`;
    if (f.t === 'select') return `<div class="f"><label for="${id}">${esc(f.l)}</label><select id="${id}">${f.o.map(([k, l]) => `<option value="${esc(k)}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
    if (f.t === 'textarea') return `<div class="f"><label for="${id}">${esc(f.l)}</label><textarea id="${id}">${esc(v || '')}</textarea></div>`;
    return `<div class="f"><label for="${id}">${esc(f.l)}${f.req ? ' *' : ''}</label><input id="${id}" type="${f.t || 'text'}" value="${esc(v || '')}"${f.list ? ` list="${f.list}"` : ''}></div>`;
  };
  $('#dlg').innerHTML = `<h2>${esc(titel)}</h2><form id="frm">${velden.map(veld).join('')}
    <datalist id="dl-org">${st.orgs.map(o => `<option value="${esc(o.naam)}">`).join('')}</datalist>
    <datalist id="dl-rechters">${[...new Set(st.procedures.flatMap(p => (p.events || []).filter(e => e.rechters).flatMap(e => e.rechters.split(',').map(s => s.trim()))))].filter(Boolean).sort().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <p class="sub" id="fmsg"></p><div class="acts">${verwijder ? '<button class="btn rd" id="fdel" type="button">Verwijderen</button>' : ''}<button class="btn lt" id="fcan" type="button">Annuleren</button><button class="btn" type="submit">Opslaan</button></div></form>`;
  $('#ov').classList.add('on');
  const eerste = $('#dlg input,#dlg select'); if (eerste) eerste.focus();
  $('#fcan').addEventListener('click', sluit);
  if (verwijder) $('#fdel').addEventListener('click', async () => { if ($('#fdel').dataset.zeker) { await verwijder(); sluit(); } else { $('#fdel').dataset.zeker = 1; $('#fdel').textContent = 'Zeker weten?'; } });
  $('#frm').addEventListener('submit', async e => {
    e.preventDefault();
    const o = {};
    for (const f of velden) {
      const el = $('#fv-' + f.k);
      const v = f.t === 'check' ? el.checked : el.value.trim();
      if (f.req && !v) { $('#fmsg').textContent = `Vul "${f.l}" in.`; el.focus(); return; }
      if (v !== '' && v !== false) o[f.k] = v; else if (f.t === 'check') o[f.k] = false;
    }
    try { await opslaan(o); sluit(); } catch (err) { $('#fmsg').textContent = 'Opslaan mislukt: ' + (err.message || err); }
  });
}
function sluit() { $('#ov').classList.remove('on'); $('#dlg').innerHTML = ''; render(); }

const ZAAKV = z => [{ k: 'naam', l: 'Korte naam van het onderwerp', req: true }, { k: 'onderwerp', l: 'Omschrijving' }, { k: 'rol', l: 'Mijn rol', t: 'select', o: [['verzoeker', 'Verzoeker'], ['gemachtigde', 'Gemachtigde']] }, { k: 'opdrachtgever', l: 'Opdrachtgever (bij gemachtigde)' }, { k: 'nietPubliceren', l: 'Niet publiceren (alleen procesargument)', t: 'check' }, { k: 'notitie', l: 'Notitie', t: 'textarea' }].concat(z.status === 'afgesloten' ? [{ k: 'status', l: 'Status', t: 'select', o: [['afgesloten', 'Afgesloten (archief)'], ['lopend', 'Lopend']] }] : []);
const VERZV = [{ k: 'regime', l: 'Regime', t: 'select', o: [['woo', 'Woo'], ['avg', 'AVG (bestuursorgaan)']] }, { k: 'orgaan', l: 'Bestuursorgaan', req: true, list: 'dl-org' }, { k: 'kenmerk', l: 'Kenmerk' }, { k: 'onderwerp', l: 'Onderwerp' }];
const procV = p => [{ k: 'titel', l: 'Naam van de procedure (leeg = automatisch)' }, { k: 'soort', l: 'Soort', t: 'select', o: Object.entries(PROC) }, { k: 'instantie', l: 'Instantie (bestuursorgaan, rechtbank, Raad van State)', list: 'dl-org' }, { k: 'kenmerk', l: 'Kenmerk' }, { k: 'mailadres', l: 'Mijn mailadres in deze procedure (adressen uit je Profiel)', t: 'select', o: [['', '—']].concat(mijnAdressen(p.mailadres).map(a => [a, a])) },
  { k: 'besluitDatum', l: 'Verzenddatum bestreden besluit of uitspraak (bij bezwaar, beroep, hoger beroep)', t: 'date' }, { k: 'adviescommissie', l: 'Bezwaar met adviescommissie (12 weken)', t: 'check' }, { k: 'notitie', l: 'Opmerkingen', t: 'textarea' }, { k: 'wachtTot', l: 'Bewust wachten met eigen stappen tot en met', t: 'date' }, { k: 'wachtReden', l: 'Reden om te wachten' }, { k: 'evrmVerzocht', l: 'Verzoek om schadevergoeding redelijke termijn (art. 6 EVRM) gedaan', t: 'check' }, { k: 'afgerond', l: 'Procedure afgerond', t: 'check' },
  { k: 'vorigeId', l: 'Volgt op (alleen voor de termijnberekening)', t: 'select', o: [['', '—']].concat(st.procedures.filter(q => q.verzoekId === p.verzoekId && q.id !== p.id).map(q => [q.id, titel(q)])) }];

function nieuweProcedure() {
  formulier('Nieuwe procedure', [{ k: 'titel', l: 'Naam', req: true }, { k: 'soort', l: 'Soort', t: 'select', o: Object.entries(PROC) }].concat(VERZV, [{ k: 'ontvangen', l: 'Verzoek ontvangen door bestuursorgaan op', t: 'date' }, { k: 'besluitDatum', l: 'Verzenddatum bestreden besluit of uitspraak (bij bezwaar, beroep, hoger beroep)', t: 'date' }, { k: 'rol', l: 'Mijn rol', t: 'select', o: [['verzoeker', 'Verzoeker'], ['gemachtigde', 'Gemachtigde']] }, { k: 'opdrachtgever', l: 'Opdrachtgever (bij gemachtigde)' }]), { soort: 'primair', regime: 'woo', rol: 'verzoeker' }, async o => {
    const z = await bewaar('zaken', { naam: o.titel, status: 'lopend', rol: o.rol, ...(o.opdrachtgever ? { opdrachtgever: o.opdrachtgever } : {}) });
    const pr = o.soort === 'primair', v = await bewaar('verzoeken', { zaakId: z.id, regime: o.regime, orgaan: o.orgaan, onderwerp: o.onderwerp, kenmerk: pr ? o.kenmerk : undefined });
    const p = await bewaar('procedures', { zaakId: z.id, verzoekId: v.id, titel: o.titel, soort: o.soort, instantie: pr || o.soort === 'bezwaar' ? o.orgaan : undefined, kenmerk: o.kenmerk, besluitDatum: o.besluitDatum, events: pr && o.ontvangen ? [{ id: nid(), soort: 'ontvangst', datum: o.ontvangen }] : [] });
    location.hash = 'proc-' + p.id;
  });
}
function doorgezonden(p) {
  const v = vind('verzoeken', p.verzoekId) || {};
  formulier('Doorgezonden naar ander bestuursorgaan', VERZV.concat([{ k: 'ontvangen', l: 'Doorgezonden op (ontvangst geschat)', t: 'date' }, { k: 'deel', l: 'Welk deel is doorgezonden' }]), { regime: v.regime || 'woo', onderwerp: v.onderwerp }, async o => {
    const ontv = o.ontvangen; delete o.ontvangen;
    const nv = await bewaar('verzoeken', Object.assign(o, { zaakId: p.zaakId, doorgezondenVan: v.id }));
    const np = await bewaar('procedures', { zaakId: p.zaakId, verzoekId: nv.id, soort: 'primair', titel: `${(vind('zaken', p.zaakId) || {}).naam} (${o.orgaan})`, instantie: o.orgaan, kenmerk: o.kenmerk, events: ontv ? [{ id: nid(), soort: 'ontvangst', datum: ontv, geschat: true }] : [] });
    location.hash = 'proc-' + np.id;
  });
}
// Verwijdert één procedure met alles wat alleen daarbij hoort. Andere procedures blijven ongemoeid.
async function wisProcedure(p) {
  const rest = st.procedures.filter(q => q.id !== p.id), laatsteV = !rest.some(q => q.verzoekId === p.verzoekId), laatsteZ = !rest.some(q => q.zaakId === p.zaakId);
  for (const l of ['documenten', 'contacten', 'toezeggingen']) for (const o of st[l].filter(o => o.zaakId === p.zaakId && (laatsteZ || (o.procedureId === p.id && !(o.ookBij || []).length)))) await wis(l, o.id);
  await wis('procedures', p.id);
  if (laatsteV) await wis('verzoeken', p.verzoekId);
  if (laatsteZ) { for (const r of st.relaties.filter(r => r.a === p.zaakId || r.b === p.zaakId)) await wis('relaties', r.id); await wis('zaken', p.zaakId); }
  location.hash = 'procedures';
}

// ---------- klikken ----------
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  const zr = e.target.closest('[data-proc]');
  if (!a && zr && !e.target.closest('a,button')) { location.hash = 'proc-' + zr.dataset.proc; return; }
  if (!a) return;
  const act = a.dataset.act, id = a.dataset.id, hier = vind('procedures', window._proc) || {}, zid = hier.zaakId, bij = { zaakId: zid, procedureId: hier.id };
  const P = () => vind('procedures', id);
  const acties = {
    'achtergrond': () => { const z = vind('zaken', zid); formulier('Achtergrond wijzigen', ZAAKV(z), z, o => bewaar('zaken', Object.assign(z, o))); },
    'verz-edit': () => { const v = vind('verzoeken', hier.verzoekId); formulier('Verzoekgegevens wijzigen', VERZV, v, o => bewaar('verzoeken', Object.assign(v, o))); },
    'doorzend': () => doorgezonden(hier),
    'indelen': () => { const o0 = vind(a.dataset.l, id); formulier('Indelen bij een procedure', [{ k: 'procedureId', l: 'Procedure', t: 'select', o: procKeuze(o0.zaakId) }], {}, o => o.procedureId && bewaar(a.dataset.l, Object.assign(o0, o))); },
    'proc-new': () => { const p = { verzoekId: hier.verzoekId, zaakId: zid }; formulier('Vervolgprocedure', procV(p), { soort: 'beroep_nt', vorigeId: hier.id }, async o => { Object.assign(p, o, { events: [] }); if (o.soort === 'beroep_nt') { const vo = vind('procedures', o.vorigeId); if (vo && vo.soort === 'bezwaar') p.bezwaarId = vo.id; } await bewaar('procedures', p); location.hash = 'proc-' + p.id; }); },
    'proc-edit': () => { const p = P(); formulier('Procedure wijzigen', procV(p), p, o => { Object.assign(p, o); if (p.soort === 'beroep_nt') { const vo = vind('procedures', p.vorigeId); p.bezwaarId = vo && vo.soort === 'bezwaar' ? vo.id : undefined; } return bewaar('procedures', p); }, () => wisProcedure(p)); },
    'ev': () => { const p = P(); const soorten = EVP[p.soort] || ['termijn']; formulier('Gebeurtenis toevoegen', [{ k: 'soort', l: 'Soort gebeurtenis', t: 'select', o: soorten.map(s => [s, EV[s].l]) }], {}, async o => { setTimeout(() => evForm(p, { soort: o.soort }), 0); }); },
    'ev-edit': () => { const p = P(); evForm(p, (p.events || []).find(x => x.id === a.dataset.ev)); },
    'doc-new': () => docForm({ ...bij, richting: 'uit', status: 'concept', datum: vandaag() }),
    'doc-edit': () => docForm(vind('documenten', id)),
    'an-new': () => anForm({ ...bij, type: 'analyse', datum: vandaag() }),
    'an-edit': () => anForm(vind('documenten', id)),
    'ct-new': () => ctForm({ ...bij, datum: vandaag(), kanaal: 'mail' }),
    'ct-edit': () => ctForm(vind('contacten', id)),
    'tz-new': () => tzForm({ ...bij, soort: 'toezegging', datum: vandaag() }),
    'tz-edit': () => tzForm(vind('toezeggingen', id)),
    'vervolg': () => { const p = P(), e = (p.events || []).find(x => x.id === a.dataset.ev), soort = VOLGT[p.soort][e.soort];
      const inst = soort === 'bezwaar' ? p.instantie : soort === 'hoger_beroep' ? 'Raad van State' : soort === 'beroep_nt' ? p.instantie : '';
      const np = { zaakId: p.zaakId, verzoekId: p.verzoekId, vorigeId: p.id };
      formulier('Start ' + PROC[soort].toLowerCase(), procV(np), { soort, instantie: inst, besluitDatum: soort === 'beroep_nt' ? '' : e.datum, vorigeId: p.id }, o => { Object.assign(np, o, { events: [], besluitEventId: e.id }); if (o.soort === 'beroep_nt' && p.soort === 'bezwaar') np.bezwaarId = p.id; return bewaar('procedures', np).then(() => { location.hash = 'proc-' + np.id; }); }); },
    'claude': () => { const tekst = vragen[a.dataset.k]; if (!tekst) return;
      (navigator.clipboard ? navigator.clipboard.writeText(tekst) : Promise.reject()).then(() => { a.textContent = 'Gekopieerd: plak in de chat met het stuk erbij'; }, () => { a.textContent = 'Kopiëren lukt niet'; a.title = tekst; }); },
    'xpost': () => {
      if ((vind('zaken', zid) || {}).nietPubliceren) { formulier('Niet publiceren', [{ k: 'ok', l: 'Deze procedure staat op "niet publiceren". Toch een X-post laten maken?', t: 'check', req: true }], {}, () => setTimeout(() => xForm(hier), 0)); return; }
      xForm(hier); },
    'kopieer': () => { const n = laatsteNodig[+a.dataset.i]; if (!n) return; const tekst = vraagTekst(n);
      (navigator.clipboard ? navigator.clipboard.writeText(tekst) : Promise.reject()).then(() => { a.textContent = 'Gekopieerd'; }, () => { a.textContent = 'Kopiëren lukt niet'; a.title = tekst; }); },
    'org-new': () => orgForm({}), 'org-edit': () => orgForm(st.orgs.find(o => o.id === id)),
    'ps-new': () => psForm({}), 'ps-edit': () => psForm(vind('personen', id)),
    'negeer': async () => { const n = laatsteNodig[+a.dataset.i]; if (!n) return; const p = Object.assign({}, st.profiel); p.negeer = [...new Set((p.negeer || []).concat(n.key))];
      try { await db.doc('data/users/' + me + '/profiel').set(p); st.profiel = p; render(); } catch (e) { a.textContent = 'Lukt niet'; } },
    'negeer-herstel': async () => { const p = Object.assign({}, st.profiel); p.negeer = []; try { await db.doc('data/users/' + me + '/profiel').set(p); st.profiel = p; render(); } catch (e) {} },
    'ib-ok': () => { const i = vind('inbox', id); if (i) bewaar('inbox', Object.assign(i, { afgehandeld: true, gemeld: true })); }
  };
  if (acties[act]) acties[act]();
});
function xForm(p) {
  formulier('X-post door Claude', [{ k: 'versie', l: 'Versie', t: 'select', o: [['standaard', 'Standaard (280 tekens, eventueel draad)'], ['premium', 'Premium (lange post)']] }, { k: 'insteek', l: 'Insteek of boodschap (optioneel)', t: 'textarea' }], { versie: 'premium' }, async o => {
    const tekst = xVraag(p, o);
    try { await navigator.clipboard.writeText(tekst); } catch (e) { setTimeout(() => { $('#dlg').innerHTML = `<h2>Kopieer deze vraag</h2><textarea readonly style="min-height:260px">${esc(tekst)}</textarea><div class="acts"><button class="btn" type="button" id="xok2">Sluiten</button></div>`; $('#ov').classList.add('on'); $('#xok2').addEventListener('click', sluit); }, 0); return; }
    setTimeout(() => { $('#dlg').innerHTML = '<h2>Gekopieerd</h2><p>Plak de vraag in een chat met Claude. Voeg het stuk of de analyse toe als die niet al in het gesprek staat.</p><div class="acts"><button class="btn" type="button" id="xok">Sluiten</button></div>'; $('#ov').classList.add('on'); $('#xok').addEventListener('click', sluit); }, 0);
  });
}
function evForm(p, e) {
  const nieuw = !e.id, def = EV[e.soort];
  formulier((nieuw ? '' : 'Wijzig: ') + def.l, def.f, e, o => {
    p.events = p.events || [];
    if (nieuw) p.events.push(Object.assign({ id: nid(), soort: e.soort }, o));
    else Object.keys(e).forEach(k => { if (k !== 'id' && k !== 'soort') delete e[k]; }), Object.assign(e, o);
    return bewaar('procedures', p);
  }, nieuw ? null : () => { p.events = p.events.filter(x => x.id !== e.id); return bewaar('procedures', p); });
}
function anForm(d) {
  formulier(d.id ? 'Analyse wijzigen' : 'Analyse of verkenning koppelen', [{ k: 'titel', l: 'Titel (waar gaat het over)', req: true }, { k: 'locatie', l: 'Link naar de chat of het document, of de plek op je eigen schijf' }, { k: 'datum', l: 'Datum', t: 'date' }, { k: 'notitie', l: 'Kern: wat is onderzocht en wat kwam eruit', t: 'textarea' }, { k: 'procedureId', l: 'Hoort bij procedure', t: 'select', o: procKeuze(d.zaakId) }],
    d, o => bewaar('documenten', Object.assign(d, o, { type: 'analyse' })), d.id ? () => wis('documenten', d.id) : null);
}
function docForm(d) {
  formulier(d.id ? 'Processtuk wijzigen' : 'Processtuk toevoegen', [{ k: 'titel', l: 'Titel', req: true }, { k: 'type', l: 'Type', t: 'select', o: DOCTYPE.map(x => [x, x]) },
    { k: 'richting', l: 'Richting', t: 'select', o: [['uit', 'Uitgaand'], ['in', 'Inkomend']] },
    { k: 'status', l: 'Status', t: 'select', o: [['concept', 'Concept'], ['definitief', 'Definitief, nog niet verzonden'], ['verzonden', 'Verzonden of ingediend'], ['ontvangen', 'Ontvangen'], ['verwerkt', 'Verwerkt']] },
    { k: 'procedureId', l: 'Hoort bij procedure', t: 'select', o: procKeuze(d.zaakId) },
    { k: 'datum', l: 'Datum (verzending of ontvangst)', t: 'date' }, { k: 'locatie', l: 'Vindplaats (bestandsnaam of map op eigen schijf)' }, { k: 'notitie', l: 'Notitie', t: 'textarea' }],
  d, o => bewaar('documenten', Object.assign(d, o)), d.id ? () => wis('documenten', d.id) : null);
}
function ctForm(c) {
  formulier(c.id ? 'Contactmoment wijzigen' : 'Contactmoment toevoegen', [{ k: 'datum', l: 'Datum', t: 'date', req: true }, { k: 'kanaal', l: 'Kanaal', t: 'select', o: [['mail', 'Mail'], ['telefoon', 'Telefoon'], ['hoorzitting', 'Hoorzitting'], ['zitting', 'Zitting'], ['overig', 'Overig']] },
    { k: 'persoon', l: 'Met wie' }, { k: 'samenvatting', l: 'Samenvatting', t: 'textarea' }, { k: 'procedureId', l: 'Hoort bij procedure', t: 'select', o: procKeuze(c.zaakId) }], c, o => bewaar('contacten', Object.assign(c, o)), c.id ? () => wis('contacten', c.id) : null);
}
function tzForm(o0) {
  formulier(o0.id ? 'Wijzigen' : 'Toezegging of bevestiging', [{ k: 'soort', l: 'Soort', t: 'select', o: [['toezegging', 'Toezegging van de andere partij'], ['bevestiging', 'Gevraagde schriftelijke bevestiging']] },
    { k: 'inhoud', l: 'Wat', req: true }, { k: 'datum', l: 'Gedaan of gevraagd op', t: 'date' }, { k: 'tot', l: 'Uiterlijk', t: 'date' }, { k: 'nagekomen', l: 'Nagekomen of ontvangen', t: 'check' }, { k: 'procedureId', l: 'Hoort bij procedure', t: 'select', o: procKeuze(o0.zaakId) }],
  o0, o => bewaar('toezeggingen', Object.assign(o0, o)), o0.id ? () => wis('toezeggingen', o0.id) : null);
}
function psForm(p) {
  formulier(p.id ? 'Persoon wijzigen' : 'Persoon toevoegen', [{ k: 'naam', l: 'Naam', req: true }, { k: 'functie', l: 'Functie' }, { k: 'organisatie', l: 'Organisatie', list: 'dl-org' }, { k: 'email', l: 'E-mail' }, { k: 'telefoon', l: 'Telefoon' }, { k: 'geldigVan', l: 'Geldig vanaf', t: 'date' }, { k: 'geldigTot', l: 'Geldig tot', t: 'date' }, { k: 'notitie', l: 'Notitie', t: 'textarea' }],
    p, o => bewaar('personen', Object.assign(p, o)), p.id ? () => wis('personen', p.id) : null);
}
const ORGVELD = { post: 'Post', woo: 'Woo', bezwaar: 'Bezwaar', avg: 'AVG', loket: 'Loket' };
const orgNorm = x => (x || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
function orgVan(naam) {
  const n = orgNorm(naam); if (!n) return null;
  return st.orgs.find(o => [o.naam, o.volledigeNaam, ...(o.alias || '').split(',')].some(a => orgNorm(a) === n)) || null;
}
const orgRegels = (o, keys) => (keys || Object.keys(ORGVELD)).filter(k => o[k]).map(k => esc(ORGVELD[k]) + ': ' + esc(o[k]));
function orgHint(naam, keys) {
  const o = orgVan(naam); if (!o) return '';
  const r = orgRegels(o, keys); if (!r.length && !o.opmerking) return '';
  return `<details class="sub" style="margin:4px 0"><summary>Adressen ${esc(o.naam)}</summary>${r.join('<br>')}${o.opmerking ? '<br><i>' + esc(o.opmerking) + '</i>' : ''}</details>`;
}
function orgForm(o0) {
  formulier(o0.id ? 'Organisatie wijzigen' : 'Organisatie toevoegen', [{ k: 'naam', l: 'Naam zoals in je zaken (bijv. Gemeente Voorbeeldstad)', req: true }, { k: 'volledigeNaam', l: 'Officiële naam' }, { k: 'alias', l: 'Andere namen (komma-gescheiden)' }, { k: 'post', l: 'Postadres' }, { k: 'woo', l: 'Woo-verzoeken (adres of mail)' }, { k: 'bezwaar', l: 'Bezwaar (adres of mail)' }, { k: 'avg', l: 'AVG-verzoeken (adres of mail)' }, { k: 'loket', l: 'Digitaal loket of procederen' }, { k: 'opmerking', l: 'Let op', t: 'text' }, { k: 'bron', l: 'Bron' }, { k: 'gecontroleerd', l: 'Gecontroleerd op', t: 'date' }],
    o0, async o => { const x = Object.assign(o0, o); x.id = x.id || nid(); await db.doc('basislijst/' + x.id).set(JSON.parse(JSON.stringify(x))); }, o0.id ? () => db.doc('basislijst/' + o0.id).delete() : null);
}
$('#nieuw').addEventListener('click', nieuweProcedure);
$('#ov').addEventListener('click', e => { if (e.target.id === 'ov') sluit(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ov').classList.contains('on')) sluit(); });

// ---------- routering ----------
function render() {
  if ($('#ov').classList.contains('on')) return;
  if (!db || geladen < LISTS.length) return;
  cacheR = null;
  const h = location.hash.slice(1) || 'start';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + h || (/^(proc-|zaak|zaken)/.test(h) && a.getAttribute('href') === '#procedures')));
  try {
    if (h.startsWith('proc-')) dossier(h.slice(5));
    else if (h.startsWith('zaak-')) { const ps = st.procedures.filter(p => p.zaakId === h.slice(5)); // oude links
      if (ps.length === 1) dossier(ps[0].id); else { window._filter = (vind('zaken', h.slice(5)) || {}).naam || ''; window._status = 'alle'; procedures(); } }
    else ({ start, procedures, zaken: procedures, kalender, adresboek, profiel, hulp }[h] || start)();
  } catch (e) {
    console.error(e);
    $('#main').innerHTML = `<h1>Er ging iets mis</h1><p>Deze pagina kon niet worden getoond. Meld de tekst hieronder als issue op GitHub. Haal er eerst persoonsgegevens uit.</p><pre style="white-space:pre-wrap;background:#fff;border:1px solid #000;padding:12px">${esc(h + ': ' + (e && e.stack || e))}</pre>`;
  }
}
window.addEventListener('hashchange', () => { sluit(); window.scrollTo(0, 0); });

// ---------- opstarten ----------
async function opstart() {
  const timer = setTimeout(() => { if (!db) $('#main').innerHTML = '<p>Geen verbinding met de database. Ben je ingelogd?</p>'; }, 10000);
  db = await claude.use('db');
  const user = await claude.use('user');
  clearTimeout(timer);
  if (!db) { $('#main').innerHTML = '<h1>Geen toegang</h1><p>Open deze pagina met een account dat persoonlijk is uitgenodigd. Met de rol Lezer kun je een eigen exemplaar laten maken; zie de Hulp.</p>'; return; }
  try { me = user ? await user.id() : null; } catch (e) { me = null; }
  try { kanBeheren = user ? await user.isOwner() : false; } catch (e) { kanBeheren = false; }
  if (!me) { $('#main').innerHTML = '<h1>Geen eigen opslag</h1><p>Je hebt de pagina via een openbare link geopend. Vraag de eigenaar om je persoonlijk uit te nodigen (rol Lezer) en laat daarna een eigen exemplaar maken.</p>'; return; }
  db.collection('basislijst').onSnapshot(s => { st.orgs = s.docs.map(d => Object.assign({ id: d.id }, kopie(d.data()))); render(); }, () => {});
  db.doc('data/users/' + me + '/profiel').get().then(s => { st.profiel = s.exists ? kopie(s.data()) : {}; render(); }).catch(() => {});
  setTimeout(() => { if (geladen < LISTS.length) { geladen = LISTS.length; render(); } }, 6000);
  LISTS.forEach(l => {
    let eerst = true;
    db.collection(pad(l)).onSnapshot(s => {
      st[l] = s.docs.map(d => Object.assign(kopie(d.data()), { id: d.id }));
      if (eerst) { eerst = false; geladen++; }
      render();
    }, err => { if (eerst) { eerst = false; geladen++; } console.log(l, err); render(); });
  });
}
opstart();
}
