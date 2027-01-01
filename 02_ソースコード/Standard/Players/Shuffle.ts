function openingMember(p: mod.Player, origin: string, deployed = false, human = initialHuman(p)) {
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p);
  if (!Number.isInteger(id) || id < 0 || enrolledIds.has(id)) return;
  if (leftOpening.has(id) && origin === "scan") return;
  if (!rosterOwners.has(id)) rosterOwners.set(id, { player: p });
  seenAt.set(id, teamTime());
  enrolledIds.add(id);
  if (human === false || activeMove(id)) return;
  const slot: InitialSlot = { id, player: p, target: 0, phase: "queued", origin, source: initialTeam(p) };
  if (deployed) {
    teamRecord(slot, "result", "already_deployed", slot.source);
    return;
  }
  initialSlots.set(id, slot);
}

// Use a single live roster for both the sample and the eligibility observations.
// a/b/u = Team 1, Team 2, no team. Each row is [human, BOT, unknown type].
function scanOpening(origin: string, enroll = true) {
  const rows = new Map<number, { player: mod.Player; side: number; human: boolean | undefined }>();
  const pop = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let size = -1, errors = 0;
  try {
    const roster = mod.AllPlayers(), n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 0 || n > 64) throw Error("opening roster");
    size = n;
    for (const i of portalIndices(n)) {
      try {
        const player = portalValue<mod.Player>(roster, i);
        if (!mod.IsPlayerValid(player)) { errors++; continue; }
        const id = mod.GetObjId(player);
        if (!Number.isInteger(id) || id < 0 || rows.has(id)) { errors++; continue; }
        const side = initialTeam(player), human = initialHuman(player);
        rows.set(id, { player, side, human });
        pop[side][human === true ? 0 : human === false ? 1 : 2]++;
        if (enroll && !enrolledIds.has(id)) openingMember(player, origin, false, human);
      } catch { errors++; }
    }
    if (enroll && initialStarted) startRosterKnown = true;
  } catch { errors++; }
  return { rows, size, errors, pop };
}
type OpeningFrame = ReturnType<typeof scanOpening>;
let shuffle: OpeningShuffle | undefined;

// The first join may precede OnGameModeStarted by tens of seconds. This observer
// owns no game clock, score, HUD or deploy gate. The official start takes over.
function watchAdmission() {
  if (shuffle || initialStarted || preOpen || roundFinishing || endingStage !== "none") return;
  collectingRoster = true;
  shuffle = new OpeningShuffle();
  void shuffle.beforeStart().catch(() => roundFault("shuffle_before_start"));
}

function takeInitialRoster() {
  if (initialStarted) return;
  initialStarted = true;
  preOpen = false;
  startRosterKnown = true;
  collectingRoster = true;
  if (!shuffle) shuffle = new OpeningShuffle();
  scanOpening("start");
}
function closeOpening() {
  collectingRoster = false;
  shuffle?.carryUnresolved();
  shuffle = undefined;
  try {
    for (const slot of initialSlots.values())
      teamRecord(slot, "result", slot.reason ?? "ineligible_or_solo", initialTeam(slot.player));
  } finally {
    initialSlots.clear();
    leftOpening.clear();
  }
}

class OpeningShuffle {
  private readonly epoch = initialEpoch;
  private readonly rank = new Map<InitialSlot, number>(); // one independent draw per eligible person
  private readonly moved = [0, 0, 0]; // confirmed moves indexed by original side
  private overwritten = false;
  private preDelay = 2000;
  private deferred = false;
  private startedAt = 0;
  private wave = { a: -1, b: -1, bots: 0, streak: 0 };
  private sentSize = 0;
  private recentFill = 0;
  private readonly stable = new Map<InitialSlot, number>();
  private readonly qualifiedAt = new Map<InitialSlot, { ms: number; pre: boolean }>();
  private pending?: InitialSlot;
  private resumeAt = 0;
  private lastCommand = 0;
  private resumed = false;
  private attempted = 0;
  private planned = 0;
  // Preserve only this opening’s issued requests when the active slot is retired.
  // A target read is NOT a permanent acknowledgement; the claim ends with this opening.
  private readonly retainedSent = new Map<number, InitialSlot>();
  retiredReservations() {
    return [...this.retainedSent.values()].filter(s => initialSlots.get(s.id) !== s);
  }
  carryUnresolved() {
    for (const slot of this.retainedSent.values())
      if (slot.gateSide !== slot.target) retainTeamClaim(slot,"opening_unconfirmed");
  }

  constructor() { shuffleAudit.reset(); }

  private closeToFull({size, pop}: OpeningFrame) {
    const free = 2 * TEAM_CAPACITY - size;
    return free > 0 && free <= 7 && pop[1][0] + pop[2][0] > 1;
  }

  private current() {
    return shuffle === this && this.epoch === initialEpoch && !roundFinishing && !preOpen;
  }

  async beforeStart() {
    // Wall time works while GetMatchTimeElapsed is frozen. Always bound stale listeners.
    let fast = 36;
    for (let tick = 0; tick < 240 && this.current() && !initialStarted; tick++) {
      const frame = scanOpening("scan");
      const { batch, waiting } = this.observe(frame);
      shuffleAudit.sample("pre", frame.size, frame.pop, batch.length, frame.errors);
      this.advance(frame, batch, false, waiting);
      // A burst of backfill can close the last seat between two 250 ms samples.
      // Spend at most 4 seconds polling faster, and only for a real human pool.
      const busy = fast > 0 && this.closeToFull(frame);
      if (busy) fast--;
      await mod.Wait(busy ? 0.1 : 0.25);
    }
  }

  private valid(slot: InitialSlot) {
    const p = slot.player;
    return initialSlots.get(slot.id) === slot && mod.IsPlayerValid(p) && mod.GetObjId(p) === slot.id &&
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true;
  }

  private ready(slot: InitialSlot) {
    const stamp = this.qualifiedAt.get(slot);
    if (!stamp || (!stamp.pre && !canMoveNow(slot.id, true))) return false;
    // GetMatchTimeElapsed can advance in one-second steps. Keep the wall-time floor too.
    const recovering = this.resumed || (this.pending && Date.now() >= this.resumeAt);

    // An existing player may already have been on the roster long before observation began.
    // A three-second clock difference proves two whole seconds even on a staircase clock.
    if (!stamp.pre && !recovering && teamTime() - (seenAt.get(slot.id) ?? Infinity) >= OPEN_SETTLE + 1) return true;
    return Date.now() - stamp.ms >= (stamp.pre && !recovering ? this.preDelay : 2000);
  }

  private observe(frame: OpeningFrame) {
    const { rows } = frame;
    this.preDelay = this.closeToFull(frame) ? 500 : 1000;
    const batch: InitialSlot[] = [];
    this.moved[1] = this.moved[2] = 0;
    this.overwritten = false;
    if (this.pending && initialSlots.get(this.pending.id) !== this.pending) this.pending = undefined;
    let waiting = false, matched = 0;
    for (const slot of initialSlots.values()) {
      const row = rows.get(slot.id);
      try {
        if (!this.valid(slot)) {
          teamRecord(slot, "result", "invalid_or_deployed");
          initialSlots.delete(slot.id);
          continue;
        }
        const same = row && mod.Equals(slot.player, row.player);
        if (slot.target) {
          if (slot.phase === "sent" && same && row?.human && row.side === slot.target) {
            if (this.pending === slot) {
              this.recentFill = Math.max(0, frame.size - this.sentSize);
              this.pending = undefined;
            }
            slot.reason = "matched_early";
            if (slot.source) this.moved[slot.source]++;
            matched++;
          } else if (slot.reason === "matched_early") this.overwritten = true;
          continue;
        }
        if (same && row?.human === false) {
          initialSlots.delete(slot.id);
          continue;
        }
        if (same && row?.human && row.side &&
            mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) === false) {
          const n = (row.side === slot.source ? this.stable.get(slot) ?? 0 : 0) + 1;
          if (n === 1) this.qualifiedAt.set(slot, { ms: Date.now(), pre: !initialStarted });
          this.stable.set(slot, n);
          slot.source = row.side;
          if (n >= 3) shuffleAudit.seen(slot, row.side);
          if (n >= 3 && this.ready(slot)) {
            batch.push(slot);
            slot.reason = "solo";
            continue;
          }
          slot.reason = n >= 3 ? "joining" : "unstable";
        } else this.stable.delete(slot);
      } catch {
        this.stable.delete(slot);
        if (slot.phase === "sent") this.overwritten = true;
      }
      waiting = true;
    }
    return { batch, waiting, matched };
  }

  private eligible(slot: InitialSlot) {
    try {
      return this.valid(slot) && initialHuman(slot.player) === true && this.ready(slot) &&
        initialTeam(slot.player) === slot.source &&
        mod.GetSoldierState(slot.player, mod.SoldierStateBool.IsAlive) === false;
    } catch { return false; }
  }

  private send(slot: InitialSlot, side: number, balance: boolean) {
    if (this.retainedSent.has(slot.id)) return false;
    let team: mod.Team;
    try { team = mod.GetTeam(side); } catch { return false; }
    const seat = { free: 0 };
    if (team == null || !this.current() || !this.eligible(slot)) return false;
    if (capacityBlock(slot, side, "shuffle", true, seat)) return false;
    if (!slot.target) this.planned++;
    slot.target = side;
    slot.phase = "sent"; // reserve before the void SDK call, even on rejection
    this.retainedSent.set(slot.id, slot);
    this.attempted++;
    shuffleAudit.send(slot, !initialStarted, balance, seat.free);
    teamRecord(slot, "set", balance ? "balance" : "shuffle", slot.source);
    this.pending = slot;
    this.lastCommand = Date.now();
    this.resumeAt = Math.max(this.lastCommand + 1250, (this.qualifiedAt.get(slot)?.ms ?? 0) + 2000);
    let callReturned = false;
    try {
      mod.SetTeam(slot.player, team);
      callReturned = true;
      if (initialTeam(slot.player) === side) {
        slot.reason = "matched_early";
        this.pending = undefined;
      }
    } catch { slot.reason = "exception"; }
    try {
      const q = this.qualifiedAt.get(slot);
      console.log("[P3OPEN41] " + JSON.stringify({ epoch:this.epoch, id:slot.id, target:side, free:seat.free,
        qualifiedMs:q ? this.lastCommand-q.ms : null, pre:q?.pre ?? null,
        seenGame:seenAt.get(slot.id) ?? null, joinGame:joinAt.get(slot.id) ?? null,
        callReturned, immediate:slot.reason === "matched_early", reason:slot.reason ?? null }));
    } catch {}
    return true;
  }

  // Reconstruct the size of each original side using confirmed changes only.
  // A failed request still reserves its seat until the opening closes.
  private advance(frame: OpeningFrame, batch: InitialSlot[], final: boolean, waiting: boolean, gate = false) {
    this.deferred = false;
    const { pop, size, errors } = frame;
    if (size < 0 || !this.current() || this.overwritten || !batch.length) {
      this.wave.streak = 0;
      return;
    }
    const done = this.moved;
    const a = pop[1][0] + done[1] - done[2], b = pop[2][0] + done[2] - done[1];
    // A stream of newly confirmed bots can keep the unknown count high even
    // after the human roster stabilizes. Count only uninterrupted observations.
    const bots = pop[1][1] + pop[2][1], prior = this.wave;
    const streak = !errors && !pop[0].some(Boolean) && a === prior.a && b === prior.b && bots - prior.bots >= 2
      ? prior.streak + 1 : 0;
    this.wave = { a, b, bots, streak };
    const smaller = Math.min(a, b);
    // Keep half of small groups in each direction. In larger groups 40% achieves a similar split with fewer requests.
    const each = a + b < 3 || smaller <= 0 ? 0 : Math.max(1, smaller <= 8 ? Math.floor(smaller / 2) : Math.round(smaller * 0.4));
    if (gate) batch = batch.filter(s => this.rank.has(s));
    const fresh = new Set(batch.filter(s => !this.rank.has(s)));
    for (const s of fresh) this.rank.set(s, Math.random());
    const sides = [[], batch.filter(s => s.source === 1), batch.filter(s => s.source === 2)];
    let delta = pop[1][0] - pop[2][0];
    const gap = Math.abs(delta), minor = delta > 0 ? 2 : 1;
    if (gate) {
      if (!each && gap < 2) return;
      // Report only the unrealized part of this plan. Never lock a player to an old draw.
      for (const from of [1, 2]) {
        const extra = Math.max(0, Math.floor((from === 1 ? a - b : b - a) / 2));
        const need = Math.max(each + extra - done[from], from === minor ? 0 : Math.floor(gap / 2));
        let index = 0;
        for (const s of sides[from].sort((x, y) => this.rank.get(x)! - this.rank.get(y)!)) {
          s.target = index++ < need ? 3 - from : from;
          this.planned++;
        }
      }
      return;
    }
    if (errors) return;
    const free = 2 * TEAM_CAPACITY - size;
    if (free <= 0) {
      this.deferred = gap >= 2 || Math.min(done[1], done[2]) < each;
      return;
    }
    const unsettled = pop[0].some(Boolean);
    const uncertain = unsettled || pop[1][2] + pop[2][2] > 0;
    if (uncertain && !delta && free <= 2) return;
    // Once both directions have succeeded, leave enough room for two more acknowledgements.
    // The roster growth during the last delayed response estimates the cost of one leg.
    if (delta === 0 && done[1] && done[2] && free <= 2 * this.recentFill) return;
    if (this.pending) {
      if (unsettled || this.resumed || Date.now() < this.resumeAt) return;
      // If the first request stalled, save the single retry on a different person
      // for the live phase while there are still plenty of seats.
      if (this.attempted === 1 && free > 7 && (!initialStarted || Date.now() - this.startedAt < 1000)) return;
      this.resumed = true;
      this.pending = undefined;
    }

    const space = TEAM_CAPACITY - pop[minor].reduce((a, b) => a + b);
    const assured = gap - pop[minor][2] - pop[0][0] - pop[0][2];
    // Even the smallest possible one-person lead cannot grow after one correction.
    const urgent = free <= 7 && !unsettled && gap >= 2 && this.attempted > 0 && assured >= 1;
    // This permits a single step toward the observed minority even if incoming
    // occupants remain unclassified. Only proven humans are ever eligible.
    const observedFill = smaller > 1 && gap >= 2 && streak >= 3 && uncertain;
    const correction = observedFill || urgent || (assured >= 2 && (gap >= space || (!waiting && (final || fresh.size > 0))));
    let needed = correction ? Math.max(1, Math.floor(assured / 2)) : 0;
    // A late group can still occupy spare seats. Favor two-way exchanges
    // while the smaller human side has no extra BOTs and room for arrivals.
    const earlyExchange = !initialStarted && pop[minor][1] <= pop[3 - minor][1];
    if (earlyExchange && space > 2) needed = 0;
    const budget = final ? 64 : 4;
    for (let i = 0; i < budget && !this.pending && this.current(); i++) {
      const first = delta > 0 ? 2 : 1;
      const returning = delta !== 0 && done[3 - first] < done[first];
      const fix = Math.abs(delta) >= 2 && needed > 0;
      const needPair = Math.min(done[1], done[2]) < each;
      const pair = needPair && sides[1].length > 0 && sides[2].length > 0 &&
        (Math.abs(delta) <= 1 || Math.abs(delta) > pop[first][2] + pop[0][0] + pop[0][2]);
      // When one transfer would balance the roster, first finish an open
      // exchange. For larger disparities, keep moving toward the smaller team.
      const exchange = earlyExchange && Math.abs(delta) <= 2 && needPair && done[1] !== done[2];
      if (!pair && !returning && !fix && !exchange) return;
      const back = done[1] > done[2] ? 1 : 2;
      const targets = exchange && !fix ? [back] : delta ? [first] : [first, 3 - first];
      let issued = false;
      for (const target of targets) {
        const from = 3 - target, side = sides[from];
        if (!side.length) continue;
        const incoming = fix || pair ? side.filter(s => fresh.has(s)) : [];
        const choices = incoming.length ? incoming : side;
        const slot = choices.reduce((x, y) => this.rank.get(x)! < this.rank.get(y)! ? x : y);
        side.splice(side.indexOf(slot), 1);
        if (this.send(slot, target, fix && !pair)) {
          if (this.pending) { this.sentSize = size; return; }
          this.recentFill = 0;
          done[from]++;
          delta += target === 1 ? 2 : -2;
          if (fix) needed--;
          issued = true;
          break;
        }
      }
      if (!issued) return;
    }
  }

  async run(seconds: number) {
    const startMs = Date.now(), last = seconds * 4;
    this.startedAt = startMs;
    let step = 0, waits = 0, checks = 10;
    for (; this.current(); step++) {
      const now = teamTime();
      const frame = scanOpening("scan", step <= last);
      const { size, errors, pop } = frame;
      const { batch, waiting, matched } = this.observe(frame);
      if (step <= last && seconds) {
        try {
          console.log("[P3OPEN] " + JSON.stringify({
            epoch: this.epoch, n: step, at: step / 4, ms: Date.now() - startMs, t: Math.round(now * 1000) / 1000,
            size, a: pop[1], b: pop[2], u: pop[0], e: errors, ready: batch.length, sent: this.attempted, matched
          }));
        } catch {}
        if (step && step % 4 === 0) openingHudStep(this.epoch, step / 4);
      }
      if (!step) shuffleAudit.sample("start", size, pop, batch.length, errors);
      if (step === last) {
        collectingRoster = false;
        try {
          console.log("[P3TEAM-WINDOW] " + JSON.stringify({
            t: now, seconds, registered: enrolledIds.size, candidates: initialSlots.size
          }));
        } catch {}
      }
      // With no follow-up sample left, avoid opening a fresh pair after a delayed response.
      if (waits < 4 || this.attempted === 0 || Math.abs(pop[1][0] - pop[2][0]) >= 2)
        this.advance(frame, batch, step >= last, waiting && step < last + 8);
      if (step >= last && (!waiting || step >= last + 8)) {
        if ((!this.pending && !this.deferred) || waits >= 4) break;
        waits++;
      }
      // Check for backfill between the fixed 250 ms samples, without shifting them.
      if (step < last && checks > 0 && (waiting || this.pending) && this.closeToFull(frame) &&
          (step + 1) * 250 - (Date.now() - startMs) >= 180) {
        checks--;
        await mod.Wait(0.1);
        if (!this.current()) return;
        const check = scanOpening("scan");
        const next = this.observe(check);
        this.advance(check, next.batch, false, next.waiting);
      }
      // 30 Hz rounds a fixed 250 ms delay up to eight ticks. Aim at the next timestamp.
      const next = (step + 1) * 250 - (Date.now() - startMs);
      await mod.Wait(step < last ? Math.max(0.1, Math.min(0.25, next / 1000)) : 0.25);
    }
    if (!this.current()) return;
    if (this.attempted) {
      // Normally one second. Only a recent, unconfirmed request can extend
      // the wait. No new orders while we are verifying the last changes.
      // Share four seconds with late arrivals and capacity retries.
      const polls = Math.max(4, 16 - (step - last));
      let stable = 0;
      for (let i = 1; i <= polls && this.current(); i++) {
        await mod.Wait(0.25);
        if (!this.current()) return;
        const { matched } = this.observe(scanOpening("confirm", false));
        stable = matched === this.attempted ? stable + 1 : 0;
        if (i >= 4 && (stable >= 3 || Date.now() - this.lastCommand >= 4000)) break;
      }
    }
    if (this.current()) this.finish(waits);
  }

  private finish(waits: number) {
    const frame = scanOpening("gate", false), { rows, pop, errors } = frame;
    this.advance(frame, this.observe(frame).batch, true, false, true);
    let confirmed = 0, kept = 0, failed = 0, blocked = 0;
    for (const slot of initialSlots.values()) {
      const planned = !!slot.target;
      let actual = 0;
      try {
        const row = rows.get(slot.id);
        if (row?.human && row.side && this.valid(slot) && mod.Equals(slot.player, row.player)) {
          actual = row.side;
          shuffleAudit.seen(slot, slot.source || actual);
          shuffleAudit.final(slot, actual);
          if (!slot.target) slot.target = actual;
          slot.gateSide = actual;
          deploymentAudit.set(slot.id, slot);
        }
      } catch {}
      const sent = slot.phase === "sent";
      let reason = slot.reason ?? "ineligible_or_solo";
      if (sent) {
        if (actual === slot.target) {
          reason = "confirmed";
          confirmed++;
        } else {
          failed++;
          reason = reason === "matched_early" && actual ? "overwritten"
            : reason === "exception" ? "exception" : "unconfirmed";
        }
      } else if (planned && slot.target && slot.target !== slot.source) {
        reason = capacityBlock(slot, slot.target, "shuffle_set", true) || "not_sent";
        if (reason === "team_full" || reason === "capacity_unknown") blocked++;
      } else if (planned && actual && actual === slot.target) {
        kept++;
        reason = "shuffle_keep";
      }
      teamRecord(slot, "result", reason, actual);
    }
    try {
      shuffleAudit.finish([pop[1][0], pop[2][0]], errors + pop[1][2] + pop[2][2] + pop[0].reduce((a,b)=>a+b,0), blocked);
    } catch {}
    try {
      console.log("[R35-SHUFFLE] " + JSON.stringify({
        eligible: this.planned, pairs: 0, waits, sent: this.attempted, confirmed, kept, failed, blocked,
        notSent: Math.max(0, this.planned - this.attempted - kept), fullOrUnknown: blocked > 0
      }));
    } catch {}
  }
}

async function dispatchInitial(epoch: number, seconds = 0) {
  if (initialEpoch !== epoch || !initialStarted || preOpen || initialDispatched || !shuffle) return;
  initialDispatched = true;
  await shuffle.run(seconds);
}
async function openAfterShuffle(epoch: number) {
  try {
    openingHudBegin(epoch);
    await dispatchInitial(epoch, OPEN_ROSTER_SECONDS);
  } catch {
    roundFault("shuffle_interrupted");
  } finally {
    if (epoch === initialEpoch && !preOpen) {
      roundStep("close", closeOpening);
    }
  }
}
