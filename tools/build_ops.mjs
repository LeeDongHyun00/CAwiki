// 교과서 마크다운(ops/data/textbook.md)을 장·절 단위 JSON(ops/data/book.json)으로 바꾼다.
// 시뮬레이터 상황("N번 상황 *제목*")은 sim.html#<id> 링크로 바꾼다.
// 실행: node tools/build_ops.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// OPS_MD / OPS_BOOK: 보강안을 임시 사본에서 시험할 때 쓰는 경로 바꿈 (tools/ops_patch.mjs)
const md = fs.readFileSync(process.env.OPS_MD || path.join(ROOT, 'ops/data/textbook.md'), 'utf8');

// ---- 시뮬레이터 상황 목록 ----
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ['scenarios.js', 'scenarios2.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'ops/sim', f), 'utf8'), ctx);
const SIMS = ctx.window.SCENARIOS.map((s) => ({
  id: s.id,
  title: s.title,
  chs: (s.ch.match(/\d+/g) || []).map(Number),
  map: s.map || 'back',
}));
const simByTitle = new Map(SIMS.map((s) => [s.title, s]));

// ---- 줄 단위 파싱 (코드 블록 안의 # 는 제목이 아님) ----
const lines = md.split('\n');
const blocks = []; // {level, text, body:[]}
let cur = { level: 0, text: '', body: [] };
let fence = false;
for (const line of lines) {
  if (/^```/.test(line)) fence = !fence;
  const m = !fence && !/^```/.test(line) && /^(#{1,3}) (.*)$/.exec(line);
  if (m) {
    blocks.push(cur);
    cur = { level: m[1].length, text: m[2].trim(), body: [] };
  } else cur.body.push(line);
}
blocks.push(cur);

const clean = (s) => s.replace(/\\([~*_|\[\]<>#`.-])/g, '$1');
let simNo = 0;
const linkSims = (text) =>
  text.replace(/(\d+)번 상황 \*([^*]+)\*/g, (all, no, title) => {
    const s = simByTitle.get(title.trim());
    if (!s) return all;
    s.no = Number(no);
    simNo++;
    return `[${no}번 상황 *${title}*](sim.html#${s.id})`;
  });
const body = (arr) => linkSims(arr.join('\n').replace(/^\n+|\n+$/g, ''));

// ---- 부 ----
const PARTS = [
  { id: 'p1', n: 1, title: '컴퓨터', q: '컴퓨터 한 대는 어떻게 프로그램을 실행하는가', chs: [1, 2] },
  { id: 'p2', n: 2, title: '네트워크', q: '컴퓨터 두 대는 어떻게 서로를 찾고 대화하는가', chs: [3, 4, 5, 6] },
  { id: 'p3', n: 3, title: '웹', q: '브라우저와 서버는 무엇을 주고받고, 사용자를 어떻게 기억하는가', chs: [7, 8, 9] },
  { id: 'p4', n: 4, title: '대규모', q: '사용자가 백만 명이 되면 무엇이 무너지고, 어떻게 버티는가', chs: [10, 11, 12, 13, 14] },
  { id: 'p5', n: 5, title: '운영', q: '배포하고, 지켜보고, 지키고, 고치고, 비용과 조직을 관리하는 법', chs: [15, 16, 17, 18, 19, 20, 21, 22, 23] },
  { id: 'p6', n: 6, title: '프론트엔드', q: '브라우저 안에서 화면은 어떻게 만들어지고, 빠르고 안전하게 전달되는가', chs: [24, 25, 26, 27, 28, 29, 30, 31, 32, 'p6sum'] },
  { id: 'p7', n: 7, title: '진단', q: '처음 보는 문제의 원인을 찾아가는 사고 과정', chs: [33, 34, 35, 36] },
];

// ---- 장 ----
const chapters = [];
let chap = null;
let partIntro = null; // # 6부, # 7부 의 도입 글
const partIntros = {};
for (const b of blocks) {
  if (b.level === 1) {
    const pm = /^(\d)부\./.exec(b.text);
    if (pm) {
      chap = null;
      partIntro = { part: 'p' + pm[1], title: clean(b.text), md: body(b.body), sections: [] };
      partIntros[partIntro.part] = partIntro;
    }
    continue;
  }
  if (b.level === 2) {
    partIntro = null;
    const cm = /^(\d+)장\. (.*)$/.exec(b.text);
    let id, n, title;
    if (cm) { n = Number(cm[1]); id = 'ch' + n; title = clean(cm[2]); }
    else if (b.text.startsWith('들어가며')) { id = 'intro'; n = 0; title = '들어가며'; }
    else if (b.text.startsWith('6부 종합')) { id = 'p6sum'; n = null; title = clean(b.text.replace(/^6부 종합\.\s*/, '')); }
    else if (b.text.startsWith('부록')) { id = 'appendix'; n = null; title = clean(b.text.replace(/^부록\.\s*/, '')); }
    else { id = 'x' + chapters.length; n = null; title = clean(b.text); }
    chap = { id, n, title, lead: body(b.body), sections: [] };
    chapters.push(chap);
    continue;
  }
  if (b.level === 3) {
    const target = chap || partIntro;
    if (!target) continue;
    const nm = /^(\d+\.\d+)\s+(.*)$/.exec(b.text);
    const title = clean(nm ? nm[2] : b.text);
    let kind = 'sec';
    if (/^지도에서 이 장의 위치/.test(title)) kind = 'where';
    else if (/^이 장 안의 지도/.test(title)) kind = 'inmap';
    else if (/^실전 활용/.test(title)) kind = 'practice';
    else if (/^핵심 정리/.test(title)) kind = 'summary';
    else if (/^면접 질문/.test(title)) kind = 'interview';
    target.sections.push({ id: nm ? 's' + nm[1].replace('.', '-') : kind === 'sec' ? 's' + target.sections.length : kind, num: nm ? nm[1] : null, title, kind, md: body(b.body) });
  }
}

// 부 정보와 시뮬레이터 연결
for (const c of chapters) {
  const p = PARTS.find((p) => p.chs.includes(c.n ?? c.id));
  c.part = p ? p.id : c.id === 'ch23' ? 'p5' : null;
  c.sims = SIMS.filter((s) => c.n && s.chs.includes(c.n)).map((s) => s.id);
  // "지도에서 이 장의 위치" 의 글머리표를 따로 뽑아 둔다 (카드 시각화용)
  const where = c.sections.find((s) => s.kind === 'where');
  if (where) {
    const get = (k) => {
      const m = new RegExp('^- \\*\\*' + k + '\\*\\*:\\s*(.*)$', 'm').exec(where.md);
      return m ? m[1].trim() : null;
    };
    c.where = { pos: get('위치'), link: get('이어진 곳'), fail: get('고장 나면'), first: get('먼저 볼 것'), sim: get('시뮬레이터') };
    const fm = /```\n([\s\S]*?)\n```/.exec(where.md);
    c.where.strip = fm ? fm[1] : null;
  }
}

const out = {
  built: 'tools/build_ops.mjs',
  parts: PARTS.map((p) => ({ ...p, intro: partIntros[p.id] || null })),
  chapters,
  sims: SIMS,
};
fs.writeFileSync(process.env.OPS_BOOK || path.join(ROOT, 'ops/data/book.json'), JSON.stringify(out));
const missing = SIMS.filter((s) => !s.no).map((s) => s.id);
console.log(`chapters ${chapters.length}, sections ${chapters.reduce((a, c) => a + c.sections.length, 0)}, sim links ${simNo}, sims ${SIMS.length}${missing.length ? ', unlinked sims: ' + missing.join(',') : ''}`);
