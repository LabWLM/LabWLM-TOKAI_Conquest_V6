let endingStage: "none" | "freezing" | "effects" | "calling" | "exception" | "returned" | "observed" = "none";
let endReadFailures = 0;
function noteEndRead() {
  if (++endReadFailures === 1 || endReadFailures === 30) roundFault("end_before_call_" + initialEpoch);
}
function OngoingGlobal_End_Game_Condition(): boolean {
  if (roundFinishing || !mod.GetVariable(GameOngoingGlobalVar)) return false;
  const remaining = boundaryRemaining();
  if (opening.guardUntaggedEnd) return corroboratesCurrentEnd(remaining);
  // A failed timer read must not mask independently exhausted tickets.
  return (remaining !== undefined && remaining <= 1) || hasExhaustedTeamTickets();
}
function closeRound(boundaryAlreadyFresh = false) {
  if (!boundaryAlreadyFresh) {
    const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
    rememberRoundElapsed(now); // a failed/transient zero read cannot erase the live watermark
    // Keep the last coherent old countdown when close-time reads fail or already
    // resemble a reset. Never overwrite usable evidence with an unknown value.
    if (remaining !== undefined) {
      if ((old === undefined || now >= old - RESET_MIN_DROP) && coherentRoundClocks(now, remaining)) {
        opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
      } else if (old === undefined && opening.closedRemaining === undefined &&
          (!Number.isFinite(now) || now < 0) && remaining > 1) {
        // If no paired sample ever existed, a standalone mid-round countdown
        // is the only old evidence. Zero/full values cannot serve as this fallback.
        try {
          const limit = mod.GetVariable(TimeLimitGlobalVar);
          if (Number.isFinite(limit) && remaining < limit - 1) opening.closedRemaining = remaining;
        } catch {}
      }
    }
    clearResetWitness();
  }
  opening.liveStartSeen = false;
  opening.deferredLifecycle.length = 0;
  resetRoster();
  opening.phase = "closed";
  initialStarted = false;
  roundFinishing = true;
  ++initialEpoch;
  captureWork.clear();
  roundStep("opening_end", () => openingHudEnd());
  if (!boundaryAlreadyFresh) roundStep("export", mixFinish);
  roundStep("squad_end", () => squadScores.reset());
  readyAttackClosed = true;
  // @standard roundEnd
  roundStep("classes_end", mixReset);
  // @end
  pressure.stop();
  playerScores.resetLives();
  resetTeamMoves(boundaryAlreadyFresh);
  openingJoins.clear();
  initialDispatched = false;
  roundStep("ongoing_off", () => mod.SetVariable(GameOngoingGlobalVar, false));
  roundStep("gauges_end", retireRoundGauges);
  for (const id of oobUi.keys()) roundStep("oob_end", () => dropOobUi(id));
}
async function OngoingGlobal_End_Game_Action() {
  if (roundFinishing || endingStage !== "none") return;
  endingStage = "freezing";
  let left: number, right: number, winner: mod.Team;
  try {
    tickets.settlePendingDeaths();
    tickets.retryScores();
    const a = mod.GetTeam(1),
      b = mod.GetTeam(2);
    left = Math.max(0, tickets.score(a));
    right = Math.max(0, tickets.score(b));
    if (!Number.isFinite(left) || !Number.isFinite(right)) throw Error("scores");
    winner = left > right ? a : right > left ? b : mod.GetTeam(0);
  } catch {
    endingStage = "none";
    opening.deferredStart = false;
    noteEndRead();
    return;
  }
  endingStage = "effects";
  closeRound();
  const epoch = initialEpoch;
  const current = () => initialEpoch === epoch && endingStage === "effects";
  try {
    roundStep("pause", () => mod.PauseGameModeTime(true));
    if (left !== right)
      roundStep("winning", () => mod.SetMusicParam(mod.MusicParams.Core_IsWinning, 1, winner));
    roundStep("score_end", Scoreboard);
    await mod.Wait(1);
    if (!current() || shouldHoldEndPresentation()) return;
    roundStep("music_end", () => mod.PlayMusic(mod.MusicEvents.Core_EndOfRound_Loop));
    roundStep("ticker_end", () => mod.SetHUDTicker(mod.GameModeTicker.None));
    await Ending_UI();
    if (!current()) return;
    await mod.Wait(4);
  } catch {
    roundFault("presentation_end");
  } finally {
    if (!current()) return;
    if (shouldHoldEndPresentation()) {
      // Let a global poll adjudicate the reset before issuing an old EndGameMode.
      opening.dispatchReady = { epoch, winner };
      return;
    }
    await requestEngineEnd(epoch, winner);
  }
}
async function requestEngineEnd(epoch: number, winner: mod.Team) {
  if (epoch !== initialEpoch || endingStage !== "effects") return;
  opening.dispatchReady = undefined;
  // EndGameMode returns void. A synchronous throw cannot prove rejection.
  endingStage = "calling";
  try {
    mod.EndGameMode(winner);
  } catch {
    if (epoch === initialEpoch && endingStage === "calling") {
      endingStage = "exception";
      roundFault("end_exception_unconfirmed_" + epoch);
    }
    return;
  }
  if (epoch !== initialEpoch || endingStage !== "calling") return;
  endingStage = "returned";
  roundFault("end_return_unconfirmed_" + epoch);
  try {
    await mod.Wait(1.6);
    if (epoch === initialEpoch && roundFinishing && endingStage === "returned" && !shouldHoldEndPresentation())
      mod.SetCameraTypeForAll(mod.Cameras.Fixed, 950);
  } catch {
    roundFault("camera");
  }
}
async function OngoingGlobal_End_Game(conditionState: any) {
  let newState = OngoingGlobal_End_Game_Condition();
  if (!conditionState.update(newState)) {
    return;
  }
  await OngoingGlobal_End_Game_Action();
}
