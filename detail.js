'use strict';
// 획 하나하나 검사: 기울기(본보기 대비), 휨, 짧게 끝남, 맞닿는 곳의 벌어짐.
// 입력 좌표는 크기와 위치를 본보기에 맞춘 뒤의 값이다.
function inspectStrokes(target, strokes, direction, resample) {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const issues = [];
  let slack = 0;   // 지적할 만큼은 아닌 작은 흠의 합
  const little = (v, from, to) => Math.max(0, Math.min(v, to) - from) / (to - from);   // 0~1
  const where = ([x, y]) => (x < 0.4 ? '왼쪽' : x > 0.6 ? '오른쪽' : '가운데') + (y < 0.4 ? ' 위' : y > 0.6 ? ' 아래' : '');

  // 꺾이는 곳에서 나눠 곧은 조각으로 만든다.
  function pieces(pts) {
    const out = []; let from = 0; const h = 8;
    for (let i = h; i < pts.length - h; i++) {
      const a = Math.atan2(pts[i][1] - pts[i-h][1], pts[i][0] - pts[i-h][0]);
      const b = Math.atan2(pts[i+h][1] - pts[i][1], pts[i+h][0] - pts[i][0]);
      if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > 0.95) { out.push(pts.slice(from, i + 1)); from = i; i += h; }
    }
    out.push(pts.slice(from));
    return out;
  }
  // 점들의 주축: 중심, 방향 벡터
  function axis(pts, horizontal) {
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let xx = 0, yy = 0, xy = 0;
    for (const [x, y] of pts) { xx += (x-mx) ** 2; yy += (y-my) ** 2; xy += (x-mx) * (y-my); }
    const t = Math.atan2(2 * xy, xx - yy) / 2;
    let u = [Math.cos(t), Math.sin(t)];
    if (horizontal ? u[0] < 0 : u[1] < 0) u = [-u[0], -u[1]];   // 가로는 왼→오, 세로는 위→아래
    const along = p => (p[0]-mx) * u[0] + (p[1]-my) * u[1];
    const across = p => -(p[0]-mx) * u[1] + (p[1]-my) * u[0];
    return { u, along, across };
  }
  // 양 끝을 이은 선에서 벗어난 폭 (길이 대비)
  function bow(pts, ax) {
    const sorted = [...pts].sort((a, b) => ax.along(a) - ax.along(b));
    const a = sorted[0], b = sorted[sorted.length - 1], len = dist(a, b);
    // 짧은 획은 작은 떨림도 비율이 커지므로 길이를 최소 0.25로 본다.
    // 왼쪽으로 벗어난 최대치와 오른쪽 최대치를 합쳐, 한쪽 휨과 구불거림을 모두 잡는다.
    const side = sorted.map(p => ((b[0]-a[0]) * (a[1]-p[1]) - (a[0]-p[0]) * (b[1]-a[1])) / len);
    return (Math.max(0, ...side) - Math.min(0, ...side)) / Math.max(len, 0.25);
  }

  // 본보기 자체가 굽은 곳(ㅋ, ㅅ의 삐침 등)은 곧은 획 기준을 대지 않는다.
  function curved(seg) {
    const turns = [];
    const a = seg[0], b = seg[seg.length - 1], chord = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let i = 4; i < seg.length - 4; i += 4) {
      let near = null, best = 0.05;
      for (const q of target) { const d = dist(q, seg[i]); if (d < best) { best = d; near = q; } }
      const d = near && direction(near, target);
      if (d === null) continue;
      const turn = Math.atan2(Math.sin(2 * (d - chord)), Math.cos(2 * (d - chord))) / 2;
      if (Math.abs(turn) < 0.7) turns.push(turn);   // 모서리에서 만나는 다른 획의 방향은 뺀다
    }
    if (turns.length < 6) return false;
    turns.sort((a, b) => a - b);
    return (turns[Math.floor(turns.length * 0.9)] - turns[Math.floor(turns.length * 0.1)]) * 180 / Math.PI > 18;
  }

  const lines = strokes.map(s => resample([s]));
  for (const pts of lines) for (const seg of pieces(pts)) {
    const a = seg[0], b = seg[seg.length - 1];
    if (seg.length < 8 || dist(a, b) < 0.1 || curved(seg)) continue;
    const slant = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI;
    const horizontal = slant < 35 || slant > 145;
    if (!horizontal && (slant < 55 || slant > 125)) continue;   // 사선과 곡선은 건너뛴다
    const ax = axis(seg, horizontal);
    const lo = Math.min(...seg.map(ax.along)), hi = Math.max(...seg.map(ax.along));
    // 이 조각에 해당하는 본보기 선
    const match = target.filter(q => {
      const t = ax.along(q), d = direction(q, target);
      return d !== null && Math.abs(ax.across(q)) < 0.055 && t > lo - 0.1 && t < hi + 0.1
        && Math.abs(Math.cos(d) * ax.u[0] + Math.sin(d) * ax.u[1]) > 0.85;
    });
    if (match.length < 10) continue;
    const want = axis(match, horizontal);
    const mid = seg[seg.length >> 1], name = `${where(mid)} ${horizontal ? '가로획' : '세로획'}`;

    // 화면은 y가 아래로 커지므로 가로획은 부호를 뒤집어 "올라가면 +"
    const angle = u => horizontal ? -Math.atan2(u[1], u[0]) * 180 / Math.PI : Math.atan2(u[0], u[1]) * 180 / Math.PI;
    const off = angle(ax.u) - angle(want.u);
    const free = horizontal && off > 0 ? 3 : 2;
    if (Math.abs(off) > free) issues.push({
      cost:Math.min(22, 2 + (Math.abs(off) - free) * (horizontal && off < 0 ? 4 : 3.4)), seg,
      tip:horizontal ? `${name}을 ${Math.round(Math.abs(off))}° 더 ${off < 0 ? '올려' : '눕혀'} 주세요`
        : `${name}이 아래로 갈수록 ${off > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.round(Math.abs(off))}° 밀려요`,
    });
    const extra = bow(seg, ax) - bow(match, want);
    if (extra > 0.018) issues.push({ cost:Math.min(18, 4 + (extra - 0.018) * 450), seg, tip:`${name}이 휘거나 흔들렸어요. 한 번에 곧게 그어 보세요` });
    slack += little(Math.abs(off), 0.8, free) + little(extra, 0.004, 0.018);
    const tlo = Math.min(...match.map(ax.along)), thi = Math.max(...match.map(ax.along));
    const short = Math.max(0, lo - tlo) + Math.max(0, thi - hi);
    slack += little(short, 0.004, 0.018);
    if (short > 0.018) issues.push({ cost:Math.min(18, 3 + (short - 0.018) * 320), seg, tip:`${name}이 짧게 끝났어요` });
  }

  // 본보기에서는 이어지는데 벌어진 곳: 획 끝에서 다른 획까지의 틈이 본보기 선 위에 있는지
  const nearTarget = p => Math.min(...target.map(q => dist(p, q)));
  const seen = [];
  lines.forEach((pts, i) => {
    for (const end of [pts[0], pts[pts.length - 1]]) {
      let best = null, gap = 9;
      lines.forEach((other, j) => {
        // 이미 닿아 있는 획(예: ㅏ의 곁줄기와 기둥)의 반대쪽 끝은 검사하지 않는다.
        if (i === j || pts.some(q => other.some(p => dist(q, p) < 0.038))) return;
        for (const p of other) { const d = dist(end, p); if (d < gap) { gap = d; best = p; } }
      });
      if (!best || gap < 0.038 || gap > 0.13) continue;   // 0.038: 획 굵기 안쪽이면 닿은 것
      const steps = Math.ceil(gap / 0.006);
      const between = Array.from({ length:steps - 1 }, (_, n) => { const k = (n + 1) / steps; return [end[0] + (best[0] - end[0]) * k, end[1] + (best[1] - end[1]) * k]; });
      if (between.some(p => nearTarget(p) > 0.018) || seen.some(p => dist(p, end) < 0.08)) continue;
      seen.push(end);
      issues.push({ cost:Math.min(22, 12 + (gap - 0.038) * 200), at:[(end[0] + best[0]) / 2, (end[1] + best[1]) / 2],
        tip:`${where(end)} 모서리가 벌어졌어요. 끝까지 닿게 써 주세요` });
    }
  });

  // 만나야 할 곳을 지나 삐져나온 끝: 획 끝 가까이에서 다른 획을 가로지르고, 그 바깥은 본보기에 없다.
  lines.forEach((pts, i) => {
    for (const path of [pts, [...pts].reverse()]) {
      let length = 0, tail = 0, closest = 9;
      for (let n = 0; n < path.length && length < 0.06; n++) {
        if (n) length += dist(path[n], path[n-1]);
        lines.forEach((other, j) => {
          if (i !== j) for (const q of other) { const d = dist(path[n], q); if (d < closest) { closest = d; tail = length; } }
        });
      }
      const tip = path[0];
      if (closest > 0.008 || tail < 0.011 || nearTarget(tip) < 0.01) continue;
      issues.push({ cost:Math.min(20, 9 + (tail - 0.011) * 300), at:tip,
        tip:`${where(tip)} 획이 선 밖으로 삐져나왔어요. 만나는 곳에서 멈춰 주세요` });
    }
  });

  issues.sort((a, b) => b.cost - a.cost);
  const score = Math.round(Math.max(0, 100 - Math.max(Math.min(15, slack * 5), issues.reduce((a, v, i) => a + v.cost * Math.max(0.2, 1 - i * 0.2), 0))));   // 뒤쪽 지적일수록 덜 깎는다
  return { score, issues };
}
