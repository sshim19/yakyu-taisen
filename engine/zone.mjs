import { K, PLATE_LIM } from "./constants.mjs";

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** ボールの中心（ゾーン座標）がストライクか。 */
export function isStrikeLoc(x, y) {
  const s = K.STRIKE_SOFT;
  return x >= -s && x <= 1 + s && y >= -s && y <= 1 + s;
}

/** デッドボールの位置（振っていないときだけ）。 */
export function isHbpLoc(x, y) {
  return x < K.DBALL_X && y >= K.DBALL_Y0 && y <= K.DBALL_Y1;
}

export function clampPlate(x, y) {
  return { x: clamp(x, PLATE_LIM.x0, PLATE_LIM.x1), y: clamp(y, PLATE_LIM.y0, PLATE_LIM.y1) };
}

export function rectHas(r, x, y, pad = 0) {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

/** 左右いれかえ: 矩形を横にひっくり返す。 */
export function mirrorRect(r, W = 844) {
  return { x: W - r.x - r.w, y: r.y, w: r.w, h: r.h };
}
