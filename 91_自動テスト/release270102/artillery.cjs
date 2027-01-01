// node artillery.cjs <script.ts と strings.json を収めたフォルダ>
// 模擬SDKの発行要求とゲーム通知を検査。実機の命中・キル成立は判定しない。
"use strict";
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const vm = require("node:vm");

// world.cjs が公開していないゲームイベントも同じ仮想時計で呼ぶ。
// このロードだけ VM の入口を拡張し、既存ファイルや本体、価格、時計は変更しない。
function withEvents(target) {
  const filename = require.resolve("./lib/world.cjs");
  const local = createRequire(filename);
  class Game extends vm.Script {
    runInNewContext(sandbox, options) {
      const api = super.runInNewContext(sandbox, options);
      api.events = vm.runInContext(
        "modlib.getPlayerCondition = () => ({});" +
        "({OnPortalGadgetFireStart,OnPortalGadgetFireStop,OnPortalGadgetAimStart,OnPortalGadgetAimStop," +
        "OnPlayerUIButtonEvent,OnPlayerDamaged,OnPlayerDied,OnPlayerEarnedKill,PlayerKillsPlayerVar})",
        sandbox
      );
      return api;
    }
  }
  const fixtureModule = { exports: {} };
  const load = vm.compileFunction(readFileSync(filename, "utf8"), ["module","require"], { filename });
  load(fixtureModule, key => key === "node:vm" ? { Script: Game } : local(key));
  return fixtureModule.exports.fixture(target);
}

const PRICE = 5000;
const Q = "1/Alpha";
const hud = (w, p = w.L) => w.widgets.get("ConquestSquadScore_" + p.id)?.msg;
function right(w) {
  w.api.events.OnPortalGadgetAimStart(w.L);
  w.api.events.OnPortalGadgetAimStop(w.L);
}
function left(w) {
  w.api.events.OnPortalGadgetFireStart(w.L);
  w.api.events.OnPortalGadgetFireStop(w.L);
}
async function choose(w) {
  const e = w.api.events;
  e.OnPortalGadgetFireStart(w.L);
  assert(!w.op().menu);
  e.OnPortalGadgetFireStop(w.L);
  const b = w.button(0);
  assert.equal(b.on, true);
  for (const edge of ["ButtonDown","ButtonUp"]) e.OnPlayerUIButtonEvent(w.L,b,w.mod.UIButtonEvent[edge]);
  assert.equal(w.op().pick,0);
  await w.elapsed(1);
  assert(w.op().dot);
}
function untouched(w) {
  for (const k of ["slBusy","slAccepted","slReserved","slRays"]) assert.equal(w.api[k].size,0,k);
  assert.equal(w.wallet.points,w.openingBalance);
  assert.equal(w.ledger.spent,0);
  assert.equal(w.events("accepted").length,0);
  assert.equal(w.W.dmg.length,0);
}

async function run(target) {
  const {world} = withEvents(target);
  const cases = [];
  const test = (name, fn) => cases.push([name,fn]);
  test("4999ptでは砲撃を選択できない", async () => {
    const w = await world({points:PRICE-1});
    assert.equal(w.api.slPrices[0],PRICE);
    w.open();
    assert.equal(w.button(0).on,false);
    w.press(0);
    assert.equal(w.op().pick,-1);
    untouched(w);
  });
  for (const pending of [false,true]) {
    test((pending ? "照準応答待ち" : "照準選択中") + "の右取消で未課金", async () => {
      const w = await world({points:PRICE});
      await choose(w);
      if (pending) {
        left(w);
        assert.equal(w.api.slRays.size,1);
      }
      right(w);
      await w.elapsed(1);
      assert.equal(w.op().pick,-1);
      assert(!w.op().dot);
      untouched(w);
    });
  }

  async function request() {
    const w = await world({points:PRICE});
    const mate = w.add(2,1,0,0,{squad:w.L.squad});
    w.api.squadScores.members.set(mate.id,Q);
    await choose(w);
    left(w);
    await w.elapsed(0.3);
    const req = w.api.slBusy.get(Q);
    assert(req && req.art);
    assert.equal(req.giver81.p,w.L);
    assert.equal(req.giver81.owner,w.api.rosterOwners.get(w.L.id));
    assert.equal(req.cost,PRICE);
    assert.equal(req.due - req.art.accepted,12);
    assert.equal(w.wallet.points,0);
    assert.equal(w.ledger.spent,PRICE);
    right(w);
    assert.equal(w.api.slBusy.get(Q),req);
    assert.equal(w.events("accepted").length,1);
    assert.equal(hud(w).msg,"g81_wait");
    assert.equal(hud(w,mate).msg,"sr_art_time");
    return {w,req,mate};
  }
  test("同IDの所有者交代で砲撃の帰属と個人表示を引き継がない", async () => {
    const {w,req} = await request();
    const [x,,z] = req.art.spots[0].axis;
    w.add(3,2,x,z);
    w.api.rosterOwners.set(w.L.id,{player:{...w.L}});
    await w.elapsed(20);
    assert.equal(w.W.dmg.length,0);
    assert(!hud(w)?.msg.startsWith("g81_"));
    assert.equal(w.api.slBusy.size,0);
  });

  for (const expected of [0,1,2]) {
    test("5000pt・8発・個人の戦果表示 " + expected + "件", async () => {
      const {w,req,mate} = await request();
      const [x,,z] = req.art.spots[0].axis;
      const targets = [w.add(3,2,x,z), w.add(4,2,x+0.2,z)];
      w.add(5,1,x,z);
      w.add(6,2,x,z,{veh:true});
      w.add(7,2,x,z,{down:true});
      const events = w.api.events;
      const pending = [];
      const original = w.mod.DealDamage;
      w.mod.NotEqualTo = (a,b) => a !== b;
      w.mod.IsType = (n,type) => type === "Types.Number" && Number.isFinite(n);
      w.api.playerScores.initializeCounters(w.L);
      // ダメージ要求と死亡を全件通知し、ゲームのキル確定通知だけを変える。
      w.mod.DealDamage = (p,amount,giver) => {
        original(p,amount,giver);
        if (!targets.includes(p)) return;
        pending.push(events.OnPlayerDamaged(p,giver,"Explosion",{}));
        p.alive = false;
        pending.push(events.OnPlayerDied(p,giver,"Explosion",{}));
        if (targets.indexOf(p) < expected) events.OnPlayerEarnedKill(giver,p,"Explosion",{});
      };
      await w.elapsed(11);
      assert.equal(w.W.dmg.length,0);
      await w.elapsed(1.5);
      assert.equal(hud(w).msg,"g81_active");
      assert.equal(hud(w,mate).msg,"sr_impact_time");
      assert.deepEqual(w.W.dmg.map(hit=>hit.t.id).sort(),[3,4]);
      for (const hit of w.W.dmg) {
        assert.equal(hit.g,w.L);
        assert.equal(hit.n,100);
      }
      await Promise.all(pending);
      await w.elapsed(7);
      assert.equal(req.art.index,8);
      assert.equal(w.api.slBusy.size,0);
      assert.equal(w.api.slAccepted.size,0);
      assert.equal(w.ledger.spent,PRICE);
      assert.equal(w.W.dmg.length,2);
      assert.equal(w.W.vars.get(w.mod.ObjectVariable(w.L,events.PlayerKillsPlayerVar)),expected);
      assert.equal(hud(w).msg,["g81_done","g81_done_one","g81_done_many"][expected]);
      if (expected === 2) assert.deepEqual(hud(w).a,[2]);
      assert.equal(hud(w,mate).msg,"squad_score");
      await w.elapsed(3.5);
      assert.equal(hud(w).msg,"squad_score");
    });
  }
  let failed = 0;
  for (const [name, fn] of cases) {
    try { await fn(); console.log("PASS " + name); }
    catch (e) { failed++; console.error("FAIL " + name + "\n" + e.stack); }
  }
  console.log("標準BOT 有料砲撃 " + (cases.length - failed) + "/" + cases.length);
  if (failed) process.exitCode = 1;
}

assert.equal(process.argv.length,3,"node artillery.cjs <検査対象フォルダ>");
run(resolve(process.argv[2])).catch(e => {console.error(e); process.exitCode = 1;});
