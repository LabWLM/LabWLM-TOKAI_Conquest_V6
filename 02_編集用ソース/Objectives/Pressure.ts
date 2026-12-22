const OBJECTIVE_IDS = [200, 201, 202, 203, 204, 205];
const TEAM_1_ID = 1;
const TEAM_2_ID = 2;
const NEUTRAL_TEAM_ID = 0;
const TICKET_BLEED_BASE_INTERVAL_SECONDS = 5;
const TICKET_BLEED_MIN_INTERVAL_SECONDS = 2;
const TICKET_BLEED_MAX_INTERVAL_SECONDS = 8;
const TICKET_BLEED_RECEIVING_LOSS_WEIGHT = 11;
const TICKET_BLEED_OPPOSING_LOSS_WEIGHT = 26;
const TICKET_BLEED_CHECK_INTERVAL_SECONDS = 0.25;
type PointHoldRecord = {
  point: mod.CapturePoint;
  ownerId: number | undefined;
  known: boolean;
  listed: boolean;
  unknownSince?: number;
  missedGrowth?: number;
  uncertainSeconds?: number;
  heldSeconds: number;
  accountedAt: number;
};
const POINT_HOLD_MATURITY_SECONDS = 180;
const POINT_HOLD_PRESSURE_FACTOR = 3;
const POINT_HOLD_PRESSURE_EPSILON = 0.000001;
const POINT_HOLD_TICKET_EPSILON = 0.000000001;
// Objective ownership, hold durations, confidence bounds and ticket bleed.
class ObjectivePressure {
  get records(): ReadonlyMap<number, Readonly<PointHoldRecord>> { return this.pointRecords; }
  private readonly pointRecords = new Map<number, PointHoldRecord>();
  rosterCandidate = "";
  rosterSamples = 0;
  rosterSince = 0;
  rosterReadable = false;
  verifiedCount = 0;
  missingBound = 0;
  wasPartial = false;
  private possibleGrowth1 = 0;
  private possibleGrowth2 = 0;
  layoutPending = false;
  expectedPoints(): number {
    let fallback = 6;
    this.layoutPending = false;
    try {
      if (mod.IsCurrentMap(mod.Maps.Capstone)) return 6;
      if (
        [mod.Maps.Eastwood, mod.Maps.Abbasid, mod.Maps.Paradise, mod.Maps.Plaza, mod.Maps.Battery].some((m) =>
          mod.IsCurrentMap(m)
        )
      )
        return 5;
      // The two Aftermath layouts share a family. Use spatial anchors, never
      // a short enumeration, to identify the three-point Metro variant.
      if (mod.IsCurrentMap(mod.Maps.Aftermath)) {
        fallback = 5;
        this.layoutPending = true;
        const anchor = mod.GetCapturePoint(200);
        if (anchor != null && mod.IsValid(anchor) && mod.GetObjId(anchor) === 200) {
          const pos = mod.GetObjectPosition(anchor);
          if (matchesMapPosition(pos, [200, -117.91542, 220.7489, -2.21501])) {
            this.layoutPending = false;
            return 3;
          }
          if (matchesMapPosition(pos, [200, -570.7238, 53.9695, -143.9811])) {
            this.layoutPending = false;
            return 5;
          }
        }
      }
    } catch { /* retry below */ }
    // Neither an unrecognized map nor a short roster proves the Metro layout.
    this.layoutPending = true;
    return fallback;
  }
  restartPressure(now: number) {
    this.pointHoldTeam1Carry = this.pointHoldTeam2Carry = 0;
    this.holdState.lastTicketBleedTime = now;
    for (const r of this.pointRecords.values()) {
      r.accountedAt = now;
    }
  }
  hasUncertainGrowth(): boolean {
    return this.possibleGrowth1 !== 0 || this.possibleGrowth2 !== 0;
  }
  guaranteedDifference() {
    // Charge only the lead that survives the other side's maximum possible growth.
    const lead = this.team1 - this.team2;
    const raw = lead > 0
      ? Math.max(0, lead - this.possibleGrowth2)
      : Math.min(0, lead + this.possibleGrowth1);
    if (this.pointHoldPressureComplete) return raw;
    if (
      (!this.pointHoldRosterComplete && !this.missingBound) ||
      !this.rosterReadable ||
      this.pendingPointHoldLosses.size ||
      this.pointHoldLossOverflow
    )
      return undefined;
    let unknown = this.missingBound;
    for (const r of this.pointRecords.values()) {
      if (!r.listed || r.known) continue;
      if (
        r.unknownSince === undefined ||
        this.pointHoldPressureAt - r.unknownSince < 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS
      )
        return undefined;
      unknown++;
    }
    return Math.sign(raw) * Math.max(0, Math.abs(raw) - 2 * unknown);
  }
  clearRosterCandidate() {
    this.rosterCandidate = "";
    this.rosterSamples = 0;
    this.rosterSince = 0;
  }
  readonly pendingPointHoldLosses = new Set<mod.CapturePoint>();
  pointHoldLossOverflow = false;
  active = false;
  pointHoldRosterDirty = true;
  pointHoldRosterComplete = false;
  pointHoldRosterReadTime = -1;
  pointHoldPressureAt = -1;
  pointHoldPressureComplete = false;
  team1 = 0;
  team2 = 0;
  pointHoldTeam1Carry = 0;
  pointHoldTeam2Carry = 0;
  reset(): void {
    this.pointRecords.clear();
    this.clearRosterCandidate();
    this.rosterReadable = false;
    this.verifiedCount = this.expectedPoints();
    this.missingBound = 0;
    this.wasPartial = false;
    this.pendingPointHoldLosses.clear();
    this.pointHoldLossOverflow = false;
    this.active = false;
    this.pointHoldRosterDirty = true;
    this.pointHoldRosterComplete = false;
    this.pointHoldRosterReadTime = -1;
    this.pointHoldPressureAt = -1;
    this.pointHoldPressureComplete = false;
    this.team1 = 0;
    this.team2 = 0;
    this.pointHoldTeam1Carry = 0;
    this.pointHoldTeam2Carry = 0;
  }
  idOf(point: mod.CapturePoint): number | undefined {
    // Read the current ID even if the engine reused a previous handle.
    try {
      const id = mod.GetObjId(point);
      return Number.isFinite(id) && Number.isInteger(id) ? id : undefined;
    } catch (_error) {
      void _error;
      return undefined;
    }
  }
  advanceClock(record: PointHoldRecord, now: number): void {
    if (!this.active || !this.holdState.gameOngoing || !Number.isFinite(now) || now <= record.accountedAt)
      return;
    if (
      (!this.pointHoldRosterComplete && !this.missingBound) ||
      this.pendingPointHoldLosses.size ||
      this.pointHoldLossOverflow
    ) {
      record.accountedAt = now;
      return;
    }
    if (record.known && (record.ownerId === TEAM_1_ID || record.ownerId === TEAM_2_ID)) {
      record.heldSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, record.heldSeconds + now - record.accountedAt);
    } else if (!record.known && record.unknownSince !== undefined) {
      // Only accrue time that the other flags also earned. Never replay ticket loss.
      record.missedGrowth = (record.missedGrowth ?? 0) + (now - record.accountedAt);
    }
    record.accountedAt = now;
  }
  refreshRoster(now: number) {
    if (this.layoutPending) {
      const expected = this.expectedPoints();
      this.verifiedCount = Math.max(expected, this.pointRecords.size);
    }
    this.pointHoldRosterReadTime = now;
    this.pointHoldRosterDirty = false;
    this.pointHoldPressureAt = -1;
    this.pointHoldRosterComplete = false;
    this.rosterReadable = false;
    this.missingBound = 0;
    const found = new Map<number, mod.CapturePoint>();
    try {
      const points = mod.GetAllCapturePoints(),
        count = countPortalArray(points);
      if (!Number.isInteger(count) || count < 1) {
        this.clearRosterCandidate();
        return;
      }
      for (const index of portalIndices(count)) {
        const p = portalValue<mod.CapturePoint>(points, index);
        const id = this.idOf(p);
        if (id === undefined || found.has(id)) {
          this.clearRosterCandidate();
          return;
        }
        found.set(id, p);
      }
    } catch {
      this.clearRosterCandidate();
      roundFault("roster_read");
      return;
    }
    // Cross-check omissions against individually addressable objectives on the eight maps.
    for (const id of new Set([...OBJECTIVE_IDS, ...this.pointRecords.keys()])) {
      if (found.has(id)) continue;
      try {
        const p = mod.GetCapturePoint(id);
        if (p != null && mod.IsValid(p) && this.idOf(p) === id) found.set(id, p);
      } catch {
        /* Absent IDs may not have a handle. */
      }
    }
    for (const [id, p] of found) {
      const prior = this.pointRecords.get(id);
      if (prior) {
        prior.point = p;
        prior.listed = true;
        continue;
      }
      try {
        CapturePointSetup(p);
      } catch {
        roundFault("point_setup");
        this.clearRosterCandidate();
        return;
      }
      this.pointRecords.set(id, {
        point: p,
        ownerId: undefined,
        known: false,
        listed: true,
        heldSeconds: 0,
        accountedAt: now
      });
    }
    this.rosterReadable = true;
    this.pointHoldRosterComplete = found.size >= this.verifiedCount;
    for (const [id, r] of this.pointRecords) {
      r.listed = found.has(id);
      if (!r.listed) {
        r.known = false;
        if (r.unknownSince === undefined) r.unknownSince = now;
        this.pointHoldRosterComplete = false;
      }
    }
    if (this.pointHoldRosterComplete) this.verifiedCount = found.size;
  }
  // Reconcile stale IDs or unidentifiable loss events only after three clean
  // enumerations spanning two normal refresh intervals. Never replay missed bleed.
  reconcileRoster(now: number) {
    if (!this.rosterReadable) {
      this.clearRosterCandidate();
      return;
    }
    if (this.pointHoldRosterComplete && !this.pointHoldLossOverflow && !this.pendingPointHoldLosses.size) {
      if (this.wasPartial) {
        this.holdState.lastTicketBleedTime = now;
        this.wasPartial = false;
        roundFault("roster_full");
      }
      this.clearRosterCandidate();
      return;
    }
    const ids: number[] = [];
    for (const [id, r] of this.pointRecords) {
      if (!r.listed) continue;
      // ID stability is independent of a failed ownership read.
      ids.push(id);
    }
    if (!ids.length) {
      this.clearRosterCandidate();
      return;
    }
    const key = ids.sort((a, b) => a - b).join("/");
    if (this.rosterCandidate !== key) {
      this.rosterCandidate = key;
      this.rosterSince = now;
      this.rosterSamples = 1;
      return;
    }
    if (++this.rosterSamples < 3 || now - this.rosterSince < 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS) return;
    if (ids.length < this.verifiedCount) {
      // Count missing objectives against the apparent leader at maximum weight.
      // Keep advancing unaffected clocks across partial scans.
      if (!this.wasPartial) {
        this.wasPartial = true;
        this.pointHoldTeam1Carry = this.pointHoldTeam2Carry = 0;
        this.holdState.lastTicketBleedTime = now;
        roundFault("roster_partial_" + key);
      }
      if (this.pendingPointHoldLosses.size || this.pointHoldLossOverflow) {
        this.restartPressure(now);
        this.pendingPointHoldLosses.clear();
        this.pointHoldLossOverflow = false;
      }
      this.missingBound = this.verifiedCount - ids.length;
      return;
    }
    for (const [id, r] of this.pointRecords) {
      if (!r.listed) {
        this.pointRecords.delete(id);
        continue;
      }
      // An unmatched loss is ambiguous, but changing one ID need not
      // invalidate other continuously observed owners.
      // Preserve accrued time on unrelated flags after an unresolved event.
      r.accountedAt = now;
    }
    this.pointHoldTeam1Carry = this.pointHoldTeam2Carry = 0;
    this.holdState.lastTicketBleedTime = now;
    this.pendingPointHoldLosses.clear();
    this.pointHoldLossOverflow = false;
    this.wasPartial = false;
    this.verifiedCount = ids.length;
    this.pointHoldRosterComplete = true;
    this.clearRosterCandidate();
    roundFault("roster_recovered_" + key);
  }
  clearOwner(record: PointHoldRecord): void {
    record.heldSeconds = 0;
    record.ownerId = undefined;
    record.uncertainSeconds = 0;
    record.missedGrowth = 0;
    record.unknownSince = undefined;
    record.known = false;
    this.pointHoldPressureAt = -1;
  }
  noteLoss(point: mod.CapturePoint): void {
    if (!this.active || !this.holdState.gameOngoing) return;
    const id = this.idOf(point);
    const record = id === undefined ? undefined : this.pointRecords.get(id);
    if (record !== undefined) {
      this.clearOwner(record);
      return;
    }
    if (this.pendingPointHoldLosses.size < 32) this.pendingPointHoldLosses.add(point);
    else this.pointHoldLossOverflow = true;
    this.pointHoldRosterDirty = true;
    this.pointHoldPressureAt = -1;
    for (const current of this.pointRecords.values()) {
      current.known = false;
      current.missedGrowth = 0;
      current.unknownSince = undefined;
    }
  }
  updatePressure(now: number): void {
    if (
      !this.active ||
      !this.holdState.gameOngoing ||
      !Number.isFinite(now) ||
      this.pointHoldPressureAt === now
    )
      return;
    let team1 = 0;
    let team2 = 0;
    this.possibleGrowth1 = this.possibleGrowth2 = 0;
    let team1Owned = 0;
    let team2Owned = 0;
    let complete =
      this.pointHoldRosterComplete && !this.pointHoldLossOverflow && this.pendingPointHoldLosses.size === 0;
    for (const record of this.pointRecords.values()) {
      this.advanceClock(record, now);
      if (!record.known || !record.listed) {
        complete = false;
        continue;
      }
      const weight = 2 * Math.min(record.heldSeconds / POINT_HOLD_MATURITY_SECONDS, 1);
      const extra = Math.min(2 - weight, 2 * (record.uncertainSeconds ?? 0) / POINT_HOLD_MATURITY_SECONDS);
      if (record.ownerId === TEAM_1_ID) {
        team1 += weight;
        this.possibleGrowth1 += extra;
        team1Owned += 1;
      }
      if (record.ownerId === TEAM_2_ID) {
        team2 += weight;
        this.possibleGrowth2 += extra;
        team2Owned += 1;
      }
    }
    this.team1 = team1;
    this.team2 = team2;
    this.pointHoldPressureComplete = complete;
    this.pointHoldPressureAt = now;
    if (this.holdState.ticketBleedTeam1Owned !== team1Owned) {
      this.holdState.ticketBleedTeam1Owned = team1Owned;
      mod.SetVariable(mod.ObjectVariable(team(1), FlagsTeamVar), team1Owned);
    }
    if (this.holdState.ticketBleedTeam2Owned !== team2Owned) {
      this.holdState.ticketBleedTeam2Owned = team2Owned;
      mod.SetVariable(mod.ObjectVariable(team(2), FlagsTeamVar), team2Owned);
    }
  }
  begin(now: number): void {
    this.active = true;
    this.pointHoldTeam1Carry = 0;
    this.pointHoldTeam2Carry = 0;
    for (const record of this.pointRecords.values()) {
      record.ownerId = undefined;
      record.uncertainSeconds = 0;
      record.missedGrowth = 0;
      record.unknownSince = undefined;
      record.known = false;
      record.heldSeconds = 0;
      record.accountedAt = now;
    }
    this.pointHoldPressureAt = -1;
    this.refreshTicketBleedOwnership(now);
  }
  stop(): void {
    this.active = false;
    this.pointHoldTeam1Carry = 0;
    this.pointHoldTeam2Carry = 0;
  }
  receivingTeam(): number | undefined {
    const difference = this.guaranteedDifference();
    if (difference === undefined) return undefined;
    if (Math.abs(difference) <= POINT_HOLD_PRESSURE_EPSILON) return NEUTRAL_TEAM_ID;
    return difference > 0 ? TEAM_2_ID : TEAM_1_ID;
  }
  bleedTickets(): void {
    if (!this.active || !this.holdState.gameOngoing) return;
    const receivingTeamId = this.receivingTeam();
    if (receivingTeamId === undefined || receivingTeamId === NEUTRAL_TEAM_ID) return;
    const quantity = POINT_HOLD_PRESSURE_FACTOR * Math.abs(this.guaranteedDifference() ?? 0);
    const previousCarry = receivingTeamId === TEAM_1_ID ? this.pointHoldTeam1Carry : this.pointHoldTeam2Carry;
    const accumulated = previousCarry + quantity;
    const whole = Math.floor(accumulated + POINT_HOLD_TICKET_EPSILON);
    const carry = Math.max(0, accumulated - whole);
    if (receivingTeamId === TEAM_1_ID) this.pointHoldTeam1Carry = carry;
    else this.pointHoldTeam2Carry = carry;
    const remaining = receivingTeamId === TEAM_1_ID ? this.holdState.team1Score : this.holdState.team2Score;
    const loss = Math.min(whole, Math.max(0, Math.floor(remaining)));
    if (loss > 0) tickets.add(team(receivingTeamId), -loss);
  }
  // Preserve short gaps, but a long gap can only reduce the opponent's
  // guaranteed lead. It cannot earn points for an unobserved owner.
  private confirmOwner(record: PointHoldRecord, ownerId: number): void {
    const missed = record.missedGrowth ?? 0;
    const changed = record.ownerId !== undefined && record.ownerId !== ownerId;
    if (changed || ownerId === NEUTRAL_TEAM_ID) {
      record.heldSeconds = 0;
      record.uncertainSeconds = 0;
    } else if (record.ownerId === ownerId && missed <= 2 * TICKET_BLEED_MAX_INTERVAL_SECONDS) {
      record.heldSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, record.heldSeconds + missed);
    } else if (missed > 0) {
      record.uncertainSeconds = Math.min(POINT_HOLD_MATURITY_SECONDS, (record.uncertainSeconds ?? 0) + missed);
    }
    record.missedGrowth = 0;
    record.unknownSince = undefined;
    record.ownerId = ownerId;
    record.known = true;
  }
  refreshTicketBleedOwnership(now: number): void {
    if (!this.active || !this.holdState.gameOngoing || !Number.isFinite(now)) return;
    for (const record of this.pointRecords.values()) this.advanceClock(record, now);
    const scanned =
      this.pointHoldRosterDirty || now - this.pointHoldRosterReadTime >= TICKET_BLEED_MAX_INTERVAL_SECONDS;
    if (scanned) {
      this.refreshRoster(now);
    }
    for (const point of this.pendingPointHoldLosses) {
      const id = this.idOf(point);
      const record = id === undefined ? undefined : this.pointRecords.get(id);
      if (record !== undefined) {
        this.clearOwner(record);
        this.pendingPointHoldLosses.delete(point);
      }
    }
    for (const record of this.pointRecords.values()) {
      if (!record.listed) continue;
      let ownerId: number | undefined;
      try {
        const owner = mod.GetCurrentOwnerTeam(record.point);
        if (owner != null) ownerId = teamId(owner);
      } catch (_error) {
        void _error;
      }
      if (ownerId !== TEAM_1_ID && ownerId !== TEAM_2_ID && ownerId !== NEUTRAL_TEAM_ID) {
        if (record.unknownSince === undefined) record.unknownSince = now;
        record.known = false;
      } else {
        this.confirmOwner(record, ownerId);
      }
    }
    if (scanned) this.reconcileRoster(now);
    this.holdState.ticketBleedOwnershipDirty = false;
    this.holdState.lastTicketBleedOwnershipReadTime = now;
    this.pointHoldPressureAt = -1;
    this.updatePressure(now);
  }
  ticketBleedIntervalSeconds(receivingTeamId: number): number {
    const team1Receives = receivingTeamId === TEAM_1_ID;
    const receivingScore = team1Receives ? this.holdState.team1Score : this.holdState.team2Score;
    const opposingScore = team1Receives ? this.holdState.team2Score : this.holdState.team1Score;
    const receivingStart = team1Receives
      ? this.holdState.team1StartingScore
      : this.holdState.team2StartingScore;
    const opposingStart = team1Receives ? this.holdState.team2StartingScore : this.holdState.team1StartingScore;
    const receivingLoss = Math.max(0, Math.min(1, 1 - receivingScore / Math.max(1, receivingStart)));
    const opposingLoss = Math.max(0, Math.min(1, 1 - opposingScore / Math.max(1, opposingStart)));
    const interval =
      TICKET_BLEED_BASE_INTERVAL_SECONDS +
      TICKET_BLEED_RECEIVING_LOSS_WEIGHT * receivingLoss -
      TICKET_BLEED_OPPOSING_LOSS_WEIGHT * opposingLoss;
    return Math.max(TICKET_BLEED_MIN_INTERVAL_SECONDS, Math.min(TICKET_BLEED_MAX_INTERVAL_SECONDS, interval));
  }
  tick(now: number): void {
    if (!this.holdState.gameOngoing || !this.active || !Number.isFinite(now)) return;
    const checkTick = Math.floor(now / TICKET_BLEED_CHECK_INTERVAL_SECONDS);
    if (checkTick === this.holdState.lastTicketBleedTick) return;
    this.holdState.lastTicketBleedTick = checkTick;
    if (
      this.holdState.ticketBleedOwnershipDirty ||
      now - this.holdState.lastTicketBleedOwnershipReadTime >= TICKET_BLEED_MAX_INTERVAL_SECONDS
    ) {
      this.refreshTicketBleedOwnership(now);
    }
    this.updatePressure(now);
    let receivingTeamId = this.receivingTeam();
    if (receivingTeamId === undefined) return;
    if (receivingTeamId === NEUTRAL_TEAM_ID) {
      this.holdState.lastTicketBleedTime = now;
      return;
    }
    if (now - this.holdState.lastTicketBleedTime < this.ticketBleedIntervalSeconds(receivingTeamId)) return;
    if (this.holdState.lastTicketBleedOwnershipReadTime !== now) this.refreshTicketBleedOwnership(now);
    receivingTeamId = this.receivingTeam();
    if (receivingTeamId === undefined) return;
    if (receivingTeamId === NEUTRAL_TEAM_ID) {
      this.holdState.lastTicketBleedTime = now;
      return;
    }
    if (now - this.holdState.lastTicketBleedTime < this.ticketBleedIntervalSeconds(receivingTeamId)) return;
    this.holdState.lastTicketBleedTime = now; // Advance even when floor(carry+q) produces zero integer tickets.
    this.bleedTickets();
    Scoreboard(); // P3 keeps its own music and checks end immediately after this tick.
  }
  holdClock() {
    const owner = this;
    return {
      lastTicketBleedTick: -1,
      lastTicketBleedTime: 0,
      lastTicketBleedOwnershipReadTime: -1,
      ticketBleedTeam1Owned: -1,
      ticketBleedTeam2Owned: -1,
      ticketBleedOwnershipDirty: true,
      get gameOngoing() {
        return owner.active;
      },
      get team1Score() {
        return mod.GetVariable(mod.ObjectVariable(team(1), TeamScoreTeamVar)) as number;
      },
      get team2Score() {
        return mod.GetVariable(mod.ObjectVariable(team(2), TeamScoreTeamVar)) as number;
      },
      get team1StartingScore() {
        return mod.GetVariable(mod.ObjectVariable(team(1), StartingScoreTeamVar)) as number;
      },
      get team2StartingScore() {
        return mod.GetVariable(mod.ObjectVariable(team(2), StartingScoreTeamVar)) as number;
      }
    };
  }
  holdState = this.holdClock();
  prepare() {
    this.reset();
    this.holdState = this.holdClock();
    this.refreshRoster(0);
  }
  start() {
    const sampled = teamTime();
    const now = Number.isFinite(sampled) ? sampled : 0;
    this.begin(now);
    // @ai initDefense
    this.holdState.lastTicketBleedTime = now;
  }
  ownershipChanged(point: mod.CapturePoint, captured: boolean) {
    this.noteLoss(point);
    if (captured) this.pointHoldRosterDirty = true;
    this.holdState.ticketBleedOwnershipDirty = true;
  }
}
const pressure = new ObjectivePressure();

