// Request-only support trial. 18EUB input/ray pattern. Smoke and artillery trial. Recon remains simulated.
const SUPPORT_COST_PT = {
  smoke: 1500, // 煙幕
  recon: 2500, // 偵察
  artillery: 5000 // 砲撃
} as const;
const slOptions = ["sr_art", "sr_smoke", "sr_spot"];
const slNames = ["artillery", "combined", "recon"];
const slReadyStrings = slOptions.map((k) => k + "_ready"),
  slTimeStrings = [...slOptions.map((k) => k + "_time"), "sr_dense_time", "sr_impact_time"];
const slCancelId = slOptions.length,
  slMenuOrder = [1, 0, 2, slCancelId];
const SM_DELAY = 3,
  SM_GAP = 1;
function slSmoke(c: number) {
  return c === 1;
}
const REQUEST12_FREE = true;
const slPrices = slOptions.map((_, c) =>
  REQUEST12_FREE
    ? 0
    : c === 0
      ? SUPPORT_COST_PT.artillery
      : c === 2
        ? SUPPORT_COST_PT.recon
        : SUPPORT_COST_PT.smoke
);
