function Scoreboard() {
  const left = tickets.scoreForSide(1), right = tickets.scoreForSide(2);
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
      left
    ),
    mod.Message(
      "{}: {}",
      mod.GetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar)),
      right
    )
  );
  updateRoundTimer();
  if (
    mod.Or(
      mod.LessThan(
        left,
        mod.GetVariable(LowTicketMusicGlobalVar)
      ),
      mod.LessThan(
        right,
        mod.GetVariable(LowTicketMusicGlobalVar)
      )
    )
  ) {
    if (
      mod.LessThan(
        left,
        right
      )
    ) {
      mod.SetVariable(
        EndMusicIntensityGlobalVar,
        mod.Multiply(
          mod.Divide(
            left,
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
            right,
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

