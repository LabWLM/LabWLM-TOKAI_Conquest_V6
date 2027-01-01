// Based on Petra world.cjs and support.cjs. MIT license included in this directory.
// ver270102向けの改変。仮想時計で本体を読み込み、価格も遅延も上書きしない。
"use strict";
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const ts = require("../../../93_同梱ライブラリ/typescript");
const { Script } = require("node:vm");
const assert = require("node:assert/strict");
function fixture(target) {
  const read = (name) => readFileSync(join(target, name), "utf8").replace(/^\uFEFF/, "");
  const strings = JSON.parse(read("strings.json"));
  const src = read("script.ts").replace(/^import .*modlib.*$/m, "const modlib = {};").replace(/^export /gm, "");
  const {outputText} = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  });
  const entry = new Script(outputText + `
  ;({slTick,slAimStart,slStop,slButton,slFireStart,OnRayCastHit,OnRayCastMissed,
     OnVehicleDestroyed,squadScores,playerScores,rosterOwners,mixSeen,slOps,slReset,slPrices,slOptions,
     slCancelId,supplyCrates,apcJobs,dropFxLive,slBusy,slAccepted,slReserved,slRays,
     GameOngoingGlobalVar,RuntimeSoldierAvailablePlayerVar})`, {filename: join(target,"script.ts")});

  function seeded(n) {
    let a = n >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function load(extra) {
    const random = seeded(extra.seed ?? 1);
    let clock = 1e6;
    const timers = [];
    let seq = 0;
    const enumP = (n) => new Proxy({}, { get: (_, k) => (typeof k === "string" ? n + "." + k : undefined) });
    const W = { players: [], vars: new Map(), logs: [], calls: [], faults: [], msgs: [], dmg: [], ammo: [] };
    const teams = [0, 1, 2].map((id) => ({ team: id, id }));
    const V = (x, y, z) => ({ x, y, z });
    const base = {
      Wait: (s) => new Promise((r) => timers.push({ t: clock + Math.max(s * 1000, 33), n: seq++, r })),
      GetMatchTimeElapsed: () => (clock - 1e6) / 1000,
      AllPlayers: () => [...W.players],
      GetAllPlayers: () => [...W.players],
      CountOf: (a) => a.length,
      ValueInArray: (a, i) => a[i],
      IsPlayerValid: (p) => !!p && W.players.includes(p),
      GetObjId: (o) => o.id,
      Equals: (a, b) => a === b,
      IsValid: (o) => o != null && !o.dead,
      GetTeam: (x) => (typeof x === "number" ? teams[x] : teams[x.side]),
      GetSquad: (p) => p.squad,
      ObjectVariable: (o, n) => "o" + o.id + "/" + n,
      GlobalVariable: (n) => "g" + n,
      GetVariable: (k) => W.vars.get(k),
      SetVariable: (k, v) => W.vars.set(k, v),
      GetSoldierState: (p, s) => {
        const k = s.split(".")[1];
        if (k === "IsAISoldier") return p.ai;
        if (k === "IsAlive") return p.alive ?? false;
        if (k === "IsManDown" || k === "IsInVehicle") return !!p[k];
        if (k === "GetPosition") return p.pos;
        if (k === "EyePosition") return p.pos;
        return 0;
      },
      CreateVector: V,
      XComponentOf: (v) => v.x,
      YComponentOf: (v) => v.y,
      ZComponentOf: (v) => v.z,
      DistanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
      GetObjectPosition: (p) => p.pos ?? V(0, 0, 0),
      IsInventorySlotActive: (p) => (p.nullInv ? null : false),
      IsCurrentMap: () => false,
      ...extra.mod?.(W, teams),
    };
    const enums =
      /^(InventorySlots|SoldierState\w+|SoldierClass|RuntimeSpawn_\w+|Maps|Gadgets|UI\w+|WorldIconImages|VehicleList|VehicleState\w+|Types|stringkeys|PlayerD\w+|Resupply\w+|RaycastFilters|VoiceOver\w+|Music\w+|GameModeTicker|Factions|\w+Parameters|Weapons|Weapon\w+)$/;
    const mod = new Proxy(base, {
      get: (o, k) => {
        if (k in o) return o[k];
        if (typeof k === "string" && enums.test(k)) return enumP(k);
        return (...a) => {
          W.calls.push([k, ...a]);
          return undefined;
        };
      },
      has: () => true,
    });
    const SeededMath = Object.create(Math, { random: { value: random } });
    const FD = class extends Date { static now() { return clock; } };
    const api = entry.runInNewContext({
      mod, console: { log: (s) => W.logs.push(s) }, Date: FD, Math: SeededMath,
    }, { contextCodeGeneration: { strings: false, wasm: false }, timeout: 2500 });
    async function advance(sec, onTick) {
      const end = clock + sec * 1000;
      for (;;) {
        for (let i = 0; i < 30; i++) await null;
        timers.sort((a, b) => a.t - b.t || a.n - b.n);
        if (clock >= end) break;
        clock += 33;
        onTick?.((clock - 1e6) / 1000);
        while (timers.length && timers[0].t <= clock) {
          timers.shift().r();
          for (let i = 0; i < 30; i++) await null;
        }
      }
    }
    return { api, W, mod, random, advance, now: () => clock, V };
  }

  const Q = "1/Alpha";
  async function world(opts = {}) {
    const { roof = 0, types = ["Marauder"], subsurface = false } = opts;
    let nid = 1000;
    const objs = new Map(),
      widgets = new Map(),
      vehicles = [],
      rays = [];
    const s = load({
      mod: (W, teams) => ({
        HasEquipment: (p) => {
          if (p.terminal === "error") throw new Error("unknown equipment");
          return p.terminal === "unknown" ? undefined : p.terminal;
        },
        IsInventorySlotActive: (p, k) => p.terminal === true && k.endsWith("GadgetTwo"),
        IsSquadLeader: (p) => !!p.leader,
        GetSquadName: (q) => q.name,
        IsType: () => false,
        IsCurrentMap: (m) => subsurface && m === "Maps.Subsurface",
        Normalize: (v) => {
          const n = Math.hypot(v.x, v.y, v.z);
          return { x: v.x / n, y: v.y / n, z: v.z / n };
        },
        Add: (a, b) => (typeof a === "number" ? a + b : { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
        Multiply: (a, b) => ({ x: a.x * b, y: a.y * b, z: a.z * b }),
        GetSoldierState: (p, k) => {
          k = k.split(".")[1];
          if (k === "IsFiring") return false;
          return k === "IsAISoldier"
            ? p.ai
            : k === "IsAlive"
              ? p.alive
              : k === "IsManDown"
                ? !!p.down
                : k === "IsInVehicle"
                  ? !!p.veh
                  : k === "GetPosition"
                    ? p.pos
                    : k === "EyePosition"
                      ? { ...p.pos, y: p.pos.y + 1.7 }
                      : k === "GetFacingDirection"
                        ? p.aim
                        : 100;
        },
        HasUIWidgetWithName: (n) => widgets.has(n),
        FindUIWidgetWithName: (n) => {
          if (!widgets.has(n)) throw Error("no widget " + n);
          return widgets.get(n);
        },
        DeleteUIWidget: (w) => widgets.delete(w.name),
        GetUIWidgetName: (w) => w.name,
        AddUIContainer: (n) => widgets.set(n, { name: n }),
        AddUIText: (n, ...a) => widgets.set(n, { name: n, msg: a.find((x) => x?.msg) }),
        AddUIButton: (n) => widgets.set(n, { name: n, on: true }),
        SetUIButtonEnabled: (w, b) => (w.on = b),
        SetUITextLabel: (w, m) => (w.msg = m),
        GetUIWidgetVisible: () => true,
        GetUIWidgetPosition: () => ({ x: 0, y: 0, z: 0 }),
        GetUIRoot: () => ({}),
        Message: (k, ...a) => {
          const key = String(k).replace("stringkeys.", "");
          if (!(key in strings)) W.faults.push("missing string " + key);
          if ((strings[key]?.match(/\{\}/g) || []).length !== a.length) W.faults.push("args " + key);
          W.msgs.push(key);
          return { msg: key, a };
        },
        SpawnObject: (p, pos) => {
          const o = { id: nid++, prefab: p.split(".")[1], pos };
          objs.set(o.id, o);
          return o;
        },
        GetVFX: (i) => objs.get(i),
        UnspawnObject: (o) => {
          if (!objs.delete(o.id)) W.faults.push("double free " + o.prefab);
        },
        MoveVFX: (o, p) => {
          o.pos = p;
          o.moved = (o.moved || 0) + 1;
        },
        CreateTransform: (p) => ({ p }),
        SetObjectTransform: (o, t) => {
          o.pos = t.p;
          o.moved = (o.moved || 0) + 1;
        },
        SetWorldIconOwner: (o, t) => (o.owner = t.team),
        SetVehicleSpawnerVehicleType: (o, t) => (o.vt = t.split(".")[1]),
        SetVehicleSpawnerAutoSpawn: (o, b) => (o.auto = b),
        ForceVehicleSpawnerSpawn: (o) => {
          W.spawnCalls.push(o.vt);
          if (types.includes(o.vt)) {
            vehicles.push({ id: nid++, vt: o.vt, pos: o.pos, team: 0, crew: [] });
          }
        },
        GetAllVehicles: () => [...vehicles],
        GetVehicleState: (v) => v.pos,
        GetVehicleTeam: (v) => teams[v.team],
        GetAllPlayersInVehicle: (v) => v.crew,
        RayCast: (p, a, b) => rays.push({ p, a, b }),
        DealDamage: (t, n, g) => W.dmg.push({ t, n, g }),
        SetInventoryMagazineAmmo: (p, slot, amount) => {
          W.ammo.push({ id: p.id, slot: slot.split(".")[1], amount });
          if (p.noAmmo) throw new Error("write failed");
        },
        EventDeathTypeCompare: () => false,
      }),
    });
    const { W, api } = s;
    W.spawnCalls = [];
    W.vars.set(api.GameOngoingGlobalVar, true);
    const sq = { name: "Alpha" };
    const add = (id, side, x, z, o = {}) => {
      const p = {
        id,
        side,
        ai: false,
        terminal: false,
        alive: true,
        pos: { x, y: 0, z },
        squad: o.squad ?? { name: "S" + id },
        aim: { x: 1, y: -0.02, z: 0 },
        ...o,
      };
      W.players.push(p);
      const life = { player: p, held: false };
      api.playerScores.beginLife(id, life);
      api.rosterOwners.set(id, { player: p });
      api.mixSeen.set(id, { p, ai: p.ai, slot: -1 });
      W.vars.set(s.mod.ObjectVariable(p, api.RuntimeSoldierAvailablePlayerVar), true);
      api.squadScores.squadOwners.set(id, p);
      return p;
    };
    const L = add(1, 1, 0, 0, { leader: true, squad: sq, terminal: true });
    api.squadScores.setRoundActive(true);
    api.squadScores.members.set(1, Q);
    if (!opts.noWallet) api.squadScores.wallet(Q, true).points = opts.points ?? 50000;
    const openingBalance = api.squadScores.balance(Q);
    const tick = (t) => {
      const rs = rays.splice(0);
      for (const r of rs) {
        const d = { x: r.b.x - r.a.x, y: r.b.y - r.a.y, z: r.b.z - r.a.z };
        const hitY = roof && r.a.y > roof && r.b.y < roof && d.x === 0 ? roof : 0;
        if (r.a.y >= hitY && r.b.y < hitY) {
          const k = (hitY - r.a.y) / d.y;
          api.OnRayCastHit(r.p, { x: r.a.x + d.x * k, y: hitY, z: r.a.z + d.z * k }, {});
        } else api.OnRayCastMissed(r.p);
      }
      api.squadScores.tick(t);
      api.slTick(t);
    };
    const elapsed = async (sec) => {
      await s.advance(sec, tick);
      // テスト対象の内部catchで模擬環境の違反が隠れないよう、呼出し後に検査する。
      assert.deepEqual(W.faults, []);
    };
    const op = () => api.slOps.get(L.id);
    const events = (event) => W.logs.filter(x => x.startsWith("[SQREQ] "))
      .map(x => JSON.parse(x.slice(8))).filter(x => x.event === event);
    const click = () => { api.slFireStart(L); api.slStop(L, false); };
    const cancel = () => { api.slAimStart(L); api.slStop(L, true); };
    const open = () => {
      api.slFireStart(L);
      assert(!op()?.menu, "左ボタンを押したままでは開かない");
      api.slStop(L, false);
      assert(op()?.menu, "左ボタン解放で開く " + W.logs.slice(-4).join(" "));
    };
    const button = c => {
      const b = widgets.get(op().menu + "_" + c);
      assert(b, "メニューに項目がない " + c);
      return b;
    };
    const press = c => {
      const b = button(c);
      api.slButton(L, b, s.mod.UIButtonEvent.ButtonDown);
      api.slButton(L, b, s.mod.UIButtonEvent.ButtonUp);
    };
    const select = async c => {
      open();
      assert.equal(button(c).on, true);
      press(c);
      assert.equal(op().pick, c);
      await elapsed(1);
      assert(op().dot, "照準が出る");
    };
    const order = async c => {
      const before = api.squadScores.balance(Q), n = events("accepted").length;
      await select(c);
      click();
      // 受付の応答フレームで引落しを確認。次フレーム以降は屋根の即時返金があり得る。
      await elapsed(0.01);
      const accepted = events("accepted");
      assert.equal(accepted.length, n + 1, "1要請のみ受理 " + W.logs.slice(-5).join(" "));
      const last = accepted.at(-1);
      assert.equal(last.c, c);
      assert.equal(last.cost, api.slPrices[c]);
      assert.equal(last.before, before);
      assert.equal(last.after, before - api.slPrices[c]);
      assert.equal(api.squadScores.balance(Q), last.after);
      await elapsed(0.26);
      return last;
    };
    await elapsed(1.2);
    assert(op(), "分隊長の端末が利用可能");
    return { ...s, api, W, L, add, openingBalance, elapsed, events, order, click, cancel, open, op, button,
      press, select, objs, vehicles, widgets, rays, get wallet() { return api.squadScores.wallet(Q); }, ledger: api.squadScores.sqBucket(Q) };
  }
  return { world, strings };
}
module.exports = { fixture };
