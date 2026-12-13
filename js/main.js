// UI, menus and game flow. Rules live in engine.js, networking in net.js.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const { startPos, legal, make, status, bestMove, sqName, VAL } = Chess;
  const GLYPH = { K:'♚', Q:'♛', R:'♜', B:'♝', N:'♞', P:'♟' }, START = { Q:1, R:2, B:2, N:2, P:8 };
  const LEVEL_NAME = { 1:'Easy', 2:'Medium', 3:'Hard' };
  const cfg = { level:'2', side:'w', oside:'r', limit:'60', olimit:'60' };
  const online = { host:false, code:'', again:false, remote:false, oppName:'' };
  let mode = 'ai', state, past, moveLog, sel, targets, lastMove, busy, aiTimer, me, flipped, over, result, lastSeen = 0, pendingNext = null, limit = 0, deadline = 0, pausedAt = 0, clockTimer, lastTick = -1;
  const boardEl = $('board'), statusEl = $('status'), movesEl = $('moves');
  const opp = c => c === 'w' ? 'b' : 'w', pickSide = s => s === 'r' ? (Math.random() < .5 ? 'w' : 'b') : s;
  const myName = () => { try { return localStorage.getItem('nc_name') || ''; } catch (e) { return ''; } };
  const cleanName = s => String(s || '').replace(/[<>]/g, '').trim().slice(0, 14);
  const oppLabel = () => mode === 'online' ? (online.oppName || 'Opponent') : 'Computer';
  const readCode = () => $('codeIn').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const msg = t => { $('olMsg').textContent = t; };

  window.addEventListener('error', e => { statusEl.textContent = 'Error: ' + e.message; });

  /* ---------- navigation ---------- */
  function show(id) {
    $('gmenu').hidden = true;
    if (id === 'menu' || id === 'aiSetup' || id === 'help' || id === 'settings') { Net.close(); clearTimeout(aiTimer); resetLobby(); }
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    document.body.classList.toggle('inmenu', id !== 'game');
    if (id === 'online') showWho();
    if (id === 'settings') $('setName').value = myName();
    if (id === 'game') Attract.stop(); else { Settings.get('demo') === 'on' ? Attract.start() : Attract.stop(); showWins(); }
    const f = $(id).querySelector(id === 'menu' ? '.menu-btn' : 'button:not(.back)');
    if (id !== 'game' && f) f.focus({ preventScroll: true });
  }
  const wins = () => { try { return Number(localStorage.getItem('nc_wins')) || 0; } catch (e) { return 0; } };
  const showWins = () => { $('wins').textContent = String(wins()).padStart(3, '0'); };
  document.querySelectorAll('.menu-btn').forEach(b => { b.addEventListener('mouseenter', () => b.focus()); b.addEventListener('focus', () => Sfx.play('blip')); });
  // Keyboard: arrows move through menu items, Escape goes back.
  document.addEventListener('keydown', e => {
    if (!$('nameDlg').hidden) { if (e.key === 'Escape') saveName(true); return; }
    let scr = document.querySelector('.screen.active'); if (!scr) return;
    if (scr.id === 'game') {
      if (!$('gmenu').hidden) { if (e.key === 'Escape') return closeGMenu(); scr = $('gmenu'); }
      else { if (e.key === 'Escape' && $('promo').hidden && $('end').hidden) openGMenu(); return; }
    } else if (e.key === 'Escape' && scr.id !== 'menu') return show('menu');
    const dir = { ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1 }[e.key]; if (!dir) return;
    const a = document.activeElement;
    if ((a === $('codeIn') || a === $('setName')) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    const items = [...scr.querySelectorAll('button:not(.back):not(:disabled), input')].filter(x => !x.closest('[hidden]'));
    if (!items.length) return;
    e.preventDefault(); items[(items.indexOf(a) + dir + items.length) % items.length].focus();
  });
  function resetLobby() { $('lobby').hidden = true; $('createBtn').disabled = $('joinBtn').disabled = false; msg(''); }
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => show(b.dataset.go)));
  document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
    if (!seg.dataset.key) return;
    const b = e.target.closest('button'); if (!b) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    cfg[seg.dataset.key] = b.dataset.v;
  }));

  /* ---------- board ---------- */
  const cells = [];
  for (let i = 0; i < 64; i++) { const b = document.createElement('button'); b.type = 'button'; cells.push(b); boardEl.appendChild(b); }
  boardEl.addEventListener('click', e => { const b = e.target.closest('button[data-sq]'); if (b) onSquare(Number(b.dataset.sq)); });

  function startGame(color, lim) {
    clearTimeout(aiTimer);
    state = startPos(); past = []; moveLog = []; sel = null; targets = []; lastMove = null;
    busy = false; over = false; result = ''; me = color; flipped = me === 'b';
    online.again = online.remote = false; limit = lim || 0; pausedAt = 0;
    $('end').hidden = true; $('promo').hidden = true;
    const on = mode === 'online';
    $('undoBtn').hidden = $('restartBtn').hidden = on; $('gmNote').hidden = !(on && limit);
    lastSeen = Date.now();
    show('game'); resetClock(); render(); maybeAI();
  }
  const startAI = () => { mode = 'ai'; startGame(pickSide(cfg.side), Number(cfg.limit)); };

  function san(s, m, n) {
    if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
    const t = s.board[m.from][1], cap = s.board[m.to] || m.ep, st = status(n);
    return (t === 'P' ? (cap ? 'abcdefgh'[m.from & 7] : '') : t) + (cap ? 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo : '') + (st.mate ? '#' : st.check ? '+' : '');
  }
  // Pieces are drawn as pixel sprites (shared with the menu demo) or as classic glyphs, per the Settings screen.
  const spriteCache = {};
  function pieceHTML(t) {
    if (Settings.get('pieces') !== 'pixel') return GLYPH[t];
    return spriteCache[t] || (spriteCache[t] = `<svg class="spr" viewBox="0 0 8 8" aria-hidden="true"><path d="${
      Attract.SPR[t].map((row, y) => [...row].map((c, x) => c === 'X' ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')}"/></svg>`);
  }
  function lost(col) {
    let out = '', worth = 0;
    for (const t in START) { const k = Math.max(0, START[t] - state.board.filter(p => p === col + t).length); out += pieceHTML(t).repeat(k); worth += k * VAL[t]; }
    return { out, worth };
  }

  function endGame(text) {
    over = true; result = text;
    Sfx.play(/You win/.test(text) ? 'win' : /Draw/.test(text) ? 'blip' : 'lose');
    if (mode === 'ai' && /You win/.test(text)) { try { localStorage.setItem('nc_wins', wins() + 1); } catch (e) {} }
    setTimeout(() => {
      $('endText').textContent = text;
      $('againBtn').textContent = mode === 'ai' ? 'Play again' : 'Rematch';
      $('againBtn').hidden = mode === 'online' && !Net.connected();
      $('end').hidden = false;
    }, 600);
  }

  function updateInfo() {
    $('info').textContent = (mode === 'online' ? `Online · Lobby ${online.code}` : `vs Computer (${LEVEL_NAME[cfg.level]})`) + (limit ? ` · ${limit}s per move` : '');
    $('link').hidden = mode !== 'online';
  }

  // Player cards: name, captured pieces, material lead and clock for each side.
  function paintCards() {
    const on = mode === 'online', nm = c => c === me ? (myName() || 'You') : on ? (online.oppName || 'Opponent') : 'Computer';
    const lb = lost('b'), lw = lost('w'), adv = lb.worth - lw.worth, top = flipped ? 'w' : 'b';
    [['Top', top], ['Bot', opp(top)]].forEach(([k, c]) => {
      const card = $('card' + k), cap = c === 'w' ? lb : lw, lead = c === 'w' ? adv : -adv, n = card.querySelector('.pname');
      card.className = 'pcard ' + c + (state.turn === c && !over ? ' turn' : '');
      n.textContent = nm(c); const s = document.createElement('small'); s.textContent = c === 'w' ? 'White' : 'Black'; n.appendChild(s);
      card.querySelector('.ptray').innerHTML = `<span class="${opp(c)}">${cap.out}</span>` + (lead > 0 ? `<small>+${Math.round(lead)}</small>` : '');
    });
  }

  /* ---------- move clock ---------- */
  function resetClock() {
    clearInterval(clockTimer); pausedAt = 0; lastTick = -1; deadline = Date.now() + limit * 1000;
    if (limit) clockTimer = setInterval(tick, 250);
  }
  function paintClocks() {
    const top = flipped ? 'w' : 'b';
    [['Top', top], ['Bot', opp(top)]].forEach(([k, c]) => {
      const card = $('card' + k), clk = card.querySelector('.pclock'), bar = card.querySelector('.bar');
      clk.hidden = bar.hidden = !limit; if (!limit) return;
      const running = !over && state.turn === c && (mode === 'online' || c === me), ms = Math.max(0, deadline - Date.now()), secs = Math.ceil(ms / 1000);
      if (running && c === me && secs > 0 && secs <= 5 && lastTick !== secs) { lastTick = secs; Sfx.play('tick'); }
      clk.textContent = (running ? secs : limit) + 's';
      clk.className = 'pclock' + (running ? (secs <= 5 ? ' low' : '') : ' idle');
      bar.style.width = running ? (ms / (limit * 1000) * 100) + '%' : '0';
    });
  }
  // Running out of time loses the game. Online, the opponent's clock gets 3s of grace for network delay.
  function tick() {
    if (over || !limit || !$('game').classList.contains('active')) return;
    if (mode === 'ai' && (!$('gmenu').hidden || state.turn !== me)) return;
    const mineTurn = state.turn === me, grace = mode === 'online' && !mineTurn ? 3000 : 0;
    if (deadline - Date.now() + grace <= 0) {
      if (mineTurn) { Net.send({ t:'timeout' }); endGame('Time’s up. You lose.'); }
      else endGame(`${oppLabel()} ran out of time. You win!`);
      return render();
    }
    paintClocks();
  }
  function openGMenu() {
    if ($('game').classList.contains('active') === false) return;
    $('gmenu').hidden = false; if (mode === 'ai') pausedAt = Date.now();
    const f = $('gmenu').querySelector('.menu-btn:not([hidden])'); if (f) f.focus();
  }
  function closeGMenu() {
    $('gmenu').hidden = true;
    if (pausedAt) { deadline += Date.now() - pausedAt; pausedAt = 0; }
  }

  function render() {
    updateInfo();
    const st = status(state), mine = state.turn === me, king = st.check ? state.board.indexOf(state.turn + 'K') : -1;
    cells.forEach((el, d) => {
      const i = flipped ? 63 - d : d, p = state.board[i], t = targets.find(m => m.to === i);
      el.dataset.sq = i;
      el.className = 'sq ' + (((i >> 3) + (i & 7)) % 2 ? 'dark' : 'light')
        + (lastMove && (i === lastMove.from || i === lastMove.to) ? ' last' : '') + (i === sel ? ' sel' : '') + (i === king ? ' check' : '')
        + (t && Settings.get('hints') === 'on' ? (p || t.ep ? ' capture' : ' move') : '');
      el.setAttribute('aria-label', sqName(i) + (p ? ' ' + (p[0] === 'w' ? 'white ' : 'black ') + p[1] : ''));
      el.innerHTML = p ? `<span class="pc ${p[0]}">${pieceHTML(p[1])}</span>` : '';
    });
    if (st.over && !over) endGame(st.stale ? 'Draw by stalemate' : mine ? `Checkmate. ${oppLabel()} wins.` : 'Checkmate. You win!');
    statusEl.textContent = result || (busy ? 'Computer is thinking…' : st.check ? (mine ? 'You are in check' : `${oppLabel()} is in check`)
      : mine ? 'Your move' : `${oppLabel()}’s move`);
    paintCards();
    movesEl.innerHTML = '';
    for (let i = 0; i < moveLog.length; i += 2) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${i / 2 + 1}.</b><span>${moveLog[i]}</span><span>${moveLog[i + 1] || ''}</span>`;
      if (i + 2 >= moveLog.length) li.className = 'cur';
      movesEl.appendChild(li);
    }
    movesEl.scrollTop = movesEl.scrollHeight;
    paintClocks();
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
      const b = document.createElement('button'); b.innerHTML = `<span class="${me}">${pieceHTML(m.promo)}</span>`;
      b.onclick = () => { $('promo').hidden = true; play(m); }; box.appendChild(b);
    });
    $('promo').hidden = false;
  }
  function play(m, remote) {
    const cap = !!(state.board[m.to] || m.ep), n = make(state, m);
    moveLog.push(san(state, m, n)); past.push({ state, lastMove });
    if (mode === 'online' && !remote) Net.send({ t:'move', m:{ from:m.from, to:m.to, promo:m.promo || null } });
    state = n; lastMove = m; sel = null; targets = [];
    resetClock(); render();
    Sfx.play(/[+#]$/.test(moveLog[moveLog.length - 1]) ? 'check' : cap ? 'capture' : 'move');
    maybeAI();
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
    over = false; result = ''; sel = null; targets = []; resetClock(); render(); maybeAI();
  }

  /* ---------- online ---------- */
  function onNet(d) {
    if (!d || typeof d !== 'object') return;
    lastSeen = Date.now();
    if (d.t === 'start') {
      mode = 'online'; online.host = false; online.oppName = cleanName(d.name);
      Net.send({ t:'name', name:myName() }); startGame(d.you, Number(d.limit) || 0);
    }
    else if (d.t === 'name') { online.oppName = cleanName(d.name); if ($('game').classList.contains('active')) render(); }
    else if (d.t === 'move' && !over && d.m && state.turn !== me) {
      const from = Number(d.m.from), to = Number(d.m.to), promo = d.m.promo || null;
      if (state.board[from] && state.board[from][0] === state.turn) {
        const m = legal(state, from).find(x => x.to === to && (x.promo || null) === promo);
        if (m) play(m, true);
      }
    }
    else if (d.t === 'resign' && !over) { endGame(`${oppLabel()} resigned. You win!`); render(); }
    else if (d.t === 'timeout' && !over) { endGame(`${oppLabel()} ran out of time. You win!`); render(); }
    else if (d.t === 'again') { online.remote = true; tryRematch(); }
  }
  function onNetClosed() {
    if ($('game').classList.contains('active')) { if (!over) { endGame(`${oppLabel()} left the game.`); render(); } else $('againBtn').hidden = true; }
    else { msg('Connection lost.'); resetLobby(); }
  }
  function createLobby() {
    $('createBtn').disabled = $('joinBtn').disabled = true; msg('Creating lobby…'); online.host = true; online.oppName = '';
    Net.host({
      ready: code => { online.code = code; $('lobbyCode').textContent = code; $('copyBtn').textContent = 'Copy code'; $('lobby').hidden = false; msg('Waiting for an opponent to join…'); },
      connected: () => { mode = 'online'; const mineCol = pickSide(cfg.oside); const lim = Number(cfg.olimit); Net.send({ t:'start', you:opp(mineCol), name:myName(), limit:lim }); startGame(mineCol, lim); },
      data: onNet, closed: onNetClosed, error: e => { msg(e); resetLobby(); msg(e); }
    });
  }
  function joinLobby() {
    const code = readCode(); online.oppName = '';
    $('createBtn').disabled = $('joinBtn').disabled = true; msg('Connecting…'); online.host = false; online.code = code;
    Net.join(code, { connected: () => msg('Connected. Waiting for the host to start…'), data: onNet, closed: onNetClosed, error: e => { resetLobby(); msg(e); } });
  }
  function rematch() { online.again = true; Net.send({ t:'again' }); $('againBtn').hidden = true; $('endText').textContent = 'Waiting for opponent…'; tryRematch(); }
  function tryRematch() {
    if (online.again && online.remote && online.host) { const next = opp(me); Net.send({ t:'start', you:me, name:myName(), limit }); startGame(next, limit); }
  }

  /* ---------- buttons ---------- */
  $('startAI').addEventListener('click', startAI);
  $('restartBtn').addEventListener('click', startAI);
  $('againBtn').addEventListener('click', () => mode === 'ai' ? startAI() : rematch());
  $('undoBtn').addEventListener('click', undo);
  $('flipBtn').addEventListener('click', () => { flipped = !flipped; render(); });
  $('resignBtn').addEventListener('click', () => { if (over) return; Net.send({ t:'resign' }); endGame('You resigned.'); render(); });
  $('menuOpen').addEventListener('click', openGMenu);
  $('gmenu').addEventListener('click', e => { if (e.target === $('gmenu') || e.target.closest('button')) closeGMenu(); });
  $('viewBtn').addEventListener('click', () => { $('end').hidden = true; });
  $('menuBtn').addEventListener('click', () => show('menu'));
  $('endMenuBtn').addEventListener('click', () => show('menu'));
  /* optional display name, asked once the first time someone goes online */
  const named = () => { try { return localStorage.getItem('nc_named') === '1'; } catch (e) { return false; } };
  const showWho = () => { $('whoName').textContent = myName() || 'no name'; };
  function openName(next) { pendingNext = next; $('nameIn').value = myName(); $('nameDlg').hidden = false; $('nameIn').focus(); }
  function saveName(skip) {
    try { localStorage.setItem('nc_name', skip ? myName() : cleanName($('nameIn').value)); localStorage.setItem('nc_named', '1'); } catch (e) {}
    $('nameDlg').hidden = true; showWho();
    const n = pendingNext; pendingNext = null; if (n) n();
  }
  const askName = next => named() ? next() : openName(next);
  const tryJoin = () => readCode().length < 5 ? msg('Enter the 5-character code.') : askName(joinLobby);
  $('createBtn').addEventListener('click', () => askName(createLobby));
  $('joinBtn').addEventListener('click', tryJoin);
  $('nameOk').addEventListener('click', () => saveName(false));
  $('nameSkip').addEventListener('click', () => saveName(true));
  $('nameIn').addEventListener('keydown', e => { if (e.key === 'Enter') saveName(false); });
  $('renameBtn').addEventListener('click', () => openName(null));
  showWho();
  // Heartbeat: shows whether the other player is still reachable.
  setInterval(() => {
    if (mode !== 'online' || !$('game').classList.contains('active')) return;
    Net.send({ t:'ping' });
    const live = Net.connected() && Date.now() - lastSeen < 12000;
    $('link').textContent = live ? '● Live' : '○ No signal'; $('link').className = live ? 'ok' : 'bad';
  }, 3000);
  $('codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
  $('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') tryJoin(); });
  $('copyBtn').addEventListener('click', () => {
    const done = () => { $('copyBtn').textContent = 'Copied'; };
    navigator.clipboard ? navigator.clipboard.writeText(online.code).then(done, done) : done();
  });
  /* settings screen */
  document.querySelectorAll('.sseg').forEach(seg => {
    const k = seg.dataset.skey;
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === Settings.get(k)));
    seg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      Settings.set(k, b.dataset.v); Sfx.play('blip');
      if (k === 'demo') Settings.get('demo') === 'on' ? Attract.start() : Attract.stop();
    });
  });
  $('setName').addEventListener('change', () => {
    try { localStorage.setItem('nc_name', cleanName($('setName').value)); localStorage.setItem('nc_named', '1'); } catch (e) {}
    showWho();
  });
  $('resetWins').addEventListener('click', () => {
    try { localStorage.setItem('nc_wins', '0'); } catch (e) {}
    showWins(); $('resetWins').textContent = 'Wins reset';
  });
  show('menu');
})();