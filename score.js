'use strict';
// 목표 글자의 뼈대(가운데 선)와 쓴 획을 비교한다.
const Score = (() => {
  const N = 160;

  // Zhang-Suen 세선화
  function thin(mask) {
    const at = (x, y) => mask[y * N + x];
    let changed = true;
    while (changed) {
      changed = false;
      for (const step of [0, 1]) {
        const drop = [];
        for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
          if (!at(x, y)) continue;
          const p = [at(x,y-1), at(x+1,y-1), at(x+1,y), at(x+1,y+1), at(x,y+1), at(x-1,y+1), at(x-1,y), at(x-1,y-1)];
          const b = p.reduce((a, v) => a + v, 0);
          if (b < 2 || b > 6) continue;
          let a = 0;
          for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) a++;
          if (a !== 1) continue;
          const [n, , e, , s, , w] = p;
          if (step === 0 ? (n && e && s) || (e && s && w) : (n && e && w) || (n && s && w)) continue;
          drop.push(y * N + x);
        }
        for (const i of drop) { mask[i] = 0; changed = true; }
      }
    }
    const points = [];
    for (let i = 0; i < mask.length; i++) if (mask[i]) points.push([(i % N) / N, Math.floor(i / N) / N]);
    return points;
  }

  // 글자를 어디에 놓을지: 영어는 기준선(0.72), 나머지는 칸 가운데.
  function place(g, ch, font, lang, size) {
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    let px = size * 0.72;
    g.font = `${px}px "${font}"`;
    if (lang === 'en') {
      const cap = g.measureText('H').actualBoundingBoxAscent / px;
      px = size * 0.54 / cap; g.font = `${px}px "${font}"`;
    }
    const m = g.measureText(ch);
    const x = size / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
    const y = lang === 'en' ? size * 0.72 : size / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    return [x, y];
  }

  function skeleton(ch, font, lang) {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently:true });
    const [x, y] = place(g, ch, font, lang, N);
    g.fillText(ch, x, y);
    const data = g.getImageData(0, 0, N, N).data;
    const mask = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) mask[i] = data[i * 4 + 3] > 110 ? 1 : 0;
    return thin(mask);
  }

  function resample(strokes, gap = 1 / N) {
    const out = [];
    for (const s of strokes) {
      out.push([s[0][0], s[0][1]]);
      for (let i = 1; i < s.length; i++) {
        const [ax, ay] = s[i-1], [bx, by] = s[i];
        const n = Math.ceil(Math.hypot(bx - ax, by - ay) / gap);
        for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
      }
    }
    return out;
  }

  const box = pts => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [9, 9, -9, -9]);
  const nearest = (p, list) => { let d = 9; for (const q of list) { const v = (p[0]-q[0]) ** 2 + (p[1]-q[1]) ** 2; if (v < d) d = v; } return Math.sqrt(d); };
  const clamp = v => Math.round(Math.max(0, Math.min(100, v)));

  // 곧은 가로획이 얼마나 기울었는지 (도, 오른쪽이 올라가면 +)
  function tilt(strokes) {
    let sum = 0, weight = 0;
    for (const s of strokes) {
      const a = s[0], b = s[s.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let path = 0;
      for (let i = 1; i < s.length; i++) path += Math.hypot(s[i][0] - s[i-1][0], s[i][1] - s[i-1][1]);
      if (len < 0.15 || len / path < 0.95) continue;
      const [l, r] = a[0] < b[0] ? [a, b] : [b, a];
      const deg = Math.atan2(l[1] - r[1], r[0] - l[0]) * 180 / Math.PI;
      if (Math.abs(deg) <= 25) { sum += deg * len; weight += len; }
    }
    return weight ? sum / weight : null;
  }

  function judge(target, strokes, lang) {
    const user = resample(strokes);
    const t = box(target), u = box(user);
    const tw = t[2]-t[0], th = t[3]-t[1], uw = u[2]-u[0], uh = u[3]-u[1];
    const tc = [(t[0]+t[2])/2, (t[1]+t[3])/2], uc = [(u[0]+u[2])/2, (u[1]+u[3])/2];
    const k = Math.hypot(tw, th) / Math.max(0.01, Math.hypot(uw, uh));
    // 모양은 위치와 크기를 맞춘 뒤 비교한다.
    const fit = user.map(([x, y]) => [tc[0] + (x - uc[0]) * k, tc[1] + (y - uc[1]) * k]);
    const off = fit.map(p => nearest(p, target));
    const miss = target.map(p => nearest(p, fit));
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const coverage = miss.filter(d => d < 0.06).length / miss.length;
    const shape = clamp((100 - Math.max(0, (mean(off) + mean(miss)) / 2 - 0.012) * 1300) * coverage);
    const size = clamp(100 - Math.max(0, Math.abs(Math.log(1 / k)) - 0.08) * 160);
    const dx = uc[0] - tc[0], dy = uc[1] - tc[1];
    const position = clamp(100 - Math.max(0, Math.hypot(dx, dy) - 0.03) * 500);
    const total = clamp(shape * 0.7 + size * 0.15 + position * 0.15);

    const tips = [];
    if (coverage < 0.85) tips.push('빠지거나 짧은 획이 있어요');
    if (1 / k > 1.15) tips.push('조금 작게 써 보세요'); else if (1 / k < 0.87) tips.push('조금 크게 써 보세요');
    if (tw > 0.2 && th > 0.2) {
      const ratio = (uw / uh) / (tw / th);
      if (ratio > 1.2) tips.push('옆으로 퍼졌어요'); else if (ratio < 0.83) tips.push('위아래로 길어요');
    }
    if (dx > 0.06) tips.push('왼쪽으로 옮겨 보세요'); else if (dx < -0.06) tips.push('오른쪽으로 옮겨 보세요');
    if (dy > 0.06) tips.push(lang === 'en' ? '줄보다 아래에 있어요' : '위로 올려 보세요');
    else if (dy < -0.06) tips.push(lang === 'en' ? '줄보다 위에 있어요' : '아래로 내려 보세요');
    const deg = lang === 'en' ? null : tilt(strokes);
    if (deg !== null && Math.abs(deg) > 5) tips.push(`가로획이 ${deg > 0 ? '오른쪽 위' : '오른쪽 아래'}로 ${Math.round(Math.abs(deg))}° 기울었어요`);
    if (!tips.length) tips.push(shape >= 85 ? '아주 좋아요!' : '획 모양을 본보기와 더 비슷하게 해 보세요');
    return { total, shape, size, position, tips };
  }

  return { skeleton, judge, place };
})();
