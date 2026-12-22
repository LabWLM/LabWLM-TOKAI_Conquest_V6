type EngineerAirProfile = {
  name: string;
  nativeName: string;
  flags: number[][];
  air: number[][];
  groundOnly: boolean;
};
const engineerAirProfiles: EngineerAirProfile[] = [
  {
    name: "Plaza",
    nativeName: "Plaza",
    flags: [
      [200, 45.95728, 64.90135, 164.90289],
      [204, -23.06712, 65.36011, 28.69244]
    ],
    air: [],
    groundOnly: true
  },
  {
    name: "Paradise",
    nativeName: "Paradise",
    flags: [
      [200, -1.62815, 54.94047, 290.0548],
      [204, 24.07878, 69.12565, 118.34184]
    ],
    air: [
      [30000, 158.46622, 49.84451, -77.76447],
      [30001, -97.88224, 49.8445, 503.12814]
    ],
    groundOnly: false
  },
  {
    name: "Aftermath",
    nativeName: "Aftermath",
    flags: [
      [200, -570.7238, 53.9695, -143.9811],
      [204, -649.76737, 58.75115, 72.7168]
    ],
    air: [],
    groundOnly: true
  },
  {
    name: "Abbasid",
    nativeName: "Abbasid",
    flags: [
      [200, -174.942, 64.81074, -26.5188],
      [204, 36.6377, 64.10813, 14.4504]
    ],
    air: [],
    groundOnly: false
  },
  {
    name: "Capstone",
    nativeName: "Capstone",
    flags: [
      [200, -152.854, 137.613, 160.565],
      [205, 159.642, 158.207, 273.314]
    ],
    air: [
      [30002, -344.085, 128.284, 39.4375],
      [30003, -386.549, 132.484, 41.2479],
      [30004, -346.088, 128.194, 26.6996],
      [30005, 352.443, 134.056, 489.671],
      [30006, 261.182, 140.02, 457.755],
      [30007, 337.037, 133.683, 478.214]
    ],
    groundOnly: false
  },
  {
    name: "Eastwood",
    nativeName: "Eastwood",
    flags: [
      [200, -173.066, 233.0919, 0.47342],
      [204, 193.212, 240.0609, -185.247]
    ],
    air: [
      [30008, -485.0228, 227.17404, 173.0779],
      [30009, -476.3422, 227.02487, 189.3714],
      [30010, 402.45098, 243.28714, -162.1155],
      [30011, 429.9661, 246.00442, -198.5693]
    ],
    groundOnly: false
  },
  {
    name: "Battery",
    nativeName: "Battery",
    flags: [
      [200, 631.53, 75.3772, 196.612],
      [204, 882.355, 85.7281, 212.02]
    ],
    air: [],
    groundOnly: false
  },
  {
    name: "Aftermath_Portal",
    nativeName: "",
    flags: [
      [200, -117.91542, 220.7489, -2.21501],
      [202, 149.19833, 214.46348, 3.82666]
    ],
    air: [],
    groundOnly: true
  }
];
type EngineerAirFault = { reason: string; id: number; directId?: number };
type EngineerAirEvidence = {
  phase: string;
  enumerated: number;
  expected: number[];
  tagged: number[];
  direct: number;
  faults: EngineerAirFault[];
};
type EngineerAirRead = {
  state: "air" | "none" | "unknown";
  map: string;
  reason: string;
  matched: number;
  evidence: EngineerAirEvidence;
};
const engineerAirAllowVerifiedEnumeration = true;
let engineerAirCaseKeys: string[] = [];
let engineerAirLast: EngineerAirRead | undefined;
function engineerAirResult(
  state: EngineerAirRead["state"],
  map: string,
  reason: string,
  matched: number,
  evidence: EngineerAirEvidence
): EngineerAirRead {
  return { state, map, reason, matched, evidence };
}
function engineerAirProbe(): EngineerAirRead {
  let map = "";
  const e: EngineerAirEvidence = {
    phase: "map_fingerprint",
    enumerated: -1,
    expected: [],
    tagged: [],
    direct: 0,
    faults: []
  };
  try {
    let profile: EngineerAirProfile | undefined;
    for (const item of engineerAirProfiles) {
      const native =
        item.nativeName === "Plaza"
          ? mod.Maps.Plaza
          : item.nativeName === "Paradise"
            ? mod.Maps.Paradise
            : item.nativeName === "Aftermath"
              ? mod.Maps.Aftermath
              : item.nativeName === "Abbasid"
                ? mod.Maps.Abbasid
                : item.nativeName === "Capstone"
                  ? mod.Maps.Capstone
                  : item.nativeName === "Eastwood"
                    ? mod.Maps.Eastwood
                    : item.nativeName === "Battery"
                      ? mod.Maps.Battery
                      : undefined;
      if (item.nativeName !== "" && (native === undefined || !mod.IsCurrentMap(native))) continue;
      let matches = true;
      for (const f of item.flags) {
        const flag = mod.GetCapturePoint(f[0]);
        if (
          !mod.IsValid(flag) ||
          mod.GetObjId(flag) !== f[0] ||
          !matchesMapPosition(mod.GetObjectPosition(flag), f)
        ) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;
      if (profile) return engineerAirResult("unknown", "", "ambiguous_variant", 0, e);
      profile = item;
    }
    if (!profile) return engineerAirResult("unknown", "", "unknown_variant", 0, e);
    map = profile.name;
    for (const tag of profile.air) e.expected.push(tag[0]);
    e.phase = "enumeration";
    const all = mod.GetAllVehicleSpawners(),
      count = mod.CountOf(all);
    if (!Number.isInteger(count) || count < 0 || count > 1024)
      return engineerAirResult("unknown", map, "unreadable_spawners", 0, e);
    e.enumerated = count;
    const seen: number[] = [];
    const witnessed: { candidate: mod.VehicleSpawner; tag: number[] }[] = [];
    for (const index of portalIndices(count)) {
      const candidate = portalValue<mod.VehicleSpawner>(all, index);

      if (!mod.IsValid(candidate)) return engineerAirResult("unknown", map, "invalid_spawner", 0, e);
      const id = mod.GetObjId(candidate);
      if (!Number.isInteger(id)) return engineerAirResult("unknown", map, "invalid_id", 0, e);
      if (id < 30000 || id >= 30012) continue;
      if (seen.includes(id)) {
        e.faults.push({ id, reason: "duplicate_air_id" });
        return engineerAirResult("unknown", map, "duplicate_air_id", 0, e);
      }
      seen.push(id);
      let tag: number[] | undefined;
      for (const expected of profile.air) {
        if (expected[0] === id) {
          tag = expected;
          break;
        }
      }
      if (!tag) {
        e.faults.push({ id, reason: "foreign_air_id" });
        return engineerAirResult("unknown", map, "foreign_air_id", 0, e);
      }
      if (!matchesMapPosition(mod.GetObjectPosition(candidate), tag)) {
        e.faults.push({ id, reason: "air_position_mismatch" });
        return engineerAirResult("unknown", map, "air_position_mismatch", 0, e);
      }
      e.tagged.push(id);
      witnessed.push({ candidate, tag });
    }
    if (witnessed.length === 0) {
      if (profile.groundOnly) return engineerAirResult("none", map, "ground_only_export", 0, e);
      return engineerAirResult(
        "unknown",
        map,
        profile.air.length ? "marked_spawner_missing" : "unverified_vehicle_default",
        0,
        e
      );
    }
    let contradiction = "";
    for (const w of witnessed) {
      const id = w.tag[0];
      e.phase = "direct_lookup";
      const direct = mod.GetVehicleSpawner(id);
      if (!mod.IsValid(direct)) {
        e.faults.push({ id, reason: "direct_invalid" });
        continue;
      }
      e.phase = "direct_id";
      const directId = mod.GetObjId(direct);
      if (directId !== id) {
        e.faults.push({ id, directId, reason: "direct_id_mismatch" });
        if (!contradiction) contradiction = "direct_id_mismatch";
        continue;
      }
      e.phase = "direct_equals";
      if (mod.Equals(w.candidate, direct) === true) {
        e.direct++;
        continue;
      }
      const alias: EngineerAirFault = { id, directId, reason: "direct_equals_mismatch" };
      e.faults.push(alias);
      e.phase = "direct_position";
      if (!matchesMapPosition(mod.GetObjectPosition(direct), w.tag)) {
        alias.reason = "direct_position_mismatch";
        if (!contradiction) contradiction = "direct_position_mismatch";
      }
    }
    e.phase = "complete";
    if (contradiction) return engineerAirResult("unknown", map, contradiction, 0, e);
    if (e.faults.length === 0) return engineerAirResult("air", map, "tagged_spawner_present", e.direct, e);
    if (
      engineerAirAllowVerifiedEnumeration &&
      profile.nativeName !== "" &&
      e.expected.length > 0 &&
      e.tagged.length === e.expected.length
    )
      return engineerAirResult("air", map, "verified_enumeration_fallback", e.tagged.length, e);
    return engineerAirResult("unknown", map, e.faults[0].reason, 0, e);
  } catch {
    return engineerAirResult("unknown", map, "sdk_read_fault", 0, e);
  }
}
function engineerHasAir() {
  const info = engineerAirProbe();
  engineerAirLast = info;
  const failures: string[] = [];
  for (const f of info.evidence.faults) if (!failures.includes(f.reason)) failures.push(f.reason);
  failures.sort();
  const key =
    info.state + "|" + info.map + "|" + info.reason + "|" + info.evidence.phase + "|" + failures.join(",");
  if (engineerAirCaseKeys.length < 8 && !engineerAirCaseKeys.includes(key)) {
    engineerAirCaseKeys.push(key);
    try {
      console.log("[P3ENG-AIR] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), ...info }));
    } catch {}
  }
  return info.state === "air";
}
