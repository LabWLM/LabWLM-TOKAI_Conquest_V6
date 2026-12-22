let mixLast = new Map<number, { life: ScoreLife; x: number; y: number; z: number }>(),
  mixDue = 30;
function resetBotSamples() {
  mixLast.clear();
  mixDue = 30;
}
// Session budget shared with artillery. Reserve the last attempt for round end.
let mixExported = false,
  mixExportAttempts = 0,
  mixLastTick = -1,
  mixStage = 0,
  mixSentTick = -1;
function resetBotExport() {
  mixExported = false;
  mixLastTick = -1;
  mixStage = 0;
  mixSentTick = -1;
}
function mixSend(stage: number) {
  if (readyAttackClosed || !pressure.active || stage <= mixStage || mixExportAttempts >= (stage === 8 ? 8 : 7))
    return;
  mixStage = stage;
  if (stage !== 8 && mixSentTick >= 0 && mixSentTick === mixLastTick) return;
  mixSentTick = mixLastTick;
  // @ai defenseTotals
  ++mixExportAttempts;
  try {
    console.log(
      "[P3B20-TX] " + JSON.stringify({ r: tickets.b20Round, n: tickets.b20N, s: stage, i: mixExportAttempts })
    );
  } catch {}
  try {
    mod.SendPortalLogToAdmin();
  } catch {
    try {
      console.log("[P3CLASS-EXPORT-FAILED]");
    } catch {}
  }
}
function mixFinish() {
  if (mixExported || readyAttackClosed || !pressure.active) return;
  mixExported = true;
  tickets.b20Sample("E");
  // @standard endStats
  mixSend(8);
  // @end
}
function mixPoll(now: number, final = false) {
  if (!Number.isFinite(now) || (!final && now < mixDue) || readyAttackClosed || !pressure.active) return;
  mixDue = (Math.floor(now / 30) + 1) * 30;
  // @standard classStats
  mixLastTick = Math.round(now * 10);
  // @end
}

let areaTx = -1,
  areaSends = 0;
function resetArtilleryLog() {
  areaTx = -1;
  areaSends = 0;
}
function scheduleArtilleryLog(t: number) {
  if (areaTx < 0) areaTx = t + 5;
}
function sendArtilleryLog(t: number, limit: number) {
  if (areaTx < 0 || t < areaTx || areaSends >= limit) return;
  if (readyAttackClosed || !pressure.active || mixExportAttempts >= 7) return;
  if (mixSentTick >= 0 && t - mixSentTick / 10 < 8) {
    areaTx = mixSentTick / 10 + 8;
    return;
  }
  const next = Math.ceil(t / 30) * 30;
  if (tickets.b20Stage(next) > mixStage && next - t < 5) {
    areaTx = next + 8;
    return;
  }
  areaTx = -1;
  areaSends++;
  mixExportAttempts++;
  mixSentTick = Math.round(t * 10);
  slLog("art_tx", { i: mixExportAttempts, areaSends });
  mod.SendPortalLogToAdmin();
}
