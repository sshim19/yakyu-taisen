/** 飛んでいるボール。大きさは view.ball.size（wu）。 */
import { zoneToScreen } from "./scene.mjs";

export function drawBall(ctx, L, ball) {
  if (!ball || !Number.isFinite(ball.x) || !Number.isFinite(ball.y)) return;
  const p = zoneToScreen(L, ball.x, ball.y);
  const r = Math.max(3, ball.size || 8);
  ctx.save();
  // 影
  ctx.beginPath();
  ctx.ellipse(p.x + r * 0.15, p.y + r * 0.55, r * 0.7, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fill();
  // 本体
  const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#e8dcc8");
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(40, 24, 16, 0.35)";
  ctx.stroke();
  // 縫い目
  ctx.strokeStyle = "rgba(196, 43, 43, 0.85)";
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.beginPath();
  ctx.arc(p.x - r * 0.15, p.y, r * 0.85, -0.7, 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x + r * 0.15, p.y, r * 0.85, Math.PI - 0.7, Math.PI + 0.7);
  ctx.stroke();
  ctx.restore();
}
