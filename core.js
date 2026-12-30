// 자모 분리 → 조합 → TTF 생성. 외부 라이브러리 없음.
// 좌표는 쓰기 칸 기준 0~1 (왼쪽 위가 0,0). 획 = [[x, y, 필압], ...]
(function (root) {
'use strict';

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];

// 자모별 획수. 첫 번째가 표준이고 나머지는 흔히 쓰는 변형.
const BASE = {
  ㄱ:[1], ㄴ:[1], ㄷ:[2], ㄹ:[3], ㅁ:[3], ㅂ:[4], ㅅ:[2], ㅇ:[1], ㅈ:[2,3], ㅊ:[3,4], ㅋ:[2], ㅌ:[3], ㅍ:[4], ㅎ:[3],
  ㅏ:[2], ㅐ:[3], ㅑ:[3], ㅒ:[4], ㅓ:[2], ㅔ:[3], ㅕ:[3], ㅖ:[4], ㅗ:[2], ㅘ:[4], ㅙ:[5], ㅚ:[3], ㅛ:[3],
  ㅜ:[2], ㅝ:[4], ㅞ:[5], ㅟ:[3], ㅠ:[3], ㅡ:[1], ㅢ:[2], ㅣ:[1],
};
// 겹자음: 샘플이 없으면 두 자모를 나란히 붙여 만든다.
const PAIR = { ㄲ:'ㄱㄱ', ㄸ:'ㄷㄷ', ㅃ:'ㅂㅂ', ㅆ:'ㅅㅅ', ㅉ:'ㅈㅈ', ㄳ:'ㄱㅅ', ㄵ:'ㄴㅈ', ㄶ:'ㄴㅎ', ㄺ:'ㄹㄱ',
  ㄻ:'ㄹㅁ', ㄼ:'ㄹㅂ', ㄽ:'ㄹㅅ', ㄾ:'ㄹㅌ', ㄿ:'ㄹㅍ', ㅀ:'ㄹㅎ', ㅄ:'ㅂㅅ' };

function strokeOptions(j) {
  if (BASE[j]) return BASE[j];
  const out = [];
  for (const a of BASE[PAIR[j][0]]) for (const b of BASE[PAIR[j][1]]) if (!out.includes(a + b)) out.push(a + b);
  return out;
}

const vowelType = v => 'ㅏㅐㅑㅒㅓㅔㅕㅖㅣ'.includes(v) ? 'V' : 'ㅗㅛㅜㅠㅡ'.includes(v) ? 'H' : 'M';

function decompose(ch) {
  const n = ch.codePointAt(0) - 0xAC00;
  if (n < 0 || n > 11171) return null;
  const cho = CHO[Math.floor(n / 588)], jung = JUNG[Math.floor((n % 588) / 28)], jong = JONG[n % 28];
  const vt = vowelType(jung), f = jong ? 1 : 0;
  const parts = [{ role:'cho', jamo:cho, ctx:vt + f }, { role:'jung', jamo:jung, ctx:vt + f }];
  if (jong) parts.push({ role:'jong', jamo:jong, ctx:vt + '1' });
  return parts;
}

function bbox(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const [x, y] of s) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

// 획 순서(초성→중성→종성)와 획수로 나눈다.
function segment(ch, strokes) {
  const parts = decompose(ch);
  const opts = parts.map(p => strokeOptions(p.jamo));
  let best = null;
  (function walk(i, sum, counts, penalty) {
    if (i === parts.length) {
      if (sum === strokes.length && (!best || penalty < best.penalty)) best = { counts, penalty };
      return;
    }
    opts[i].forEach((c, k) => walk(i + 1, sum + c, [...counts, c], penalty + k));
  })(0, 0, [], 0);
  const expected = opts.reduce((a, o) => a + o[0], 0);
  if (!best) return { ok:false, expected, got:strokes.length };
  let at = 0;
  const units = parts.map((p, i) => {
    const s = strokes.slice(at, at += best.counts[i]);
    return { ...p, strokes:s, box:bbox(s) };
  });
  return { ok:true, expected, units };
}

const DEFAULT_BOX = {
  cho:  { V0:[.12,.18,.52,.76], V1:[.14,.08,.52,.48], H0:[.26,.10,.74,.46], H1:[.26,.07,.74,.34], M0:[.14,.12,.50,.48], M1:[.14,.07,.50,.36] },
  jung: { V0:[.62,.08,.84,.92], V1:[.62,.06,.84,.56], H0:[.10,.52,.90,.88], H1:[.10,.40,.90,.62], M0:[.10,.10,.86,.88], M1:[.10,.07,.86,.60] },
  jong: { V1:[.24,.62,.80,.93], H1:[.22,.67,.78,.94], M1:[.22,.65,.80,.94] },
};

// 획수가 달라도(이어 쓰거나 끊어 쓴 경우) 자리로 나눈다: 점마다 가장 가까운 초·중·종성 자리에 맡긴다.
function splitByPlace(ch, strokes) {
  const parts = decompose(ch);
  const boxes = parts.map(p => DEFAULT_BOX[p.role][p.ctx]);
  const frame = bbox([boxes.flatMap(b => [[b[0], b[1]], [b[2], b[3]]])]);
  const own = bbox(strokes);
  const map = (v, i) => frame[i] + (v - own[i]) / Math.max(0.05, own[i + 2] - own[i]) * (frame[i + 2] - frame[i]);
  const far = (x, y, b) => Math.hypot(Math.max(b[0] - x, x - b[2], 0), Math.max(b[1] - y, y - b[3], 0))
    + 0.1 * Math.hypot(x - (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2);
  const got = parts.map(() => []);
  for (const s of strokes) {
    let from = 0, last = -1;
    const owner = s.map(([x, y]) => {
      const d = boxes.map(b => far(map(x, 0), map(y, 1), b));
      return d.indexOf(Math.min(...d));
    });
    for (let i = 1; i <= s.length; i++) {
      if (i < s.length && owner[i] === owner[from]) continue;
      if (i - from > 1 || s.length === 1) got[owner[from]].push(s.slice(from, i));
      from = i;
    }
  }
  return parts.map((p, i) => got[i].length ? { ...p, strokes:got[i], box:bbox(got[i]) } : null).filter(Boolean);
}

// 쓴 샘플들을 자모 사전으로 만든다. 획수가 맞는 글자를 먼저 쓰고,
// 그래도 없는 자모는 획수가 안 맞는 글자에서 자리로 잘라 채운다.
function buildLibrary(samples) {
  const lib = { units:{}, boxes:{} };
  const add = u => {
    (lib.units[u.role + u.jamo] ||= []).push(u);
    (lib.boxes[u.role + u.ctx] ||= []).push(u.box);
  };
  const rest = [];
  for (const s of samples) {
    const seg = segment(s.ch, s.strokes);
    if (seg.ok) seg.units.forEach(add); else rest.push(s);
  }
  const had = new Set(Object.keys(lib.units));
  for (const s of rest) for (const u of splitByPlace(s.ch, s.strokes)) if (!had.has(u.role + u.jamo)) add(u);
  return lib;
}

function targetBox(lib, role, ctx) {
  const list = lib.boxes[role + ctx];
  // 중성은 모음마다 모양 차이가 커서 평균을 내지 않는다.
  if (!list || role === 'jung') return DEFAULT_BOX[role][ctx];
  return [0, 1, 2, 3].map(i => list.reduce((a, b) => a + b[i], 0) / list.length);
}

// 원래 상자를 목표 상자에 맞춘다. 가로획처럼 납작한 방향은 늘리지 않고 가운데만 맞춘다.
function fit(strokes, from, to) {
  const axis = i => {
    const a = from[i + 2] - from[i], b = to[i + 2] - to[i];
    const k = a < 0.08 ? 1 : Math.min(2, Math.max(0.35, b / a));
    const c0 = (from[i] + from[i + 2]) / 2, c1 = (to[i] + to[i + 2]) / 2;
    return v => c1 + (v - c0) * k;
  };
  const fx = axis(0), fy = axis(1);
  return strokes.map(s => s.map(([x, y, p]) => [fx(x), fy(y), p]));
}

function pickSample(lib, role, jamo, ctx) {
  const roles = role === 'jung' ? ['jung'] : role === 'cho' ? ['cho', 'jong'] : ['jong', 'cho'];
  for (const r of roles) {
    const list = lib.units[r + jamo];
    if (!list) continue;
    const score = u => (r === role && u.ctx === ctx ? 0 : u.ctx[0] === ctx[0] ? 1 : u.ctx[1] === ctx[1] ? 2 : 3);
    let best = list[0];
    for (const u of list) if (score(u) <= score(best)) best = u; // 같은 조건이면 최근 글씨
    return { unit:best, exact:r === role && best.ctx === ctx };
  }
  return null;
}

// 한 자리(초/중/종)의 획을 만든다. 재료가 없으면 null.
function composeRole(lib, role, jamo, ctx) {
  const hit = pickSample(lib, role, jamo, ctx);
  if (hit && hit.exact) return hit.unit.strokes;
  const box = targetBox(lib, role, ctx);
  if (hit) return fit(hit.unit.strokes, hit.unit.box, box);
  if (role !== 'jung' && PAIR[jamo]) {
    const mid = (box[0] + box[2]) / 2;
    const halves = [[box[0], box[1], mid - .01, box[3]], [mid + .01, box[1], box[2], box[3]]];
    const out = [];
    for (let i = 0; i < 2; i++) {
      const h = pickSample(lib, role, PAIR[jamo][i], ctx);
      if (!h) return null;
      out.push(...fit(h.unit.strokes, h.unit.box, halves[i]));
    }
    return out;
  }
  return null;
}

// 낱자(ㄱ, ㅏ, ㄳ ...)를 칸 가운데에 만든다.
const LETTERS = Array.from({ length:0x3163 - 0x3131 + 1 }, (_, i) => String.fromCodePoint(0x3131 + i));
function composeLetter(lib, ch) {
  if (JUNG.includes(ch)) {
    const hit = pickSample(lib, 'jung', ch, 'V0');
    if (!hit) return null;
    const box = { V:[.36, .10, .64, .90], H:[.12, .34, .88, .66], M:[.12, .12, .88, .88] }[vowelType(ch)];
    return fit(hit.unit.strokes, hit.unit.box, box);
  }
  const box = [.22, .20, .78, .80];
  const hit = pickSample(lib, 'cho', ch, 'V0');
  if (hit) return fit(hit.unit.strokes, hit.unit.box, box);
  if (!PAIR[ch]) return null;
  const halves = [[box[0] - .06, box[1], .49, box[3]], [.51, box[1], box[2] + .06, box[3]]];
  const out = [];
  for (let i = 0; i < 2; i++) {
    const h = pickSample(lib, 'cho', PAIR[ch][i], 'V0');
    if (!h) return null;
    out.push(...fit(h.unit.strokes, h.unit.box, halves[i]));
  }
  return out;
}

function compose(lib, ch) {
  const parts = decompose(ch);
  if (!parts) return null;
  const out = [];
  for (const p of parts) {
    const s = composeRole(lib, p.role, p.jamo, p.ctx);
    if (!s) return null;
    out.push({ ...p, strokes:s });
  }
  return out;
}

/* ---------- TTF ---------- */

const PEN = 24; // 획 반지름 (1000 단위 기준)
const toFont = ([x, y, p]) => [50 + x * 900, 830 - y * 960, PEN * (0.75 + 0.5 * (p ?? 0.5))];

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay);
  let idx = 0, max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    const d = len < 1e-6 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
    if (d > max) { max = d; idx = i; }
  }
  if (max <= eps) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}

// 획을 겹치는 캡슐 모양 외곽선들로 바꾼다. 모두 시계 방향이라 겹쳐도 채워진다.
function outlines(strokes) {
  const contours = [];
  const arc = (out, [x, y, r], from, sweep, steps) => {
    for (let i = 0; i <= steps; i++) {
      const a = from - (sweep * i) / steps;
      out.push([Math.round(x + r * Math.cos(a)), Math.round(y + r * Math.sin(a))]);
    }
  };
  for (const stroke of strokes) {
    const pts = simplify(stroke.map(toFont), 3);
    const segs = [];
    for (let i = 1; i < pts.length; i++)
      if (Math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]) > 1) segs.push([pts[i-1], pts[i]]);
    if (!segs.length) { const c = []; arc(c, pts[0], 0, Math.PI * 7 / 4, 7); contours.push(c); continue; }
    for (const [a, b] of segs) {
      const t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = [];
      arc(c, b, t + Math.PI / 2, Math.PI, 4);
      arc(c, a, t - Math.PI / 2, Math.PI, 4);
      contours.push(c);
    }
  }
  return contours;
}

class Bytes {
  constructor() { this.a = []; }
  u8(v) { this.a.push(v & 255); return this; }
  u16(v) { return this.u8(v >> 8).u8(v); }
  u32(v) { return this.u16(Math.floor(v / 65536)).u16(v % 65536); }
  str(s) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
  push(arr) { for (const v of arr) this.a.push(v); return this; }
  pad(n = 4) { while (this.a.length % n) this.a.push(0); return this; }
  get length() { return this.a.length; }
}

function simpleGlyph(contours) {
  if (!contours.length) return { data:[], box:null, points:0, contours:0 };
  const pts = contours.flat(), box = bbox([pts]);
  const b = new Bytes();
  b.u16(contours.length); box.forEach(v => b.u16(v));
  let end = -1;
  for (const c of contours) b.u16(end += c.length);
  b.u16(0);
  for (let i = 0; i < pts.length; i++) b.u8(1);
  for (const axis of [0, 1]) { let prev = 0; for (const p of pts) { b.u16(p[axis] - prev); prev = p[axis]; } }
  return { data:b.pad(2).a, box, points:pts.length, contours:contours.length };
}

function compositeGlyph(ids, glyphs) {
  const kids = ids.map(i => glyphs[i]);
  const box = [0, 1, 2, 3].map(i => (i < 2 ? Math.min : Math.max)(...kids.map(k => k.box[i])));
  const b = new Bytes();
  b.u16(-1); box.forEach(v => b.u16(v));
  ids.forEach((id, i) => b.u16(0x0002 | (i < ids.length - 1 ? 0x0020 : 0)).u16(id).u8(0).u8(0));
  return { data:b.pad(2).a, box, composite:true,
    points:kids.reduce((a, k) => a + k.points, 0), contours:kids.reduce((a, k) => a + k.contours, 0) };
}

function cmapTable(map) { // [[codepoint, gid]] 오름차순
  const segs = [];
  for (const [cp, gid] of map) {
    const last = segs[segs.length - 1];
    if (last && cp === last.end + 1 && gid - cp === last.delta) last.end = cp;
    else segs.push({ start:cp, end:cp, delta:gid - cp });
  }
  segs.push({ start:0xFFFF, end:0xFFFF, delta:1 });
  const n = segs.length, pow = 2 ** Math.floor(Math.log2(n));
  const b = new Bytes();
  b.u16(0).u16(1).u16(3).u16(1).u32(12);
  b.u16(4).u16(16 + n * 8).u16(0).u16(n * 2).u16(pow * 2).u16(Math.log2(pow)).u16((n - pow) * 2);
  segs.forEach(s => b.u16(s.end)); b.u16(0);
  segs.forEach(s => b.u16(s.start));
  segs.forEach(s => b.u16(s.delta & 0xFFFF));
  segs.forEach(() => b.u16(0));
  return b.a;
}

function nameTable(family) {
  const recs = [[1, family], [2, 'Regular'], [3, family + ' PoC'], [4, family], [5, 'Version 0.1'], [6, family.replace(/\s/g, '') + '-Regular']];
  const b = new Bytes(), str = new Bytes();
  b.u16(0).u16(recs.length).u16(6 + recs.length * 12);
  for (const [id, s] of recs) {
    b.u16(3).u16(1).u16(0x409).u16(id).u16(s.length * 2).u16(str.length);
    for (const c of s) str.u16(c.charCodeAt(0));
  }
  return b.push(str.a).a;
}

function checksum(a) {
  let s = 0;
  for (let i = 0; i < a.length; i += 4)
    s = (s + (((a[i] || 0) << 24) | ((a[i+1] || 0) << 16) | ((a[i+2] || 0) << 8) | (a[i+3] || 0)) >>> 0) >>> 0;
  return s;
}

// 영어는 기준선(칸의 72%)에 맞추고 글자 폭만큼만 차지한다.
function latinGlyph(strokes) {
  const [x0, , x1] = bbox(strokes);
  const moved = strokes.map(s => s.map(([x, y, p]) => [(10 + (x - x0) * 1200) / 900, (830 - (0.72 - y) * 1200) / 960, p]));
  return { glyph:simpleGlyph(outlines(moved)), width:Math.round((x1 - x0) * 1200) + 120 };
}

// samples: 조합에 쓰는 한글, extras: 쓴 모양 그대로 넣는 글자 [{ch, strokes, latin, width}]
// 직접 쓴 글자는 조합보다 먼저다. data: 글꼴에 함께 담아 둘 표 (이름 4글자 → 바이트)
function buildTTF(samples, family = 'Chicken Hand', extras = [], data = {}) {
  const lib = buildLibrary(samples);
  const notdef = simpleGlyph([
    [[100,0],[100,700],[900,700],[900,0]], [[150,50],[850,50],[850,650],[150,650]]]);
  const glyphs = [notdef, simpleGlyph([])];
  const adv = [1000, 500];
  const map = [[0x20, 1]];
  const cache = new Map();
  let count = 0;
  for (const e of [...extras].sort((a, b) => a.ch.codePointAt(0) - b.ch.codePointAt(0))) {
    const made = e.latin ? latinGlyph(e.strokes) : { glyph:simpleGlyph(outlines(e.strokes)), width:e.width ?? 1000 };
    map.push([e.ch.codePointAt(0), glyphs.push(made.glyph) - 1]);
    adv.push(made.width);
  }
  const written = new Set(map.map(m => m[0]));
  for (let cp = 0xAC00; cp <= 0xD7A3; cp++) {
    if (written.has(cp)) { count++; continue; }
    const ids = [];
    for (const p of decompose(String.fromCodePoint(cp))) {
      const key = p.role + p.jamo + p.ctx;
      if (!cache.has(key)) {
        const s = composeRole(lib, p.role, p.jamo, p.ctx);
        cache.set(key, s ? glyphs.push(simpleGlyph(outlines(s))) - 1 : null);
        if (s) adv.push(1000);
      }
      const id = cache.get(key);
      if (id === null) { ids.length = 0; break; }
      ids.push(id);
    }
    if (!ids.length) continue;
    map.push([cp, glyphs.push(compositeGlyph(ids, glyphs)) - 1]);
    adv.push(1000);
    count++;
  }

  const missing = [];
  for (const ch of LETTERS) {
    if (written.has(ch.codePointAt(0))) continue;
    const s = composeLetter(lib, ch);
    if (!s) { missing.push(ch); continue; }
    map.push([ch.codePointAt(0), glyphs.push(simpleGlyph(outlines(s))) - 1]);
    adv.push(1000);
  }
  map.sort((a, b) => a[0] - b[0]);
  const glyf = new Bytes(), loca = new Bytes(), hmtx = new Bytes();
  for (const g of glyphs) { loca.u32(glyf.length); glyf.push(g.data).pad(4); }
  loca.u32(glyf.length);
  glyphs.forEach((g, i) => hmtx.u16(adv[i]).u16(g.box ? g.box[0] : 0));

  const boxes = glyphs.filter(g => g.box).map(g => g.box);
  const all = [0, 1, 2, 3].map(i => boxes.reduce((a, b) => (i < 2 ? Math.min(a, b[i]) : Math.max(a, b[i])), boxes[0][i]));
  const asc = Math.max(880, all[3]), desc = Math.min(-200, all[1]);

  const head = new Bytes().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5F0F3CF5).u16(0x000B).u16(1000)
    .u32(0).u32(0).u32(0).u32(0);
  all.forEach(v => head.u16(v));
  head.u16(0).u16(8).u16(2).u16(1).u16(0);

  const hhea = new Bytes().u32(0x00010000).u16(asc).u16(desc).u16(0).u16(adv.reduce((a, b) => Math.max(a, b), 0)).u16(all[0]).u16(0).u16(all[2])
    .u16(1).u16(0).u16(0).u32(0).u32(0).u16(0).u16(glyphs.length);

  const simple = glyphs.filter(g => !g.composite), comps = glyphs.filter(g => g.composite);
  const top = (list, k) => list.reduce((a, g) => Math.max(a, g[k]), 0);
  const maxp = new Bytes().u32(0x00010000).u16(glyphs.length).u16(top(simple, 'points')).u16(top(simple, 'contours'))
    .u16(top(comps, 'points')).u16(top(comps, 'contours')).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(3).u16(1);

  const os2 = new Bytes().u16(4).u16(1000).u16(400).u16(5).u16(0)
    .u16(650).u16(600).u16(0).u16(75).u16(650).u16(600).u16(0).u16(350).u16(50).u16(300).u16(0);
  for (let i = 0; i < 10; i++) os2.u8(0);
  os2.u32(1).u32((1 << 24) | (1 << 17) | (1 << 27)).u32(0).u32(0).str('CHKN').u16(0x40).u16(0x20).u16(Math.min(0xFFFF, map[map.length-1][0]))
    .u16(asc).u16(desc).u16(0).u16(asc).u16(-desc).u32((1 << 19) | (1 << 17)).u32(0).u16(500).u16(700).u16(0).u16(32).u16(3);

  const post = new Bytes().u32(0x00030000).u32(0).u16(-100).u16(50).u32(0).u32(0).u32(0).u32(0).u32(0);

  const tables = { 'OS/2':os2.a, cmap:cmapTable(map), glyf:glyf.a, head:head.a, hhea:hhea.a, hmtx:hmtx.a,
    loca:loca.a, maxp:maxp.a, name:nameTable(family), post:post.a, ...data };
  const tags = Object.keys(tables).sort();
  const pow = 2 ** Math.floor(Math.log2(tags.length));
  const dir = new Bytes().u32(0x00010000).u16(tags.length).u16(pow * 16).u16(Math.log2(pow)).u16((tags.length - pow) * 16);
  let offset = 12 + tags.length * 16, headAt = 0;
  for (const t of tags) {
    dir.str(t).u32(checksum(tables[t])).u32(offset).u32(tables[t].length);
    if (t === 'head') headAt = offset;
    offset += Math.ceil(tables[t].length / 4) * 4;
  }
  const out = new Uint8Array(offset);
  out.set(dir.a, 0);
  let at = dir.length;
  for (const t of tags) { out.set(tables[t], at); at += Math.ceil(tables[t].length / 4) * 4; }
  const adj = (0xB1B0AFBA - checksum(out)) >>> 0;
  new DataView(out.buffer).setUint32(headAt + 8, adj);
  return { bytes:out, syllables:count, letters:LETTERS.length - missing.length, missing };
}

// 모든 자모가 한 번 이상 들어가도록 고른 진단 글자.
const PROMPTS = [...'한글꽃밭에서쓰는마음달빛아래작은집웃소리햇살좋날키큰나무옆풀잎처럼예쁜얘기왜뭐귀뭔궤갖부엌히읗여우야유효과워의외찌개빵땅걔쥐깊숲흙닭타밖있박또'];

root.Chicken = { CHO, JUNG, JONG, LETTERS, PROMPTS:[...new Set(PROMPTS)], decompose, segment, strokeOptions, buildLibrary, compose, buildTTF };
})(typeof window !== 'undefined' ? window : globalThis);
