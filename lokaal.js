/* Lokale opslag voor het Woo-zaaksysteem.
   app.js praat met een kleine database-interface (doc, collection, onSnapshot).
   Dit bestand levert die interface op basis van localStorage: alles blijft in deze browser. */
(function () {
  'use strict';
  const SLEUTEL = 'woo-zaaksysteem/v1', IK = 'data/users/lokaal';
  const kopie = o => JSON.parse(JSON.stringify(o));
  let data = {}, leesfout = false;
  try { data = JSON.parse(localStorage.getItem(SLEUTEL) || '{}') || {}; } catch (e) { leesfout = true; }

  const luister = [];
  const inhoud = col => Object.keys(data).filter(p => p.slice(0, p.lastIndexOf('/')) === col)
    .map(p => ({ id: p.slice(p.lastIndexOf('/') + 1), data: () => kopie(data[p]) }));
  const meld = col => luister.filter(l => l.col === col).forEach(l => l.cb({ docs: inhoud(col) }));
  function schrijf(nieuw) { // eerst opslaan, dan pas overnemen: mislukt het, dan blijft de oude stand staan
    if (leesfout) throw new Error('de bestaande opslag is niet leesbaar; er wordt niets overschreven');
    localStorage.setItem(SLEUTEL, JSON.stringify(nieuw)); data = nieuw;
  }
  const db = {
    doc: pad => ({
      get: async () => ({ exists: pad in data, data: () => pad in data ? kopie(data[pad]) : undefined }),
      set: async o => { schrijf(Object.assign({}, data, { [pad]: kopie(o) })); meld(pad.slice(0, pad.lastIndexOf('/'))); },
      delete: async () => { const n = Object.assign({}, data); delete n[pad]; schrijf(n); meld(pad.slice(0, pad.lastIndexOf('/'))); }
    }),
    collection: col => ({
      get: async () => ({ docs: inhoud(col) }),
      onSnapshot: cb => { const l = { col, cb }; luister.push(l); setTimeout(() => cb({ docs: inhoud(col) }), 0); return () => luister.splice(luister.indexOf(l), 1); }
    })
  };
  const user = { id: async () => 'lokaal', isOwner: async () => true };
  window.claude = { use: async wat => ({ db, user })[wat] || null };

  // Andere tabbladen: neem wijzigingen over, zodat ze elkaar niet overschrijven.
  window.addEventListener('storage', e => {
    if (e.key !== SLEUTEL && e.key !== null) return;
    try { data = JSON.parse(localStorage.getItem(SLEUTEL) || '{}') || {}; } catch (x) { return; }
    [...new Set(luister.map(l => l.col))].forEach(meld);
  });

  const heeftZaken = () => inhoud(IK + '/lists/procedures').length > 0;

  // ---------- voorbeeldgegevens (verzonnen) ----------
  function voorbeeld() {
    const T = window.Termijn, nu = new Date(), v = nu.getFullYear() + '-' + String(nu.getMonth() + 1).padStart(2, '0') + '-' + String(nu.getDate()).padStart(2, '0');
    const d = n => T.add(v, n), n = {}, zet = (l, o) => { n[IK + '/lists/' + l + '/' + o.id] = o; };
    const zaak = (id, naam, orgaan, onderwerp, regime) => { zet('zaken', { id: 'z' + id, naam, status: 'lopend', rol: 'verzoeker' }); zet('verzoeken', { id: 'v' + id, zaakId: 'z' + id, regime: regime || 'woo', orgaan, onderwerp, kenmerk: 'VB-' + id }); };
    const proc = (id, z, soort, titel, events, extra) => zet('procedures', Object.assign({ id, zaakId: 'z' + z, verzoekId: 'v' + z, soort, titel, events: events.map((e, i) => Object.assign({ id: id + 'e' + i }, e)) }, extra));
    zaak(1, 'Voorbeeld: kapbesluit stadspark', 'Gemeente Voorbeeldstad', 'Alle stukken over het kappen van bomen in het stadspark');
    proc('p1', 1, 'primair', 'Voorbeeld: kapbesluit stadspark', [{ soort: 'ontvangst', datum: d(-20) }], { kenmerk: 'VB-1' });
    zaak(2, 'Voorbeeld: contract zwembad', 'Gemeente Voorbeeldstad', 'Exploitatiecontract van het zwembad');
    proc('p2', 2, 'primair', 'Voorbeeld: contract zwembad', [{ soort: 'ontvangst', datum: d(-60) }, { soort: 'verdaging', datum: d(-40) }], { kenmerk: 'VB-2' });
    zaak(3, 'Voorbeeld: geluidsmetingen', 'Provincie Voorbeeldland', 'Metingen en correspondentie over geluid');
    proc('p3', 3, 'primair', 'Voorbeeld: geluidsmetingen', [{ soort: 'ontvangst', datum: d(-100) }, { soort: 'besluit', datum: d(-38), ontvangen: d(-37), uitkomst: 'deels openbaar', eind: true }], { kenmerk: 'VB-3' });
    zaak(4, 'Voorbeeld: subsidie festival', 'Gemeente Voorbeeldstad', 'Subsidiedossier van het festival');
    proc('p4', 4, 'primair', 'Voorbeeld: subsidie festival', [{ soort: 'ontvangst', datum: d(-90) }, { soort: 'ingebrekestelling', datum: d(-55), ontvangen: d(-55) }], { kenmerk: 'VB-4' });
    proc('p5', 4, 'beroep_nt', 'Voorbeeld: subsidie festival, beroep niet tijdig', [{ soort: 'ingediend', datum: d(-30), wijze: 'digitaal', ontvangen: d(-30) }], { kenmerk: 'VB 00/1', instantie: 'Rechtbank Voorbeeld', vorigeId: 'p4' });
    zet('documenten', { id: 'd1', zaakId: 'z3', procedureId: 'p3', titel: 'Bezwaarschrift geluidsmetingen', type: 'bezwaarschrift', richting: 'uit', status: 'concept', datum: d(-2) });
    zet('toezeggingen', { id: 't1', zaakId: 'z2', procedureId: 'p2', soort: 'toezegging', inhoud: 'Besluit volgt uiterlijk deze week', datum: d(-15), tot: d(-8) });
    schrijf(Object.assign({}, data, n));
  }

  // ---------- balk met opslagknoppen ----------
  const balk = document.createElement('div');
  balk.className = 'lokaal';
  balk.innerHTML = '<span id="lk-tekst"></span><button class="btn sm lt" id="lk-vb" type="button">Voorbeeld laden</button><button class="btn sm lt" id="lk-uit" type="button">Back-up opslaan</button><button class="btn sm lt" id="lk-in" type="button">Back-up terugzetten</button><button class="btn sm lt" id="lk-wis" type="button">Alles wissen</button><input type="file" id="lk-bestand" accept="application/json,.json" hidden aria-label="Back-upbestand kiezen">';
  document.querySelector('header').after(balk);
  const $ = id => document.getElementById(id), tekst = t => { $('lk-tekst').textContent = t; };
  tekst(leesfout ? 'De opgeslagen gegevens zijn niet leesbaar. Zet een back-up terug of wis alles.' : 'Je gegevens staan alleen in deze browser.');
  $('lk-vb').hidden = leesfout || heeftZaken();
  const herlaad = () => { location.hash = 'start'; location.reload(); };
  // Overschrijven of wissen vraagt een tweede klik.
  const zeker = (knop, vraag) => { if (knop.dataset.zeker) return true; const oud = knop.textContent; knop.dataset.zeker = '1'; knop.textContent = vraag; setTimeout(() => { delete knop.dataset.zeker; knop.textContent = oud; }, 5000); return false; };
  $('lk-vb').onclick = () => { try { voorbeeld(); herlaad(); } catch (e) { tekst('Lukt niet: ' + e.message); } };
  $('lk-uit').onclick = () => {
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify({ soort: SLEUTEL, gemaakt: new Date().toISOString(), data }, null, 1)], { type: 'application/json' }));
    a.href = u; a.download = 'woo-zaaksysteem-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  $('lk-in').onclick = () => { if (!heeftZaken() || zeker($('lk-in'), 'Huidige gegevens vervangen?')) $('lk-bestand').click(); };
  $('lk-bestand').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const b = JSON.parse(await f.text());
      if (b.soort !== SLEUTEL || !b.data || typeof b.data !== 'object') throw new Error('dit is geen back-up van het Woo-zaaksysteem');
      leesfout = false; schrijf(b.data); herlaad();
    } catch (x) { tekst('Terugzetten mislukt: ' + x.message); }
  };
  $('lk-wis').onclick = () => { if (zeker($('lk-wis'), 'Echt alles wissen?')) { localStorage.removeItem(SLEUTEL); herlaad(); } };
})();
