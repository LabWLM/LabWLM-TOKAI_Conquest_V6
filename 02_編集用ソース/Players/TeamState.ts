type InitialSlot = {
  token?: number;
  epoch?: number;
  until?: number;
  retry?: number;
  gated?: boolean;
  sample?: string;
  origin?: string;
  done?: boolean;
  reason?: string;
  late?: boolean;
  manual?: boolean;
  veto?: boolean;
  confirmedAI?: boolean;
  source?: number;
  ackTime?: number;
  id: number;
  player: mod.Player;
  target: number;
  phase: "queued" | "ready" | "running" | "requested" | "ack" | "sent";
};
const initialSlots = new Map<number, InitialSlot>();
const manualSlots = new Map<number, InitialSlot>();
const enrolledIds = new Set<number>();
const lateSlots = new Map<number, InitialSlot>();
let startRosterKnown = false;
const earlyLife = new Map<number, mod.Player | null>();
function activeMove(id: number) {
  return manualSlots.get(id) ?? lateSlots.get(id) ?? initialSlots.get(id);
}
function moveLog(id: number, event: string, detail: object = {}) {
  try {
    console.log("[P3MOVE] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), id, event, ...detail }));
  } catch {}
}
function teamRecord(slot: InitialSlot, event: string, why: string, actual = 0) {
  if (slot.manual || (slot.done && event !== "deploy")) return;
  if (event === "result") slot.done = true;
  try {
    console.log(
      "[P3TEAM] " +
        JSON.stringify({
          t: mod.GetMatchTimeElapsed(),
          id: slot.id,
          kind: slot.late ? "late" : "initial",
          origin: slot.origin,
          event,
          why,
          from: slot.source ?? 0,
          to: slot.target,
          actual
        })
    );
  } catch {}
}
function teamCancel(id: number, why: string) {
  const q = initialSlots.get(id) ?? lateSlots.get(id);
  if (q) teamRecord(q, "result", why);
}
function sameInitialLife(slot: InitialSlot): boolean {
  return (
    activeMove(slot.id) === slot &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    typeof slot.confirmedAI === "boolean" &&
    mod.IsPlayerValid(slot.player) &&
    mod.GetObjId(slot.player) === slot.id &&
    (slot.confirmedAI || mod.GetVariable(mod.ObjectVariable(slot.player, CustomAIPlayerVar)) !== true)
  );
}
function currentInitial(slot: InitialSlot): boolean {
  return (
    activeMove(slot.id) === slot &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    initialHuman(slot.player) === true &&
    mod.GetObjId(slot.player) === slot.id
  );
}
// All occupants including bots, plus pending arrivals not yet visible on target.
function capacityBlock(slot: InitialSlot, target: number, stage: string): string {
  const occupants = new Set<number>(),
    pending = new Set<number>();
  let unknown = 0,
    why = "";
  try {
    const roster = mod.AllPlayers(),
      n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 1) throw Error("roster");
    let self = false;
    for (const index of portalIndices(n)) {
      const p = portalValue<mod.Player>(roster, index);

      if (!mod.IsPlayerValid(p)) continue;
      const id = mod.GetObjId(p),
        side = initialTeam(p);
      if (!Number.isInteger(id) || id < 0 || !side) {
        unknown++;
        continue;
      }
      if (id === slot.id && mod.Equals(p, slot.player)) self = true;
      if (side === target) occupants.add(id);
    }
    for (const store of [manualSlots, lateSlots, initialSlots]) {
      for (const m of store.values()) {
        if (m.id === slot.id || m.target !== target || occupants.has(m.id)) continue;
        if (m.phase === "requested" || m.phase === "ack" || m.phase === "sent") pending.add(m.id);
      }
    }
    const used = occupants.size + pending.size;
    if (used >= 32) why = "team_full";
    else if (!self || used + unknown >= 32) why = "capacity_unknown";
  } catch {
    why = "capacity_unknown";
  }
  if (why && (stage !== "late_entry" || why === "team_full")) {
    moveLog(slot.id, why, { stage, target, actual: occupants.size, reserved: pending.size, unknown });
    if (slot.manual)
      try {
        mod.DisplayNotificationMessage(
          mod.Message(why === "team_full" ? mod.stringkeys.move_full : mod.stringkeys.move_unknown),
          slot.player
        );
      } catch {
        moveLog(slot.id, "notice_error");
      }
  }
  return why;
}
