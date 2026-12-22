async function OnGameModeStarted_Mode_Setup_Action() {
  const state = opening,
    epoch = initialEpoch;
  if (state.busy || state.pending || roundFinishing || state.phase === "blocked" || state.phase === "live")
    return;
  const current = () => state === opening && epoch === initialEpoch && !roundFinishing;
  let released = false;
  state.busy = true;
  try {
    OngoingGlobal_Initialise_Action();
    if (!state.requested) return;
    if (state.phase === "scores") {
      tickets.configure();
      state.phase = "shuffle";
      roundStep("presentation", startPresentation);
      await openAfterShuffle(epoch);
      if (!current()) return;
    }
    if (state.phase === "shuffle") state.phase = "environment";
    if (state.phase === "environment") {
      state.stage = "environment";
      await startEnvironment(epoch);
      if (!current()) return;
      state.phase = "activate";
    }
    if (state.phase === "activate") {
      // No await between activation and opening the gate. Periodic work requires live.
      state.stage = "pressure";
      pressure.start();
      squadScores.setRoundActive(true);
      state.stage = "ongoing";
      mod.SetVariable(GameOngoingGlobalVar, true);
      state.stage = "deploy";
      preOpen = allowOpening();
      state.phase = "live";
      roundStep("opening_hud", () => openingHudEnd(epoch));
      if (state.retries) roundFault("start_recovered_" + state.retries);
      await finishPresentation(epoch);
    }
  } catch {
    if (!current()) return;
    if (state.phase === "live") return roundFault("late_setup");
    if (state.phase === "activate") {
      pressure.stop();
      squadScores.setRoundActive(false);
      if (state.stage === "deploy") roundStep("deploy_rollback", () => mod.EnableAllPlayerDeploy(false));
      roundStep("ongoing_rollback", () => mod.SetVariable(GameOngoingGlobalVar, false));
    }
    const n = ++state.retries;
    if (n >= 32) {
      state.phase = "blocked";
      roundStep("opening_hud", () => openingHudEnd(epoch));
      if (preOpen) {
        roundStep("block_incomplete_start", () => {
          mod.EnableAllPlayerDeploy(false);
          preOpen = false;
        });
      }
      roundFault("start_blocked_" + epoch + "_" + state.stage + "_" + n);
      return;
    }
    if (n === 1 || n === 4 || n % 8 === 0) roundFault("start_retry_" + epoch + "_" + state.stage + "_" + n);
    const delay = n <= 4 ? 0.25 : n <= 10 ? 1 : 5;
    state.wake = teamTime() + delay;
    released = true;
    state.busy = false;
    state.pending = true;
    try {
      await mod.Wait(delay);
    } catch {
      if (current() && n === state.retries) state.pending = false;
      roundFault("retry_timer_" + state.stage);
      return;
    }
    if (!current() || !state.pending || n !== state.retries) return;
    state.pending = false;
    return OnGameModeStarted_Mode_Setup_Action();
  } finally {
    if (!released && current()) state.busy = false;
  }
}
