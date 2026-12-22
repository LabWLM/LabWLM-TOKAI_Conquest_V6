function TeamUI(String: string, Team: any) {
  mod.AddUIText(
    mod.Concat(String, "left"),
    mod.GetVariable(ScorePositionLeftGlobalVar),
    mod.CreateVector(200, 70, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    false,
    0,
    mod.GetVariable(FriendlyBGColourGlobalVar),
    0.4,
    mod.UIBgFill.Solid,
    mod.Message("{}", mod.GetVariable(mod.ObjectVariable(Team, TeamScoreTeamVar))),
    64,
    mod.GetVariable(FriendlyTextColourGlobalVar),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI,
    Team
  );
  mod.AddUIText(
    mod.Concat(String, "right"),
    mod.GetVariable(ScorePositionRightGlobalVar),
    mod.CreateVector(200, 70, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    false,
    0,
    mod.GetVariable(EnemyBGColourGlobalVar),
    0.4,
    mod.UIBgFill.Solid,
    mod.Message(
      "{}",
      mod.GetVariable(
        mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team, OtherTeamTeamVar)), TeamScoreTeamVar)
      )
    ),
    64,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI,
    Team
  );
  mod.AddUIText(
    mod.Concat(String, "result"),
    mod.CreateVector(0, 200, 0),
    mod.CreateVector(10000, 0, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    true,
    0,
    mod.CreateVector(0.5, 0.5, 0.5),
    0.4,
    mod.UIBgFill.Solid,
    mod.Message(""),
    64,
    mod.CreateVector(1, 1, 1),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI,
    Team
  );
  if (
    mod.GreaterThan(
      mod.GetVariable(mod.ObjectVariable(Team, TeamScoreTeamVar)),
      mod.GetVariable(
        mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team, OtherTeamTeamVar)), TeamScoreTeamVar)
      )
    )
  ) {
    mod.SetUIWidgetBgColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(FriendlyBGColourGlobalVar)
    );
    mod.SetUITextColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(FriendlyTextColourGlobalVar)
    );
    mod.SetVariable(mod.ObjectVariable(Team, EndingTextTeamVar), "VICTORY");
  } else if (
    mod.GreaterThan(
      mod.GetVariable(
        mod.ObjectVariable(mod.GetVariable(mod.ObjectVariable(Team, OtherTeamTeamVar)), TeamScoreTeamVar)
      ),
      mod.GetVariable(mod.ObjectVariable(Team, TeamScoreTeamVar))
    )
  ) {
    mod.SetUIWidgetBgColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(EnemyBGColourGlobalVar)
    );
    mod.SetUITextColor(
      mod.FindUIWidgetWithName(mod.Concat(String, "result")),
      mod.GetVariable(EnemyTextColourGlobalVar)
    );
    mod.SetVariable(mod.ObjectVariable(Team, EndingTextTeamVar), "DEFEAT");
  } else {
    mod.SetVariable(mod.ObjectVariable(Team, EndingTextTeamVar), "DRAW");
  }
}
async function Ending_UI() {
  const epoch = initialEpoch;
  mod.SetVariable(ScorePositionLeftGlobalVar, mod.CreateVector(-300, 385, 0));
  mod.SetVariable(ScorePositionRightGlobalVar, mod.CreateVector(300, 385, 0));
  mod.SetUIWidgetSize(mod.FindUIWidgetWithName("Timer"), mod.CreateVector(190, 60, 0));
  mod.SetUITextSize(mod.FindUIWidgetWithName("Timer"), 48);
  mod.SetUIWidgetPosition(mod.FindUIWidgetWithName("Timer"), mod.CreateVector(0, 390, 0));
  mod.SetUIWidgetBgColor(mod.FindUIWidgetWithName("container2"), mod.CreateVector(0, 0, 0));
  mod.SetUIWidgetBgAlpha(mod.FindUIWidgetWithName("container2"), 0.5);
  mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"), mod.UIBgFill.Solid);
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("container"), true);
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("Timer"), true);
  TeamUI("T1", mod.GetTeam(1));
  TeamUI("T2", mod.GetTeam(2));
  for (let iteratorVar = 0; iteratorVar < 80; iteratorVar += 5) {
    mod.SetUIWidgetSize(mod.FindUIWidgetWithName("T1result"), mod.CreateVector(10000, iteratorVar, 0));
    mod.SetUIWidgetSize(mod.FindUIWidgetWithName("T2result"), mod.CreateVector(10000, iteratorVar, 0));
    await mod.Wait(0.033);
    if (epoch !== initialEpoch || endingStage === "observed" || shouldHoldEndPresentation()) return;
  }
  TeamUIEnable("T1", mod.GetTeam(1));
  TeamUIEnable("T2", mod.GetTeam(2));
}
function TeamUIEnable(String: string, Team: any) {
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName(mod.Concat(String, "left")), true);
  mod.SetUIWidgetVisible(mod.FindUIWidgetWithName(mod.Concat(String, "right")), true);
  mod.SetUITextLabel(
    mod.FindUIWidgetWithName(mod.Concat(String, "result")),
    mod.Message(mod.GetVariable(mod.ObjectVariable(Team, EndingTextTeamVar)))
  );
}
