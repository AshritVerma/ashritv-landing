/*
 * Search and the site guide. A "Search or ask" button in the header opens one
 * panel: typing finds projects at once, and Enter asks the guide, which answers
 * with passages from this site's own pages and links to them. It is a chat, so a
 * follow-up ("what was his part in it?") knows which project is being discussed.
 *
 * Nothing here is generated: every answer is text already on the site. There is
 * no model and no server. On the multi-page site the text comes from
 * /search-index.json (src/build/search-index.ts); in the one-file static copy it
 * is read from the page itself.
 */
(() => {
  'use strict';
  if (window.__ask) return;
  window.__ask = true;
  const header = document.querySelector('.site-header');
  if (!header || typeof HTMLDialogElement === 'undefined') return;
  const single = !!document.querySelector('section.pg[id^="projects/"]');
  const root = !single && document.currentScript ? new URL('.', document.currentScript.src).href : '';

  // ── Words ──
  const fold = (t) => String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '');
  const toks = (t) => fold(t).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const STOP = new Set(('a an the of to in on for and or is are was were be been being it its this that these those with as at by from into over ' +
    'what whats which who whom whose when where why how do does did done can could would should will shall may might i im you your yours he him his she her we our they them their me my mine ' +
    'has have had not no yes than then so if but also just more most very much many there here any some').split(' '));
  const FILL = new Set('ashrit ashrits verma project projects tell show give list please about know say says said page pages site website portfolio anything something work works worked working'.split(' '));
  const stem = (w) => {
    if (w.length < 5) return w;
    if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (/(sses|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
    if (/ing$/.test(w) && w.length > 6) return w.slice(0, -3);
    if (/ed$/.test(w) && w.length > 5) return w.slice(0, -2);
    if (/s$/.test(w) && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  };
  function sentences(text) {
    const t = String(text).replace(/\s+/g, ' ').trim(), out = [];
    let start = 0;
    for (let i = 0; i < t.length; i++) {
      if ('.!?'.indexOf(t[i]) < 0) continue;
      let j = i + 1;
      while (j < t.length && '.!?"”’)]'.indexOf(t[j]) >= 0) j++;
      if (j < t.length && t[j] !== ' ') continue; // 0.65, v3.2
      const piece = t.slice(start, j).trim(), next = t[j + 1] || '';
      if (/\b(al|e\.g|i\.e|vs|Dr|Prof|St|No|Fig|etc)\.$/.test(piece) || (next && /[a-z]/.test(next))) continue;
      if (piece) out.push(piece);
      start = j;
      i = j - 1;
    }
    const rest = t.slice(start).trim();
    if (rest) out.push(rest);
    return out;
  }
  const clip = (t, n) => { const w = String(t).split(' '); return w.length > n ? w.slice(0, n).join(' ') + '…' : String(t); };
  const first = (text, n) => sentences(text).slice(0, n).join(' ');

  // ── What the guide knows ──
  let docs = [], passages = [], about = [], email = '', ready = null;
  const vocab = new Map(), bySlug = new Map(), tagIndex = new Map(), tagName = new Map();
  function addDoc(d) {
    d.i = docs.length;
    d.bag = new Map();
    const put = (text, w, cap) => {
      const seen = new Map();
      for (const k of toks(text)) {
        if (STOP.has(k)) continue;
        const s = stem(k), n = (seen.get(s) || 0) + 1;
        seen.set(s, n);
        if (cap && n > cap) continue;
        d.bag.set(s, (d.bag.get(s) || 0) + w);
      }
    };
    put(d.title, 10); put(d.slug.replace(/-/g, ' '), 7); put(d.tags.join(' '), 6); put(d.cat, 3); put(d.oneline, 5);
    for (const [, v] of d.facts) put(v, 3, 2);
    for (const [h, t] of d.secs) { put(h, 2); put(t, 1, 3); }
    const mk = (label, text, fact) => passages.push({ d: d.i, label, text, fact, set: new Set(toks(text).filter((w) => !STOP.has(w)).map(stem)) });
    if (d.oneline) mk('In one line', d.oneline, true);
    for (const [k, v] of d.facts) mk(k, v, true);
    for (const [h, t] of d.secs) { const ss = sentences(t); for (let a = 0; a < ss.length; a += 2) mk(h, ss.slice(a, a + 2).join(' '), false); }
    d.names = [toks(d.title).join(' '), d.slug.replace(/-/g, ' ')].filter((n, k, all) => n.length >= 4 && all.indexOf(n) === k && n !== 'site' && n !== 'home');
    d.own = [...new Set(toks(d.title + ' ' + d.slug.replace(/-/g, ' ')).filter((w) => !STOP.has(w)).map(stem))];
    for (const t of d.tags.concat(toks(d.cat))) { const k = stem(fold(t)); if (!tagIndex.has(k)) { tagIndex.set(k, []); tagName.set(k, t); } tagIndex.get(k).push(d); }
    docs.push(d);
    bySlug.set(d.slug, d);
  }
  function fromJSON(j) {
    about = j.about || [];
    email = j.email || '';
    for (const d of j.docs) addDoc({ slug: d.s, url: root + 'projects/' + d.s + '/', title: d.t, oneline: d.o, cat: d.c || '', tags: d.g || [], years: d.y || '', status: d.st || '', facts: d.f || [], secs: d.a || [], links: d.l || [], featured: (d.f || []).some((f) => f[0] === 'Strongest result') });
  }
  function fromDOM() {
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    for (const sec of document.querySelectorAll('section.pg[id^="projects/"]')) {
      const slug = sec.id.slice(9);
      let tile = null;
      for (const a of document.querySelectorAll('[data-pf-grid] a.pt')) if (a.getAttribute('href') === '#projects/' + slug) { tile = a; break; }
      const facts = [];
      sec.querySelectorAll('.pf-key > div, .pf-meta > div').forEach((r) => { const k = txt(r.querySelector('dt')), v = txt(r.querySelector('dd')); if (k && v) facts.push([k, v]); });
      const why = sec.querySelector('.pf-item-why');
      if (why) { const k = txt(why.querySelector('.pf-item-why-k')) || 'Why I made it'; facts.push([k, txt(why).slice(k.length).trim()]); }
      const secs = [];
      sec.querySelectorAll('.pf-about-sec, details.pf-fold').forEach((s) => {
        if (s.closest('.classic-demo, .pf-related, .classic-gallery, .pf-listen') || (s.matches('.pf-about-sec') && s.closest('details.pf-fold'))) return;
        const h = s.querySelector('h2, h3');
        const c = s.cloneNode(true);
        c.querySelectorAll('h2, h3, .classic-kind, .classic-bar, .pf-about-links, figure, svg, button, .classic-growth').forEach((x) => x.remove());
        const body = txt(c);
        if (h && body.length > 20) secs.push([txt(h), body]);
      });
      const links = [];
      sec.querySelectorAll('.pf-links a[href], .pf-about-links a[href]').forEach((a) => { if (links.length < 12) links.push([txt(a).replace(/\s*[↗→]$/, ''), a.getAttribute('href')]); });
      const meta = (k) => (facts.find((f) => f[0] === k) || [])[1] || '';
      addDoc({ slug, url: '#projects/' + slug, title: txt(sec.querySelector('h1')), oneline: txt(sec.querySelector('.pf-item-oneline')), cat: (tile && tile.dataset.cat) || meta('Area'), tags: tile ? (tile.dataset.tags || '').split(' ').filter(Boolean) : [], years: meta('Years') || meta('Year'), status: meta('Status'), facts, secs, links, featured: !!sec.querySelector('.pf-key') });
    }
    const home = document.getElementById('home');
    if (home) home.querySelectorAll('p, li, dd').forEach((e) => { const lead = e.firstElementChild && e.firstChild === e.firstElementChild && !/^(A|EM|I)$/.test(e.firstElementChild.tagName) ? txt(e.firstElementChild) : ''; const t = lead ? lead + ': ' + txt(e).slice(lead.length).trim() : txt(e); if (about.length < 8 && t.length > 40 && !e.closest('.pt, .hm-family, nav, .pf-grid, .classic-after')) about.push(t); });
    const m = document.querySelector('a[href^="mailto:"]');
    if (m) email = m.getAttribute('href').slice(7).split('?')[0];
  }
  function finish() {
    for (const d of docs) for (const [tok, w] of d.bag) { if (!vocab.has(tok)) vocab.set(tok, { post: new Map(), idf: 0 }); vocab.get(tok).post.set(d.i, w); }
    for (const e of vocab.values()) e.idf = Math.log(1 + docs.length / e.post.size);
    // A slug word that only one project has is also a name for it ("impactbench", "kairos").
    const owners = new Map();
    for (const d of docs) for (const w of d.slug.split('-')) { if (!owners.has(w)) owners.set(w, []); owners.get(w).push(d); }
    for (const [w, list] of owners) if (list.length === 1 && w.length >= 5 && list[0].names.indexOf(w) < 0 && !bySlug.has(w) && vocab.has(stem(w)) && vocab.get(stem(w)).post.size <= 3) list[0].names.push(w);
  }
  function load() {
    if (!ready) ready = (single ? Promise.resolve().then(fromDOM) : fetch(root + 'search-index.json').then((r) => { if (!r.ok) throw new Error('index ' + r.status); return r.json(); }).then(fromJSON)).then(finish).catch((e) => { ready = null; docs = []; passages = []; vocab.clear(); bySlug.clear(); tagIndex.clear(); tagName.clear(); about = []; throw e; });
    return ready;
  }

  // ── Search ──
  function near(a, b) { // one edit apart
    const s = a.length <= b.length ? a : b, l = s === a ? b : a;
    let i = 0;
    while (i < s.length && s[i] === l[i]) i++;
    return s.length === l.length ? s.slice(i + 1) === l.slice(i + 1) : s.slice(i) === l.slice(i + 1);
  }
  function termMaps(terms) {
    return terms.map((t) => {
      const m = new Map();
      if (vocab.has(t)) m.set(t, 1);
      if (t.length >= 3) for (const tok of vocab.keys()) { if (tok === t) continue; if (tok.startsWith(t)) m.set(tok, 0.75); else if (tok.length >= 5 && t.startsWith(tok)) m.set(tok, 0.6); }
      if (!m.size && t.length >= 5) for (const tok of vocab.keys()) if (Math.abs(tok.length - t.length) <= 1 && near(tok, t)) m.set(tok, 0.5);
      return m;
    });
  }
  function rank(maps, all) {
    const score = new Map(), hit = new Map();
    for (const m of maps) {
      const best = new Map();
      for (const [tok, q] of m) { const e = vocab.get(tok); for (const [d, w] of e.post) { const s = w * e.idf * q; if (s > (best.get(d) || 0)) best.set(d, s); } }
      for (const [d, s] of best) { score.set(d, (score.get(d) || 0) + s); hit.set(d, (hit.get(d) || 0) + 1); }
    }
    const out = [];
    for (const [d, s] of score) { const h = hit.get(d); if (all && h < maps.length) continue; out.push([d, s * (1 + 0.6 * h / maps.length)]); }
    return out.sort((a, b) => b[1] - a[1]);
  }
  function search(q, n) {
    const all = toks(q), kept = all.filter((w) => !STOP.has(w)), terms = (kept.length ? kept : all).map(stem);
    if (!terms.length) return [];
    const maps = termMaps(terms);
    let r = rank(maps, true);
    if (!r.length) r = rank(maps, false);
    const typed = all.join(' ');
    // A project whose name starts with what was typed moves up, most of all when that is the whole name.
    for (const x of r) { let lift = 1; for (const nm of docs[x[0]].names) if (nm.startsWith(typed)) lift = Math.max(lift, 1 + 2 * typed.length / nm.length); x[1] *= lift; }
    r.sort((a, b) => b[1] - a[1]);
    return r.slice(0, n || 7).map(([d]) => docs[d]);
  }

  // ── The guide ──
  const STARTERS = ['What is Ashrit working on now?', 'What has he published?', 'Which projects involve robots?', 'What was his part in the ion-trap network?', 'How do I reach him?'];
  const FACETS = [
    ['who', /\b(who (with|else|did|does|was|were)|with whom|collaborat\w*|team\w*|advis\w*|mentor\w*|co ?authors?|worked with|made with|acknowledg\w*)\b/, /context|acknowledg|team|made it with/i],
    ['contribution', /\b(contribut\w*|role|(your|his|my|ashrits?) part|part (in|of|on)|responsib\w*|what did (you|he|ashrit) (do|build|make)|did (you|he|ashrit) (build|make|write|design))\b/, /contribution|my role|what i (did|built)|my part/i],
    ['result', /\b(results?|outcomes?|findings?|numbers?|metrics?|evidence|how (well|fast|accurate)|performance|accuracy|achiev\w*|succe\w*|did it work)\b/, /strongest result|numbers|metrics|evidence|result/i],
    ['open', /\b(open questions?|unknowns?|whats next|next steps?|future|limitations?|didnt work|did not work|fail\w*|challenges?|still (open|unsolved|unknown)|dont know)\b/, /open question|didn.t work|what.s next|don.t know/i],
    ['why', /\b(why|motivat\w*|inspir\w*|reason)\b/, /why|the problem|the idea/i],
    ['how', /\b(how (does|do|did|is|was)|how it works|architecture|stack|tech\w*|built with|under the hood|implement\w*|pipeline|method\w*)\b/, /how it works|what it does|what i built|what it is|stack/i],
    ['when', /\b(when|what year|which year|status|finished|ongoing|still (running|going|active))\b/, null],
    ['links', /\b(links?|paper|papers|code|repo\w*|github|demo|read more|where can i)\b/, null]
  ];
  const content = (q) => toks(q).filter((w) => !STOP.has(w) && !FILL.has(w)).map(stem);
  const quote = (d, label, text) => ({ t: 'q', text: clip(text, 80), title: d.title, url: d.url, label });
  const item = (d, note) => ({ title: d.title, url: d.url, note: note == null ? d.oneline : note });
  function mention(fq) {
    let best = null, len = 0;
    for (const d of docs) for (const n of d.names) if (n.length > len && fq.indexOf(' ' + n + ' ') >= 0) { best = d; len = n.length; }
    return best;
  }
  // A question that describes a project without naming it exactly ("the ion-trap network").
  function guess(terms) {
    const ts = terms.filter((t) => t.length >= 3);
    if (!ts.length) return null;
    const order = new Map(rank(termMaps(ts), false).slice(0, 30).map(([d], k) => [d, k]));
    let best = null, top = 0, ties = 0, bs = -1e9;
    for (const d of docs) {
      let n = 0;
      for (const t of ts) if (d.own.some((o) => o === t || (t.length >= 4 && o.length >= 4 && (o.startsWith(t) || t.startsWith(o))))) n++;
      if (!n || n < top) continue;
      if (n > top) { top = n; ties = 0; bs = -1e9; }
      ties++;
      const s = (d.featured ? 5 : 0) - (order.has(d.i) ? order.get(d.i) : 40) / 10;
      if (s > bs) { bs = s; best = d; }
    }
    return top >= 2 || (top === 1 && ties === 1) ? best : null;
  }
  function passagesFor(terms, only, n) {
    if (!terms.length) return [];
    const maps = termMaps(terms);
    const idf = maps.map((m) => { let b = 0; for (const [tok, q] of m) b = Math.max(b, vocab.get(tok).idf * q); return b; });
    const mass = idf.reduce((a, b) => a + b, 0);
    if (!mass) return [];
    const prior = new Map(rank(maps, false).slice(0, 40));
    let top = 1;
    for (const v of prior.values()) top = Math.max(top, v);
    const scored = [];
    for (const p of passages) {
      if (only != null && p.d !== only) continue;
      let s = 0, cov = 0;
      maps.forEach((m, k) => { let b = 0; for (const tok of p.set) { const q = m.get(tok); if (q) b = Math.max(b, vocab.get(tok).idf * q); } if (b) { s += b; cov += idf[k]; } });
      if (!s || cov / mass < (terms.length > 1 ? 0.5 : 1)) continue;
      scored.push([p, s * (cov / mass) * (1 + 0.5 * (prior.get(p.d) || 0) / top) * (p.fact ? 1.15 : 1)]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    const out = [], seen = new Map(), texts = new Set();
    for (const [p, s] of scored) {
      if (out.length >= n || s < scored[0][1] * 0.45) break;
      const c = seen.get(p.d) || 0;
      if (c >= (only != null ? n : 1) || texts.has(p.text)) continue;
      seen.set(p.d, c + 1);
      texts.add(p.text);
      out.push(quote(docs[p.d], p.label, p.text));
    }
    return out;
  }
  function facet(d, key, re) {
    if (key === 'links') return d.links.length ? [{ t: 'p', text: 'Links on the ' + d.title + ' page:' }, { t: 'l', items: d.links.slice(0, 8).map(([label, url]) => ({ title: label, url, ext: /^https?:/.test(url) && url.indexOf(root || '\u0000') !== 0 })) }] : [];
    if (key === 'when') return d.years || d.status ? [{ t: 'p', text: d.title + ': ' + [d.years, d.status].filter(Boolean).join(' · ') + '.' }, { t: 'l', items: [item(d)] }] : [];
    const out = [];
    for (const [k, v] of d.facts) if (re.test(k) && out.length < 2) out.push(quote(d, k, v));
    for (const [h, t] of d.secs) if (re.test(h) && out.length < 3) out.push(quote(d, h, first(t, 2)));
    return out;
  }
  const bare = (d) => d.title.replace(/[?!.]+$/, '');
  const followups = (d, used) => [['contribution', 'What was his part in ' + bare(d) + '?'], ['result', 'What is the strongest result of ' + bare(d) + '?'], ['open', 'What is still open in ' + bare(d) + '?'], ['how', 'How does ' + bare(d) + ' work?']].filter((x) => x[0] !== used).slice(0, 3).map((x) => x[1]);
  function answer(q, ctx) {
    const fq = ' ' + toks(q).join(' ') + ' ', terms = content(q), blocks = [];
    let focus = null;
    const say = (text) => blocks.push({ t: 'p', text });
    const list = (ds, note) => blocks.push({ t: 'l', items: ds.map((d) => item(d, note ? note(d) : null)) });
    const done = (chips) => ({ blocks: chips && chips.length ? blocks.concat({ t: 'c', items: chips }) : blocks, focus: focus ? focus.slug : null });
    if (!fq.trim() || (/^ (hi|hello|hey|yo|help|thanks|thank you|ok|okay|cool|test)\b/.test(fq) && terms.length <= 1)) {
      say('Ask about a project, a topic or a result. I answer with passages from this site and link to the page each one comes from.');
      return done(STARTERS);
    }
    if (/\b(who are you|what are you|are you (an? )?(ai|bot|llm|human|real|person)|how do you work|chatgpt|claude|gpt|language model)\b/.test(fq)) {
      say('I am this site’s guide. I find the passages on these pages that answer a question and quote them, with a link to the page. I don’t write new text, so if the site doesn’t say it, neither do I.');
      return done(STARTERS.slice(0, 3));
    }
    if (/\b(contact|email|e mail|reach|get in touch|hire|message (him|ashrit)|talk to (him|ashrit)|write to (him|ashrit))\b/.test(fq)) {
      if (email) { say('You can reach Ashrit at ' + email + '.'); blocks.push({ t: 'l', items: [{ title: email, url: 'mailto:' + email }] }); } else say('This site lists no contact address.');
      return done();
    }
    const hit = FACETS.find((f) => f[1].test(fq));
    focus = mention(fq);
    if (!focus && (hit || /^ (what is|whats|what are|tell me about|describe|explain|summari[sz]e) /.test(fq))) focus = guess(terms);
    if (!focus && ctx && ctx.focus && bySlug.has(ctx.focus) && (/\b(it|its|that|this|they|them|there|same)\b/.test(fq) || (hit && terms.length <= 2))) focus = bySlug.get(ctx.focus);
    if (focus) {
      const own = new Set(toks(focus.title + ' ' + focus.slug.replace(/-/g, ' ')).map(stem));
      let got = hit ? facet(focus, hit[0], hit[2]) : [];
      if (!got.length) got = passagesFor(terms.filter((t) => !own.has(t)), focus.i, 2);
      if (!got.length) {
        if (hit) say('The ' + focus.title + ' page doesn’t answer that directly. Here is what it says.');
        got = (focus.oneline ? [quote(focus, 'In one line', focus.oneline)] : []).concat(focus.facts.filter((f) => /contribution|strongest result/i.test(f[0])).slice(0, 2).map((f) => quote(focus, f[0], f[1])));
      }
      blocks.push(...got);
      return done(followups(focus, hit && hit[0]));
    }
    if (/\b(who is|about (him|ashrit|you|yourself)|background|bio|biography|introduce|education|studied|degree|where (does|did) (he|ashrit|you) (study|work))\b/.test(fq) && about.length) {
      for (const line of about.slice(0, 3)) blocks.push({ t: 'q', text: clip(line, 80), title: 'Home', url: single ? '#home' : root, label: 'About' });
      return done(STARTERS.slice(0, 3));
    }
    if (/\bhow many\b/.test(fq)) {
      const by = new Map();
      for (const d of docs) by.set(d.cat, (by.get(d.cat) || 0) + 1);
      say('There are ' + docs.length + ' projects on this site: ' + [...by].sort((a, b) => b[1] - a[1]).map(([c, n]) => n + ' in ' + c).join(', ') + '.');
      return done(STARTERS.slice(0, 3));
    }
    if (/\b(publications?|published|papers?|journal|peer review\w*)\b/.test(fq)) {
      const pubs = docs.filter((d) => /publish|under review|submitted|preprint/i.test(d.status));
      if (pubs.length) { say('By the status on each page, the work that is published or under review:'); list(pubs.slice(0, 8), (d) => [d.years, d.status].filter(Boolean).join(' · ')); return done(); }
    }
    if (/\b(best|top|favorite|favourite|proudest|featured|selected|highlights?|start with|most important|flagship)\b/.test(fq)) {
      const feat = docs.filter((d) => d.featured);
      if (feat.length) { say('The projects this site puts first:'); list(feat.slice(0, 10)); return done(); }
    }
    if (/\b(now|currently|current|these days|latest|recent|recently|lately|right now|at the moment|working on|up to)\b/.test(fq) && terms.length <= 2) {
      const year = docs.reduce((m, d) => Math.max(m, ...(d.years.match(/\d{4}/g) || [0]).map(Number)), 0);
      const live = docs.filter((d) => d.years.indexOf(String(year)) >= 0 && /progress|daily use|live|deployed|working|under way|ongoing|active/i.test(d.status));
      if (live.length) { say('In progress or in use in ' + year + ', by the status on each page:'); list(live.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0)).slice(0, 8), (d) => d.status + ' · ' + d.oneline); return done(); }
    }
    let tag = null;
    for (const t of terms) for (const k of tagIndex.keys()) if (!tag && (k === t || (t.length >= 4 && (k.startsWith(t) || t.startsWith(k))))) tag = k;
    if (tag && (terms.length <= 2 || /\b(which|list|show|all|any|every|projects?)\b/.test(fq))) {
      const order = new Map(search(q, 60).map((d, k) => [d.slug, k]));
      const ds = tagIndex.get(tag).slice().sort((a, b) => (order.has(a.slug) ? order.get(a.slug) : 99) - (order.has(b.slug) ? order.get(b.slug) : 99));
      say(ds.length + (ds.length === 1 ? ' project is' : ' projects are') + ' filed under ' + tagName.get(tag) + (ds.length > 8 ? '. The closest eight:' : ':'));
      list(ds.slice(0, 8));
      return done();
    }
    const got = passagesFor(terms, null, 3);
    if (got.length) {
      say('The closest passages on this site:');
      blocks.push(...got);
      focus = docs.find((d) => d.url === got[0].url) || null;
      return done(focus ? followups(focus, null).slice(0, 2) : null);
    }
    say('I couldn’t find that on this site. I only answer from what is written here.');
    const close = search(q, 4);
    if (close.length) { say('The closest pages:'); list(close); }
    return done(STARTERS.slice(0, 3));
  }

  // ── The panel ──
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const safe = (u) => (/^(#|https?:|mailto:|\/)/.test(String(u)) ? String(u) : '#');
  const link = (href, text, ext) => { const a = el('a', '', text); a.href = safe(href); if (ext) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } return a; };
  const style = el('style');
  style.textContent = `
.ask-open{appearance:none;display:inline-flex;align-items:center;gap:.55rem;margin-left:auto;padding:.42rem .7rem;border:1px solid var(--rule,#333);border-radius:0;background:transparent;color:var(--muted,#999);font:inherit;font-size:.82rem;line-height:1.2;cursor:pointer}
.ask-open:hover,.ask-open:focus-visible{color:var(--fg,#fff);border-color:#7cc4ff}
.ask-open kbd{font:inherit;font-size:.72rem;padding:0 .32rem;border:1px solid var(--rule,#333);color:var(--muted,#999)}
dialog.ask{width:min(46rem,calc(100vw - 1.5rem));max-width:none;max-height:min(44rem,86vh);max-height:min(44rem,86dvh);margin:7vh auto 0;padding:0;border:1px solid var(--rule,#333);border-radius:0;background:var(--bg,#000);color:var(--fg,#fff);font-size:1rem;line-height:1.5;overflow:hidden}
dialog.ask[open]{display:flex;flex-direction:column}
dialog.ask::backdrop{background:rgba(0,0,0,.74)}
.ask-head{display:flex;align-items:center;gap:.5rem;margin:0;padding:.7rem .9rem;border-bottom:1px solid var(--rule,#333)}
.ask-head input{flex:1;min-width:0;padding:.5rem .2rem;border:0;border-radius:0;background:transparent;color:inherit;font:inherit;font-size:1.05rem;outline:none;appearance:none}
.ask-head input::-webkit-search-cancel-button{display:none}
.ask-head button,.ask-foot button,.ask-chips button{appearance:none;padding:.4rem .65rem;border:1px solid var(--rule,#333);border-radius:0;background:transparent;color:var(--muted,#999);font:inherit;font-size:.82rem;cursor:pointer}
.ask-head button:hover,.ask-foot button:hover,.ask-chips button:hover,.ask-head button:focus-visible,.ask-foot button:focus-visible,.ask-chips button:focus-visible{color:var(--fg,#fff);border-color:#7cc4ff}
.ask-head:focus-within{border-bottom-color:#7cc4ff}
.ask-body{flex:1;min-height:5rem;overflow-y:auto;padding:0 .9rem .6rem;overscroll-behavior:contain}
.ask-q{margin:1rem 0 .5rem auto;width:fit-content;max-width:85%;padding:.5rem .75rem;border:1px solid var(--rule,#333);overflow-wrap:anywhere}
.ask-a{margin:0 0 .5rem;max-width:40rem}
.ask-a p{margin:.5rem 0}
.ask-quote{margin:.6rem 0;padding:.1rem 0 .1rem .85rem;border-left:2px solid #7cc4ff}
.ask-quote blockquote{margin:0;padding:0;border:0;color:var(--fg,#fff);font:inherit;font-style:normal;overflow-wrap:anywhere}
.ask-quote figcaption,.ask-list span,.ask-hit span,.ask-hit small,.ask-wait,.ask-foot{color:var(--muted,#999);font-size:.86rem}
.ask-quote figcaption{margin-top:.3rem}
.ask a{color:#7cc4ff;text-underline-offset:.2em}
.ask a:hover{color:var(--fg,#fff)}
.ask-list{list-style:none;margin:.4rem 0;padding:0;display:grid;gap:.55rem}
.ask-list li{display:grid;gap:.1rem}
.ask-chips{display:flex;flex-wrap:wrap;gap:.4rem;margin:.7rem 0 .2rem}
.ask-chips button{text-align:left;color:var(--fg,#fff)}
.ask-hits{margin:0 -.9rem}
.ask-hit{appearance:none;display:grid;gap:.12rem;width:100%;margin:0;padding:.6rem .9rem;border:0;border-top:1px solid var(--rule,#333);border-radius:0;background:transparent;color:var(--fg,#fff);font:inherit;text-align:left;text-decoration:none;cursor:pointer}
.ask a.ask-hit{color:var(--fg,#fff)}
.ask-hit b{font-weight:600}
.ask-hit span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ask-hit[aria-selected=true],.ask-hit:hover,.ask-hit:focus-visible{background:var(--card,#131118);outline:none}
.ask-hit[aria-selected=true] b,.ask-ask b{color:#7cc4ff}
.ask-wait{margin:.8rem .9rem}
.ask-log .ask-wait{margin:.8rem 0}
.ask-foot{display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin:0;padding:.55rem .9rem;border-top:1px solid var(--rule,#333);font-size:.78rem}
.ask-foot button[hidden]{display:none}
@media (max-width:40rem){dialog.ask{width:100vw;height:100vh;height:100dvh;max-height:none;margin:0;border:0}.ask-open kbd{display:none}.ask-open{padding:.38rem .6rem}}
@media print{.ask-open{display:none}}`;
  document.head.append(style);

  const btn = el('button', 'ask-open');
  btn.type = 'button';
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.append(el('span', '', 'Search or ask'), el('kbd', '', '/'));
  const nav = header.querySelector('nav');
  if (nav) nav.after(btn); else header.append(btn);

  const dlg = el('dialog', 'ask');
  dlg.setAttribute('aria-label', 'Search this site or ask its guide');
  const form = el('form', 'ask-head');
  form.noValidate = true;
  const input = el('input');
  input.type = 'search';
  input.maxLength = 300;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('enterkeyhint', 'search');
  input.setAttribute('aria-label', 'Search projects or ask a question');
  input.placeholder = 'Search projects or ask a question';
  const shut = el('button', '', 'Close');
  shut.type = 'button';
  form.append(input, shut);
  const body = el('div', 'ask-body'), log = el('div', 'ask-log'), hits = el('div', 'ask-hits');
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', 'Conversation with the site guide');
  hits.setAttribute('role', 'listbox');
  hits.setAttribute('aria-label', 'Matching projects');
  body.append(log, hits);
  const foot = el('div', 'ask-foot'), wipe = el('button', '', 'Clear');
  wipe.type = 'button';
  wipe.hidden = true;
  foot.append(el('span', '', 'Answers are passages from this site, linked to their page. Nothing is generated.'), wipe);
  dlg.append(form, body, foot);
  document.body.append(dlg);

  const KEY = 'ask-chat';
  let chat = [], sel = -1, tick = 0;
  try {
    const old = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    if (Array.isArray(old)) chat = old.filter((t) => t && typeof t.q === 'string' && Array.isArray(t.blocks)).slice(-12);
  } catch (e) { chat = []; }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(chat)); } catch (e) { /* private mode */ } };
  function draw(turn) {
    const q = el('p', 'ask-q', turn.q), a = el('div', 'ask-a');
    for (const b of turn.blocks) {
      if (!b || typeof b !== 'object') continue;
      if (b.t === 'p') a.append(el('p', '', String(b.text)));
      else if (b.t === 'q') {
        const f = el('figure', 'ask-quote'), c = el('figcaption');
        f.append(el('blockquote', '', String(b.text)));
        c.append(link(b.url, String(b.title) + ' →'), document.createTextNode(b.label ? ' · ' + b.label : ''));
        f.append(c);
        a.append(f);
      } else if (b.t === 'l' && Array.isArray(b.items)) {
        const ul = el('ul', 'ask-list');
        for (const it of b.items) { const li = el('li'); li.append(link(it.url, String(it.title) + (it.ext ? ' ↗' : ''), it.ext)); if (it.note) li.append(el('span', '', String(it.note))); ul.append(li); }
        a.append(ul);
      } else if (b.t === 'c' && Array.isArray(b.items)) {
        const row = el('div', 'ask-chips');
        for (const s of b.items) { const c = el('button', '', String(s)); c.type = 'button'; c.addEventListener('click', () => send(String(s))); row.append(c); }
        a.append(row);
      }
    }
    log.append(q, a);
    wipe.hidden = false;
    return q;
  }
  function intro() {
    hits.textContent = '';
    const row = el('div', 'ask-chips');
    row.style.margin = '.9rem';
    for (const s of STARTERS) { const c = el('button', '', s); c.type = 'button'; c.addEventListener('click', () => send(s)); row.append(c); }
    hits.append(row);
  }
  function send(text) {
    const q = String(text || '').trim().slice(0, 300);
    if (!q) return;
    input.value = '';
    hits.textContent = '';
    sel = -1;
    tick++;
    const mine = el('p', 'ask-q', q), wait = el('p', 'ask-wait', 'Looking…');
    log.append(mine, wait);
    body.scrollTop = body.scrollHeight;
    load().then(() => {
      mine.remove();
      wait.remove();
      const r = answer(q, { focus: chat.length ? chat[chat.length - 1].focus : null });
      const turn = { q, blocks: r.blocks, focus: r.focus };
      chat.push(turn);
      if (chat.length > 12) chat.shift();
      save();
      const top = draw(turn);
      body.scrollTop = Math.max(0, top.offsetTop - 8);
      input.placeholder = 'Ask a follow-up, or search';
      input.focus();
    }, () => { wait.textContent = 'The guide could not load. Check your connection and try again.'; });
  }
  function showHits(q) {
    hits.textContent = '';
    const row = el('button', 'ask-hit ask-ask');
    row.type = 'button';
    row.setAttribute('role', 'option');
    row.append(el('b', '', 'Ask the guide'), el('span', '', q.trim().slice(0, 300)));
    row.addEventListener('click', () => send(input.value));
    hits.append(row);
    const found = search(q, 7);
    for (const d of found) {
      const a = link(d.url, '');
      a.className = 'ask-hit';
      a.setAttribute('role', 'option');
      a.append(el('b', '', d.title), el('span', '', d.oneline), el('small', '', [d.cat, d.years, d.status].filter(Boolean).join(' · ')));
      hits.append(a);
    }
    if (!found.length) hits.append(el('p', 'ask-wait', 'No project matches. Press Enter to ask the guide.'));
    body.scrollTop = body.scrollHeight;
  }
  input.addEventListener('input', () => {
    const q = input.value, id = ++tick;
    sel = -1;
    if (!q.trim()) { hits.textContent = ''; if (!chat.length) intro(); return; }
    load().then(() => { if (id === tick) showHits(q); }, () => { if (id !== tick) return; hits.textContent = ''; hits.append(el('p', 'ask-wait', 'Search could not load. Check your connection and try again.')); });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const opts = hits.querySelectorAll('[role=option]');
    if (!opts.length) return;
    e.preventDefault();
    sel = e.key === 'ArrowDown' ? (sel + 1) % opts.length : (sel <= 0 ? opts.length : sel) - 1;
    opts.forEach((o, i) => o.setAttribute('aria-selected', String(i === sel)));
    opts[sel].scrollIntoView({ block: 'nearest' });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const opts = hits.querySelectorAll('[role=option]');
    if (sel > 0 && opts[sel]) opts[sel].click(); else send(input.value);
  });
  function open() {
    if (dlg.open) return;
    dlg.showModal();
    if (!log.children.length) chat.forEach(draw);
    if (!chat.length && !input.value) intro();
    body.scrollTop = body.scrollHeight;
    input.focus();
    load().catch(() => {});
  }
  btn.addEventListener('click', open);
  shut.addEventListener('click', () => dlg.close());
  wipe.addEventListener('click', () => { chat = []; save(); log.textContent = ''; wipe.hidden = true; input.value = ''; input.placeholder = 'Search projects or ask a question'; intro(); input.focus(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  // In the one-file copy a project link changes the hash. Close the panel so the page is visible.
  addEventListener('hashchange', () => { if (dlg.open) dlg.close(); });
  addEventListener('click', (e) => {
    if (!dlg.open || !e.target || !e.target.closest) return;
    const a = e.target.closest('dialog.ask a[href]');
    if (a && a.getAttribute('href').charAt(0) === '#') setTimeout(() => { if (dlg.open) dlg.close(); }, 0);
  }, true);
  // Escape always closes the panel, whatever else on the page listens for it.
  addEventListener('keydown', (e) => { if (dlg.open && e.key === 'Escape') { e.preventDefault(); dlg.close(); } }, true);
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || dlg.open) return;
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
    const slash = e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey;
    const k = (e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    if (slash || k) { e.preventDefault(); open(); }
  });
  // For tests and for anyone who wants to script it.
  window.askSite = { ready: load, search: (q, n) => search(q, n).map((d) => d.slug), ask: (q, ctx) => answer(q, ctx || {}), open };
})();
