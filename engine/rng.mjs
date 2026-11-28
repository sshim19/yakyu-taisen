/** 32-bit seed hash and state-passing Mulberry32 (chikuonki-hari / 山車押しと同じ関数). */

export function hashSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) return seed >>> 0;
  const s = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rngStep(a) {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, a: a >>> 0 };
}

/** Stateful convenience wrapper: r() in [0,1). */
export function makeRng(seed) {
  let a = hashSeed(seed);
  const r = () => {
    const s = rngStep(a);
    a = s.a;
    return s.value;
  };
  r.gauss = () => {
    let u = r();
    while (u === 0) u = r();
    const v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (n) => Math.floor(r() * n);
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.state = () => a;
  return r;
}

/** One value in [0,1) from (seed, name). Pure. */
export function hash01(seed, name) {
  return rngStep(hashSeed(`${seed}:${name}`)).value;
}

/** n values in [0,1) from a seed. Pure. */
export function rollList(seed, n) {
  let a = hashSeed(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = rngStep(a);
    a = s.a;
    out.push(s.value);
  }
  return out;
}

export function jstDate(ms = Date.now()) {
  const d = new Date(ms + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export function dailySeed(date = jstDate()) {
  return `yakyu-taisen:${date}`;
}

/** 今日の風: [-0.8, +0.8]（正が追い風）。日次シードから決める。 */
export function windFromSeed(seed, max = 0.8) {
  const v = hash01(seed, "wind");
  return Math.round((v * 2 - 1) * max * 1000) / 1000;
}
