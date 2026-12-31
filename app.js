(() => {
  const $ = s => document.querySelector(s);
  const form = $('#form'), out = $('#result');
  const NUM = ['load','prev','curr','units','energy','fixed','fppas','fuel','duty','arrears','surcharge','total','avgUnits','avgAmount'];
  let lang = 'hi', last = null;
  try { lang = localStorage.getItem('lang') === 'en' ? 'en' : 'hi'; } catch {}

  const money = n => (n < 0 ? '-' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const date = s => s.split('-').reverse().join('-');

  function setLang(next) {
    lang = next;
    try { localStorage.setItem('lang', lang); } catch {}
    window.speechSynthesis?.cancel();
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(n => { n.textContent = TEXT[lang][n.dataset.t]; });
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
    if (last) render();
  }

  function read() {
    const b = Object.fromEntries(new FormData(form));
    for (const k of NUM) b[k] = b[k] === '' ? undefined : Number(b[k]);
    b.arrears ||= 0; b.surcharge ||= 0;
    return b;
  }

  function problem(b) {
    const t = TEXT[lang];
    if (![b.load, b.units, b.fppas, b.total].every(Number.isFinite) || b.load <= 0 || b.units < 0 || !b.from || !b.to) return t.errReq;
    if (b.to <= b.from) return t.errDate;
    if (b.to < '2026-08-01') return t.errOld;
    return '';
  }

  // Money fields inside an issue are formatted; units and kW stay plain numbers.
  function explain(i) {
    const d = { ...i };
    if (i.code !== 'UNITS') for (const k of ['billed', 'expected', 'amount']) if (k in d) d[k] = money(d[k]);
    return TEXT[lang].issue[i.code](d);
  }

  function letterText(b, r) {
    const found = r.issues.map((i, n) => { const [a, c] = explain(i); return `${n + 1}. ${a}: ${c}`; }).join('\n');
    const blank = '____________';
    if (lang === 'hi') return `सेवा में,\nअधिशासी अभियंता,\nविद्युत वितरण खंड, ${blank}\n\nविषय: बिजली बिल में सुधार हेतु शिकायत (आपूर्ति संहिता 2005, धारा 6.5)\n\nमहोदय/महोदया,\n\nमेरा नाम ${b.name || blank} है। मेरी खाता संख्या ${b.account || blank} है। ${date(b.from)} से ${date(b.to)} तक के बिल में ${money(b.total)} की माँग की गई है। मंज़ूर दरों से मेरी गणना ${money(r.expectedTotal)} की है।\n\nमुझे बिल में ये बातें मिलीं:\n${found}\n\nकृपया बिल की जाँच कर संशोधित बिल जारी करें और धारा 6.5 के अनुसार 7 दिन के भीतर निर्णय की सूचना दें।\n\nसंलग्न: बिल की प्रति, मीटर रीडिंग की फ़ोटो\n\nभवदीय,\n${b.name || blank}\nपता: ${b.address || blank}\nमोबाइल: ${blank}\nदिनांक: ${blank}`;
    return `To,\nThe Executive Engineer,\nElectricity Distribution Division, ${blank}\n\nSubject: Request to correct my electricity bill (Supply Code 2005, clause 6.5)\n\nSir/Madam,\n\nMy name is ${b.name || blank} and my account number is ${b.account || blank}. My bill for ${date(b.from)} to ${date(b.to)} asks for ${money(b.total)}. By the approved rates I calculate ${money(r.expectedTotal)}.\n\nI found the following in the bill:\n${found}\n\nPlease check the bill, issue a corrected one, and inform me of the decision within 7 days as required by clause 6.5.\n\nEnclosed: copy of the bill, photo of the meter reading\n\nYours faithfully,\n${b.name || blank}\nAddress: ${b.address || blank}\nMobile: ${blank}\nDate: ${blank}`;
  }

  function speak(text, btn) {
    const t = TEXT[lang];
    if (!('speechSynthesis' in window)) { btn.textContent = t.noVoice; return; }
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); btn.textContent = t.speak; return; }
    const voices = speechSynthesis.getVoices();
    if (voices.length && !voices.some(v => v.lang.startsWith(lang))) { btn.textContent = t.noVoice; return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'hi' ? 'hi-IN' : 'en-IN'; u.rate = 0.9;
    u.onend = u.onerror = () => { btn.textContent = t.speak; };
    btn.textContent = t.stop; speechSynthesis.speak(u);
  }

  function render() {
    const { bill: b, result: r } = last, t = TEXT[lang];
    const box = el('div', 'out');
    const v = el('div', 'verdict ' + r.verdict);
    v.append(el('h2', '', { over: t.vOver, mismatch: t.vMismatch, check: t.vCheck, ok: t.vOk }[r.verdict]));
    if (r.verdict === 'over') v.append(el('div', 'big', money(r.difference)), el('p', '', t.more));
    if (r.verdict === 'ok') v.append(el('p', '', t.okText));
    box.append(v);

    if (r.issues.length) {
      const s = el('div', 'sec'); s.append(el('h3', '', t.found));
      for (const i of r.issues) { const [head, body] = explain(i); const n = el('div', 'issue ' + i.level); n.append(el('b', '', head), el('span', '', body)); s.append(n); }
      const a = el('div', 'acts'), say = el('button', 'chip', t.speak); say.type = 'button';
      say.onclick = () => speak([v.innerText, ...r.issues.map(i => explain(i).join('. '))].join('. '), say);
      a.append(say); s.append(a); box.append(s);
    }

    const s = el('div', 'sec'); s.append(el('h3', '', t.lines));
    const table = el('table'), hr = el('tr'); t.col.forEach(c => { const h = el('th', '', c); h.scope = 'col'; hr.append(h); });
    const head = el('thead'); head.append(hr); const body = el('tbody');
    const extra = b.arrears + b.surcharge;
    const row = (k, printed, right, fmt = money, cls = '') => {
      if (printed === undefined && k !== 'units') printed = null;
      const bad = printed !== null && Math.abs(printed - right) > Math.max(2, Math.abs(right) * 0.01);
      const tr = el('tr', (bad ? 'bad ' : '') + cls);
      tr.append(el('td', '', t.rows[k]), el('td', '', printed === null ? '–' : fmt(printed)), el('td', '', fmt(right))); body.append(tr);
    };
    row('units', b.units, r.units, String);
    for (const k of ['energy', 'fixed', 'fuel', 'duty']) row(k, b[k], r.should[k]);
    if (extra) row('extra', extra, extra);
    row('total', b.total, r.expectedTotal, money, 'tot');
    table.append(head, body); s.append(table, el('p', 'hint', t.basis(r, t.plans[r.should.plan]))); box.append(s);

    if (r.issues.length) {
      const n = el('div', 'sec'); n.append(el('h3', '', t.next), el('p', '', t.nextText));
      if (r.protest !== null) n.append(el('p', '', t.protest(money(r.protest)))); box.append(n);
      const l = el('div', 'sec letter'), area = el('textarea'); area.value = letterText(b, r); area.setAttribute('aria-label', t.letter);
      const acts = el('div', 'acts');
      const button = (label, fn) => { const x = el('button', 'chip', label); x.type = 'button'; x.onclick = () => fn(x); acts.append(x); };
      button(t.copy, async x => { try { await navigator.clipboard.writeText(area.value); } catch { area.select(); document.execCommand('copy'); } x.textContent = t.copied; });
      button(t.print, () => print());
      button(t.share, () => open('https://wa.me/?text=' + encodeURIComponent(area.value), '_blank', 'noopener'));
      l.append(el('h3', '', t.letter), area, acts); box.append(l);
    }
    out.replaceChildren(box);
  }

  function run() {
    const bill = read(), msg = problem(bill), err = $('#error');
    err.hidden = !msg; err.textContent = msg;
    if (msg) return;
    last = { bill, result: SahiBill.audit(bill) };
    render();
    if (matchMedia('(max-width: 860px)').matches) out.scrollIntoView({ block: 'start' });
    out.focus({ preventScroll: true });
  }

  // Made-up bills. Correct lines come from the engine; the named line is then changed.
  const SAMPLES = {
    slab() {
      const b = { area: 'rural', load: 2, from: '2026-10-01', to: '2026-12-01', prev: 4210, curr: 4710, units: 500, fppas: -3.32, status: 'ok' };
      return finish(b, 2, { energy: SahiBill.energy(500, 'rural', 1).total });
    },
    units() {
      const b = { area: 'urban', load: 3, from: '2026-11-04', to: '2026-12-04', prev: 8120, curr: 8335, units: 415, fppas: -3.32, status: 'ok', avgUnits: 210, avgAmount: 1550 };
      return finish(b, 1);
    },
    ok() { return finish({ area: 'urban', load: 2, from: '2026-11-02', to: '2026-12-02', prev: 1000, curr: 1250, units: 250, fppas: -3.32, status: 'ok' }, 1); }
  };
  function finish(b, months, wrong = {}) {
    const c = SahiBill.compute({ ...b, months }), r2 = SahiBill.r2;
    const energy = wrong.energy ?? c.energy, fuel = r2((energy + c.fixed) * b.fppas / 100), duty = r2((energy + c.fixed + fuel) * SahiBill.DUTY);
    return { ...b, energy, fixed: c.fixed, fuel, duty, total: r2(energy + c.fixed + fuel + duty) };
  }

  document.querySelectorAll('[data-sample]').forEach(x => x.onclick = () => {
    form.reset();
    for (const [k, v] of Object.entries(SAMPLES[x.dataset.sample]())) form.elements[k].value = v;
    run();
  });
  document.querySelectorAll('[data-lang]').forEach(x => x.onclick = () => setLang(x.dataset.lang));
  form.elements.to.onchange = e => { const v = SahiBill.FPPAS[e.target.value.slice(0, 7)]; if (v !== undefined) form.elements.fppas.value = v; };
  form.onsubmit = e => { e.preventDefault(); run(); };
  setLang(lang);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
