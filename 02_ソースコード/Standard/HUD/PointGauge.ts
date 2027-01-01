type PointGaugeReading = {
  ownerId: number | undefined;
  stage: number;
  owned: boolean;
  neutral: boolean;
  growing: boolean;
  value?: number;
};
type PointGaugeEntry = {
  value: mod.UIWidget;
  panel: mod.UIWidget;
  marks: mod.UIWidget[];
  x: number;
  valueText: string;
  valueColor: string;
  markColors: string[];
  markAlphas: number[];
  marksVisible: boolean;
};
type PointGaugeSide = {
  backplate: mod.UIWidget;
  status: mod.UIWidget;
  total: mod.UIWidget;
  x: number;
  statusKind: string;
  totalCents: number;
};
type PointGaugeView = {
  viewerTeamId: number;
  receiver: mod.Team;
  name: string;
  root: mod.UIWidget;
  entries: Map<number, PointGaugeEntry>;
  layout: string;
  friendly: PointGaugeSide;
  enemy: PointGaugeSide;
};
const pointGaugeViews = new Map<number, PointGaugeView>();
function pointGaugeReading(record: PointHoldRecord): PointGaugeReading {
  if (!record.known || !record.listed)
    return { ownerId: undefined, stage: 0, owned: false, neutral: false, growing: false };
  if (record.ownerId === NEUTRAL_TEAM_ID)
    return { ownerId: NEUTRAL_TEAM_ID, stage: 0, owned: false, neutral: true, growing: false };
  if (record.ownerId !== TEAM_1_ID && record.ownerId !== TEAM_2_ID)
    return { ownerId: undefined, stage: 0, owned: false, neutral: false, growing: false };
  return {
    ownerId: record.ownerId,
    stage: Math.min(3, Math.floor(record.heldSeconds / (POINT_HOLD_MATURITY_SECONDS / 3))),
    owned: true,
    neutral: false,
    growing:
      pressure.active &&
      mod.GetVariable(GameOngoingGlobalVar) &&
      !readyAttackClosed &&
      record.heldSeconds < POINT_HOLD_MATURITY_SECONDS,
    value: 2 * Math.min(record.heldSeconds / POINT_HOLD_MATURITY_SECONDS, 1)
  };
}
function pointGaugeColor(key: string): mod.Vector {
  if (key === "friendly") return mod.CreateVector(77 / 255, 141 / 255, 1);
  if (key === "enemy") return mod.CreateVector(1, 77 / 255, 77 / 255);
  if (key === "empty") return mod.CreateVector(51 / 255, 64 / 255, 80 / 255);
  return mod.CreateVector(167 / 255, 178 / 255, 193 / 255);
}
function pointGaugeDecimalMessage(key: string, cents: number): mod.Message {
  return message(key, Math.floor(cents / 100), Math.floor(cents / 10) % 10, cents % 10);
}
function createPointGaugeSide(
  receiver: mod.Team,
  parent: mod.UIWidget,
  name: string,
  x: number,
  color: string
): PointGaugeSide {
  mod.AddUIContainer(
    name + "_Backplate",
    mod.CreateVector(x, 130, 0),
    mod.CreateVector(156, 49, 0),
    mod.UIAnchor.TopCenter,
    parent,
    true,
    0,
    BLACK(),
    0.68,
    mod.UIBgFill.Solid,
    receiver
  );
  const backplate = find(name + "_Backplate", parent);
  addText(
    name + "_State",
    mod.CreateVector(0, 4, 0),
    mod.CreateVector(150, 22, 0),
    backplate,
    message(mod.stringkeys.dev50_status_unknown),
    17,
    pointGaugeColor(color),
    BLACK(),
    0,
    mod.UIBgFill.None,
    receiver
  );
  addText(
    name + "_Total",
    mod.CreateVector(0, 27, 0),
    mod.CreateVector(150, 18, 0),
    backplate,
    message(mod.stringkeys.dev50_total_unknown),
    11,
    pointGaugeColor(color),
    BLACK(),
    0,
    mod.UIBgFill.None,
    receiver
  );
  return {
    backplate,
    status: find(name + "_State", backplate),
    total: find(name + "_Total", backplate),
    x,
    statusKind: "unknown",
    totalCents: -1
  };
}
function createPointGaugeHud(receiver: mod.Team, parent: mod.UIWidget, parentName: string): void {
  const viewerTeamId = teamId(receiver);
  const name = parentName + "_PointGauges";
  if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
  mod.AddUIContainer(
    name,
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(2000, 2000, 0),
    mod.UIAnchor.TopCenter,
    parent,
    true,
    0,
    BLACK(),
    0,
    mod.UIBgFill.None,
    receiver
  );
  const root = find(name);
  mod.SetUIWidgetDepth(root, mod.UIDepth.AboveGameUI);
  const friendly = createPointGaugeSide(receiver, root, name + "_Friendly", -83, "friendly");
  const enemy = createPointGaugeSide(receiver, root, name + "_Enemy", 83, "enemy");
  pointGaugeViews.set(viewerTeamId, {
    viewerTeamId,
    receiver,
    name,
    root,
    entries: new Map<number, PointGaugeEntry>(),
    layout: "",
    friendly,
    enemy
  });
  updatePointGaugeHud();
}
function createPointGaugeEntry(view: PointGaugeView, pointId: number, x: number): PointGaugeEntry {
  const prefix = view.name + "_" + pointId;
  mod.AddUIContainer(
    prefix + "_Panel",
    mod.CreateVector(x, 130, 0),
    mod.CreateVector(34, 32, 0),
    mod.UIAnchor.TopCenter,
    view.root,
    false,
    0,
    BLACK(),
    0.55,
    mod.UIBgFill.Solid,
    view.receiver
  );
  addText(
    prefix + "_Value",
    mod.CreateVector(x, 163, 0),
    mod.CreateVector(40, 18, 0),
    view.root,
    message(mod.stringkeys.dev50_gauge_unknown),
    12,
    pointGaugeColor("neutral"),
    BLACK(),
    0,
    mod.UIBgFill.None,
    view.receiver
  );
  const marks: mod.UIWidget[] = [];
  for (let i = 0; i < 3; i += 1) {
    const name = prefix + "_Mark_" + i;
    mod.AddUIContainer(
      name,
      mod.CreateVector(x, 132 + i * 9, 0),
      mod.CreateVector(28, 6, 0),
      mod.UIAnchor.TopCenter,
      view.root,
      false,
      0,
      pointGaugeColor("empty"),
      1,
      mod.UIBgFill.Solid,
      view.receiver
    );
    marks.push(find(name, view.root));
  }
  return {
    value: find(prefix + "_Value", view.root),
    panel: find(prefix + "_Panel", view.root),
    marks,
    x,
    valueText: "?",
    valueColor: "neutral",
    markColors: ["empty", "empty", "empty"],
    markAlphas: [1, 1, 1],
    marksVisible: false
  };
}
function updatePointGaugeSide(side: PointGaugeSide, total: number, kind: string): void {
  if (side.statusKind !== kind) {
    const key =
      kind === "advantage"
        ? mod.stringkeys.dev50_status_advantage
        : kind === "disadvantage"
          ? mod.stringkeys.dev50_status_disadvantage
          : kind === "tie"
            ? mod.stringkeys.dev50_status_tie
            : mod.stringkeys.dev50_status_unknown;
    mod.SetUITextLabel(side.status, message(key));
    side.statusKind = kind;
  }
  const cents = kind === "unknown" ? -1 : Math.round(total * 100);
  if (side.totalCents !== cents) {
    mod.SetUITextLabel(
      side.total,
      cents < 0
        ? message(mod.stringkeys.dev50_total_unknown)
        : pointGaugeDecimalMessage(mod.stringkeys.dev50_total, cents)
    );
    side.totalCents = cents;
  }
}
function updatePointGaugeHud(): void {
  if (pointGaugeViews.size === 0) return;
  const ids = OBJECTIVE_IDS.filter((id) => pressure.records.has(id));
  const readings = ids.map((id) => pointGaugeReading(pressure.records.get(id)!));
  const layout = ids.join(",");
  const nextAlpha = gaugeSecond >= 0 && gaugeSecond % 2 === 0 ? 0.7 : 0.35;
  // A recovered flag can still have uncertain hold time. Show the same
  // guaranteed margin used for tickets, or "unknown" if neither side leads.
  const receivingTeamId = pressure.receivingTeam();
  const margin = pressure.guaranteedDifference() ?? 0;
  const totalsKnown = pressure.pointHoldPressureComplete && !pressure.hasUncertainGrowth();
  const display1 = totalsKnown ? pressure.team1 : Math.max(0, margin);
  const display2 = totalsKnown ? pressure.team2 : Math.max(0, -margin);
  const complete =
    (totalsKnown || receivingTeamId === TEAM_1_ID || receivingTeamId === TEAM_2_ID) &&
    pressure.active &&
    mod.GetVariable(GameOngoingGlobalVar) &&
    !readyAttackClosed &&
    pressure.pointHoldPressureAt >= 0 &&
    receivingTeamId !== undefined;
  for (const view of pointGaugeViews.values()) {
    if (view.layout !== layout) {
      for (const [n, pointId] of ids.entries()) {
        const x = (n - (ids.length - 1) / 2) * 44;
        let entry = view.entries.get(pointId);
        if (entry === undefined) {
          entry = createPointGaugeEntry(view, pointId, x);
          view.entries.set(pointId, entry);
        } else if (entry.x !== x) {
          mod.SetUIWidgetPosition(entry.value, mod.CreateVector(x, 163, 0));
          mod.SetUIWidgetPosition(entry.panel, mod.CreateVector(x, 130, 0));
          for (const [i, mark] of entry.marks.entries())
            mod.SetUIWidgetPosition(mark, mod.CreateVector(x, 132 + i * 9, 0));
          entry.x = x;
        }
      }
      const sideX = ids.length === 0 ? 83 : (ids.length - 1) * 22 + 100;
      for (const [side, x] of [
        [view.friendly, -sideX],
        [view.enemy, sideX]
      ] as [PointGaugeSide, number][]) {
        if (side.x !== x) {
          mod.SetUIWidgetPosition(side.backplate, mod.CreateVector(x, 130, 0));
          side.x = x;
        }
      }
      view.layout = layout;
    }
    const friendlyTotal = view.viewerTeamId === TEAM_1_ID ? display1 : display2;
    const enemyTotal = view.viewerTeamId === TEAM_1_ID ? display2 : display1;
    const friendlyKind = !complete
      ? "unknown"
      : receivingTeamId === NEUTRAL_TEAM_ID
        ? "tie"
        : receivingTeamId === view.viewerTeamId
          ? "disadvantage"
          : "advantage";
    const enemyKind = !complete
      ? "unknown"
      : friendlyKind === "tie"
        ? "tie"
        : friendlyKind === "advantage"
          ? "disadvantage"
          : "advantage";
    updatePointGaugeSide(view.friendly, friendlyTotal, friendlyKind);
    updatePointGaugeSide(view.enemy, enemyTotal, enemyKind);
    for (const [n, pointId] of ids.entries()) {
      const entry = view.entries.get(pointId)!;
      const reading = readings[n];
      const color = reading.owned ? (reading.ownerId === view.viewerTeamId ? "friendly" : "enemy") : "neutral";
      const cents = reading.owned ? Math.round(reading.value! * 100) : -1;
      const valueText = reading.owned ? String(cents) : reading.neutral ? "—" : "?";
      if (entry.valueText !== valueText) {
        mod.SetUITextLabel(
          entry.value,
          reading.owned
            ? pointGaugeDecimalMessage(mod.stringkeys.dev50_decimal, cents)
            : message(reading.neutral ? mod.stringkeys.dev50_gauge_neutral : mod.stringkeys.dev50_gauge_unknown)
        );
        entry.valueText = valueText;
      }
      if (entry.valueColor !== color) {
        mod.SetUITextColor(entry.value, pointGaugeColor(color));
        entry.valueColor = color;
      }
      for (const [i, mark] of entry.marks.entries()) {
        const next = reading.growing && i === 2 - reading.stage;
        const markColor = i >= 3 - reading.stage || next ? color : "empty";
        const alpha = next ? nextAlpha : 1;
        if (reading.owned && entry.markColors[i] !== markColor) {
          mod.SetUIWidgetBgColor(mark, pointGaugeColor(markColor));
          entry.markColors[i] = markColor;
        }
        if (reading.owned && entry.markAlphas[i] !== alpha) {
          mod.SetUIWidgetBgAlpha(mark, alpha);
          entry.markAlphas[i] = alpha;
        }
        if (entry.marksVisible !== reading.owned) mod.SetUIWidgetVisible(mark, reading.owned);
      }
      if (entry.marksVisible !== reading.owned) mod.SetUIWidgetVisible(entry.panel, reading.owned);
      entry.marksVisible = reading.owned;
    }
  }
}
function ObjectiveLetters() {
  mod.SetVariable(FlagLettersGlobalVar, mod.EmptyArray());
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  AppendToArray("A");
  AppendToArray("B");
  AppendToArray("C");
  AppendToArray("D");
  AppendToArray("E");
  AppendToArray("#");
  AppendToArray("G");
  AppendToArray("H");
  AppendToArray("I");
  AppendToArray("J");
  AppendToArray("K");
  AppendToArray("L");
  AppendToArray("M");
  AppendToArray("N");
  AppendToArray("O");
  AppendToArray("P");
  AppendToArray("Q");
  AppendToArray("R");
  AppendToArray("S");
  AppendToArray("T");
  AppendToArray("U");
  AppendToArray("V");
  AppendToArray("W");
  AppendToArray("X");
  AppendToArray("Y");
  AppendToArray("Z");
  mod.SetVariable(FlagLettersGlobalVar, mod.GetVariable(AppendGlobalVar));
}
function OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo: any): boolean {
  const newState = mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar)));
  return newState;
}
function OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), true);
}
function OnPlayerEnterCapturePoint_CapturePoint_UI(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo);
  if (!newState) {
    return;
  }
  OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo);
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar));
  return newState;
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
}
function OnPlayerExitCapturePoint_Remove_CapturePoint_UI(conditionState: any, eventInfo: any) {
  let newState = OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo);
  if (!newState) {
    return;
  }
  OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo);
}
