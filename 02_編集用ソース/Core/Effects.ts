let fxOwner: object | undefined;
async function FX_Reset(eventInfo: any) {
  const epoch = initialEpoch;
  for (let i = 0; fxOwner; i++) {
    if (i >= 5 || epoch !== initialEpoch) return;
    await mod.Wait(1);
  }
  if (epoch !== initialEpoch || !mod.IsPlayerValid(eventInfo.eventPlayer)) return;
  const ticket = (fxOwner = {});
  try {
    mod.SetVariable(FX_ResetingGlobalVar, true);
    const fx = mod.GetVariable(FXGlobalVar);
    const fxSlots = new Array<never>(mod.CountOf(fx));
    for (const i of fxSlots.keys()) {
      if (epoch !== initialEpoch || fxOwner !== ticket) return;
      const current = portalValue<mod.VFX>(fx, i);
      try {
        mod.EnableVFX(current, false);
      } finally {
        mod.EnableVFX(current, true);
      }
      if (i % 5 === 0) await mod.Wait(0.066);

      // Keep the SDK count live across the wait.
      fxSlots.length = mod.CountOf(fx);
    }
  } catch {
    roundFault("fx_reset");
  } finally {
    if (fxOwner === ticket) {
      fxOwner = undefined;
      roundStep("fx_unlock", () => mod.SetVariable(FX_ResetingGlobalVar, false));
    }
  }
}
