// Every click is a real collision from the simulation: when, where and how hard.

export function createSound() {
  let ctx = null, out = null, on = true, clicks = [], thuds = [];

  function wakeUp() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -16; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.12;
    out = ctx.createGain(); out.gain.value = on ? 0.85 : 0;
    // A small wooden room.
    const room = ctx.createConvolver(), wet = ctx.createGain(); wet.gain.value = 0.16;
    const len = ctx.sampleRate * 0.5, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { lp += 0.35 * (Math.random() * 2 - 1 - lp); d[i] = lp * Math.exp((-7.5 * i) / len); } }
    room.buffer = b;
    out.connect(squash); out.connect(room); room.connect(wet); wet.connect(squash); squash.connect(ctx.destination);
    clicks = Array.from({ length: 10 }, (_, k) => strike([2350, 3900, 6100], 0.92 + k * 0.022, 0.028));
    thuds = Array.from({ length: 6 }, (_, k) => strike([780, 1630, 2700], 0.9 + k * 0.04, 0.06));
  }

  /** A short knock: a few decaying modes and a breath of noise. */
  function strike(modes, pitch, decay) {
    const n = Math.ceil(ctx.sampleRate * decay * 6), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate; let v = (Math.random() * 2 - 1) * Math.exp(-t / 0.0014) * 0.7;
      modes.forEach((f, m) => { v += Math.sin(2 * Math.PI * f * pitch * t + m) * Math.exp((-t * (1 + m * 0.7)) / decay) * [0.5, 0.33, 0.16][m]; });
      d[i] = v * Math.min(1, i / 12);
    }
    return b;
  }

  function play(buffer, at, gain, pan, rate = 1) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain;
    s.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out);
    s.start(Math.max(ctx.currentTime, at));
  }

  return {
    wakeUp,
    set enabled(v) { on = v; if (out) out.gain.setTargetAtTime(v ? 0.85 : 0, ctx.currentTime, 0.03); },
    get enabled() { return on; },
    /** delay in seconds from now, strength in cm/s, closeness 0..1, pan -1..1. */
    hit(delay, strength, closeness, pan, heavy) {
      if (!ctx || !on || closeness < 0.02) return;
      const set = heavy ? thuds : clicks;
      play(set[(Math.random() * set.length) | 0], ctx.currentTime + delay, Math.min(0.5, strength / 190) * closeness * (heavy ? 0.8 : 0.5), pan, 0.94 + Math.random() * 0.12);
    },
    /** A few warm notes when the answer stands there. */
    chord() {
      if (!ctx || !on) return;
      [261.63, 329.63, 392, 523.25].forEach((f, k) => {
        const o = ctx.createOscillator(), h = ctx.createOscillator(), g = ctx.createGain(), q = ctx.createGain(), t = ctx.currentTime + 0.05 + k * 0.09;
        o.frequency.value = f; h.frequency.value = f * 4; q.gain.value = 0.18;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0006, t + 1.5);
        o.connect(g); h.connect(q); q.connect(g); g.connect(out); o.start(t); h.start(t); o.stop(t + 1.6); h.stop(t + 0.4);
      });
    },
  };
}
