// ---- 分隊支援（共通） ----

// 調整用: 分隊支援の消費ポイント
const SUPPORT_COST_PT = {
  supply: 1000, // 弾薬補給
  apc: 3500, // 装甲輸送車
  jb2: 10000, // JB-2ロケット
  smoke: 1500, // 煙幕
  artillery: 5000 // 砲撃
} as const;

// ---- 分隊支援（弾薬補給） ----

// 調整用: 弾薬補給(投下から消滅まで、その場にいる味方の弾薬を補給)
const SUPPLY = {
  delay: 6, // 要請から着地までの秒数
  fall: 3, // そのうち箱が落ちてくる演出の秒数
  height: 60, // 落下開始の高さ(m)
  life: 90, // 箱が残る秒数
  radius: 6, // 補給できる距離(m)
  cooldown: 20 // 同じ人が次に補給を受けられるまでの秒数
};

// ---- 分隊支援（装甲輸送車） ----

// 調整用: 装甲輸送車。types は上から順に試し、そのマップで出せない車両なら次へ進む
const APC = {
  delay: 8, // 要請から投下までの秒数
  types: [mod.VehicleList.Marauder, mod.VehicleList.Vector, mod.VehicleList.Flyer60],
  lift: 3, // 地面からの出現高さ(m)
  perTeam: 2, // 1陣営が同時に持てる台数
  verifySeconds: 2, // 車両が出たかを確認する秒数
  abandonSeconds: 90, // 放置と見なすまでの秒数
  abandonRadius: 60 // この距離に人がいれば放置と見なさない(m)
};

// ---- 分隊支援（JB-2 ロケット） ----

// 調整用: JB-2ロケット。敵だけにダメージが入る(味方・自分・味方車両は0)
const JB2 = {
  delay: 10, // 要請から着弾までの秒数
  damage: 300, // 中心部で敵兵が受けるダメージ(兵士の体力は通常100)
  edgeDamage: 40, // 範囲の端で敵兵が受けるダメージ
  vehicleDamage: 1500, // 中心部で敵車両が受けるダメージ
  vehicleEdgeDamage: 300, // 範囲の端で敵車両が受けるダメージ
  core: 10, // ダメージが減らない中心部の半径(m)
  radius: 25, // ダメージが届く半径(m)。core より大きくする
  flight: 4, // 飛んでくる演出の秒数
  distance: 350, // 飛んでくる水平距離(m)
  height: 250, // 飛んでくる高さ(m)
  audible: 250, // 飛来音が聞こえる距離(m)
  fxScale: 4 // 爆発の見た目の大きさ
};
// ---- 分隊支援（煙幕・砲撃） ----
// 煙幕：要請から着弾までの秒数と、発射の間隔（秒）
const SM_DELAY = 8,
  SM_GAP = 1;
// slOptions が支援の種類です。番号（choice）は 0 砲撃、1 煙幕、2 弾薬補給、3 装甲輸送車、4 JB-2。
// 支援を増やすときは、slOptions・slNames・slMenuOrder・slPrices と strings.json に追加します。
// ============================================================

const SL_SUPPLY = 2,
  SL_APC = 3,
  SL_JB2 = 4;

const slOptions = ["sr_art", "sr_smoke", "sr_supply", "sr_apc", "sr_jb2"];
const slNames = ["artillery", "smoke", "supply", "apc", "jb2"];

const slReadyStrings = slOptions.map((k) => k + "_ready"),
  slTimeStrings = [...slOptions.map((k) => k + "_time"), "sr_dense_time", "sr_impact_time"];

const slCancelId = slOptions.length,
  slMenuOrder = [SL_SUPPLY, 1, SL_APC, 0, SL_JB2, slCancelId];

function slDelay(c: number) {
  return c === SL_SUPPLY ? SUPPLY.delay : c === SL_APC ? APC.delay : c === SL_JB2 ? JB2.delay : c === 1 ? SM_DELAY : ART.delay;
}
function slSmoke(c: number) {
  return c === 1;
}

function slProhibited(c: number): boolean {
  return (c === 0 || slSmoke(c) || c === SL_APC || c === SL_JB2) && mod.IsCurrentMap(mod.Maps.Subsurface) === true;
}

const slPrices = [
  SUPPORT_COST_PT.artillery, SUPPORT_COST_PT.smoke, SUPPORT_COST_PT.supply,
  SUPPORT_COST_PT.apc, SUPPORT_COST_PT.jb2
];
