async function OnPlayerDeployed_Add_Equipment_Action(eventInfo: any) {
  const epoch = initialEpoch,
    deployed = playerScores.life(eventInfo.eventPlayer);
  // @ai engineerLife
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventInfo.eventPlayer);
  if (mod.GreaterThan(mod.GetVariable(ColourFilterGlobalVar), 0)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.WhiteBalance, true);
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, true);
  }
  if (mod.GetVariable(EnableFogGlobalVar)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.Fog, true);
  }
  if (mod.GetVariable(GivePlayersNVGGlobalVar)) {
    mod.AddEquipment(eventInfo.eventPlayer, mod.Gadgets.Mask_NVG);
  } else if (mod.GetVariable(GivePlayersGasMaskGlobalVar)) {
    mod.AddEquipment(eventInfo.eventPlayer, mod.Gadgets.Mask_Gas);
  } else {
  }
  if (mod.GetVariable(NightModeGlobalVar)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.Night, true);
    if (
      mod.And(
        mod.GetVariable(CustomNVGGlobalVar),
        mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar)))
      )
    ) {
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, true);
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ToneMap, true);
    } else if (
      mod.And(
        mod.GetVariable(CustomNVGGlobalVar),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))
      )
    ) {
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, false);
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ToneMap, false);
    } else {
    }
    // @ai nightGear
  }
  await mod.Wait(0.5);
  const current = () =>
    epoch === initialEpoch && !roundFinishing && deployed !== undefined &&
    playerScores.life(eventInfo.eventPlayer) === deployed && !deployed.death && !deployed.held;
  if (!current()) return;
  const apply = () => {
    if (!current()) return;
    // @ai engineerGear
    if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
      mod.SetSoldierEffect(eventInfo.eventPlayer, mod.SoldierEffects.ShadowSilhouette, true);
      mod.SetSoldierEffect(eventInfo.eventPlayer, mod.SoldierEffects.NecromorphEffects, true);
      mod.RemoveEquipment(eventInfo.eventPlayer, mod.InventorySlots.PrimaryWeapon);
      mod.RemoveEquipment(eventInfo.eventPlayer, mod.InventorySlots.SecondaryWeapon);
      mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer, 1.5);
      mod.SetPlayerMaxHealth(eventInfo.eventPlayer, 250);
      mod.ForceSwitchInventory(eventInfo.eventPlayer, mod.InventorySlots.MeleeWeapon);
    } else {
      mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer, 1);
      mod.SetPlayerMaxHealth(eventInfo.eventPlayer, 100);
    }
  };
  if (!deferBoundaryLifecycle(apply)) apply();
}
async function OnPlayerDeployed_Add_Equipment(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDeployed_Add_Equipment_Action(eventInfo);
}
function WeaponPackage() {
  mod.SetVariable(NightWeaponPackageGlobalVar, mod.CreateNewWeaponPackage());
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Bottom_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Left_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Right_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
}
