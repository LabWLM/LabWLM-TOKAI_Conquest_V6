type DefCase = {
  id: number;
  cp: number;
  side: number;
  t: number;
  n: number;
  home: number;
  ok: number;
  last: string;
  first: string;
  leave: number;
  steps: number;
  trail: (number | string)[][];
};
const defOpen = new Map<number, DefCase>();
const defCounts = new Map<string, number[]>();
let defSeq = 0,
  defErrors = 0;
function defLogReset() {
  defOpen.clear();
  defCounts.clear();
  defSeq = 0;
  defErrors = 0;
}
function defLogGap(cp: number) {
  const r = defOpen.get(cp);
  if (r) r.ok = -1;
}
function defNew(cp: number, side: number, t: number): DefCase {
  const r = {
    id: ++defSeq,
    cp,
    side,
    t,
    n: -1,
    home: -1,
    ok: -1,
    last: "",
    first: "none",
    leave: -1,
    steps: 0,
    trail: []
  };
  defOpen.set(cp, r);
  return r;
}
function defRound(x: number) {
  return Math.round(x * 10) / 10;
}
function defGroup(r: DefCase) {
  return r.leave >= 0 ? "leave" : r.first;
}
function defClose(r: DefCase, t: number, result: "held" | "retaken" | "lost" | "end") {
  if (!defOpen.delete(r.cp)) return;
  const group = defGroup(r),
    key = r.side + "." + group;
  let bins = defCounts.get(key);
  if (!bins) {
    bins = [0, 0, 0, 0];
    defCounts.set(key, bins);
  }
  ++bins[["held", "retaken", "lost", "end"].indexOf(result)];
  try {
    console.log(
      "[P3OUT] " +
        JSON.stringify({
          id: r.id,
          cp: r.cp,
          side: r.side,
          t: defRound(r.t),
          dt: defRound(t - r.t),
          neutral: r.n,
          group,
          first: r.first,
          leave: r.leave,
          steps: r.steps,
          trail: r.trail,
          result
        })
    );
  } catch {
    ++defErrors;
  }
}
function defLogOwner(f: DefenseFlag, side: number, t: number) {
  try {
    const r = defOpen.get(f.id) ?? (f.side ? defNew(f.id, f.side, t) : undefined);
    if (!r) return;
    if (!side) {
      r.n = defRound(t - r.t);
      r.ok = -1;
      return;
    }
    if (side !== r.side) defClose(r, t, "lost");
    else if (r.n >= 0) defClose(r, t, "retaken");
  } catch {
    ++defErrors;
  }
}
function defLogSample(f: DefenseFlag, t: number) {
  let r = defOpen.get(f.id);
  try {
    const s = contests.get(f.id);
    if (s?.mode && s.at === t) {
      if (!r) {
        r = defNew(f.id, s.side, t);
        if (!f.side) r.n = 0;
      }
      if (s.side !== r.side) {
        r.ok = -1;
        return;
      }
      r.ok = -1;
      if (r.n < 0 && r.home < 0) r.home = s.sign > 0 ? 0 : 1;
      if (r.first === "none") r.first = s.mode;
      if (s.mode === "leave" && r.leave < 0) r.leave = defRound(t - r.t);
      const key = (r.n < 0 ? "O" : "N") + s.mode;
      if (r.last === key) return;
      r.last = key;
      const step = [
        defRound(t - r.t),
        key,
        defRound(s.eta),
        defRound(s.travel),
        s.alive,
        s.danger,
        Math.round(s.p * 1000)
      ];
      r.trail[Math.min(r.steps++, 5)] = step;
      return;
    }
    if (!r || r.n >= 0 || r.home < 0) return;
    const last = r.ok;
    r.ok = -1;
    if (
      f.side !== r.side ||
      !pressure.records.get(f.id)?.listed ||
      !mod.Equals(mod.GetCurrentOwnerTeam(f.point), mod.GetTeam(r.side))
    )
      return;
    const p = mod.GetCaptureProgress(f.point);
    if (!Number.isFinite(p) || p < 0 || p > 1 || Math.abs(p - r.home) > 0.001) return;
    const players = mod.GetPlayersOnPoint(f.point);
    for (const index of portalIndices(mod.CountOf(players))) {
      const unit = portalValue<mod.Player>(players, index);

      if (!mod.IsPlayerValid(unit) || initialTeam(unit) !== r.side) return;
    }
    if (last >= 0 && t - last >= 2 && t - last <= CONTEST.gap) defClose(r, t, "held");
    else r.ok = t;
  } catch {
    defLogGap(f.id);
    ++defErrors;
  }
}
function defLogEnd(t: number) {
  try {
    for (const r of defOpen.values()) defClose(r, t, "end");
  } catch {
    ++defErrors;
  }
}
function defLogTotals(stage: number) {
  try {
    if (!defSeq && !defErrors) return;
    console.log(
      "[P3OUT-SUM] " +
        JSON.stringify({
          stage,
          n: defSeq,
          bins: Array.from(defCounts),
          open: Array.from(defOpen.values(), (r) => [r.id, r.cp, r.side, defGroup(r), defRound(r.t), r.n]),
          errors: defErrors
        })
    );
  } catch {
    ++defErrors;
  }
}
