// 장애 시뮬레이터: 시스템 지도 위의 요청 흐름, 지표, 진단 과정을 함께 보여 준다.
(function () {
  const SC = window.SCENARIOS;
  const $ = (s) => document.querySelector(s);
  const el = (tag, attrs, kids) => {
    const n = document.createElement(tag);
    for (const k in (attrs || {})) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== false) n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach((c) => c && n.appendChild(c));
    return n;
  };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 지표 정의: [키, 이름, 단위, 그래프 최대, 평소 값, 주의, 위험, 낮을수록 나쁨, 소수 자리]
  const TILESETS = {
    back: [
      ['lat', '응답 시간 p99', 'ms', 3200, 120, 400, 1000], ['err', '오류율', '%', 60, 0.1, 1, 5, false, 1], ['cpu', '앱 CPU', '%', 100, 35, 75, 90],
      ['mem', '앱 메모리', '%', 100, 55, 75, 90], ['disk', '디스크', '%', 100, 42, 75, 90], ['dbcpu', 'DB CPU', '%', 100, 30, 75, 90],
      ['pool', '연결·스레드 풀', '%', 100, 25, 75, 90], ['hit', '캐시 적중률', '%', 100, 95, 85, 60, true], ['queue', '큐 적체', '건', 50000, 0, 500, 5000],
    ],
    front: [
      ['lcp', 'LCP', 'ms', 6000, 1800, 2500, 4000], ['inp', 'INP', 'ms', 800, 120, 200, 500], ['cls', 'CLS', '', 0.5, 0.03, 0.1, 0.25, false, 2],
      ['jserr', '오류 난 세션', '%', 40, 0.5, 1, 3, false, 1], ['js', '첫 화면 JS', 'kB', 1500, 180, 400, 800], ['long', '가장 긴 작업', 'ms', 800, 40, 100, 300],
      ['ttfb', 'TTFB', 'ms', 2000, 200, 600, 1200], ['api', 'API p99', 'ms', 3000, 150, 400, 1000], ['hit', 'CDN 적중률', '%', 100, 92, 80, 50, true],
    ],
  };
  const level = (d, v) => (d[7] ? (v < d[6] ? 'bad' : v < d[5] ? 'warn' : 'ok') : (v > d[6] ? 'bad' : v > d[5] ? 'warn' : 'ok'));
  const CHN = { cpu: 20, oom: 2, disk: 1, slowq: 10, pool: 5, stampede: 11, dns: 6, cert: 7, deploy: 16, onebad: 12, queue: 13, retry: 14, chunk: 30 };
  SC.forEach((s) => { if (!s.chn) s.chn = CHN[s.id]; if (s.id === 'chunk') s.map = 'front'; });
  SC.sort((a, b) => a.chn - b.chn);
  const KIND = { change: '바뀐 것', scope: '범위', where: '구간', what: '자원', confirm: '확인' };

  const MAPS = {
    back: {
      nodes: { user: [62, 160, '사용자'], dns: [200, 52, 'DNS'], cdn: [200, 268, 'CDN'], lb: [320, 160, '로드밸런서'],
        app: [462, 160, '앱 서버'], cache: [640, 46, '캐시'], db: [640, 122, 'DB'], ext: [640, 198, '외부 API'], queue: [640, 274, '큐 · 워커'] },
      edges: [['user', 'dns'], ['user', 'cdn'], ['user', 'lb'], ['lb', 'app'], ['app', 'cache'], ['app', 'db'], ['app', 'ext'], ['app', 'queue']],
    },
    front: {
      nodes: { user: [62, 160, '사용자'], br: [226, 160, '브라우저'], cdn: [430, 60, 'CDN · 파일'], api: [430, 160, 'API 서버'], third: [430, 260, '서드파티'],
        origin: [640, 60, '원본 저장소'], db: [640, 160, 'DB'], mon: [226, 276, '오류 수집'] },
      edges: [['user', 'br'], ['br', 'cdn'], ['br', 'api'], ['br', 'third'], ['cdn', 'origin'], ['api', 'db'], ['br', 'mon']],
    },
  };
  // 폰처럼 좁은 화면에서는 같은 지도를 위에서 아래로 흐르게 다시 배치한다(글자가 읽히는 크기 유지).
  const NARROW = {
    back: { view: [340, 330], bw: 78, nodes: { user: [170, 28, '사용자'], dns: [48, 108, 'DNS'], lb: [170, 108, '로드밸런서'], cdn: [292, 108, 'CDN'],
      app: [170, 196, '앱 서버'], cache: [44, 296, '캐시'], db: [128, 296, 'DB'], ext: [212, 296, '외부 API'], queue: [296, 296, '큐 · 워커'] } },
    front: { view: [340, 320], bw: 92, nodes: { user: [170, 28, '사용자'], br: [170, 106, '브라우저'], mon: [290, 106, '오류 수집'],
      cdn: [54, 194, 'CDN · 파일'], api: [170, 194, 'API 서버'], third: [286, 194, '서드파티'], origin: [54, 284, '원본 저장소'], db: [170, 284, 'DB'] } },
  };
  const narrowMQ = matchMedia('(max-width: 600px)');
  let NODES = MAPS.back.nodes, EDGES = MAPS.back.edges, TILES = TILESETS.back, mapName = '';
  const edgeKey = (a, b) => (EDGES.some((e) => e[0] === a && e[1] === b) ? a + '-' + b : b + '-' + a);

  const S = { i: 0, sev: 0, target: 0, t0: 0, ran: new Set(), dead: new Set(), found: false, fixed: false, auto: true, busy: false, hist: {}, timers: [] };
  const cur = () => SC[S.i];
  const later = (fn, ms) => { const id = setTimeout(fn, reduced ? Math.min(ms, 60) : ms); S.timers.push(id); return id; };

  // ---------- map ----------
  let dots = [];
  const map = $('#map'), gDots = sv('g', {});
  let nodeEls = {};
  function buildMap(name) {
    if (name === mapName) return;
    mapName = name; EDGES = MAPS[name].edges; TILES = TILESETS[name];
    const narrow = narrowMQ.matches ? NARROW[name] : null;
    NODES = narrow ? narrow.nodes : MAPS[name].nodes;
    const bw = narrow ? narrow.bw : 104;
    map.setAttribute('viewBox', narrow ? `0 0 ${narrow.view[0]} ${narrow.view[1]}` : '0 0 716 316');
    map.classList.toggle('narrow', !!narrow);
    while (map.firstChild) map.removeChild(map.firstChild);
    while (gDots.firstChild) gDots.removeChild(gDots.firstChild);
    nodeEls = {}; dots = [];
    EDGES.forEach(([a, b]) => map.appendChild(sv('line', { x1: NODES[a][0], y1: NODES[a][1], x2: NODES[b][0], y2: NODES[b][1], class: 'edge', 'data-k': a + '-' + b })));
    map.appendChild(gDots);
    Object.keys(NODES).forEach((id) => {
      const [x, y, label] = NODES[id];
      const g = sv('g', { class: 'node', 'data-id': id });
      g.appendChild(sv('rect', { x: x - bw / 2, y: y - 19, width: bw, height: 38, rx: 2 }));
      const t = sv('text', { x, y: y + 5, 'text-anchor': 'middle' }); t.textContent = label;
      g.appendChild(t); map.appendChild(g); nodeEls[id] = g;
    });
  }
  let lastSpawn = 0, lastFrame = 0;
  function killWindow() { // OOM: 톱니의 끝에서 잠깐 죽어 있다
    const p = ((performance.now() - S.t0) / 1000 % 9) / 9; return p > 0.9 || p < 0.06;
  }
  function spawn() {
    const s = cur(); const route = s.routes[Math.floor(Math.random() * s.routes.length)];
    const c = sv('circle', { r: 4, class: 'dot' }); gDots.appendChild(c);
    dots.push({ route, seg: 0, t: 0, dir: 1, bad: false, fade: 0, c });
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0); lastFrame = now;
    const s = cur();
    S.sev += Math.sign(S.target - S.sev) * Math.min(Math.abs(S.target - S.sev), dt / (S.target > S.sev ? 4.5 : 3.5));
    if (!reduced) {
      const every = 300 / (1 + ((s.spawn || 1) - 1) * S.sev);
      if (now - lastSpawn > every && dots.length < 110) { spawn(); lastSpawn = now; }
      for (const d of dots) {
        if (d.fade) { d.fade -= dt * 1.6; d.c.setAttribute('opacity', Math.max(0, d.fade)); continue; }
        const a = NODES[d.route[d.seg]], b = NODES[d.route[d.seg + 1]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let speed = 210;
        if (s.slow && edgeKey(d.route[d.seg], d.route[d.seg + 1]) === s.slow.edge) speed *= 1 + (s.slow.f - 1) * S.sev;
        d.t += d.dir * speed * dt / len;
        if (d.dir > 0 && d.t >= 1) {
          const at = d.route[d.seg + 1];
          if (s.drop && at === s.drop.node && !d.bad) {
            const p = s.drop.windowed ? (S.sev > 0.95 && killWindow() ? s.drop.p : 0) : s.drop.p * S.sev;
            if (Math.random() < p) { d.bad = true; d.c.classList.add('fail'); if (s.drop.fade) { d.fade = 1; d.t = 1; } else { d.dir = -1; d.t = 1; } }
          }
          if (!d.bad) { if (d.seg + 2 < d.route.length) { d.seg++; d.t = 0; } else { d.dir = -1; d.t = 1; } }
        } else if (d.dir < 0 && d.t <= 0) {
          if (d.seg > 0) { d.seg--; d.t = 1; } else d.fade = 0.01;
        }
        const tt = Math.max(0, Math.min(1, d.t));
        d.c.setAttribute('cx', a[0] + (b[0] - a[0]) * tt); d.c.setAttribute('cy', a[1] + (b[1] - a[1]) * tt + (d.dir < 0 ? 6 : -6));
      }
      dots = dots.filter((d) => { if (d.fade && d.fade <= 0.02) { d.c.remove(); return false; } return true; });
    }
    requestAnimationFrame(frame);
  }
  function paintNodes() {
    const s = cur();
    Object.keys(nodeEls).forEach((id) => {
      const st = S.found && !S.fixed ? (s.nodes[id] || '') : '';
      nodeEls[id].setAttribute('class', 'node' + (st ? ' ' + st : '') + (S.fixed && s.nodes[id] ? ' healed' : ''));
    });
    $('#maphint').textContent = S.fixed ? '조치 후 요청이 다시 정상으로 흐릅니다.'
      : S.found ? '원인이 확인된 곳을 지도에 표시했습니다.'
      : '점은 요청입니다. 느려지는 구간에서는 점이 밀리고, 실패한 요청은 붉게 바뀝니다. 원인 위치는 진단이 끝나면 표시됩니다.';
  }

  // ---------- metrics ----------
  let tileEls = {};
  function buildTiles() {
    const box = $('#tiles'); box.textContent = ''; tileEls = {};
    TILES.forEach(([k, label, unit]) => {
      const v = el('b', { class: 'v' }), sp = sv('svg', { viewBox: '0 0 100 28', preserveAspectRatio: 'none', class: 'spark', 'aria-hidden': 'true' });
      const area = sv('polygon', { class: 'area' }), line = sv('polyline', { class: 'line' });
      sp.appendChild(area); sp.appendChild(line);
      const t = el('div', { class: 'tile' }, [el('span', { class: 'k', text: label }), el('div', { class: 'vr' }, [v, el('span', { class: 'u', text: unit })]), sp]);
      box.appendChild(t); tileEls[k] = { t, v, area, line };
    });
  }
  function sample() {
    const s = cur(), now = performance.now();
    TILES.forEach((d) => {
      const k = d[0], max = d[3], norm = d[4];
      const bad = s.bad[k] === undefined ? norm : s.bad[k];
      let v = norm + (bad - norm) * S.sev;
      if (s.wave === 'saw' && S.sev > 0.95) {
        const p = ((now - S.t0) / 1000 % 9) / 9, dead = p > 0.9 || p < 0.06;
        if (k === 'mem') v = dead ? 20 : 58 + p * 45;
        if (k === 'err') v = dead ? 38 : 0.4;
        if (k === 'lat') v = dead ? 900 : 150 + p * 300;
      }
      v = Math.max(0, v * (1 + (Math.random() - 0.5) * (k === 'queue' ? 0.02 : 0.06)));
      if (d[2] === '%') v = Math.min(100, v);
      const h = S.hist[k]; h.push(v); if (h.length > 60) h.shift();
      const e = tileEls[k];
      e.v.textContent = d[8] ? v.toFixed(d[8]) : Math.round(v).toLocaleString('ko-KR');
      e.t.className = 'tile ' + level(d, v);
      const pts = h.map((x, i) => (i / 59 * 100).toFixed(1) + ',' + (26 - Math.min(1, x / max) * 24).toFixed(1));
      e.line.setAttribute('points', pts.join(' '));
      e.area.setAttribute('points', '0,28 ' + pts.join(' ') + ' ' + ((h.length - 1) / 59 * 100).toFixed(1) + ',28');
    });
    const st = $('#state');
    const txt = S.fixed ? (S.sev < 0.08 ? '복구됨' : '복구 중') : S.sev < 0.08 ? '정상' : S.sev < 0.95 ? '증상 시작' : '장애 진행 중';
    st.textContent = txt; st.className = 'pill ' + (S.fixed && S.sev < 0.08 ? 'ok' : S.sev < 0.08 ? 'ok' : S.sev < 0.95 ? 'warn' : 'bad');
  }

  // ---------- diagnosis ----------
  function renderCands() {
    const s = cur(), box = $('#cands'); box.textContent = '';
    s.cands.forEach(([id, label]) => {
      const hit = S.found && s.checks.some((c, i) => S.ran.has(i) && c.hit === id);
      box.appendChild(el('li', { class: S.dead.has(id) ? 'dead' : hit ? 'hit' : '' }, [
        el('span', { class: 'mark', 'aria-hidden': 'true', text: S.dead.has(id) ? '×' : hit ? '●' : '?' }),
        el('span', { text: label }), el('span', { class: 'sr', text: S.dead.has(id) ? ' (제외됨)' : hit ? ' (원인으로 확인됨)' : ' (아직 후보)' })]));
    });
    const left = s.cands.length - S.dead.size;
    $('#candcount').textContent = S.found ? '원인 확인' : '남은 후보 ' + left + ' / ' + s.cands.length;
  }
  function typeOut(pre, text, done) {
    if (reduced) { pre.textContent = text; done(); return; }
    const lines = text.split('\n'); let i = 0;
    (function step() { pre.textContent = lines.slice(0, ++i).join('\n'); if (i < lines.length) later(step, 110); else done(); })();
  }
  function runCheck(i, fromAuto) {
    const s = cur(), c = s.checks[i];
    if (S.ran.has(i) || S.busy) return;
    S.busy = true; S.ran.add(i);
    const li = document.querySelector('#checks li[data-i="' + i + '"]');
    li.classList.add('open'); li.querySelector('button').setAttribute('aria-expanded', 'true');
    const body = li.querySelector('.body'); body.hidden = false;
    if (!reduced) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    typeOut(body.querySelector('pre.out'), c.out, () => {
      body.querySelector('.say').textContent = c.say; body.querySelector('.say').hidden = false;
      (c.kill || []).forEach((k) => S.dead.add(k));
      if (c.hit) { S.found = true; s.cands.forEach(([id]) => { /* keep unruled candidates visible */ }); }
      renderCands(); paintNodes(); renderEnd();
      S.busy = false;
      if (S.auto) scheduleAuto(1900 + c.say.length * 28);
    });
  }
  function scheduleAuto(ms) {
    later(() => {
      if (!S.auto || S.busy) return;
      const s = cur(); const next = s.checks.findIndex((_, i) => !S.ran.has(i));
      if (next >= 0) runCheck(next, true);
      else if (S.found && !S.fixed) applyFix();
    }, ms);
  }
  function renderChecks() {
    const s = cur(), box = $('#checks'); box.textContent = '';
    s.checks.forEach((c, i) => {
      const body = el('div', { class: 'body', hidden: '' }, [
        el('pre', { class: 'cmd', text: '$ ' + c.cmd }), el('pre', { class: 'out' }), el('p', { class: 'say', hidden: '' })]);
      box.appendChild(el('li', { 'data-i': i }, [
        el('button', { type: 'button', 'aria-expanded': 'false', onclick: () => runCheck(i) }, [
          el('span', { class: 'kind ' + c.k, text: KIND[c.k] }), el('span', { class: 'ask', text: c.ask })]), body]));
    });
  }
  function renderEnd() {
    const s = cur(), box = $('#end');
    box.hidden = !S.found; if (!S.found) return;
    $('#cause').textContent = s.cause;
    $('#fixbtn').textContent = S.fixed ? '조치 적용됨' : '조치 적용: ' + s.fix.label; $('#fixbtn').disabled = S.fixed;
    $('#fixbody').hidden = !S.fixed;
    $('#fixcmd').textContent = s.fix.cmd; $('#fixsay').textContent = s.fix.say; $('#lesson').textContent = s.lesson;
  }
  function applyFix() { if (!S.found || S.fixed) return; S.fixed = true; S.target = 0; renderEnd(); paintNodes(); if (!reduced) $('#end').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }

  // ---------- scenario ----------
  function load(i) {
    S.timers.forEach(clearTimeout); S.timers = [];
    S.i = i; S.sev = 0; S.target = 0; S.t0 = performance.now(); S.ran = new Set(); S.dead = new Set(); S.found = false; S.fixed = false; S.busy = false;
    dots.forEach((d) => d.c.remove()); dots = [];
    const s = cur();
    const before = mapName; buildMap(s.map || 'back'); if (before !== mapName) buildTiles();
    S.hist = {}; TILES.forEach((d) => { S.hist[d[0]] = Array(60).fill(d[4]); });
    document.querySelectorAll('#list button').forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-current', j === i ? 'true' : 'false'); });
    $('#title').textContent = s.title;
    // 교과서의 해당 장으로 돌아가는 링크 (CAwiki ops.html)
    const chap = $('#chap'); chap.textContent = '교과서 ';
    (s.ch.match(/\d+/g) || []).forEach((n, j) => { if (j) chap.append(' · '); chap.appendChild(el('a', { href: './ops.html#ch' + n, text: n + '장' })); });
    if (location.hash.slice(1) !== s.id) history.replaceState(null, '', '#' + s.id);
    document.title = s.title + ' — 장애 시뮬레이터';
    $('#alert').textContent = s.alert; $('#translate').textContent = s.translate;
    renderCands(); renderChecks(); renderEnd(); paintNodes(); sample();
    later(() => { S.target = 1; }, 1800);
    if (reduced) { S.sev = 1; S.target = 1; }
    if (S.auto) scheduleAuto(7200);
  }
  function buildList() {
    const box = $('#list');
    SC.forEach((s, i) => box.appendChild(el('li', {}, [el('button', { type: 'button', onclick: () => { load(i); $('#stage').scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }); } }, [
      el('span', { class: 'no', text: String(s.chn) }), el('span', { class: 'nm', text: s.title }), el('span', { class: 'ch', text: s.ch })])])));
  }

  $('#auto').addEventListener('change', (e) => { S.auto = e.target.checked; if (S.auto) scheduleAuto(600); });
  $('#fixbtn').addEventListener('click', applyFix);
  $('#again').addEventListener('click', () => load(S.i));
  $('#next').addEventListener('click', () => load((S.i + 1) % SC.length));

  buildList(); $('#count').textContent = '상황 ' + SC.length + '가지 (장 번호순)';
  // sim.html#<상황 id> 로 바로 열기 (교과서의 링크가 이 주소를 쓴다)
  const fromHash = () => { const k = SC.findIndex((x) => x.id === location.hash.slice(1)); return k < 0 ? 0 : k; };
  load(fromHash());
  narrowMQ.addEventListener('change', () => { const name = mapName; mapName = ''; buildMap(name); paintNodes(); });
  // 교과서에서 상황을 골라 들어왔으면, 목록이 위에 쌓이는 좁은 화면에서도 바로 그 상황을 보여 준다.
  if (location.hash.length > 1 && matchMedia('(max-width: 1080px)').matches) requestAnimationFrame(() => $('#stage').scrollIntoView({ block: 'start' }));
  window.addEventListener('hashchange', () => { const k = fromHash(); if (k !== S.i) { load(k); $('#stage').scrollIntoView({ block: 'start' }); } });
  setInterval(sample, 450);
  requestAnimationFrame(frame);
})();
