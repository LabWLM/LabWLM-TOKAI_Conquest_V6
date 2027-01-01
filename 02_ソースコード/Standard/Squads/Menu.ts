function slClear(name: string) {
  if (!name) return;
  try {
    if (mod.HasUIWidgetWithName(name)) {
      const w = mod.FindUIWidgetWithName(name);
      try {
        mod.SetUIWidgetVisible(w, false);
      } catch {}
      mod.DeleteUIWidget(w);
    }
    slTrash.delete(name);
  } catch {
    slTrash.add(name);
  }
}
function slFree(id: number, p: mod.Player) {
  try {
    if (mod.IsPlayerValid(p)) mod.EnableUIInputMode(false, p);
    slUnlock.delete(id);
  } catch {
    slUnlock.set(id, p);
  }
}
function slClose(o: SLState) {
  o.menuPress = undefined;
  if (o.menu) {
    const name = o.menu;
    o.menu = "";
    slFree(o.id, o.p);
    slClear(name);
  }
}
function slHide(o: SLState) {
  if (o.dot) {
    slClear(o.dot + "_ready");
    slClear(o.dot);
    o.dot = "";
    o.flash = -1;
  }
}
function slCancel(o: SLState) {
  o.openOnRelease = false;
  o.quote = undefined;
  slClose(o);
  slHide(o);
  o.pick = -1;
}
function slFundsLabel(balance: number) {
  return mod.Message(mod.stringkeys.sr_trial, balance);
}
function slPriceLabel(c: number, balance: number) {
  if (slProhibited(c)) return mod.Message(mod.stringkeys[slOptions[c]]);
  const cost = slPrices[c],
    short = cost - balance;
  return short > 0
    ? mod.Message(mod.stringkeys[slOptions[c] + "_short"], cost, short)
    : mod.Message(mod.stringkeys[slOptions[c] + "_cost"], cost);
}
function slRefreshMenu(o: SLState) {
  const balance = squadScores.balance(o.q);
  if (!o.menu || o.shown === balance) return;
  mod.SetUITextLabel(find(o.menu + "_test"), slFundsLabel(balance));
  for (const c of slOptions.keys()) {
    const ok = squadScores.canPay(o.q, c),
      w = find(o.menu + "_text" + c);
    mod.SetUIButtonEnabled(find(o.menu + "_" + c), ok);
    mod.SetUITextLabel(w, slPriceLabel(c, balance));
    mod.SetUITextColor(w, ok ? slVec(0.93, 0.97, 1) : slVec(1, 0.68, 0.49));
  }
  o.shown = balance;
}
function slMenu(o: SLState) {
  const p = o.p,
    name = "SRMenu_" + o.id + "_" + ++slSeq,
    a = mod.UIAnchor,
    d = mod.UIDepth.AboveGameUI;
  const dark = slVec(0.025, 0.06, 0.09),
    light = slVec(0.93, 0.97, 1),
    accent = slVec(0.3, 0.82, 0.91);
  o.menu = name;
  o.until = slNow() + 30;
  o.shown = undefined;
  try {
    mod.AddUIContainer(
      name,
      slVec(0, 0),
      slVec(520, 98 + 52 * slMenuOrder.length),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      dark,
      0.96,
      mod.UIBgFill.Solid,
      d,
      p
    );
    const root = mod.FindUIWidgetWithName(name);
    const label = (
      suffix: string,
      value: mod.Message,
      y: number,
      height: number,
      size: number,
      color: mod.Vector,
      x = 0,
      width = 494
    ) => {
      mod.AddUIText(
        name + suffix,
        slVec(x, y),
        slVec(width, height),
        a.TopCenter,
        root,
        true,
        0,
        dark,
        0,
        mod.UIBgFill.None,
        value,
        size,
        color,
        1,
        a.Center,
        d,
        p
      );
    };
    label("_title", mod.Message(mod.stringkeys.sr_title), 10, 38, 24, light);
    const balance = squadScores.balance(o.q);
    label("_test", slFundsLabel(balance), 49, 28, 17, accent);
    for (const [row, i] of slMenuOrder.entries()) {
      const banned = slProhibited(i),
        b = name + "_" + i,
        y = 86 + 52 * row;
      mod.AddUIButton(
        b,
        slVec(banned ? -70 : 0, y),
        slVec(banned ? 340 : 480, 44),
        a.TopCenter,
        root,
        true,
        0,
        dark,
        0.8,
        mod.UIBgFill.Solid,
        true,
        light,
        i === slCancelId ? 0.06 : 0.14,
        dark,
        0.6,
        accent,
        0.35,
        accent,
        0.45,
        accent,
        0.6,
        d,
        p
      );
      mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b), mod.UIButtonEvent.ButtonDown, true);
      mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b), mod.UIButtonEvent.ButtonUp, true);
      label(
        "_text" + i,
        i === slCancelId ? mod.Message(mod.stringkeys.sr_cancel) : slPriceLabel(i, balance),
        y,
        44,
        19,
        i === slCancelId ? accent : light,
        banned ? -70 : 0,
        banned ? 340 : 494
      );
      if (banned) label("_ban" + i, mod.Message(mod.stringkeys.sr_prohibited), y, 44, 22, slVec(1, 0.18, 0.18), 170, 140);
    }
    slRefreshMenu(o);
    mod.EnableUIInputMode(true, p);
    slLog("open", { q: o.q, balance, prices: slPrices });
  } catch {
    slCancel(o);
    slLog("menu_error", { q: o.q });
  }
}
function slDot(o: SLState, t: number) {
  if (o.pick < 0 || o.menu || t < o.ready || slBusy.has(o.q) || slReserved.has(o.q) || slBlocked(o.id, t)) {
    slHide(o);
    return;
  }
  if (!o.dot) {
    const name = "SRAim_" + o.id + "_" + ++slSeq,
      a = mod.UIAnchor,
      d = mod.UIDepth.AboveGameUI;
    o.dot = name;
    mod.AddUIContainer(
      name,
      slVec(0, 0),
      slVec(9, 9),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      slVec(0, 0),
      1,
      mod.UIBgFill.Solid,
      d,
      o.p
    );
    const root = mod.FindUIWidgetWithName(name);
    mod.AddUIContainer(
      name + "_dot",
      slVec(0, 0),
      slVec(3, 3),
      a.Center,
      root,
      true,
      0,
      slVec(1, 1, 1),
      1,
      mod.UIBgFill.Solid,
      d,
      o.p
    );
    mod.AddUIText(
      name + "_ready",
      slVec(0, 64),
      slVec(392, 34),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      slVec(0, 0),
      0.72,
      mod.UIBgFill.Solid,
      mod.Message(mod.stringkeys[slReadyStrings[o.pick]]),
      20,
      slVec(1, 0.25, 0.2),
      1,
      a.Center,
      d,
      o.p
    );
  }
  const phase = Math.floor(t * 2) % 2;
  if (phase !== o.flash) {
    mod.SetUITextAlpha(mod.FindUIWidgetWithName(o.dot + "_ready"), phase ? 0.5 : 1);
    o.flash = phase;
  }
}
function slRefreshScore(q: string) {
  for (const [id, key] of squadScores.members) if (key === q) slRefreshMember(id, q);
}
function slRefreshMember(id: number, q: string) {
    try {
      if (squadScores.members.get(id) !== q || squadScores.squadDeparted.has(id)) return;
      const p = squadScores.squadOwners.get(id);
      if (!p || !mod.IsPlayerValid(p) || squadScores.sqWho(p, id) !== 0) return;
      const probe: SQProbe = { s: "", a: "-" },
        live = squadScores.readKey(p, probe);
      squadScores.displaySquadScore(p, id, {
        q: live ?? null,
        v: live ? (squadScores.wallet(live)?.points ?? 0) : null,
        s: probe.s,
        a: probe.a,
        valid: probe.valid,
        ui: "init"
      });
    } catch {
      squadScores.recordUiError();
    }
}
