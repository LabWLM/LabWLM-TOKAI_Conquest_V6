const WARN17 = { lead: 1, volume: 0.75, audible: 85 };
type ArtAlert = { icon?: mod.WorldIcon; sound?: mod.SFX; last: number; played: number };
const artWarnings = new Map<SLRequest, ArtAlert>();
const artBadges = new Map<number, { name: string; p: mod.Player; side: number }>();
const artTrash = new Map<mod.Object, number>();
let artSerial = 0;
function artDispose(obj: mod.Object) {
  try {
    mod.UnspawnObject(obj);
    artTrash.delete(obj);
  } catch {
    const k = (artTrash.get(obj) ?? 0) + 1;
    if (k >= 3) {
      artTrash.delete(obj);
      slLog("art_dispose_error", {});
    } else artTrash.set(obj, k);
  }
}
function artHide(id: number) {
  const b = artBadges.get(id);
  if (b) {
    slClear(b.name);
    artBadges.delete(id);
  }
}
function artWarnPlayers() {
  const keep = new Set<number>();
  if (artWarnings.size)
    for (const [id, p] of squadScores.squadOwners)
      try {
        if (squadScores.squadDeparted.has(id) || squadScores.sqWho(p, id) !== 0 || !mod.IsPlayerValid(p))
          continue;
        const side = initialTeam(p),
          b = mod.SoldierStateBool;
        if (
          (side !== 1 && side !== 2) ||
          mod.GetSoldierState(p, b.IsAlive) !== true ||
          mod.GetSoldierState(p, b.IsManDown) !== false
        )
          continue;
        const [x, , z] = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        let req: SLRequest | undefined;
        for (const r of artWarnings.keys())
          if (
            r.side === side &&
            r.epoch === initialEpoch &&
            Math.hypot(r.point[0] - x, r.point[2] - z) <= ART.ring + AREA15.radius
          ) {
            req = r;
            break;
          }
        if (!req) continue;
        const old = artBadges.get(id);
        if (old && old.side === side && slSame(old.p, p) && mod.HasUIWidgetWithName(old.name)) {
          keep.add(id);
          continue;
        }
        artHide(id);
        const name = "TOKAI_ArtWarn_" + id + "_" + ++artSerial;
        artBadges.set(id, { name, p, side });
        mod.AddUIText(
          name,
          slVec(0, 242),
          slVec(560, 54),
          mod.UIAnchor.TopCenter,
          mod.GetUIRoot(),
          true,
          0,
          slVec(0.53, 0.025, 0.015),
          0.97,
          mod.UIBgFill.Solid,
          mod.Message(mod.stringkeys.sr_evacuate),
          32,
          slVec(1, 1, 1),
          1,
          mod.UIAnchor.Center,
          mod.UIDepth.AboveGameUI,
          p
        );
        const widget = mod.FindUIWidgetWithName(name);
        mod.SetUIWidgetVisible(widget, true);
        keep.add(id);
        slLog("art_warn", { id, side, n: req.serial });
      } catch {}
  for (const id of artBadges.keys()) if (!keep.has(id)) artHide(id);
}
function artAlertStart(req: SLRequest) {
  if ((req.side !== 1 && req.side !== 2) || !req.art) return;
  const a: ArtAlert = { last: -1, played: 0 },
    [x, y, z] = req.point;
  artWarnings.set(req, a);
  let marker = false;
  try {
    const raw = mod.SpawnObject(mod.RuntimeSpawn_Common.WorldIcon, slVec(x, y + 1.5, z), slVec(0, 0));
    if (raw == null || raw === false || raw === -1) throw Error();
    const icon: mod.WorldIcon = typeof raw === "number" ? mod.GetWorldIcon(raw) : raw;
    a.icon = icon;
    mod.EnableWorldIconImage(icon, false);
    mod.EnableWorldIconText(icon, false);
    const team = mod.GetTeam(req.side);
    if (team == null || !mod.Equals(team, mod.GetTeam(req.side))) throw Error();
    mod.SetWorldIconOwner(icon, team);
    mod.SetWorldIconImage(icon, mod.WorldIconImages.DangerPing);
    mod.SetWorldIconColor(icon, slVec(1, 0.26, 0.04));
    mod.SetWorldIconText(icon, mod.Message(mod.stringkeys.sr_art_marker));
    mod.EnableWorldIconImage(icon, true);
    mod.EnableWorldIconText(icon, true);
    marker = true;
  } catch {
    if (a.icon != null) {
      artDispose(a.icon);
      a.icon = undefined;
    }
  }
  try {
    const raw = mod.SpawnObject(
      mod.RuntimeSpawn_Common.SFX_Projectiles_FlyBys_Shells_Artillery_Incoming_OneShot3D,
      slVec(x, y, z),
      slVec(0, 0)
    );
    if (raw != null && raw !== false && raw !== -1) a.sound = typeof raw === "number" ? mod.GetSFX(raw) : raw;
  } catch {}
  slLog("art_alert", {
    n: req.serial,
    side: req.side,
    marker,
    sound: a.sound != null,
    radius: ART.ring + AREA15.radius
  });
  artWarnPlayers();
}
function artAlertEnd(req: SLRequest) {
  const a = artWarnings.get(req);
  if (!a) return;
  artWarnings.delete(req);
  if (a.icon != null) {
    try {
      mod.EnableWorldIconText(a.icon, false);
    } catch {}
    try {
      mod.EnableWorldIconImage(a.icon, false);
    } catch {}
    artDispose(a.icon);
  }
  if (a.sound != null) {
    try {
      mod.StopSound(a.sound);
    } catch {}
    artDispose(a.sound);
  }
  slLog("art_alert_end", { n: req.serial, played: a.played });
}
function artAlertTick(t: number) {
  for (const obj of artTrash.keys()) artDispose(obj);
  for (const [r, a] of artWarnings)
    try {
      const plan = r.art;
      if (r.epoch !== initialEpoch || !slAccepted.has(r) || !plan) {
        artAlertEnd(r);
        continue;
      }
      if (a.sound == null || a.last === plan.index || t + 0.001 < r.due - WARN17.lead || t + 0.001 >= r.due)
        continue;
      a.last = plan.index;
      const spot = plan.spots[plan.index],
        [x, y, z] = spot.at ?? spot.axis;
      mod.PlaySound(a.sound, WARN17.volume, slVec(x, y, z), WARN17.audible);
      a.played++;
    } catch {
      slLog("art_sound_error", { n: r.serial, shell: a.last + 1 });
    }
  artWarnPlayers();
}
function artAlertReset() {
  for (const r of artWarnings.keys()) artAlertEnd(r);
  for (const id of artBadges.keys()) artHide(id);
  for (let i = 0; i < 2; i++) for (const obj of artTrash.keys()) artDispose(obj);
}
