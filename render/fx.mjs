/** 打球と捕球の短い演出。 */
export function createFx() {
  return { bits: [], shake: 0, flash: 0 };
}

export function kickShake(fx, amt = 0.6) {
  fx.shake = Math.max(fx.shake, amt);
}

export function spawnBits(fx, x, y, n = 10, color = "rgba(255,225,74,") {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 40 + Math.random() * 120;
    fx.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: 0, life: 0.35 + Math.random() * 0.25, color });
  }
}

export function stepFx(fx, dt) {
  fx.shake = Math.max(0, fx.shake - dt * 2.4);
  fx.flash = Math.max(0, fx.flash - dt * 3);
  fx.bits = fx.bits.filter((b) => {
    b.t += dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 220 * dt;
    return b.t < b.life;
  });
}

export function drawFx(ctx, fx) {
  for (const b of fx.bits) {
    const a = 1 - b.t / b.life;
    ctx.fillStyle = b.color + a.toFixed(3) + ")";
    ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
  }
}
