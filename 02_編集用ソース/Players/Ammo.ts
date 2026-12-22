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
const ammoResupplyLastUsedByPlayerId = new Map<number, number>();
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
  if (!mod.IsPlayerValid(player)) return;
  if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAISoldier)) return;
  const playerId = mod.GetObjId(player);
  const now = mod.GetMatchTimeElapsed();
  const lastUsed = ammoResupplyLastUsedByPlayerId.get(playerId);
  if (lastUsed !== undefined && now - lastUsed < AMMO_RESUPPLY_COOLDOWN_SECONDS) {
    const remaining = Math.ceil(AMMO_RESUPPLY_COOLDOWN_SECONDS - (now - lastUsed));
    miniNote(player, "s323", AMMO_RESUPPLY_NOTICE_SECONDS, remaining);
    return;
  }
  ammoResupplyLastUsedByPlayerId.set(playerId, now);
  for (const slot of AMMO_MAG_REFILL_SLOTS) {
    try {
      mod.SetInventoryMagazineAmmo(player, slot, AMMO_DIRECT_REFILL_AMOUNT);
    } catch (_error) {
      void _error;
    }
  }
  miniNote(player, "s324", AMMO_RESUPPLY_NOTICE_SECONDS);
}
