/** ストライクゾーンと拡張枠、投手の狙い点。 */
import { zoneToScreen } from "./scene.mjs";

export function drawZone(ctx, L, opts = {}) {
  const z = L.zone;
  const f = L.zoneFrame;
  ctx.save();
  // 拡張枠
  ctx.strokeStyle = "rgba(244, 228, 192, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);

  ctx.fillStyle = "rgba(20, 28, 22, 0.55)";
  ctx.fillRect(z.x, z.y, z.w, z.h);
  ctx.strokeStyle = "rgba(244, 228, 192, 0.92)";
  ctx.lineWidth = 2;
  ctx.strokeRect(z.x, z.y, z.w, z.h);

  // 九分割の薄い線
  ctx.strokeStyle = "rgba(244, 228, 192, 0.28)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const t of [1 / 3, 2 / 3]) {
    ctx.moveTo(z.x + z.w * t, z.y);
    ctx.lineTo(z.x + z.w * t, z.y + z.h);
    ctx.moveTo(z.x, z.y + z.h * t);
    ctx.lineTo(z.x + z.w, z.y + z.h * t);
  }
  ctx.stroke();

  if (opts.aim && Number.isFinite(opts.aim.x) && Number.isFinite(opts.aim.y)) {
    const p = zoneToScreen(L, opts.aim.x, opts.aim.y);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 92, 64, 0.95)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff6e8";
    ctx.stroke();
  }
  ctx.restore();
}

/** ミートパッド（ゾーンの写し。薄いゾーン線）。 */
export function drawMeetPad(ctx, L, hinted = false) {
  const p = L.meetPad;
  ctx.save();
  ctx.fillStyle = hinted ? "rgba(255, 225, 74, 0.10)" : "rgba(16, 24, 20, 0.45)";
  ctx.strokeStyle = "rgba(244, 228, 192, 0.45)";
  ctx.lineWidth = 2;
  const r = 12;
  roundRect(ctx, p.x, p.y, p.w, p.h, r);
  ctx.fill();
  ctx.stroke();
  // 薄いゾーン線（パッド内の 0..1 部分。拡張は端まで）
  const lo = -0.45, hi = 1.45, span = hi - lo;
  const zx0 = p.x + ((0 - lo) / span) * p.w;
  const zx1 = p.x + ((1 - lo) / span) * p.w;
  const zy0 = p.y + ((hi - 1) / span) * p.h; // 高めが上
  const zy1 = p.y + ((hi - 0) / span) * p.h;
  ctx.strokeStyle = "rgba(244, 228, 192, 0.28)";
  ctx.strokeRect(zx0, zy0, zx1 - zx0, zy1 - zy0);
  ctx.beginPath();
  for (const t of [1 / 3, 2 / 3]) {
    const x = zx0 + (zx1 - zx0) * t;
    const y = zy0 + (zy1 - zy0) * t;
    ctx.moveTo(x, zy0);
    ctx.lineTo(x, zy1);
    ctx.moveTo(zx0, y);
    ctx.lineTo(zx1, y);
  }
  ctx.stroke();
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
