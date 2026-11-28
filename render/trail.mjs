/** 投球の見た目の軌道。飛んでいるあいだはすでに飛んだ分だけ。結果では全線と、変化なしの予想の直線。 */
import { zoneToScreen } from "./scene.mjs";

function strokeLine(ctx, L, pts, { color, width, dash, fade }) {
  if (!pts || pts.length < 2) return;
  const scr = pts.map((p) => zoneToScreen(L, p.x, p.y));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (dash) ctx.setLineDash(dash);
  if (fade) {
    // 古い点が薄く、いまの点が濃い
    for (let i = 1; i < scr.length; i++) {
      const a = i / (scr.length - 1);
      ctx.beginPath();
      ctx.moveTo(scr[i - 1].x, scr[i - 1].y);
      ctx.lineTo(scr[i].x, scr[i].y);
      ctx.strokeStyle = color(0.12 + 0.78 * a);
      ctx.lineWidth = width * (0.55 + 0.45 * a);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(scr[0].x, scr[0].y);
    for (let i = 1; i < scr.length; i++) ctx.lineTo(scr[i].x, scr[i].y);
    ctx.strokeStyle = color(1);
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

/** path: { trail, expected, draw, done } from view.ballPath */
export function drawBallPath(ctx, L, path) {
  if (!path || !path.trail || path.trail.length < 2) return;
  const done = !!path.done;
  // 変化しなかったときの直線（結果で特にはっきり。飛行中は飛んだ分だけ、薄く）
  if (path.expected && path.expected.length >= 2) {
    strokeLine(ctx, L, path.expected, {
      color: (a) => `rgba(230, 236, 255, ${done ? 0.42 * a : 0.28 * a})`,
      width: done ? 2.2 : 1.8,
      dash: [7, 6],
      fade: true,
    });
  }
  strokeLine(ctx, L, path.trail, {
    color: (a) => `rgba(255, 246, 232, ${done ? 0.45 + 0.5 * a : 0.35 + 0.6 * a})`,
    width: done ? 3.6 : 3.2,
    fade: true,
  });
  // 結果では、到達点と「変化なしならここ」を小さな印で示す
  if (done && path.trail.length && path.expected && path.expected.length) {
    const end = zoneToScreen(L, path.trail[path.trail.length - 1].x, path.trail[path.trail.length - 1].y);
    const exp = zoneToScreen(L, path.expected[path.expected.length - 1].x, path.expected[path.expected.length - 1].y);
    ctx.save();
    ctx.strokeStyle = "rgba(230, 236, 255, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(exp.x, exp.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(exp.x, exp.y, 4, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(230, 236, 255, 0.7)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(end.x, end.y, 5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 225, 120, 0.9)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }
}
