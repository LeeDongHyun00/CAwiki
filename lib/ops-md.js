/* ============================================================
   교과서 원문용 작은 마크다운 렌더러
   문단, 글머리표·번호 목록, 표, 코드 블록, 인용, 굵게·기울임·코드·링크.
   ============================================================ */

const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function inline(src) {
  const codes = [];
  let t = src.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = esc(t.replace(/\\([~*_|\[\]<>#`.\\-])/g, (_, c) => `\u0001${c.charCodeAt(0)}\u0001`));
  t = t
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const sim = /^sim\.html#/.test(href);
      const ext = /^https?:/.test(href);
      // 원래 책의 시뮬레이터 아티팩트 링크는 CAwiki 안의 시뮬레이터로 바꾼다
      if (/claude\.ai\/artifact\/RUNALPF/.test(href)) href = 'sim.html';
      return `<a href="${href}"${sim || href === 'sim.html' ? ' class="simlink"' : ''}${ext && href !== 'sim.html' ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
    })
    .replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?![\w*])/g, '$1<i>$2</i>');
  t = t.replace(/\u0001(\d+)\u0001/g, (_, n) => esc(String.fromCharCode(Number(n))));
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}

const LANG = { '': '그림', text: '그림', bash: '명령', http: 'HTTP', promql: 'PromQL' };

export function render(md) {
  const L = md.split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\|?\s*:?-{3,}/.test(l);
  while (i < L.length) {
    const line = L[i];
    if (!line.trim()) { i++; continue; }
    // 코드 블록
    const f = /^```(\w*)/.exec(line);
    if (f) {
      const lang = f[1];
      const buf = [];
      i++;
      while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]);
      i++;
      const label = LANG[lang] ?? lang;
      const pic = lang === '' || lang === 'text';
      out.push(`<div class="code${pic ? ' pic' : ''}"><span class="lang">${esc(label)}</span><pre><code>${esc(buf.join('\n'))}</code></pre></div>`);
      continue;
    }
    // 표
    if (line.startsWith('|') && i + 1 < L.length && isTableSep(L[i + 1])) {
      const cells = (l) => l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim()));
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < L.length && L[i].startsWith('|')) rows.push(cells(L[i++]));
      out.push(`<div class="tbl"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    // 인용
    if (line.startsWith('>')) {
      const buf = [];
      while (i < L.length && L[i].startsWith('>')) buf.push(L[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${render(buf.join('\n'))}</blockquote>`);
      continue;
    }
    // 목록
    const li = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items = [];
      while (i < L.length) {
        const m = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(L[i]);
        if (m && (/\d/.test(m[2]) === ordered || m[1].length > 0)) {
          if (m[1].length >= 2 && items.length) items[items.length - 1].sub.push(m[3]);
          else items.push({ t: m[3], sub: [] });
          i++;
        } else if (L[i].trim() && /^\s{2,}\S/.test(L[i]) && items.length) {
          items[items.length - 1].t += ' ' + L[i].trim(); i++;
        } else break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((it) => `<li>${inline(it.t)}${it.sub.length ? `<ul>${it.sub.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${tag}>`);
      continue;
    }
    // 소제목 (####)
    const hd = /^#{4,6}\s+(.*)$/.exec(line);
    if (hd) { out.push(`<h4>${inline(hd[1])}</h4>`); i++; continue; }
    // 문단
    const buf = [];
    while (i < L.length && L[i].trim() && !/^```|^\||^>|^\s*([-*]|\d+\.)\s/.test(L[i])) buf.push(L[i++]);
    if (!buf.length) { buf.push(L[i++]); }
    out.push(`<p>${inline(buf.join(' '))}</p>`);
  }
  return out.join('\n');
}

/* 목록 항목만 뽑기 (핵심 정리, 면접 질문 등) */
export function listItems(md) {
  const items = [];
  for (const l of md.split('\n')) {
    const m = /^([-*]|\d+\.)\s+(.*)$/.exec(l);
    if (m) items.push(m[2]);
    else if (items.length && /^\s{2,}\S/.test(l)) items[items.length - 1] += ' ' + l.trim();
  }
  return items;
}
