// 교과서 보강안(장별 JSON)을 검사하고 반영한다.
//   node tools/ops_patch.mjs check <장 id>   보강안을 임시 사본에 적용해 보고, 그 장의 도식까지 검사
//   node tools/ops_patch.mjs apply          모든 보강안을 ops/data/textbook.md 에 반영 (그 뒤 build_ops 실행)
// 보강안 위치: $OPS_PATCH_DIR/<장 id>.json
//   { "id": "ch2", "ops": [ { "op": "insert_after" | "replace", "anchor": "원문에서 그대로 복사한 구절(파일 전체에서 한 번만 나와야 함)",
//       "text": "넣을 마크다운", "why": "무엇이 빠져 있었나", "sources": ["S1"] } ],
//     "sources": [ { "key": "S1", "cite": "저자, 제목, 연도", "url": "...", "supports": "이 자료가 뒷받침하는 내용" } ] }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIR = process.env.OPS_PATCH_DIR;
if (!DIR) { console.error('OPS_PATCH_DIR 가 필요합니다'); process.exit(2); }
const MD = path.join(ROOT, 'ops/data/textbook.md');
const [mode, only] = process.argv.slice(2);

const src = fs.readFileSync(MD, 'utf8');
const lines = src.split('\n');
// 장 id → [시작 오프셋, 끝 오프셋)
const bounds = {};
{
  let off = 0, cur = null, fence = false;
  const idOf = (t) => { const m = /^(\d+)장\./.exec(t); return m ? 'ch' + m[1] : t.startsWith('들어가며') ? 'intro' : t.startsWith('6부 종합') ? 'p6sum' : t.startsWith('부록') ? 'appendix' : null; };
  for (const line of lines) {
    if (/^```/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,2}) (.*)$/.exec(line);
    if (m) { if (cur) bounds[cur][1] = off; cur = m[1].length === 2 ? idOf(m[2].trim()) : null; if (cur) bounds[cur] = [off, src.length]; }
    off += line.length + 1;
  }
}

function load(id) {
  const errs = [];
  let p;
  try { p = JSON.parse(fs.readFileSync(path.join(DIR, id + '.json'), 'utf8')); } catch (e) { return { errs: ['JSON 오류: ' + e.message], edits: [] }; }
  if (p.id !== id) errs.push('id 불일치');
  if (!bounds[id]) errs.push('교과서에 없는 장: ' + id);
  const keys = new Set((p.sources || []).map((s) => s.key));
  (p.sources || []).forEach((s, i) => { if (!s.key || !s.cite || !s.supports) errs.push(`sources[${i}]: key, cite, supports 필요`); });
  const edits = [];
  (p.ops || []).forEach((o, i) => {
    const tag = `ops[${i}]`;
    if (!['insert_after', 'replace'].includes(o.op)) return errs.push(`${tag}: op 는 insert_after | replace`);
    if (typeof o.anchor !== 'string' || o.anchor.trim().length < 8) return errs.push(`${tag}: anchor 가 너무 짧음`);
    if (typeof o.text !== 'string' || !o.text.trim()) return errs.push(`${tag}: text 없음`);
    if (!o.why) errs.push(`${tag}: why 없음`);
    if (!Array.isArray(o.sources) || !o.sources.length) errs.push(`${tag}: sources 없음`);
    (o.sources || []).forEach((k) => { if (!keys.has(k)) errs.push(`${tag}: sources 에 없는 key ${k}`); });
    const at = src.indexOf(o.anchor);
    if (at < 0) return errs.push(`${tag}: anchor 를 원문에서 찾지 못함: "${o.anchor.slice(0, 40)}…"`);
    if (src.indexOf(o.anchor, at + 1) >= 0) return errs.push(`${tag}: anchor 가 원문에 두 번 이상 나옴: "${o.anchor.slice(0, 40)}…"`);
    const b = bounds[id];
    if (b && (at < b[0] || at >= b[1])) errs.push(`${tag}: anchor 가 이 장 밖에 있음`);
    if (/^#{1,2} /m.test(o.text)) errs.push(`${tag}: text 에 #, ## 제목을 넣을 수 없음`);
    for (const m of o.text.matchAll(/^### (.*)$/gm)) if (!/^\d+\.\d+\s/.test(m[1])) errs.push(`${tag}: 번호 없는 ### 제목은 추가할 수 없음 (#### 를 쓰세요): ${m[1]}`);
    if ((o.text.match(/^```/gm) || []).length % 2) errs.push(`${tag}: 코드 블록이 닫히지 않음`);
    edits.push({ at, len: o.anchor.length, op: o.op, text: o.text, tag });
  });
  edits.sort((a, b) => a.at - b.at);
  for (let i = 1; i < edits.length; i++) if (edits[i].at < edits[i - 1].at + edits[i - 1].len) errs.push(`${edits[i].tag}: 다른 anchor 와 겹침`);
  return { errs, edits, patch: p };
}

function applyAll(edits) {
  let out = src;
  for (const e of [...edits].sort((a, b) => b.at - a.at)) {
    const end = e.at + e.len;
    if (e.op === 'replace') out = out.slice(0, e.at) + e.text + out.slice(end);
    else {
      // anchor 가 끝나는 줄 뒤에 빈 줄을 두고 넣는다
      let nl = out.indexOf('\n', end); if (nl < 0) nl = out.length;
      const tail = out.slice(end, nl).trim() === '' ? nl : end; // 줄 중간이면 바로 뒤
      out = out.slice(0, tail) + '\n\n' + e.text.replace(/^\n+|\n+$/g, '') + '\n' + out.slice(tail);
    }
  }
  return out.replace(/\n{4,}/g, '\n\n\n');
}

if (mode === 'check') {
  const { errs, edits } = load(only);
  if (!errs.length) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opspatch-'));
    const env = { ...process.env, OPS_MD: path.join(tmp, 'textbook.md'), OPS_BOOK: path.join(tmp, 'book.json') };
    fs.writeFileSync(env.OPS_MD, applyAll(edits));
    try {
      execFileSync('node', [path.join(ROOT, 'tools/build_ops.mjs')], { env, stdio: 'pipe' });
      const before = JSON.parse(fs.readFileSync(path.join(ROOT, 'ops/data/book.json'), 'utf8')).chapters.find((c) => c.id === only);
      const after = JSON.parse(fs.readFileSync(env.OPS_BOOK, 'utf8')).chapters.find((c) => c.id === only);
      const ids = (c) => c.sections.map((s) => s.id);
      for (const sid of ids(before)) if (!ids(after).includes(sid)) errs.push(`기존 절 id 가 사라짐: ${sid} (제목·번호를 바꾸지 마세요)`);
      const added = ids(after).filter((s) => !ids(before).includes(s));
      if (added.length) console.log('새 절: ' + added.join(', ') + ' — 도식 JSON에 이 절의 도식을 넣어야 합니다');
      console.log(execFileSync('node', [path.join(ROOT, 'tools/validate_viz.mjs'), only], { env, stdio: 'pipe' }).toString().trim());
    } catch (e) { errs.push('빌드·도식 검사 실패:\n' + (e.stdout?.toString() || '') + (e.stderr?.toString() || e.message)); }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (errs.length) { console.log(`✕ ${only}\n  - ` + errs.join('\n  - ')); process.exit(1); }
  console.log(`✓ ${only}: 보강 ${edits.length}건 적용 가능`);
} else if (mode === 'apply') {
  const ids = fs.readdirSync(DIR).filter((f) => /^(ch\d+|intro|p6sum|appendix)\.json$/.test(f)).map((f) => f.slice(0, -5));
  let all = [], bad = 0;
  for (const id of ids) { const { errs, edits } = load(id); if (errs.length) { console.log(`✕ ${id}\n  - ` + errs.join('\n  - ')); bad++; } else all = all.concat(edits); }
  if (bad) process.exit(1);
  fs.writeFileSync(MD, applyAll(all));
  console.log(`반영: ${ids.length}개 장, 보강 ${all.length}건`);
} else { console.error('check <id> | apply'); process.exit(2); }
