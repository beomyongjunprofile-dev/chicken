'use strict';
// 스트릭: 하루에 드릴이나 필사를 한 번 마치면 그날이 채워진다.
const Streak = {
  key:'chicken-days',
  day(offset = 0) {
    const d = new Date(); d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  days() { try { return new Set(JSON.parse(localStorage.getItem(this.key)) || []); } catch (e) { return new Set(); } },
  mark() {
    const days = this.days(); days.add(this.day());
    try { localStorage.setItem(this.key, JSON.stringify([...days])); } catch (e) {}
    return this.count();
  },
  count() {
    const days = this.days();
    let at = days.has(this.day()) ? 0 : -1, n = 0;   // 오늘 아직 안 했으면 어제까지의 기록을 보여준다
    while (days.has(this.day(at))) { n++; at--; }
    return n;
  },
  doneToday() { return this.days().has(this.day()); },
};

// 펜 입력. 좌표는 칸 너비를 1로 둔 [x, y, 필압].
function attachPen(canvas, strokes, redraw) {
  let current = null, penSeen = false;
  const point = e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left - canvas.clientLeft) / canvas.clientWidth;
    const y = (e.clientY - r.top - canvas.clientTop) / canvas.clientWidth;
    const p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return [x, y, p].map(v => Math.round(v * 10000) / 10000);
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') penSeen = true;
    if ((penSeen && e.pointerType === 'touch') || current || e.button > 0) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    current = { id:e.pointerId, s:[point(e)] };
    strokes().push(current.s); redraw();
  });
  canvas.addEventListener('pointermove', e => {
    if (!current || e.pointerId !== current.id) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of list.length ? list : [e]) {
      const p = point(ev), last = current.s[current.s.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.002) current.s.push(p);
    }
    redraw();
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { if (current && e.pointerId === current.id) current = null; });
  for (const t of ['touchstart', 'touchmove']) canvas.addEventListener(t, e => e.preventDefault(), { passive:false });
}

function drawStrokes(g, strokes, size, color, width) {
  g.save(); g.strokeStyle = g.fillStyle = color; g.lineCap = g.lineJoin = 'round';
  for (const s of strokes) {
    const w = p => size * width * (0.75 + 0.5 * p);
    if (s.length === 1) { g.beginPath(); g.arc(s[0][0] * size, s[0][1] * size, w(s[0][2]) / 2, 0, 7); g.fill(); }
    for (let i = 1; i < s.length; i++) {
      g.lineWidth = w(s[i][2]); g.beginPath();
      g.moveTo(s[i-1][0] * size, s[i-1][1] * size); g.lineTo(s[i][0] * size, s[i][1] * size); g.stroke();
    }
  }
  g.restore();
}
