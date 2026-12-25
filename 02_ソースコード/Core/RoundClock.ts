// The SDK exposes elapsed/remaining time and a configured time LIMIT, not a round ID.
const RESET_OPEN_WINDOW = 30, RESET_MIN_DROP = 1, RESET_ADVANCE = 0.10;
const RESET_LATE_MIN_DROP = 30, RESET_LATE_ADVANCE = 0.25;
function rememberRoundElapsed(t: number) {
  if (Number.isFinite(t) && t > 0 && (opening.closedAt === undefined || t > opening.closedAt))
    opening.closedAt = t;
}
function boundaryRemaining(): number | undefined {
  try {
    const t = mod.GetMatchTimeRemaining();
    return Number.isFinite(t) && t >= 0 ? t : undefined;
  } catch { return undefined; }
}
function coherentRoundClocks(elapsed: number, remaining: number | undefined): boolean {
  if (!Number.isFinite(elapsed) || elapsed < 0 || remaining === undefined) return false;
  try {
    const limit = mod.GetVariable(TimeLimitGlobalVar);
    return Number.isFinite(limit) && limit > 0 && Math.abs(elapsed + remaining - limit) <= 1;
  } catch { return false; }
}
function corroboratesCurrentEnd(remaining = boundaryRemaining(), observedElapsed?: number) {
  if (remaining !== undefined && remaining <= 1 &&
      coherentRoundClocks(observedElapsed ?? teamTime(), remaining)) return true;
  return hasExhaustedTeamTickets();
}
function hasExhaustedTeamTickets() {
  // Each side is independent. A failed read cannot mask a valid zero on the other.
  for (const side of [TEAM_1_ID, TEAM_2_ID]) {
    try {
      const score = tickets.scoreForSide(side);
      if (typeof score === "number" && Number.isFinite(score) && score === 0) return true;
    } catch {}
  }
  return false;
}
function shouldHoldEndPresentation() {
  if (!opening.deferredStart) return false;
  // Dispatch stays safe only while the original round's elapsed clock is still present.
  const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
  return old === undefined || now < old - RESET_MIN_DROP || !coherentRoundClocks(now, remaining);
}
function rememberLiveClock(now: number) {
  rememberRoundElapsed(now);
  const last = opening.liveClockSampleAt;
  if (!Number.isFinite(now) || now < 0 || (last !== undefined && now < last + 1)) return;
  // One countdown read per match second, not per frame. This also preserves
  // a known old countdown when End is absent and the replacement clock is paused.
  opening.liveClockSampleAt = now;
  const remaining = boundaryRemaining();
  if (remaining !== undefined && coherentRoundClocks(now, remaining))
    opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
}
function clearResetWitness() {
  opening.resetFirst = opening.resetFirstRemaining = opening.resetLast = undefined;
  opening.resetConfirmed = false;
  opening.resetCountdownPolls = 0;
  opening.startGraceAt = undefined;
  opening.startGraceTicks = 0;
}
function waitForRoundClock(reason: string) {
  // Keep a bounded signal, even if no SDK evidence can ever distinguish the epochs.
  if ((!opening.deferredStart && !opening.liveStartSeen) || opening.boundaryWaits >= 600) return;
  const n = ++opening.boundaryWaits;
  if (n === 1 || n === 60 || n === 600) roundFault("round_clock_wait_" + initialEpoch + "_" + reason);
}
function looksLikeElapsedReset(now: number, old: number | undefined) {
  return old !== undefined && Number.isFinite(now) && now >= 0 &&
    old - now > RESET_MIN_DROP && now <= old / 4;
}
function looksLikeLateElapsedReset(now: number, old: number | undefined) {
  // A confirmed previous End allows late recovery on strong relative evidence.
  // There is deliberately no second absolute cutoff that would merely move the stall.
  return roundFinishing && endingStage === "observed" && old !== undefined && now > RESET_OPEN_WINDOW &&
    old - now >= RESET_LATE_MIN_DROP && looksLikeElapsedReset(now, old);
}
function observeRoundReset(now = teamTime(), remaining = boundaryRemaining()) {
  const old = opening.closedAt, prev = opening.resetLast;
  if (!Number.isFinite(now) || now < 0) {
    clearResetWitness(); waitForRoundClock("unreadable"); return;
  }
  // A verified reset can be tracked even before Start arrives; a discontinuity requires
  // fresh evidence. Untagged callbacks, elapsed wall time or repeats never prove a reset.
  const contiguous = prev !== undefined && now >= prev && now - prev <= 2;
  const tracking = opening.resetConfirmed && contiguous;
  const late = now > RESET_OPEN_WINDOW;
  const elapsedReset = late ? looksLikeLateElapsedReset(now, old) : looksLikeElapsedReset(now, old);
  if (!tracking && late && !elapsedReset) {
    clearResetWitness(); waitForRoundClock("old_or_late"); return;
  }
  // A near-zero elapsed read contradicting the still-old countdown is not a reset.
  // Allow a briefly paused full countdown; do not mutate the engine to probe it.
  if (remaining === undefined || remaining <= 1 || !coherentRoundClocks(now, remaining)) {
    clearResetWitness(); waitForRoundClock("countdown_unverified"); return;
  }
  const countdownReset = opening.closedRemaining !== undefined &&
      remaining - opening.closedRemaining > RESET_MIN_DROP;
  if (!tracking && !elapsedReset && !countdownReset) {
    clearResetWitness(); waitForRoundClock("no_reset"); return;
  }
  if (prev === undefined || !contiguous) {
    clearResetWitness();
    opening.resetFirst = opening.resetLast = now;
    opening.resetFirstRemaining = remaining;
    opening.resetCountdownPolls = countdownReset ? 1 : 0;
    return;
  }
  // Only a locally closed round can use frozen samples, and only in the normal
  // opening window. A Live duplicate Start + a frozen coherent pair is not proof.
  // A late first sighting requires a stronger rollback and subsequent progress.
  opening.resetLast = now;
  opening.resetCountdownPolls = countdownReset ? Math.min(6, opening.resetCountdownPolls + 1) : 0;
  const held = roundFinishing && !late && opening.resetCountdownPolls >= 6;
  const advance = now - (opening.resetFirst ?? now);
  const countdownAdvance = (opening.resetFirstRemaining ?? remaining) - remaining;
  const advanceRequired = late ? RESET_LATE_ADVANCE : RESET_ADVANCE;
  const progressing = advance >= advanceRequired &&
    (!(late || !roundFinishing) ||
      (countdownAdvance >= advanceRequired && Math.abs(advance - countdownAdvance) <= 1));
  if (!opening.resetConfirmed && (held || (elapsedReset && progressing))) opening.resetConfirmed = true;
  if (!opening.resetConfirmed) { waitForRoundClock("unconfirmed"); return; }
  return now;
}
function resumeDeferredStart(): Promise<void> | undefined {
  if (endingStage === "effects" && !opening.deferredStart) {
    watchFinalProgress();
    return;
  }
  const observed = endingStage === "observed";
  if (endingStage === "effects" && opening.deferredStart) {
    if (observeRoundReset() !== undefined) {
      acceptEngineEnd(true);
      return commitRoundStart();
    }
    const ready = opening.dispatchReady;
    if (ready && !shouldHoldEndPresentation())
      return requestEngineEnd(ready.epoch);
    return;
  }
  if (!observed && endingStage !== "returned" && endingStage !== "exception" && endingStage !== "unverified") return;
  const now = observeRoundReset();
  if (now === undefined || !opening.deferredStart) return;
  if (!observed) {
    if (opening.startGraceAt === undefined || now < opening.startGraceAt) opening.startGraceAt = now;
    const graceExpired = now - opening.startGraceAt >= 2 || ++opening.startGraceTicks >= 120;
    if (!graceExpired) return;
    roundFault("start_without_end_event_" + initialEpoch);
  }
  return commitRoundStart();
}
function commitRoundStart() {
  opening.deferredStart = false;
  return startNextRound().catch(() => roundFault("start_grace_fault"));
}
function suspectLiveRollover(now: number, remaining: number | undefined) {
  // Pause writes if either clock looks reset, even before the pair agrees. An
  // inconclusive read alone (especially a missing elapsed) never permits start.
  return !Number.isFinite(now) || now < 0 ||
    (now <= RESET_OPEN_WINDOW && looksLikeElapsedReset(now, opening.closedAt)) ||
    (remaining !== undefined && opening.closedRemaining !== undefined &&
      remaining > opening.closedRemaining + RESET_MIN_DROP);
}
function deferBoundaryLifecycle(run: () => void) {
  if (roundFinishing || (!opening.liveStartSeen && !opening.pendingEngineEnd)) return false;
  // An already queued event must not be overtaken by a new callback between
  // a clock rebound and the next global poll (e.g. old Leave vs same-ID Join).
  if (opening.deferredLifecycle.length === 0 && opening.resetLast === undefined &&
      !suspectLiveRollover(teamTime(), boundaryRemaining())) return false;
  // Preserve event order if it is merely a bad sample. Never apply old lives to
  // a new engine scoreboard; closeRound discards this epoch-owned queue on reset.
  if (opening.deferredLifecycle.length < 512) opening.deferredLifecycle.push(run);
  else if (!opening.lifecycleOverflow) {
    opening.lifecycleOverflow = true;
    roundFault("boundary_lifecycle_overflow_" + initialEpoch);
  }
  return true;
}
function recoverUnattributedEngineEnd() {
  if (!opening.liveStartSeen && !opening.pendingEngineEnd) return false;
  const now = teamTime(), remaining = boundaryRemaining();
  if (observeRoundReset(now, remaining) !== undefined && opening.liveStartSeen) {
    acceptEngineEnd(true);
    void commitRoundStart();
    return true;
  }
  return opening.resetLast !== undefined || suspectLiveRollover(now, remaining);
}
function replayBoundaryLifecycle() {
  const state = opening, epoch = initialEpoch;
  if (state.deferredLifecycle.length === 0) return;
  for (const run of state.deferredLifecycle.splice(0)) {
    if (state !== opening || epoch !== initialEpoch || roundFinishing) return;
    roundStep("boundary_lifecycle_replay", run);
  }
}
