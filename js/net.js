// Online play: peer-to-peer via PeerJS. The host registers a peer id from a short code; the guest connects to it.
const Net = (() => {
  const PREFIX = 'neonchess-', ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let peer = null, conn = null, h = {}, timer = null;

  const makeCode = () => Array.from({ length: 5 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
  const fail = e => {
    const t = e && e.type;
    h.error && h.error(t === 'peer-unavailable' ? 'No lobby found with that code.'
      : ['network', 'server-error', 'socket-error', 'socket-closed'].includes(t) ? 'Can’t reach the matchmaking server. Check your connection.'
      : 'Connection problem: ' + (t || 'unknown'));
  };
  function bind(c) {
    conn = c;
    c.on('data', d => h.data && h.data(d));
    c.on('close', () => h.closed && h.closed());
    c.on('error', fail);
  }

  function close() {
    clearTimeout(timer);
    const c = conn, p = peer; conn = peer = null; h = {};
    try { c && c.close(); } catch (e) {}
    try { p && p.destroy(); } catch (e) {}
  }

  function host(handlers) {
    close(); h = handlers;
    const open = () => {
      const code = makeCode(); peer = new Peer(PREFIX + code);
      peer.on('open', () => h.ready(code));
      peer.on('connection', c => {
        if (conn) { c.close(); return; }
        bind(c); c.on('open', () => h.connected());
      });
      peer.on('error', e => { if (e.type === 'unavailable-id') { peer.destroy(); open(); } else fail(e); });
    };
    open();
  }

  function join(code, handlers) {
    close(); h = handlers;
    peer = new Peer();
    peer.on('error', fail);
    peer.on('open', () => {
      const c = peer.connect(PREFIX + code, { reliable: true });
      bind(c);
      c.on('open', () => { clearTimeout(timer); h.connected(); });
      timer = setTimeout(() => { if (!c.open) { h.error && h.error('Couldn’t connect. Check the code and try again.'); } }, 12000);
    });
  }

  const send = o => { if (conn && conn.open) conn.send(o); };
  return { host, join, send, close, connected: () => !!(conn && conn.open) };
})();
