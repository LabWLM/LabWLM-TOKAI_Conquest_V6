export function OnVehicleDestroyed(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "destroyed");
  apcDestroyed(eventVehicle);
}
export function OnVehicleSpawned(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "spawned");
}
export async function OnPlayerExitVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
}
export async function OnPlayerEnterVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  slInterrupt(eventPlayer, "vehicle");
}
