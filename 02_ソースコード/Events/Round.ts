export function OngoingGlobal() {
  if (roundFinishing) return roundStep("resume_round", resumeDeferredStart);
  if (recoverUnattributedEngineEnd()) return;
  replayBoundaryLifecycle();
  if (roundFinishing) return;
  roundStep("leave_roster", pollPlayerLeaves);
  if (roundFinishing) return;
  let eventNum = 0;
  OngoingGlobal_Initialise(modlib.getGlobalCondition(eventNum++));
  lateWatch();
  openingHudTick();
  if (opening.phase !== "live") return;
  tickets.retryScores();
  const now = teamTime();
  try {
    if (!Number.isFinite(now) || now < 0) {
      if (!opening.liveClockFault) roundFault("live_clock_unavailable_" + initialEpoch);
      opening.liveClockFault = true;
      return; // finally still checks ticket exhaustion independently
    }
    opening.liveClockFault = false;
    void OngoingGlobal_Update_Score_and_Time(modlib.getGlobalCondition(eventNum++)).catch(() =>
      roundFault("periodic_wait")
    );
    void OngoingGlobal_Update_Score_and_Time1(modlib.getGlobalCondition(eventNum++)).catch(() =>
      roundFault("periodic_wait")
    );
    ++eventNum; // reserve P3 slot 3 without the old modulo edge
    if (pressure.active && mod.GetVariable(GameOngoingGlobalVar)) {
      rememberLiveClock(now);
      pressure.tick(now);
      updateRoundGauges(now);
      squadScores.tick(now);
      slTick(now);
      // @ai tick
      if (now >= mixDue) {
        mixPoll(now);
        tickets.b20Sample("P");
        if (!OngoingGlobal_End_Game_Condition() && mixLastTick === Math.round(now * 10))
          mixSend(tickets.b20Stage(now));
      }
    }
  } finally {
    try {
      if (!roundFinishing && OngoingGlobal_End_Game_Condition())
        void OngoingGlobal_End_Game_Action().catch(() => roundFault("end_read"));
    } catch {
      noteEndRead();
    }
  }
  if (roundFinishing) return;
  eventNum = 5;
  roundStep("voice_time", () => OngoingGlobal_VO_Low_Time(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_winning", () => OngoingGlobal_VO_Winning(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_winning", () => OngoingGlobal_VO_Winning1(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_tickets", () => OngoingGlobal_VO_Low_Tickets(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_tickets", () => OngoingGlobal_VO_Low_Tickets1(modlib.getGlobalCondition(eventNum++)));
}
// Only an explicit start can reopen a round. Coalesce repeats during teardown.
export async function OnGameModeStarted() {
  if (roundFinishing || endingStage !== "none") {
    if (!opening.deferredStart) {
      opening.deferredStart = true;
      opening.startGraceAt = undefined;
      roundFault("start_deferred_" + initialEpoch);
    }
    // Intent only. Event duplication is not a distinct global clock sample.
    return;
  }
  if (initialStarted && (opening.guardUntaggedEnd || opening.phase === "live")) {
    // Remember intent in either callback order. Neither event can prove a reset.
    opening.liveStartSeen = true;
    return;
  }
  await startNextRound();
}
async function startNextRound() {
  if (initialStarted) return;
  if (roundFinishing) {
    roundFault("next_round_" + initialEpoch + "_after_" + endingStage);
    ++initialEpoch;
    opening = newOpening();
    // Even an acknowledged previous round can produce a duplicate untagged End.
    opening.guardUntaggedEnd = true;
    lateUnlocks.clear();
    endingStage = "none";
    endReadFailures = 0;
  }
  roundFinishing = false;
  opening.requested = true;
  readyAttackClosed = false;
  assaultReadFault = false;
  roundStep("squad_reset", () => squadScores.reset());
  resetBotExport();
  // @standard reset
  roundStep("classes", mixReset);
  // @end
  playerScores.resetLives();
  takeInitialRoster();
  ammoResupplyLastUsedByPlayerId.clear();
  roundStep("ammo", enableAmmoResupplyVFX);
  await OnGameModeStarted_Mode_Setup_Action();
}
export function OnGameModeEnding() {
  if (endingStage === "observed") return;
  if ((endingStage !== "effects" && endingStage !== "none") ||
      (!opening.guardUntaggedEnd && !opening.liveStartSeen &&
        !(endingStage === "effects" && shouldHoldEndPresentation()))) {
    acceptEngineEnd();
    return;
  }
  if (!roundFinishing) {
    const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
    // During a possible clock rollover, a zero can be the new engine's
    // uninitialized score. No ticket proof can override that boundary.
    const pendingReset = opening.resetLast !== undefined ||
      (now <= RESET_OPEN_WINDOW && looksLikeElapsedReset(now, old)) ||
      ((opening.pendingEngineEnd || opening.liveStartSeen) && suspectLiveRollover(now, remaining));
    if (!pendingReset && opening.phase === "live" &&
        (!opening.guardUntaggedEnd || corroboratesCurrentEnd(remaining, now))) {
      acceptEngineEnd();
      return;
    }
    if (!pendingReset && remaining !== undefined && (old === undefined || now >= old - RESET_MIN_DROP) &&
        coherentRoundClocks(now, remaining)) {
      rememberRoundElapsed(now);
      opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
    }
  }
  // The SDK provides no round ID. An isolated End or a repeated End cannot
  // cancel the current live round or a not-yet-dispatched scripted End.
  if (!opening.pendingEngineEnd) roundFault("end_unattributed_" + initialEpoch);
  opening.pendingEngineEnd = true;
}
function acceptEngineEnd(boundaryAlreadyFresh = false) {
  roundFault((boundaryAlreadyFresh ? "ending_clock_recovered_" : "ending_event_") + initialEpoch +
    "_after_" + endingStage);
  endingStage = "observed";
  if (!roundFinishing) {
    // The old match cannot be settled against a newly reset engine scoreboard.
    if (!boundaryAlreadyFresh) {
      roundStep("settlement", () => tickets.settlePendingDeaths());
      tickets.retryScores();
    }
    closeRound(boundaryAlreadyFresh);
  }
  if (!boundaryAlreadyFresh && tickets.b20Active) {
    roundStep("diagnostic_end", () => tickets.b20Sample("E"));
    roundStep("send_end", () => mixSend(8));
  }
  // @ai endSupport
  // A pending start is evaluated by the next global poll, never by an end callback.
}
