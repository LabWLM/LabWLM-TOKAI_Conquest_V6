// SquadScore only. Adapted from dev.71's team-scoped accounts and private HUD.
type SquadAccount = { points: number };
// Team-scoped squad accounts, score receipts, membership and private HUD.
class SquadScores {
  wallet(key: string, allowEmpty = false) {
    if (allowEmpty && !this.accounts.has(key)) this.accounts.set(key, { points: 0 });
    return this.accounts.get(key);
  }
  debit(account: SquadAccount, ledger: SQBucket, cost: number) {
    account.points -= cost;
    ledger.spent += cost;
  }
  refund(account: SquadAccount, ledger: SQBucket, cost: number, previous = account.points + cost) {
    account.points = previous;
    ledger.refund += cost;
  }
  private readonly accounts = new Map<string, SquadAccount>();
  readonly views = new Map<
    number,
    { player: mod.Player; widget: mod.UIWidget; points: number; choice: number; seconds: number; privateKey?: string; privateAlpha?: number }
  >();
  get squadDeparted(): ReadonlySet<number> { return this.departedIds; }
  private readonly departedIds = new Set<number>();
  get squadOwners(): ReadonlyMap<number, mod.Player> { return this.ownersById; }
  private readonly ownersById = new Map<number, mod.Player>();
  readonly members = new Map<number, string>();
  readonly squadMissing = new Set<number>();
  readonly squadPendingUI = new Set<number>();
  private activeRound = false;
  get live(): boolean { return this.activeRound; }
  setRoundActive(value: boolean): void { this.activeRound = value; }
  recordUiError(): void { ++this.sqE[2]; }
  private squadSecond = -1;
  squadAwaitingDeploy(id: number): boolean {
    try {
      const p = this.ownersById.get(id),
        key = this.members.get(id);
      if (!p || !key || this.departedIds.has(id) || !mod.IsPlayerValid(p) || mod.GetObjId(p) !== id)
        return false;
      if (mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== false) return false;
      const side = initialTeam(p);
      return side === 0 || key.startsWith(side + "/");
    } catch {
      return false;
    }
  }
  expireVacantSquads() {
    if (!this.accounts.size && !this.sqHandles.size) return;
    const occupied = new Set<string>();
    for (const key of this.members.values()) occupied.add(key);
    slVacant(occupied);
    for (const [key, account] of this.accounts)
      if (!occupied.has(key)) {
        this.sqBucket(key).x += account.points;
        this.accounts.delete(key);
      }
    for (const key of this.sqHandles.keys())
      if (!occupied.has(key)) {
        this.sqHandles.delete(key);
        this.sqText.delete(key);
        for (const [alias, bound] of this.sqAliases) if (bound === key) this.sqAliases.delete(alias);
      }
  }
  readonly sqSummary = new Map<string, SQBucket>();
  readonly sqHandles = new Map<string, mod.Squad>();
  readonly sqAliases = new Map<string, string>();
  readonly sqText = new Map<string, string>();
  private sqF = [0, 0, 0];
  private sqG = [0, 0, 0];
  private sqD = [0, 0, 0];
  private sqZ = [0, 0, 0, 0, 0, 0];
  private sqE = [0, 0, 0, 0];
  private sqP = [0, 0, 0];
  private sqM = [0, 0, 0];
  private sqW = [0, 0, 0, 0];
  sqSample: SQHuman | undefined;
  private sqSkips = [0, 0, 0, 0];
  private sqDraw = [0, 0, 0];
  private sqSerial = 0;
  sqBucket(q: string) {
    let c = this.sqSummary.get(q);
    if (!c) {
      c = { f: [0, 0, 0], g: [0, 0, 0], p: [0, 0, 0], x: 0, spent: 0, refund: 0 };
      this.sqSummary.set(q, c);
    }
    return c;
  }
  sqWho(p: mod.Player, id: number) {
    try {
      const m = mixSeen.get(id);
      if (m && (m.p === p || mod.Equals(m.p, p) === true)) return m.ai === true ? 1 : m.ai === false ? 0 : 2;
    } catch {
      ++this.sqE[0];
    }
    return 2;
  }
  sqStart() {
    this.sqSummary.clear();
    this.sqHandles.clear();
    this.sqAliases.clear();
    this.sqSerial = 0;
    this.sqF = [0, 0, 0];
    this.sqG = [0, 0, 0];
    this.sqD = [0, 0, 0];
    this.sqZ = [0, 0, 0, 0, 0, 0];
    this.sqE = [0, 0, 0, 0];
    this.sqSkips = [0, 0, 0, 0];
    this.sqDraw = [0, 0, 0];
    this.sqText.clear();
    this.sqScan();
  }
  sqScan() {
    this.sqP = [0, 0, 0];
    this.sqM = [0, 0, 0];
    this.sqW = [0, 0, 0, 0];
    this.sqSample = undefined;
    for (const c of this.sqSummary.values()) c.p = [0, 0, 0];
  }
  sqEmit(r: number, n: number, k: string) {
    if (k === "S") return;
    try {
      console.log(
        "[SQ2] " +
          JSON.stringify({
            r,
            n,
            live: this.live ? 1 : 0,
            f: this.sqF,
            g: this.sqG,
            d: this.sqD,
            z: this.sqZ,
            p: this.sqP,
            m: this.sqM,
            w: this.sqW,
            e: this.sqE,
            o: this.sqSkips,
            j: this.sqDraw
          })
      );
      if (this.sqSample)
        console.log(
          "[SQ2H] " +
            JSON.stringify({
              r,
              n,
              q: this.sqSample.q,
              s: this.sqSample.s,
              a: this.sqSample.a,
              valid: this.sqSample.valid,
              v: this.sqSample.v,
              ui: this.sqSample.ui,
              xy: this.sqSample.xy
            })
        );
      for (const [q, c] of this.sqSummary) {
        const v = this.accounts.get(q)?.points ?? 0,
          x = c.x,
          spent = c.spent,
          refund = c.refund;
        const stamp = [v, x, spent, refund].join("/"),
          residual = c.g[0] + c.g[1] + c.g[2] + refund - spent - v - x;
        if (k !== "E" && !c.p[0] && ((!c.f[0] && !c.f[1] && !c.f[2]) || c.last === stamp)) continue;
        console.log(
          "[SQ2A] " + JSON.stringify({ r, n, q, f: c.f, g: c.g, v, x, spent, refund, residual, p: c.p })
        );
        c.last = stamp;
      }
    } catch {
      ++this.sqE[3];
    }
  }
  sqResolve(side: number, squad: mod.Squad, raw: unknown, p: mod.Player, probe: SQProbe) {
    const tag = side + "/";
    let text = "";
    probe.a = typeof raw;
    if (typeof raw === "string") text = raw.trim();
    else if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0) text = String(raw);
    else if (raw != null && typeof raw === "object") {
      try {
        if (mod.IsType(raw, mod.Types.PortalEnum)) probe.a = "PortalEnum";
      } catch {}
    }
    if (text.length > 48 || text === "[object Object]" || text === "undefined" || text === "null") text = "";
    const code = text ? tag + text : "";
    const named = typeof raw === "string" && !!text && !/^\d+$/.test(text);
    if (code && this.sqAliases.has(code)) {
      const key = this.sqAliases.get(code)!;
      if (!named && this.sqHandles.has(key) && mod.Equals(squad, this.sqHandles.get(key)) !== true) {
        probe.s = "alias_conflict";
        return;
      }
      this.sqHandles.set(key, squad);
      if (named) this.sqText.set(key, text);
      probe.s = "ok";
      return key;
    }
    if (!code) {
      probe.s = "verify_handle";
      const prior = this.members.get(mod.GetObjId(p));
      if (prior && prior.startsWith(tag) && this.sqHandles.has(prior)) {
        try {
          if (mod.Equals(squad, this.sqHandles.get(prior)) === true) {
            probe.s = "handle";
            return prior;
          }
        } catch {}
      }
      if (mod.Equals(squad, mod.GetSquad(p)) !== true) return;
    }
    for (const [key, ref] of this.sqHandles) {
      if (!key.startsWith(tag) || (named && this.sqText.has(key) && this.sqText.get(key) !== text)) continue;
      try {
        if (mod.Equals(squad, ref) === true) {
          if (code) this.sqAliases.set(code, key);
          if (named) this.sqText.set(key, text);
          probe.s = code ? "alias" : "handle";
          return key;
        }
      } catch {}
    }
    if (!code && this.sqHandles.size >= 96) {
      probe.s = "handle_limit";
      return;
    }
    const key = code || tag + "@" + ++this.sqSerial;
    this.sqHandles.set(key, squad);
    if (named) this.sqText.set(key, text);
    if (code) this.sqAliases.set(code, key);
    probe.s = code ? "ok" : "handle";
    return key;
  }
  readKey(player: mod.Player, probe: SQProbe): string | null | undefined {
    try {
      probe.s = "player";
      if (!mod.IsPlayerValid(player)) return;
      probe.s = "team";
      const side = initialTeam(player);
      if (side !== 1 && side !== 2) return;
      probe.s = "get";
      const squad = mod.GetSquad(player);
      if (squad == null) {
        probe.s = "none";
        return null;
      }
      probe.s = "valid";
      const valid = mod.IsValid(squad);
      probe.valid = valid === true ? 1 : 0;
      if (!valid) {
        probe.s = "invalid";
        return null;
      }
      probe.s = "name";
      let raw: unknown;
      try {
        raw = mod.GetSquadName(squad);
      } catch {
        ++this.sqE[1];
        probe.a = "throw";
      }
      const fail = probe.a === "throw";
      const key = this.sqResolve(side, squad, raw, player, probe);
      if (fail) probe.a = "throw";
      return key;
    } catch {
      ++this.sqE[1];
      probe.s += "_throw";
      return;
    }
  }
  credit(player: mod.Player, delta: number) {
    if (!Number.isFinite(delta) || delta <= 0) return;
    let kind = 2,
      reject = 5,
      counted = false;
    try {
      const id = mod.GetObjId(player);
      kind = this.sqWho(player, id);
      if (!this.live) {
        reject = 0;
        return;
      }
      if (!Number.isInteger(id) || id < 0 || this.departedIds.has(id)) {
        reject = 1;
        return;
      }
      const owner = this.ownersById.get(id);
      if (owner && owner !== player && mod.Equals(owner, player) !== true) {
        reject = 2;
        return;
      }
      const probe = { s: "", a: "-" };
      const key = this.readKey(player, probe),
        prior = this.members.get(id);
      if (key === undefined) {
        if (probe.s === "team") reject = 3;
        return;
      }
      if (key === null) {
        reject = 4;
        if (prior && !this.squadAwaitingDeploy(id)) {
          this.members.delete(id);
          this.reconcileSquadScores(false);
        }
        return;
      }
      const c = this.sqBucket(key);
      c.f[kind] += delta;
      this.members.set(id, key);
      this.ownersById.set(id, player);
      this.squadMissing.delete(id);
      const account = this.accounts.get(key);
      if (account) account.points += delta;
      else this.accounts.set(key, { points: delta });
      counted = true;
      c.g[kind] += delta;
      if (prior && prior !== key) this.reconcileSquadScores(false);
    } catch {
      ++this.sqE[1];
    } finally {
      this.sqF[kind] += delta;
      if (counted) this.sqG[kind] += delta;
      else {
        this.sqD[kind] += delta;
        this.sqZ[reject] += delta;
      }
    }
  }
  clearSquadScoreView(id: number) {
    const name = "ConquestSquadScore_" + id;
    if (!this.views.delete(id) && !this.squadPendingUI.has(id)) return;
    this.squadPendingUI.add(id);
    try {
      if (mod.HasUIWidgetWithName(name)) {
        const widget = find(name);
        try {
          mod.SetUIWidgetVisible(widget, false);
        } catch {}
        mod.DeleteUIWidget(widget);
      }
      this.squadPendingUI.delete(id);
    } catch {}
  }
  displaySquadScore(player: mod.Player, id: number, h: SQHuman) {
    const name = "ConquestSquadScore_" + id;
    const points = h.v ?? -1;
    try {
      const req = h.q ? slBusy.get(h.q) : undefined;
      const displayNow = req || g81Done.has(id) ? slNow() : 0;
      const remaining = req && req.epoch === initialEpoch ? Math.ceil(req.due - displayNow) : 0;
      const seconds = req?.art?.index
        ? req.art.index
        : remaining > 0
          ? Math.min(req ? slDelay(req.choice) : 0, remaining)
          : 0;
      const choice =
        req && seconds
          ? req.art?.index
            ? slOptions.length + 1
            : req.sm?.burstAt !== undefined
              ? slOptions.length
              : req.choice
          : -1;
      const personal = req || g81Done.has(id) ? g81PersonalLabel(player, id, h.q, req, remaining, displayNow) : undefined;
      const privateKey = personal ? personal.key + ":" + (personal.arg ?? "") : undefined;
      const privateAlpha = personal?.alpha;
      const wide = !!personal || !!seconds;
      const size = () => mod.CreateVector(wide ? 411 : 214, 32, 0);
      const text = () =>
        personal ? (personal.arg === undefined ? message(mod.stringkeys[personal.key]) : message(mod.stringkeys[personal.key], personal.arg)) :
        seconds
          ? message(mod.stringkeys[slTimeStrings[choice]], points, seconds)
          : message(mod.stringkeys.squad_score, points >= 0 ? points : "--");
      h.ui = "has";
      let view = this.views.get(id);
      if (
        view &&
        (view.player === player || mod.Equals(view.player, player)) &&
        mod.HasUIWidgetWithName(name)
      ) {
        if (view.points !== points || view.choice !== choice || view.seconds !== seconds ||
            view.privateKey !== privateKey || view.privateAlpha !== privateAlpha) {
          if ((!!view.privateKey || !!view.seconds) !== wide) mod.SetUIWidgetSize(view.widget, size());
          if (view.privateAlpha !== privateAlpha) {
            mod.SetUITextAlpha(view.widget, privateAlpha ?? 1);
            mod.SetUIWidgetBgAlpha(view.widget, 0.72 * (privateAlpha ?? 1));
          }
          h.ui = "update";
          mod.SetUITextLabel(view.widget, text());
          view.points = points;
          view.choice = choice;
          view.seconds = seconds;
          view.privateKey = privateKey;
          view.privateAlpha = privateAlpha;
          ++this.sqDraw[1];
        }
      } else {
        this.clearSquadScoreView(id);
        h.ui = "cleanup";
        if (this.squadPendingUI.has(id)) return;
        this.squadPendingUI.add(id);
        if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
        h.ui = "add";
        mod.AddUIText(name, mod.CreateVector(340, 286, 0), size(), mod.UIAnchor.BottomLeft, text(), player);
        h.ui = "find";
        const widget = find(name);
        if (widget == null) return;
        view = { player, widget, points, choice, seconds, privateKey, privateAlpha };
        this.views.set(id, view);
        this.squadPendingUI.delete(id);
        ++this.sqDraw[0];
        h.ui = "style";
        try {
          mod.SetUIWidgetVisible(widget, true);
          mod.SetUIWidgetDepth(widget, mod.UIDepth.AboveGameUI);
          mod.SetUITextSize(widget, 19);
          mod.SetUITextColor(widget, mod.CreateVector(1, 1, 1));
          mod.SetUITextAlpha(widget, privateAlpha ?? 1);
          mod.SetUITextAnchor(widget, mod.UIAnchor.Center);
          mod.SetUIWidgetBgFill(widget, mod.UIBgFill.Solid);
          mod.SetUIWidgetBgColor(widget, BLACK());
          mod.SetUIWidgetBgAlpha(widget, 0.72 * (privateAlpha ?? 1));
        } catch {
          ++this.sqE[2];
        }
      }
      h.ui = "read";
      try {
        let visible = mod.GetUIWidgetVisible(view.widget);
        if (visible === false) {
          ++this.sqDraw[2];
          mod.SetUIWidgetVisible(view.widget, true);
          visible = mod.GetUIWidgetVisible(view.widget);
        }
        h.ui = visible === true ? "visible" : visible === false ? "hidden" : "unknown";
        if (!this.sqSample) {
          const pos = mod.GetUIWidgetPosition(view.widget);
          h.xy = [
            mod.XComponentOf(pos),
            mod.YComponentOf(pos),
            mod.GetUITextSize(view.widget),
            mod.GetUITextAlpha(view.widget)
          ];
        }
      } catch {
        ++this.sqE[2];
      }
    } catch {
      ++this.sqE[2];
      h.ui += "_throw";
      this.clearSquadScoreView(id);
    }
  }
  reconcileSquadScores(draw: boolean) {
    if (!this.live) return;
    try {
      if (draw) this.sqScan();
      const roster = mod.GetAllPlayers(),
        count = mod.CountOf(roster);
      if (!Number.isInteger(count) || count < 0) {
        ++this.sqE[0];
        return;
      }
      const present = new Set<number>();
      let complete = true;
      for (const i of portalIndices(count))
        try {
          const player = portalValue<mod.Player>(roster, i);
          if (!mod.IsPlayerValid(player)) {
            complete = false;
            ++this.sqSkips[0];
            continue;
          }
          const id = mod.GetObjId(player);
          if (!Number.isInteger(id) || id < 0) {
            complete = false;
            ++this.sqSkips[0];
            continue;
          }
          if (this.departedIds.has(id)) {
            ++this.sqSkips[1];
            continue;
          }
          if (present.has(id)) {
            ++this.sqSkips[2];
            continue;
          }
          const owner = this.ownersById.get(id);
          if (owner && owner !== player && mod.Equals(owner, player) !== true) {
            complete = false;
            ++this.sqSkips[3];
            continue;
          }
          present.add(id);
          this.ownersById.set(id, player);
          const probe: SQProbe = { s: "", a: "-" };
          const key = this.readKey(player, probe);
          this.squadMissing.delete(id);
          if (key) this.members.set(id, key);
          else if (key === null && !this.squadAwaitingDeploy(id)) this.members.delete(id);
          if (!draw) continue;
          const kind = this.sqWho(player, id);
          ++this.sqP[kind];
          if (key) {
            ++this.sqM[kind];
            ++this.sqBucket(key).p[kind];
          }
          if (kind !== 0) {
            this.clearSquadScoreView(id);
            continue;
          }
          const h: SQHuman = {
            q: key ?? null,
            v: key ? (this.accounts.get(key)?.points ?? 0) : null,
            s: probe.s,
            a: probe.a,
            valid: probe.valid,
            ui: "init"
          };
          this.displaySquadScore(player, id, h);
          ++this.sqW[0];
          ++this.sqW[h.ui === "visible" ? 1 : h.ui === "hidden" ? 2 : 3];
          if (!this.sqSample) this.sqSample = h;
        } catch {
          complete = false;
          ++this.sqE[0];
        }
      if (draw) for (const id of this.views.keys()) if (!present.has(id)) this.clearSquadScoreView(id);
      if (draw && complete)
        for (const id of this.ownersById.keys())
          if (!present.has(id)) {
            if (this.squadAwaitingDeploy(id)) {
              this.squadMissing.delete(id);
              continue;
            }
            if (!this.squadMissing.has(id)) {
              this.squadMissing.add(id);
              continue;
            }
            this.squadMissing.delete(id);
            this.members.delete(id);
            this.ownersById.delete(id);
          }
      this.expireVacantSquads();
    } catch {
      ++this.sqE[0];
    }
  }
  tick(now: number) {
    if (!this.live || !Number.isFinite(now) || this.squadSecond === Math.floor(now)) return;
    this.squadSecond = Math.floor(now);
    for (const id of this.squadPendingUI) this.clearSquadScoreView(id);
    this.reconcileSquadScores(true);
  }
  join(player: mod.Player, id: number) {
    try {
      const prior = this.ownersById.get(id);
      if (prior && mod.Equals(prior, player) !== true) {
        this.clearSquadScoreView(id);
        this.members.delete(id);
        this.expireVacantSquads();
      }
      this.squadMissing.delete(id);
      this.ownersById.set(id, player);
      this.departedIds.delete(id);
    } catch {}
  }
  leave(id: number) {
    slLeave(id);
    this.departedIds.add(id);
    this.members.delete(id);
    this.squadMissing.delete(id);
    this.ownersById.delete(id);
    this.clearSquadScoreView(id);
    if (this.accounts.size) {
      this.reconcileSquadScores(false);
      this.expireVacantSquads();
    }
  }
  reset() {
    slReset();
    this.activeRound = false;
    this.squadSecond = -1;
    this.sqStart();
    this.accounts.clear();
    this.ownersById.clear();
    this.departedIds.clear();
    this.members.clear();
    this.squadMissing.clear();
    for (const id of this.squadPendingUI) this.clearSquadScoreView(id);
    for (const id of this.views.keys()) this.clearSquadScoreView(id);
  }
  balance(q: string) {
    return this.accounts.get(q)?.points ?? 0;
  }
  canPay(q: string, c: number) {
    if (slProhibited(c)) return false;
    const cost = slPrices[c],
      balance = this.balance(q);
    return (
      Number.isSafeInteger(cost) &&
      cost > 0 &&
      Number.isFinite(balance) &&
      balance >= cost
    );
  }
}
const squadScores = new SquadScores();

type SQProbe = { s: string; a: string; valid?: number };
type SQHuman = SQProbe & { q: string | null; v: number | null; ui: string; xy?: number[] };
type SQBucket = {
  f: number[];
  g: number[];
  p: number[];
  x: number;
  spent: number;
  refund: number;
  last?: string;
};

