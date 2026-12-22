    // Keep both eyes independent. A regular blink and a smiling wink share
    // the same continuous lid curves, but close at different heights.
    const FACE = {
      neutral:   { label: '常规风纪', eyes: [1, 1], mouth: [0, .13] },
      softsmile: { label: '温柔浅笑', eyes: [.84, .84], smile: .38, brow: [.06, .08, .10],
                   mouth: [0, .64], cheek: .22, roll: -1.8 },
      smile:     { label: '笑眼弯月', eyes: [0, 0], smile: 1, brow: [.12, .12, .05],
                   mouth: [.13, .72], cheek: .37, pitch: -1, roll: 1.4 },
      grin:      { label: '开心露齿', eyes: [0, 0], smile: 1, brow: [.34, .31, .22],
                   mouth: [.61, .92], cheek: .56, pitch: 2, roll: -3.4 },
      wink:      { label: '左眼 Wink', eyes: [0, .71], smile: .90, brow: [-.05, .09, .19],
                   mouth: [0, .73], cheek: .38, roll: 5.7, skew: .22 },
      winkr:     { label: '右眼 Wink', eyes: [.78, 0], smile: .92, brow: [.12, -.06, .16],
                   mouth: [0, .73], cheek: .38, roll: -5.7, skew: -.22 },
      curious:   { label: '歪头疑惑', eyes: [1.03, .87], brow: [.48, -.28, .08],
                   mouth: [.10, -.08], round: .49, look: [.22, .09], roll: -7, pitch: 1.1 },
      surprise:  { label: '惊讶', eyes: [1.17, 1.17], brow: [.74, .72, .26],
                   mouth: [.54, 0], round: .94, iris: .89, pitch: 2 },
      angry:     { label: '生气瞪视', eyes: [.80, .80], brow: [-.55, -.55, -1],
                   mouth: [0, -.89], cheek: .30, glare: .95, pitch: -2.8, look: [0, .16], iris: .96 },
      pout:      { label: '气鼓鼓', eyes: [1.05, 1.05], brow: [-.10, -.09, -.18],
                   mouth: [0, -.67], cheek: .42, puff: 1, round: .64, pitch: -.8 },
      cry:       { label: '委屈含泪', eyes: [.94, .94], brow: [-.1, -.12, .93],
                   mouth: [.14, -.26], cheek: .38, tears: 1, pitch: -2.3, look: [0, .18], iris: 1.028 },
      pleading:  { label: '眼巴巴', eyes: [.975, .975], brow: [-.48, -.46, .04],
                   mouth: [0, -.09], cheek: .29, pleading: 1, iris: .985, look: [0, .035], roll: -1.2 },
      dark:      { label: '无语黑脸', eyes: [.96, .94], brow: [-.08, 0, .29],
                   mouth: [0, .16], shade: 1, glare: .28, pitch: -3.6, roll: 1.2 },
      shy:       { label: '害羞脸红', eyes: [.81, .84], smile: .18, brow: [.01, -.07, .59],
                   mouth: [0, .25], cheek: .98, pitch: -3.6, roll: 3.2, look: [-.62, -.27] },
      jelly:     { label: '发现绿冻', eyes: [1.12, 1.12], brow: [.45, .45, .18],
                   mouth: [.36, .64], cheek: .38, sparkle: 1, iris: 1.04, pitch: 1.5 },
      half:      { label: '半眯懒眼', eyes: [.39, .40], brow: [-.17, -.17, -.07],
                   mouth: [0, .01], look: [0, .035], pitch: -1.5, roll: 1.8 },
      smug:      { label: '得意侧目', eyes: [.53, .66], smile: .42, brow: [.20, -.20, -.16],
                   mouth: [0, .71], skew: .96, cheek: .15, look: [.62, .08], roll: -3.8 },
      think:     { label: '托腮思索', eyes: [.86, .82], brow: [.32, -.14, .12],
                   mouth: [.04, -.12], round: .42, skew: .26, look: [.46, .34], roll: 4.8, pitch: 2.2 },
      tease:     { label: '俏皮调侃', eyes: [.74, .92], smile: .56, brow: [.36, -.12, -.12],
                   mouth: [.12, .78], skew: -.72, cheek: .28, look: [-.38, .10], roll: -5.2, pitch: -.8 },
      warm:      { label: '暖心宠溺', eyes: [.68, .68], smile: .66, brow: [.16, .16, .34],
                   mouth: [.06, .76], cheek: .44, iris: 1.045, look: [0, -.06], roll: 4.2, pitch: -1.8 },
      awestruck: { label: '闪亮期待', eyes: [1.14, 1.14], smile: .24, brow: [.52, .52, .16],
                   mouth: [.32, .82], cheek: .42, sparkle: .88, iris: 1.06, pitch: 2.4, roll: -2.2 },
      fluster:   { label: '慌张脸红', eyes: [1.08, 1.04], brow: [.38, .26, .72],
                   mouth: [.26, -.16], round: .62, cheek: .92, iris: .93, look: [.52, -.18], roll: -4.4, pitch: -1.8 },
      sigh:      { label: '轻叹无奈', eyes: [.52, .52], brow: [-.18, -.16, .56],
                   mouth: [.16, -.22], round: .38, cheek: .14, look: [-.16, -.22], roll: 3.0, pitch: -3.4 },
      serious:   { label: '认真专注', eyes: [.88, .88], brow: [-.22, -.22, -.42],
                   mouth: [0, -.06], glare: .36, iris: .97, look: [0, .06], pitch: -1.2 },
      listen:    { label: '歪头倾听', eyes: [1.04, 1.04], smile: .20, brow: [.22, .14, .14],
                   mouth: [.04, .42], cheek: .16, iris: 1.02, look: [-.12, .05], roll: 4.5, pitch: .8 }
    };

    function expressionParams(pose) {
      const [left, right, form] = pose.brow || [0, 0, 0];
      const [x, y] = pose.look || [0, 0];
      return {
        ParamEyeLOpen: pose.eyes[0], ParamEyeROpen: pose.eyes[1],
        ParamEyeSmile: pose.smile || 0, ParamBrowLY: left, ParamBrowRY: right,
        ParamBrowForm: form, ParamEyeBallX: x, ParamEyeBallY: y,
        ParamMouthOpenY: pose.mouth[0], ParamMouthForm: pose.mouth[1],
        ParamCheek: pose.cheek || 0, ParamPuff: pose.puff || 0, ParamTears: pose.tears || 0,
        ParamShade: pose.shade || 0, ParamIris: pose.iris || 1, ParamRound: pose.round || 0,
        ParamSparkle: pose.sparkle || 0, ParamGlare: pose.glare || 0, ParamSkew: pose.skew || 0,
        ParamExprRoll: pose.roll || 0, ParamExprPitch: pose.pitch || 0,
        ParamPleading: pose.pleading || 0
      };
    }

    const EXPR_PARAM_KEYS = Object.keys(expressionParams(FACE.neutral));
    Object.assign(state.p, expressionParams(FACE.neutral));

    function buildExpressions() {
      const tray = document.getElementById('expressions');
      for (const [tag, pose] of Object.entries(FACE)) {
        const button = document.createElement('button');
        button.className = 'expr-btn';
        button.dataset.expr = tag;
        button.title = '[' + tag + ']';
        button.textContent = pose.label;
        button.setAttribute('aria-pressed', String(tag === state.expr));
        tray.appendChild(button);
      }
    }

    function applyExpression(name, {animate = true, duration = null, gestureScale = 1.0} = {}) {
      if (!Object.hasOwn(FACE, name)) return;
      const target = expressionParams(FACE[name]);
      const start = performance.now();
      if (animate && !state.poseLock && !state.stressActive && !state.routine && gestureScale > 0.01) {
        beginGesture(name, start, gestureScale);
      } else {
        state.gesture = null;
      }
      const dur = (typeof duration === 'number' && duration > 40)
        ? duration
        : (name === 'surprise' || name === 'fluster' ? 180
          : ['shy','cry','warm','sigh','pleading'].includes(name) ? 340 : 245);
      if (animate) {
        // Start from the last displayed shape, including partially faded shading and tears.
        state.exprTransition = { from: {...state.p}, to: target, start, duration: dur };
      } else {
        state.exprTransition = null;
        Object.assign(state.p, target);
        phys.gazeX = target.ParamEyeBallX;
        phys.gazeY = -target.ParamEyeBallY;
        phys.irisScale = target.ParamIris;
        phys.irisScaleVel = phys.gazeVx = phys.gazeVy = 0;
        state.trackingX = state.trackingY = 0;
      }
      state.expr = name;
      markExpression(name);
      syncSlidersUI();
    }

    function markExpression(name) {
      document.querySelectorAll('.expr-btn').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.expr === name));
      });
    }

    function blendExpression(now) {
      const tr = state.exprTransition;
      if (!tr) return;
      const t = arClamp((now - tr.start) / tr.duration, 0, 1);
      // Gaze starts first, then the lids and mouth. Skin colour and the head settle last.
      for (const key of EXPR_PARAM_KEYS) {
        let x = t;
        if (key.startsWith('ParamEyeBall')) x = t / .60;
        else if (key.startsWith('ParamEye')) x = t / .80;
        else if (key.startsWith('ParamMouth') || key === 'ParamRound') x = (t - .05) / .88;
        else if (key.startsWith('ParamExpr') || key === 'ParamCheek') x = (t - .12) / .88;
        state.p[key] = tr.from[key] + (tr.to[key] - tr.from[key]) * arSmoothstep(x);
      }
      if (t >= 1) state.exprTransition = null;
      if (t >= 1 || !document.getElementById('tab-params').classList.contains('hidden')) syncSlidersUI();
    }

    function blinkAt(now) {
      // The lids meet briefly. At full closure there must be no iris leaking
      // through and no jump between an open texture and a closed texture.
      if (!state.autoBlink || state.stressActive) return 1;
      const ms = now - nextBlinkAt;
      if (ms < 0) return 1;
      if (ms < 84) return 1 - arSmoothstep(ms / 84);
      if (ms < 127) return 0;
      if (ms < 267) return arSmoothstep((ms - 127) / 140);
      state.doubleBlink = !state.doubleBlink && Math.random() < .10;
      nextBlinkAt = now + (state.doubleBlink ? 115 : 2350 + Math.random() * 3050);
      return 1;
    }
