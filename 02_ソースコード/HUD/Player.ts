function Version() {
  mod.AddUIText(
    "ver",
    mod.CreateVector(10, 2, 0),
    mod.CreateVector(300, 30, 0),
    mod.UIAnchor.BottomLeft,
    mod.GetUIRoot(),
    true,
    0,
    mod.CreateVector(0, 0, 0),
    1,
    mod.UIBgFill.None,
    mod.Message("ViperStudiosAndy | andy6170 | Conquest Template V16.1"),
    12,
    mod.CreateVector(1, 1, 1),
    0.5,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI
  );
}
const oobUi = new Map<number, mod.Player>();
function dropOobUi(id: number) {
  if (!oobUi.delete(id)) return;
  const name = "R22OOB_" + id;
  roundStep("oob_delete", () => {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(mod.FindUIWidgetWithName(name));
  });
}
function hasOobUi(p: mod.Player) {
  if (!mod.IsPlayerValid(p)) return false;
  const id = mod.GetObjId(p),
    owner = oobUi.get(id);
  return owner !== undefined && mod.Equals(owner, p) && mod.HasUIWidgetWithName("R22OOB_" + id);
}
function ensureOobUi(p: mod.Player) {
  roundStep("oob_create", () => {
    if (initialHuman(p) !== true || hasOobUi(p)) return;
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0) return;
    dropOobUi(id);
    const name = "R22OOB_" + id;
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(mod.FindUIWidgetWithName(name));
    mod.SetVariable(mod.ObjectVariable(p, UniqueIDPlayerVar), name);
    PlayerUISetup({ eventPlayer: p });
    oobUi.set(id, p);
  });
}
function PlayerUISetup(eventInfo: any) {
  mod.AddUIContainer(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)),
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(10000, 10000, 0),
    mod.UIAnchor.TopCenter,
    eventInfo.eventPlayer
  );
  mod.SetUIWidgetBgFill(
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    mod.UIBgFill.None
  );
  mod.SetUIWidgetDepth(
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    mod.UIDepth.AboveGameUI
  );

  mod.AddUIText(
    "OOBBackground",
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(10000, 10000, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.CreateVector(0, 0, 0),
    0.9,
    mod.UIBgFill.Blur,
    mod.Message(""),
    24,
    mod.CreateVector(0, 0, 0),
    1,
    mod.UIAnchor.Center,
    eventInfo.eventPlayer
  );
  mod.AddUIText(
    "OOBText",
    mod.CreateVector(0, 470, 0),
    mod.CreateVector(450, 150, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.GetVariable(EnemyBGColourGlobalVar),
    0.8,
    mod.UIBgFill.Blur,
    mod.Message("RETURN TO COMBAT"),
    56,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.TopCenter,
    eventInfo.eventPlayer
  );
  mod.AddUIText(
    "OOBCounter",
    mod.CreateVector(0, 470, 0),
    mod.CreateVector(450, 150, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.CreateVector(0, 0, 0),
    0,
    mod.UIBgFill.None,
    mod.Message("{}", mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar))),
    72,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.BottomCenter,
    eventInfo.eventPlayer
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBBackgroundPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBBackground",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBTextPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBText",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBCounterPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBCounter",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
}
function PlayerOOBToggleIUI(Enable: boolean, eventInfo: any) {
  mod.SetUIWidgetVisible(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBBackgroundPlayerVar)),
    Enable
  );
  mod.SetUIWidgetVisible(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBTextPlayerVar)), Enable);
  mod.SetUIWidgetVisible(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBCounterPlayerVar)),
    Enable
  );
}
