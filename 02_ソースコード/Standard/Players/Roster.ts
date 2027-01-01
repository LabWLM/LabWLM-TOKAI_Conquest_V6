type RosterOwner = { player: mod.Player };
type RosterLeave = { owner: RosterOwner; misses: number };
type RosterChange = { tries: number; events: { player: mod.Player; run: () => void }[] };
const rosterOwners = new Map<number, RosterOwner>(),
  pendingRosterLeaves = new Map<number, RosterLeave>(),
  pendingRosterChanges = new Map<number, RosterChange>();
let rosterPollAt: number | undefined, rosterPollTicks = 0;
function sameRosterPlayer(a: mod.Player, b: mod.Player): boolean | undefined {
  if (a === b) return true;
  try {
    const eq = mod.Equals(a, b);
    if (typeof eq === "boolean") return eq;
  } catch {}
}
function obsoleteRosterActor(player: mod.Player, departed?: ReadonlySet<number>) {
  if (player == null || (!rosterOwners.size && !departed?.size)) return false;
  try {
    const id = mod.GetObjId(player);
    const owner = rosterOwners.get(id);
    // Only HQ and supply pass the confirmed departures. A new registration
    // (including a Deploy before Join) takes precedence over an old departure.
    return owner ? sameRosterPlayer(owner.player, player) === false : departed?.has(id) === true;
  } catch { return false; }
}
function readLeaveRoster(): Map<number, mod.Player> | undefined {
  try {
    const roster = mod.GetAllPlayers(), count = mod.CountOf(roster);
    if (!Number.isInteger(count) || count < 0 || count > 256) return;
    const seen = new Map<number, mod.Player>();
    for (const i of portalIndices(count)) {
      const p = portalValue<mod.Player>(roster, i);
      // Do not mistake invalid/missing rows (or an SDK exception) for absence.
      if (mod.IsPlayerValid(p) !== true) return;
      const id = mod.GetObjId(p);
      if (!Number.isInteger(id) || id < 0 || seen.has(id)) return;
      seen.set(id, p);
    }
    return seen;
  } catch { return; }
}
function lookupRosterOwner(id: number): mod.Player | undefined {
  try {
    const p = mod.GetPlayer(id);
    if (p != null && mod.IsPlayerValid(p) === true && mod.GetObjId(p) === id) return p;
  } catch {} // this lookup supplies only positive evidence
}
function corroboratedRosterOwner(id: number, roster: Map<number, mod.Player> | undefined) {
  const listed = roster?.get(id), direct = lookupRosterOwner(id);
  if (listed && direct && sameRosterPlayer(listed, direct) !== true) return;
  return listed ?? direct;
}

function resetRoster() {
  pendingRosterLeaves.clear();
  pendingRosterChanges.clear();
  rosterOwners.clear();
  rosterPollAt = undefined;
  rosterPollTicks = 0;
}
