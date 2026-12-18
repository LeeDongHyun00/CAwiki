/* ============================================================
   운영 교과서 — 시스템 지도
   책 전체가 설명하는 한 장의 지도. 상자를 누르면 그 상자를 다루는 장으로 간다.
   첫 화면에서는 크게, 장 화면에서는 왼쪽에 작게(이 장의 상자만 밝게) 쓴다.
   ============================================================ */
import { h } from './ops-viz.js?v=2';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, kids) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs || {}) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  for (const c of [].concat(kids || [])) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};

/* 상자: [x, y, w, h], 제목, 한 줄, 다루는 장 */
export const NODES = {
  browser: { box: [30, 250, 160, 120], label: '브라우저', sub: '사용자의 화면', chs: [24, 25, 27, 28, 32] },
  dns:     { box: [250, 52, 150, 62], label: 'DNS', sub: '이름 → 주소', chs: [6] },
  cdn:     { box: [250, 150, 150, 62], label: 'CDN', sub: '가까운 곳의 사본', chs: [12, 26] },
  lb:      { box: [510, 284, 140, 62], label: '로드밸런서', sub: '여러 대로 나눔', chs: [12] },
  app:     { box: [690, 232, 200, 176], label: '웹 · 앱 서버', sub: 'API, 세션, 인증', chs: [8, 9] },
  hw:      { box: [704, 330, 84, 64], label: '하드웨어', sub: 'CPU·메모리·디스크', chs: [1], inner: true },
  os:      { box: [794, 330, 84, 64], label: '운영체제', sub: '프로세스·소켓', chs: [2], inner: true },
  cache:   { box: [960, 118, 190, 58], label: '캐시', sub: '자주 쓰는 답을 메모리에', chs: [11] },
  db:      { box: [960, 196, 190, 58], label: 'DB', sub: '잃으면 안 되는 데이터', chs: [10] },
  queue:   { box: [960, 274, 190, 58], label: '큐 · 워커', sub: '나중에 해도 되는 일', chs: [13] },
  store:   { box: [960, 352, 190, 58], label: '객체 저장소 · 검색', sub: '파일, 검색 색인', chs: [21] },
  ext:     { box: [960, 470, 190, 58], label: '외부 API', sub: '남의 서비스', chs: [14] },
};
/* 길: 브라우저와 로드밸런서 사이를 잇는 네 개의 차선 */
export const LANES = [
  { id: 'l3', label: '계층 모델', chs: [3] },
  { id: 'l4', label: 'IP · 라우팅', chs: [4] },
  { id: 'l5', label: 'TCP · 포트', chs: [5] },
  { id: 'l7', label: 'HTTP · HTTPS', chs: [7] },
];
export const ROAD = [210, 268, 280, 104];
export const CLOUD = { box: [490, 92, 690, 360], label: '클라우드 · VPC · 컨테이너', chs: [15] };

/* 모든 상자를 감싸는 것 (지도 아래 띠) */
export const RIM = [
  { id: 'deploy', label: '배포', sub: '어떻게 바꾸나', chs: [16, 30] },
  { id: 'observe', label: '관측성', sub: '어떻게 보나', chs: [17, 31] },
  { id: 'security', label: '보안', sub: '어떻게 지키나', chs: [18, 29] },
  { id: 'incident', label: '장애 대응', sub: '고장 나면', chs: [19] },
  { id: 'perf', label: '성능 · 용량', sub: '얼마나 빠른가', chs: [20, 27] },
  { id: 'cost', label: '비용 · 조직', sub: '얼마나 드나', chs: [22] },
  { id: 'dist', label: '분산 시스템', sub: '여럿이 함께일 때', chs: [14] },
];

/* 장 → 지도 위치 */
export function placesOf(n) {
  const out = [];
  for (const k in NODES) if (NODES[k].chs.includes(n)) out.push(k);
  for (const l of LANES) if (l.chs.includes(n)) out.push(l.id);
  if (CLOUD.chs.includes(n)) out.push('cloud');
  for (const r of RIM) if (r.chs.includes(n)) out.push(r.id);
  if (n === 23 || n >= 33) out.push('all');
  return out;
}

/* 요청 하나의 여정 (들어가며의 "한 문장으로 보는 전체 그림"과 23장) */
export const JOURNEY = [
  { at: 'browser', ch: 24, text: '사용자가 주소를 입력합니다' },
  { at: 'dns', ch: 6, text: 'DNS가 도메인을 IP 주소로 바꿉니다' },
  { at: 'l5', ch: 5, text: 'TCP 연결을 맺습니다' },
  { at: 'l7', ch: 7, text: 'TLS로 암호화하고 HTTP 요청을 보냅니다' },
  { at: 'cdn', ch: 12, text: '정적 파일은 CDN이 가까운 곳에서 돌려줍니다' },
  { at: 'lb', ch: 12, text: '로드밸런서가 여러 서버 중 한 대로 보냅니다' },
  { at: 'app', ch: 9, text: '앱 서버가 세션으로 사용자를 알아봅니다' },
  { at: 'cache', ch: 11, text: '캐시에 답이 있으면 바로 꺼냅니다' },
  { at: 'db', ch: 10, text: '없으면 데이터베이스에서 읽습니다' },
  { at: 'queue', ch: 13, text: '오래 걸리는 일은 큐로 넘깁니다' },
  { at: 'browser', ch: 24, text: '응답이 돌아와 브라우저가 화면을 그립니다' },
];

const center = (k) => {
  if (NODES[k]) { const [x, y, w, hh] = NODES[k].box; return [x + w / 2, y + hh / 2]; }
  const li = LANES.findIndex((l) => l.id === k);
  if (li >= 0) { const [x, y, w, hh] = ROAD; return [x + w / 2, y + 12 + (li + 0.5) * ((hh - 24) / 4)]; }
  return [600, 330];
};

/**
 * 지도를 만든다.
 * @param {object} o  { mini, sims: {nodeId: [sim]}, onPick(chapterNumber|nodeId), focus: [placeId] }
 */
export function buildMap(o = {}) {
  const svg = s('svg', { viewBox: '0 0 1180 560', class: 'sysmap' + (o.mini ? ' mini' : ''), role: 'img', 'aria-label': '대규모 서비스 시스템 지도' });
  svg.append(s('defs', {}, [
    s('marker', { id: 'mp-arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, [s('path', { d: 'M0 0 L10 5 L0 10 z', class: 'mp-head' })]),
  ]));

  // 클라우드 틀
  const [cx, cy, cw, chh] = CLOUD.box;
  const cloud = s('g', { class: 'mp-cloud', 'data-place': 'cloud', tabindex: o.mini ? null : 0 }, [
    s('rect', { x: cx, y: cy, width: cw, height: chh, rx: 2 }),
    s('text', { x: cx + 20, y: cy + 28, class: 'mp-cloudlab' }, [CLOUD.label, s('tspan', { class: 'mp-chn', dx: 8 }, '15장')]),
  ]);
  svg.append(cloud);

  // 선
  const edges = s('g', { class: 'mp-edges' });
  const E = (a, b, bend = 0) => {
    const [x1, y1] = edgePoint(a, b), [x2, y2] = edgePoint(b, a);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + bend;
    edges.append(s('path', { d: `M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`, class: 'mp-edge', 'data-a': a, 'data-b': b, 'marker-end': 'url(#mp-arr)' }));
  };
  E('browser', 'dns', -20); E('browser', 'cdn', -10);
  E('lb', 'app');
  ['cache', 'db', 'queue', 'store', 'ext'].forEach((k) => E('app', k));
  svg.append(edges);

  // 길(차선)
  const [rx, ry, rw, rh] = ROAD;
  const road = s('g', { class: 'mp-road' });
  road.append(s('rect', { x: rx, y: ry, width: rw, height: rh, rx: 2, class: 'mp-roadbg' }));
  const laneH = (rh - 24) / 4;
  LANES.forEach((l, i) => {
    const y = ry + 12 + i * laneH;
    const g = s('g', { class: 'mp-lane', 'data-place': l.id, tabindex: o.mini ? null : 0, role: o.mini ? null : 'link', 'aria-label': `${l.label} ${l.chs[0]}장` }, [
      s('rect', { x: rx + 8, y: y + 1, width: rw - 16, height: laneH - 2, rx: 2 }),
      s('text', { x: rx + 20, y: y + laneH / 2 + 4.5, class: 'mp-lanelab' }, l.label),
      s('text', { x: rx + rw - 20, y: y + laneH / 2 + 4.5, 'text-anchor': 'end', class: 'mp-chn' }, l.chs[0] + '장'),
    ]);
    road.append(g);
  });
  road.append(s('path', { d: `M${rx + rw} ${ry + rh / 2} L${NODES.lb.box[0] - 4} ${ry + rh / 2}`, class: 'mp-edge', 'marker-end': 'url(#mp-arr)' }));
  road.append(s('path', { d: `M${NODES.browser.box[0] + NODES.browser.box[2]} ${ry + rh / 2} L${rx}  ${ry + rh / 2}`, class: 'mp-edge' }));
  svg.append(road);

  // 상자
  const nodeG = s('g', { class: 'mp-nodes' });
  for (const k in NODES) {
    const nd = NODES[k];
    const [x, y, w, hh] = nd.box;
    const sims = (o.sims && o.sims[k]) || [];
    const g = s('g', { class: 'mp-node' + (nd.inner ? ' inner' : '') + (k === 'app' ? ' big' : ''), 'data-place': k, tabindex: o.mini ? null : 0, role: o.mini ? null : 'link', 'aria-label': `${nd.label}: ${nd.chs.map((c) => c + '장').join(', ')}` });
    g.append(s('rect', { x, y, width: w, height: hh, rx: 2 }));
    if (nd.inner) {
      g.append(s('text', { x: x + w / 2, y: y + 27, 'text-anchor': 'middle', class: 'mp-lab sm' }, nd.label));
      g.append(s('text', { x: x + w / 2, y: y + 47, 'text-anchor': 'middle', class: 'mp-chn' }, nd.chs[0] + '장'));
    } else {
      const ty = k === 'app' ? y + 34 : y + hh / 2 - 3;
      g.append(s('text', { x: x + 18, y: ty, class: 'mp-lab' }, nd.label));
      if (!o.mini) g.append(s('text', { x: x + 18, y: ty + 19, class: 'mp-sub' }, nd.sub));
      const chLabel = nd.chs.length > 2 ? `${nd.chs[0]}~${nd.chs[nd.chs.length - 1]}장` : nd.chs.join('·') + '장';
      if (k === 'browser') g.append(s('text', { x: x + 18, y: y + hh - 18, class: 'mp-chn' }, chLabel));
      else g.append(s('text', { x: x + w - 14, y: k === 'app' ? y + 34 : y + hh / 2 - 3, 'text-anchor': 'end', class: 'mp-chn' }, chLabel));
    }
    if (sims.length && !o.mini) {
      const bx = x + w - 6, by = y + 6;
      g.append(s('g', { class: 'mp-simdot' }, [s('circle', { cx: bx, cy: by, r: 11 }), s('text', { x: bx, y: by + 4, 'text-anchor': 'middle' }, String(sims.length))]));
    }
    nodeG.append(g);
  }
  svg.append(nodeG);

  // 여정 점
  const pulse = s('circle', { r: 9, class: 'mp-pulse', cx: -40, cy: -40 });
  svg.append(pulse);

  // 강조
  const focus = new Set(o.focus || []);
  if (focus.size) {
    svg.classList.add('has-focus');
    svg.querySelectorAll('[data-place]').forEach((g) => { if (focus.has(g.dataset.place) || focus.has('all')) g.classList.add('on'); });
    if (focus.has('all')) svg.classList.add('focus-all');
  }

  // 상호작용
  if (o.onPick) {
    svg.addEventListener('click', (e) => { const g = e.target.closest('[data-place]'); if (g) o.onPick(g.dataset.place, e); });
    svg.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const g = e.target.closest('[data-place]'); if (g) { e.preventDefault(); o.onPick(g.dataset.place, e); } });
  }
  if (o.onHover) {
    svg.addEventListener('pointerover', (e) => { const g = e.target.closest('[data-place]'); o.onHover(g ? g.dataset.place : null, g); });
    svg.addEventListener('pointerleave', () => o.onHover(null));
    svg.addEventListener('focusin', (e) => { const g = e.target.closest('[data-place]'); if (g) o.onHover(g.dataset.place, g); });
  }

  /* 여정 재생: 단계마다 점이 움직이고 상자가 밝아진다. 반환값: 멈추는 함수 */
  svg.playJourney = (onStep) => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let i = 0, stopped = false, timer;
    svg.classList.add('journey');
    const go = () => {
      if (stopped) return;
      if (i >= JOURNEY.length) { stop(); onStep && onStep(null); return; }
      const st = JOURNEY[i];
      const [x, y] = center(st.at);
      pulse.setAttribute('cx', x); pulse.setAttribute('cy', y);
      svg.querySelectorAll('.mp-cur').forEach((n) => n.classList.remove('mp-cur'));
      const g = svg.querySelector(`[data-place="${st.at}"]`);
      if (g) g.classList.add('mp-cur');
      onStep && onStep(st, i);
      i++;
      timer = setTimeout(go, reduce ? 1600 : 1900);
    };
    const stop = () => { stopped = true; clearTimeout(timer); svg.classList.remove('journey'); svg.querySelectorAll('.mp-cur').forEach((n) => n.classList.remove('mp-cur')); pulse.setAttribute('cx', -40); };
    go();
    return stop;
  };
  return svg;
}

function edgePoint(a, b) {
  const [x, y, w, hh] = NODES[a].box;
  const [bx, by] = center(b);
  const cx = x + w / 2, cy = y + hh / 2;
  const dx = bx - cx, dy = by - cy;
  const sx = Math.abs(dx) / (w / 2), sy = Math.abs(dy) / (hh / 2);
  const k = 1 / Math.max(sx, sy, 1e-6);
  return [cx + dx * k, cy + dy * k];
}

/* 지도 아래 띠: 모든 상자를 감싸는 것 */
export function buildRim(o = {}) {
  const focus = new Set(o.focus || []);
  return h('ul', { class: 'rim' + (o.mini ? ' mini' : '') }, RIM.map((r) =>
    h('li', { class: focus.has(r.id) ? 'on' : null }, h(o.mini ? 'span' : 'button', { type: o.mini ? null : 'button', 'data-place': r.id, class: 'rimbtn', onclick: o.onPick ? (e) => o.onPick(r.id, e) : null }, [
      h('b', { text: r.label }), o.mini ? null : h('span', { text: r.sub }), h('em', { text: r.chs.join('·') + '장' }),
    ]))));
}
