export function OnVehicleDestroyed(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "destroyed");
}
export function OnVehicleSpawned(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "spawned");
}
export async function OnPlayerExitVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  // @ai exitVehicle
}
export async function OnPlayerEnterVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  slInterrupt(eventPlayer, "vehicle");
  // @ai enterVehicle
}
