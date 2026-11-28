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
