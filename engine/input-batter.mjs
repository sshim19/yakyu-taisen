/** 打者の入力: ミートパッドの写し + 「打つ」。生のポインタ列だけを見る（DESIGN §4.1）。 */
import { LAYOUT, EXT, K } from "./constants.mjs";
import { rectHas, mirrorRect, clamp } from "./zone.mjs";

export function batterRects(swap) {
  const { pad, swing } = LAYOUT.batter;
  return swap ? { pad: mirrorRect(pad), swing: mirrorRect(swing) } : { pad, swing };
}

/** パッド上の位置(wu) → 拡張ゾーン座標。端は拡張ゾーンの端。 */
export function padToZone(rect, x, y) {
  const u = clamp((x - rect.x) / rect.w, 0, 1);
  const v = clamp((y - rect.y) / rect.h, 0, 1);
  return { x: EXT.lo + u * (EXT.hi - EXT.lo), y: EXT.hi - v * (EXT.hi - EXT.lo) };
}

/** 拡張ゾーン座標 → パッド上の位置(wu)。ボット用の逆写像。 */
export function zoneToPad(rect, zx, zy) {
  const u = (zx - EXT.lo) / (EXT.hi - EXT.lo);
  const v = (EXT.hi - zy) / (EXT.hi - EXT.lo);
  return { x: rect.x + u * rect.w, y: rect.y + v * rect.h };
}

export function batterHit(swap, x, y) {
  const r = batterRects(swap);
  if (rectHas(r.swing, x, y, LAYOUT.grab)) return "swing";
  if (rectHas(r.pad, x, y, LAYOUT.grab)) return "meet";
  return null;
}

/**
 * @param {object} ui 席の入力状態 {swap, fingers:Map, cx, cy}
 * @param {object} ev {type,id,x,y} と時刻 t（試合時計の秒）
 * @param {object} hooks {trySwing(t, cx, cy)}
 */
export function batterPointer(ui, ev, t, hooks) {
  const rects = batterRects(ui.swap);
  if (ev.type === "down") {
    if (ui.fingers.has(ev.id)) return;
    const ctl = batterHit(ui.swap, ev.x, ev.y);
    const taken = ctl && [...ui.fingers.values()].some((f) => f.ctl === ctl);
    if (!ctl || taken) {
      ui.fingers.set(ev.id, { ctl: null });
      return;
    }
    ui.fingers.set(ev.id, { ctl });
    if (ctl === "meet") {
      const z = padToZone(rects.pad, ev.x, ev.y);
      ui.cx = z.x;
      ui.cy = z.y;
    } else if (ctl === "swing") {
      hooks.trySwing(t, ui.cx, ui.cy);
    }
  } else if (ev.type === "move") {
    const f = ui.fingers.get(ev.id);
    if (f && f.ctl === "meet") {
      const z = padToZone(rects.pad, ev.x, ev.y);
      ui.cx = z.x;
      ui.cy = z.y;
    }
  } else if (ev.type === "up" || ev.type === "cancel") {
    ui.fingers.delete(ev.id);
  }
}
