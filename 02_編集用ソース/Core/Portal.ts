import * as modlib from "modlib";
// A Portal array is a handle, not a JavaScript iterable. Iterate native index
// ranges; defer each SDK read until its turn, including inside per-item guards.
function portalIndices(count: number) {
  const length = Number.isInteger(count) && count > 0 && count <= 0xffffffff ? count : 0;
  return new Array<never>(length).keys();
}
function portalValue<T>(items: mod.Array, index: number): T {
  return mod.ValueInArray(items, index) as T;
}


function matchesMapPosition(p: mod.Vector, expected: number[]): boolean {
  const x = mod.XComponentOf(p),
    y = mod.YComponentOf(p),
    z = mod.ZComponentOf(p);
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(z) &&
    Math.abs(x - expected[1]) <= 2 &&
    Math.abs(y - expected[2]) <= 2 &&
    Math.abs(z - expected[3]) <= 2
  );
}
function numberOrZero(value: any): number {
  if (value === undefined || value === null) return 0;
  return mod.IsType(value, mod.Types.Number) ? value : 0;
}

function valueInArrayIfPresent(values: any, index: number): any {
  if (values === undefined || values === null || !Number.isInteger(index) || index < 0) return undefined;
  if (!mod.IsType(values, mod.Types.Array)) return undefined;
  if (index >= mod.CountOf(values)) return undefined;
  return mod.ValueInArray(values, index);
}
function team(id: number): mod.Team {
  return mod.GetTeam(id);
}
function teamId(teamValue: mod.Team): number {
  return mod.GetObjId(teamValue);
}
function countPortalArray(array: mod.Array): number {
  return mod.CountOf(array);
}

function isRuntimeSoldierAvailable(player: any): boolean {
  if (!mod.IsPlayerValid(player)) return false;
  const marker = mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar));
  return marker === undefined || marker === null || !mod.Equals(marker, false);
}

function AppendToArray(Value: string) {
  mod.SetVariable(AppendGlobalVar, mod.AppendToArray(mod.GetVariable(AppendGlobalVar), Value));
}
function initialHuman(player: mod.Player): boolean | undefined {
  try {
    if (!mod.IsPlayerValid(player) || mod.GetVariable(mod.ObjectVariable(player, CustomAIPlayerVar)) === true)
      return false;
    const ai = mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier);
    return ai === true ? false : ai === false ? true : undefined;
  } catch {
    return undefined;
  }
}
function teamTime(): number {
  try {
    return mod.GetMatchTimeElapsed();
  } catch {
    return NaN;
  }
}
function initialTeam(player: mod.Player): number {
  try {
    const team = mod.GetTeam(player);
    if (team == null) return 0;
    if (mod.Equals(team, mod.GetTeam(1))) return 1;
    if (mod.Equals(team, mod.GetTeam(2))) return 2;
  } catch {
    return 0;
  }
  return 0;
}
