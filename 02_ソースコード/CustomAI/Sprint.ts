type SprintRoster = { until: number; known: boolean; sides: SprintXYZ[][]; players: mod.Player[] };
type SprintNav = {
  player: mod.Player;
  life: ScoreLife;
  side: number;
  epoch: number;
  until: number;
  speed?: boolean;
  running: boolean;
  sample?: { t: number; pos: SprintXYZ; sprinting: boolean };
};
const sprintNav = new Map<number, SprintNav>();
let sprintRoster: SprintRoster | undefined,
  sprintDue = 0;
const sprintMoveEvidence = new Set<number>();
let sprintModeRows = 0;
function sprintReset() {
  sprintNav.clear();
  sprintRoster = undefined;
  sprintDue = 0;
  sprintMoveEvidence.clear();
  sprintModeRows = 0;
}
function sprintPosition(p: mod.Player): SprintXYZ | undefined {
  const v = mod.GetObjectPosition(p),
    xyz: SprintXYZ = [mod.XComponentOf(v), mod.YComponentOf(v), mod.ZComponentOf(v)];
  return xyz.every(Number.isFinite) ? xyz : undefined;
}
function sprintActors(now: number, fresh = false) {
  if (!fresh && sprintRoster && now < sprintRoster.until) return sprintRoster;
  const r: SprintRoster = { until: now + 0.75, known: true, sides: [[], [], []], players: [] };
  sprintRoster = r;
  try {
    const all = mod.GetAllPlayers(),
      n = mod.CountOf(all);
    if (!Number.isInteger(n) || n < 1 || n > 128) {
      r.known = false;
      return r;
    }
    for (const i of portalIndices(n))
      try {
        const p = portalValue<mod.Player>(all, i);
        if (!p || mod.IsPlayerValid(p) !== true) {
          r.known = false;
          continue;
        }
        r.players.push(p);
        if (mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) === false) continue;
        const alive = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive);
        if (alive === false) continue;
        if (alive !== true) {
          r.known = false;
          continue;
        }
        const down = mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown);
        if (down === true) continue;
        const inVehicle = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle);
        if (inVehicle === true) continue;
        if (down !== false || inVehicle !== false) {
          r.known = false;
          continue;
        }
        const side = initialTeam(p),
          pos = sprintPosition(p);
        if ((side !== 1 && side !== 2) || !pos) {
          r.known = false;
          continue;
        }
        r.sides[side].push(pos);
      } catch (e) {
        const ex = e as { name?: unknown; code?: unknown; message?: unknown } | null;
        if (
          e !== "PlayerNotDeployed" &&
          ex?.name !== "PlayerNotDeployed" &&
          ex?.code !== "PlayerNotDeployed" &&
          ex?.message !== "PlayerNotDeployed"
        )
          r.known = false;
      }
  } catch {
    r.known = false;
  }
  return r;
}
function sprintManaged(p: mod.Player) {
  try {
    return (
      mod.IsPlayerValid(p) === true &&
      mod.GetVariable(mod.ObjectVariable(p, CustomAIPlayerVar)) === true &&
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAISoldier) === true &&
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(p), NecromorphsTeamVar)) !== true
    );
  } catch {
    return false;
  }
}
function sprintSpeed(n: SprintNav, id: number, fast: boolean, reason: string, now: number, force = false) {
  if (!force && n.speed === fast) return;
  try {
    mod.AISetMoveSpeed(n.player, fast ? mod.MoveSpeed.Sprint : mod.MoveSpeed.InvestigateRun);
    n.speed = fast;
    if (!fast) n.sample = undefined;
    if (sprintModeRows < 16) {
      console.log(
        "[P3MOVE] " +
          JSON.stringify({
            t: now,
            id,
            side: n.side,
            stage: "speed_request",
            speed: fast ? "sprint" : "normal",
            reason
          })
      );
      ++sprintModeRows;
    }
  } catch {
    /* No reset of native pathing on a speed error. */
  }
}
function sprintRetire(p: mod.Player, restore = false) {
  if (!sprintNav.size) return;
  try {
    const id = mod.GetObjId(p),
      n = sprintNav.get(id);
    if (!n || mod.Equals(n.player, p) !== true) return;
    sprintNav.delete(id);
    if (restore && n.speed === true && playerScores.life(p) === n.life)
      sprintSpeed(n, id, false, "native_behavior_change", mod.GetMatchTimeElapsed());
  } catch {}
}
function sprintObserve(n: SprintNav, id: number, now: number, pos: SprintXYZ) {
  if (sprintMoveEvidence.has(id) || sprintMoveEvidence.size >= 12 || n.speed !== true) return;
  try {
    const old = n.sample,
      sprinting = mod.GetSoldierState(n.player, mod.SoldierStateBool.IsSprinting) === true;
    if (!old || now - old.t >= 0.65) n.sample = { t: now, pos, sprinting };
    if (!old || now - old.t < 0.65 || now - old.t > 2.5 || !old.sprinting || !sprinting) return;
    const dt = now - old.t,
      m = Math.hypot(pos[0] - old.pos[0], pos[2] - old.pos[2]);
    if (m / dt < 2 || m / dt > 12) return; // Exclude standing/teleports; require two genuine engine sprint-state samples.
    console.log(
      "[P3MOVE] " +
        JSON.stringify({
          t: now,
          id,
          side: n.side,
          stage: "observed_sprint_motion",
          from: old.t,
          seconds: Number(dt.toFixed(2)),
          horizontalMeters: Number(m.toFixed(2)),
          sprintingAtBothSamples: true
        })
    );
    sprintMoveEvidence.add(id);
  } catch {}
}
function sprintCheck(n: SprintNav, id: number, now: number, force = false) {
  try {
    const p = n.player;
    if (
      n.epoch !== initialEpoch ||
      now >= n.until ||
      playerScores.life(p) !== n.life ||
      n.life.death ||
      n.life.held ||
      n.life.spawnOOB ||
      !sprintManaged(p) ||
      initialTeam(p) !== n.side ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle) !== false ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown) !== false
    ) {
      sprintRetire(p, true);
      return;
    }
    if (
      !preOpen ||
      readyAttackClosed ||
      mod.GetVariable(GameOngoingGlobalVar) !== true ||
      defenseCombat(p) ||
      supportPaused(p) ||
      mod.GetSoldierState(p, mod.SoldierStateBool.IsFiring) !== false
    ) {
      sprintSpeed(n, id, false, "inactive_or_combat", now, force);
      return;
    }
    const snapshot = sprintActors(now),
      pos = sprintPosition(p);
    if (!snapshot.known || !pos) {
      sprintSpeed(n, id, false, "hostiles_unknown", now, force);
      return;
    }
    const radius = n.speed === true ? 35 : 45,
      limit = radius * radius;
    const near = snapshot.sides[3 - n.side].some(
      (q) => (q[0] - pos[0]) ** 2 + (q[1] - pos[1]) ** 2 + (q[2] - pos[2]) ** 2 <= limit
    );
    sprintSpeed(n, id, !near, near ? "hostile_infantry_near" : "no_hostile_infantry_near", now, force);
    if (!near && !force) sprintObserve(n, id, now, pos);
  } catch {
    sprintSpeed(n, id, false, "sdk_read_failure", now);
  }
}
function sprintMoveTo(p: mod.Player, destination: mod.Vector) {
  if (revivePaused(p)) return;
  mod.AIMoveToBehavior(p, destination);
  try {
    if (!sprintManaged(p)) return;
    const life = playerScores.life(p),
      side = initialTeam(p),
      id = mod.GetObjId(p),
      now = mod.GetMatchTimeElapsed();
    if (!life || (side !== 1 && side !== 2) || !Number.isInteger(id) || id < 0 || !Number.isFinite(now)) return;
    const old = sprintNav.get(id),
      same = old && old.life === life && old.epoch === initialEpoch;
    const n: SprintNav = {
      player: p,
      life,
      side,
      epoch: initialEpoch,
      until: now + 120,
      running: false,
      speed: same ? old.speed : undefined
    };
    sprintNav.set(id, n);
    sprintCheck(n, id, now, true);
  } catch {}
}
function sprintTick(now: number) {
  if (!sprintNav.size || !Number.isFinite(now) || now < sprintDue) return;
  sprintDue = now + 0.75;
  for (const [id, n] of sprintNav) sprintCheck(n, id, now);
}
function sprintStarted(eventPlayer: mod.Player) {
  if (!sprintNav.size) return;
  try {
    const id = mod.GetObjId(eventPlayer),
      n = sprintNav.get(id),
      now = mod.GetMatchTimeElapsed();
    if (!n || n.running || !Number.isFinite(now) || mod.Equals(n.player, eventPlayer) !== true) return;
    n.running = true; // Only reapply once when the engine actually begins the MoveTo action.
    sprintCheck(n, id, now, true);
  } catch {}
}
