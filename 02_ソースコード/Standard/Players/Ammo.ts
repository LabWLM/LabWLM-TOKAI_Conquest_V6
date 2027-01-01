const AMMO_RESUPPLY_INTERACT_ID = 2000;
const AMMO_RESUPPLY_COOLDOWN_SECONDS = 60;
const AMMO_RESUPPLY_NOTICE_SECONDS = 2.5;
const AMMO_DIRECT_REFILL_AMOUNT = 999;
const AMMO_RESUPPLY_VFX_IDS = [2300, 2301, 2302, 2303, 2304, 2305];
const AMMO_MAG_REFILL_SLOTS = [
  mod.InventorySlots.PrimaryWeapon,
  mod.InventorySlots.SecondaryWeapon,
  mod.InventorySlots.GadgetOne,
  mod.InventorySlots.GadgetTwo,
  mod.InventorySlots.Throwable
];
const ammoResupplyLastUsedByPlayerId = new Map<number, { until: number }>();
function enableAmmoResupplyVFX() {
  for (const vfxId of AMMO_RESUPPLY_VFX_IDS) {
    try {
      const vfx = mod.GetVFX(vfxId);
      if (vfx !== undefined && vfx !== null && mod.IsValid(vfx)) mod.EnableVFX(vfx, true);
    } catch (_error) {
      void _error;
    }
  }
}
async function resupplyPlayerAmmo(player: mod.Player) {
  try {
    if (!mod.IsPlayerValid(player)) return;
    if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier) !== false) return;
    const playerId = mod.GetObjId(player);
    const now = mod.GetMatchTimeElapsed();
    if (!Number.isInteger(playerId) || playerId < 0 || !Number.isFinite(now) || now < 0) return;
    const next = ammoResupplyLastUsedByPlayerId.get(playerId);
    if (next !== undefined && now < next.until) {
      miniNote(player, "s323", AMMO_RESUPPLY_NOTICE_SECONDS, Math.ceil(next.until - now));
      return;
    }
    const retrySeconds = 5;
    // Reference identity scopes the short reservation to this particular request.
    const claim = { until: now + AMMO_RESUPPLY_COOLDOWN_SECONDS };
    ammoResupplyLastUsedByPlayerId.set(playerId, claim);
    let alive: boolean;
    try {
      alive = mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive);
    } catch {
      if (ammoResupplyLastUsedByPlayerId.get(playerId) === claim) claim.until = now + retrySeconds;
      try { console.log("[AMMO55] alive_unknown retry=5"); } catch {}
      return;
    }
    if (ammoResupplyLastUsedByPlayerId.get(playerId) !== claim) return;
    if (alive !== true) {
      if (alive === false) ammoResupplyLastUsedByPlayerId.delete(playerId);
      else claim.until = now + retrySeconds;
      return;
    }
    const returned = refillPlayerAmmo(player, () => ammoResupplyLastUsedByPlayerId.get(playerId) === claim);
    if (ammoResupplyLastUsedByPlayerId.get(playerId) !== claim) return;
    if (returned === 0) {
      claim.until = now + retrySeconds;
      miniNote(player, "s323", AMMO_RESUPPLY_NOTICE_SECONDS, retrySeconds);
      return;
    }
    // A native void return is a completed request, not confirmation of actual ammo.
    miniNote(player, "s324", AMMO_RESUPPLY_NOTICE_SECONDS);
  } catch {
    try { console.log("[AMMO55] guard_or_notice_exception effect=unverified"); } catch {}
  }
}
