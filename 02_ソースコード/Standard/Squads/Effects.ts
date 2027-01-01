type SMVariant = "airburst" | "cluster" | "upgraded";
type SMHandle = {
  at: number[];
  index: number;
  failure?: string;
  raw: mod.Object | undefined;
  fx?: mod.VFX;
  id?: number;
  enabled: boolean;
  skip?: boolean;
};
type SMGroup = {
  variant: SMVariant | "artillery";
  choice: number;
  trace?: SmokeTrace;
  serial: number;
  items: SMHandle[];
  until: number;
  attempts: number;
};
const smGroups = new Set<SMGroup>();
function smClean(group: SMGroup, t: number, reason: string) {
  const remaining: SMHandle[] = [],
    ids = group.items.map((h) => h.id ?? null);
  let stopErrors = 0;
  for (const h of group.items) {
    if (h.skip) continue;
    if (h.enabled && h.fx != null)
      try {
        mod.EnableVFX(h.fx, false);
        h.enabled = false;
      } catch {
        stopErrors++;
      }
    if (h.raw == null) {
      remaining.push(h);
      continue;
    }
    try {
      mod.UnspawnObject(h.raw);
    } catch {
      remaining.push(h);
    }
  }
  group.items = remaining;
  group.attempts++;
  if (!remaining.length || group.attempts >= 3 || reason === "round_end") smGroups.delete(group);
  else group.until = t + 1;
  slLog(group.variant === "artillery" ? "art_cleanup" : "smoke_cleanup", {
    n: group.serial,
    c: group.choice,
    variant: group.variant,
    reason,
    attempt: group.attempts,
    pending: remaining.length,
    ids,
    stopErrors
  });
}
function smTick(t: number) {
  for (const group of smGroups)
    if (t >= group.until) smClean(group, t, "limit");
    else if (group.trace) smTrack(group, t);
}
function smReset() {
  smokeSamples = 0;
  for (const group of smGroups) smClean(group, 0, "round_end");
}
