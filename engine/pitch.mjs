/** 投球: 軌道、見え方、リリースの正確さ（DESIGN §3）。純関数。 */
import { K } from "./constants.mjs";
import { hash01 } from "./rng.mjs";
import { clamp, clampPlate } from "./zone.mjs";
import { PLATE_LIM } from "./constants.mjs";

export function flightTime(typ) {
  return K.T[typ];
}

/** 変化の形 B(τ)。 */
export function shape(typ, tau) {
  const t = clamp(tau, 0, 1);
  if (typ === 3) {
    if (t < K.FORK_KINK) return 0;
    const u = (t - K.FORK_KINK) / (1 - K.FORK_KINK);
    return u * u * u;
  }
  return t * t;
}

/** ホームへ向かう途中の本当の位置（ゾーン座標）。τ=1 で (xPlate, yPlate)。 */
export function truePos(typ, xPlate, yPlate, tau) {
  const b1 = shape(typ, 1);
  const bt = shape(typ, tau);
  return { x: xPlate - K.BX[typ] * (b1 - bt), y: yPlate - K.BY[typ] * (b1 - bt) };
}

const HAND = { x: 0.5, y: 0.72 };

/** 画面に見える位置と大きさ（手の位置から最初だけ混ぜる）。 */
export function apparent(typ, xPlate, yPlate, tau) {
  const t = clamp(tau, 0, 1);
  const p = truePos(typ, xPlate, yPlate, t);
  const hh = clamp((0.18 - t) / 0.18, 0, 1);
  const h = hh * hh;
  return {
    x: (1 - h) * p.x + h * HAND.x,
    y: (1 - h) * p.y + h * HAND.y,
    size: 8 + 28 * Math.pow(t, 1.4),
  };
}

/** e = リリース - (モーション開始 + SWEET)。秒。 */
export function releaseQ(e) {
  return Math.exp(-0.5 * (e / K.SIG_Q) * (e / K.SIG_Q));
}

export function sweetAt() {
  return K.SWEET * K.WIND;
}

/**
 * 狙い (ax,ay)、q、pitchSeed から、ホームを通る位置を決める。
 * 方向は pitchSeed のハッシュ（q だけが通信に載るので、早い・遅いの向きは持たない）。
 */
export function plateFromThrow({ ax, ay, q, pitchSeed }) {
  const miss = (1 - q) * K.MISS;
  const phi = 2 * Math.PI * hash01(pitchSeed, "miss");
  let x = ax + miss * Math.cos(phi);
  let y = ay + miss * Math.sin(phi);
  if (q < K.SLIP_Q) {
    // すっぽ抜け: 高めか外へ
    const bit = Math.floor(hash01(pitchSeed, "slip") * 2);
    if (bit === 0) y = Math.max(y, 1.2);
    else x = Math.max(x, 1.25);
  }
  return clampPlate(x, y);
}

export function clampAim(x, y) {
  return { x: clamp(x, PLATE_LIM.x0, PLATE_LIM.x1), y: clamp(y, PLATE_LIM.y0, PLATE_LIM.y1) };
}

/**
 * 見た目の変化の倍率（判定の BX/BY・truePos は変えない）。
 * ホームでの変化が、描いたボール直径（τ=1 で 72wu）のおよそ 2〜3 個分になるようにする。
 * typ 0 はほぼ真っすぐのまま。
 */
export const VIS_BX = [1, 3.1, 2.8, 1];
export const VIS_BY = [1, 2.5, 2.8, 2.7];

export function visBreak(typ) {
  return { x: K.BX[typ] * (VIS_BX[typ] ?? 1), y: K.BY[typ] * (VIS_BY[typ] ?? 1) };
}

/** 見た目の途中位置。τ=1 では必ず (xPlate, yPlate)（判定と同じ）。 */
export function visualTruePos(typ, xPlate, yPlate, tau) {
  const b1 = shape(typ, 1);
  const bt = shape(typ, tau);
  const bx = visBreak(typ).x;
  const by = visBreak(typ).y;
  return { x: xPlate - bx * (b1 - bt), y: yPlate - by * (b1 - bt) };
}

/** 見た目のボール（手からの混ざりも apparent と同じ）。τ=1 では判定位置。 */
export function visualApparent(typ, xPlate, yPlate, tau) {
  const t = clamp(tau, 0, 1);
  const p = visualTruePos(typ, xPlate, yPlate, t);
  const hh = clamp((0.18 - t) / 0.18, 0, 1);
  const h = hh * hh;
  return {
    x: (1 - h) * p.x + h * HAND.x,
    y: (1 - h) * p.y + h * HAND.y,
    size: 8 + 28 * Math.pow(t, 1.4),
  };
}

/** 変化しなかったときの到達位置（見た目の「予想の直線」の先）。 */
export function expectedPlate(typ, xPlate, yPlate) {
  const b = visBreak(typ);
  return { x: xPlate - b.x, y: yPlate - b.y };
}

function handBlend(p, tau) {
  const t = clamp(tau, 0, 1);
  const hh = clamp((0.18 - t) / 0.18, 0, 1);
  const h = hh * hh;
  return { x: (1 - h) * p.x + h * HAND.x, y: (1 - h) * p.y + h * HAND.y, size: 8 + 28 * Math.pow(t, 1.4) };
}

/** すでに飛んだ分だけの見た目の軌道（τ=0..tauMax）。球種は返さない。 */
export function sampleTrail(typ, xPlate, yPlate, tauMax, n = 36) {
  const tmax = clamp(tauMax, 0, 1);
  const pts = [];
  const steps = Math.max(2, Math.ceil(n * Math.max(tmax, 0.05)));
  for (let i = 0; i <= steps; i++) {
    const tau = (i / steps) * tmax;
    pts.push({ ...visualApparent(typ, xPlate, yPlate, tau), tau });
  }
  return pts;
}

/** 変化なしの直線（同じ手の位置から、予想の到達点へ）。飛んだ分だけ。 */
export function sampleExpected(typ, xPlate, yPlate, tauMax, n = 20) {
  const tmax = clamp(tauMax, 0, 1);
  const dest = expectedPlate(typ, xPlate, yPlate);
  const pts = [];
  const steps = Math.max(2, Math.ceil(n * Math.max(tmax, 0.05)));
  for (let i = 0; i <= steps; i++) {
    const tau = (i / steps) * tmax;
    pts.push({ ...handBlend(dest, tau), tau });
  }
  return pts;
}

/** ゾーン座標の変化を画面 wu（ピクセル相当）にしたもの。zone は 180×200。 */
export function breakPixels(typ, visual = false) {
  const bx = visual ? visBreak(typ).x : K.BX[typ];
  const by = visual ? visBreak(typ).y : K.BY[typ];
  return { x: bx * 180, y: -by * 200 };
}
