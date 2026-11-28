/** 投手の入力: 球種（左）、ゾーンの狙い、「投げる」（DESIGN §3.4）。 */
import { LAYOUT, EXT } from "./constants.mjs";
import { rectHas, mirrorRect, clamp } from "./zone.mjs";

export function pitcherRects(swap) {
  const p = LAYOUT.pitcher;
  if (!swap) return { types: p.types, aim: p.aim, throw: p.throw };
  return { types: p.types.map((r) => mirrorRect(r)), aim: mirrorRect(p.aim), throw: mirrorRect(p.throw) };
}

/** 指の位置(wu) → 狙い（ゾーン座標）。ゾーン本体 = 打者と同じ見た目の位置を線形に写す。 */
export function fingerToAim(swap, x, y) {
  const z = LAYOUT.zone;
  const zx = swap ? 844 - z.x - z.w : z.x;
  const ax = (x - zx) / z.w;
  const ay = 1 - (y - LAYOUT.pitcher.aimLift - z.y) / z.h;
  return { x: clamp(ax, EXT.lo, EXT.hi), y: clamp(ay, EXT.lo, EXT.hi) };
}

/** 狙い（ゾーン座標）→ 指の位置(wu)。ボット用の逆写像。 */
export function aimToFinger(swap, ax, ay) {
  const z = LAYOUT.zone;
  const zx = swap ? 844 - z.x - z.w : z.x;
  return { x: zx + ax * z.w, y: z.y + (1 - ay) * z.h + LAYOUT.pitcher.aimLift };
}

export function pitcherHit(swap, x, y) {
  const r = pitcherRects(swap);
  const g = LAYOUT.grab;
  if (rectHas(r.throw, x, y, g)) return { ctl: "throw" };
  for (let i = 0; i < 4; i++) if (rectHas(r.types[i], x, y, g)) return { ctl: "type", i };
  if (rectHas(r.aim, x, y, 0)) return { ctl: "aim" };
  return null;
}

/**
 * @param {object} ui {swap, fingers, typ, ax, ay}
 * @param {object} hooks {canAct(): boolean（ready のあいだ）, startWindup(t), release(t, id)}
 */
export function pitcherPointer(ui, ev, t, hooks) {
  if (ev.type === "down") {
    if (ui.fingers.has(ev.id)) return;
    const h = pitcherHit(ui.swap, ev.x, ev.y);
    const taken = h && [...ui.fingers.values()].some((f) => f.ctl === h.ctl);
    if (!h || taken) {
      ui.fingers.set(ev.id, { ctl: null });
      return;
    }
    ui.fingers.set(ev.id, { ctl: h.ctl });
    if (h.ctl === "type") {
      if (hooks.canAct()) ui.typ = h.i;
    } else if (h.ctl === "aim") {
      if (hooks.canAct()) {
        const a = fingerToAim(ui.swap, ev.x, ev.y);
        ui.ax = a.x;
        ui.ay = a.y;
      }
    } else if (h.ctl === "throw") {
      if (hooks.canAct()) {
        ui.fingers.get(ev.id).winding = true;
        hooks.startWindup(t, ev.id);
      }
    }
  } else if (ev.type === "move") {
    const f = ui.fingers.get(ev.id);
    if (f && f.ctl === "aim" && hooks.canAct()) {
      const a = fingerToAim(ui.swap, ev.x, ev.y);
      ui.ax = a.x;
      ui.ay = a.y;
    }
  } else if (ev.type === "up" || ev.type === "cancel") {
    const f = ui.fingers.get(ev.id);
    ui.fingers.delete(ev.id);
    if (f && f.winding) hooks.release(t, ev.id);
  }
}
