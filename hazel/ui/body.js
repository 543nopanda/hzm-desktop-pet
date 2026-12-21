    let lastTime = performance.now();
    let fpsFrames = 0, fpsLast = performance.now();
    let nextBlinkAt = performance.now() + 2600;

    // Unified Forward-Lean Parameter Evaluator across 4 GitHub-referenced algorithms:
    // - 'psd2live': 3D solid pelvis-hinge pinhole perspective + recessed arms behind torso
    // - 'langcore': Body -> Neck -> Head unified FK chain + counter-pitched level gaze + clipped neck shadow
    // - 'agent-kit': Six-way decoupled shoulder lift + chest expansion + waist tuck + arm spread
    // - 'hybrid': Combines psd2live 3D perspective + langcore exact FK neck lock + decoupled arm-behind-chest occlusion
    function computeLeanRig(dz, algo) {
      if (algo === 'psd2live') {
        return {
          collarDrop: dz >= 0 ? 28.0 * dz : 12.0 * dz,
          chestScaleX: dz >= 0 ? 0.13 * dz : 0.08 * dz,
          waistScaleX: dz >= 0 ? -0.045 * dz : 0.025 * dz,
          armInwardX: dz >= 0 ? 10.5 * dz : -5.0 * dz,
          armDropY: dz >= 0 ? 17.0 * dz : 7.0 * dz,
          armScale: 1.0 - dz * 0.045,
          armRotDeg: dz * 3.2,
          headLeanX: 0,
          headLeanScale: dz >= 0 ? (1.0 + dz * 0.105) : (1.0 + dz * 0.075),
          leanPitchDeg: dz >= 0 ? (-dz * 10.5) : (-dz * 6.5),
          leanRollDeg: 0,
          leanGazeY: dz >= 0 ? (dz * 0.28) : (dz * 0.16),
          backHairScaleDelta: -dz * 0.06,
          frontHairBoost: 1.0 + dz * 0.032,
          frontHairDrapeY: dz * 4.2,
          ptSwingDeg: dz * 9.0,
          neckShadowAlpha: dz > 0 ? 0.24 * dz : 0,
        };
      }
      if (algo === 'langcore') {
        return {
          collarDrop: dz >= 0 ? 20.0 * dz : 10.0 * dz,
          chestScaleX: dz >= 0 ? 0.08 * dz : 0.05 * dz,
          waistScaleX: 0,
          armInwardX: dz >= 0 ? 4.5 * dz : -2.5 * dz,
          armDropY: dz >= 0 ? 14.0 * dz : 6.0 * dz,
          armScale: 1.0 - dz * 0.015,
          armRotDeg: dz * 1.8,
          headLeanX: 0,
          headLeanScale: dz >= 0 ? (1.0 + dz * 0.08) : (1.0 + dz * 0.06),
          leanPitchDeg: dz >= 0 ? (-dz * 5.5) : (-dz * 4.0),
          leanRollDeg: dz * 1.6,
          leanGazeY: dz >= 0 ? (dz * 0.16) : (dz * 0.10),
          backHairScaleDelta: -dz * 0.035,
          frontHairBoost: 1.0 + dz * 0.02,
          frontHairDrapeY: dz * 2.2,
          ptSwingDeg: dz * 5.0,
          neckShadowAlpha: dz > 0 ? 0.28 * dz : 0,
        };
      }
      if (algo === 'agent-kit') {
        return {
          collarDrop: dz >= 0 ? 12.0 * dz : 7.0 * dz,
          chestScaleX: dz >= 0 ? 0.15 * dz : 0.09 * dz,
          waistScaleX: dz >= 0 ? -0.055 * dz : 0.03 * dz,
          armInwardX: dz >= 0 ? -3.0 * dz : 2.0 * dz,
          armDropY: dz >= 0 ? 8.0 * dz : 4.0 * dz,
          armScale: 1.0 + dz * 0.03,
          armRotDeg: -dz * 2.2,
          headLeanX: dz * -2.5,
          headLeanScale: dz >= 0 ? (1.0 + dz * 0.11) : (1.0 + dz * 0.07),
          leanPitchDeg: dz >= 0 ? (-dz * 6.0) : (-dz * 4.0),
          leanRollDeg: dz * 2.5,
          leanGazeY: dz >= 0 ? (dz * 0.18) : (dz * 0.12),
          backHairScaleDelta: -dz * 0.03,
          frontHairBoost: 1.0 + dz * 0.022,
          frontHairDrapeY: dz * 2.4,
          ptSwingDeg: dz * 4.5,
          neckShadowAlpha: dz > 0 ? 0.14 * dz : 0,
        };
      }
      // 'hybrid' (Optimal Fusion: psd2live 3D pinhole slab + langcore exact FK neck lock + arm-behind-chest occlusion + subtle curious roll)
      return {
        collarDrop: dz >= 0 ? 26.0 * dz : 12.0 * dz,
        chestScaleX: dz >= 0 ? 0.125 * dz : 0.075 * dz,
        waistScaleX: dz >= 0 ? -0.042 * dz : 0.022 * dz,
        armInwardX: dz >= 0 ? 9.5 * dz : -4.5 * dz,
        armDropY: dz >= 0 ? 16.5 * dz : 7.0 * dz,
        armScale: 1.0 - dz * 0.04,
        armRotDeg: dz * 2.8,
        headLeanX: dz * -3.8,
        headLeanScale: dz >= 0 ? (1.0 + dz * 0.105) : (1.0 + dz * 0.075),
        leanPitchDeg: dz >= 0 ? (-dz * 9.5) : (-dz * 6.0),
        leanRollDeg: dz >= 0 ? (dz * 2.8) : (dz * 1.4),
        leanGazeY: dz >= 0 ? (dz * 0.26) : (dz * 0.14),
        backHairScaleDelta: -dz * 0.055,
        frontHairBoost: 1.0 + dz * 0.030,
        frontHairDrapeY: dz * 3.8,
        ptSwingDeg: dz * 8.5,
        neckShadowAlpha: dz > 0 ? 0.25 * dz : 0,
      };
    }

