/** 最初の打席・最初の投球の案内と、遊び方ページの小さな動き。 */
import { S } from "./strings.mjs";
import { layoutFor, zoneToScreen } from "./scene.mjs";
import { drawZone, drawMeetPad, roundRect } from "./zone.mjs";
import { drawMeet } from "./cursor.mjs";
import { drawMeter } from "./hud.mjs";
import { K } from "../engine/constants.mjs";
import { sweetAt } from "../engine/pitch.mjs";

export function drawPlayHints(ctx, L, view) {
  ctx.save();
  ctx.font = "12px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillStyle = "rgba(255, 246, 232, 0.92)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (view.role === "batter" && view.showPadHint && L.meetPad) {
    const p = L.meetPad;
    ctx.fillText(S.padHint, p.x + p.w / 2, p.y + 18);
  }
  if (view.role === "batter" && view.showSwingHint && L.swing) {
    const b = L.swing;
    ctx.fillText(S.swingHint, b.x + b.w / 2, b.y - 12);
  }
  ctx.restore();
}

/** 遊び方の小さな図。page 0..5、t は秒。 */
export function drawHowCard(ctx, page, t) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#1a2840";
  ctx.fillRect(0, 0, w, h);
  const L = layoutFor(page >= 4 ? "pitcher" : "batter", false);
  // 縮小してカードに収める。投手ページは球種ボタン（左）と「投げる」（右）が切れないよう、全体を枠に合わせる
  const fitPitch = page === 4;
  const s = fitPitch ? Math.min(w / 840, h / 360) : Math.min(w / 844, h / 390) * 1.05;
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(fitPitch ? 8 : -80, fitPitch ? -40 : -20);
  if (page === 0) {
    // 横向き・両手
    ctx.fillStyle = "#fff6e8";
    ctx.font = "28px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.fillText("両手の親指", 280, 200);
    drawThumbs(ctx, 260 + Math.sin(t * 2) * 6, 250, 520 - Math.sin(t * 2) * 6, 250);
  } else if (page === 1 || page === 2) {
    drawMeetPad(ctx, L, true);
    drawZone(ctx, L);
    const zx = 0.5 + Math.sin(t * 1.6) * 0.25;
    const zy = 0.5 + Math.cos(t * 1.2) * 0.18;
    drawMeet(ctx, L, { x: zx, y: zy });
    drawSwingBtn(ctx, L, page === 2 && Math.sin(t * 4) > 0.4);
  } else if (page === 3) {
    drawZone(ctx, L);
    drawMeet(ctx, L, { x: 0.35, y: 0.55 });
    const p = zoneToScreen(L, 0.62, 0.4);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
  } else if (page === 4) {
    const Lp = layoutFor("pitcher", false);
    drawZone(ctx, Lp, { aim: { x: 0.7, y: 0.3 } });
    drawTypes(ctx, Lp, 1);
    drawThrowBtn(ctx, Lp, true);
    drawMeter(ctx, Lp, { t: 0.35 + (0.5 + 0.5 * Math.sin(t * 2.2)) * 0.4, windup: K.WIND, sweet: sweetAt() }, true);
  } else {
    ctx.fillStyle = "#fff6e8";
    ctx.font = "36px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("3回で勝負", 422, 200);
  }
  ctx.restore();
}

function drawThumbs(ctx, x1, y1, x2, y2) {
  for (const [x, y] of [[x1, y1], [x2, y2]]) {
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(240, 200, 160, 0.95)";
    ctx.fill();
  }
}

function drawSwingBtn(ctx, L, down) {
  const b = L.swing;
  roundRect(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = down ? "#a83828" : "#c4452d";
  ctx.fill();
  ctx.fillStyle = "#fff6e8";
  ctx.font = "700 28px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(S.swingBtn, b.x + b.w / 2, b.y + b.h / 2);
}

function drawThrowBtn(ctx, L, down) {
  const b = L.throwBtn;
  roundRect(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = down ? "#a83828" : "#c4452d";
  ctx.fill();
  ctx.fillStyle = "#fff6e8";
  ctx.font = "700 24px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(S.throwBtn, b.x + b.w / 2, b.y + b.h / 2);
}

function drawTypes(ctx, L, on) {
  L.types.forEach((r, i) => {
    roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = i === on ? "rgba(240, 193, 75, 0.28)" : "rgba(16,22,32,0.7)";
    ctx.fill();
    ctx.lineWidth = i === on ? 3 : 1.5;
    ctx.strokeStyle = i === on ? "#f0c14b" : "rgba(244,228,192,0.45)";
    ctx.stroke();
    ctx.fillStyle = "#fff6e8";
    ctx.font = "16px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(S.pitchNames[i], r.x + r.w / 2, r.y + r.h / 2);
  });
}
