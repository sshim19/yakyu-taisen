/** WebAudio の合成だけ。素材ファイルなし。 */
let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (muted) return null;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      return null;
    }
  }
  if (ctx.state === "suspended") ctx.resume?.().catch(() => {});
  return ctx;
}

export function unlock() {
  ensure();
}

export function setMuted(v) {
  muted = !!v;
}

function tone({ f = 440, type = "sine", dur = 0.12, gain = 0.2, attack = 0.004, slide = 0, delay = 0 }) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.15, gain = 0.1, freq = 1200, delay = 0, q = 0.8 }) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t0);
}

export const sfx = {
  throw: () => {
    tone({ f: 220, type: "triangle", dur: 0.16, gain: 0.12, slide: 80 });
    noise({ dur: 0.08, gain: 0.06, freq: 1800, q: 0.6 });
  },
  bat: (power = 0.5) => {
    const p = Math.max(0, Math.min(1, power));
    noise({ dur: 0.06 + 0.06 * p, gain: 0.14 + 0.16 * p, freq: 900 + 400 * p, q: 0.7 });
    tone({ f: 140 + 40 * p, type: "square", dur: 0.08 + 0.14 * p, gain: 0.08 + 0.1 * p, slide: -80 });
    if (p > 0.8) {
      tone({ f: 520, type: "sine", dur: 0.35, gain: 0.08, delay: 0.02 });
      noise({ dur: 0.4, gain: 0.08, freq: 600, delay: 0.04, q: 0.4 });
    }
  },
  foul: () => {
    noise({ dur: 0.08, gain: 0.1, freq: 2400, q: 1.2 });
    tone({ f: 880, type: "square", dur: 0.06, gain: 0.05, slide: -200 });
  },
  catch: () => {
    noise({ dur: 0.05, gain: 0.08, freq: 700, q: 0.8 });
    tone({ f: 160, type: "sine", dur: 0.08, gain: 0.07, slide: -40 });
  },
  crowd: (gain = 0.08) => {
    noise({ dur: 0.55, gain, freq: 400, q: 0.4 });
    noise({ dur: 0.45, gain: gain * 0.6, freq: 900, delay: 0.05, q: 0.5 });
  },
  count: () => tone({ f: 660, type: "sine", dur: 0.07, gain: 0.06 }),
  change: () => {
    tone({ f: 392, type: "triangle", dur: 0.14, gain: 0.1 });
    tone({ f: 523, type: "triangle", dur: 0.16, gain: 0.1, delay: 0.12 });
  },
  win: () => {
    tone({ f: 523, type: "sine", dur: 0.18, gain: 0.1 });
    tone({ f: 659, type: "sine", dur: 0.2, gain: 0.1, delay: 0.12 });
    tone({ f: 784, type: "sine", dur: 0.28, gain: 0.12, delay: 0.24 });
    noise({ dur: 0.5, gain: 0.06, freq: 500, delay: 0.1, q: 0.4 });
  },
  lose: () => {
    tone({ f: 330, type: "sine", dur: 0.2, gain: 0.08, slide: -80 });
    tone({ f: 247, type: "sine", dur: 0.28, gain: 0.08, delay: 0.14, slide: -60 });
  },
};

export function playKind(kind) {
  if (kind === "hr") {
    sfx.bat(1);
    sfx.crowd(0.12);
  } else if (kind === "triple" || kind === "double" || kind === "single" || kind === "infield") {
    sfx.bat(kind === "triple" || kind === "double" ? 0.75 : 0.5);
  } else if (kind === "foul") sfx.foul();
  else if (kind === "whiff" || kind === "take_strike" || kind === "take_ball" || kind === "auto_ball") sfx.catch();
  else if (kind === "hbp") sfx.catch();
  else if (["flyout", "lineout", "groundout", "gidp", "sacfly"].includes(kind)) {
    sfx.bat(0.35);
    sfx.catch();
  }
}
