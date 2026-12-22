// Keep a cursor for each ordered group. Only the throwing step can be retried.
function newOpening() {
  return {
    phase: "globals" as
      | "globals"
      | "scores"
      | "shuffle"
      | "environment"
      | "activate"
      | "live"
      | "blocked"
      | "closed",
    globals: 0,
    scores: 0,
    retries: 0,
    pending: false,
    busy: false,
    wake: 0,
    stage: "globals",
    // Values belong to this state/epoch. Undefined means no trustworthy observation, never zero.
    closedAt: undefined as number | undefined,
    closedRemaining: undefined as number | undefined,
    liveClockSampleAt: undefined as number | undefined,
    liveClockFault: false,
    resetFirst: undefined as number | undefined,
    resetFirstRemaining: undefined as number | undefined,
    resetLast: undefined as number | undefined,
    resetConfirmed: false,
    resetCountdownPolls: 0,
    boundaryWaits: 0,
    deferredStart: false,
    startGraceAt: undefined as number | undefined,
    startGraceTicks: 0,
    guardUntaggedEnd: false,
    pendingEngineEnd: false,
    liveStartSeen: false,
    deferredLifecycle: [] as (() => void)[],
    lifecycleOverflow: false,
    dispatchReady: undefined as { epoch: number; winner: mod.Team } | undefined,
    requested: false
  };
}
let opening = newOpening();
function OngoingGlobal_Initialise_Action() {
  if (opening.phase !== "globals") return;
  const steps: (() => void)[] = [
    () => {
      mod.SetVariable(GameOngoingGlobalVar, false);
    },
    () => {
      mod.SetVariable(EnableCustomAIGlobalVar, false);
    },
    () => {
      mod.SetVariable(MaxCustomAIGlobalVar, P3_ROSTER_TARGET);
    },
    () => {
      mod.SetVariable(AIDifficultyGlobalVar, 2);
    },
    () => {
      mod.SetVariable(AIVehicleSpawnChanceGlobalVar, 50);
    },
    () => {
      mod.SetVariable(EnableTeamSwitchingGlobalVar, true);
    },
    () => {
      mod.SetVariable(TimeLimitGlobalVar, 2700);
    },
    () => {
      mod.SetVariable(StartingScoreGlobalVar, 1500);
    },
    () => {
      mod.SetVariable(LowTicketMusicGlobalVar, 100);
    },
    () => {
      mod.SetVariable(PlayerDeathsBleedGlobalVar, true);
    },
    () => {
      mod.SetVariable(FlagCaptureTimeGlobalVar, 18);
    },
    () => {
      mod.SetVariable(FlagNeutralTimeGlobalVar, 24);
    },
    () => {
      mod.SetVariable(EnableVOGlobalVar, true);
    },
    () => {
      mod.SetVariable(WeatherFXGlobalVar, 100);
    },
    () => {
      mod.SetVariable(EnableFogGlobalVar, 0);
    },
    () => {
      mod.SetVariable(EnableSnowGlobalVar, 0);
    },
    () => {
      mod.SetVariable(ColourFilterGlobalVar, 0);
    },
    () => {
      mod.SetVariable(EnableHeaderUIGlobalVar, true);
    },
    () => {
      mod.SetVariable(EnableTimerUIGlobalVar, true);
    },
    () => {
      mod.SetVariable(NightModeGlobalVar, 0);
    },
    () => {
      mod.SetVariable(CustomNVGGlobalVar, false);
    },
    () => {
      mod.SetVariable(GivePlayersNVGGlobalVar, false);
    },
    () => {
      mod.SetVariable(GivePlayersGasMaskGlobalVar, false);
    },
    () => {
      mod.SetVariable(ConquestAssaultGlobalVar, false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), CQAssaultTicketsTeamVar), 1500);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), CQAssaultTicketsTeamVar), 1200);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), NecromorphsTeamVar), false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), NecromorphsTeamVar), false);
    },
    // @ai uniforms
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), OtherTeamTeamVar), mod.GetTeam(2));
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), OtherTeamTeamVar), mod.GetTeam(1));
    },
    () => {
      mod.SetVariable(ScorePositionLeftGlobalVar, mod.CreateVector(-315, 45, 0));
    },
    () => {
      mod.SetVariable(ScorePositionRightGlobalVar, mod.CreateVector(315, 45, 0));
    },
    () => {
      mod.SetVariable(FriendlyTextColourGlobalVar, mod.CreateVector(0, 0.8, 1));
    },
    () => {
      mod.SetVariable(FriendlyBGColourGlobalVar, mod.CreateVector(0, 0.3, 0.5));
    },
    () => {
      mod.SetVariable(EnemyTextColourGlobalVar, mod.CreateVector(1, 0.2, 0.2));
    },
    () => {
      mod.SetVariable(EnemyBGColourGlobalVar, mod.CreateVector(0.6, 0.1, 0.1));
    },
    () => {
      fxOwner = undefined;
    },
    () => {
      mod.SetVariable(FX_ResetingGlobalVar, false);
    },
    () => {
      for (const id of oobUi.keys()) dropOobUi(id);
    },
    () => {
      mod.SetVariable(tempGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.SetVariable(botStatsGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.SetVariable(FXGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.EnableAllPlayerDeploy(false);
    },
    () => {
      ObjectiveLetters();
    },
    // @ai names
    () => {
      FlagCalls();
    },
    () => {
      WeaponPackage();
    },
    () => mod.SetVariable(EnableSnowGlobalVar, weatherDraw(mod.GetVariable(EnableSnowGlobalVar))),
    () => mod.SetVariable(NightModeGlobalVar, weatherDraw(mod.GetVariable(NightModeGlobalVar))),
    () => mod.SetVariable(WeatherFXGlobalVar, weatherDraw(mod.GetVariable(WeatherFXGlobalVar))),
    () => mod.SetVariable(EnableFogGlobalVar, weatherDraw(mod.GetVariable(EnableFogGlobalVar)))
  ];
  while (opening.globals < steps.length) {
    opening.stage = "globals_" + opening.globals;
    steps[opening.globals]();
    ++opening.globals;
  }
  opening.phase = "scores";
}
function OngoingGlobal_Initialise(conditionState: any) {
  conditionState.update(true);
  const state = opening;
  if (state.busy || roundFinishing || state.phase === "live" || state.phase === "blocked") return;
  if (state.pending) {
    const now = teamTime();
    if (!Number.isFinite(now) || now < state.wake) return;
    state.pending = false;
  }
  if (state.phase === "globals" || state.requested) void OnGameModeStarted_Mode_Setup_Action();
}
// A failed presentation or diagnostic call must not abort the round.
let roundFinishing = false;
function roundFault(stage: string) {
  try {
    console.log("[R22] " + stage);
  } catch {}
}
function roundStep(stage: string, action: () => void) {
  try {
    action();
  } catch {
    roundFault(stage);
  }
}
