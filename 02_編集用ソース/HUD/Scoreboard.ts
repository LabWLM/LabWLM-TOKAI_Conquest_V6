function Scoreboard() {
  mod.SetScoreboardColumnNames(
    mod.Message("Score"),
    mod.Message("K"),
    mod.Message("D"),
    mod.Message("A"),
    mod.Message("Captures")
  );
  mod.SetScoreboardHeader(
    mod.Message(
      "{}: {}",
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), FactionTeamVar)),
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar))
    ),
    mod.Message(
      "{}: {}",
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar)),
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar))
    )
  );
  updateRoundTimer();
  if (
    mod.Or(
      mod.LessThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(LowTicketMusicGlobalVar)
      ),
      mod.LessThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  ) {
    if (
      mod.LessThan(
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar))
      )
    ) {
      mod.SetVariable(
        EndMusicIntensityGlobalVar,
        mod.Multiply(
          mod.Divide(
            mod.GetVariable(mod.ObjectVariable(mod.GetTeam(1), TeamScoreTeamVar)),
            mod.GetVariable(LowTicketMusicGlobalVar)
          ),
          4
        )
      );
    } else {
      mod.SetVariable(
        EndMusicIntensityGlobalVar,
        mod.Multiply(
          mod.Divide(
            mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), TeamScoreTeamVar)),
            mod.GetVariable(LowTicketMusicGlobalVar)
          ),
          4
        )
      );
    }
    if (mod.GreaterThan(mod.GetVariable(EndMusicIntensityGlobalVar), 4)) {
      mod.SetVariable(EndMusicIntensityGlobalVar, 4);
    }
  }
}

