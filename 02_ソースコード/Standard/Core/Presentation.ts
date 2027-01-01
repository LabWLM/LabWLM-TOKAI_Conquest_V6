// K8-43: FactionTeamVar only labels the scoreboard. Unknown is not PAX.
function refreshScoreboardFactions() {
  for (const side of [1,2]) {
    try {
      const team = mod.GetTeam(side);
      if (team == null || mod.GetObjId(team) !== side) continue;
      const nato = mod.IsFaction(team,mod.Factions.NATO);
      const pax = mod.IsFaction(team,mod.Factions.PaxArmata);
      const label = nato === true && pax === false ? "NATO" : pax === true && nato === false ? "PAX" : "T"+side;
      const key = mod.ObjectVariable(team,FactionTeamVar);
      if (mod.GetVariable(key) !== label) mod.SetVariable(key,label);
    } catch {} // No change to scores, winner, or lifecycle.
  }
}
function startPresentation() {
  roundStep("diagnostics", () => tickets.b20Begin());
  roundStep("ticker", () => {
    mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
  });
  roundStep("air", () => {
    mod.SetVehicleCategoryAllowedInSurroundingArea(mod.VehicleCategories.Air_All, true);
  });
  roundStep("faction", refreshScoreboardFactions);
  roundStep("main_ui", () => {
    MainUI_ScoreandTime();
  });
  roundStep("scoreboard", () => {
    Scoreboard();
  });
  roundStep("snow", () => {
    if (mod.GetVariable(EnableSnowGlobalVar)) {
      mod.SetVariable(
        SnowGlobalVar,
        mod.SpawnObject(
          mod.RuntimeSpawn_Common.EnvironmentDecalVolume_Winter_Event,
          mod.GetObjectPosition(mod.GetCapturePoint(200)),
          mod.CreateVector(0, 0, 0),
          mod.CreateVector(10000, 10000, 10000)
        )
      );
    }
  });
  roundStep("container", () => {
    mod.AddUIContainer(
      "container2",
      mod.CreateVector(0, 0, 0),
      mod.CreateVector(20000, 20000, 0),
      mod.UIAnchor.TopCenter
    );
    mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"), mod.UIBgFill.None);
  });
  roundStep("colour", () => {
    if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 1)) {
      ColourGrading(0.9, mod.CreateVector(0.8, 1, 1), 4500);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 2)) {
      ColourGrading(0.9, mod.CreateVector(0.9, 1, 0.8), 10000);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 3)) {
      ColourGrading(0.6, mod.CreateVector(0.8, 1, 1), 4500);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 4)) {
      ColourGrading(1.2, mod.CreateVector(1, 1, 0.9), 6000);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 5)) {
      ColourGrading(0.85, mod.CreateVector(1, 1, 1), 6000);
    } else {
    }
  });
  roundStep("fog", () => {
    if (mod.GetVariable(EnableFogGlobalVar)) {
      FogSetup(40, 350, 150, 5);
    }
  });
  roundStep("nvg", () => {
    if (mod.And(mod.GetVariable(NightModeGlobalVar), mod.GetVariable(CustomNVGGlobalVar))) {
      CustomNVG();
    }
  });
  pressure.prepare();
  roundStep("gauge", () => {
    showRoundGauges();
  });
  roundStep("version", () => {
    Version();
  });
  roundStep("audio_1", () => {
    mod.SetVariable(
      VO1GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_2", () => {
    mod.SetVariable(
      VO2GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_3", () => {
    mod.SetVariable(
      VO3GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_4", () => {
    mod.SetVariable(
      VO4GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_5", () => {
    mod.SetVariable(
      VO5GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_6", () => {
    mod.SetVariable(
      VO6GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_7", () => {
    mod.SetVariable(
      CapturedSoundGlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_CaptureObjectives_OnCapturedByFriendly_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_8", () => {
    mod.SetVariable(
      OOBSoundGlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_OutOfBounds_Countdown_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("load_music", () => {
    mod.LoadMusic(mod.MusicPackages.Core);
  });
}
async function finishPresentation(openingEpoch: number) {
  roundStep("gauges", () => {
    updateRoundGauges(mod.GetMatchTimeElapsed());
  });
  if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
    await mod.Wait(5);
    if (openingEpoch !== initialEpoch || roundFinishing) return;
    roundStep("header", () => mod.SetAllObjectivesUIEnabled(true));
  }
  roundStep("fog_late", () => {
    if (mod.GetVariable(EnableFogGlobalVar)) {
      FogSetup(40, 350, 150, 5);
    }
  });
}
// A delayed wake and the global watchdog race for the same pending retry.
// The state object and epoch fence every continuation from a previous round.
function NearEndMusic() {
  const newState = mod.And(
    mod.Or(
      mod.LessThanEqualTo(mod.GetMatchTimeRemaining(), 60),
      mod.GreaterThan(mod.GetVariable(EndMusicIntensityGlobalVar), 0)
    ),
    mod.GreaterThan(mod.GetMatchTimeRemaining(), 5)
  );
  if (!newState) return;
  if (
    mod.GreaterThan(
      mod.Multiply(mod.Divide(60, mod.GetMatchTimeRemaining()), 4),
      mod.GetVariable(EndMusicIntensityGlobalVar)
    )
  ) {
    mod.SetMusicParam(
      mod.MusicParams.Core_Urgency,
      mod.Subtract(4, mod.Multiply(mod.Divide(mod.GetMatchTimeRemaining(), 60), 4))
    );
  } else {
    mod.SetMusicParam(
      mod.MusicParams.Core_Urgency,
      mod.Subtract(4, mod.GetVariable(EndMusicIntensityGlobalVar))
    );
  }
}

