'use strict';
/* Synthesised sound: small WebAudio voices, no audio files. */
window.AB = window.AB || {};
AB.Audio = (() => {
  let ctx = null, master = null;
  let muted = localStorage.getItem('ashen-banner-muted') === '1';
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }
  function tone(freq, dur, type = 'sine', vol = 0.25, slideTo = null, delay = 0) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(dur, vol = 0.2, delay = 0, low = 400) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, (ctx.sampleRate * dur) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master); src.start(t0);
  }
  const S = {
    select: () => tone(660, 0.07, 'triangle', 0.12),
    move:   () => { noise(0.12, 0.08, 0, 900); tone(220, 0.1, 'triangle', 0.06, 180); },
    swing:  () => noise(0.14, 0.16, 0, 2400),
    bow:    () => { tone(900, 0.16, 'sawtooth', 0.05, 300); noise(0.08, 0.06, 0, 3000); },
    magic:  () => { tone(520, 0.3, 'sine', 0.16, 1180); tone(780, 0.3, 'triangle', 0.1, 1560, 0.05); },
    boom:   () => { noise(0.5, 0.4, 0, 500); tone(90, 0.5, 'sine', 0.4, 40); },
    hit:    () => { noise(0.1, 0.22, 0, 1200); tone(160, 0.12, 'square', 0.1, 90); },
    crit:   () => { noise(0.18, 0.3, 0, 1800); tone(1200, 0.2, 'square', 0.12, 500); },
    miss:   () => tone(500, 0.14, 'triangle', 0.08, 260),
    heal:   () => [523, 659, 784].forEach((f, i) => tone(f, 0.22, 'sine', 0.13, null, i * 0.07)),
    death:  () => tone(300, 0.55, 'sawtooth', 0.12, 55),
    stun:   () => tone(180, 0.25, 'square', 0.12, 120),
    turn:   () => { tone(392, 0.14, 'triangle', 0.14); tone(587, 0.18, 'triangle', 0.14, null, 0.1); },
    enemyTurn: () => { tone(330, 0.16, 'triangle', 0.13); tone(262, 0.2, 'triangle', 0.13, null, 0.11); },
    victory:() => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.16, null, i * 0.13)),
    defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.15, null, i * 0.16)),
    ui:     () => tone(740, 0.05, 'triangle', 0.08),
    denied: () => tone(190, 0.14, 'square', 0.09, 150),
  };
  return {
    play(name) { try { S[name] && S[name](); } catch (e) { /* audio is decoration */ } },
    unlock() { try { ensure(); } catch (e) {} },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem('ashen-banner-muted', muted ? '1' : '0');
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
  };
})();
