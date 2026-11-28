/** 844×390 の配置（DESIGN §5.2, §5.3）。左右いれかえはパッド／球種と打つ／投げるを入れ替える。 */
export const VIEW_W = 844;
export const VIEW_H = 390;

const mirrorX = (r) => ({ ...r, x: VIEW_W - r.x - r.w });

function rect(x, y, w, h, extra = {}) {
  return { x, y, w, h, ...extra };
}

/** 打者・投手の論理配置。lefty で左右の操作子だけを入れ替える。ゾーンと HUD は動かさない。 */
export function layoutFor(role = "batter", lefty = false) {
  const quit = rect(8, 0, 76, 52, { name: "quit", button: true, hud: true });
  const mute = rect(784, 0, 52, 52, { name: "mute", button: true, hud: true });
  const hud = rect(0, 0, VIEW_W, 44, { name: "hud", hud: true });
  const score = rect(120, 0, 604, 44, { name: "score", hud: true });
  const runners = rect(748, 8, 28, 28, { name: "runners", hud: true });
  const zone = rect(332, 56, 180, 200, { name: "zone" });
  const zoneFrame = rect(304, 28, 236, 256, { name: "zoneFrame" });

  const meetPad = rect(12, 130, 288, 254, { name: "meetPad" });
  const swing = rect(724, 236, 104, 128, { name: "swing", button: true });

  const typ0 = rect(12, 200, 100, 66, { name: "typ0", button: true, typ: 0 });
  const typ1 = rect(122, 200, 100, 66, { name: "typ1", button: true, typ: 1 });
  const typ2 = rect(12, 276, 100, 66, { name: "typ2", button: true, typ: 2 });
  const typ3 = rect(122, 276, 100, 66, { name: "typ3", button: true, typ: 3 });
  const throwBtn = rect(724, 268, 104, 96, { name: "throw", button: true });
  const meter = rect(332, 268, 180, 32, { name: "meter" });

  const L = {
    role,
    lefty: !!lefty,
    quit,
    mute,
    hud,
    score,
    runners,
    zone,
    zoneFrame,
    meter,
    meetPad: lefty ? mirrorX(meetPad) : meetPad,
    swing: lefty ? mirrorX(swing) : swing,
    types: (lefty ? [typ0, typ1, typ2, typ3].map(mirrorX) : [typ0, typ1, typ2, typ3]),
    throwBtn: lefty ? mirrorX(throwBtn) : throwBtn,
  };
  return L;
}

/** レイアウト検査用。role に応じた操作子と HUD。 */
export function elementsOf(L) {
  const els = [L.quit, L.mute, L.hud, L.score, L.runners, L.zone, L.zoneFrame];
  if (L.role === "pitcher") {
    els.push(...L.types, L.throwBtn, L.meter);
  } else {
    els.push(L.meetPad, L.swing);
  }
  return els;
}

/** ゾーン座標 (x,y ∈ 拡張範囲) を画面座標へ。 */
export function zoneToScreen(L, zx, zy) {
  const z = L.zone;
  return { x: z.x + zx * z.w, y: z.y + (1 - zy) * z.h };
}

/** パッド上の画面座標を拡張ゾーン座標へ（端が拡張の端）。 */
export const PAD_LO = -0.45;
export const PAD_HI = 1.45;

export function padToZone(L, px, py) {
  const p = L.meetPad;
  const u = (px - p.x) / p.w;
  const v = (py - p.y) / p.h;
  const zx = PAD_LO + u * (PAD_HI - PAD_LO);
  // パッド上側が高め (y=1)
  const zy = PAD_HI - v * (PAD_HI - PAD_LO);
  return { x: zx, y: zy };
}

/** 投手のゾーンパッド（本体＋周囲 24wu）。 */
export function pitcherPadRect(L) {
  const z = L.zone;
  return rect(z.x - 24, z.y - 24, z.w + 48, z.h + 48, { name: "aimPad" });
}

export function pitcherPadToZone(L, px, py) {
  const p = pitcherPadRect(L);
  const u = (px - p.x) / p.w;
  const v = (py - p.y) / p.h;
  // 拡張範囲まで写す（投げられる範囲に近い）
  const loX = -0.5, hiX = 1.5, loY = -0.45, hiY = 1.5;
  return { x: loX + u * (hiX - loX), y: hiY - v * (hiY - loY) };
}

export function hitTest(r, x, y, pad = 0) {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

/** 667×375 に同じ比率で収めたときの拡大率（論理は常に 844×390）。 */
export function fitScale(cssW = VIEW_W, cssH = VIEW_H) {
  return Math.min(cssW / VIEW_W, cssH / VIEW_H);
}

export function scaleRect(r, s) {
  return { ...r, x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s };
}
