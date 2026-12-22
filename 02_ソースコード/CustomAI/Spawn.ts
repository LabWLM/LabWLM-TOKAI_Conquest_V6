function Add_AI() {
  if (readyAttackClosed || !mod.GetVariable(EnableCustomAIGlobalVar)) return;
  const limit = mod.GetVariable(MaxCustomAIGlobalVar),
    all = mod.GetAllPlayers(),
    total = mod.CountOf(all);
  if (total >= limit || mod.GetMatchTimeElapsed() < aiQuotaPauseUntil) return;
  const count = [0, 0, 0],
    listed = new Set<number>();
  let humans = 0;
  for (const index of portalIndices(total)) {
    const p = portalValue<mod.Player>(all, index);

    if (!mod.IsPlayerValid(p)) {
      ++count[0];
      continue;
    }
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0 || listed.has(id)) {
      ++count[0];
      continue;
    }
    listed.add(id);
    if (rosterAI(p, id) === false) ++humans;
    count[initialTeam(p)]++;
    const m = classMembers.get(id);
    if (m) m.awaitRoster = undefined;
  }
  const now = mod.GetMatchTimeElapsed();
  expireClassRequests(now);
  let reserved = 0;
  for (const q of classRequests)
    if (q.id === undefined || !listed.has(q.id)) {
      ++reserved;
      count[q.side]++;
    }
  for (const [id, m] of classMembers)
    if (
      m.settled &&
      m.awaitRoster !== undefined &&
      now < m.awaitRoster &&
      !listed.has(id) &&
      mod.IsPlayerValid(m.player)
    ) {
      ++reserved;
      count[initialTeam(m.player)]++;
    }
  if (total + reserved >= Math.min(limit, rosterGoal(humans))) return;
  const side = count[1] > count[2] ? 2 : 1;
  if (count[side] + count[0] < limit / 2) Add_AI_Team(900 + side, mod.GetTeam(side));
}
function TeamBotNames() {
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), BotNamesTeamVar), mod.EmptyArray());
  const botNames = mod.GetVariable(BotNamesGlobalVar),
    split = mod.Floor(mod.Divide(mod.CountOf(botNames), 2));

  for (const iteratorVar of portalIndices(split)) {
    mod.SetVariable(iteratorGlobalVar, iteratorVar);
    AppendToArray(mod.ValueInArray(mod.GetVariable(BotNamesGlobalVar), mod.GetVariable(iteratorGlobalVar)));
  }
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), BotNamesTeamVar), mod.GetVariable(AppendGlobalVar));
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), BotNamesTeamVar), mod.EmptyArray());
  for (const suffix of portalIndices(mod.CountOf(botNames) - split)) {
    const iteratorVar = split + suffix;

    mod.SetVariable(iteratorGlobalVar, iteratorVar);
    AppendToArray(mod.ValueInArray(mod.GetVariable(BotNamesGlobalVar), mod.GetVariable(iteratorGlobalVar)));
  }
  mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), BotNamesTeamVar), mod.GetVariable(AppendGlobalVar));
}
function Add_AI_Team(Spawner: number, Team: any) {
  if (readyAttackClosed) return;
  const teamNames = mod.GetVariable(mod.ObjectVariable(Team, BotNamesTeamVar));
  const nameIndex = mod.GetVariable(mod.ObjectVariable(Team, NameIndexTeamVar));
  const uniform = mod.GetVariable(mod.ObjectVariable(Team, AI_UniformTeamVar));
  const name = valueInArrayIfPresent(teamNames, nameIndex);
  if (
    name === undefined ||
    name === null ||
    typeof nameIndex !== "number" ||
    !Number.isInteger(nameIndex) ||
    uniform === undefined ||
    uniform === null
  )
    return;
  if (!spawnClassAI(mod.GetSpawner(Spawner), uniform, mod.Message(name), Team)) return;
  mod.SetVariable(mod.ObjectVariable(Team, NameIndexTeamVar), mod.Add(nameIndex, 1));
  if (
    mod.GreaterThanEqualTo(
      mod.GetVariable(mod.ObjectVariable(Team, NameIndexTeamVar)),
      mod.CountOf(mod.GetVariable(mod.ObjectVariable(Team, BotNamesTeamVar)))
    )
  ) {
    mod.SetVariable(mod.ObjectVariable(Team, NameIndexTeamVar), 0);
  }
}
function AddBotNames() {
  mod.SetVariable(BotNamesGlobalVar, mod.EmptyArray());
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  AppendToArray("andy6170 (Bot)");
  AppendToArray("TheOzzy (Bot)");
  AppendToArray("Mancour (Bot)");
  AppendToArray("gala_vs (Bot)");
  AppendToArray("BattlefieldDad (Bot)");
  AppendToArray("Matavatar (Bot)");
  AppendToArray("ToughKarma (Bot)");
  AppendToArray("extermin8or_ (Bot)");
  AppendToArray("Draco25240 (Bot)");
  AppendToArray("CodeName_Deus (Bot)");
  AppendToArray("TonisGaming (Bot)");
  AppendToArray("SCKGaming (Bot)");
  AppendToArray("HybridBeard0 (Bot)");
  AppendToArray("ClaraTheRed (Bot)");
  AppendToArray("PrincessTeacup (Bot)");
  AppendToArray("Haze (Bot)");
  AppendToArray("Renette (Bot)");
  AppendToArray("BT Zero (Bot)");
  AppendToArray("Thirsty Wizard (Bot)");
  AppendToArray("SwarmFly (Bot)");
  AppendToArray("Sheer Iceman (Bot)");
  AppendToArray("Daniel VNZ (Bot)");
  AppendToArray("Languorian (Bot)");
  AppendToArray("zbmts (Bot)");
  AppendToArray("Joshua (Bot)");
  AppendToArray("Richard (Bot)");
  AppendToArray("Dirteebreaks (Bot)");
  AppendToArray("Mystfit (Bot)");
  AppendToArray("Shorty (Bot)");
  AppendToArray("tango (Bot)");
  AppendToArray("Beam (Bot)");
  AppendToArray("C¥pher (Bot)");
  AppendToArray("ThirdEyeAgent (Bot)");
  AppendToArray("floris12fs (Bot)");
  AppendToArray("oleole56 (Bot)");
  AppendToArray("LadyArsenic (Bot)");
  AppendToArray("Akira72 (Bot)");
  AppendToArray("KieranPoole (Bot)");
  AppendToArray("warcreator (Bot)");
  AppendToArray("Cytochrome2 (Bot)");
  AppendToArray("LT D.A.L.E. (Bot)");
  AppendToArray("Kale (Bot)");
  AppendToArray("OutlawSkot33 (Bot)");
  AppendToArray("F4rus (Bot)");
  AppendToArray("TabbedScamper (Bot)");
  AppendToArray("reni2 (Bot)");
  AppendToArray("AP_Atipoya (Bot)");
  AppendToArray("m1kedeluca_ (Bot)");
  AppendToArray("Ariistuujj (Bot)");
  AppendToArray("Marcus (DJsparco) (Bot)");
  AppendToArray("Hope (Bot)");
  AppendToArray("pompom (Bot)");
  AppendToArray("mindflexor (Bot)");
  AppendToArray("Robert5974 (Bot)");
  AppendToArray("Ricelletis (Bot)");
  AppendToArray("cczzcx (Bot)");
  AppendToArray("Fobia_BGa (Bot)");
  AppendToArray("Nodone (Bot)");
  AppendToArray("Crush (Bot)");
  AppendToArray("EIGuimaraes (Bot)");
  AppendToArray("Bennen (Bot)");
  AppendToArray("Mary (Bot)");
  AppendToArray("dzonzla_ (Bot)");
  AppendToArray("L0gan-M-Sc0tt (Bot)");
  AppendToArray("FaithWalker (Bot)");
  AppendToArray("SgtHamster (Bot)");
  AppendToArray("LoganTheBrawler (Bot)");
  AppendToArray("bowie knife99 (Bot)");
  AppendToArray("Atic (Bot)");
  AppendToArray("Deco (Bot)");
  AppendToArray("vixievpr (Bot)");
  AppendToArray("Ty_ger07 (Bot)");
  AppendToArray("AnOdderOtter (Bot)");
  AppendToArray("Oml3t (Bot)");
  mod.SetVariable(BotNamesGlobalVar, mod.GetVariable(AppendGlobalVar));
  mod.SetVariable(BotNamesGlobalVar, mod.RandomizedArray(mod.GetVariable(BotNamesGlobalVar)));
  TeamBotNames();
}
