// Dev40. Only first deployment and the last observation before the gate count.
// Keep this separate from the decisions. Never resolve a team or move a player here.
class ShuffleAudit {
  private members = new Map<InitialSlot, { from: number; gate?: number; deploy?: number }>();
  private requests = 0;
  private early = 0;
  private key = 0;
  private gate = false;
  private lastReport = -1;
  reset() {
    this.members.clear();
    this.requests = this.early = 0;
    this.lastReport = -1;
    this.gate = false;
    try { this.key = Date.now(); } catch { this.key = 0; }
  }
  seen(slot: InitialSlot, from: number) {
    if (!this.members.has(slot)) this.members.set(slot, { from });
  }
  send(slot: InitialSlot, early: boolean, balance: boolean, free: number) {
    this.requests++;
    if (early) this.early++;
    this.log("P3SET40", { id: slot.id, from: slot.source, to: slot.target, early, balance, free });
  }
  private log(tag: string, data: object) {
    try { console.log("[" + tag + "] " + JSON.stringify({ key: this.key, ms: Date.now() - this.key, ...data })); } catch {}
  }
  sample(stage: string, size: number, pop: number[][], ready: number, errors: number) {
    this.log("P3PRE40", { stage, size, a: pop[1], b: pop[2], u: pop[0], ready, e: errors, sent: this.requests });
  }
  final(slot: InitialSlot, side: number) {
    const m = this.members.get(slot);
    if (m) m.gate = side;
  }
  finish(humans: number[], unidentified: number, blocked: number) {
    this.gate = true;
    this.report("gate", { humans, unidentified, blocked });
  }
  firstDeploy(slot: InitialSlot, side: number) {
    const m = this.members.get(slot);
    if (!m || m.deploy !== undefined) return;
    m.deploy = side;
    if (this.gate) this.deployReport();
  }
  deployReport(force = false) {
    if (!this.gate) return;
    let deployed = 0, expected = 0;
    for (const m of this.members.values()) {
      if (m.gate) expected++;
      if (m.deploy !== undefined) deployed++;
    }
    if (deployed === this.lastReport || (!force && deployed < expected && deployed !== 1)) return;
    this.lastReport = deployed;
    this.report("deploy", { deployed, expected });
  }
  private report(stage: "gate" | "deploy", extra: object) {
    // Rows = original team, columns = actual team. Failed lookups never enter the denominator.
    const matrix = [[0, 0], [0, 0]];
    let confirmed = 0, unexpected = 0, changedAfterGate = 0, requestedHere = 0;
    for (const [s, m] of this.members) {
      const side = m[stage];
      if (!side || !m.from) continue;
      matrix[m.from - 1][side - 1]++;
      if (s.phase === "sent") {
        requestedHere++;
        if (side === s.target) confirmed++;
      } else if (side !== m.from) unexpected++;
      if (stage === "deploy" && m.gate && side !== m.gate) changedAfterGate++;
    }
    const [[aa, ab], [ba, bb]] = matrix;
    const n = aa + ab + ba + bb, moved = ab + ba;
    const pairs = (aa + ab) * (aa + ab - 1) / 2 + (ba + bb) * (ba + bb - 1) / 2;
    const split = aa * ab + ba * bb;
    const percent = (v: number, d: number) => d ? Math.round(1000 * v / d) / 10 : null;
    const outcome = !n ? "no_data" : n === 1 ? "solo" : !pairs ? "no_pairs" : !moved ? "unchanged"
      : moved === n ? "side_flip" : !split ? "no_split" : !ab || !ba ? "one_way" : "mixed";
    this.log("P3MIX40", { stage, outcome, n, missing: this.members.size - n, matrix, before: [aa + ab, ba + bb],
      after: [aa + ba, ab + bb], sent: this.requests, early: this.early, requestedHere, confirmed,
      unexpected, changedAfterGate, moved, movedPct: percent(moved, n), pairs, split, splitPct: percent(split, pairs), ...extra });
  }
}
const shuffleAudit = new ShuffleAudit();
