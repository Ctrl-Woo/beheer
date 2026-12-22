/* Rekenmotor termijnen Woo-zaaksysteem.
   Datums als 'YYYY-MM-DD'. Geen afhankelijkheden. Werkt in browser (window.Termijn) en node. */
(function (root) {
  'use strict';

  // ---------- datums ----------
  const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const S = dt => dt.toISOString().slice(0, 10);
  const add = (s, n) => { if (!s) return null; const d = D(s); d.setUTCDate(d.getUTCDate() + n); return S(d); };
  const diff = (a, b) => (a && b) ? Math.round((D(b) - D(a)) / 864e5) : null; // b - a in dagen
  const max = (a, b) => (a > b ? a : b);
  const fmt = s => { if (!s) return 'datum onbekend'; const d = D(s); return d.getUTCDate() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCFullYear(); };
  const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const dag = s => s ? DAGEN[D(s).getUTCDay()] : '';

  // Maanden volgens Vo. 1182/71: zelfde datum in de laatste maand, anders laatste dag van die maand.
  function addMonths(s, n) {
    if (!s) return null;
    const d = D(s), y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return S(new Date(Date.UTC(y, m, Math.min(day, last))));
  }

  // ---------- feestdagen (art. 3 Algemene termijnenwet) ----------
  function pasen(y) { // anonieme Gregoriaanse berekening
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return S(new Date(Date.UTC(y, mo - 1, da)));
  }
  const cache = {};
  function feestdagen(y) {
    if (cache[y]) return cache[y];
    const p = pasen(y), pad = n => String(n).padStart(2, '0');
    const kd = `${y}-04-27`, koningsdag = D(kd).getUTCDay() === 0 ? `${y}-04-26` : kd;
    const lijst = {
      [`${y}-01-01`]: 'Nieuwjaarsdag', [add(p, 1)]: 'tweede paasdag', [add(p, 39)]: 'Hemelvaartsdag',
      [add(p, 50)]: 'tweede pinksterdag', [koningsdag]: 'Koningsdag', [`${y}-05-05`]: 'Bevrijdingsdag',
      [`${y}-12-25`]: 'eerste kerstdag', [`${y}-12-26`]: 'tweede kerstdag'
    };
    void pad;
    return (cache[y] = lijst);
  }
  const feestdag = s => feestdagen(+s.slice(0, 4))[s] || null;
  const weekend = s => { const w = D(s).getUTCDay(); return w === 0 || w === 6; };

  // Valt het einde op za/zo/feestdag, dan de eerstvolgende werkdag. Geeft {datum, reden}.
  function werkdag(s, grondslag) {
    if (!s) return { datum: null, reden: null };
    let d = s; const redenen = [];
    while (weekend(d) || feestdag(d)) { redenen.push(feestdag(d) || dag(d)); d = add(d, 1); }
    return { datum: d, reden: redenen.length ? `valt op ${redenen.join(', ')}, dus naar ${dag(d)} ${fmt(d)} (${grondslag})` : null };
  }
  const ATW = 'art. 1 Algemene termijnenwet', EU = 'art. 3 lid 4 Vo. 1182/71';

  // ---------- hulpfuncties ----------
  const ev = (proc, soort) => (proc.events || []).filter(e => e.soort === soort).sort((a, b) => (a.datum || '0') < (b.datum || '0') ? -1 : 1);
  const een = (proc, soort) => ev(proc, soort)[0] || null;
  const laatste = (proc, soort) => { const l = ev(proc, soort); return l[l.length - 1] || null; };

  function termijn(o) {
    return Object.assign({ status: 'loopt', geschat: false, uitleg: [], signalen: [] }, o);
  }
  function status(t, vandaag) {
    if (t.voldaan) return 'voldaan';
    if (!t.einde) return 'onbekend';
    return vandaag > t.einde ? 'verstreken' : 'loopt';
  }

  // Opschortingen tellen. Woo-zienswijze: van dag na mededeling t/m dag zienswijze of einde gestelde termijn.
  // Aanvulling (art. 4:15 Awb): van dag na verzending verzoek tot (niet t/m) de dag van aanvulling.
  function opschortingen(proc, vandaag, signalen) {
    let dagen = 0, lopend = false; const uitleg = [];
    ev(proc, 'opschorting').forEach(o => {
      const zienswijze = o.reden === 'zienswijze';
      let eind = o.einde || null, afmeldingOntbreekt = false;
      if (!eind && zienswijze && o.termijnTot && vandaag > o.termijnTot) { eind = o.termijnTot; afmeldingOntbreekt = true; }
      if (!eind) {
        lopend = true;
        signalen.push({ niveau: zienswijze && !o.termijnTot ? 'let op' : 'info',
          tekst: zienswijze && !o.termijnTot
            ? `Opschorting voor zienswijze sinds ${fmt(o.datum)} zonder gestelde termijn: maximale duur onbekend.`
            : `Beslistermijn opgeschort sinds ${fmt(o.datum)} (${zienswijze ? 'zienswijze derden' : o.reden || 'aanvulling'}).` });
        return;
      }
      const n = zienswijze ? diff(o.datum, eind) : Math.max(0, diff(o.datum, eind) - 1);
      dagen += n;
      uitleg.push(`+ ${n} dagen opschorting ${zienswijze ? 'zienswijze derden (art. 4.4 lid 3 Woo)' : (o.reden === 'instemming' ? 'met instemming (art. 4:15 lid 2 Awb)' : 'aanvulling (art. 4:15 lid 1 Awb)')}, ${fmt(o.datum)} t/m ${fmt(eind)}`);
      if (afmeldingOntbreekt) signalen.push({ niveau: 'let op', tekst: `Zienswijzetermijn verstreken op ${fmt(o.termijnTot)} zonder afmelding door het bestuursorgaan (art. 4.4 lid 4 Woo). Beslistermijn loopt weer vanaf ${fmt(add(o.termijnTot, 1))}.` });
    });
    return { dagen, lopend, uitleg };
  }

  // Tijdigheid: een opschorting of verdaging telt alleen als zij is meegedeeld vóór het einde van de termijn zoals die op dat moment liep.
  // Uitzondering: opschorting met schriftelijke instemming (art. 4:15 lid 2 Awb). Zonder datum: aangenomen dat zij op tijd was.
  // Geeft een kopie van de procedure zonder de te late mededelingen.
  function alleenTijdig(proc, basis, verleng, regel, vandaag, signalen) {
    const evs = (proc.events || []).filter(e => e.soort === 'opschorting' || e.soort === 'verdaging').sort((a, b) => (a.datum || '0') < (b.datum || '0') ? -1 : 1);
    let grens = basis, open = false, verdaagd = false; const weg = new Set();
    evs.forEach(e => {
      const eind = werkdag(grens, regel).datum, laat = !open && e.datum && e.datum > eind, instemming = e.soort === 'opschorting' && e.reden === 'instemming';
      if (laat && !instemming) {
        weg.add(e);
        signalen.push({ niveau: 'let op', tekst: `${e.soort === 'verdaging' ? 'Verdaging' : 'Opschorting'} van ${fmt(e.datum)} is na het einde van de beslistermijn (${fmt(eind)}) meegedeeld en telt niet mee.` });
        return;
      }
      if (e.soort === 'verdaging') { if (!verdaagd) { grens = verleng(grens); verdaagd = true; } return; }
      const op = opschortingen({ events: [e] }, vandaag, []);
      if (op.lopend) open = true; else grens = add(grens, op.dagen);
    });
    return weg.size ? Object.assign({}, proc, { events: proc.events.filter(e => !weg.has(e)) }) : proc;
  }

  // Ingebrekestelling en wat eruit volgt.
  function ingebreke(proc, einde, regime, vandaag, out, besluitDatum) {
    if (!einde) return;
    const alle = ev(proc, 'ingebrekestelling');
    alle.filter(i => i.datum <= einde).forEach(i => out.signalen.push({ niveau: 'let op', tekst: `Ingebrekestelling van ${fmt(i.datum)} is verstuurd vóór of op het einde van de beslistermijn (${fmt(einde)}) en is daarom niet geldig; zij telt niet mee.` }));
    const geldig = alle.filter(i => i.datum > einde);
    const ib = geldig[geldig.length - 1] || null;
    if (!ib) {
      if (vandaag > einde && !besluitDatum)
        out.acties.push({ tekst: 'Ingebrekestelling mogelijk (art. 6:12 lid 2 Awb).', vanaf: add(einde, 1), aanZet: 'jij' });
      return;
    }
    const ontv = ib.ontvangen || ib.datum, geschat = !ib.ontvangen;
    if (geschat) out.signalen.push({ niveau: 'info', tekst: 'Ontvangst van de ingebrekestelling is niet bevestigd; termijnen gerekend vanaf verzenddatum (geschat).' });
    // Art. 1 Algemene termijnenwet: eindigt de termijn op za/zo/feestdag, dan de eerstvolgende werkdag. Te vroeg beroep is niet-ontvankelijk.
    const wdIb = werkdag(add(ontv, 14), ATW);
    const t = termijn({ key: 'na-ingebrekestelling', label: 'Beslissen na ingebrekestelling', aanZet: 'bestuursorgaan',
      einde: wdIb.datum, geschat, grondslag: 'art. 6:12 lid 2 Awb',
      uitleg: [`ingebrekestelling ontvangen ${fmt(ontv)}${geschat ? ' (geschat)' : ''}`, `+ 2 weken = ${fmt(add(ontv, 14))}`].concat(wdIb.reden || []) });
    t.voldaan = !!besluitDatum; t.status = status(t, vandaag); out.termijnen.push(t);
    if (!besluitDatum && vandaag > t.einde && !(out.heeftBeroepNT))
      out.acties.push({ tekst: 'Beroep wegens niet tijdig beslissen mogelijk (art. 6:12 lid 2 Awb).', vanaf: add(wdIb.datum, 1), aanZet: 'jij' });
    // AVG: bestuurlijke dwangsom (art. 4:17 Awb). Woo: uitgesloten (art. 8.2 Woo).
    if (regime === 'avg') {
      const x = max(einde, ontv), eerste = add(x, 14);
      const laatsteDag = add(eerste, 41);
      const stop = besluitDatum ? add(besluitDatum, -1) : vandaag;
      const tot = stop < laatsteDag ? stop : laatsteDag;
      const n = tot >= eerste ? diff(eerste, tot) + 1 : 0;
      const geeindigd = !!besluitDatum || vandaag > laatsteDag;
      const lopend = !geeindigd && vandaag >= eerste;
      out.dwangsom = { soort: 'bestuurlijk', grondslag: 'art. 4:17 Awb', vanaf: eerste, maxEinde: laatsteDag, maxDagen: 42, dagen: n,
        laatsteVerbeurd: n ? tot : null, status: n === 0 ? (geeindigd ? 'niet verbeurd' : 'nog niet') : lopend ? 'loopt' : 'geëindigd',
        nogDagen: lopend ? diff(vandaag, laatsteDag) + 1 : null };
      if (n && geeindigd) {
        const vast = laatste(proc, 'dwangsom_vastgesteld'), betaald = laatste(proc, 'dwangsom_betaald');
        const tv = termijn({ key: 'dwangsom-vaststellen', label: 'Dwangsom vaststellen bij beschikking', aanZet: 'bestuursorgaan',
          einde: add(tot, 14), grondslag: 'art. 4:18 Awb', uitleg: [`dwangsom verbeurd van ${fmt(eerste)} t/m ${fmt(tot)} (${n} dagen)`, 'laatste dag + 2 weken'] });
        tv.voldaan = !!(vast || betaald); tv.status = status(tv, vandaag); out.termijnen.push(tv);
        if (vast && vast.datum) { const tb = termijn({ key: 'dwangsom-betalen', label: 'Vastgestelde dwangsom betalen', aanZet: 'bestuursorgaan',
          einde: add(vast.datum, 42), grondslag: 'art. 4:87 Awb', uitleg: [`vastgesteld bij beschikking van ${fmt(vast.datum)}`, '+ 6 weken'] });
          tb.voldaan = !!betaald; tb.status = status(tb, vandaag); out.termijnen.push(tb); }
        if (!vast && !betaald && vandaag > add(tot, 14)) out.acties.push({ tekst: 'Dwangsom niet vastgesteld: vraag om een beschikking (art. 4:18 Awb). Blijft die uit, dan staat bezwaar en beroep open.', vanaf: add(tot, 15), aanZet: 'jij' });
        out.dwangsom.betaling = betaald ? 'betaald' : vast ? 'vastgesteld' : 'open';
        out.dwangsom.betaaldOp = betaald ? betaald.datum : null;
      }
    }
  }

  // ---------- rechterlijke dwangsom (art. 8:55d en 8:72 lid 7 Awb; art. 611a-611i Rv) ----------
  // Geen bedragen: alleen looptijd, verbeuren, opvragen, betaling en verjaring (art. 611g Rv: zes maanden per verbeurde dag).
  function rechterlijkeDwangsom(proc, uit, vandaag) {
    if (!uit || !uit.dwangsom) return null;
    const vanaf = uit.dwangsomVanaf || (uit.termijnTot ? add(uit.termijnTot, 1) : uit.datum ? add(uit.datum, 15) : null);
    const d = { soort: 'rechterlijk', grondslag: 'art. 8:55d Awb; art. 611a e.v. Rv', vanaf, maxDagen: Number(uit.dwangsomMaxDagen) || null, termijnen: [], signalen: [], acties: [] };
    if (!vanaf) { d.status = 'onbekend'; return d; }
    d.maxEinde = d.maxDagen ? add(vanaf, d.maxDagen - 1) : null;
    const bes = uit.nieuwBesluitDatum || null;
    let laatsteVerbeurd = null;
    if (uit.dwangsomNietVerbeurd || (bes && bes < vanaf)) d.status = 'niet verbeurd';
    else if (uit.verbeurdTot) { laatsteVerbeurd = uit.verbeurdTot; d.status = 'geëindigd'; }
    else if (bes) { laatsteVerbeurd = add(bes, -1); if (d.maxEinde && laatsteVerbeurd > d.maxEinde) laatsteVerbeurd = d.maxEinde; d.status = 'geëindigd'; }
    else if (uit.nieuwBesluit) { d.status = 'geëindigd (datum besluit onbekend)'; if (addMonths(vanaf, 12) < vandaag) d.betaling = 'verjaard of onbekend'; }
    else if (vandaag < vanaf) d.status = 'nog niet';
    else if (d.maxEinde && vandaag > d.maxEinde) { laatsteVerbeurd = d.maxEinde; d.status = 'maximum bereikt'; }
    else { d.status = 'loopt'; d.dagNu = diff(vanaf, vandaag) + 1; d.nogDagen = d.maxEinde ? diff(vandaag, d.maxEinde) + 1 : null; }
    d.laatsteVerbeurd = laatsteVerbeurd;
    d.dagen = laatsteVerbeurd ? diff(vanaf, laatsteVerbeurd) + 1 : d.status === 'loopt' ? d.dagNu : 0;
    if (d.status === 'nog niet') d.signalen.push({ niveau: 'info', tekst: `Rechterlijke dwangsom gaat lopen op ${fmt(vanaf)} als er dan geen besluit is.` });
    // Betaling en verjaring
    const opg = laatste(proc, 'dwangsom_opgevraagd'), stuit = laatste(proc, 'dwangsom_stuiting'), betaald = laatste(proc, 'dwangsom_betaald');
    d.betaling = betaald ? 'betaald' : opg ? 'opgevraagd' : (d.dagen > 0 ? 'open' : d.betaling || null);
    d.betaaldOp = betaald ? betaald.datum : null; d.opgevraagdOp = opg ? opg.datum : null;
    if (d.dagen > 0 && !betaald) {
      const basis = stuit && stuit.datum && stuit.datum > vanaf ? stuit.datum : vanaf;
      const verjaartEerst = addMonths(basis, 6);
      const laatsteDag = laatsteVerbeurd || (d.status === 'loopt' ? vandaag : vanaf);
      const verjaartAlles = addMonths(laatsteDag, 6);
      d.verjaartEerst = verjaartEerst; d.verjaartAlles = verjaartAlles;
      if (vandaag > verjaartAlles && !opg) { d.betaling = 'verjaard of onbekend'; return d; }
      const uitlegV = [`eerste verbeurde dag ${fmt(vanaf)}${stuit && stuit.datum ? `; laatste stuiting ${fmt(stuit.datum)}` : ''}`, `verjaring zes maanden na elke verbeurde dag → eerste dagen verjaren na ${fmt(verjaartEerst)}`, 'stuiten: betekening door een deurwaarder of een schriftelijke erkenning door het bestuursorgaan; een gewone brief is daarvoor mogelijk niet genoeg'];
      if (!opg && d.status !== 'loopt' && d.status !== 'nog niet') {
        const t = termijn({ key: 'dwangsom-opvragen', label: 'Verbeurde dwangsom opvragen', aanZet: 'jij', einde: verjaartEerst, grondslag: 'art. 611g Rv', uitleg: uitlegV });
        t.status = status(t, vandaag); d.termijnen.push(t);
        d.acties.push({ tekst: 'Dwangsom is verbeurd: vraag hem op bij het bestuursorgaan, met de uitspraak en de berekening van de dagen.', vanaf: laatsteVerbeurd ? add(laatsteVerbeurd, 1) : vandaag, aanZet: 'jij' });
      }
      if (opg) {
        const tb = termijn({ key: 'dwangsom-betaling', label: 'Verbeurde dwangsom betalen', aanZet: 'bestuursorgaan',
          einde: opg.betaalTot || add(opg.datum, 28), grondslag: opg.betaalTot ? 'termijn gesteld in je verzoek' : 'redelijke termijn (4 weken na opvragen)',
          uitleg: [`opgevraagd op ${fmt(opg.datum)}`, opg.betaalTot ? `betalen uiterlijk ${fmt(opg.betaalTot)}` : '+ 4 weken'] });
        tb.status = status(tb, vandaag); d.termijnen.push(tb);
        const tv = termijn({ key: 'dwangsom-verjaring', label: 'Verjaring dwangsom stuiten', aanZet: 'jij', einde: verjaartEerst, grondslag: 'art. 611g Rv', uitleg: uitlegV });
        tv.status = status(tv, vandaag); d.termijnen.push(tv);
        if (tb.status === 'verstreken') d.acties.push({ tekst: 'Dwangsom niet betaald: rappelleer, en laat zo nodig een deurwaarder de uitspraak betekenen (dat stuit ook de verjaring).', vanaf: add(tb.einde, 1), aanZet: 'jij' });
      }
    }
    return d;
  }

  // ---------- per soort procedure ----------
  function primair(proc, ctx, vandaag) {
    const out = { termijnen: [], signalen: [], acties: [], fase: 'verzoek' };
    const regime = ctx.regime || 'woo';
    const ontv = een(proc, 'ontvangst');
    const bezwaarTermijnen = () => ev(proc, 'besluit').filter(b => b.datum).forEach(b => {
      const bz = (ctx.procedures || []).some(p => p.soort === 'bezwaar' && p.verzoekId === proc.verzoekId && (p.besluitEventId === b.id || p.besluitDatum === b.datum));
      const t = rechtsmiddel(`Bezwaar maken tegen ${b.eind ? 'besluit' : 'deelbesluit'} van ${fmt(b.datum)}`, b.datum, bz || b.afgezien, vandaag, 'art. 6:7, 6:8 Awb');
      t.key = 'bezwaar-' + b.id; t.bron = b.id; if (b.afgezien) t.uitleg.push('afgezien van bezwaar'); out.termijnen.push(t);
    });
    if (!ontv || !ontv.datum) { out.signalen.push({ niveau: 'info', tekst: 'Ontvangstdatum ontbreekt; geen beslistermijn te berekenen.' }); bezwaarTermijnen(); if (ev(proc, 'besluit').some(b => b.eind)) out.fase = 'besloten'; return out; }
    const uitleg = [];
    let einde, grond;
    if (regime === 'avg') { einde = addMonths(ontv.datum, 1); grond = 'art. 12 lid 3 AVG'; uitleg.push(`ontvangst ${fmt(ontv.datum)} + 1 maand = ${fmt(einde)} (Vo. 1182/71)`); }
    else { einde = add(ontv.datum, 28); grond = 'art. 4.4 lid 1 Woo'; uitleg.push(`ontvangst ${fmt(ontv.datum)} + 4 weken = ${fmt(einde)}`); }
    proc = alleenTijdig(proc, einde, regime === 'avg' ? (s => addMonths(s, 2)) : (s => add(s, 14)), regime === 'avg' ? EU : ATW, vandaag, out.signalen);
    const op = opschortingen(proc, vandaag, out.signalen);
    if (op.dagen) { einde = add(einde, op.dagen); uitleg.push(...op.uitleg, `= ${fmt(einde)}`); }
    const vd = een(proc, 'verdaging');
    if (vd) {
      if (regime === 'avg' && vd.datum && diff(ontv.datum, vd.datum) > diff(ontv.datum, addMonths(ontv.datum, 1)))
        out.signalen.push({ niveau: 'let op', tekst: `Verlenging meegedeeld op ${fmt(vd.datum)}, na de eerste maand. Art. 12 lid 3 AVG eist mededeling binnen een maand.` });
      if (regime === 'avg') { einde = addMonths(einde, 2); uitleg.push(`+ 2 maanden verlenging (art. 12 lid 3 AVG) = ${fmt(einde)}`); }
      else { einde = add(einde, 14); uitleg.push(`+ 2 weken verdaging (art. 4.4 lid 2 Woo) = ${fmt(einde)}`); }
    }
    const wd = werkdag(einde, regime === 'avg' ? EU : ATW);
    if (wd.reden) uitleg.push(wd.reden);
    einde = wd.datum;
    const eind = ev(proc, 'besluit').find(b => b.eind);
    out.heeftBeroepNT = (ctx.procedures || []).some(p => p.soort === 'beroep_nt' && p.verzoekId === proc.verzoekId && !p.bezwaarId);
    const t = termijn({ key: 'beslissen', label: regime === 'avg' ? 'Beslissen op AVG-verzoek' : 'Beslissen op Woo-verzoek', aanZet: 'bestuursorgaan',
      einde: op.lopend ? null : einde, grondslag: grond, uitleg, geschat: !!ontv.geschat });
    t.voldaan = !!eind; t.status = op.lopend ? 'opgeschort' : status(t, vandaag);
    out.termijnen.push(t);
    if (ontv.geschat && !eind) out.signalen.push({ niveau: 'let op', tekst: 'Ontvangstdatum is geschat (bijv. na doorzending). Vraag om bevestiging; stuur pas daarna een ingebrekestelling.' });
    if (!op.lopend) ingebreke(proc, einde, regime, vandaag, out, eind ? eind.datum : null);
    bezwaarTermijnen();
    out.fase = eind ? 'besloten' : (op.lopend ? 'opgeschort' : (vandaag > einde ? 'termijn verstreken' : 'in behandeling'));
    return out;
  }

  // Termijn om bezwaar of (hoger) beroep in te stellen tegen een bekendgemaakt besluit/uitspraak.
  function rechtsmiddel(label, verzonden, aanwezig, vandaag, grondslag) {
    let einde = add(verzonden, 42); const uitleg = [`verzonden ${fmt(verzonden)} + 6 weken = ${fmt(einde)}`];
    const wd = werkdag(einde, ATW); if (wd.reden) uitleg.push(wd.reden); einde = wd.datum;
    const t = termijn({ key: 'rechtsmiddel', label, aanZet: 'jij', einde, grondslag, uitleg });
    t.voldaan = !!aanwezig; t.status = status(t, vandaag); return t;
  }

  // Tijdigheid van een eigen ingediend stuk (art. 6:9 Awb).
  function tijdig(ind, einde, signalen) {
    if (!ind || !ind.datum || !einde) return;
    if (ind.wijze === 'post') {
      if (ind.datum > einde) signalen.push({ niveau: 'let op', tekst: `Ter post bezorgd op ${fmt(ind.datum)}, na het einde van de termijn (${fmt(einde)}).` });
      else if (!ind.ontvangen) signalen.push({ niveau: 'info', tekst: `Per post verzonden; tijdig als ontvangen uiterlijk ${fmt(add(einde, 7))} (art. 6:9 lid 2 Awb). Ontvangst nog niet bevestigd.` });
      else if (ind.ontvangen > add(einde, 7)) signalen.push({ niveau: 'let op', tekst: `Ontvangen op ${fmt(ind.ontvangen)}, meer dan een week na het einde van de termijn.` });
    } else {
      const d = ind.ontvangen || ind.datum;
      if (d > einde) signalen.push({ niveau: 'let op', tekst: `Ingediend/ontvangen op ${fmt(d)}, na het einde van de termijn (${fmt(einde)}).` });
    }
  }

  const ingediend = proc => een(proc, 'ingediend') || (proc.ingediendOnbekend ? { soort: 'ingediend', datum: null } : null);
  function bezwaar(proc, ctx, vandaag) {
    const out = { termijnen: [], signalen: [], acties: [], fase: 'bezwaar' };
    const bes = proc.besluitDatum; // verzenddatum bestreden besluit
    if (!bes) { out.signalen.push({ niveau: 'info', tekst: 'Verzenddatum van het bestreden besluit ontbreekt.' }); return out; }
    const ind = ingediend(proc);
    const bt = rechtsmiddel('Bezwaar maken', bes, ind, vandaag, 'art. 6:7, 6:8 Awb');
    bt.label = 'Bezwaar maken'; bt.key = 'bezwaar-maken'; out.termijnen.push(bt);
    tijdig(ind, bt.einde, out.signalen);
    if (!ind) { out.fase = 'bezwaartermijn loopt'; return out; }
    const weken = proc.adviescommissie ? 12 : 6;
    let einde = add(bt.einde, weken * 7);
    const uitleg = [`einde bezwaartermijn ${fmt(bt.einde)} + ${weken} weken${proc.adviescommissie ? ' (adviescommissie)' : ''} = ${fmt(einde)}`];
    proc = alleenTijdig(proc, einde, s => add(s, 42), ATW, vandaag, out.signalen);
    const op = opschortingen(proc, vandaag, out.signalen);
    if (op.dagen) { einde = add(einde, op.dagen); uitleg.push(...op.uitleg, `= ${fmt(einde)}`); }
    if (een(proc, 'verdaging')) { einde = add(einde, 42); uitleg.push(`+ 6 weken verdaging (art. 7:10 lid 3 Awb) = ${fmt(einde)}`); }
    const us = laatste(proc, 'uitstel');
    if (us && us.tot) { einde = us.tot; uitleg.push(`uitgesteld tot ${fmt(us.tot)} (art. 7:10 lid 4 Awb${us.instemming === false ? ', zonder instemming!' : ''})`); if (us.instemming === false) out.signalen.push({ niveau: 'let op', tekst: 'Verder uitstel zonder jouw instemming is alleen toegestaan in de gevallen van art. 7:10 lid 4 Awb.' }); }
    const wd = werkdag(einde, ATW); if (wd.reden) uitleg.push(wd.reden); einde = wd.datum;
    const bob = een(proc, 'besluit');
    const hz = laatste(proc, 'hoorzitting');
    if (hz) { const t = termijn({ key: 'nadere-stukken-bezwaar', label: 'Nadere stukken indienen vóór hoorzitting', aanZet: 'jij', einde: add(hz.datum, -10), grondslag: 'art. 7:4 lid 1 Awb', uitleg: [`hoorzitting ${fmt(hz.datum)} − 10 dagen`, 'stuur voor de zekerheid een dag eerder'] }); t.status = status(t, vandaag); t.voldaan = vandaag >= hz.datum || !!bob; out.termijnen.push(t); }
    const t = termijn({ key: 'beslissen-bezwaar', label: 'Beslissen op bezwaar', aanZet: 'bestuursorgaan', einde: op.lopend ? null : einde, grondslag: 'art. 7:10 Awb', uitleg });
    t.voldaan = !!bob; t.status = op.lopend ? 'opgeschort' : status(t, vandaag); out.termijnen.push(t);
    out.heeftBeroepNT = (ctx.procedures || []).some(p => p.soort === 'beroep_nt' && p.bezwaarId === proc.id);
    if (!op.lopend) ingebreke(proc, einde, ctx.regime, vandaag, out, bob ? bob.datum : null);
    if (bob) {
      const beroep = (ctx.procedures || []).some(p => p.soort === 'beroep' && p.vorigeId === proc.id);
      out.termijnen.push(Object.assign(rechtsmiddel('Beroep instellen tegen besluit op bezwaar', bob.datum, beroep || bob.afgezien, vandaag, 'art. 6:7, 6:8 Awb'), { key: 'beroep-instellen', bron: bob.id }));
      out.fase = 'besluit op bezwaar';
    } else out.fase = vandaag > einde ? 'termijn verstreken' : 'bezwaar in behandeling';
    return out;
  }

  function beroep(proc, ctx, vandaag, hoger) {
    const out = { termijnen: [], signalen: [], acties: [], fase: hoger ? 'hoger beroep' : 'beroep' };
    const ind = ingediend(proc);
    if (proc.besluitDatum) {
      const t = rechtsmiddel(hoger ? 'Hoger beroep instellen' : 'Beroep instellen', proc.besluitDatum, ind, vandaag, 'art. 6:7, 6:8 Awb');
      out.termijnen.push(t); tijdig(ind, t.einde, out.signalen);
    }
    const nota = een(proc, 'griffienota');
    if (nota) { const t = termijn({ key: 'griffierecht', label: 'Griffierecht betalen', aanZet: 'jij', einde: add(nota.datum, 28), grondslag: 'art. 8:41 Awb', uitleg: [`nota verzonden ${fmt(nota.datum)} + 4 weken`] }); t.voldaan = !!een(proc, 'griffie_betaald'); t.status = status(t, vandaag); out.termijnen.push(t); }
    const dz = een(proc, 'doorgezonden');
    if (dz) { const t = termijn({ key: 'verweer', label: 'Verweerschrift', aanZet: 'bestuursorgaan', einde: add(dz.datum, 28), grondslag: 'art. 8:42 Awb', uitleg: [`beroepschrift aan bestuursorgaan ${fmt(dz.datum)} + 4 weken (verlenging mogelijk)`] }); t.voldaan = !!een(proc, 'verweerschrift'); t.status = status(t, vandaag); out.termijnen.push(t); }
    const z = laatste(proc, 'zitting');
    if (z) { const t = termijn({ key: 'nadere-stukken', label: 'Nadere stukken indienen', aanZet: 'jij', einde: add(z.datum, -10), grondslag: 'art. 8:58 Awb', uitleg: [`zitting ${fmt(z.datum)} − 10 dagen`, 'stuur voor de zekerheid een dag eerder'] }); t.status = status(t, vandaag); t.voldaan = vandaag >= z.datum; out.termijnen.push(t); }
    const sl = een(proc, 'sluiting');
    const uit0 = een(proc, 'uitspraak'), uit = uit0 && uit0.datum ? uit0 : null;
    if (sl) { const t = termijn({ key: 'uitspraak', label: 'Uitspraak', aanZet: 'rechter', einde: add(sl.datum, 42), grondslag: hoger ? 'art. 8:108 jo. 8:66 Awb' : 'art. 8:66 Awb', uitleg: [`sluiting onderzoek ${fmt(sl.datum)} + 6 weken (verlenging +6 mogelijk)`] }); t.voldaan = !!uit; t.status = status(t, vandaag); out.termijnen.push(t); }
    if (uit && !hoger) {
      const hb = (ctx.procedures || []).some(p => p.soort === 'hoger_beroep' && p.vorigeId === proc.id);
      out.termijnen.push(Object.assign(rechtsmiddel('Hoger beroep instellen', uit.datum, hb || uit.afgezien, vandaag, 'art. 6:7, 6:8 Awb'), { key: 'hoger-beroep', bron: uit.id }));
    }
    if (uit && uit.termijnTot) {
      const t = termijn({ key: 'nieuw-besluit', label: 'Nieuw besluit ter uitvoering van de uitspraak', aanZet: 'bestuursorgaan', einde: uit.termijnTot, grondslag: 'uitspraak (art. 8:72 Awb)', uitleg: [`termijn gesteld in uitspraak van ${fmt(uit.datum)}`] });
      t.voldaan = !!uit.nieuwBesluit; t.status = status(t, vandaag); out.termijnen.push(t);
      if (t.status === 'verstreken') out.signalen.push({ niveau: 'let op', tekst: 'Termijn voor het nieuwe besluit uit de uitspraak is verstreken: beroep wegens niet tijdig beslissen mogelijk.' });
    }
    out.fase = uit ? 'uitspraak' + (uit.uitkomst ? ': ' + uit.uitkomst : '') : (z ? (z.datum < vandaag ? 'zitting geweest, wacht op uitspraak' : 'zitting gepland') : out.fase);
    return out;
  }

  function beroepNT(proc, ctx, vandaag) {
    const out = { termijnen: [], signalen: [], acties: [], fase: 'beroep niet tijdig' };
    const ind = ingediend(proc);
    const uit0 = een(proc, 'uitspraak'), uit = uit0 && uit0.datum ? uit0 : null;
    if (uit0 && !uit) out.fase = 'uitspraak (datum onbekend)';
    const zt = laatste(proc, 'zitting');
    if (zt) { const t = termijn({ key: 'nadere-stukken', label: 'Nadere stukken indienen', aanZet: 'jij', einde: add(zt.datum, -10), grondslag: 'art. 8:58 Awb', uitleg: [`zitting ${fmt(zt.datum)} − 10 dagen`, 'stuur voor de zekerheid een dag eerder'] }); t.status = status(t, vandaag); t.voldaan = vandaag >= zt.datum || !!uit; out.termijnen.push(t); }
    if (ind && (ind.ontvangen || ind.datum)) { const d = ind.ontvangen || ind.datum; const t = termijn({ key: 'uitspraak-nt', label: 'Uitspraak beroep niet tijdig', aanZet: 'rechter', einde: add(d, 56), grondslag: 'art. 8:55b Awb', uitleg: [`beroepschrift ontvangen ${fmt(d)} + 8 weken`] }); t.voldaan = !!uit; t.status = status(t, vandaag); out.termijnen.push(t); }
    const zonder = ['ongegrond', 'niet-ontvankelijk', 'kennelijk niet-ontvankelijk', 'onbevoegd', 'geen procesbelang', 'ingetrokken'];
    if (uit && (uit.geenOpdracht || zonder.includes(uit.uitkomst))) out.fase = 'uitspraak: ' + (uit.uitkomst || 'geen opdracht');
    else if (uit) {
      const tot = uit.termijnTot || add(uit.datum, 14);
      const t = termijn({ key: 'alsnog-beslissen', label: 'Alsnog beslissen na uitspraak', aanZet: 'bestuursorgaan', einde: tot,
        grondslag: uit.termijnTot ? 'art. 8.4 lid 1 Woo / uitspraak' : 'art. 8:55d Awb',
        uitleg: [uit.termijnTot ? `termijn gesteld door de rechter: ${fmt(tot)}` : `uitspraak verzonden ${fmt(uit.datum)} + 2 weken`] });
      t.voldaan = !!(een(proc, 'besluit') || uit.nieuwBesluit || uit.nieuwBesluitDatum); t.status = status(t, vandaag); out.termijnen.push(t);
      if (t.status === 'verstreken' && !uit.dwangsom) out.signalen.push({ niveau: 'let op', tekst: 'Termijn uit de uitspraak verstreken. Is er een rechterlijke dwangsom opgelegd (art. 8:55d Awb)? Vink die aan bij de uitspraak, met het maximum aantal dagen.' });
      out.fase = 'uitspraak';
    }
    // Eigen rechtsmiddel tegen de uitspraak. Zonder zitting (art. 8:54 Awb): verzet bij de rechtbank; na een zitting: hoger beroep.
    if (uit) {
      const zitting = zt && zt.datum && zt.datum <= uit.datum, ongunstig = !!uit.geenOpdracht || zonder.includes(uit.uitkomst);
      const hb = (ctx.procedures || []).some(p => p.soort === 'hoger_beroep' && p.vorigeId === proc.id);
      const t = rechtsmiddel(zitting ? 'Hoger beroep instellen' : 'Verzet instellen (na uitspraak zonder zitting) of hoger beroep', uit.datum, hb || uit.afgezien, vandaag, zitting ? 'art. 8:104 jo. 6:7, 6:8 Awb' : 'art. 8:55 en 8:104 jo. 6:7, 6:8 Awb');
      t.key = 'rechtsmiddel-nt';
      if (ongunstig) t.bron = uit.id;
      else { t.label += ', alleen als je het met de uitspraak oneens bent'; t.uitleg.push('gegronde uitspraak: meestal niet nodig; vink "Berusten" aan bij de uitspraak om deze termijn te sluiten'); }
      if (!zitting) t.uitleg.push('welk rechtsmiddel openstaat, staat onderaan de uitspraak');
      // Na een gegronde uitspraak verdwijnt de termijn vanzelf als zij is verlopen.
      if (ongunstig || t.status === 'loopt' || t.voldaan) out.termijnen.push(t);
    }
    return out;
  }

  // Handmatige termijnen (hersteltermijn, termijn van de rechter, enz.)
  function handmatig(proc, vandaag) {
    return ev(proc, 'termijn').map(e => { const t = termijn({ key: 'h-' + e.id, label: e.label || 'Gestelde termijn', aanZet: e.aanZet || 'jij', einde: e.tot, grondslag: e.grondslag || 'gestelde termijn', uitleg: [`gesteld op ${fmt(e.datum)}, uiterlijk ${fmt(e.tot)}`] }); t.voldaan = !!e.voldaan; t.status = status(t, vandaag); return t; });
  }

  function bereken(proc, ctx, vandaag) {
    ctx = ctx || {}; vandaag = vandaag || S(new Date());
    let r;
    switch (proc.soort) {
      case 'primair': r = primair(proc, ctx, vandaag); break;
      case 'bezwaar': r = bezwaar(proc, ctx, vandaag); break;
      case 'beroep': r = beroep(proc, ctx, vandaag, false); break;
      case 'hoger_beroep': r = beroep(proc, ctx, vandaag, true); break;
      case 'beroep_nt': r = beroepNT(proc, ctx, vandaag); break;
      default: r = { termijnen: [], signalen: [], acties: [], fase: proc.soort };
    }
    r.termijnen.push(...handmatig(proc, vandaag));
    // Alleen de actuele stap telt: een ingebrekestelling vervangt de beslistermijn, een beroep niet tijdig vervangt beide.
    const ib = r.termijnen.some(t => t.key === 'na-ingebrekestelling');
    r.termijnen.forEach(t => {
      if (t.voldaan) return;
      if ((t.key === 'beslissen' || t.key === 'beslissen-bezwaar') && (ib || r.heeftBeroepNT)) t.vervangen = ib && !r.heeftBeroepNT ? 'ingebrekestelling' : 'beroep niet tijdig';
      if (t.key === 'na-ingebrekestelling' && r.heeftBeroepNT) t.vervangen = 'beroep niet tijdig';
    });
    if (proc.afgerond) { r.termijnen.forEach(t => { t.voldaan = true; t.status = 'voldaan'; }); r.acties = []; r.signalen = []; r.fase = 'afgerond'; }
    // Bewust wachten: eigen vervolgstappen aangehouden tot een gekozen datum.
    if (proc.wachtTot && !proc.afgerond) {
      const actief = vandaag <= proc.wachtTot;
      r.wacht = { tot: proc.wachtTot, reden: proc.wachtReden || '', actief };
      if (actief) { r.acties = []; r.termijnen.forEach(t => { if (t.aanZet !== 'jij' && t.status === 'verstreken') t.aangehouden = true; }); }
      const t = termijn({ key: 'wacht', label: 'Bewust wachten loopt af: kies de volgende stap', aanZet: 'jij', einde: proc.wachtTot, grondslag: 'eigen keuze',
        uitleg: [`aangehouden tot en met ${fmt(proc.wachtTot)}`, proc.wachtReden ? `reden: ${proc.wachtReden}` : 'geen reden vastgelegd', 'daarna verschijnen de mogelijke stappen weer'] });
      t.status = status(t, vandaag); r.termijnen.push(t);
    }
    const ds = ev(proc, 'uitspraak').filter(u => u.dwangsom).map(u => rechterlijkeDwangsom(proc, u, vandaag)).filter(Boolean);
    if (ds.length) { const d = ds[ds.length - 1]; r.dwangsom = d;
      r.termijnen.push(...d.termijnen); r.acties.push(...d.acties); if (!proc.afgerond) r.signalen.push(...d.signalen); }
    if (r.dwangsom && r.dwangsom.soort === 'bestuurlijk' && proc.afgerond) {
      const vast = laatste(proc, 'dwangsom_vastgesteld'), betaald = laatste(proc, 'dwangsom_betaald');
      r.dwangsom.betaling = betaald ? 'betaald' : vast ? 'vastgesteld' : r.dwangsom.betaling; }
    r.termijnen.forEach(t => { if (t.einde) t.dagenOver = diff(vandaag, t.einde); });
    return r;
  }

  // Redelijke termijn (art. 6 EVRM), vaste rechtspraak ABRvS 29-1-2014, ECLI:NL:RVS:2014:188:
  // bezwaar 0,5 jaar + beroep 1,5 jaar = 2 jaar; hoger beroep 2 jaar; totaal 4 jaar.
  // Start: ontvangst bezwaarschrift (zonder bezwaar: ontvangst beroepschrift). € 500 per (begonnen) half jaar overschrijding.
  // Telt in kalendermaanden: elk begonnen half jaar telt als heel, dus één dag over de grens is genoeg voor de volgende € 500.
  const JAAR = 365.25;
  function halveJarenOver(normEinde, tot) { let n = 0; while (addMonths(normEinde, 6 * n) < tot) n++; return n; }
  function evrm(procs, vandaag) {
    vandaag = vandaag || S(new Date());
    const uit = [];
    const startDatum = p => { const i = een(p, 'ingediend'); return i ? (i.ontvangen || i.datum) : null; };
    const ketens = procs.filter(p => p.soort === 'bezwaar' || (p.soort === 'beroep' && !procs.some(q => q.id === p.vorigeId && q.soort === 'bezwaar')));
    ketens.forEach(begin => {
      const start = startDatum(begin); if (!start) return;
      const bz = begin.soort === 'bezwaar' ? begin : null;
      const br = bz ? procs.find(p => p.soort === 'beroep' && p.vorigeId === bz.id) : begin;
      const hb = br ? procs.find(p => p.soort === 'hoger_beroep' && p.vorigeId === br.id) : null;
      const bob = bz ? een(bz, 'besluit') : null;
      const uRb = br ? een(br, 'uitspraak') : null, uRvs = hb ? een(hb, 'uitspraak') : null;
      let norm, fase, eind;
      if (hb) { norm = (bz ? 2 : 1.5) + 2; fase = 'bezwaar, beroep en hoger beroep'; eind = uRvs ? uRvs.datum : null; }
      else if (br) { norm = bz ? 2 : 1.5; fase = bz ? 'bezwaar en beroep' : 'beroep'; eind = uRb ? uRb.datum : null; }
      else { norm = 0.5; fase = 'bezwaar'; eind = bob ? bob.datum : null; }
      const normEinde = addMonths(start, Math.round(norm * 12));
      const tot = eind || vandaag;
      const over = Math.max(0, diff(normEinde, tot));
      const halve = halveJarenOver(normEinde, tot);
      const bezwaarDuur = bz ? diff(start, bob ? bob.datum : tot) : 0;
      const bezwaarOver = bz ? Math.max(0, bezwaarDuur - diff(start, addMonths(start, 6))) : 0;
      const bo = Math.min(bezwaarOver, over), rechter = over - bo;
      const mnd = d => Math.round(d / (JAAR / 12));
      const duur = over < 31 ? `${over} ${over === 1 ? 'dag' : 'dagen'}` : `${mnd(over)} maanden`;
      uit.push({ beginId: begin.id, rechterId: hb ? hb.id : br ? br.id : null, fase, start, normJaar: norm, normEinde, eind, afgerond: !!eind || !!(hb ? hb.afgerond : br ? br.afgerond : bz.afgerond),
        dagenOver: over, halveJaren: halve, bedrag: halve * 500, bestuursorgaanMaanden: mnd(bo), rechterMaanden: mnd(rechter),
        bezwaarOverschreden: bezwaarOver > 0, nogDagen: eind ? null : diff(vandaag, normEinde),
        grondslag: 'art. 6 EVRM; ABRvS 29-1-2014, ECLI:NL:RVS:2014:188',
        uitleg: [`start: ontvangst ${bz ? 'bezwaarschrift' : 'beroepschrift'} ${fmt(start)}`, `norm ${fase}: ${String(norm).replace('.', ',')} jaar → ${fmt(normEinde)}`,
          eind ? `afgerond ${fmt(eind)}` : `nog lopend (peildatum ${fmt(vandaag)})`,
          over ? `overschrijding ${duur} → ${halve} × € 500 = € ${halve * 500} (elk begonnen half jaar telt als heel)` : 'geen overschrijding',
          bz ? `bezwaarfase ${mnd(bezwaarDuur)} maanden (norm 6)${bezwaarOver ? ', te lang: toe te rekenen aan bestuursorgaan' : ''}` : ''].filter(Boolean) });
    });
    return uit;
  }

  const api = { bereken, evrm, add, diff, addMonths, werkdag, feestdag, pasen, fmt, dag };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Termijn = api;
})(typeof window !== 'undefined' ? window : globalThis);
