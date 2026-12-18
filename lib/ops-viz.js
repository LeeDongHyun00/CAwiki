/* ============================================================
   CAwiki 운영 교과서 — 도식 렌더러
   절마다 적힌 도식 명세(JSON)를 HTML/SVG로 그린다.
   명세 규격: docs/ops-viz-spec.md
   ============================================================ */

const NS = 'http://www.w3.org/2000/svg';
export function h(tag, attrs, kids) {
  const n = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  if (kids) for (const c of [].concat(kids)) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}
function s(tag, attrs, kids) {
  const n = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  if (kids) for (const c of [].concat(kids)) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

/* 짧은 인라인 서식: `코드`, **굵게** 만 허용 (명세의 글은 짧다) */
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function inl(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}
const tone = (t) => (t ? ' tone-' + t : '');
const txt = (tag, cls, t) => (t ? h(tag, { class: cls, html: inl(t) }) : null);

function frame(spec, kind, body) {
  return h('figure', { class: 'viz viz-' + kind }, [
    spec.title ? h('figcaption', { class: 'vtitle', html: inl(spec.title) }) : null,
    body,
    spec.caption ? h('p', { class: 'vcap', html: inl(spec.caption) }) : null,
  ]);
}

/* ---------- flow: 왼쪽에서 오른쪽(또는 위에서 아래)으로 이어지는 단계 ---------- */
function flow(spec) {
  const ol = h('ol', { class: 'flow' + (spec.dir === 'v' ? ' v' : '') });
  spec.nodes.forEach((n, i) => {
    if (i > 0) {
      const lab = spec.nodes[i - 1].edge;
      ol.append(h('li', { class: 'farrow', 'aria-hidden': lab ? null : 'true' }, [h('i'), lab ? h('span', { html: inl(lab) }) : null]));
    }
    ol.append(h('li', { class: 'fnode' + tone(n.tone) }, [txt('b', '', n.label), txt('span', '', n.sub)]));
  });
  return frame(spec, 'flow', ol);
}

/* ---------- branch: 한 곳에서 여러 곳으로 갈라짐 ---------- */
function branch(spec) {
  const left = h('div', { class: 'bhub' + tone(spec.from.tone) }, [txt('b', '', spec.from.label), txt('span', '', spec.from.sub)]);
  const right = h('ul', { class: 'bto' }, spec.to.map((n) =>
    h('li', { class: tone(n.tone).trim() || null }, [n.edge ? h('em', { html: inl(n.edge) }) : null, h('div', { class: 'bnode' }, [txt('b', '', n.label), txt('span', '', n.sub)])])));
  return frame(spec, 'branch', h('div', { class: 'branch' }, [left, right]));
}

/* ---------- layers: 위아래로 쌓인 층 ---------- */
function layers(spec) {
  return frame(spec, 'layers', h('ol', { class: 'layers' }, spec.items.map((it, i) =>
    h('li', { class: 'layer' + tone(it.tone), style: `--i:${i};--n:${spec.items.length}` }, [
      it.tag ? h('span', { class: 'ltag', html: inl(it.tag) }) : null,
      h('div', {}, [txt('b', '', it.label), txt('span', '', it.sub)]),
    ]))));
}

/* ---------- seq: 주고받는 순서(시퀀스 다이어그램) ---------- */
function seq(spec) {
  const A = spec.actors, n = A.length;
  const colW = 190, padX = 30, top = 54, rowH = 46;
  const W = padX * 2 + colW * (n - 1) + 120;
  const x = (a) => padX + 60 + colW * A.indexOf(a);
  const H = top + rowH * spec.steps.length + 24;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'seqsvg', role: 'img', 'aria-label': spec.title || '주고받는 순서', style: `max-width:${Math.round(W * 1.12)}px` });
  const defs = s('defs', {}, [s('marker', { id: 'sq-arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, [s('path', { d: 'M0 0 L10 5 L0 10 z', class: 'sq-head' })])]);
  svg.append(defs);
  A.forEach((a) => {
    svg.append(s('line', { x1: x(a), y1: 40, x2: x(a), y2: H - 8, class: 'sq-life' }));
    const w = Math.max(70, a.length * 13 + 24);
    svg.append(s('rect', { x: x(a) - w / 2, y: 8, width: w, height: 30, rx: 2, class: 'sq-actor' }));
    svg.append(s('text', { x: x(a), y: 28, class: 'sq-alab', 'text-anchor': 'middle' }, a));
  });
  spec.steps.forEach((st, i) => {
    const y = top + rowH * i + 20;
    const cls = 'sq-msg' + (st.tone ? ' t-' + st.tone : '') + (st.dashed ? ' dashed' : '');
    if (st.note) {
      const ax = x(st.at || st.from || A[0]);
      const w = Math.min(W - 20, Math.max(120, st.note.length * 12.5 + 24));
      const nx = Math.max(10, Math.min(W - w - 10, ax - w / 2));
      svg.append(s('rect', { x: nx, y: y - 16, width: w, height: 26, rx: 2, class: 'sq-note' + (st.tone ? ' t-' + st.tone : '') }));
      svg.append(s('text', { x: nx + w / 2, y: y + 2, 'text-anchor': 'middle', class: 'sq-ntxt' }, st.note));
      return;
    }
    const x1 = x(st.from), x2 = x(st.to);
    if (x1 === x2) {
      svg.append(s('path', { d: `M${x1} ${y - 6} h40 v16 h-38`, class: cls, 'marker-end': 'url(#sq-arr)', fill: 'none' }));
      svg.append(s('text', { x: x1 + 48, y: y + 6, class: 'sq-lab' }, st.label));
      return;
    }
    svg.append(s('line', { x1, y1: y + 6, x2: x2 + (x2 > x1 ? -3 : 3), y2: y + 6, class: cls, 'marker-end': 'url(#sq-arr)' }));
    svg.append(s('text', { x: (x1 + x2) / 2, y: y - 2, 'text-anchor': 'middle', class: 'sq-lab' + (st.tone ? ' t-' + st.tone : '') }, st.label));
  });
  return frame(spec, 'seq', h('div', { class: 'seqwrap' }, svg));
}

/* ---------- compare: 나란히 비교 ---------- */
function compare(spec) {
  return frame(spec, 'compare', h('div', { class: 'compare', style: `--cols:${spec.cols.length}` }, spec.cols.map((c) =>
    h('section', { class: 'ccol' + tone(c.tone) }, [
      h('header', {}, [txt('b', '', c.title), txt('span', '', c.sub)]),
      h('ul', {}, (c.points || []).map((p) => h('li', { html: inl(p) }))),
      c.foot ? h('footer', { html: inl(c.foot) }) : null,
    ]))));
}

/* ---------- matrix: 항목 × 기준 표 (O, X, △ 는 기호로) ---------- */
const MARK = { O: ['ok', '●'], X: ['bad', '✕'], '△': ['warn', '▲'], '✓': ['ok', '●'], '✗': ['bad', '✕'] };
function matrix(spec) {
  const t = h('table', { class: 'matrix' });
  t.append(h('thead', {}, h('tr', {}, spec.headers.map((c) => h('th', { html: inl(c) })))));
  t.append(h('tbody', {}, spec.rows.map((r) => h('tr', {}, r.map((c, j) => {
    const m = MARK[String(c).trim()];
    if (m) return h('td', { class: 'mk ' + m[0] }, [h('span', { 'aria-hidden': 'true' }, m[1]), h('span', { class: 'sr' }, c)]);
    return h(j === 0 ? 'th' : 'td', { html: inl(c) });
  })))));
  return frame(spec, 'matrix', h('div', { class: 'mwrap' }, t));
}

/* ---------- scale: 크기 비교 막대 (로그 눈금) ---------- */
function scale(spec) {
  const vals = spec.items.map((i) => Math.max(1e-12, Number(i.value)));
  const lg = spec.linear ? (v) => v : (v) => Math.log10(v);
  const lo = spec.linear ? 0 : Math.min(...vals.map(lg)) - 0.6, hi = Math.max(...vals.map(lg));
  return frame(spec, 'scale', h('ul', { class: 'scale' }, spec.items.map((it, i) =>
    h('li', { class: tone(it.tone).trim() || null }, [
      h('span', { class: 'slab', html: inl(it.label) }),
      h('span', { class: 'sbar' }, h('i', { style: `--w:${Math.max(2, ((lg(vals[i]) - lo) / (hi - lo || 1)) * 100).toFixed(1)}%` })),
      h('span', { class: 'sval', html: inl(it.display ?? String(it.value)) }),
    ]))));
}

/* ---------- cycle: 되풀이되는 고리 ---------- */
function cycle(spec) {
  const n = spec.items.length, R = 120, cx = 200, cy = 160;
  const svg = s('svg', { viewBox: '0 0 400 320', class: 'cysvg', role: 'img', 'aria-label': spec.title || '순환' });
  svg.append(s('defs', {}, [s('marker', { id: 'cy-arr', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, [s('path', { d: 'M0 0 L10 5 L0 10 z', class: 'sq-head' })])]));
  const pt = (i, r = R) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + ((i + 0.22) / n) * Math.PI * 2, a1 = -Math.PI / 2 + ((i + 0.78) / n) * Math.PI * 2;
    svg.append(s('path', { d: `M${cx + R * Math.cos(a0)} ${cy + R * Math.sin(a0)} A${R} ${R} 0 0 1 ${cx + R * Math.cos(a1)} ${cy + R * Math.sin(a1)}`, class: 'cy-arc', 'marker-end': 'url(#cy-arr)', fill: 'none' }));
  }
  if (spec.center) svg.append(s('text', { x: cx, y: cy + 5, 'text-anchor': 'middle', class: 'cy-center' }, spec.center));
  const wrap = h('div', { class: 'cywrap' }, svg);
  spec.items.forEach((it, i) => {
    const [px, py] = pt(i);
    wrap.append(h('div', { class: 'cynode' + tone(it.tone), style: `left:${(px / 400) * 100}%;top:${(py / 320) * 100}%` }, [txt('b', '', it.label), txt('span', '', it.sub)]));
  });
  return frame(spec, 'cycle', wrap);
}

/* ---------- triage: 증상 → 원인 → 확인 ---------- */
function triage(spec) {
  const head = h('div', { class: 'trow thead', 'aria-hidden': 'true' }, [h('span', { text: spec.heads?.[0] || '보이는 증상' }), h('span', { text: spec.heads?.[1] || '의심할 곳' }), h('span', { text: spec.heads?.[2] || '확인' })]);
  return frame(spec, 'triage', h('div', { class: 'triage' }, [head, ...spec.rows.map((r) =>
    h('div', { class: 'trow' + tone(r.tone) }, [h('div', { class: 'tsym', html: inl(r.symptom) }), h('div', { class: 'tcause', html: inl(r.cause) }), h('div', { class: 'tcheck', html: inl(r.check) })]))]));
}

/* ---------- cards: 나란한 개념 카드 ---------- */
function cards(spec) {
  return frame(spec, 'cards', h('div', { class: 'cards' }, spec.items.map((c) =>
    h('div', { class: 'card' + tone(c.tone) }, [c.tag ? h('span', { class: 'ctag', html: inl(c.tag) }) : null, txt('b', '', c.title), txt('p', '', c.body)]))));
}

/* ---------- callout: 외워 둘 한 줄 ---------- */
function callout(spec) {
  return h('figure', { class: 'viz viz-callout' + tone(spec.tone) }, [h('p', { class: 'cotext', html: inl(spec.text) }), spec.sub ? h('p', { class: 'cosub', html: inl(spec.sub) }) : null]);
}

/* ---------- timeline: 시간 순서 ---------- */
function timeline(spec) {
  return frame(spec, 'timeline', h('ol', { class: 'timeline', style: `--n:${spec.items.length}` }, spec.items.map((it) =>
    h('li', { class: tone(it.tone).trim() || null }, [h('span', { class: 'tt', html: inl(it.t) }), h('i'), txt('b', '', it.label), txt('span', 'ts', it.sub)]))));
}

/* ---------- tree: 위계 ---------- */
function treeNode(n) {
  return h('li', { class: tone(n.tone).trim() || null }, [
    h('div', { class: 'tnode' }, [txt('b', '', n.label), txt('span', '', n.sub)]),
    n.children && n.children.length ? h('ul', {}, n.children.map(treeNode)) : null,
  ]);
}
function tree(spec) { return frame(spec, 'tree', h('ul', { class: 'tree' }, treeNode(spec.root))); }

/* ---------- cmds: 확인 명령 모음 ---------- */
function cmds(spec) {
  return frame(spec, 'cmds', h('ul', { class: 'cmds' }, spec.items.map((c) =>
    h('li', {}, [h('code', { text: c.cmd }), txt('span', '', c.what)]))));
}

/* ---------- gauge: 한계선이 있는 수치 ---------- */
function meters(spec) {
  return frame(spec, 'meters', h('ul', { class: 'meters' }, spec.items.map((m) => {
    const pct = Math.max(0, Math.min(100, Number(m.value)));
    return h('li', { class: tone(m.tone).trim() || null }, [
      h('span', { class: 'mlab', html: inl(m.label) }),
      h('span', { class: 'mbar' }, [h('i', { style: `--w:${pct}%` }), m.limit != null ? h('em', { style: `--x:${m.limit}%`, title: '한계' }) : null]),
      h('span', { class: 'mval', html: inl(m.display ?? pct + '%') }),
    ]);
  })));
}

export const RENDER = { flow, branch, layers, seq, compare, matrix, scale, cycle, triage, cards, callout, timeline, tree, cmds, meters };

export function renderViz(spec) {
  const fn = RENDER[spec && spec.type];
  if (!fn) return null;
  try { return fn(spec); }
  catch (e) { console.warn('도식을 그리지 못했습니다', spec, e); return null; }
}
