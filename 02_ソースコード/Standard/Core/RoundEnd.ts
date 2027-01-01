let endingStage: "none" | "freezing" | "effects" | "calling" | "exception" | "returned" | "observed" | "unverified" = "none";
type FinalResult = { epoch: number; left: number; right: number; winnerId: 0 | 1 | 2; attempts: number; busy: boolean; polls: number };
let finalResult: FinalResult | undefined;
const FINAL_SYNC_ATTEMPTS = 20;
const FINAL_SYNC_MAX_POLLS = 1200;
function finalResultLog(s: FinalResult, status: string, readback?: ReturnType<TeamTickets["confirmFinalScores"]>) {
  try {
    console.log("[P3FINAL] " + JSON.stringify({ epoch: s.epoch, status, scores: [s.left, s.right], candidateWinnerId: s.winnerId,
      winnerId: status === "verified_dispatch_intent" ? s.winnerId : null,
      attempts: s.attempts, internal: readback?.local, sdk: readback?.sdk }));
  } catch {}
}
// K8-37: bounded observation of the native result boundary; no game-state writes.
function resultScreenAudit(phase: string, freshBoundary = false, includeRoster = false) {
  try {
    const safe = <T>(f: () => T): T | null => { try { return f() ?? null; } catch { return null; } };
    const number = (f: () => number) => { const v = safe(f); return typeof v === "number" && Number.isFinite(v) ? v : null; };
    const snap = finalResult?.epoch === initialEpoch ? finalResult : undefined;
    const row = { phase, epoch: initialEpoch, stage: endingStage, freshBoundary,
      elapsed: number(() => mod.GetMatchTimeElapsed()), remaining: number(() => mod.GetMatchTimeRemaining()),
      frozen: snap ? [snap.left, snap.right] : null, intendedWinner: snap?.winnerId ?? null,
      teams: [] as object[], roster: null as object | null };
    if (!freshBoundary) {
      for (const side of [1, 2]) {
        const t = safe(() => mod.GetTeam(side));
        row.teams.push({ side, teamId: t == null ? null : number(() => mod.GetObjId(t)),
          local: number(() => tickets.scoreForSide(side)),
          mirror: t == null ? null : number(() => mod.GetVariable(mod.ObjectVariable(t, TeamScoreTeamVar))),
          sdk: t == null ? null : number(() => mod.GetGameModeScore(t)),
          NATO: t == null ? null : safe(() => mod.IsFaction(t, mod.Factions.NATO)),
          PAX: t == null ? null : safe(() => mod.IsFaction(t, mod.Factions.PaxArmata)),
          scoreboardFaction: t == null ? null : safe(() => mod.GetVariable(mod.ObjectVariable(t, FactionTeamVar))) });
      }
      if (includeRoster) {
        const list = safe(() => mod.GetAllPlayers());
        const count = list == null ? null : number(() => mod.CountOf(list));
        const players: object[] = [];
        if (list != null && count != null && Number.isInteger(count) && count >= 0 && count <= 128) {
          const seen = new Set<number>();
          for (let i = 0; i < count; i++) {
            const player = safe(() => mod.ValueInArray(list, i) as mod.Player);
            if (player == null || safe(() => mod.IsPlayerValid(player)) !== true) { players.push({ missing: true }); continue; }
            const id = number(() => mod.GetObjId(player));
            const side = number(() => mod.GetObjId(mod.GetTeam(player)));
            const ai = safe(() => mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier));
            const duplicate = id !== null && seen.has(id);
            if (id !== null) seen.add(id);
            players.push({ id, side: side === 1 || side === 2 ? side : null, ai: typeof ai === "boolean" ? ai : null, duplicate });
          }
        }
        row.roster = { count, sampled: players.length, players };
      }
    }
    console.log("[P3RESULTVIEW] " + JSON.stringify(row));
  } catch {} // Observations cannot change dispatch, winner, or lifecycle.
}
let endReadFailures = 0;
function noteEndRead() {
  if (++endReadFailures === 1 || endReadFailures === 30) roundFault("end_before_call_" + initialEpoch);
}
function OngoingGlobal_End_Game_Condition(): boolean {
  if (roundFinishing || !mod.GetVariable(GameOngoingGlobalVar)) return false;
  const remaining = boundaryRemaining();
  // R1 needs the same paired clock evidence as all subsequent rounds.
  // Exhausted authoritative tickets remain independent of the clocks.
  return corroboratesCurrentEnd(remaining);
}
function closeRound(boundaryAlreadyFresh = false, deferEndExport = false) {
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
  try { contributionAudit.end(opening.closedAt,tickets.b20N,boundaryAlreadyFresh); } catch {}
  resetRoster();
  opening.phase = "closed";
  initialStarted = false;
  roundFinishing = true;
  ++initialEpoch;
  captureWork.clear();
  roundStep("opening_end", () => openingHudEnd());
  if (!boundaryAlreadyFresh) roundStep("export", () => mixFinish(!deferEndExport));
  roundStep("squad_end", () => squadScores.reset());
  readyAttackClosed = true;
  roundStep("classes_end", mixReset);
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
  let left: number, right: number;
  try {
    tickets.settlePendingDeaths();
    left = tickets.scoreForSide(1);
    right = tickets.scoreForSide(2);
  } catch {
    endingStage = "none";
    noteEndRead();
    return;
  }
  endingStage = "effects";
  closeRound(false, true);
  const epoch = initialEpoch;
  finalResult = { epoch, left, right, winnerId: left > right ? 1 : right > left ? 2 : 0, attempts: 0, busy: false, polls: 0 };
  const current = () => initialEpoch === epoch && endingStage === "effects";
  try {
    roundStep("pause", () => mod.PauseGameModeTime(true));
    roundStep("score_end_factions", refreshScoreboardFactions);
    roundStep("score_end", Scoreboard);
    if (!shouldHoldEndPresentation()) roundStep("result_basis", () => tickets.alignResultBasis(left, right));
    // Retain the existing short boundary grace and deferred-start guard.
    await mod.Wait(1);
    if (!current() || shouldHoldEndPresentation()) return;
    roundStep("music_end", () => mod.PlayMusic(mod.MusicEvents.Core_EndOfRound_Loop));
    roundStep("ticker_end", () => mod.SetHUDTicker(mod.GameModeTicker.None));
    // BF6 renders the result after EndGameMode; do not create a second result HUD.
  } catch {
    roundFault("presentation_end");
  } finally {
    if (!current()) return;
    if (shouldHoldEndPresentation()) {
      // Let a global poll adjudicate the reset before issuing an old EndGameMode.
      opening.dispatchReady = { epoch };
      return;
    }
    await requestEngineEnd(epoch);
  }
}
function abandonFinalResult(snapshot: FinalResult, readback?: ReturnType<TeamTickets["confirmFinalScores"]>) {
  if (snapshot !== finalResult || snapshot.epoch !== initialEpoch || endingStage !== "effects" ||
      shouldHoldEndPresentation()) return;
  endingStage = "unverified";
  finalResultLog(snapshot, "unverified_no_dispatch", readback);
  // No SDK operation can safely designate an unknown winner.
  roundStep("end_unverified_unpause", () => mod.PauseGameModeTime(false));
  roundStep("send_end", () => mixSend(8));
}
function watchFinalProgress() {
  const snapshot = finalResult;
  if (!snapshot || snapshot.epoch !== initialEpoch || endingStage !== "effects") return;
  // A Wait promise that never resumes must not strand a paused local round.
  // This is a bounded global-poll fallback, not a new elapsed-clock witness.
  if (++snapshot.polls >= FINAL_SYNC_MAX_POLLS) abandonFinalResult(snapshot);
}
async function requestEngineEnd(epoch: number) {
  const snapshot = finalResult;
  const current = () => snapshot !== undefined && snapshot === finalResult &&
    snapshot.epoch === epoch && epoch === initialEpoch && endingStage === "effects";
  if (!snapshot || !current() || snapshot.busy) return;
  snapshot.busy = true;
  opening.dispatchReady = undefined;
  let winner: mod.Team | undefined;
  let readback: ReturnType<TeamTickets["confirmFinalScores"]> | undefined;
  try {
    while (snapshot.attempts < FINAL_SYNC_ATTEMPTS && current()) {
      if (shouldHoldEndPresentation()) {
        opening.dispatchReady = { epoch };
        return;
      }
      ++snapshot.attempts;
      readback = tickets.confirmFinalScores(snapshot.left, snapshot.right);
      if (readback.ok) {
        try {
          const candidate = mod.GetTeam(snapshot.winnerId);
          if (candidate != null && teamId(candidate) === snapshot.winnerId) {
            winner = candidate;
            break;
          }
        } catch { /* A failed lookup is not permission to invent a winner. */ }
      }
      if (snapshot.attempts < FINAL_SYNC_ATTEMPTS) await mod.Wait(0.25);
    }
  } catch {
    roundFault("final_sync_wait_failed_" + epoch);
  } finally {
    snapshot.busy = false;
  }
  if (!current()) return;
  if (shouldHoldEndPresentation()) {
    opening.dispatchReady = { epoch };
    return;
  }
  if (winner === undefined || !readback?.ok) {
    abandonFinalResult(snapshot, readback);
    return;
  }
  if (snapshot.winnerId !== 0)
    roundStep("winning", () => mod.SetMusicParam(mod.MusicParams.Core_IsWinning, 1, winner!));
  finalResultLog(snapshot, "verified_dispatch_intent", readback);
  roundStep("send_end", () => mixSend(8));
  // EndGameMode returns void. A synchronous throw cannot prove rejection.
  endingStage = "calling";
  try {
    resultScreenAudit("before_call", false, true);
    mod.EndGameMode(winner);
  } catch {
    if (epoch === initialEpoch && endingStage === "calling") {
      endingStage = "exception";
      roundFault("end_exception_unconfirmed_" + epoch);
    }
    return;
  }
  if (epoch === initialEpoch) resultScreenAudit("call_return");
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
