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

/**
 * モーション中のリリース予告（打者・投手とも同じ）。球種や狙いは出さない。
 * 甘い地点に近づくほど手が前に出て球が大きくなり、リリースの時機が読める。
 */
export function drawWindupCue(ctx, L, windup) {
  if (!windup || windup.elapsed == null) return;
  const dur = Math.max(0.01, windup.dur || 1);
  const sweet = 0.62 * dur;
  const u = Math.max(0, Math.min(1.05, windup.elapsed / sweet));
  const zx = 0.5;
  const zy = 0.80 - 0.08 * Math.min(1, u);
  const p = zoneToScreen(L, zx, zy);
  const r = 5 + 4 * Math.min(1, u);
  ctx.save();
  // 進行の輪（満タンがおおよそのリリース）
  ctx.beginPath();
  ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 246, 232, 0.22)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, r + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, u));
  ctx.strokeStyle = "rgba(255, 225, 120, 0.9)";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // 小さな球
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
  ctx.restore();
}
