/** ミートの丸（内径 10、外径 18 のリング）。指の下には置かない。 */
import { zoneToScreen } from "./scene.mjs";

export const MEET_INNER = 10;
export const MEET_OUTER = 18;

export function drawMeet(ctx, L, meet) {
  if (!meet || !Number.isFinite(meet.x) || !Number.isFinite(meet.y)) return;
  const p = zoneToScreen(L, meet.x, meet.y);
  ctx.save();
  ctx.beginPath();
  ctx.arc(p.x, p.y, MEET_OUTER, 0, Math.PI * 2);
  ctx.arc(p.x, p.y, MEET_INNER, 0, Math.PI * 2, true);
  ctx.fillStyle = "rgba(255, 225, 74, 0.88)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(40, 28, 8, 0.7)";
  ctx.beginPath();
  ctx.arc(p.x, p.y, MEET_OUTER, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, MEET_INNER, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
