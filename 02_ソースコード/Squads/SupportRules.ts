// Released support: smoke and artillery only.
const SUPPORT_COST_PT = {
  smoke: 1500, // 煙幕
  recon: 2500, // 偵察
  artillery: 5000 // 砲撃
} as const;
const slOptions = ["sr_art", "sr_smoke"];
const slNames = ["artillery", "smoke"];
const slReadyStrings = slOptions.map((k) => k + "_ready"),
  slTimeStrings = [...slOptions.map((k) => k + "_time"), "sr_dense_time", "sr_impact_time"];
const slCancelId = slOptions.length,
  slMenuOrder = [1, 0, slCancelId];
const SM_DELAY = 8,
  SM_GAP = 1;
function slSmoke(c: number) {
  return c === 1;
}
function slProhibited(c: number): boolean {
  return (c === 0 || slSmoke(c)) && mod.IsCurrentMap(mod.Maps.Subsurface) === true;
}
const REQUEST12_FREE = false;
const slPrices = slOptions.map((_, c) =>
  REQUEST12_FREE
    ? 0
    : c === 0
      ? SUPPORT_COST_PT.artillery
      : c === 2
        ? SUPPORT_COST_PT.recon
        : SUPPORT_COST_PT.smoke
);
