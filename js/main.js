// UI, menus and game flow. Rules live in engine.js, networking in net.js.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const { startPos, legal, make, status, bestMove, sqName, VAL } = Chess;
  const GLYPH = { K:'♚', Q:'♛', R:'♜', B:'♝', N:'♞', P:'♟' }, START = { Q:1, R:2, B:2, N:2, P:8 };
  const LEVEL_NAME = { 1:'Easy', 2:'Medium', 3:'Hard' };
  const cfg = { level:'2', side:'w', oside:'r' };
  const online = { host:false, code:'', again:false, remote:false };
  let mode = 'ai', state, past, moveLog, sel, targets, lastMove, busy, aiTimer, me, flipped, over, result;
  const boardEl = $('board'), statusEl = $('status'), movesEl = $('moves');
  const opp = c => c === 'w' ? 'b' : 'w', pickSide = s => s === 'r' ? (Math.random() < .5 ? 'w' : 'b') : s;
  const msg = t => { $('olMsg').textContent = t; };

  window.addEventListener('error', e => { statusEl.textContent = 'Error: ' + e.message; });

  /* ---------- navigation ---------- */
  function show(id) {
    if (id === 'menu' || id === 'aiSetup' || id === 'help') { Net.close(); clearTimeout(aiTimer); resetLobby(); }
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    document.body.classList.toggle('retro', id !== 'game');
    if (id === 'game') Attract.stop(); else { Attract.start(); showWins(); }
    const f = $(id).querySelector(id === 'menu' ? '.menu-btn' : 'button:not(.back)');
    if (id !== 'game' && f) f.focus({ preventScroll: true });
  }
  const wins = () => { try { return Number(localStorage.getItem('nc_wins')) || 0; } catch (e) { return 0; } };
  const showWins = () => { $('wins').textContent = String(wins()).padStart(3, '0'); };
  document.querySelectorAll('.menu-btn').forEach(b => b.addEventListener('mouseenter', () => b.focus()));
  // Keyboard: arrows move through menu items, Escape goes back.
  document.addEventListener('keydown', e => {
    const scr = document.querySelector('.screen.active'); if (!scr || scr.id === 'game') return;
    if (e.key === 'Escape' && scr.id !== 'menu') return show('menu');
    const dir = { ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1 }[e.key]; if (!dir) return;
    const a = document.activeElement;
    if (a === $('codeIn') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    const items = [...scr.querySelectorAll('button:not(.back):not(:disabled), input')].filter(x => !x.closest('[hidden]'));
    if (!items.length) return;
    e.preventDefault(); items[(items.indexOf(a) + dir + items.length) % items.length].focus();
  });
  function resetLobby() { $('lobby').hidden = true; $('createBtn').disabled = $('joinBtn').disabled = false; msg(''); }
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => show(b.dataset.go)));
  document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    cfg[seg.dataset.key] = b.dataset.v;
  }));

  /* ---------- board ---------- */
  const cells = [];
  for (let i = 0; i < 64; i++) { const b = document.createElement('button'); b.type = 'button'; cells.push(b); boardEl.appendChild(b); }
  boardEl.addEventListener('click', e => { const b = e.target.closest('button[data-sq]'); if (b) onSquare(Number(b.dataset.sq)); });

  function startGame(color) {
    clearTimeout(aiTimer);
    state = startPos(); past = []; moveLog = []; sel = null; targets = []; lastMove = null;
    busy = false; over = false; result = ''; me = color; flipped = me === 'b';
    online.again = online.remote = false;
    $('end').hidden = true; $('promo').hidden = true;
    const on = mode === 'online';
    $('undoBtn').hidden = $('restartBtn').hidden = on; $('resignBtn').hidden = !on;
    $('info').textContent = (on ? `Online · Lobby ${online.code}` : `vs Computer (${LEVEL_NAME[cfg.level]})`) + ` · You play ${me === 'w' ? 'White' : 'Black'}`;
    show('game'); render(); maybeAI();
  }
  const startAI = () => { mode = 'ai'; startGame(pickSide(cfg.side)); };

  function san(s, m, n) {
    if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
    const t = s.board[m.from][1], cap = s.board[m.to] || m.ep, st = status(n);
    return (t === 'P' ? (cap ? 'abcdefgh'[m.from & 7] : '') : t) + (cap ? 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo : '') + (st.mate ? '#' : st.check ? '+' : '');
  }
  function lost(col) {
    let out = '', worth = 0;
    for (const t in START) { const k = Math.max(0, START[t] - state.board.filter(p => p === col + t).length); out += GLYPH[t].repeat(k); worth += k * VAL[t]; }
    return { out, worth };
  }

  function endGame(text) {
    over = true; result = text;
    if (mode === 'ai' && /You win/.test(text)) { try { localStorage.setItem('nc_wins', wins() + 1); } catch (e) {} }
    setTimeout(() => {
      $('endText').textContent = text;
      $('againBtn').textContent = mode === 'ai' ? 'Play again' : 'Rematch';
      $('againBtn').hidden = mode === 'online' && !Net.connected();
      $('end').hidden = false;
    }, 600);
  }

  function render() {
    const st = status(state), mine = state.turn === me, king = st.check ? state.board.indexOf(state.turn + 'K') : -1;
    cells.forEach((el, d) => {
      const i = flipped ? 63 - d : d, p = state.board[i], t = targets.find(m => m.to === i);
      el.dataset.sq = i;
      el.className = 'sq ' + (((i >> 3) + (i & 7)) % 2 ? 'dark' : 'light')
        + (lastMove && (i === lastMove.from || i === lastMove.to) ? ' last' : '') + (i === sel ? ' sel' : '') + (i === king ? ' check' : '')
        + (t ? (p || t.ep ? ' capture' : ' move') : '');
      el.setAttribute('aria-label', sqName(i) + (p ? ' ' + (p[0] === 'w' ? 'white ' : 'black ') + p[1] : ''));
      el.innerHTML = p ? `<span class="pc ${p[0]}">${GLYPH[p[1]]}</span>` : '';
    });
    if (st.over && !over) endGame(st.stale ? 'Draw by stalemate' : mine ? 'Checkmate. You lose.' : 'Checkmate. You win!');
    statusEl.textContent = result || (busy ? 'Computer is thinking…' : st.check ? (mine ? 'You are in check' : 'Opponent is in check')
      : mine ? 'Your move' : mode === 'ai' ? 'Computer’s move' : 'Opponent’s move');
    const lb = lost('b'), lw = lost('w'), diff = lb.worth - lw.worth;
    $('trayB').innerHTML = lb.out + (diff > 0 ? `<small>+${Math.round(diff)}</small>` : '');
    $('trayW').innerHTML = lw.out + (diff < 0 ? `<small>+${Math.round(-diff)}</small>` : '');
    movesEl.innerHTML = '';
    for (let i = 0; i < moveLog.length; i += 2) { const li = document.createElement('li'); li.textContent = moveLog[i] + (moveLog[i + 1] ? '  ' + moveLog[i + 1] : ''); movesEl.appendChild(li); }
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  /* ---------- moving ---------- */
  function onSquare(i) {
    if (busy || over) return;
    const ms = targets.filter(t => t.to === i);
    if (ms.length) return ms[0].promo ? askPromo(ms) : play(ms[0]);
    const p = state.board[i];
    if (p && p[0] === me && state.turn === me && i !== sel) { sel = i; targets = legal(state, i); } else { sel = null; targets = []; }
    render();
  }
  function askPromo(ms) {
    const box = $('promoBtns'); box.innerHTML = '';
    ms.forEach(m => {
      const b = document.createElement('button'); b.innerHTML = `<span class="${me}">${GLYPH[m.promo]}</span>`;
      b.onclick = () => { $('promo').hidden = true; play(m); }; box.appendChild(b);
    });
    $('promo').hidden = false;
  }
  function play(m, remote) {
    const n = make(state, m);
    moveLog.push(san(state, m, n)); past.push({ state, lastMove });
    if (mode === 'online' && !remote) Net.send({ t:'move', m:{ from:m.from, to:m.to, promo:m.promo } });
    state = n; lastMove = m; sel = null; targets = [];
    render(); maybeAI();
  }
  function maybeAI() {
    if (mode !== 'ai' || state.turn === me || status(state).over) return;
    busy = true; render();
    aiTimer = setTimeout(() => { const m = bestMove(state, cfg.level); busy = false; if (m) play(m); else render(); }, 350);
  }
  function undo() {
    if (busy || !past.length) return;
    let n = Math.min(state.turn === me ? 2 : 1, past.length);
    while (n--) { const h = past.pop(); state = h.state; lastMove = h.lastMove; moveLog.pop(); }
    over = false; result = ''; sel = null; targets = []; render(); maybeAI();
  }

  /* ---------- online ---------- */
  function onNet(d) {
    if (!d) return;
    if (d.t === 'start') { mode = 'online'; online.host = false; startGame(d.you); }
    else if (d.t === 'move' && !over && state.turn !== me && d.m && state.board[d.m.from] && state.board[d.m.from][0] === state.turn) {
      const m = legal(state, d.m.from).find(x => x.to === d.m.to && x.promo === d.m.promo);
      if (m) play(m, true);
    }
    else if (d.t === 'resign' && !over) { endGame('Opponent resigned. You win!'); render(); }
    else if (d.t === 'again') { online.remote = true; tryRematch(); }
  }
  function onNetClosed() {
    if ($('game').classList.contains('active')) { if (!over) { endGame('Opponent left the game.'); render(); } else $('againBtn').hidden = true; }
    else { msg('Connection lost.'); resetLobby(); }
  }
  function createLobby() {
    $('createBtn').disabled = $('joinBtn').disabled = true; msg('Creating lobby…'); online.host = true;
    Net.host({
      ready: code => { online.code = code; $('lobbyCode').textContent = code; $('copyBtn').textContent = 'Copy code'; $('lobby').hidden = false; msg('Waiting for an opponent to join…'); },
      connected: () => { mode = 'online'; const mineCol = pickSide(cfg.oside); Net.send({ t:'start', you:opp(mineCol) }); startGame(mineCol); },
      data: onNet, closed: onNetClosed, error: e => { msg(e); resetLobby(); msg(e); }
    });
  }
  function joinLobby() {
    const code = $('codeIn').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (code.length < 5) return msg('Enter the 5-character code.');
    $('createBtn').disabled = $('joinBtn').disabled = true; msg('Connecting…'); online.host = false; online.code = code;
    Net.join(code, { connected: () => msg('Connected. Waiting for the host to start…'), data: onNet, closed: onNetClosed, error: e => { resetLobby(); msg(e); } });
  }
  function rematch() { online.again = true; Net.send({ t:'again' }); $('againBtn').hidden = true; $('endText').textContent = 'Waiting for opponent…'; tryRematch(); }
  function tryRematch() {
    if (online.again && online.remote && online.host) { const next = opp(me); Net.send({ t:'start', you:me }); startGame(next); }
  }

  /* ---------- buttons ---------- */
  $('startAI').addEventListener('click', startAI);
  $('restartBtn').addEventListener('click', startAI);
  $('againBtn').addEventListener('click', () => mode === 'ai' ? startAI() : rematch());
  $('undoBtn').addEventListener('click', undo);
  $('flipBtn').addEventListener('click', () => { flipped = !flipped; render(); });
  $('resignBtn').addEventListener('click', () => { if (over) return; Net.send({ t:'resign' }); endGame('You resigned.'); render(); });
  $('viewBtn').addEventListener('click', () => { $('end').hidden = true; });
  $('menuBtn').addEventListener('click', () => show('menu'));
  $('endMenuBtn').addEventListener('click', () => show('menu'));
  $('createBtn').addEventListener('click', createLobby);
  $('joinBtn').addEventListener('click', joinLobby);
  $('codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
  $('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') joinLobby(); });
  $('copyBtn').addEventListener('click', () => {
    const done = () => { $('copyBtn').textContent = 'Copied'; };
    navigator.clipboard ? navigator.clipboard.writeText(online.code).then(done, done) : done();
  });
  show('menu');
})();