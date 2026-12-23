'use strict';
/* 나이스 업로드 파일 만들기 — 나이스에서 받은 '과목별 세부능력 및 특기사항' 엑셀에 세특만 채워 넣는다.
 *
 * 왜 새 파일을 만들지 않고 받은 파일을 채우나:
 *   학생개인번호·과목코드는 나이스에만 있는 값이라 앱이 만들 수 없다. 그래서 나이스에서 받은 파일을 그대로 두고
 *   세특 칸(셀)의 글만 바꾼다. 열 순서·시트 이름·서식·개인번호는 손대지 않는다.
 * 개인정보: 파일은 브라우저 안에서만 다룬다. 저장(localStorage)도 전송도 하지 않고, 개인번호는 화면에 보이지 않는다.
 *
 * 앞쪽(Core)은 화면 없이도 도는 순수 함수, 뒤쪽은 화면 연결. */
(function (root) {

const LIMIT = 1500;

/* ── 공통 ─────────────────────────────────────────────── */
// 제목 비교용: '[교사입력]' 같은 꼬리표와 공백·줄바꿈을 뺀다.
const headKey = (v) => String(v == null ? '' : v).replace(/\[[^\]]*\]/g, '').replace(/\s+/g, '');
const nameKey = (v) => String(v == null ? '' : v).replace(/\([^)]*\)/g, '').replace(/[^가-힣A-Za-z]/g, '');

/* 나이스 바이트: ② 점검과 같은 계산을 쓴다(기재요령 208쪽 — 한글 3, 영문·숫자·엔터 1). */
const neisBytes = (text) => root.SRRules.countNeisBytes(text);

// 칸에 넣기 전 정리: 줄바꿈 통일, 탭은 공백으로, 엑셀이 못 읽는 제어 문자 제거, 앞뒤 공백 제거
const cleanText = (v) => String(v == null ? '' : v)
  .replace(/\r\n?/g, '\n').replace(/\t/g, ' ')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .trim();

/* '2/13' · '2-13' · '2반 13번' → {c, n}.
 * 엑셀은 '2/13' 을 날짜로 바꿔 '02월 13일' · '2026-02-13' · '2/13/26' 으로 보여 주기도 한다. 그것도 되돌린다. */
function parseClassNo(v) {
  const s = String(v == null ? '' : v).trim();
  let m;
  if ((m = s.match(/^(\d{1,2})\s*[/\-.]\s*(\d{1,2})$/))) return { c: +m[1], n: +m[2] };
  if ((m = s.match(/^(\d{1,2})\s*반\s*(\d{1,2})\s*번?$/))) return { c: +m[1], n: +m[2] };
  if ((m = s.match(/^(\d{1,2})월\s*(\d{1,2})일$/))) return { c: +m[1], n: +m[2] };
  if ((m = s.match(/^\d{4}\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/))) return { c: +m[1], n: +m[2] };
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4}$/))) return { c: +m[1], n: +m[2] };
  return null;
}

/* 학번 '20213' → 2학년 2반 13번, '2213' → 2학년 2반 13번, '2-2-13' 도 읽는다. */
function parseStudentId(v) {
  const s = String(v == null ? '' : v).trim();
  let m;
  if ((m = s.match(/^([1-6])(\d{2})(\d{2})$/))) return { g: +m[1], c: +m[2], n: +m[3] };
  if ((m = s.match(/^([1-6])(\d)(\d{2})$/))) return { g: +m[1], c: +m[2], n: +m[3] };
  if ((m = s.match(/^([1-6])\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})$/))) return { g: +m[1], c: +m[2], n: +m[3] };
  return null;
}

const onlyDigits = (v) => { const m = String(v == null ? '' : v).match(/\d+/); return m ? +m[0] : null; };
const keyOf = (g, c, n) => g + '-' + c + '-' + n;

/* ── 나이스 파일 읽기 ──────────────────────────────────── */
/* 격자(행×열)에서 나이스 과목세특 표를 찾는다. 못 찾으면 null.
 * 반환 rows[].r 은 격자의 행 번호(0부터)다. */
function readNeisGrid(grid) {
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const heads = (grid[r] || []).map(headKey);
    const find = (re) => heads.findIndex((h) => re.test(h));
    const text = find(/^세부능력및특기사항/);
    const cls = find(/^반\/?번호$/);
    if (text < 0 || cls < 0) continue;
    const cols = {
      text, cls,
      grade: find(/^학년$/), pid: find(/^학생개인번호$/), name: find(/^(성명|이름)$/),
      subject: find(/^과목$/), subjectCode: find(/^과목코드$/),
    };
    const rows = [];
    for (let i = r + 1; i < grid.length; i++) {
      const row = grid[i] || [];
      if (!row.some((c) => String(c == null ? '' : c).trim())) continue;
      const cn = parseClassNo(row[cls]);
      rows.push({
        r: i,
        g: cols.grade >= 0 ? onlyDigits(row[cols.grade]) : null,
        c: cn ? cn.c : null, n: cn ? cn.n : null,
        rawClass: String(row[cls] == null ? '' : row[cls]).trim(),
        name: cols.name >= 0 ? String(row[cols.name] || '').trim() : '',
        hasPid: cols.pid >= 0 && !!String(row[cols.pid] || '').trim(),
        existing: cleanText(row[text]),
      });
    }
    const subjects = cols.subject >= 0
      ? Array.from(new Set(rows.map((x) => String(grid[x.r][cols.subject] || '').trim()).filter(Boolean))) : [];
    return { headerRow: r, cols, rows, subjects };
  }
  return null;
}

/* ── 세특 자료 읽기(구글 시트·엑셀·붙여넣기 공통) ─────────── */
function sourceColumns(heads) {
  const find = (re) => heads.findIndex((h) => re.test(h));
  const c = {
    id: find(/^(학번|학생번호)$/), cls: find(/^반\/?번호$/),
    grade: find(/^학년$/), ban: find(/^(반|학급)$/), no: find(/^(번호|번)$/),
    name: find(/^(성명|이름|학생명|학생이름)$/),
    final: find(/검수본|최종본/),
    neis: find(/^(과목별)?세부능력및특기사항|^(교과|과목별?)?세특(내용)?$/),
    draft: find(/초안/),
  };
  c.text = c.final >= 0 ? c.final : c.neis >= 0 ? c.neis : c.draft;
  if (c.text === c.draft) c.draft = -1;
  c.hasId = c.id >= 0 || c.cls >= 0 || c.no >= 0;
  return c;
}

// 제목 줄 없이 붙여넣은 자료: 값의 생김새로 열을 알아낸다.
function guessColumns(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const c = { id: -1, cls: -1, grade: -1, ban: -1, no: -1, name: -1, text: -1, draft: -1, final: -1, neis: -1 };
  let bestAvg = 24;
  for (let i = 0; i < width; i++) {
    const vals = rows.map((r) => String(r[i] == null ? '' : r[i]).trim()).filter(Boolean);
    if (!vals.length) continue;
    const share = (f) => vals.filter(f).length / vals.length;
    if (c.id < 0 && share((v) => !!parseStudentId(v)) > 0.7) { c.id = i; continue; }
    if (c.cls < 0 && share((v) => !!parseClassNo(v)) > 0.7) { c.cls = i; continue; }
    if (c.name < 0 && share((v) => /^[가-힣]{2,5}$/.test(v)) > 0.7) { c.name = i; continue; }
    const avg = vals.reduce((s, v) => s + v.length, 0) / vals.length;
    if (avg > bestAvg) { bestAvg = avg; c.text = i; }
  }
  c.hasId = c.id >= 0 || c.cls >= 0;
  return c;
}

/* 반환 { items:[{g,c,n,name,text,draft}], unreadable, error, usedFinal } */
function readSourceGrid(grid) {
  let head = -1, cols = null;
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const c = sourceColumns((grid[r] || []).map(headKey));
    if (c.hasId && c.text >= 0) { head = r; cols = c; break; }
  }
  if (!cols) {
    cols = guessColumns(grid);
    if (!cols.hasId || cols.text < 0) {
      return { items: [], unreadable: 0, error: !cols.hasId
        ? '학번(예: 20213)이나 반/번호(예: 2/13) 열을 찾지 못했습니다. 그 열까지 함께 복사해 주세요.'
        : '세특이 들어 있는 열을 찾지 못했습니다. 제목 줄까지 함께 복사해 주세요.' };
    }
  }
  const items = [];
  let unreadable = 0;
  for (let i = head + 1; i < grid.length; i++) {
    const row = grid[i] || [];
    const at = (k) => (k >= 0 ? row[k] : '');
    const text = cleanText(at(cols.text));
    const draft = cleanText(at(cols.draft));
    let g = onlyDigits(at(cols.grade)), c = null, n = null;
    const sid = cols.id >= 0 ? parseStudentId(at(cols.id)) : null;
    const cn = cols.cls >= 0 ? parseClassNo(at(cols.cls)) : null;
    if (sid) { g = sid.g; c = sid.c; n = sid.n; }
    else if (cn) { c = cn.c; n = cn.n; }
    else if (cols.no >= 0) { c = onlyDigits(at(cols.ban)); n = onlyDigits(at(cols.no)); }
    if (n == null) { if (text) unreadable++; continue; }
    items.push({ g, c, n, name: String(at(cols.name) || '').trim(), text, draft });
  }
  return { items, unreadable, usedFinal: cols.final >= 0 && cols.text === cols.final };
}

/* ── 맞추기 ────────────────────────────────────────────── */
/* status: fill 채움 · same 이미 같은 글 · keep 나이스에 적힌 글을 그대로 둠 ·
 *         none 자료 없음 · empty 세특 칸이 빔 · name 이름이 다름 · dup 같은 학생이 두 번(글이 다름) · badrow 반/번호를 못 읽음 */
function matchRows(neis, source, opts) {
  const o = Object.assign({ overwrite: false, useDraft: false }, opts);
  const grades = Array.from(new Set(neis.rows.map((r) => r.g).filter((v) => v != null)));
  const classes = Array.from(new Set(neis.rows.map((r) => r.c).filter((v) => v != null)));
  const onlyGrade = grades.length === 1 ? grades[0] : null;
  const onlyClass = classes.length === 1 ? classes[0] : null;

  const map = new Map();
  let noClass = 0;
  source.items.forEach((it) => {
    const g = it.g != null ? it.g : onlyGrade;
    const c = it.c != null ? it.c : onlyClass;
    if (c == null) { if (it.text) noClass++; return; }
    const k = keyOf(g, c, it.n);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  });

  const used = new Set();
  const rows = neis.rows.map((r) => {
    const out = { r: r.r, g: r.g, c: r.c, n: r.n, name: r.name, existing: r.existing, final: r.existing, status: 'none', note: '', usedDraft: false };
    if (r.n == null) { out.status = 'badrow'; out.note = '반/번호 칸(' + (r.rawClass || '빈칸') + ')을 읽지 못함'; }
    else {
      const k = keyOf(r.g != null ? r.g : onlyGrade, r.c, r.n);
      const hits = map.get(k);
      if (hits) {
        used.add(k);
        const pick = (h) => h.text || (o.useDraft ? h.draft : '');
        const texts = Array.from(new Set(hits.map(pick).filter(Boolean)));
        const other = hits.find((h) => r.name && h.name && nameKey(r.name) !== nameKey(h.name));
        const src = hits.find((h) => pick(h)) || hits[0];
        if (other) { out.status = 'name'; out.note = '세특 자료의 이름은 ' + other.name; }
        else if (texts.length > 1) { out.status = 'dup'; out.note = '같은 학생의 세특이 ' + texts.length + '개'; }
        else if (!texts.length) { out.status = 'empty'; out.note = src.draft ? '초안만 있고 검수본이 빔' : ''; }
        else {
          const t = texts[0];
          out.usedDraft = !src.text;
          if (t === r.existing) out.status = 'same';
          else if (r.existing && !o.overwrite) { out.status = 'keep'; out.note = '새 글이 있지만 나이스에 적힌 글을 그대로 둠'; }
          else { out.status = 'fill'; out.final = t; }
        }
      }
    }
    out.bytes = neisBytes(out.final);
    out.over = out.bytes > LIMIT;
    return out;
  });

  const count = (s) => rows.filter((x) => x.status === s).length;
  const extra = Array.from(map.keys()).filter((k) => !used.has(k) && map.get(k).some((h) => h.text)).length;
  return {
    rows, extra, noClass,
    counts: ['fill', 'same', 'keep', 'none', 'empty', 'name', 'dup', 'badrow'].reduce((m, s) => { m[s] = count(s); return m; }, {}),
    over: rows.filter((x) => x.over).length,
    canOverwrite: rows.some((x) => x.status === 'keep') || (o.overwrite && rows.some((x) => x.status === 'fill' && x.existing)),
    canUseDraft: rows.some((x) => x.status === 'empty' && x.note) || rows.some((x) => x.usedDraft),
    nameUnchecked: rows.some((x) => (x.status === 'fill' || x.status === 'same') && !x.name),
  };
}

/* 세특 열만 복사할 글. 엑셀에 붙였을 때 나이스 파일과 줄이 맞도록 중간의 빈 행도 한 줄로 센다. */
function columnText(rows) {
  if (!rows.length) return '';
  const by = new Map(rows.map((x) => [x.r, x.final]));
  const first = rows[0].r, last = rows[rows.length - 1].r;
  const out = [];
  for (let r = first; r <= last; r++) {
    const v = by.get(r) || '';
    out.push(/["\n\t]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  }
  return out.join('\r\n');
}

/* ── 엑셀 파일의 칸만 바꾸기 ─────────────────────────────── */
/* .xlsx 는 XML 묶음(zip)이다. 라이브러리로 열었다 다시 저장하면 서식이 사라지므로, 해당 칸의 XML 만 고친다.
 * edits: [{ r: 0부터 센 행, c: 0부터 센 열, value }] */
function patchXlsx(bytes, sheetName, edits, XLSX) {
  const CFB = XLSX.CFB;
  const zip = CFB.read(bytes, { type: 'array' });
  const dec = new TextDecoder('utf-8'), enc = new TextEncoder();
  const entry = (p) => { const i = zip.FullPaths.findIndex((f) => f.replace(/^[^/]*\//, '') === p); return i < 0 ? null : zip.FileIndex[i]; };
  const readText = (p) => { const e = entry(p); return e ? dec.decode(new Uint8Array(e.content)).replace(/^\uFEFF/, '') : null; };
  const writeText = (p, text) => { const e = entry(p); e.content = enc.encode(text); e.size = e.content.length; };
  const readXml = (p) => {
    const text = readText(p);
    if (text == null) return null;
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('엑셀 내부 문서(' + p + ')를 읽지 못했습니다.');
    return doc;
  };
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  // 원본의 이름공간·접두어(x:row 같은 모양)를 그대로 따라 새 요소를 만든다. 한셀로 저장한 파일은 접두어가 붙어 있다.
  const make = (like, tag) => like.ownerDocument.createElementNS(like.namespaceURI, (like.prefix ? like.prefix + ':' : '') + tag);

  // 시트 이름 → 시트 파일 경로
  const wb = readXml('xl/workbook.xml'), rels = readXml('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('엑셀 파일의 구조를 읽지 못했습니다.');
  const sheetEl = all(wb, 'sheet').find((s) => s.getAttribute('name') === sheetName);
  if (!sheetEl) throw new Error('시트를 찾지 못했습니다.');
  const rid = Array.from(sheetEl.attributes).find((a) => a.localName === 'id' && a.namespaceURI).value;
  const target = all(rels, 'Relationship').find((x) => x.getAttribute('Id') === rid).getAttribute('Target');
  const sheetPath = target[0] === '/' ? target.slice(1) : 'xl/' + target;
  const sheet = readXml(sheetPath);

  // 글은 원본과 같은 방식(공유 문자열)으로 넣는다. 원래 있던 글자는 한 자도 바뀌지 않게 문서 맨 뒤에 덧붙이기만 한다.
  // 공유 문자열이 없는 파일이면 칸 안에 직접 적는다.
  const SST = 'xl/sharedStrings.xml';
  const sst = readText(SST);
  const close = sst && sst.match(/<\/((?:[\w-]+:)?)sst>\s*$/);
  const pre = close ? close[1] : '';
  let next = close ? (sst.match(/<(?:[\w-]+:)?si[\s>/]/g) || []).length : 0;
  let addition = '', added = 0;
  const xmlText = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const colLetters = (i) => XLSX.utils.encode_col(i);
  const colIndex = (ref) => XLSX.utils.decode_col(ref.replace(/\d+/g, ''));
  const rowEls = new Map(all(sheet, 'row').map((r) => [+r.getAttribute('r'), r]));

  edits.forEach(({ r, c, value }) => {
    const rowEl = rowEls.get(r + 1);
    if (!rowEl) throw new Error((r + 1) + '행을 찾지 못했습니다.');
    const cells = all(rowEl, 'c');
    let cell = cells.find((x) => x.getAttribute('r') === colLetters(c) + (r + 1));
    if (!cell) {
      cell = make(rowEl, 'c');
      cell.setAttribute('r', colLetters(c) + (r + 1));
      const left = cells.filter((x) => colIndex(x.getAttribute('r')) < c).pop();
      if (left && left.getAttribute('s')) cell.setAttribute('s', left.getAttribute('s'));
      rowEl.insertBefore(cell, cells.find((x) => colIndex(x.getAttribute('r')) > c) || null);
    }
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    if (!value) { cell.removeAttribute('t'); return; }
    if (close) {
      addition += `<${pre}si><${pre}t xml:space="preserve">${xmlText(value)}</${pre}t></${pre}si>`;
      cell.setAttribute('t', 's');
      const v = make(cell, 'v');
      v.textContent = String(next++);
      cell.appendChild(v);
      added++;
    } else {
      cell.setAttribute('t', 'inlineStr');
      const is = make(cell, 'is'), t = make(cell, 't');
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      t.textContent = value;
      is.appendChild(t);
      cell.appendChild(is);
    }
  });

  writeText(sheetPath, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    new XMLSerializer().serializeToString(sheet).replace(/^\s*<\?xml[^>]*\?>\s*/, ''));
  if (added) {
    writeText(SST, (sst.slice(0, close.index) + addition + close[0])
      .replace(/(<(?:[\w-]+:)?sst\b[^>]*?\bcount=")(\d+)/, (m, h, n) => h + (+n + added))
      .replace(/(<(?:[\w-]+:)?sst\b[^>]*?\buniqueCount=")\d+/, (m, h) => h + next));
  }
  return new Uint8Array(CFB.write(zip, { type: 'array', fileType: 'zip', compression: true }));
}

const Core = { LIMIT, headKey, neisBytes, cleanText, parseClassNo, parseStudentId, readNeisGrid, readSourceGrid, matchRows, columnText, patchXlsx };
root.NeisUpload = Core;

/* ══ 화면 ═══════════════════════════════════════════════ */
const $ = (s) => document.querySelector(s);
if (!$('#panel-neis')) return;

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const st = { file: null, neis: null, source: null, result: null };

const say = (el, text, isError) => { el.textContent = text; el.classList.toggle('is-error', !!isError); el.classList.remove('hidden'); };

function gridOf(wb, name) {
  const ws = wb.Sheets[name];
  if (!ws || !ws['!ref']) return [];
  // 표가 A1 이 아닌 곳에서 시작해도 행·열 번호가 어긋나지 않게 A1 부터 읽는다.
  const range = XLSX.utils.decode_range(ws['!ref']);
  range.s = { r: 0, c: 0 };
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true, range });
}

async function openBook(file) {
  if (typeof XLSX === 'undefined') throw new Error('엑셀 처리 도구를 아직 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B;
  const isOle = bytes[0] === 0xD0 && bytes[1] === 0xCF;
  if (!isZip && !isOle) throw new Error('엑셀 파일이 아닙니다.');
  let wb;
  try { wb = XLSX.read(bytes, { type: 'array' }); }
  catch (e) { throw new Error(isOle ? '파일을 열지 못했습니다. 암호가 걸려 있으면 엑셀에서 암호를 풀고 다시 저장해 주세요.' : '파일을 열지 못했습니다. 엑셀에서 다시 저장한 뒤 올려 주세요.'); }
  return { bytes, wb, isZip };
}

/* 1단계 — 나이스 파일 */
async function loadNeis(file) {
  const box = $('#neis-file-info');
  st.file = st.neis = null;
  try {
    const { bytes, wb, isZip } = await openBook(file);
    let found = null, sheet = '';
    for (const n of wb.SheetNames) { found = readNeisGrid(gridOf(wb, n)); if (found) { sheet = n; break; } }
    if (!found) throw new Error('나이스 과목세특 파일이 아닌 것 같습니다. 제목 줄에 ‘반/번호’와 ‘세부능력 및 특기사항’이 있어야 합니다.');
    if (!found.rows.length) throw new Error('학생이 한 명도 없는 파일입니다. 나이스에서 과목과 강의실을 조회한 뒤 다시 받아 주세요.');
    st.file = { name: file.name, bytes, sheet, isZip };
    st.neis = found;
    const noPid = found.rows.filter((r) => !r.hasPid).length;
    say(box, [
      found.subjects.join(', '), '학생 ' + found.rows.length + '명',
      '이미 적힌 세특 ' + found.rows.filter((r) => r.existing).length + '명',
    ].filter(Boolean).join(' · ') +
      (noPid ? '\n⚠ 학생개인번호가 빈 줄이 ' + noPid + '개 있습니다. 나이스에서 받은 원본 파일인지 확인하세요.' : ''), false);
  } catch (e) { say(box, e.message, true); }
  render();
}

/* 2단계 — 세특 자료 */
function setSource(parsed, from) {
  const box = $('#neis-src-info');
  if (parsed.error) { st.source = null; say(box, parsed.error, true); render(); return; }
  const filled = parsed.items.filter((x) => x.text).length;
  if (!filled && !parsed.items.some((x) => x.draft)) {
    st.source = null;
    say(box, from + '에서 학생은 찾았지만 세특이 모두 비어 있습니다.', true); render(); return;
  }
  st.source = parsed;
  say(box, from + '에서 세특 ' + filled + '명을 읽었습니다.' +
    (parsed.unreadable ? ' 학번을 읽지 못한 줄이 ' + parsed.unreadable + '개 있습니다.' : ''), false);
  render();
}

async function loadSourceFile(file) {
  try {
    const { wb } = await openBook(file);
    // 올인원 시트면 7_AI세특_작성 탭을, 아니면 읽을 수 있는 첫 시트를 쓴다.
    const order = wb.SheetNames.slice().sort((a, b) => /세특/.test(b) - /세특/.test(a));
    let last = null;
    for (const n of order) {
      const p = readSourceGrid(gridOf(wb, n));
      if (!p.error && p.items.some((x) => x.text || x.draft)) { setSource(p, '‘' + n + '’ 시트'); return; }
      last = last || p;
    }
    setSource(last && last.error ? last : { items: [], error: '세특이 들어 있는 시트를 찾지 못했습니다.' }, file.name);
  } catch (e) { say($('#neis-src-info'), e.message, true); }
}

async function loadSourceSheet() {
  const box = $('#neis-src-info'), GS = root.GoogleSheet;
  if (!GS || !GS.isCustomConnected()) {
    say(box, '연결한 구글 시트가 없습니다. [① 기록·시트 동기화]에서 연결하거나, 시트의 7_AI세특_작성 탭을 A4 칸부터 복사해 아래에 붙여넣으세요.', true);
    return;
  }
  const btn = $('#neis-src-sheet');
  btn.disabled = true;
  say(box, '구글 시트에서 읽는 중…', false);
  const res = await GS.pullFromMasterSheet();
  btn.disabled = false;
  if (!res || !res.success) { say(box, '구글 시트를 읽지 못했습니다' + (res && (res.error || res.msg) ? ' (' + (res.error || res.msg) + ')' : '') + '. 시트 내용을 복사해 붙여넣어도 됩니다.', true); return; }
  const grid = [['학번', '성명', '교사 최종 검수본']].concat((res.records || []).map((r) => [r.stuNumber, r.stuName, r.existingSetuk]));
  setSource(readSourceGrid(grid), '구글 시트 7_AI세특_작성 탭의 ‘교사 최종 검수본’');
}

/* 3단계 — 확인·저장 */
const LABEL = {
  fill: ['채움', 'ok'], same: ['이미 같음', 'ok'], keep: ['그대로 둠', 'mute'], none: ['세특 없음', 'warn'], empty: ['세특 빔', 'warn'],
  name: ['이름 다름', 'bad'], dup: ['중복', 'bad'], badrow: ['번호 확인', 'bad'],
};

function render() {
  const card = $('#neis-step3');
  const ready = !!(st.neis && st.source);
  card.classList.toggle('hidden', !ready);
  if (!ready) { st.result = null; return; }

  const res = st.result = matchRows(st.neis, st.source, { overwrite: $('#neis-overwrite').checked, useDraft: $('#neis-draft').checked });
  const c = res.counts;
  $('#neis-overwrite-wrap').classList.toggle('hidden', !res.canOverwrite);
  $('#neis-draft-wrap').classList.toggle('hidden', !res.canUseDraft);

  const lines = [];
  const missing = c.none + c.empty;
  lines.push(['ok', '학생 ' + res.rows.length + '명 중 ' + (c.fill + c.same) + '명의 세특이 들어갑니다.']);
  if (missing) lines.push(['warn', missing + '명은 세특이 없어 빈칸으로 남습니다.']);
  if (c.name) lines.push(['bad', c.name + '명은 번호는 같은데 이름이 달라 넣지 않았습니다. 학번이나 이름을 고친 뒤 다시 가져오세요.']);
  if (c.dup) lines.push(['bad', c.dup + '명은 서로 다른 세특이 두 개 이상이라 넣지 않았습니다. 하나만 남겨 주세요.']);
  if (c.badrow) lines.push(['bad', c.badrow + '줄은 나이스 파일의 반/번호를 읽지 못했습니다.']);
  if (res.over) lines.push(['bad', res.over + '명은 ' + LIMIT.toLocaleString() + '바이트를 넘습니다. 줄이지 않으면 나이스에 올라가지 않을 수 있습니다.']);
  if (c.keep) lines.push(['mute', c.keep + '명은 나이스에 이미 적힌 글을 그대로 두었습니다.']);
  if (res.nameUnchecked) lines.push(['warn', '나이스 파일의 성명 칸이 비어 있어 이름은 대조하지 못하고 반/번호로만 맞췄습니다.']);
  if (res.noClass) lines.push(['warn', '세특 자료에 반이 없어 ' + res.noClass + '명을 맞추지 못했습니다. 학번이나 반 열을 넣어 주세요.']);
  if (res.extra) lines.push(['mute', '세특 자료에만 있고 이 파일에는 없는 학생 ' + res.extra + '명은 쓰지 않았습니다. 다른 강의실 학생이면 정상입니다.']);
  $('#neis-summary').innerHTML = lines.map(([k, t]) => '<li class="is-' + k + '">' + esc(t) + '</li>').join('');

  $('#neis-rows').innerHTML = res.rows.map((x) => {
    const [label, tone] = LABEL[x.status];
    return '<tr><td class="nu-no">' + (x.n == null ? '-' : x.c + '반 ' + x.n + '번') + '</td><td>' + esc(x.name) + '</td>' +
      '<td><span class="nu-tag is-' + tone + '">' + label + '</span></td>' +
      '<td class="nu-num' + (x.over ? ' is-over' : '') + '">' + (x.final ? x.bytes.toLocaleString() : '') + '</td>' +
      '<td class="nu-text">' + (x.note ? '<small>' + esc(x.note) + '</small>' : '') +
      (x.usedDraft ? '<small>초안을 넣음</small>' : '') +
      (x.final ? '<div>' + esc(x.final) + '</div>' : '') + '</td></tr>';
  }).join('');

  const save = $('#neis-save');
  save.disabled = !st.file.isZip || !c.fill;
  $('#neis-save-hint').textContent = !st.file.isZip
    ? '예전 형식(.xls) 파일이라 바로 저장할 수 없습니다. [세특 열만 복사]를 쓰세요.'
    : !c.fill ? '새로 채울 세특이 없습니다.' : '';
}

function saveFile() {
  const edits = st.result.rows.filter((x) => x.status === 'fill').map((x) => ({ r: x.r, c: st.neis.cols.text, value: x.final }));
  const hint = $('#neis-save-hint');
  try {
    const out = patchXlsx(st.file.bytes, st.file.sheet, edits, XLSX);
    // 저장한 파일을 다시 읽어 넣은 글이 그대로인지 확인한 뒤에만 내려준다.
    const back = readNeisGrid(gridOf(XLSX.read(out, { type: 'array' }), st.file.sheet));
    const bad = st.result.rows.filter((x) => { const b = back && back.rows.find((y) => y.r === x.r); return !b || b.existing !== cleanText(x.final); });
    if (bad.length) throw new Error('저장한 파일을 다시 읽어 보니 ' + bad.length + '명의 글이 다릅니다.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = st.file.name.replace(/\.xlsx?$/i, '') + '_세특입력.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say(hint, '저장했습니다: ' + a.download, false);
  } catch (e) { say(hint, '저장하지 못했습니다 — ' + e.message + ' [세특 열만 복사]를 써 주세요.', true); }
}

async function copyColumn() {
  const hint = $('#neis-save-hint');
  const rows = st.result.rows;
  const cell = XLSX.utils.encode_cell({ r: rows[0].r, c: st.neis.cols.text });
  try {
    await navigator.clipboard.writeText(columnText(rows));
    say(hint, '복사했습니다. 나이스 파일의 ' + cell + ' 칸을 누르고 붙여넣으세요(Ctrl+V).', false);
  } catch (e) { say(hint, '브라우저가 복사를 막았습니다. 주소창의 권한 설정에서 클립보드를 허용해 주세요.', true); }
}

function bindDrop(zone, input, onFile) {
  zone.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => { if (input.files[0]) onFile(input.files[0]); input.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.remove('drag'); }));
  zone.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) onFile(f); });
}

bindDrop($('#neis-drop'), $('#neis-file'), loadNeis);
$('#neis-src-sheet').addEventListener('click', loadSourceSheet);
$('#neis-src-file-btn').addEventListener('click', () => $('#neis-src-file').click());
$('#neis-src-file').addEventListener('change', (e) => { if (e.target.files[0]) loadSourceFile(e.target.files[0]); e.target.value = ''; });
$('#neis-paste').addEventListener('paste', (e) => {
  const text = e.clipboardData && e.clipboardData.getData('text/plain');
  if (!text) return;
  e.preventDefault();
  e.target.value = '';
  setSource(readSourceGrid(root.parsePasted ? root.parsePasted(text) : text.split(/\r?\n/).map((l) => l.split('\t'))), '붙여넣은 내용');
});
$('#neis-overwrite').addEventListener('change', render);
$('#neis-draft').addEventListener('change', render);
$('#neis-save').addEventListener('click', saveFile);
$('#neis-copy').addEventListener('click', copyColumn);

})(typeof self !== 'undefined' ? self : this);
