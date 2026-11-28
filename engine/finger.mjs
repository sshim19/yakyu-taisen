/** 人間の指のモデル（ボットと相手 AI が使う。DESIGN §10）: 指のはらは半径 rF の円の中に散る（約0.30秒ごとに散らし直し、時定数0.12秒で寄る）。最高速度 vF。 */
export function makeFinger(rng, { rF, vF }, x0, y0) {
  let bx = x0, by = y0, ox = 0, oy = 0, tx = 0, ty = 0, tNext = 0;
  const draw = () => {
    const r = rF * Math.sqrt(rng());
    const a = 2 * Math.PI * rng();
    tx = r * Math.cos(a);
    ty = r * Math.sin(a);
  };
  draw();
  ox = tx;
  oy = ty;
  return {
    update(t, dt, gx, gy) {
      if (t >= tNext) {
        draw();
        tNext = t + 0.3;
      }
      const k = 1 - Math.exp(-dt / 0.12);
      ox += (tx - ox) * k;
      oy += (ty - oy) * k;
      const dx = gx - bx, dy = gy - by;
      const d = Math.hypot(dx, dy);
      const st = vF * dt;
      if (d <= st) {
        bx = gx;
        by = gy;
      } else {
        bx += (dx / d) * st;
        by += (dy / d) * st;
      }
    },
    pos() {
      return { x: bx + ox, y: by + oy };
    },
    dist(gx, gy) {
      return Math.hypot(gx - bx, gy - by);
    },
    jump(x, y) {
      bx = x;
      by = y;
    },
  };
}
