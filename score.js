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

  // 점 주변이 어느 방향의 선인지. 모서리나 교차점처럼 방향이 분명하지 않으면 null.
  function direction(p, list) {
    const near = list.filter(q => (p[0]-q[0]) ** 2 + (p[1]-q[1]) ** 2 < 0.045 ** 2);
    if (near.length < 5) return null;
    const mx = near.reduce((a, q) => a + q[0], 0) / near.length, my = near.reduce((a, q) => a + q[1], 0) / near.length;
    let xx = 0, yy = 0, xy = 0;
    for (const [x, y] of near) { xx += (x-mx) ** 2; yy += (y-my) ** 2; xy += (x-mx) * (y-my); }
    if (Math.hypot(xx - yy, 2 * xy) / (xx + yy) < 0.8) return null;
    return Math.atan2(2 * xy, xx - yy) / 2;
  }

  // 쓴 선의 방향이 본보기 선과 평균 몇 도 어긋나는지. 흔들리거나 기울면 커진다.
  function angleError(target, strokes, move) {
    const errors = [], cache = new Map(), h = 4;
    for (const stroke of strokes) {
      const pts = resample([stroke]).map(move);
      for (let i = h; i < pts.length - h; i += 2) {
        const a = pts[i-h], b = pts[i+h];
        let at = 0, best = 9;
        target.forEach((q, j) => { const d = (pts[i][0]-q[0]) ** 2 + (pts[i][1]-q[1]) ** 2; if (d < best) { best = d; at = j; } });
        if (!cache.has(at)) cache.set(at, direction(target[at], target));
        const want = cache.get(at);
        if (want === null) continue;
        const diff = Math.abs(Math.atan2(b[1]-a[1], b[0]-a[0]) - want) % Math.PI;
        errors.push(Math.min(diff, Math.PI - diff) * 180 / Math.PI);
      }
    }
    if (errors.length < 5) return null;
    errors.sort((a, b) => a - b);
    const kept = errors.slice(0, Math.ceil(errors.length * 0.92));   // 모서리에서 튀는 값은 뺀다
    return kept.reduce((a, v) => a + v, 0) / kept.length;
  }

  function judge(target, strokes, lang) {
    const user = resample(strokes);
    const t = box(target), u = box(user);
    const tw = t[2]-t[0], th = t[3]-t[1], uw = u[2]-u[0], uh = u[3]-u[1];
    const tc = [(t[0]+t[2])/2, (t[1]+t[3])/2], uc = [(u[0]+u[2])/2, (u[1]+u[3])/2];
    const k = Math.hypot(tw, th) / Math.max(0.01, Math.hypot(uw, uh));
    // 모양은 위치와 크기를 맞춘 뒤 비교한다.
    const move = ([x, y]) => [tc[0] + (x - uc[0]) * k, tc[1] + (y - uc[1]) * k];
    const fit = user.map(move);
    const off = fit.map(p => nearest(p, target));
    const miss = target.map(p => nearest(p, fit));
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const coverage = miss.filter(d => d < 0.06).length / miss.length;
    // 평균만 보면 일부가 크게 벗어나도 묻히므로, 많이 벗어난 쪽(상위 10%)도 함께 본다.
    const worst = [...off].sort((a, b) => a - b)[Math.floor(off.length * 0.9)];
    const shape = clamp((100 - Math.max(0, (mean(off) + mean(miss)) / 2 - 0.008) * 1700 - Math.max(0, worst - 0.025) * 500) * coverage);
    const angle = angleError(target, strokes, move);
    const line = angle === null ? shape : clamp(100 - Math.max(0, angle - 4) * 5);
    const size = clamp(100 - Math.max(0, Math.abs(Math.log(1 / k)) - 0.08) * 160);
    const dx = uc[0] - tc[0], dy = uc[1] - tc[1];
    const position = clamp(100 - Math.max(0, Math.hypot(dx, dy) - 0.03) * 500);
    // 가중 평균에 더해, 모양이나 선이 나쁘면 총점이 그보다 많이 높지 않게 막는다.
    const detail = inspectStrokes(target, strokes.map(s => s.map(move)), direction, resample);
    const finish = detail.score;
    const total = clamp(Math.min(shape * 0.25 + line * 0.2 + finish * 0.45 + size * 0.05 + position * 0.05, line + 20, shape + 20, finish + 25));

    const tips = [];
    if (coverage < 0.85) tips.push('빠지거나 짧은 획이 있어요');
    if (line < 75) tips.push('선이 흔들리거나 방향이 어긋나요. 한 번에 곧게 그어 보세요');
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
    if (!tips.length) tips.push(total >= 90 ? '아주 좋아요!' : '획 모양을 본보기와 더 비슷하게 해 보세요');
    // 빨간 표시는 화면 좌표로 되돌려 준다.
    const back = ([x, y]) => [uc[0] + (x - tc[0]) / k, uc[1] + (y - tc[1]) / k];
    const marks = detail.issues.slice(0, 3).map(i => ({ seg:i.seg && i.seg.map(back), at:i.at && back(i.at) }));
    const finishTips = detail.issues.slice(0, 3).map(i => i.tip);
    if (finishTips.length) {
      // 구체적인 지적이 있으면 뭉뚱그린 말은 뺀다.
      for (const vague of ['아주 좋아요!', '획 모양을 본보기와 더 비슷하게 해 보세요']) if (tips.includes(vague)) tips.splice(tips.indexOf(vague), 1);
      tips.unshift(...finishTips);
    }
    return { total, shape, line, finish, size, position, tips, marks };
  }

  return { skeleton, judge, place };
})();
