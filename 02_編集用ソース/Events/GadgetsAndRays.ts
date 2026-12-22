export function OnPortalGadgetLaserToggle(eventPlayer: mod.Player, eventBoolean: boolean) {
  invInput(eventPlayer, eventBoolean ? "laser+" : "laser-");
}
export function OnPortalGadgetAimStart(eventPlayer: mod.Player) {
  invInput(eventPlayer, "aim+");
  slAimStart(eventPlayer);
}
export function OnPortalGadgetAimStop(eventPlayer: mod.Player) {
  invInput(eventPlayer, "aim-");
  slStop(eventPlayer, true);
}
export function OnPortalGadgetFireStart(eventPlayer: mod.Player) {
  invInput(eventPlayer, "fire+");
  slFireStart(eventPlayer);
}
export function OnPortalGadgetFireStop(eventPlayer: mod.Player) {
  invInput(eventPlayer, "fire-");
  slStop(eventPlayer, false);
}
export function OnPlayerUIButtonEvent(
  eventPlayer: mod.Player,
  eventUIWidget: mod.UIWidget,
  eventUIButtonEvent: mod.UIButtonEvent
) {
  slButton(eventPlayer, eventUIWidget, eventUIButtonEvent);
}
export function OnRayCastHit(eventPlayer: mod.Player, _point: mod.Vector, _normal: mod.Vector) {
  // @standard rayHit
  if (!artReply(eventPlayer, _point)) slRayReply(eventPlayer, _point);
  // @end
}
export function OnRayCastMissed(eventPlayer: mod.Player) {
  // @standard rayMiss
  if (!artReply(eventPlayer)) slRayReply(eventPlayer);
  // @end
}
