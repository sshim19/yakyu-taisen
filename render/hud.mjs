/** スコアボード（回・点・カウントの丸・アウト・走者のダイヤモンド）。 */
import { S, countText, clockText } from "./strings.mjs";
import { roundRect } from "./zone.mjs";

function diamond(ctx, cx, cy, r, on) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fillStyle = on ? "#f0c14b" : "rgba(244, 228, 192, 0.18)";
  ctx.fill();
  ctx.strokeStyle = on ? "#ffe9a0" : "rgba(244, 228, 192, 0.45)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

export function drawRunners(ctx, L, bases = [false, false, false]) {
  const r = L.runners;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const s = r.w * 0.32;
  // 二塁が上、三塁が左、一塁が右
  diamond(ctx, cx, cy - s * 0.85, s * 0.55, !!bases[1]);
  diamond(ctx, cx - s * 0.95, cy + s * 0.15, s * 0.55, !!bases[2]);
  diamond(ctx, cx + s * 0.95, cy + s * 0.15, s * 0.55, !!bases[0]);
}

function dots(ctx, x, y, n, filled, color, empty) {
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 14, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = i < filled ? color : empty;
    ctx.fill();
  }
}

export function drawHud(ctx, view, L) {
  const hud = L.hud;
  ctx.save();
  ctx.fillStyle = "rgba(10, 16, 28, 0.72)";
  ctx.fillRect(hud.x, hud.y, hud.w, hud.h);

  const inn = view.inning || 1;
  const half = view.half === "bottom" ? "裏" : "表";
  const away = view.scoreAway ?? 0;
  const home = view.scoreHome ?? 0;
  ctx.fillStyle = "#fff6e8";
  ctx.font = "700 16px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const midY = 22;
  ctx.fillText(`${inn}回の${half}`, 128, 15);

  // 「あなたは先攻／後攻」は回の下に小さく（点数とは離す）
  const youHome = !!view.youAreHome;
  ctx.font = "11px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillStyle = "rgba(240, 193, 75, 0.95)";
  ctx.fillText(youHome ? S.youAreHome : S.youAreAway, 128, 33);

  ctx.fillStyle = "#fff6e8";
  ctx.font = "700 22px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${away}対${home}`, 292, midY);

  // カウントの丸（ボール 4、ストライク 3）とアウト
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff6e8";
  ctx.font = "12px 'Hiragino Sans','Noto Sans JP',sans-serif";
  const cx = 400;
  ctx.fillText("ボール", cx, midY - 10);
  dots(ctx, cx + 44, midY - 10, 4, view.balls || 0, "#5ee0a0", "rgba(244,228,192,0.22)");
  ctx.fillStyle = "#fff6e8";
  ctx.fillText("ストライク", cx, midY + 12);
  dots(ctx, cx + 70, midY + 12, 3, view.strikes || 0, "#f0c14b", "rgba(244,228,192,0.22)");

  ctx.fillStyle = "#fff6e8";
  ctx.fillText("アウト", 620, midY);
  dots(ctx, 660, midY, 3, view.outs || 0, "#e25a4a", "rgba(244,228,192,0.22)");

  drawRunners(ctx, L, view.bases || [false, false, false]);

  if (view.pitchClock != null && view.pitchClock <= 3 && view.phase === "set") {
    ctx.font = "700 14px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.fillStyle = "#ffe14a";
    ctx.textAlign = "center";
    ctx.fillText(clockText(view.pitchClock), 422, 58);
  }

  if (view.reconnecting) {
    ctx.font = "700 13px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.fillStyle = "#ffe14a";
    ctx.textAlign = "center";
    ctx.fillText(S.reconnecting, 422, 72);
  }
  ctx.restore();
}

export function drawCountCaption(ctx, view) {
  if (view.balls == null) return;
  // 読み上げは丸と併用して小さく
  ctx.save();
  ctx.font = "11px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillStyle = "rgba(255,246,232,0.0)"; // 丸だけで足りる。文言は strings にある。
  ctx.restore();
  void countText;
}

/** リリースメーター。甘い帯を色で示す（英語の評価語は出さない）。 */
export function drawMeter(ctx, L, meter, hint = false) {
  if (!meter) return;
  const m = L.meter;
  ctx.save();
  roundRect(ctx, m.x, m.y, m.w, m.h, 6);
  ctx.fillStyle = "rgba(16, 22, 32, 0.85)";
  ctx.fill();
  ctx.strokeStyle = "rgba(244, 228, 192, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const wind = meter.windup || 0.85;
  const sweet = meter.sweet || 0.62 * wind;
  const sweetW = 0.12; // 見た目の帯（SIG_Q より広め。リリースの時機を読みやすく）
  const sx = m.x + (sweet / 1.05) * m.w;
  const sw = Math.max(10, (sweetW / 1.05) * m.w);
  ctx.fillStyle = "rgba(94, 224, 160, 0.55)";
  ctx.fillRect(sx - sw / 2, m.y + 3, sw, m.h - 6);

  const t = Math.max(0, Math.min(meter.t || 0, 1.05));
  const px = m.x + (t / 1.05) * m.w;
  ctx.fillStyle = "#fff6e8";
  ctx.beginPath();
  ctx.moveTo(px, m.y + 2);
  ctx.lineTo(px - 6, m.y + m.h - 2);
  ctx.lineTo(px + 6, m.y + m.h - 2);
  ctx.closePath();
  ctx.fill();

  if (hint) {
    ctx.font = "12px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.fillStyle = "rgba(255,246,232,0.9)";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(S.releaseHint, m.x + m.w / 2, m.y + m.h + 4);
  }
  ctx.restore();
}

export { countText };
