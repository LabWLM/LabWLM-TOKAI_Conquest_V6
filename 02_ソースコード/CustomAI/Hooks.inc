// @hook uniforms
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), AI_UniformTeamVar), mod.AIVariation.Skin1);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), AI_UniformTeamVar), mod.AIVariation.Skin6);
    },
// @hook names
    () => {
      AddBotNames();
    },
// @hook roundEnd
  roundStep("classes_end", resetClassMix);
  activeReadyAttackLoops = [];
// @hook spawners
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true) {
    for (const id of [901, 902])
      roundStep("spawner_" + id, () => {
        const spawner = mod.GetSpawner(id);
        if (mod.IsValid(spawner)) mod.SetUnspawnDelayInSeconds(spawner, 300);
      });
  }
// @hook evenBefore
  roundStep("periodic_ai", Add_AI);
// @hook evenAfter
  roundStep("periodic_ai", Add_AI);
// @hook oddBefore
  roundStep("periodic_ai", Add_AI);
// @hook oddAfter
  roundStep("periodic_ai", Add_AI);
// @hook defenseTotals
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true) defLogTotals(stage);
// @hook endStats
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true) {
    if (send) mixSend(8);
    return;
  }
  const epoch = initialEpoch;
  try {
    const t = mod.GetMatchTimeElapsed();
    defLogEnd(t);
    const reused = mixLastTick >= 0 && Math.round(t * 10) === mixLastTick;
    if (!reused) mixPoll(t, true);
    else engineerGearSnapshot(t, true);
    console.log(
      "[P3CLASS-END] " +
        JSON.stringify({
          t,
          final: true,
          reused,
          sampleTick: mixLastTick,
          attempt: mixExportAttempts < 8 ? mixExportAttempts + 1 : null
        })
    );
  } catch {}
  if (send && initialEpoch === epoch) mixSend(8);
// @hook classStats
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true) {
    mixLastTick = Math.round(now * 10);
    return;
  }
  const row = () => ({
    h: 0,
    a: 0,
    u: 0,
    c: [0, 0, 0, 0],
    pct: [] as number[],
    unc: 0,
    live: 0,
    same: 0,
    mv: 0
  });
  const r = [row(), row(), row()],
    seen = new Set<number>(),
    next = new Map<number, { life: ScoreLife; x: number; y: number; z: number }>();
  const observedLive = new Set<number>();
  let err = 0,
    raw = -1;
  try {
    const all = mod.GetAllPlayers();
    raw = mod.CountOf(all);
    for (const i of portalIndices(raw))
      try {
        const p = portalValue<mod.Player>(all, i);
        if (!mod.IsPlayerValid(p)) continue;
        const id = mod.GetObjId(p);
        if (!Number.isInteger(id) || id < 0) {
          err++;
          continue;
        }
        if (seen.has(id)) continue;
        const side = initialTeam(p),
          v = r[side === 1 || side === 2 ? side - 1 : 2],
          m = mixSeen.get(id);
        const matched = m && mod.Equals(m.p, p) ? m : undefined;
        const ai = rosterAI(p, id);
        seen.add(id);
        if (ai !== true) {
          if (ai === false) v.h++;
          else v.u++;
          continue;
        }
        v.a++;
        if (matched && matched.slot >= 0) v.c[matched.slot]++;
        else v.unc++;
        const life = playerScores.life(p);
        if (
          !life ||
          life.held ||
          life.death ||
          life.spawnOOB ||
          mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true
        )
          continue;
        if (mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true) continue;
        v.live++;
        observedLive.add(id);
        const pos = mod.GetObjectPosition(p),
          x = mod.XComponentOf(pos),
          y = mod.YComponentOf(pos),
          z = mod.ZComponentOf(pos);
        if (![x, y, z].every(Number.isFinite)) {
          err++;
          continue;
        }
        const old = mixLast.get(id);
        if (old && old.life === life) {
          v.same++;
          if ((old.x - x) ** 2 + (old.y - y) ** 2 + (old.z - z) ** 2 > 1) v.mv++;
        }
        next.set(id, { life, x, y, z });
      } catch {
        err++;
      }
  } catch {
    err++;
  }
  mixLast = next;
  let def: ReturnType<typeof defenseSnapshot> | undefined;
  if (hasDefenseSnapshot())
    try {
      def = defenseSnapshot(now, observedLive);
    } catch {
      err++;
    }
  for (const v of r) {
    const n = v.a - v.unc;
    if (n) v.pct = v.c.map((k) => Math.round((k * 1000) / n) / 10);
  }
  const target = rosterGoal(r[0].h + r[1].h + r[2].h);
  engineerGearSnapshot(Math.round(now * 10) / 10, final);
  try {
    console.log(
      "[P3CLASS] " +
        JSON.stringify({
          t: Math.round(now * 10) / 10,
          raw,
          n: seen.size,
          target,
          delta: seen.size - target,
          r,
          err,
          final,
          def
        })
    );
    mixLastTick = Math.round(now * 10);
  } catch {}
// @hook rayHit
  if (!artReply(eventPlayer, _point) && !slRayReply(eventPlayer, _point)) reviveRayDone(eventPlayer, false);
// @hook rayMiss
  if (!artReply(eventPlayer) && !slRayReply(eventPlayer)) reviveRayDone(eventPlayer, true);
// @hook kill
  OnPlayerEarnedKill_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook assist
  OnPlayerEarnedKillAssist_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook revive
  if (!obsoleteReviver) supportConfirmedRevive(eventPlayer, eventOtherPlayer);
// @hook cancelLoss
    cancelCasualty(revivedLife);
// @hook releaseDefense
  releaseDefense(eventPlayer);
// @hook retireOnDeath
  if (supportPaused(eventPlayer)) supportRetire(eventPlayer, "supporter_death");
  sprintRetire(eventPlayer);
// @hook casualty
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true)
    recordCasualty(eventPlayer, eventOtherPlayer, eventDeathType, life);
// @hook newLife
  supportRetire(eventPlayer, "new_life");
  sprintRetire(eventPlayer);
  releaseDefense(eventPlayer);
// @hook classEvent
  recordClassEvent(eventPlayer);
// @hook reviveKit
  if (mod.GetVariable(EnableCustomAIGlobalVar) === true) rememberReviveKit(eventPlayer);
// @hook tick
      if (mod.GetVariable(EnableCustomAIGlobalVar) === true) {
        defenseTick(now);
        supportTick(now);
        sprintTick(now);
      }
// @hook reset
  roundStep("classes", resetClassMix);
// @hook endSupport
  roundStep("support_end", () => supportReset(boundaryAlreadyFresh));
  supportFaulted = true;
// @hook retire
  retireReviveOnUndeploy(eventPlayer);
// @hook release
  supportRetire(eventPlayer, "undeploy");
  sprintRetire(eventPlayer);
  if (life?.ticketAI) engineerRelease(eventPlayer);
  releaseDefense(eventPlayer, id);
// @hook onPoint
  OnPlayerEnterCapturePoint_AI_Find_New_Objective(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
// @hook spawn
  if (mod.GetVariable(EnableCustomAIGlobalVar) !== true || readyAttackClosed || !mod.IsPlayerValid(eventPlayer))
    return;
  cancelInitial(eventPlayer);
  const eventInfo = { eventPlayer, eventSpawner };
  if (eventSpawner != null) recordClassEvent(eventPlayer, eventSpawner);
  clearFinishedReadyAttackLoop(eventPlayer);
  OnSpawnerSpawned_AI_Scout_Action(eventInfo);
  OnSpawnerSpawned_AI_Ready_For_Attack(modlib.getPlayerCondition(eventPlayer, 18), eventInfo);
// @hook damage
  engineerAuditPlayerHit(eventPlayer, eventOtherPlayer, eventWeaponUnlock);
  let eventNum = 19;
  await OnPlayerDamaged_AI_Target_Shooter(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook exitVehicle
  const eventInfo = { eventPlayer, eventVehicle };
  let eventNum = 20;
  await OnPlayerExitVehicle_AI_Exit_Vehicle(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook enterVehicle
  supportRetire(eventPlayer, "entered_vehicle");
  sprintRetire(eventPlayer);
  releaseDefense(eventPlayer);
  const eventInfo = { eventPlayer, eventVehicle };
  let eventNum = 21;
  await OnPlayerEnterVehicle_AI_Enter_Vehicle(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook running
  sprintStarted(eventPlayer);
// @hook failed
  if (revivePaused(eventPlayer)) return;
  sprintRetire(eventPlayer, true);
  const eventInfo = { eventPlayer };
  let eventNum = 22;
  await OnAIMoveToFailed_AI_Retry_Move(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook succeeded
  if (revivePaused(eventPlayer)) return;
  sprintRetire(eventPlayer, true);
  const eventInfo = { eventPlayer };
  let eventNum = 23;
  await OnAIMoveToSucceeded_AI_Reach_Target(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
// @hook captured
  defenseChanged(eventInfo.eventCapturePoint, true);
// @hook scout
        if (mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)))
          await AI_Scouting(player, { ...eventInfo, captureCurrent });
// @hook lost
  defenseChanged(eventInfo.eventCapturePoint, false);
// @hook initDefense
    roundStep("defense", defenseInitialize);
// @hook engineerLife
  const gearLife =
    mod.GetVariable(EnableCustomAIGlobalVar) === true ? engineerDeployment(eventInfo.eventPlayer) : undefined;
// @hook nightGear
    if (
      mod.GetVariable(EnableCustomAIGlobalVar) === true &&
      mod.And(
        mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))),
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      )
    ) {
      if (mod.IsSoldierClass(eventInfo.eventPlayer, mod.SoldierClass.Assault)) {
        mod.AddEquipment(
          eventInfo.eventPlayer,
          mod.Weapons.AssaultRifle_M433,
          mod.GetVariable(NightWeaponPackageGlobalVar)
        );
      } else if (mod.IsSoldierClass(eventInfo.eventPlayer, mod.SoldierClass.Engineer)) {
        mod.AddEquipment(
          eventInfo.eventPlayer,
          mod.Weapons.Carbine_M4A1,
          mod.GetVariable(NightWeaponPackageGlobalVar)
        );
      } else if (mod.IsSoldierClass(eventInfo.eventPlayer, mod.SoldierClass.Support)) {
        mod.AddEquipment(
          eventInfo.eventPlayer,
          mod.Weapons.LMG_M123K,
          mod.GetVariable(NightWeaponPackageGlobalVar)
        );
      } else {
      }
    }
// @hook engineerGear
    applyEngineerGear(eventInfo.eventPlayer, gearLife);
// @hook botState
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_InActionPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, AI_DefendingPlayerVar), false);
// @hook leave
  supportPlayerGone(eventNumber);
  forgetDefense(eventNumber);
// @hook dropClass
  dropClassMember(eventNumber);
// @hook bleedout
  if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar))) {
    if (mod.IsPlayerValid(eventInfo.eventPlayer)) {
      if (!hasNearbyRescuer(eventInfo.eventPlayer)) {
        await mod.Wait(3);
        if (current()) {
          mod.UndeployPlayer(eventInfo.eventPlayer);
        }
      } else {
        await mod.Wait(14);
        if (current()) {
          let down14: boolean;
          try {
            down14 = mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsManDown);
          } catch (error14) {
            const e14 = error14 as { name?: unknown; code?: unknown; message?: unknown } | null;
            const pnd14 =
              error14 === "PlayerNotDeployed" ||
              e14?.name === "PlayerNotDeployed" ||
              e14?.code === "PlayerNotDeployed" ||
              e14?.message === "PlayerNotDeployed";
            if (!pnd14) roundFault("down_state_unavailable");
            return;
          }
          if (down14) {
            mod.UndeployPlayer(eventInfo.eventPlayer);
          }
        }
      }
    }
  }
// @hook scoreMode
    const customAI = mod.GetVariable(mod.ObjectVariable(Player, CustomAIPlayerVar));
    if (customAI === undefined || customAI === null || !customAI) {
// @hook botScore
    } else {
      const botId = mod.GetVariable(mod.ObjectVariable(Player, botIDPlayerVar));
      if (typeof botId === "number" && Number.isInteger(botId) && botId >= 0) {
        this.recordBotCounters(Player, botId);
        const stats = mod.GetVariable(botStatsGlobalVar);
        mod.SetScoreboardPlayerValues(
          Player,
          numberOrZero(valueInArrayIfPresent(stats, botId + 1)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 2)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 3)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 4)),
          numberOrZero(valueInArrayIfPresent(stats, botId + 5))
        );
      } else {
        mod.SetScoreboardPlayerValues(
          Player,
          this.counter(Player, ScorePlayerVar),
          this.counter(Player, PlayerKillsPlayerVar),
          this.counter(Player, PlayerDeathsPlayerVar),
          this.counter(Player, KillAssistsPlayerVar),
          this.counter(Player, CapturesPlayerVar)
        );
      }
    }
// @hook botCounters
  recordBotCounters(player: mod.Player, id: number) {
    if (!Number.isInteger(id) || id < 0) return;
    let stats = mod.GetVariable(botStatsGlobalVar);
    if (stats === undefined || stats === null || !mod.IsType(stats, mod.Types.Array)) {
      stats = mod.EmptyArray();
      mod.SetVariable(botStatsGlobalVar, stats);
    }
    const counters = [
      ScorePlayerVar,
      PlayerKillsPlayerVar,
      PlayerDeathsPlayerVar,
      KillAssistsPlayerVar,
      CapturesPlayerVar,
      RevivesPlayerVar
    ];
    for (const [offset, counter] of counters.entries()) {
      const index = id + offset + 1;
      const prior = numberOrZero(valueInArrayIfPresent(stats, index));
      const current = this.counter(player, counter);
      mod.SetVariableAtIndex(botStatsGlobalVar, index, prior + current);
    }
    mod.SetVariable(mod.ObjectVariable(player, ScorePlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, PlayerKillsPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, PlayerDeathsPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, KillAssistsPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, CapturesPlayerVar), 0);
    mod.SetVariable(mod.ObjectVariable(player, RevivesPlayerVar), 0);
  }
// @hook roster
const P3_AI_CAP = 40;
const P3_ROSTER_TARGET = 64;
function rosterGoal(humans: number) {
  return Math.min(P3_ROSTER_TARGET, humans + P3_AI_CAP);
}
function rosterAI(p: mod.Player, id: number): boolean | undefined {
  const m = mixSeen.get(id);
  if (m?.ai && mod.Equals(m.p, p)) return true;
  if (mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) === true) return true;
  if (m?.ai === false && mod.Equals(m.p, p) && !hasCustomSpawn(id)) return false;
  return undefined;
}
// @hook ticketOwner
    (!life.ticketAI || mod.GetVariable(mod.ObjectVariable(eventPlayer, CustomAIPlayerVar)) !== true) &&
