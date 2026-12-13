// Attract mode: the computer plays itself in pixel art behind the menu.
const Attract = (() => {
  const cv = document.getElementById('attract'), g = cv.getContext('2d');
  const SPR = {
    P:['........','...XX...','..XXXX..','...XX...','..XXXX..','...XX...','..XXXX..','.XXXXXX.'],
    N:['...XXX..','..XXXXX.','.XX.XXX.','XX..XXX.','....XXX.','...XXX..','..XXXX..','.XXXXXX.'],
    B:['...XX...','..XXXX..','..XX.X..','...XX...','..XXXX..','...XX...','..XXXX..','.XXXXXX.'],
    R:['.X.XX.X.','.XXXXXX.','..XXXX..','..XXXX..','..XXXX..','..XXXX..','.XXXXXX.','.XXXXXX.'],
    Q:['X.X..X.X','XXX..XXX','.XXXXXX.','..XXXX..','..XXXX..','..XXXX..','.XXXXXX.','XXXXXXXX'],
    K:['...XX...','.XXXXXX.','...XX...','..XXXX..','.XXXXXX.','..XXXX..','..XXXX..','.XXXXXX.']
  };
  let st, last, ply, timer = null;
  const reset = () => { st = Chess.startPos(); last = null; ply = 0; };

  function draw() {
    const W = cv.width = innerWidth, H = cv.height = innerHeight;
    const c = Math.floor(Math.min(W, H) * 0.9 / 8), ox = (W - c * 8) / 2, oy = (H - c * 8) / 2, ps = Math.max(2, Math.floor(c / 10));
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 64; i++) {
      const r = i >> 3, q = i & 7, x = ox + q * c, y = oy + r * c;
      g.fillStyle = last && (i === last.from || i === last.to) ? '#0a6b3a' : (r + q) % 2 ? '#22225a' : '#0d0d2e';
      g.fillRect(x, y, c, c);
      const p = st.board[i]; if (!p) continue;
      g.fillStyle = p[0] === 'w' ? '#00f0ff' : '#ff2bd6';
      const x0 = x + (c - 8 * ps) / 2, y0 = y + (c - 8 * ps) / 2;
      SPR[p[1]].forEach((row, j) => { for (let k = 0; k < 8; k++) if (row[k] === 'X') g.fillRect(x0 + k * ps, y0 + j * ps, ps, ps); });
    }
  }
  function step() {
    if (!st || Chess.status(st).over || ply > 150) reset();
    else { const m = Chess.bestMove(st, 1); if (m) { st = Chess.make(st, m); last = m; ply++; } else reset(); }
    draw();
  }
  function start() { if (timer) return; if (!st) reset(); draw(); timer = setInterval(step, 1100); }
  function stop() { clearInterval(timer); timer = null; g.clearRect(0, 0, cv.width, cv.height); }
  addEventListener('resize', () => { if (timer) draw(); });
  return { start, stop, SPR };
})();