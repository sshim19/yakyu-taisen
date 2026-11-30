/** 1フレームの描画。view は engine の view(state) か、撮影用の台本。 */
import { VIEW_W, VIEW_H, layoutFor } from "./scene.mjs";
import { drawZone, drawMeetPad, roundRect } from "./zone.mjs";
import { drawBall, drawWindupCue } from "./ball.mjs";
import { drawBallPath } from "./trail.mjs";
import { drawMeet } from "./cursor.mjs";
import { drawHud, drawMeter } from "./hud.mjs";
import { drawFx } from "./fx.mjs";
import { drawPlayHints } from "./hand-guides.mjs";
import { S, introTitle, versusLevel, kindLine } from "./strings.mjs";

/** 本物の view と偽エンジンの view を、描画用の同じ形にそろえる。 */
export function normalizeView(raw, ui = {}) {
  if (!raw) return null;
  const youAreHome = raw.youAreHome ?? raw.homeIsMe ?? true;
  const phaseMap = { ready: "set", released: "flight", result: "showing", side: "change", over: "gameover" };
  let phase = phaseMap[raw.phase] || raw.phase;
  if (raw.over?.practice || raw.phase === "practice-end") phase = "practice-end";
  const windKind = raw.windKind || raw.windSym || "calm";
  const meet = raw.meet || raw.circle || null;
  let meter = raw.meter || null;
  if (meter && meter.t == null) {
    meter = {
      t: meter.elapsed || 0,
      windup: meter.wind || 0.85,
      sweet: meter.sweet ?? 0.527,
      holding: !!meter.active,
    };
  }
  const st = raw.stats;
  let stats = raw.stats && raw.stats.hits != null ? { ...raw.stats } : { hits: 0, hr: 0, so: 0, bb: 0 };
  if (st?.home && st?.away) {
    const mine = youAreHome ? st.home : st.away;
    stats = { hits: mine.h || 0, hr: mine.hr || 0, so: mine.so || 0, bb: mine.bb || 0 };
  }
  let lineScore = raw.lineScore;
  if (!lineScore && Array.isArray(raw.line)) {
    lineScore = [raw.line.map((l) => l.away ?? 0), raw.line.map((l) => l.home ?? 0)];
  }
  let winner = raw.winner;
  if (raw.over) {
    if (raw.over.practice) winner = null;
    else if (raw.over.winner === "draw") winner = "draw";
    else if (raw.over.winner === "me") winner = youAreHome ? "home" : "away";
    else if (raw.over.winner === "opp") winner = youAreHome ? "away" : "home";
    else if (raw.over.winner === "home" || raw.over.winner === "away") winner = raw.over.winner;
  }
  const res = raw.result || null;
  const n = raw.n ?? 0;
  const role = raw.role || "batter";
  return {
    ...raw,
    phase,
    role,
    youAreHome,
    windKind,
    meet,
    meter,
    stats,
    lineScore: lineScore || [[0, 0, 0], [0, 0, 0]],
    winner,
    resultKind: raw.resultKind || res?.kind || null,
    walkoff: !!(raw.walkoff || res?.walkoff || raw.over?.walkoff),
    tie: !!(raw.tie || res?.tie),
    goAhead: !!(raw.goAhead || res?.lead),
    sideOver: !!(raw.sideOver || res?.sideOver),
    strikeout: !!(raw.strikeout || res?.kind === "whiff" && false),
    walk: !!raw.walk,
    pitchClock: raw.pitchClock ?? raw.timeLeft ?? null,
    holding: !!(raw.holding || meter?.holding),
    showPadHint: raw.showPadHint ?? (n === 0 && role === "batter"),
    showSwingHint: raw.showSwingHint ?? (n === 0 && role === "batter"),
    showReleaseHint: raw.showReleaseHint ?? (n === 0 && role === "pitcher"),
    nextRole: raw.nextRole || raw.side?.nextRole,
    month: raw.month || ui.month,
    day: raw.day || ui.day,
    level: raw.level || ui.level,
    mode: raw.mode,
    reconnecting: !!(raw.reconnecting),
    practiceNote: raw.practiceNote || "",
  };
}


function sky(ctx, windKind) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, windKind === "tail" ? "#243656" : windKind === "head" ? "#1a2030" : "#152238");
  g.addColorStop(0.55, "#243a40");
  g.addColorStop(1, "#2d4a32");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // スタンドの帯
  ctx.fillStyle = "rgba(28, 22, 30, 0.55)";
  ctx.fillRect(0, 44, VIEW_W, 28);
  // 芝
  ctx.fillStyle = "#2d5a32";
  ctx.fillRect(0, 250, VIEW_W, 140);
  ctx.fillStyle = "#b8895a";
  ctx.beginPath();
  ctx.moveTo(260, 390);
  ctx.lineTo(422, 250);
  ctx.lineTo(584, 390);
  ctx.closePath();
  ctx.fill();
}

function drawButton(ctx, r, label, opts = {}) {
  const down = !!opts.down;
  const big = !!opts.big;
  roundRect(ctx, r.x, r.y, r.w, r.h, 14);
  ctx.fillStyle = down ? "#a83828" : "#c4452d";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#f0d6a0";
  ctx.stroke();
  ctx.fillStyle = "#fff6e8";
  ctx.font = `700 ${big ? 28 : 22}px 'Hiragino Sans','Noto Sans JP',sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
}

function drawTypes(ctx, L, typ) {
  L.types.forEach((r, i) => {
    const on = typ === i;
    roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = on ? "rgba(240, 193, 75, 0.28)" : "rgba(16,22,32,0.72)";
    ctx.fill();
    ctx.lineWidth = on ? 3.5 : 1.5;
    ctx.strokeStyle = on ? "#f0c14b" : "rgba(244,228,192,0.5)";
    ctx.stroke();
    ctx.fillStyle = "#fff6e8";
    ctx.font = "16px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(S.pitchNames[i], r.x + r.w / 2, r.y + r.h / 2);
  });
}

function drawIdle(ctx, ui) {
  sky(ctx, ui?.windKind || "calm");
}

function drawIntro(ctx, view) {
  sky(ctx, view.windKind);
  ctx.save();
  ctx.fillStyle = "rgba(10,16,28,0.45)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#ffe2a0";
  ctx.font = "700 36px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const title = view.introTitle || introTitle(view.month || 11, view.day || 28);
  ctx.fillText(title, 422, 120);
  ctx.fillStyle = "#fff6e8";
  ctx.font = "22px 'Hiragino Sans','Noto Sans JP',sans-serif";
  const vs = view.mode === "net" ? S.versusNet : versusLevel(view.level || "mid");
  const side = view.youAreHome ? S.homeHome : S.homeAway;
  ctx.fillText(`${side} ／ ${vs}`, 422, 175);
  ctx.font = "700 28px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.fillText(view.role === "pitcher" ? S.rolePitcher : S.roleBatter, 422, 235);
  ctx.restore();
}

function drawChange(ctx, view) {
  sky(ctx, view.windKind);
  ctx.save();
  ctx.fillStyle = "rgba(10,16,28,0.5)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#ffe2a0";
  ctx.font = "700 32px 'Hiragino Sans','Noto Sans JP',sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const nextPitcher = view.nextRole === "pitcher" || (view.role === "batter" && view.nextRole !== "batter");
  ctx.fillText(nextPitcher ? S.changePitch : S.changeHit, 422, 200);
  ctx.restore();
}

function drawPlay(ctx, view, ui) {
  const L = layoutFor(view.role || "batter", !!view.lefty);
  sky(ctx, view.windKind);
  drawHud(ctx, view, L);
  const flying = view.phase === "flight" || view.phase === "windup" && view.ball;
  drawZone(ctx, L, { aim: view.role === "pitcher" ? view.aim : null });
  if (view.windup && !view.ball) drawWindupCue(ctx, L, view.windup);
  if (view.role === "batter") {
    drawMeetPad(ctx, L, !!view.showPadHint);
    if (view.meet) drawMeet(ctx, L, view.meet);
    if (view.ballPath) drawBallPath(ctx, L, view.ballPath);
    if (view.ball) drawBall(ctx, L, (view.ballPath && view.ballPath.draw) || view.ball);
    drawButton(ctx, L.swing, S.swingBtn, { big: true, down: !!view.swingDown });
  } else {
    if (view.phase === "set" || view.phase === "windup" || view.phase === "flight" || view.phase === "showing") {
      drawTypes(ctx, L, view.typ ?? 0);
      drawButton(ctx, L.throwBtn, S.throwBtn, { down: !!view.holding });
      if (view.phase === "set" || view.phase === "windup") {
        drawMeter(ctx, L, view.meter, !!view.showReleaseHint);
      }
    }
    if (view.ballPath) drawBallPath(ctx, L, view.ballPath);
    if (view.ball) drawBall(ctx, L, (view.ballPath && view.ballPath.draw) || view.ball);
    // 打者の丸は出さない
  }
  drawPlayHints(ctx, L, view);

  if (view.phase === "set") {
    ctx.save();
    ctx.font = "16px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.fillStyle = "rgba(255,246,232,0.88)";
    ctx.textAlign = "center";
    if (view.role === "batter" && !flying) ctx.fillText(S.peerWaitingThrow, 422, 300);
    if (view.role === "pitcher" && view.waitingOnBatter) ctx.fillText(S.peerWaitingReady, 422, 318);
    ctx.restore();
  }

  if (view.phase === "showing" && view.resultKind) {
    const line = view.resultLine || kindLine(view.resultKind, {
      walkoff: view.walkoff,
      tie: view.tie,
      goAhead: view.goAhead,
      sideOver: view.sideOver,
      strikeout: view.strikeout,
      walk: view.walk,
    });
    ctx.save();
    ctx.font = "700 36px 'Hiragino Sans','Noto Sans JP',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // 帯はゾーンの下。到達位置と軌道が隠れないようにする
    ctx.fillStyle = "rgba(10,16,28,0.55)";
    ctx.fillRect(220, 268, 404, 62);
    ctx.fillStyle = "#ffe14a";
    ctx.fillText(line, 422, 300);
    if (view.practiceNote) {
      ctx.font = "16px 'Hiragino Sans','Noto Sans JP',sans-serif";
      ctx.fillStyle = "#fff6e8";
      ctx.fillText(view.practiceNote, 422, 338);
    }
    ctx.restore();
  }
  void ui;
}

export function drawFrame(ctx, raw, ui = {}) {
  const view = normalizeView(raw, ui);
  const sh = ui.fx?.shake ? ui.fx.shake * 5 : 0;
  ctx.save();
  if (sh) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
  if (!view || view.phase === "title") {
    drawIdle(ctx, ui);
  } else if (view.phase === "intro") {
    drawIntro(ctx, view);
  } else if (view.phase === "change") {
    drawChange(ctx, view);
  } else if (view.phase === "gameover" || view.phase === "practice-end") {
    // 結果の画面の裏。直前の「チェンジ」などの帯は出さない
    drawPlay(ctx, { ...view, phase: view.playPhase || "showing", resultKind: null, resultLine: null, sideOver: false }, ui);
  } else {
    drawPlay(ctx, view, ui);
  }
  if (ui.fx) drawFx(ctx, ui.fx);
  ctx.restore();
}

export { VIEW_W, VIEW_H, layoutFor };
