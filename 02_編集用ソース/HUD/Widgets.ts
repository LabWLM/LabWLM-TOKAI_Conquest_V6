const BLACK = () => mod.CreateVector(0, 0, 0);
function find(name: string, root?: mod.UIWidget): mod.UIWidget {
  return root === undefined ? mod.FindUIWidgetWithName(name) : mod.FindUIWidgetWithName(name, root);
}
function message(
  value: string | number,
  arg0?: string | number | mod.Player,
  arg1?: string | number | mod.Player,
  arg2?: string | number | mod.Player
): mod.Message {
  if (arg2 !== undefined && arg0 !== undefined && arg1 !== undefined)
    return mod.Message(value, arg0, arg1, arg2);
  if (arg1 !== undefined && arg0 !== undefined) return mod.Message(value, arg0, arg1);
  if (arg0 !== undefined) return mod.Message(value, arg0);
  return mod.Message(value);
}
function addText(
  name: string,
  position: mod.Vector,
  size: mod.Vector,
  parent: mod.UIWidget,
  msg: mod.Message,
  textSize: number,
  textColor: mod.Vector,
  bgColor: mod.Vector,
  bgAlpha: number,
  bgFill: mod.UIBgFill,
  receiver?: mod.Player | mod.Team
): void {
  if (receiver === undefined) {
    mod.AddUIText(
      name,
      position,
      size,
      mod.UIAnchor.TopCenter,
      parent,
      true,
      0,
      bgColor,
      bgAlpha,
      bgFill,
      msg,
      textSize,
      textColor,
      1,
      mod.UIAnchor.Center
    );
    return;
  }
  mod.AddUIText(
    name,
    position,
    size,
    mod.UIAnchor.TopCenter,
    parent,
    true,
    0,
    bgColor,
    bgAlpha,
    bgFill,
    msg,
    textSize,
    textColor,
    1,
    mod.UIAnchor.Center,
    receiver
  );
}
function widgetName(parts: Array<string | number | mod.Player | mod.Team | mod.CapturePoint>): string {
  return parts
    .map((part) => (typeof part === "string" || typeof part === "number" ? part : String(mod.GetObjId(part))))
    .join("_");
}
function scoreRootName(teamValue: mod.Team): string {
  return widgetName(["ConquestHUD", teamValue, "Root"]);
}
