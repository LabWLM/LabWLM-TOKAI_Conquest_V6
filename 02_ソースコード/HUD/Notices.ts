const miniNotes = new Map<number, { name: string; until: number }>();
function miniClear(id: number) {
  const n = miniNotes.get(id);
  if (n) {
    slClear(n.name);
    miniNotes.delete(id);
  }
}
function miniNote(p: mod.Player, k: string, seconds = 3, arg?: number) {
  try {
    const id = mod.GetObjId(p),
      name = "TOKAI_Mini_" + id,
      now = slNow();
    if (!Number.isFinite(now) || !mod.IsPlayerValid(p)) return;
    miniClear(id);
    const label = arg === undefined ? mod.Message(mod.stringkeys[k]) : mod.Message(mod.stringkeys[k], arg);
    miniNotes.set(id, { name, until: now + seconds });
    mod.AddUIText(name, slVec(340, 328), slVec(554, 26), mod.UIAnchor.BottomLeft, label, p);
    const w = mod.FindUIWidgetWithName(name);
    mod.SetUITextSize(w, 15);
    mod.SetUITextAnchor(w, mod.UIAnchor.Center);
    mod.SetUIWidgetDepth(w, mod.UIDepth.AboveGameUI);
    mod.SetUIWidgetBgFill(w, mod.UIBgFill.Solid);
    mod.SetUIWidgetBgColor(w, slVec(0.02, 0.05, 0.08));
    mod.SetUIWidgetBgAlpha(w, 0.7);
    mod.SetUITextAlpha(w, 1);
    mod.SetUITextColor(w, slVec(1, 1, 1));
  } catch {}
}
