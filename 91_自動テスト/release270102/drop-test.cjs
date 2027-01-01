// ver270102 標準BOTの分隊支援。開発版から node 91_自動テスト/release270102/drop-test.cjs [対象ディレクトリ]
// 対象を指定する場合は script.ts と strings.json を含む同じディレクトリを渡す。
// 模擬SDKで発行要求を検証する。実機での描画、実際の補給・損害の成立までは判定しない。
// Petra support.cjs の一部を改変。MITライセンスは lib/LICENSE に同梱。
"use strict";
const assert = require("node:assert/strict");
const {fixture} = require("./lib/world.cjs");
const cases = [];
const {resolve} = require("node:path");
function suite(target) {
  const {world, strings} = fixture(target);
  const test = (name, run) => cases.push([name, run]);
  const choices = [
    [0, "sr_art", "砲撃", 5000],
    [1, "sr_smoke", "煙幕支援", 1500],
    [2, "sr_supply", "弾薬補給", 1000],
    [3, "sr_apc", "装甲輸送車", 3500],
    [4, "sr_jb2", "JB-2ロケット", 10000]
  ];

  function settled(w) {
    for (const k of ["slAccepted", "slBusy", "slReserved", "slRays"]) assert.equal(w.api[k].size, 0, k);
    assert.equal(w.wallet?.points ?? 0, w.openingBalance - w.ledger.spent + w.ledger.refund, "残高と収支");
    assert.deepEqual(w.W.faults, []);
  }
  function empty(w) {
    settled(w);
    for (const k of ["apcJobs", "supplyCrates", "dropFxLive"]) assert.equal(w.api[k].size, 0, k);
    assert.deepEqual([...w.objs.values()].map(x => x.prefab), [], "残留オブジェクト");
  }
  function untouched(w) {
    empty(w);
    assert.equal(w.ledger.spent, 0);
    assert.equal(w.ledger.refund, 0);
    assert.equal(w.events("accepted").length, 0);
    assert.equal(w.W.ammo.length + w.W.spawnCalls.length + w.W.dmg.length, 0);
  }
  function refunded(w, n) {
    empty(w);
    const cost = 3500;
    assert.equal(w.ledger.spent, cost);
    assert.equal(w.ledger.refund, cost);
    assert.deepEqual(w.events("refund").map(r => [r.n, r.cost]), [[n,cost]]);
    assert.equal(w.events("complete").length, 0);
    assert.equal(w.vehicles.length, 0);
  }
  const slots = (w, id) => w.W.ammo.filter(x => x.id === id).map(x => x.slot).sort();
  const four = ["GadgetOne", "PrimaryWeapon", "SecondaryWeapon", "Throwable"];
  const five = ["GadgetOne", "GadgetTwo", "PrimaryWeapon", "SecondaryWeapon", "Throwable"];
  const human = (w, id, options) => w.add(id, 1, 85, 0, options);

  test("開閉・価格・名称・ボタン解放だけでは選択しない", async () => {
    const w = await world();
    w.cancel();
    assert(!w.op().menu);
    w.open();
    assert.deepEqual(Array.from(w.api.slPrices), choices.map(item => item[3]));
    for (const [c,key,title,price] of choices) {
      assert.equal(w.api.slOptions[c], key);
      assert.equal(strings[key], title);
      const label = w.widgets.get(w.op().menu + "_text" + c).msg;
      assert.equal(label.msg, key + "_cost");
      assert.equal(label.a[0], price);
      assert(strings[label.msg].includes(title));
      w.api.slButton(w.L, w.button(c), w.mod.UIButtonEvent.ButtonUp);
      assert.equal(w.op().pick, -1);
    }
    w.press(w.api.slCancelId);
    assert(!w.op().menu);
    untouched(w);
  });

  for (const noWallet of [true, false]) {
    test((noWallet ? "口座未作成" : "残高0") + "では5種すべて拒否", async () => {
      const w = await world({points:0, noWallet});
      assert.equal(w.wallet === undefined, noWallet);
      w.open();
      for (const [c, key, title, price] of choices) {
        assert.equal(w.button(c).on,false,title);
        const label = w.widgets.get(w.op().menu + "_text" + c).msg;
        assert.equal(label.msg,key + "_short");
        assert.deepEqual(label.a,[price,price]);
        // 無効なボタンのイベントが届いても、実処理が拒否すること。
        w.press(c);
        assert.equal(w.op().pick,-1);
        assert(w.op().menu);
      }
      w.press(w.api.slCancelId);
      await w.elapsed(1);
      assert.equal(w.events("select").length,0);
      assert.equal(w.wallet === undefined,noWallet);
      untouched(w);
    });
  }

  for (const [c, key, title, price] of choices) {
    test(title + " 残高不足から価格ちょうどに更新", async () => {
      const w = await world({points:price - 1});
      w.open();
      assert.equal(w.button(c).on, false);
      const short = w.widgets.get(w.op().menu + "_text" + c).msg;
      assert.equal(short.msg, key + "_short");
      assert.deepEqual(short.a, [price,1]);
      w.press(c);
      assert.equal(w.op().pick, -1);
      assert.equal(w.wallet.points, price - 1);
      w.wallet.points = price;
      await w.elapsed(0.5);
      assert.equal(w.button(c).on, true);
      w.press(c);
      assert.equal(w.op().pick, c);
      w.cancel();
      assert.equal(w.wallet.points, price);
      assert.equal(w.ledger.spent, 0);
      assert.equal(w.events("accepted").length, 0);
    });

    test(title + " 残高ちょうどで1回のみ受理し決済", async () => {
      const w = await world({points:price});
      const receipt = await w.order(c);
      assert.equal(receipt.cost,price);
      assert.equal(w.wallet.points,0);
      assert.equal(w.ledger.spent,price);
      await w.elapsed(24);
      const completed = w.events("complete").filter(r => r.n === receipt.n);
      assert.equal(completed.length,1);
      const result = completed[0];
      assert.equal(result.cost,price);
      assert.equal(result.c,c);
      if (c === 0) {
        assert.equal(result.effect,"artillery");
        assert.equal(result.shells,8);
        assert.equal(result.fx,8);
      }
      if (c === 1) {
        assert.equal(result.effect,"smoke_fx");
        assert.equal(result.cluster,5);
      }
      assert.equal(w.ledger.refund,0);
      assert.equal(w.wallet.points,0);
      settled(w);
      w.open();
      assert.equal(w.button(c).on,false);
      w.press(c);
      assert.equal(w.op().pick,-1);
      assert.equal(w.events("accepted").length,1);
    });

    test(title + " 照会中に残高が尽きると受付拒否", async () => {
      const w = await world({points:price});
      await w.select(c);
      w.click();
      assert.equal(w.api.slReserved.size,1);
      w.wallet.points = 0;
      await w.elapsed(1);
      assert.equal(w.api.slReserved.size + w.api.slAccepted.size + w.api.slBusy.size,0);
      assert.equal(w.events("accepted").length,0);
      assert.equal(w.ledger.spent + w.ledger.refund,0);
      assert.equal(w.wallet.points,0);
    });

    test(title + " 照準中と照会中の取消・遅着応答", async () => {
      const w = await world();
      await w.select(c);
      w.cancel();
      assert.equal(w.op().pick,-1);
      assert(!w.op().dot);
      await w.select(c);
      w.click();
      assert.equal(w.api.slReserved.size, 1);
      assert.equal(w.rays.length, 1);
      w.cancel();
      assert.equal(w.api.slReserved.size, 0);
      await w.elapsed(12);
      assert.equal(w.events("late").length, 1);
      untouched(w);
    });

    test(title + " 照準外れは無課金・再要求可能", async () => {
      const w = await world();
      w.L.aim.y = 0.02;
      await w.select(c);
      w.click();
      await w.elapsed(0.5);
      assert.equal(w.events("miss").length, 1);
      untouched(w);
      w.L.aim.y = -0.02;
      await w.order(c);
      assert.equal(w.wallet.points, w.openingBalance-price);
    });

    test(title + " 受付時に登録失敗なら消費を残さない", async () => {
      const w = await world();
      await w.select(c);
      // JSのSet登録で障害を注入。元スクリプトや支援設定は書き換えない。
      let failures = 0;
      w.api.slAccepted.add = () => { failures++; throw new Error("register"); };
      try { w.click(); await w.elapsed(0.5); }
      finally { delete w.api.slAccepted.add; }
      assert.equal(failures, 1);
      assert.deepEqual(w.events("refund").map(r => [r.c,r.cost,r.stage]), [[c,price,"register"]]);
      assert.deepEqual(w.events("failed").map(r => [r.c,r.cost,r.stage]), []);
      assert.equal(w.ledger.spent,price);
      assert.equal(w.ledger.refund,price);
      assert.equal(w.events("accepted").length,0);
      await w.elapsed(12);
      empty(w);
    });

    test(title + " 受付後の連打・右クリック・ラウンド終了", async () => {
      const w = await world();
      await w.order(c);
      w.click(); w.click(); w.cancel();
      assert(!w.op().menu);
      assert.equal(w.api.slAccepted.size,1);
      assert.equal(w.events("accepted").length,1);
      assert.equal(w.ledger.spent,price);
      await w.elapsed(c === 4 ? 6.5 : 3.5);
      if (c >= 2) assert(w.objs.size > 0);
      w.api.slReset();
      await w.elapsed(12);
      empty(w);
      assert.equal(w.W.ammo.length + w.W.spawnCalls.length + w.W.dmg.length,0);
      assert.equal(w.events("complete").length,0);
    });
  }

  test("弾薬補給 味方・半径・端末保護・再補給・消滅", async () => {
    const w = await world();
    human(w, 2, {terminal:true});
    human(w, 3, {terminal:"unknown"});
    human(w, 4, {terminal:"error"});
    human(w, 5);
    w.add(6,2,85,0);
    w.add(7,1,92,0);
    human(w,8,{ai:true});
    human(w,9,{down:true});
    human(w,10,{alive:false});
    human(w,11,{veh:true});
    const accepted = await w.order(2);
    await w.elapsed(3.5);
    assert([...w.objs.values()].some(o => o.prefab === "CrateAmmo_01" && o.pos.y > 1));
    assert.equal(w.W.ammo.length,0);
    await w.elapsed(3.5);
    assert.equal(w.api.supplyCrates.size,1);
    assert.deepEqual(w.events("complete").map(r => [r.n, r.effect]),[[accepted.n, "supply"]]);
    for (const id of [2,3,4]) assert.deepEqual(slots(w,id), four);
    assert.deepEqual(slots(w,5),five);
    assert.equal(w.W.ammo.length,17);
    assert(w.W.ammo.every(r => r.amount === 999));
    w.W.ammo.length = 0;
    await w.elapsed(17);
    assert.equal(w.W.ammo.length,0);
    await w.elapsed(4);
    assert.equal(w.W.ammo.length,17);
    await w.elapsed(70);
    empty(w);
  });

  test("弾薬補給 全書込例外時は成功通知せず5秒後に再試行", async () => {
    const w = await world();
    const p = human(w,2,{noAmmo:true});
    await w.order(2);
    await w.elapsed(7);
    assert.deepEqual(slots(w,2),five);
    assert(!w.W.msgs.includes("sr_supply_got"));
    p.noAmmo = false;
    w.W.ammo.length = 0;
    await w.elapsed(3);
    assert.equal(w.W.ammo.length,0);
    await w.elapsed(2);
    assert.deepEqual(slots(w,2),five);
    assert.equal(w.W.msgs.filter(k => k === "sr_supply_got").length,1);
    settled(w);
  });

  test("弾薬補給 書込中の所有者交代で残りを中止", async () => {
    const w = await world();
    const p = human(w,2);
    const write = w.mod.SetInventoryMagazineAmmo;
    w.mod.SetInventoryMagazineAmmo = (target, slot, amount) => {
      write(target,slot,amount);
      w.api.squadScores.squadOwners.set(p.id, {...p});
    };
    await w.order(2);
    await w.elapsed(6.35);
    assert.equal(w.W.ammo.length,1);
    assert(!w.W.msgs.includes("sr_supply_got"));
  });

  test("地下では補給のみ・屋内の再投下で旧箱を回収", async () => {
    const w = await world({roof:10, subsurface:true});
    human(w,2);
    w.open();
    for (const c of [0,1,3,4]) assert.equal(w.button(c).on,false);
    assert.equal(w.button(2).on,true);
    w.press(w.api.slCancelId);
    await w.order(2);
    await w.elapsed(7);
    const first = [...w.api.supplyCrates][0];
    assert(Math.abs(first.at[1]) < 0.01);
    assert.deepEqual(slots(w,2),five);
    await w.order(2);
    await w.elapsed(7);
    assert.equal(w.api.supplyCrates.size,1);
    assert(!w.api.supplyCrates.has(first));
    assert.equal(w.wallet.points,48000);
    assert.deepEqual(slots(w,2),five);
    w.api.slReset();
    empty(w);
  });

  test("装甲輸送車 代替車種・撃破時の回収", async () => {
    const w = await world({types:["Flyer60"]});
    const accepted = await w.order(3);
    await w.elapsed(16);
    assert.deepEqual(w.W.spawnCalls,["Marauder","Vector","Flyer60"]);
    assert.deepEqual(w.vehicles.map(v => v.vt),["Flyer60"]);
    assert.equal([...w.objs.values()].find(o => o.prefab === "VehicleSpawner").auto,false);
    assert.deepEqual(w.events("complete").map(r => [r.n,r.effect]),[[accepted.n,"apc"]]);
    assert.equal(w.wallet.points,46500);
    await w.api.OnVehicleDestroyed(w.vehicles.pop());
    await w.elapsed(1);
    empty(w);
  });

  test("装甲輸送車 全車種失敗で残高復元", async () => {
    const w = await world({types:[]});
    const {n} = await w.order(3);
    await w.elapsed(22);
    assert.deepEqual(w.W.spawnCalls,["Marauder","Vector","Flyer60"]);
    assert(w.W.msgs.includes("sr_apc_failed"));
    refunded(w,n);
  });

  test("装甲輸送車 屋根あり・遅延生成なし", async () => {
    const w = await world({roof:10});
    const {n} = await w.order(3);
    await w.elapsed(2);
    assert(w.W.msgs.includes("sr_apc_roof"));
    refunded(w,n);
    await w.elapsed(15);
    assert.equal(w.W.spawnCalls.length,0);
    refunded(w,n);
  });

  test("装甲輸送車 2台上限と撃破後の再利用", async () => {
    const w = await world();
    for (let i = 0; i < 2; i++) {
      await w.order(3);
      await w.elapsed(14);
      w.vehicles[i].pos.x = 500 + i * 50;
    }
    w.open();
    w.press(3);
    await w.elapsed(1);
    assert(w.W.msgs.includes("sr_apc_limit"));
    assert.equal(w.wallet.points,43000);
    assert.equal(w.vehicles.length,2);
    assert.equal(w.events("accepted").length,2);
    await w.api.OnVehicleDestroyed(w.vehicles.pop());
    await w.elapsed(1);
    await w.order(3);
    await w.elapsed(14);
    assert.equal(w.vehicles.length,2);
    assert.equal(w.wallet.points,39500);
    settled(w);
  });

  test("JB-2 対象・減衰・車両・味方同乗・連続利用", async () => {
    const w = await world();
    w.add(2,2,90,0);
    w.add(3,2,103,0);
    w.add(4,2,115,0);
    const ally = human(w,5);
    w.add(6,2,85,3,{ai:true});
    w.add(7,2,85,0,{alive:false});
    const passenger = w.add(8,2,85,0,{veh:true});
    w.vehicles.push({id:900,pos:w.V(85,0,0),team:2,crew:[passenger]},
      {id:901,pos:w.V(85,0,0),team:1,crew:[]},
      {id:902,pos:w.V(85,0,0),team:2,crew:[ally]});
    for (let i=0;i<2;i++) {
      const {n} = await w.order(4);
      await w.elapsed(6.5);
      assert.equal(w.W.dmg.length,0);
      const fx = [...w.objs.values()];
      assert(fx.some(o => o.prefab.includes("Launch_SmokeTrail") && o.moved > 3));
      assert(fx.some(o => o.prefab === "WorldIcon" && o.owner === 1));
      await w.elapsed(4.5);
      assert.deepEqual(w.W.dmg.map(d => d.t.id).sort((a,b) => a-b),[2,3,6,900]);
      const byId = new Map(w.W.dmg.map(d => [d.t.id,d]));
      assert.equal(byId.get(2).n,300);
      assert.equal(byId.get(2).g,w.L);
      assert(byId.get(3).n > 40 && byId.get(3).n < 300);
      assert.equal(byId.get(900).n,1500);
      assert(!w.W.calls.some(c => c[0] === "ApplyAreaImpulseAndDamage"));
      assert.deepEqual(w.events("complete").filter(r => r.n === n).map(r => [r.effect,r.errors]),[["jb2",0]]);
      w.W.dmg.length = 0;
    }
    assert.equal(w.wallet.points,30000);
    await w.elapsed(20);
    empty(w);
  });

  test("JB-2 受付後に同じIDの所有者交代なら攻撃者を継承しない", async () => {
    const w = await world();
    w.add(2,2,85,0);
    await w.order(4);
    w.api.rosterOwners.set(1, {player:{...w.L}});
    await w.elapsed(11);
    assert.equal(w.W.dmg.length,1);
    assert.equal(w.W.dmg[0].g,undefined);
    settled(w);
  });

}
(async () => {
  assert(process.argv.length <= 3, "引数は対象ディレクトリ1つまで");
  const target = process.argv[2] ? resolve(process.argv[2])
    : resolve(__dirname,"../../01_Portalアップロード用/標準BOT_通常用");
  suite(target);
  let failed = 0;
  for (const [name,run] of cases) {
    try { await run(); console.log("PASS " + name); }
    catch (e) { failed++; console.error("FAIL " + name + "\n" + e.stack); }
  }
  console.log("標準BOT 有料分隊支援 " + (cases.length - failed) + "/" + cases.length);
  if (failed) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
