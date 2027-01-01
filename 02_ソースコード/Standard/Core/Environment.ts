function weatherDraw(chance: number): boolean {
  const draw = mod.RandomReal(0, 100);
  return chance >= 100 || (chance > 0 && draw <= chance);
}
async function startEnvironment(openingEpoch: number) {
  roundStep("intro", () => {
    mod.PlayMusic(mod.MusicEvents.Core_LastPhaseBegin);
  });
  roundStep("hq", () => {
    if (mod.GetVariable(ConquestAssaultGlobalVar)) {
      mod.EnableHQ(mod.GetHQ(2), false);
    }
  });
  roundStep("ai_damage", () => {
    if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 1)) {
      mod.SetAIToHumanDamageModifier(0.5);
    } else if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 3)) {
      mod.SetAIToHumanDamageModifier(1.5);
    } else if (mod.Equals(mod.GetVariable(AIDifficultyGlobalVar), 4)) {
      mod.SetAIToHumanDamageModifier(2);
    } else {
    }
  });
  try {
    const effectSlots = new Array<never>(mod.CountOf(mod.GetAllVFXs()));
    for (const iterator4Var of effectSlots.keys()) {
      mod.SetVariable(iterator4GlobalVar, iterator4Var);
      mod.SetVariable(tempGlobalVar, mod.ValueInArray(mod.GetAllVFXs(), mod.GetVariable(iterator4GlobalVar)));
      if (
        mod.And(
          mod.GreaterThanEqualTo(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 2000),
          mod.LessThan(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 2500)
        )
      ) {
        mod.SetVariable(
          FXGlobalVar,
          mod.AppendToArray(mod.GetVariable(FXGlobalVar), mod.GetVariable(tempGlobalVar))
        );
        mod.EnableVFX(mod.GetVariable(tempGlobalVar), true);
      } else if (
        mod.And(
          mod.GetVariable(WeatherFXGlobalVar),
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 2500),
            mod.LessThan(mod.GetObjId(mod.GetVariable(tempGlobalVar)), 3000)
          )
        )
      ) {
        mod.SetVariable(
          FXGlobalVar,
          mod.AppendToArray(mod.GetVariable(FXGlobalVar), mod.GetVariable(tempGlobalVar))
        );
        mod.EnableVFX(mod.GetVariable(tempGlobalVar), true);
      } else {
      }
      if (mod.Equals(mod.Modulo(mod.GetVariable(iterator4GlobalVar), 100), 0)) {
        await mod.Wait(0.066);
        if (openingEpoch !== initialEpoch || roundFinishing) return;
      }

      // Keep the SDK count live across the wait.
      effectSlots.length = mod.CountOf(mod.GetAllVFXs());
    }
  } catch {
    roundFault("start_fx");
  }
}
function FNB_Addon() {
  if (mod.IsValid(mod.GetAreaTrigger(920))) {
    mod.SetVariable(NightModeGlobalVar, true);
    mod.SetVariable(GivePlayersNVGGlobalVar, true);
  }
  if (mod.IsValid(mod.GetAreaTrigger(921))) {
    mod.SetVariable(EnableFogGlobalVar, true);
  }
  if (mod.IsValid(mod.GetAreaTrigger(922))) {
    mod.SetVariable(EnableSnowGlobalVar, true);
  }
  if (mod.IsValid(mod.GetAreaTrigger(931))) {
    mod.SetVariable(ColourFilterGlobalVar, 1);
  } else if (mod.IsValid(mod.GetAreaTrigger(932))) {
    mod.SetVariable(ColourFilterGlobalVar, 2);
  } else if (mod.IsValid(mod.GetAreaTrigger(933))) {
    mod.SetVariable(ColourFilterGlobalVar, 3);
  } else if (mod.IsValid(mod.GetAreaTrigger(934))) {
    mod.SetVariable(ColourFilterGlobalVar, 4);
  } else if (mod.IsValid(mod.GetAreaTrigger(935))) {
    mod.SetVariable(ColourFilterGlobalVar, 5);
  } else {
  }
}
function ColourGrading(Saturation: number, Colour: any, Temperature: number) {
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ColorCorrection_Saturation, Saturation);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ColorCorrection_Offset,
    mod.CreateVector(1, 1, 1)
  );
  mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Highs, Colour);
  mod.SetScreenEffectParameter(mod.ScreenEffectVectorParameters.ColorCorrection_Mids, Colour);

  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.WhiteBalance_Temperature, Temperature);
}
function FogSetup(Start: number, End: number, Visibility: number, Strength: number) {
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ForwardLightScattering_Enable, false);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_HeightFog_Enable, false);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableSunLighting, true);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_CloudShadow_Enable, false);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableEmissiveAndAmbient,
    true
  );
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableLocalLighting, true);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableSunVolumetricShadow,
    true
  );
  mod.SetVariable(NightMapsFogAlterationGlobalVar, mod.EmptyArray());
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Capstone)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_Carrier)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_ClubHouse)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_MainStreet)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_Marina)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_MilitaryRnD)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_MilitaryStorage)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_TechCampus)
  );
  mod.SetVariable(
    NightMapsFogAlterationGlobalVar,
    mod.AppendToArray(mod.GetVariable(NightMapsFogAlterationGlobalVar), mod.Maps.Granite_Underground)
  );
  if (mod.GetVariable(NightModeGlobalVar)) {
    if (
      modlib.IsTrueForAny(mod.GetVariable(NightMapsFogAlterationGlobalVar), (currentArrayElement: any) =>
        mod.IsCurrentMap(currentArrayElement)
      )
    ) {
      mod.SetScreenEffectParameter(
        mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,
        true
      );
    } else {
      mod.SetScreenEffectParameter(
        mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction,
        false
      );
    }
  } else {
    mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.Fog_ParticipatingMedia_EnableExtinction, true);
  }
}
function CustomNVG() {
  ColourGrading(0, mod.CreateVector(0, 1, 0.5), 6000);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Exposure_Value, 11.9);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Exposure_Compensation, 0);
  mod.SetScreenEffectParameter(mod.ScreenEffectBoolParameters.ToneMap_LocalExposure_Enable, true);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_Intensity, 1.5);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ShadowOffset, 3);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_HighlightOffset, 4);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_MidGrayBias, 0.25);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_CoarsestMipLevel, 10);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_GaussianRadius, 9);
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ClarityIntensity, 1.3);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectFloatParameters.ToneMap_LocalExposure_ClarityCoarsestMipLevel,
    0
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LocalExposure_ClarityLuminanceRange,
    mod.CreateVector(0.88, 1, 0)
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_Bloom_Scale,
    mod.CreateVector(0.88, 1, 0)
  );
  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_Bloom_GaussianSharpness, 0);
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtBias,
    mod.CreateVector(0, 0, 0)
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtFactor,
    mod.CreateVector(1, 1, 1)
  );
  mod.SetScreenEffectParameter(
    mod.ScreenEffectVectorParameters.ToneMap_LensEffects_LensDirtExponent,
    mod.CreateVector(1, 1, 1)
  );

  mod.SetScreenEffectParameter(mod.ScreenEffectFloatParameters.ToneMap_LensEffects_LensDirtBloomGainMin, 0.1);
}
