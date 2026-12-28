'use strict';
// 한 줄로 쓴 획을 글자 단위로 묶고, 줄의 기울기와 크기 균일도를 잰다.
function analyzeLine(strokes, count) {
  const boxes = strokes.map(s => s.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [9, 9, -9, -9]))
    .sort((a, b) => a[0] - b[0]);
  const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  // 가로로 겹치는 획은 같은 글자. 남는 조각은 간격이 가장 좁은 것부터 합쳐 글자 수에 맞춘다.
  const groups = [];
  for (const b of boxes) {
    const last = groups[groups.length - 1];
    if (last && b[0] <= last[2]) groups[groups.length - 1] = join(last, b); else groups.push(b);
  }
  while (groups.length > count) {
    let at = 0;
    for (let i = 1; i < groups.length - 1; i++) if (groups[i+1][0] - groups[i][2] < groups[at+1][0] - groups[at][2]) at = i;
    groups.splice(at, 2, join(groups[at], groups[at+1]));
  }
  if (groups.length < Math.max(3, Math.ceil(count * 0.7))) return null;

  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2; };
  const centers = groups.map(b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  // Theil–Sen: 모든 두 점 기울기의 중앙값이라 튀는 글자 하나에 덜 흔들린다.
  const slopes = [];
  for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++)
    slopes.push((centers[j][1] - centers[i][1]) / (centers[j][0] - centers[i][0]));
  const slope = median(slopes), base = median(centers.map(([x, y]) => y - slope * x));
  const sizes = groups.map(b => Math.max(b[2] - b[0], b[3] - b[1]));
  const mean = sizes.reduce((a, v) => a + v, 0) / sizes.length;
  const spread = Math.sqrt(sizes.reduce((a, v) => a + (v - mean) ** 2, 0) / sizes.length) / mean;
  const wobble = Math.sqrt(centers.reduce((a, [x, y]) => a + (y - slope * x - base) ** 2, 0) / centers.length) / mean;
  const degrees = -Math.atan(slope) * 180 / Math.PI;   // + 는 오른쪽이 올라감

  const clamp = v => Math.round(Math.max(0, Math.min(100, v)));
  const straight = clamp(100 - Math.max(0, Math.abs(degrees) - 0.7) * 16 - Math.max(0, wobble - 0.06) * 280);
  const even = clamp(100 - Math.max(0, spread - 0.09) * 300);
  const total = clamp(Math.min(straight * 0.65 + even * 0.35, straight + 20, even + 25));
  const tips = [];
  if (Math.abs(degrees) >= 1.5) tips.push(`오른쪽으로 갈수록 ${Math.round(Math.abs(degrees))}° ${degrees > 0 ? '올라가요' : '내려가요'}`);
  if (wobble > 0.12) tips.push('글자 높이가 위아래로 들쭉날쭉해요');
  if (spread > 0.18) tips.push('글자 크기가 일정하지 않아요');
  if (!tips.length) tips.push(total >= 90 ? '반듯해요!' : '거의 됐어요. 높이와 크기를 조금 더 맞춰 보세요');
  return { total, straight, even, degrees, slope, base, centers, tips };
}
