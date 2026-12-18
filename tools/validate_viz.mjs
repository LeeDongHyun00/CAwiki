// 도식 명세 검사: node tools/validate_viz.mjs [장 id ...]   (인자가 없으면 전부)
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const book = JSON.parse(fs.readFileSync(process.env.OPS_BOOK || path.join(ROOT, 'ops/data/book.json'), 'utf8'));
const dir = path.join(ROOT, 'ops/data/viz');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

const str = (v) => typeof v === 'string' && v.trim().length > 0;
const arr = (v, min = 1) => Array.isArray(v) && v.length >= min;
const TONES = new Set(['accent', 'bad', 'ok', 'warn', 'muted']);
const SKIP = new Set(['where', 'summary', 'interview']);

const RULES = {
  flow: (v, e) => { if (!arr(v.nodes, 2)) e('nodes 2개 이상'); v.nodes?.forEach((n, i) => { if (!str(n.label)) e(`nodes[${i}].label`); }); if (v.dir && !['h', 'v'].includes(v.dir)) e('dir은 h|v'); },
  branch: (v, e) => { if (!v.from || !str(v.from.label)) e('from.label'); if (!arr(v.to, 2)) e('to 2개 이상'); v.to?.forEach((n, i) => { if (!str(n.label)) e(`to[${i}].label`); }); },
  layers: (v, e) => { if (!arr(v.items, 2)) e('items 2개 이상'); v.items?.forEach((n, i) => { if (!str(n.label)) e(`items[${i}].label`); }); },
  seq: (v, e) => {
    if (!arr(v.actors, 2) || v.actors.length > 5) e('actors 2~5개');
    if (!arr(v.steps)) e('steps');
    v.steps?.forEach((st, i) => {
      if (st.note != null) { if (!str(st.note)) e(`steps[${i}].note`); if (st.at && !v.actors.includes(st.at)) e(`steps[${i}].at 이 actors에 없음: ${st.at}`); }
      else { if (!v.actors?.includes(st.from)) e(`steps[${i}].from 이 actors에 없음: ${st.from}`); if (!v.actors?.includes(st.to)) e(`steps[${i}].to 이 actors에 없음: ${st.to}`); if (!str(st.label)) e(`steps[${i}].label`); }
    });
  },
  compare: (v, e) => { if (!arr(v.cols, 2) || v.cols.length > 4) e('cols 2~4개'); v.cols?.forEach((c, i) => { if (!str(c.title)) e(`cols[${i}].title`); if (!arr(c.points)) e(`cols[${i}].points`); }); },
  matrix: (v, e) => { if (!arr(v.headers, 2)) e('headers'); if (!arr(v.rows)) e('rows'); v.rows?.forEach((r, i) => { if (!Array.isArray(r) || r.length !== v.headers.length) e(`rows[${i}] 칸 수가 headers와 다름`); }); },
  scale: (v, e) => { if (!arr(v.items, 2)) e('items 2개 이상'); v.items?.forEach((n, i) => { if (!str(n.label)) e(`items[${i}].label`); if (typeof n.value !== 'number' || !(n.value > 0)) e(`items[${i}].value 는 양수`); }); },
  meters: (v, e) => { if (!arr(v.items)) e('items'); v.items?.forEach((n, i) => { if (!str(n.label)) e(`items[${i}].label`); if (typeof n.value !== 'number' || n.value < 0 || n.value > 100) e(`items[${i}].value 0~100`); }); },
  cycle: (v, e) => { if (!arr(v.items, 3) || v.items.length > 6) e('items 3~6개'); v.items?.forEach((n, i) => { if (!str(n.label)) e(`items[${i}].label`); }); },
  triage: (v, e) => { if (!arr(v.rows)) e('rows'); v.rows?.forEach((r, i) => ['symptom', 'cause', 'check'].forEach((k) => { if (!str(r[k])) e(`rows[${i}].${k}`); })); },
  cards: (v, e) => { if (!arr(v.items)) e('items'); v.items?.forEach((n, i) => { if (!str(n.title)) e(`items[${i}].title`); }); },
  callout: (v, e) => { if (!str(v.text)) e('text'); },
  timeline: (v, e) => { if (!arr(v.items, 2)) e('items 2개 이상'); v.items?.forEach((n, i) => { if (!str(n.t)) e(`items[${i}].t`); if (!str(n.label)) e(`items[${i}].label`); }); },
  tree: (v, e) => { const walk = (n, p) => { if (!n || !str(n.label)) e(p + '.label'); n?.children?.forEach((c, i) => walk(c, `${p}.children[${i}]`)); }; walk(v.root, 'root'); },
  cmds: (v, e) => { if (!arr(v.items)) e('items'); v.items?.forEach((n, i) => { if (!str(n.cmd)) e(`items[${i}].cmd`); if (!str(n.what)) e(`items[${i}].what`); }); },
};

function tonesOk(v, e, p = '') {
  if (v && typeof v === 'object') for (const k in v) {
    if (k === 'tone' && v[k] != null && !TONES.has(v[k])) e(`${p}tone 값이 잘못됨: ${v[k]}`);
    else if (typeof v[k] === 'object') tonesOk(v[k], e, p + k + '.');
  }
}

let bad = 0;
for (const id of ids) {
  const errs = [];
  const chap = book.chapters.find((c) => c.id === id);
  if (!chap) { console.log(`✕ ${id}: book.json에 없는 장`); bad++; continue; }
  let data;
  try { data = JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8')); }
  catch (err) { console.log(`✕ ${id}: JSON 오류 ${err.message}`); bad++; continue; }
  if (data.id !== id) errs.push('id 불일치');
  if (!str(data.hook)) errs.push('hook 없음');
  const secIds = new Set(chap.sections.map((s) => s.id));
  const want = chap.sections.filter((s) => !SKIP.has(s.id)).map((s) => s.id);
  for (const sid in data.sections || {}) {
    if (!secIds.has(sid)) { errs.push(`없는 절 id: ${sid}`); continue; }
    if (SKIP.has(sid)) errs.push(`${sid} 는 페이지가 직접 그림. 빼야 함`);
    const list = data.sections[sid];
    if (!Array.isArray(list) || !list.length) { errs.push(`${sid}: 빈 배열`); continue; }
    list.forEach((v, i) => {
      const e = (m) => errs.push(`${sid}[${i}] ${v?.type}: ${m}`);
      if (!RULES[v?.type]) return e('알 수 없는 type');
      RULES[v.type](v, e);
      tonesOk(v, e);
    });
  }
  const missing = want.filter((w) => !(data.sections || {})[w]);
  if (errs.length) { bad++; console.log(`✕ ${id}\n  - ` + errs.join('\n  - ')); }
  else console.log(`✓ ${id}  도식 ${Object.values(data.sections).flat().length}개${missing.length ? `  (도식 없는 절: ${missing.join(', ')})` : ''}`);
}
process.exit(bad ? 1 : 0);
