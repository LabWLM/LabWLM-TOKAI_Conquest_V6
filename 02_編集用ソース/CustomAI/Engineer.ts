type EngineerBags = {
  primary: mod.Weapons[];
  secondary: mod.Weapons[];
  launcher: mod.Gadgets[];
  groundLauncher: mod.Gadgets[];
  extra: mod.Gadgets[];
  throwable: mod.Gadgets[];
};
function engineerEmptyBags(): EngineerBags {
  return { primary: [], secondary: [], launcher: [], groundLauncher: [], extra: [], throwable: [] };
}
let engineerTeamOne: EngineerBags = engineerEmptyBags();
let engineerTeamTwo: EngineerBags = engineerEmptyBags();
function engineerShuffle(items: (mod.Weapons | mod.Gadgets)[]): boolean {
  for (let i = items.length - 1; i > 0; i--) {
    const r = Math.random();
    if (!Number.isFinite(r) || r < 0 || r >= 1) return false;
    const j = Math.floor(r * (i + 1));
    const held = items[i];
    items[i] = items[j];
    items[j] = held;
  }
  return true;
}
function engineerFillBags(b: EngineerBags, air: boolean): boolean {
  if (b.primary.length === 0) {
    const a = [
      mod.Weapons.SMG_CZ3A1,
      mod.Weapons.SMG_KV9,
      mod.Weapons.SMG_PP_19,
      mod.Weapons.SMG_PW5A3,
      mod.Weapons.SMG_PW7A2,
      mod.Weapons.SMG_SCW_10,
      mod.Weapons.SMG_SGX,
      mod.Weapons.SMG_SL9,
      mod.Weapons.SMG_UMG_40,
      mod.Weapons.SMG_USG_90
    ];
    if (!engineerShuffle(a)) return false;
    b.primary = a;
  }
  if (b.secondary.length === 0) {
    const a = [
      mod.Weapons.Sidearm_ES_57,
      mod.Weapons.Sidearm_GGH_22,
      mod.Weapons.Sidearm_M357_Trait,
      mod.Weapons.Sidearm_M44,
      mod.Weapons.Sidearm_M45A1,
      mod.Weapons.Sidearm_P18,
      mod.Weapons.Sidearm_VZ_61
    ];
    if (!engineerShuffle(a)) return false;
    b.secondary = a;
  }
  if (air && b.launcher.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 15; i++) a.push(mod.Gadgets.Launcher_Auto_Guided);
    for (let i = 0; i < 15; i++) a.push(mod.Gadgets.Launcher_Unguided_Rocket);
    for (let i = 0; i < 9; i++) a.push(mod.Gadgets.Launcher_Long_Range);
    for (let i = 0; i < 9; i++) a.push(mod.Gadgets.Launcher_IGLA);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Launcher_Aim_Guided);
    if (!engineerShuffle(a)) return false;
    b.launcher = a;
  }
  if (!air && b.groundLauncher.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 24; i++) a.push(mod.Gadgets.Launcher_Auto_Guided);
    for (let i = 0; i < 24; i++) a.push(mod.Gadgets.Launcher_Unguided_Rocket);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Launcher_Aim_Guided);
    if (!engineerShuffle(a)) return false;
    b.groundLauncher = a;
  }
  if (b.extra.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 6; i++) a.push(mod.Gadgets.Misc_Acoustic_Sensor_AV_Mine);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Deployable_Vehicle_Supply_Crate);
    for (let i = 0; i < 2; i++) a.push(mod.Gadgets.Deployable_EOD_Bot);
    if (!engineerShuffle(a)) return false;
    b.extra = a;
  }
  if (b.throwable.length === 0) {
    const a: mod.Gadgets[] = [];
    for (let i = 0; i < 5; i++) a.push(mod.Gadgets.Throwable_Fragmentation_Grenade);
    for (let i = 0; i < 5; i++) a.push(mod.Gadgets.Throwable_Anti_Vehicle_Grenade);
    if (!engineerShuffle(a)) return false;
    b.throwable = a;
  }
  return true;
}
type EngineerGearLife = {
  player: mod.Player;
  epoch: number;
  attempted: boolean;
  hitKit?: { side: number; primary?: mod.Weapons; secondary?: mod.Weapons; launcher?: mod.Gadgets };
};
let engineerHitRows = 0;
let engineerHitSeen: Record<string, boolean> = {};
function engineerAuditPlayerHit(victim: mod.Player, attacker: mod.Player, weapon: mod.WeaponUnlock) {
  if (engineerHitRows >= 36 || readyAttackClosed) return;
  try {
    if (!mod.IsPlayerValid(attacker) || !mod.IsPlayerValid(victim) || mod.Equals(victim, attacker)) return;
    const life = engineerGearLives.get(mod.GetObjId(attacker));
    const kit = life?.hitKit;
    if (!life || !kit || life.epoch !== initialEpoch || !mod.Equals(life.player, attacker)) return;
    let field = "",
      label = "";
    if (kit.primary !== undefined && mod.EventWeaponCompare(weapon, kit.primary) === true) {
      field = "primary";
      label = engineerGearLabel(field, kit.primary);
    } else if (kit.secondary !== undefined && mod.EventWeaponCompare(weapon, kit.secondary) === true) {
      field = "secondary";
      label = engineerGearLabel(field, kit.secondary);
    } else if (kit.launcher !== undefined && mod.EventWeaponCompare(weapon, kit.launcher) === true) {
      field = "launcher";
      label = engineerGearLabel(field, kit.launcher);
    }
    if (field === "" || label === "unknown_label") return;
    const key = kit.side + ":" + field + ":" + label;
    if (engineerHitSeen[key]) return;
    console.log(
      "[P3ENG-HIT] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), side: kit.side, field, label })
    );
    engineerHitSeen[key] = true;
    ++engineerHitRows;
  } catch {}
}
const engineerGearLives = new Map<number, EngineerGearLife>();
let engineerGearLogs = 0,
  engineerGearSnapshots = 0,
  engineerGearLastSnapshot = 0;
const engineerGearFields = ["primary", "secondary", "launcher", "secondGadget", "throwable", "repair"];
type EngineerGearCount = { draws: number; yes: number; no: number; unknown: number };
function engineerGearTally() {
  return {
    outcomes: {} as Record<string, number>,
    items: [{}, {}, {}, {}, {}, {}] as Record<string, EngineerGearCount>[],
    airLaunchers: {} as Record<string, EngineerGearCount>,
    groundLaunchers: {} as Record<string, EngineerGearCount>
  };
}
let engineerGearTallyBySide = [engineerGearTally(), engineerGearTally(), engineerGearTally()];
function engineerGearLabel(field: string, value: unknown): string {
  if (value === undefined) return "unknown_label";
  if (field === "primary") {
    if (value === mod.Weapons.SMG_CZ3A1) return "SMG_CZ3A1";
    if (value === mod.Weapons.SMG_KV9) return "SMG_KV9";
    if (value === mod.Weapons.SMG_PP_19) return "SMG_PP_19";
    if (value === mod.Weapons.SMG_PW5A3) return "SMG_PW5A3";
    if (value === mod.Weapons.SMG_PW7A2) return "SMG_PW7A2";
    if (value === mod.Weapons.SMG_SCW_10) return "SMG_SCW_10";
    if (value === mod.Weapons.SMG_SGX) return "SMG_SGX";
    if (value === mod.Weapons.SMG_SL9) return "SMG_SL9";
    if (value === mod.Weapons.SMG_UMG_40) return "SMG_UMG_40";
    if (value === mod.Weapons.SMG_USG_90) return "SMG_USG_90";
  }
  if (field === "secondary") {
    if (value === mod.Weapons.Sidearm_ES_57) return "Sidearm_ES_57";
    if (value === mod.Weapons.Sidearm_GGH_22) return "Sidearm_GGH_22";
    if (value === mod.Weapons.Sidearm_M357_Trait) return "Sidearm_M357_Trait";
    if (value === mod.Weapons.Sidearm_M44) return "Sidearm_M44";
    if (value === mod.Weapons.Sidearm_M45A1) return "Sidearm_M45A1";
    if (value === mod.Weapons.Sidearm_P18) return "Sidearm_P18";
    if (value === mod.Weapons.Sidearm_VZ_61) return "Sidearm_VZ_61";
  }
  if (field === "launcher") {
    if (value === mod.Gadgets.Launcher_Auto_Guided) return "Launcher_Auto_Guided";
    if (value === mod.Gadgets.Launcher_Unguided_Rocket) return "Launcher_Unguided_Rocket";
    if (value === mod.Gadgets.Launcher_Long_Range) return "Launcher_Long_Range";
    if (value === mod.Gadgets.Launcher_IGLA) return "Launcher_IGLA";
    if (value === mod.Gadgets.Launcher_Aim_Guided) return "Launcher_Aim_Guided";
  }
  if (field === "secondGadget") {
    if (value === mod.Gadgets.Misc_Acoustic_Sensor_AV_Mine) return "Misc_Acoustic_Sensor_AV_Mine";
    if (value === mod.Gadgets.Deployable_Vehicle_Supply_Crate) return "Deployable_Vehicle_Supply_Crate";
    if (value === mod.Gadgets.Deployable_EOD_Bot) return "Deployable_EOD_Bot";
  }
  if (field === "throwable") {
    if (value === mod.Gadgets.Throwable_Fragmentation_Grenade) return "Throwable_Fragmentation_Grenade";
    if (value === mod.Gadgets.Throwable_Anti_Vehicle_Grenade) return "Throwable_Anti_Vehicle_Grenade";
  }
  return "unknown_label";
}
function engineerGearSnapshot(t: number, final: boolean) {
  if (!final && (engineerGearLogs === engineerGearLastSnapshot || engineerGearSnapshots >= 12)) return;
  if (engineerGearLogs === 0) return;
  try {
    console.log(
      "[P3ENG-TOTAL] " +
        JSON.stringify({
          t,
          final,
          n: engineerGearLogs,
          air: engineerAirLast,
          fields: engineerGearFields,
          team1: engineerGearTallyBySide[1],
          team2: engineerGearTallyBySide[2],
          unknownSide: engineerGearTallyBySide[0].outcomes
        })
    );
    engineerGearLastSnapshot = engineerGearLogs;
    if (!final) ++engineerGearSnapshots;
  } catch {}
}
function resetEngineerGear() {
  engineerGearLives.clear();
  engineerHitRows = 0;
  engineerHitSeen = {};
  engineerTeamOne = engineerEmptyBags();
  engineerTeamTwo = engineerEmptyBags();
  engineerGearLogs = 0;
  engineerGearSnapshots = 0;
  engineerGearLastSnapshot = 0;
  engineerAirCaseKeys = [];
  engineerAirLast = undefined;
  engineerGearTallyBySide = [engineerGearTally(), engineerGearTally(), engineerGearTally()];
}
function engineerDeployment(p: mod.Player): EngineerGearLife | undefined {
  try {
    if (
      readyAttackClosed ||
      !mod.IsPlayerValid(p) ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier) !== true ||
      mod.IsSoldierClass(p, mod.SoldierClass.Engineer) !== true
    )
      return;
    const id = mod.GetObjId(p),
      m = classMembers.get(id);
    if (!Number.isInteger(id) || id < 0 || !m || !mod.Equals(m.player, p)) return;
    const old = engineerGearLives.get(id);
    if (old && mod.Equals(old.player, p)) return;
    if (old && mod.IsPlayerValid(old.player)) return; // unresolved identity replacement must not equip
    const life: EngineerGearLife = { player: p, epoch: initialEpoch, attempted: false };
    engineerGearLives.set(id, life);
    return life;
  } catch {
    return;
  }
}
function engineerRelease(p: mod.Player) {
  try {
    const id = mod.GetObjId(p),
      life = engineerGearLives.get(id);
    if (!life || !mod.Equals(life.player, p)) return;
    let released = false;
    try {
      released = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === false;
    } catch (e) {
      const err = e as { name?: unknown; code?: unknown; message?: unknown } | null;
      released =
        e === "PlayerNotDeployed" ||
        err?.name === "PlayerNotDeployed" ||
        err?.code === "PlayerNotDeployed" ||
        err?.message === "PlayerNotDeployed";
    }
    if (released) engineerGearLives.delete(id);
  } catch {
    /* no life mutation on unknown identity */
  }
}
function engineerGearTrace(side: number, status: string, fields: Record<string, unknown> = {}) {
  ++engineerGearLogs;
  try {
    const tally = engineerGearTallyBySide[side === 1 || side === 2 ? side : 0];
    tally.outcomes[status] = (tally.outcomes[status] ?? 0) + 1;
    const selected: Record<string, string> = {};
    const observed = fields.observed as Record<string, unknown> | undefined;
    const hasDraw = fields.primary !== undefined;
    if (hasDraw)
      for (const [i, field] of engineerGearFields.entries()) {
        const label = field === "repair" ? "Class_Repair_Tool" : engineerGearLabel(field, fields[field]);
        const key = field === "secondGadget" ? "extra" : field;
        const observedValue = observed?.[key];
        selected[field] = label;
        let stat = tally.items[i][label];
        if (!stat) {
          stat = { draws: 0, yes: 0, no: 0, unknown: 0 };
          tally.items[i][label] = stat;
        }
        ++stat.draws;
        if (observedValue === true) ++stat.yes;
        else if (observedValue === false) ++stat.no;
        else ++stat.unknown;
        if (field === "launcher") {
          const split = engineerAirLast?.state === "air" ? tally.airLaunchers : tally.groundLaunchers;
          let lane = split[label];
          if (!lane) {
            lane = { draws: 0, yes: 0, no: 0, unknown: 0 };
            split[label] = lane;
          }
          ++lane.draws;
          if (observedValue === true) ++lane.yes;
          else if (observedValue === false) ++lane.no;
          else ++lane.unknown;
        }
      }
    if (engineerGearLogs <= 12)
      console.log(
        "[P3ENG-LOADOUT] " +
          JSON.stringify({
            n: engineerGearLogs,
            t: mod.GetMatchTimeElapsed(),
            side,
            status,
            air: hasDraw ? engineerAirLast : undefined,
            selected,
            observed,
            distinctLaunchers: fields.distinctLaunchers
          })
      );
  } catch {}
}
function engineerLauncherInventory(p: mod.Player): mod.Gadgets[] | undefined {
  const g = mod.Gadgets;
  const list = [
    g.Launcher_Aim_Guided,
    g.Launcher_Air_Defense,
    g.Launcher_Auto_Guided,
    g.Launcher_Breaching_Projectile,
    g.Launcher_High_Explosive,
    g.Launcher_IGLA,
    g.Launcher_Incendiary_Airburst,
    g.Launcher_Long_Range,
    g.Launcher_Smoke_Grenade,
    g.Launcher_Thermobaric_Grenade,
    g.Launcher_Unguided_Rocket
  ];
  const fitted: mod.Gadgets[] = [];
  for (const item of list) {
    const fittedNow = mod.HasEquipment(p, item);
    if (fittedNow === true) fitted.push(item);
    else if (fittedNow !== false) return;
  }
  return fitted;
}
function applyEngineerGear(p: mod.Player, life: EngineerGearLife | undefined) {
  if (!life || life.attempted || life.epoch !== initialEpoch || readyAttackClosed) return;
  let side = 0;
  try {
    if (!mod.IsPlayerValid(p) || !mod.Equals(life.player, p) || engineerGearLives.get(mod.GetObjId(p)) !== life)
      return;
    life.attempted = true; // at most one attempt, even on synchronous error
    const m = classMembers.get(mod.GetObjId(p)),
      score = playerScores.life(p);
    if (
      !score ||
      score.held ||
      score.death ||
      score.spawnOOB ||
      !m?.spawned ||
      !mod.Equals(m.player, p) ||
      mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) !== true ||
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier) !== true ||
      mod.IsSoldierClass(p, mod.SoldierClass.Engineer) !== true ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true
    )
      return;
    const team = mod.GetTeam(p);
    if (mod.GetVariable(mod.ObjectVariable(team, NecromorphsTeamVar))) return;
    side = initialTeam(p);
    if (side !== 1 && side !== 2) return;
    const g = mod.Gadgets,
      s = mod.InventorySlots;
    const had = engineerLauncherInventory(p);
    if (!had || had.length > 1 || mod.HasEquipment(p, g.Class_Repair_Tool) !== true) {
      engineerGearTrace(side, "preflight_unverified", { distinctLaunchers: had?.length ?? null });
      return;
    }
    const bags = side === 1 ? engineerTeamOne : engineerTeamTwo;
    const air = engineerHasAir();
    if (!engineerFillBags(bags, air)) {
      engineerGearTrace(side, "plan_unverified");
      return;
    }
    const launcherBag = air ? bags.launcher : bags.groundLauncher;
    const primary = bags.primary[bags.primary.length - 1];
    const secondary = bags.secondary[bags.secondary.length - 1];
    const launcher = launcherBag[launcherBag.length - 1];
    const secondGadget = bags.extra[bags.extra.length - 1];
    const throwable = bags.throwable[bags.throwable.length - 1];
    if (
      primary === undefined ||
      secondary === undefined ||
      launcher === undefined ||
      secondGadget === undefined ||
      throwable === undefined
    ) {
      engineerGearTrace(side, "plan_unverified");
      return;
    }
    bags.primary.pop();
    bags.secondary.pop();
    launcherBag.pop();
    bags.extra.pop();
    bags.throwable.pop();
    const wants = { primary, secondary, launcher, secondGadget, throwable };
    try {
      mod.AddEquipment(p, launcher, s.GadgetOne);
      const fitted = engineerLauncherInventory(p);
      if (fitted?.length !== 1 || fitted[0] !== launcher || mod.HasEquipment(p, g.Class_Repair_Tool) !== true) {
        engineerGearTrace(side, "launcher_unverified", { ...wants, distinctLaunchers: fitted?.length ?? null });
        return;
      }
      mod.AddEquipment(p, secondGadget, s.GadgetTwo);
      const after = engineerLauncherInventory(p);
      if (
        after?.length !== 1 ||
        after[0] !== launcher ||
        mod.HasEquipment(p, g.Class_Repair_Tool) !== true ||
        mod.HasEquipment(p, secondGadget) !== true
      ) {
        engineerGearTrace(side, "gadget_pair_unverified", {
          ...wants,
          distinctLaunchers: after?.length ?? null
        });
        return;
      }
      mod.AddEquipment(p, primary, s.PrimaryWeapon);
      mod.AddEquipment(p, secondary, s.SecondaryWeapon);
      mod.AddEquipment(p, throwable, s.Throwable);
      const result = {
        primary: mod.HasEquipment(p, primary),
        secondary: mod.HasEquipment(p, secondary),
        throwable: mod.HasEquipment(p, throwable),
        launcher: mod.HasEquipment(p, launcher),
        extra: mod.HasEquipment(p, secondGadget),
        repair: mod.HasEquipment(p, g.Class_Repair_Tool)
      };
      life.hitKit = {
        side,
        primary: result.primary === true ? primary : undefined,
        secondary: result.secondary === true ? secondary : undefined,
        launcher: result.launcher === true ? launcher : undefined
      };
      engineerGearTrace(
        side,
        result.primary === true &&
          result.secondary === true &&
          result.throwable === true &&
          result.launcher === true &&
          result.extra === true &&
          result.repair === true
          ? "possessed"
          : "weapon_unverified",
        { ...wants, observed: result }
      );
    } catch {
      engineerGearTrace(side, "native_fault", wants);
    }
  } catch {
    engineerGearTrace(side, "read_fault");
  }
}
