/* ============================================================
   Computer Wiki — 서비스 운영 교과서
   #            첫 화면: 시스템 지도 → 학습 경로 → 장애 상황
   #ch5         장 화면: 미니 지도와 목차 | 도식 먼저, 원문은 접어서
   #ch5/s5-3    장 화면의 특정 절
   ============================================================ */
import { h, inl, renderViz } from './ops-viz.js?v=2';
import { render as md, inline, listItems } from './ops-md.js?v=2';
import { buildMap, buildRim, placesOf, NODES, LANES, RIM, CLOUD } from './ops-map.js?v=2';

const $ = (q, r = document) => r.querySelector(q);
const app = $('#app');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 테마 ---------- */

/* ---------- 데이터 ---------- */
const BOOK = await fetch('./ops/data/book.json').then((r) => r.json());
const CH = new Map(BOOK.chapters.map((c) => [c.id, c]));
const SIM = new Map(BOOK.sims.map((s) => [s.id, s]));
const PART = new Map(BOOK.parts.map((p) => [p.id, p]));
const vizCache = new Map();
async function vizOf(id) {
  if (!vizCache.has(id)) vizCache.set(id, fetch(`./ops/data/viz/${id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return vizCache.get(id);
}
const chTitle = (c) => (c.n ? `${c.n}장 ` : '') + c.title;
const chById = (n) => CH.get('ch' + n);
const simHref = (id) => `sim.html#${id}`;
const VISIT = 'cawiki-ops-read';
const readSet = (() => { try { return new Set(JSON.parse(localStorage.getItem(VISIT) || '[]')); } catch (e) { return new Set(); } })();
const markRead = (id) => { readSet.add(id); try { localStorage.setItem(VISIT, JSON.stringify([...readSet])); } catch (e) { /* 무시 */ } };

/* 지도 위치 → 장 번호 목록 */
function chaptersAt(place) {
  if (NODES[place]) return NODES[place].chs;
  const l = LANES.find((x) => x.id === place); if (l) return l.chs;
  const r = RIM.find((x) => x.id === place); if (r) return r.chs;
  if (place === 'cloud') return CLOUD.chs;
  return [];
}
function placeLabel(place) {
  return NODES[place]?.label || LANES.find((x) => x.id === place)?.label || RIM.find((x) => x.id === place)?.label || (place === 'cloud' ? CLOUD.label : '');
}
/* 상자별 장애 상황 (상황의 첫 장이 그 상자에 있을 때) */
const simsByPlace = {};
for (const sm of BOOK.sims) {
  const places = sm.map === 'front' ? ['browser'] : placesOf(sm.chs[0]).filter((p) => NODES[p]);
  for (const p of places) (simsByPlace[p] ||= []).push(sm);
}

/* ---------- 라우터 ---------- */
let cleanup = [];
function route() {
  cleanup.forEach((f) => f()); cleanup = [];
  const [id, sec] = location.hash.replace(/^#/, '').split('/');
  if (id && CH.has(id)) renderChapter(CH.get(id), sec);
  else renderHome(id);
}
addEventListener('hashchange', route);
route();
window.__cawikiBooted && window.__cawikiBooted();

/* ============================================================
   첫 화면
   ============================================================ */
function renderHome(anchor) {
  document.title = '서비스 운영 교과서 — Computer Wiki';
  app.replaceChildren();
  app.className = 'home';

  /* 히어로 */
  app.append(h('section', { class: 'hero' }, h('div', { class: 'wrap' }, [
    h('p', { class: 'eyebrow', text: '대규모 서비스 운영 교과서' }),
    h('h1', { html: '요청 하나가 지나가는 길을<br>한 장의 지도로 배웁니다' }),
    h('p', { class: 'lede', html: '36개 장이 모두 이 지도의 어느 한 곳을 설명합니다. <b>상자를 누르면</b> 그 상자의 장이 열리고, <b class="simmark">숫자</b>가 붙은 상자는 그곳에서 일어나는 장애를 시뮬레이터로 재생할 수 있습니다.' }),
  ])));

  /* 지도 패널 */
  const info = h('aside', { class: 'mapinfo', 'aria-live': 'polite' });
  const cap = h('p', { class: 'journeycap', 'aria-live': 'polite' });
  const playBtn = h('button', { type: 'button', class: 'btn primary play', html: '<span aria-hidden="true">▶</span> 요청 하나의 여정 재생' });
  const svg = buildMap({
    sims: simsByPlace,
    onPick: (p) => pick(p),
    onHover: (p) => showInfo(p),
  });
  const rim = buildRim({ onPick: (p) => pick(p) });
  rim.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-place]'); if (b) showInfo(b.dataset.place); });
  rim.addEventListener('focusin', (e) => { const b = e.target.closest('[data-place]'); if (b) showInfo(b.dataset.place); });

  function pick(p) {
    const chs = chaptersAt(p);
    if (chs.length === 1) location.hash = 'ch' + chs[0];
    else { showInfo(p, true); info.querySelector('a')?.focus(); }
  }
  function showInfo(p, sticky) {
    if (!p) { if (!info.dataset.sticky) defaultInfo(); return; }
    info.dataset.sticky = sticky ? '1' : '';
    const chs = chaptersAt(p).map(chById).filter(Boolean);
    const sims = simsByPlace[p] || BOOK.sims.filter((sm) => chaptersAt(p).includes(sm.chs[0]));
    info.replaceChildren(
      h('p', { class: 'mi-kicker', text: '지도의 이 자리' }),
      h('h3', { text: placeLabel(p) }),
      h('ul', { class: 'mi-chs' }, chs.map((c) => h('li', {}, h('a', { href: '#' + c.id }, [h('span', { class: 'n', text: c.n + '장' }), h('span', { text: c.title })])))),
      sims.length ? h('p', { class: 'mi-kicker', text: '여기서 일어나는 장애' }) : null,
      sims.length ? h('ul', { class: 'mi-sims' }, sims.map((sm) => h('li', {}, h('a', { href: simHref(sm.id), class: 'simlink' }, [h('span', { class: 'n', text: sm.no }), h('span', { text: sm.title })])))) : null,
    );
  }
  function defaultInfo() {
    info.replaceChildren(
      h('p', { class: 'mi-kicker', text: '지도 읽는 법' }),
      h('h3', { text: '왼쪽에서 오른쪽으로' }),
      h('ol', { class: 'mi-how' }, [
        h('li', { html: '사용자의 <b>브라우저</b>가 요청을 보냅니다.' }),
        h('li', { html: '<b>DNS</b>로 주소를 찾고, 네 개의 <b>차선</b>(계층, IP, TCP, HTTPS)을 따라 달립니다.' }),
        h('li', { html: '<b>로드밸런서</b>가 서버 한 대를 고르고, <b>앱 서버</b>가 캐시·DB·큐에서 답을 모읍니다.' }),
        h('li', { html: '아래 띠의 일곱 가지는 <b>모든 상자를 감싸는</b> 운영의 일입니다.' }),
      ]),
      h('p', { class: 'mi-tip', text: '상자에 마우스를 올리면 그 상자를 다루는 장과 장애가 여기에 나옵니다.' }),
    );
  }
  defaultInfo();

  let stop = null;
  playBtn.addEventListener('click', () => {
    if (stop) { stop(); stop = null; playBtn.innerHTML = '<span aria-hidden="true">▶</span> 요청 하나의 여정 재생'; cap.replaceChildren(); return; }
    playBtn.innerHTML = '<span aria-hidden="true">■</span> 멈추기';
    stop = svg.playJourney((st, i) => {
      if (!st) { stop = null; playBtn.innerHTML = '<span aria-hidden="true">▶</span> 다시 재생'; cap.replaceChildren(h('span', { text: '이 문장의 단어 하나하나가 이 책의 장입니다. ' }), h('a', { href: '#ch23', text: '23장 종합: 요청 하나의 여정 →' })); return; }
      const c = chById(st.ch);
      cap.replaceChildren(h('span', { class: 'step', text: String(i + 1).padStart(2, '0') }), h('span', { text: st.text }), h('a', { href: '#' + c.id, text: `${c.n}장 →` }));
    });
  });
  cleanup.push(() => stop && stop());

  app.append(h('section', { class: 'mapsec', id: 'map' }, h('div', { class: 'wrap wide' }, [
    h('div', { class: 'mapgrid' }, [
      h('div', { class: 'mapcard' }, [
        h('div', { class: 'maphead' }, [h('h2', { text: '시스템 지도' }), playBtn]),
        h('div', { class: 'mapscroll' }, svg),
        cap,
        h('p', { class: 'rimhead', text: '모든 상자를 감싸는 것' }),
        rim,
      ]),
      info,
    ]),
  ])));

  /* 학습 경로 */
  const path = h('div', { class: 'parts' });
  const intro = CH.get('intro');
  path.append(h('a', { class: 'startcard', href: '#intro' }, [h('span', { class: 'k', text: '처음이라면' }), h('b', { text: '들어가며' }), h('span', { text: '이 책의 구조와 읽는 순서' })]));
  for (const p of BOOK.parts) {
    const row = h('section', { class: 'part', id: p.id }, [
      h('header', {}, [h('span', { class: 'pn', text: p.n + '부' }), h('h3', { text: p.title }), h('p', { text: p.q })]),
      h('ol', { class: 'chips' }, p.chs.map((n) => {
        const c = typeof n === 'number' ? chById(n) : CH.get(n);
        if (!c) return null;
        const li = h('li', {}, h('a', { href: '#' + c.id, class: 'chip' + (readSet.has(c.id) ? ' read' : '') }, [
          h('span', { class: 'cn', text: c.n ? String(c.n) : '+' }),
          h('span', { class: 'ct', text: c.title }),
          c.sims.length ? h('span', { class: 'cs', title: '장애 시뮬레이터 상황 있음', text: '장애 ' + c.sims.length }) : null,
        ]));
        vizOf(c.id).then((v) => { if (v?.hook) li.querySelector('a').append(h('span', { class: 'ch', text: v.hook })); });
        return li;
      })),
    ]);
    path.append(row);
  }
  path.append(h('a', { class: 'startcard end', href: '#appendix' }, [h('span', { class: 'k', text: '다 읽었다면' }), h('b', { text: '부록' }), h('span', { text: '용어집과 학습 로드맵' })]));
  app.append(h('section', { class: 'pathsec', id: 'path' }, h('div', { class: 'wrap wide' }, [
    h('div', { class: 'sechead' }, [h('h2', { text: '학습 경로' }), h('p', { text: '일곱 부가 지도의 안쪽에서 바깥쪽으로 쌓입니다. 1부는 상자 한 대의 속, 2~3부는 상자 사이의 길, 4~5부는 상자가 많아질 때, 6부는 사용자 쪽, 7부는 고장 난 곳을 찾는 법입니다.' })]),
    path,
  ])));

  /* 장애 상황 */
  const sims = [...BOOK.sims].sort((a, b) => a.no - b.no);
  app.append(h('section', { class: 'simsec', id: 'sims' }, h('div', { class: 'wrap wide' }, [
    h('div', { class: 'sechead' }, [h('h2', { text: `장애 상황 ${sims.length}가지` }), h('p', { html: '증상이 생긴 순간부터 원인을 확인하고 고칠 때까지를 지도 위에서 재생합니다. 상황 번호는 장 번호와 같습니다. <a href="sim.html" class="simlink">시뮬레이터 열기 →</a>' })]),
    h('ol', { class: 'simgrid' }, sims.map((sm) => h('li', {}, h('a', { href: simHref(sm.id), class: 'simcard' }, [
      h('span', { class: 'sn', text: String(sm.no).padStart(2, '0') }),
      h('b', { text: sm.title }),
      h('span', { class: 'sc', text: '교과서 ' + sm.chs.map((n) => n + '장').join(' · ') + (sm.map === 'front' ? ' · 브라우저 쪽' : '') }),
    ])))),
  ])));

  if (anchor && $('#' + anchor)) $('#' + anchor).scrollIntoView();
  else scrollTo(0, 0);
}

/* ============================================================
   장 화면
   ============================================================ */
async function renderChapter(c, secId) {
  document.title = chTitle(c) + ' — 서비스 운영 교과서 · Computer Wiki';
  app.className = 'chapter';
  app.replaceChildren(h('p', { class: 'loading', text: '불러오는 중…' }));
  const viz = (await vizOf(c.id)) || { sections: {} };
  markRead(c.id);
  const idx = BOOK.chapters.indexOf(c);
  const prev = BOOK.chapters[idx - 1], next = BOOK.chapters[idx + 1];
  const part = PART.get(c.part);
  const focus = c.n ? placesOf(c.n) : [];

  /* 왼쪽 레일: 미니 지도 + 목차 */
  const toc = h('ol', { class: 'toc' });
  const rail = h('aside', { class: 'rail' }, [
    h('a', { class: 'railmap', href: '#map', title: '전체 지도로' }, [
      buildMap({ mini: true, focus }),
      buildRim({ mini: true, focus }),
      h('span', { class: 'railcap', text: focus.length ? '지도에서 이 장의 자리 · 전체 지도로' : '전체 지도로' }),
    ]),
    h('nav', { 'aria-label': '이 장의 절' }, [h('p', { class: 'railk', text: '이 장의 절' }), toc]),
  ]);

  /* 본문 */
  const art = h('article', { class: 'doc' });
  art.append(h('header', { class: 'dochead' }, [
    h('p', { class: 'eyebrow' }, [part ? h('a', { href: '#' + part.id, text: `${part.n}부 ${part.title}` }) : h('a', { href: '#', text: '교과서' }), c.n ? h('span', { text: ` · ${c.n}장` }) : null]),
    h('h1', { text: c.title }),
    viz.hook ? h('p', { class: 'hook', html: inl(viz.hook) }) : null,
  ]));

  /* 부 소개(6부, 7부)는 그 부의 첫 장 앞에 */
  if (part?.intro && part.chs[0] === c.n) {
    art.append(h('details', { class: 'partintro' }, [h('summary', { text: part.intro.title }), h('div', { class: 'prose', html: md(part.intro.md + '\n\n' + part.intro.sections.map((s) => `#### ${s.title}\n\n${s.md}`).join('\n\n')) })]));
  }
  if (c.lead.trim()) art.append(h('div', { class: 'prose lead', html: md(c.lead) }));

  /* 시뮬레이터로 가는 큰 버튼 */
  const simBox = c.sims.length ? h('div', { class: 'simcta' }, c.sims.map((id) => {
    const sm = SIM.get(id);
    return h('a', { href: simHref(id), class: 'simbtn' }, [
      h('span', { class: 'sk', text: `장애 시뮬레이터 · ${sm.no}번 상황` }),
      h('b', { text: sm.title }),
      h('span', { class: 'sgo', html: '지도 위에서 재생하기 <span aria-hidden="true">→</span>' }),
    ]);
  })) : null;

  for (const sec of c.sections) {
    const el = h('section', { class: 'sec k-' + sec.kind, id: sec.id });
    const title = h('h2', {}, [sec.num ? h('span', { class: 'num', text: sec.num }) : null, sec.title]);
    el.append(title);
    toc.append(h('li', { class: 'k-' + sec.kind }, h('a', { href: `#${c.id}/${sec.id}`, 'data-sec': sec.id }, [sec.num ? h('span', { class: 'num', text: sec.num }) : null, h('span', { text: sec.title })])));

    if (sec.kind === 'where' && c.where && c.where.pos) {
      el.append(whereCard(c));
      if (simBox) el.append(simBox);
    } else if (sec.kind === 'summary') {
      const items = listItems(sec.md);
      el.append(items.length ? h('ol', { class: 'sumcards' }, items.map((t) => h('li', { html: inline(t) }))) : h('div', { class: 'prose', html: md(sec.md) }));
    } else if (sec.kind === 'interview') {
      const items = listItems(sec.md);
      el.append(h('ol', { class: 'qa' }, items.map((t) => {
        const m = /^(.*?[?？])\s*\((.*)\)\s*$/.exec(t);
        return h('li', {}, m ? h('details', {}, [h('summary', { html: inline(m[1]) }), h('p', { html: '힌트: ' + inline(m[2]) })]) : h('p', { html: inline(t) }));
      })));
      el.append(h('p', { class: 'qatip', text: '답을 소리 내어 설명할 수 있으면 이 장은 끝난 것입니다.' }));
    } else {
      const list = (viz.sections || {})[sec.id] || [];
      const figs = list.map(renderViz).filter(Boolean);
      if (figs.length) el.append(h('div', { class: 'vizlist' }, figs));
      if (sec.md.trim()) {
        const d = h('details', { class: 'orig' }, [h('summary', {}, [h('span', { text: figs.length ? '본문 읽기' : '본문' }), h('span', { class: 'len', text: `${Math.max(1, Math.round(sec.md.length / 500))}분` })]), h('div', { class: 'prose', html: md(sec.md) })]);
        if (!figs.length) d.open = true;
        el.append(d);
      }
      if (sec.kind === 'where' && simBox) el.append(simBox);
    }
    art.append(el);
  }

  /* 앞뒤 장 */
  art.append(h('nav', { class: 'pager', 'aria-label': '앞뒤 장' }, [
    prev ? h('a', { href: '#' + prev.id, class: 'prev' }, [h('span', { text: '← 이전' }), h('b', { text: chTitle(prev) })]) : h('span'),
    next ? h('a', { href: '#' + next.id, class: 'next' }, [h('span', { text: '다음 →' }), h('b', { text: chTitle(next) })]) : h('a', { href: '#', class: 'next' }, [h('span', { text: '처음으로' }), h('b', { text: '시스템 지도' })]),
  ]));

  app.replaceChildren(h('div', { class: 'wrap wide chapgrid' }, [rail, art]));

  /* 절 이동: 레일 목차 → 스크롤 (해시는 장 단위만 유지) */
  toc.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-sec]'); if (!a) return;
    e.preventDefault();
    const t = document.getElementById(a.dataset.sec);
    t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    history.replaceState(null, '', `#${c.id}/${a.dataset.sec}`);
  });
  if (secId && document.getElementById(secId)) document.getElementById(secId).scrollIntoView();
  else scrollTo(0, 0);

  /* 지금 읽는 절 표시 */
  const links = new Map([...toc.querySelectorAll('a[data-sec]')].map((a) => [a.dataset.sec, a]));
  const io = new IntersectionObserver((ents) => {
    for (const en of ents) if (en.isIntersecting) {
      links.forEach((a) => a.classList.remove('on'));
      const a = links.get(en.target.id);
      if (a) { a.classList.add('on'); a.scrollIntoView({ block: 'nearest' }); }
    }
  }, { rootMargin: '-20% 0px -70% 0px' });
  art.querySelectorAll('section.sec').forEach((s) => io.observe(s));
  cleanup.push(() => io.disconnect());
}

/* "지도에서 이 장의 위치" 카드 */
function whereCard(c) {
  const w = c.where;
  const cell = (k, label, body, cls) => body ? h('div', { class: 'wc ' + cls }, [h('span', { class: 'wk', text: label }), h('p', { html: inline(body) })]) : null;
  const first = w.first ? h('div', { class: 'wc first' }, [h('span', { class: 'wk', text: '먼저 볼 것' }), h('ul', { class: 'firstcmds' }, (w.first.match(/`[^`]+`(\([^)]*\))?/g) || []).map((t) => h('li', { html: inline(t) })))]) : null;
  return h('div', { class: 'where' }, [
    w.strip ? h('pre', { class: 'wstrip', text: w.strip }) : null,
    h('div', { class: 'wgrid' }, [
      cell('pos', '위치', w.pos, 'pos'),
      cell('link', '이어진 곳', w.link, 'link'),
      cell('fail', '고장 나면', w.fail, 'fail'),
      first && first.querySelector('li') ? first : cell('first', '먼저 볼 것', w.first, 'first'),
    ]),
  ]);
}
