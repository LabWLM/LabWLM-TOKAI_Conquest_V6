async function waitUntil(timeoutSeconds: number, predicate: () => boolean): Promise<void> {
  const pollSeconds = 0.05;
  let elapsed = 0;
  while (elapsed < timeoutSeconds) {
    if (predicate()) return;
    const step = Math.min(pollSeconds, timeoutSeconds - elapsed);
    await mod.Wait(step);
    elapsed += step;
  }
}
async function OutOfBounds(eventInfo: any) {
  const p = eventInfo.eventPlayer,
    life = playerScores.life(p);
  if (
    !life ||
    life.death ||
    life.held ||
    life.oob ||
    mod.GetVariable(mod.ObjectVariable(p, IgnoreOOBPlayerVar)) ||
    mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true
  )
    return;
  const key = mod.ObjectVariable(p, OutOfBoundsPlayerVar);
  const token = (life.oob = {});
  const current = () =>
    life.oob === token &&
    !life.death &&
    !life.held &&
    playerScores.life(p) === life &&
    mod.GetVariable(key) === true;
  try {
    mod.SetVariable(key, true);
    mod.SkipManDown(p, true);
    const human = initialHuman(p) === true;
    if (human) ensureOobUi(p);
    for (let remaining = 10; remaining > 0; --remaining) {
      if (!current()) return;
      mod.SetVariable(mod.ObjectVariable(p, CaptureTickPlayerVar), remaining);
      if (human) {
        roundStep("oob_ui", () => {
          if (!hasOobUi(p)) return;
          if (remaining === 10) PlayerOOBToggleIUI(true, eventInfo);
          mod.SetUITextLabel(
            mod.GetVariable(mod.ObjectVariable(p, OOBCounterPlayerVar)),
            mod.Message("{}", remaining)
          );
        });
        roundStep("oob_sound", () => mod.PlaySound(mod.GetVariable(OOBSoundGlobalVar), 0.7, p));
      }
      await waitUntil(1, () => !current());
    }
    if (current() && mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === true) mod.DealDamage(p, 10000, p);
  } finally {
    if (life.oob === token && playerScores.life(p) === life) DisableOutOfBounds(eventInfo);
  }
}
function DisableOutOfBounds(eventInfo: any) {
  const p = eventInfo.eventPlayer,
    life = playerScores.life(p);
  if (life) life.oob = undefined;
  const key = mod.ObjectVariable(p, OutOfBoundsPlayerVar);
  if (!mod.GetVariable(key)) return;
  mod.SetVariable(key, false);
  mod.SetVariable(mod.ObjectVariable(p, CaptureTickPlayerVar), -1);
  roundStep("oob_hide", () => {
    if (hasOobUi(p)) PlayerOOBToggleIUI(false, eventInfo);
  });
  mod.SkipManDown(p, false);
}
async function OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo: any) {
  const life = playerScores.life(eventInfo.eventPlayer);
  if (!life) return;
  const id = mod.GetObjId(eventInfo.eventPlayer),
    epoch = initialEpoch;
  const current = () =>
    epoch === initialEpoch && playerScores.life(eventInfo.eventPlayer) === life && !life.held && !life.death;
  await mod.Wait(0.1);
  if (current()) {
    if (
      mod.Or(
        mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar)),
        mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar))
      )
    ) {
      await mod.Wait(0.6);
      if (!current()) return;
      const release = async () => {
        if (!current()) return;
        mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), true);
        mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
        life.spawnOOB = true;
        try {
          mod.UndeployPlayer(eventInfo.eventPlayer);
        } catch {
          if (current()) {
            life.spawnOOB = false;
            roundStep("oob_rollback", () =>
              mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false)
            );
          }
          roundFault("spawn_oob_undeploy");
          return;
        }
        miniNote(eventInfo.eventPlayer, "s101");
        await mod.Wait(2);
        if (epoch !== initialEpoch) return;
        const clear = () => {
          if (epoch !== initialEpoch) return;
          life.spawnOOB = false;
          if (
            !mod.IsPlayerValid(eventInfo.eventPlayer) ||
            (playerScores.hasLife(id) && playerScores.lifeById(id) !== life)
          )
            return;
          mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
        };
        if (!deferBoundaryLifecycle(clear)) clear();
      };
      if (!deferBoundaryLifecycle(() => {
        void release().catch(() => roundFault("oob_deploy_replay"));
      })) await release();
    }
  }
}
async function OnPlayerDeployed_Undeploy_Is_OOB(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo);
}
