// Player settings (saved in the browser) and retro sound effects.
const Settings = (() => {
  const S = { pieces:'pixel', theme:'neon', hints:'on', sound:'on', crt:'on', demo:'on' };
  try { Object.assign(S, JSON.parse(localStorage.getItem('nc_settings') || '{}')); } catch (e) {}
  function apply() {
    document.body.dataset.theme = S.theme;
    document.body.classList.toggle('crt', S.crt === 'on');
  }
  function set(k, v) { S[k] = v; try { localStorage.setItem('nc_settings', JSON.stringify(S)); } catch (e) {} apply(); }
  apply();
  return { get: k => S[k], set, apply };
})();

// Square-wave blips, generated on the fly (no audio files).
const Sfx = (() => {
  let ctx, unlocked = false;
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { unlocked = true; }, { once: true }));
  const SEQ = {
    move:[[330,0,.07]], capture:[[220,0,.06],[165,.06,.1]], check:[[660,0,.07],[880,.08,.1]],
    blip:[[520,0,.04]], tick:[[800,0,.03]],
    win:[[392,0,.1],[523,.1,.1],[659,.2,.1],[784,.3,.25]], lose:[[392,0,.12],[311,.12,.12],[262,.24,.12],[196,.36,.3]]
  };
  function play(k) {
    if (!unlocked || Settings.get('sound') !== 'on') return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      (SEQ[k] || []).forEach(([f, t, d]) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t;
        o.type = 'square'; o.frequency.value = f;
        g.gain.setValueAtTime(.05, at); g.gain.exponentialRampToValueAtTime(.0001, at + d);
        o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + d + .02);
      });
    } catch (e) {}
  }
  return { play };
})();