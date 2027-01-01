const openingHudName = "TOKAI_OpeningDeploy_";
type OpeningHud = {
  epoch: number;
  start: number;
  step: number;
  shown: number[];
  next: number;
  errors: number[];
  mask: number;
  last: number;
};
let openingHud: OpeningHud | undefined,
  openingHudCleanup = 0,
  openingReleases = 0;
const openingJoins = new Map<number, { p: mod.Player; t: number }>();
function openingLog(event: string, info: object) {
  try {
    console.log(
      "[OP08] " + JSON.stringify({ epoch: initialEpoch, t: Math.round(teamTime() * 10) / 10, event, ...info })
    );
  } catch {}
}
function openingHuman(p: mod.Player) {
  try {
    if (openingReleases >= 4 || initialHuman(p) !== true) return;
    const id = mod.GetObjId(p),
      join = openingJoins.get(id);
    openingReleases++;
    openingLog("deploy", { id, join: join && slSame(p, join.p) ? join.t : null, open: +preOpen });
  } catch {}
}
function openingHudRemove() {
  if (openingHudCleanup <= 0) return;
  --openingHudCleanup;
  let pending = 0;
  for (const side of [1, 2])
    try {
      const name = openingHudName + side;
      if (mod.HasUIWidgetWithName(name)) {
        const w = mod.FindUIWidgetWithName(name);
        try {
          mod.SetUIWidgetVisible(w, false);
        } catch {}
        mod.DeleteUIWidget(w);
      }
      if (mod.HasUIWidgetWithName(name)) pending |= side;
    } catch {
      pending |= side;
    }
  if (!pending) openingHudCleanup = 0;
  if (!openingHudCleanup) openingLog("removed", { pending });
}
function openingHudEnd(epoch?: number) {
  if (epoch !== undefined && openingHud?.epoch !== epoch) return;
  if (openingHud) {
    openingLog("end", {
      open: +preOpen,
      step: openingHud.step,
      visible: openingHud.mask,
      errors: openingHud.errors
    });
    openingHud = undefined;
    openingHudCleanup = 8;
  }
  openingHudRemove();
}
function openingHudBegin(epoch: number) {
  if (epoch !== initialEpoch || !initialStarted || preOpen) return;
  openingHudCleanup = 0;
  openingReleases = 0;
  openingHud = {
    epoch,
    start: teamTime(),
    step: 0,
    shown: [-1, -1],
    next: -1,
    errors: [0, 0],
    mask: 0,
    last: -1
  };
  openingHudTick();
}
function openingHudStep(epoch: number, step: number) {
  if (!openingHud || openingHud.epoch !== epoch) return;
  openingHud.step = step;
  openingHud.next = -1;
  openingHudTick();
}
function openingHudTick() {
  const a = openingHud;
  if (!a) {
    if (openingHudCleanup) openingHudRemove();
    return;
  }
  if (a.epoch !== initialEpoch || preOpen || !initialStarted) {
    openingHudEnd(a.epoch);
    return;
  }
  const now = teamTime();
  if (a.next >= 0 && (!Number.isFinite(now) || now < a.next)) return;
  a.next = Number.isFinite(now) ? now + 0.25 : 0;
  const elapsed = a.step === 0 && now - a.start >= 1 ? 1 : a.step;
  const seconds = collectingRoster ? Math.max(0, OPEN_ROSTER_SECONDS - elapsed) : 0;
  let mask = 0,
    parent = 0,
    gauge = 0,
    attached = 0;
  for (const side of [1, 2]) {
    const i = side - 1,
      name = openingHudName + side;
    let phase = "root";
    try {
      const v = pointGaugeViews.get(side);
      const root = v ? v.root : mod.GetUIRoot(),
        receiver = v ? v.receiver : mod.GetTeam(side);
      if (v) {
        attached |= side;
        try {
          if (mod.GetUIWidgetVisible(root)) parent |= side;
          if (mod.GetUIWidgetVisible(v.friendly.total)) gauge |= side;
        } catch {}
      }
      const label = () =>
        seconds
          ? mod.Message(mod.stringkeys.deploy_countdown, seconds)
          : mod.Message(mod.stringkeys.deploy_balancing);
      phase = "create";
      const exists = mod.HasUIWidgetWithName(name);
      if (!exists)
        addText(
          name,
          mod.CreateVector(0, 190, 0),
          mod.CreateVector(382, 40, 0),
          root,
          label(),
          21,
          mod.CreateVector(1, 1, 1),
          mod.CreateVector(0.02, 0.05, 0.08),
          0.82,
          mod.UIBgFill.Solid,
          receiver
        );
      phase = "find";
      const w = mod.FindUIWidgetWithName(name, root);
      phase = "label";
      if (exists && a.shown[i] !== seconds) mod.SetUITextLabel(w, label());
      a.shown[i] = seconds;
      phase = "read";
      if (mod.GetUIWidgetVisible(w) === false) mod.SetUIWidgetVisible(w, true);
      if (mod.GetUIWidgetVisible(w) === true) mask |= side;
    } catch {
      a.shown[i] = -1;
      if (++a.errors[i] === 1) openingLog("error", { side, phase, seconds });
    }
  }
  if (
    seconds !== a.last &&
    (seconds === OPEN_ROSTER_SECONDS || seconds === 10 || seconds === 5 || seconds === 1 || seconds === 0)
  )
    openingLog("hud", { seconds, attached, parent, gauge, visible: mask, errors: a.errors });
  a.last = seconds;
  a.mask = mask;
}

// AboveGameUI is required on the deploy screen. Keep team hints below the
// objective strip and above the artillery warning. Never affect another player.
function teamHint(name: string, p: mod.Player, label?: mod.Message, hq = false) {
  const exists = mod.HasUIWidgetWithName(name);
  if (label === undefined) {
    if (exists) {
      const w = mod.FindUIWidgetWithName(name);
      try { mod.SetUIWidgetVisible(w, false); } catch {}
      mod.DeleteUIWidget(w);
    }
    return;
  }
  if (!exists)
    addText(name, mod.CreateVector(0, 190, 0), mod.CreateVector(382, 40, 0),
      mod.GetUIRoot(), label, 21, hq ? mod.CreateVector(1, .88, .3) : mod.CreateVector(1, 1, 1),
      mod.CreateVector(.02, .05, .08), .82, mod.UIBgFill.Solid, p);
  const widget = mod.FindUIWidgetWithName(name);
  if (exists) mod.SetUITextLabel(widget, label);
  mod.SetUIWidgetDepth(widget, mod.UIDepth.AboveGameUI);
}
// The ordinary countdown is shared. A wait message is private to the joiner.
function lateHint(slot: InitialSlot, next?: InitialSlot["hint"]) {
  if (slot.hint === next || slot.token === undefined) return;
  slot.hint = next;
  try {
    const label = !next ? undefined : next === "verify" ? mod.Message(mod.stringkeys.late_verify)
      : next === "capacity" ? mod.Message(mod.stringkeys.late_capacity)
      : mod.Message(mod.stringkeys.deploy_balancing);
    teamHint("TOKAI_Admission_" + slot.token, slot.player, label);
  } catch { openingLog("late_ui_error", { id: slot.id, state: next ?? "remove" }); }
}
