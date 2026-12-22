let aiQuotaPauseUntil = 0;
let classSerial = 0;
type ClassRequest = { serial: number; side: number; slot: number; until: number; id?: number };
type ClassMember = {
  firstSeen: number;
  player: mod.Player;
  spawned: boolean;
  slot?: number;
  awaitRoster?: number;
  settled: boolean;
};
const classMembers = new Map<number, ClassMember>();
const classRequests: ClassRequest[] = [];
function hasCustomSpawn(id: number) {
  return classMembers.get(id)?.spawned === true;
}
function resetClassMix() {
  supportReset();
  sprintReset();
  resetEngineerGear();
  resetDefense();
  mixReset();
  aiQuotaPauseUntil = 0;
  classSerial = 0;
  classMembers.clear();
  classRequests.length = 0;
}
function dropClassMember(id: number) {
  sprintNav.delete(id);
  engineerGearLives.delete(id);
  classMembers.delete(id);
  for (let i = classRequests.length - 1; i >= 0; i--)
    if (classRequests[i].id === id) classRequests.splice(i, 1);
}
function expireClassRequests(now: number) {
  for (let i = classRequests.length - 1; i >= 0; i--)
    if (classRequests[i].until <= now) classRequests.splice(i, 1);
}
function classList() {
  const c = mod.SoldierClass;
  return [c.Assault, c.Engineer, c.Support, c.Recon];
}
function recordClassEvent(player: mod.Player, spawner?: mod.Spawner) {
  if (readyAttackClosed || !mod.IsPlayerValid(player)) return;
  const id = mod.GetObjId(player);
  if (!Number.isInteger(id) || id < 0) return;
  let member = classMembers.get(id);
  if (member && !mod.Equals(member.player, player)) {
    dropClassMember(id);
    member = undefined;
  }
  if (!member) member = { firstSeen: classSerial, player, spawned: false, settled: false };
  if (spawner !== undefined) {
    const source = mod.GetObjId(spawner);
    if (source !== 901 && source !== 902) return;
    if (!member.spawned) member.awaitRoster = mod.GetMatchTimeElapsed() + 4;
    member.spawned = true;
  } else {
    const observedAI = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
    if (observedAI !== true) {
      mixObserve(player, observedAI, -1);
      if (observedAI === false) ensureOobUi(player);
      dropClassMember(id);
      return;
    }
    const slot = classList().findIndex((c) => mod.IsSoldierClass(player, c) === true);
    mixObserve(player, true, slot);
    if (slot >= 0) member.slot = slot;
    if (mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)) === true) member.spawned = true;
  }
  classMembers.set(id, member);
  if (!member.spawned || member.settled) return;
  settleClassMember(id, member);
}
function settleClassMember(id: number, member: ClassMember) {
  const side = initialTeam(member.player);
  if (side !== 1 && side !== 2) return;
  expireClassRequests(mod.GetMatchTimeElapsed());
  const bound = classRequests.findIndex((q) => q.id === id);
  if (member.slot === undefined) {
    if (bound < 0) {
      const request = classRequests.find(
        (q) => q.serial <= member.firstSeen && q.side === side && q.id === undefined
      );
      if (request) request.id = id;
    }
    return;
  }
  const exact = classRequests.findIndex(
    (q) =>
      q.serial <= member.firstSeen &&
      q.side === side &&
      q.slot === member.slot &&
      (bound >= 0 || q.id === undefined)
  );
  if (bound >= 0 && classRequests[bound].slot !== member.slot && exact >= 0) {
    classRequests[bound].id = classRequests[exact].id;
    classRequests.splice(exact, 1);
  } else if (bound >= 0) classRequests.splice(bound, 1);
  else if (exact >= 0) classRequests.splice(exact, 1);
  member.settled = true;
}
function spawnClassAI(spawner: mod.Spawner, uniform: mod.AIVariation, name: mod.Message, team: mod.Team) {
  if (readyAttackClosed) return;
  const side = mod.Equals(team, mod.GetTeam(1)) ? 1 : mod.Equals(team, mod.GetTeam(2)) ? 2 : 0;
  const now = mod.GetMatchTimeElapsed();
  expireClassRequests(now);
  const count = [0, 0, 0, 0];
  for (const [id, m] of classMembers) {
    if (!mod.IsPlayerValid(m.player)) {
      dropClassMember(id);
      continue;
    }
    if (m.spawned && !m.settled && m.slot !== undefined) settleClassMember(id, m);
    if (m.spawned && m.settled && m.slot !== undefined && initialTeam(m.player) === side) count[m.slot]++;
  }
  for (const q of classRequests) if (q.side === side) count[q.slot]++;
  const w = AI_CLASS_WEIGHTS;
  const weights = [w.Assault, w.Engineer, w.Support, w.Recon].map((n) => (Number.isFinite(n) && n > 0 ? n : 0));
  if (!weights.some((n) => n > 0)) weights.fill(1);
  const total = weights.reduce((a, b) => a + b, 0),
    next = count.reduce((a, b) => a + b, 1);
  let best = -Infinity,
    slot = 0;
  for (const [i, weight] of weights.entries()) {
    const deficit = next * weight - count[i] * total;
    if (weight > 0 && deficit > best) {
      best = deficit;
      slot = i;
    }
  }
  const request: ClassRequest = { serial: ++classSerial, side, slot, until: now + 4 };
  classRequests.push(request);
  try {
    mod.SpawnAIFromAISpawner(spawner, classList()[slot], uniform, name, team);
  } catch (error) {
    const i = classRequests.indexOf(request);
    if (i >= 0) classRequests.splice(i, 1);
    const fault = error as { name?: unknown; message?: unknown; code?: unknown } | null;
    if (
      error === "OutOfAISpawnQuota" ||
      fault?.code === "OutOfAISpawnQuota" ||
      fault?.name === "OutOfAISpawnQuota" ||
      fault?.message === "OutOfAISpawnQuota"
    ) {
      aiQuotaPauseUntil = now + 4;
      return false;
    }
    throw error;
  }
  return true;
}
