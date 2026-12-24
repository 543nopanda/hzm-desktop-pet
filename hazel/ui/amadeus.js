    // ================= AMADEUS CONVERSATIONAL LIVE2D ENGINE =================
    const amadeus = {
      speaking: false,
      listening: false,
      audioCtx: null,
      analyser: null,
      freqData: null,
      waveform: null,
      audioSource: null,
      blobUrl: null,
      generation: 0,
      request: null,
      playbackTimer: null,
      speechPeak: .105,
      speechBeat: 0,
      activeAudioEl: null,
      mouthEnv: 0,
      syllablePulse: 0,
      callStart: Date.now(),
      returnTimer: null,
      softReturnTimer: null,
      history: [],
      recognition: null,
      vad: { valence: 0.15, arousal: 0.30, dominance: 0.05, intensity: 0.35 },
      vadTarget: { valence: 0.15, arousal: 0.30, dominance: 0.05, intensity: 0.35 },
      timeline: [],
      beatIndex: -1,
      speechStartTime: 0,
      speechEstDurationMs: 2000,
      microGazeX: 0,
      microGazeY: 0,
      nextMicroGazeAt: 0,
      onsetEnv: 0,
      lastExprLabel: 'neutral',
      singing: false,
      vocalEnergy: 0,
      bassBeat: 0,
      coverTrack: null,
      coverTracks: [],
      coverFilter: 'all',
      nextSingExprAt: 0,
      singMood: 'warm',
      sideAnalyser: null,
      sideFreqData: null,
      singNodes: [],
      singFloor: 0.014,
      singPeak: 0.14,
      singGateOpen: false,
      vocalGate: null,
      vocalTimer: null,
      vocalDetected: false,
      singSilentTime: 0,
      singHighNote: 0,
      singFeeling: 0,
      singVocalSmooth: 0,
      singTrackData: null,
      moodOnline: false,
      mood: { score: 78, level: 'great', label: '心情超好', accept_rate: 1, reason: '' },
    };

    const SING_MOOD_PALETTES = {
      bright:    ['smile', 'warm', 'softsmile', 'wink'],
      warm:      ['warm', 'softsmile', 'smile', 'listen'],
      tender:    ['softsmile', 'warm', 'sigh', 'listen'],
      gentle:    ['softsmile', 'listen', 'warm', 'think'],
      playful:   ['tease', 'wink', 'smile', 'grin'],
      energetic: ['grin', 'smile', 'wink', 'winkr'],
    };

    const CLIENT_CLAUSE_RULES = [
      [/(活了|(?<![a-zA-Z])sm(?![a-zA-Z])|wqndyd|iceb|艾斯比|有病吧|神经|赶紧滚|闭嘴|闹麻了|气死灰泽满|怎么这么区)/i, 'angry'],
      [/(吓我一跳|吓了一跳|大吃一惊|震惊|什么[！!？?]+|不会吧[！!？?]|居然|天哪)/i, 'surprise'],
      [/(诶诶|别乱说|别一直盯|才…才|才不是.*呢|乱讲|脸红|心虚|捂脸|讨厌啦|哪有)/i, 'fluster'],
      [/(哇塞|哇[！!，,]|太厉害|好厉害|太帅了|绝了|好期待|冲冲冲|超喜欢|闪闪|亮晶晶)/i, 'awestruck'],
      [/(眼巴巴|可怜巴巴|巴巴地望着)/, 'pleading'],
      [/(哈哈哈|好耶|太爽了|笑死|开怀|大笑)/i, 'grin'],
      [/(笨蛋|自作多情|赖皮|摸鱼|嘴硬|少在那边|抓到你|才不信|切[，,！!]|小样|逗你)/i, 'tease'],
      [/(那当然|我就知道|算你有眼光|哼哼|得意|轻轻松松|小意思)/i, 'tease'],
      [/(气鼓鼓|鼓腮|撅嘴|不理你|哼[！!，,]|过分)/i, 'pout'],
      [/(风纪|违纪|不许|气死|皱眉|站住)/i, 'angry'],
      [/(悄悄|秘密|给你个|眨眼|wink|嘿嘿|嘻嘻)/i, 'wink'],
      [/(辛苦啦|辛苦了|早点休息|陪着你|陪你|抱抱|晚安|好好吃饭|暖暖|照顾|乖|摸摸|别熬夜|放心)/i, 'warm'],
      [/(慢慢来|没关系|舒服|安稳|放松|挺好|自在|温柔|浅笑|还好)/i, 'softsmile'],
      [/(开心|太好了|太棒了|真棒|谢谢|真好|恭喜|喜欢|不错|好玩|搞定|哈哈)/i, 'smile'],
      [/(让我想想|仔细想想|这么说|话说|不过|可是|但是|其实|好像|大概|应该|如果|难道说|嗯…)/i, 'think'],
      [/(认真|必须|一定|记住|注意|说正经|老实说|首先|关键)/i, 'serious'],
      [/(唉|算了|没办法|拿你没|可惜|叹气|无奈)/i, 'sigh'],
      [/(呜呜|委屈|难过|哭了|好痛|倒霉)/i, 'cry'],
      [/(好困|想睡|好累|累了|撑不住|蔫掉|无语|不想动|困了)/i, 'half'],
      [/(不好意思|害羞|小声|受用|夸灰泽满|突然这样)/i, 'shy'],
      [/([？?]|(吗|么|呢|诶|呀)[？?]?$|(怎么|为什么|真的吗|真的假的|后来呢|奇怪|咦|诶))/i, 'curious'],
      [/(嗯嗯|我在听|继续说|然后呢|对了|说到这个|原来如此)/i, 'listen'],
    ];

    const CLIENT_EXPR_PARTNERS = {
      neutral: ['listen', 'softsmile', 'think'], listen: ['softsmile', 'curious', 'think'],
      softsmile: ['warm', 'listen', 'smile'], warm: ['softsmile', 'smile', 'wink'],
      smile: ['softsmile', 'wink', 'grin'], grin: ['smile', 'awestruck', 'winkr'],
      awestruck: ['grin', 'smile', 'wink'], jelly: ['awestruck', 'grin', 'smile'],
      pleading: ['listen', 'shy', 'softsmile'],
      curious: ['think', 'listen', 'softsmile'], surprise: ['curious', 'awestruck', 'fluster'],
      think: ['listen', 'curious', 'serious'], serious: ['think', 'listen', 'softsmile'],
      tease: ['wink', 'pout', 'smile'], smug: ['winkr', 'smile', 'tease'],
      pout: ['tease', 'fluster', 'sigh'], angry: ['pout', 'serious', 'sigh'],
      shy: ['fluster', 'softsmile', 'warm'], fluster: ['shy', 'pout', 'softsmile'],
      sigh: ['half', 'softsmile', 'listen'], half: ['sigh', 'listen', 'softsmile'],
      cry: ['sigh', 'shy', 'softsmile'], dark: ['half', 'sigh', 'serious'],
      wink: ['smile', 'tease', 'softsmile'], winkr: ['smile', 'softsmile', 'tease'],
    };

    function buildClientTimeline(cleanText, baseExpr = 'neutral', baseVad = null) {
      const txt = String(cleanText || '').trim();
      const bv = Number.isFinite(baseVad?.valence) ? baseVad.valence : 0.15;
      const ba = Number.isFinite(baseVad?.arousal) ? baseVad.arousal : 0.30;
      const bd = Number.isFinite(baseVad?.dominance) ? baseVad.dominance : 0.05;
      const bi = Number.isFinite(baseVad?.intensity) ? baseVad.intensity : 0.45;
      const fallbackExpr = Object.hasOwn(FACE, baseExpr) ? baseExpr : 'neutral';
      if (!txt) {
        return [{ index: 0, text: '', expr: fallbackExpr, start_ratio: 0, end_ratio: 1,
          valence: bv, arousal: ba, dominance: bd, intensity: bi, blend_ms: 245 }];
      }
      const raw = txt.split(/(?<=[。！？!?；;…，,])/).map(s => s.trim()).filter(Boolean);
      const clauses = [];
      for (const s of raw) {
        const aud = (s.match(/[\u4e00-\u9fffA-Za-z0-9]/g) || []).length;
        if (!clauses.length) clauses.push(s);
        else if (aud < 3 && !/^(哇|哼|什么|唉|哈哈|诶)[！!？?…]*$/.test(s)) clauses[clauses.length - 1] += s;
        else clauses.push(s);
      }
      while (clauses.length > 4) {
        clauses[clauses.length - 2] += clauses.pop();
      }
      const beats = clauses.map((c, idx) => {
        let expr = idx === 0 ? fallbackExpr : 'softsmile';
        for (const [re, tag] of CLIENT_CLAUSE_RULES) {
          if (re.test(c) && Object.hasOwn(FACE, tag)) { expr = tag; break; }
        }
        return { index: idx, text: c, expr, valence: bv, arousal: ba, dominance: bd, intensity: bi };
      });
      for (let i = 1; i < beats.length; i++) {
        if (beats[i].expr === beats[i - 1].expr) {
          const alts = CLIENT_EXPR_PARTNERS[beats[i].expr] || ['softsmile', 'listen'];
          beats[i].expr = alts.find(x => x !== beats[i].expr && Object.hasOwn(FACE, x)) || beats[i].expr;
        }
      }
      const weights = beats.map((b, i) => {
        const aud = (b.text.match(/[\u4e00-\u9fffA-Za-z0-9]/g) || []).length;
        const pause = i === beats.length - 1 ? 0 : (/[。！？!?；;…]$/.test(b.text) ? 2.2 : 1.0);
        return Math.max(2.5, aud + pause);
      });
      const total = weights.reduce((s, w) => s + w, 0) || 1;
      let acc = 0;
      return beats.map((b, i) => {
        const start_ratio = i === 0 ? 0 : +(acc / total).toFixed(3);
        acc += weights[i];
        const end_ratio = i === beats.length - 1 ? 1 : +(acc / total).toFixed(3);
        const blend_ms = (b.expr === 'surprise' || b.expr === 'fluster' || b.expr === 'awestruck') ? 185
          : (b.expr === 'shy' || b.expr === 'cry' || b.expr === 'warm' || b.expr === 'sigh') ? 320 : 245;
        return { ...b, start_ratio, end_ratio, blend_ms };
      });
    }

    function stepAmadeusExpressionTimeline(now, dt, speech) {
      const a = amadeus;
      const follow = speed => 1 - Math.exp(-speed * dt);
      if (!speech) {
        const decay = follow(0.55);
        a.vadTarget.valence = mix(a.vadTarget.valence, 0.15, decay);
        a.vadTarget.arousal = mix(a.vadTarget.arousal, 0.30, decay);
        a.vadTarget.dominance = mix(a.vadTarget.dominance, 0.05, decay);
        a.vadTarget.intensity = mix(a.vadTarget.intensity, 0.35, decay);
      }
      const sv = follow(4.8);
      a.vad.valence = mix(a.vad.valence, a.vadTarget.valence, sv);
      a.vad.arousal = mix(a.vad.arousal, a.vadTarget.arousal, sv);
      a.vad.dominance = mix(a.vad.dominance, a.vadTarget.dominance, sv);
      a.vad.intensity = mix(a.vad.intensity, a.vadTarget.intensity, sv);

      // Singing expression progression driven by track mood & vocal peaks (never awestruck)
      if (speech && a.singing) {
        const syncOn = a.singExprEnabled ?? (document.getElementById('cover-expr-sync')?.checked !== false);
        if (syncOn) {
          if (a.singSilentTime > 2.2) {
            const calmExpr = (a.singMood === 'gentle' || a.singMood === 'tender') ? 'listen' : 'softsmile';
            if (state.expr !== calmExpr && state.expr !== 'softsmile' && state.expr !== 'listen' && state.expr !== 'warm') {
              applyExpression(calmExpr, { animate: true, duration: 540, gestureScale: 0.24 });
            }
            a.nextSingExprAt = Math.max(a.nextSingExprAt, now + 4500);
          } else if (now >= a.nextSingExprAt && a.singGateOpen) {
            const rawPalette = SING_MOOD_PALETTES[a.singMood] || SING_MOOD_PALETTES.warm;
            const palette = rawPalette.filter(e => e !== 'awestruck' && Object.hasOwn(FACE, e));
            if (palette.length) {
              let nextExpr = palette[Math.floor(Math.random() * palette.length)];
              if (a.vocalEnergy > 0.58) {
                nextExpr = palette[0];
              } else if (nextExpr === state.expr && palette.length > 1) {
                nextExpr = palette[(palette.indexOf(nextExpr) + 1) % palette.length];
              }
              a.nextSingExprAt = now + 4500 + Math.random() * 3000;
              a.vadTarget.valence = (a.singMood === 'tender' || a.singMood === 'gentle') ? 0.34 : 0.62;
              a.vadTarget.arousal = a.singMood === 'energetic' ? 0.78 : (a.singMood === 'tender' ? 0.38 : 0.56);
              a.vadTarget.intensity = arClamp(0.48 + a.vocalEnergy * 0.42, 0.44, 0.90);
              applyExpression(nextExpr, { animate: true, duration: 540, gestureScale: 0.28 });
            }
          }
        }
        return;
      }

      if (!speech || !a.timeline.length) return;
      let prog = 0;
      if (a.activeAudioEl && Number.isFinite(a.activeAudioEl.duration) && a.activeAudioEl.duration > 0.1) {
        prog = arClamp(a.activeAudioEl.currentTime / a.activeAudioEl.duration, 0, 1);
      } else {
        prog = arClamp((now - a.speechStartTime) / Math.max(900, a.speechEstDurationMs), 0, 1);
      }
      let idx = 0;
      for (let i = 0; i < a.timeline.length; i++) {
        const beat = a.timeline[i];
        if (prog >= Math.max(0, (beat.start_ratio || 0) - 0.035)) idx = i;
      }
      if (idx !== a.beatIndex) {
        const beat = a.timeline[idx];
        a.beatIndex = idx;
        if (beat && Object.hasOwn(FACE, beat.expr)) {
          if (Number.isFinite(beat.valence)) a.vadTarget.valence = beat.valence;
          if (Number.isFinite(beat.arousal)) a.vadTarget.arousal = beat.arousal;
          if (Number.isFinite(beat.dominance)) a.vadTarget.dominance = beat.dominance;
          if (Number.isFinite(beat.intensity)) a.vadTarget.intensity = beat.intensity;
          a.lastExprLabel = beat.expr;
          applyExpression(beat.expr, { animate: true, duration: beat.blend_ms || 250, gestureScale: 0.56 });
        }
      }
    }

    function stepSpeechMicroExpressions(now, dt, active) {
      const m = state.micro;
      const a = amadeus;
      const follow = speed => 1 - Math.exp(-speed * dt);
      if (!active) {
        const k = Math.exp(-7 * dt);
        for (const key of Object.keys(m)) m[key] *= k;
        a.onsetEnv *= k;
        a.vocalEnergy *= k;
        a.bassBeat *= k;
        a.singHighNote *= k;
        a.singFeeling *= k;
        return;
      }
      const onsetRaw = arClamp(a.speechBeat * 1.15, 0, 1);
      a.onsetEnv = mix(a.onsetEnv, onsetRaw, follow(onsetRaw > a.onsetEnv ? 22 : 7.5));
      const onset = a.onsetEnv;
      const env = arClamp(a.mouthEnv, 0, 1);
      const val = a.vad.valence;
      const aro = a.vad.arousal;
      const inten = a.vad.intensity;
      const expr = state.expr;

      const baseLift = (0.09 + 0.14 * aro + 0.06 * inten) * onset + 0.05 * env + 0.02 * Math.sin(now * 0.0031);
      const asym = (expr === 'curious' || expr === 'think' || expr === 'tease' || expr === 'smug') ? 0.045 * (0.5 + onset) : 0.015 * Math.sin(now * 0.0023);
      let tBrowL = baseLift + asym;
      let tBrowR = baseLift - asym;
      let tBrowForm = (expr === 'warm' || expr === 'shy' || expr === 'fluster' || expr === 'sigh' || expr === 'cry')
        ? 0.10 * onset + 0.03 * env
        : (expr === 'serious' || expr === 'angry' || expr === 'pout') ? -0.09 * onset : 0.02 * Math.sin(now * 0.0027);
      let tEyeSmile = val > 0.08 ? arClamp((0.12 + 0.18 * val) * env + 0.09 * onset, 0, 0.34) : 0;
      const openAmp = (expr === 'surprise' || expr === 'curious' || expr === 'awestruck' || expr === 'fluster') ? 0.085 : 0.04;
      let tEyeOpen = openAmp * onset - (val > 0.32 ? 0.055 * env : 0);
      let tCheek = arClamp((val > 0.22 ? 0.08 : 0.025) * env * (0.55 + inten), 0, 0.14);
      let tMouthForm = arClamp(val * 0.13 * env + 0.06 * Math.sign(val || 1) * onset, -0.12, 0.16);

      if (now >= a.nextMicroGazeAt) {
        a.nextMicroGazeAt = now + 700 + Math.random() * 750;
        if (expr === 'think' || expr === 'curious') {
          a.microGazeX = (Math.random() * 0.10 + 0.03) * (Math.random() < 0.7 ? 1 : -1);
          a.microGazeY = 0.04 + Math.random() * 0.05;
        } else if (expr === 'shy' || expr === 'fluster') {
          a.microGazeX = (Math.random() * 0.10 + 0.03) * (Math.random() < 0.5 ? 1 : -1);
          a.microGazeY = -(0.03 + Math.random() * 0.05);
        } else if (onset > 0.45 && (val > 0.2 || expr === 'serious')) {
          a.microGazeX = (Math.random() - 0.5) * 0.04;
          a.microGazeY = (Math.random() - 0.5) * 0.03;
        } else {
          a.microGazeX = (Math.random() - 0.5) * 0.18;
          a.microGazeY = (Math.random() - 0.5) * 0.10;
        }
        a.microGazeX = arClamp(a.microGazeX, -0.15, 0.15);
        a.microGazeY = arClamp(a.microGazeY, -0.09, 0.09);
      }

      const t = now * 0.001;
      const swayBoost = a.singing ? (1.0 + 1.35 * arClamp(a.bassBeat * 1.4, 0, 1)) : 1.0;
      const tRoll = Math.sin(t * (2.1 + 0.9 * aro)) * (1.2 + 1.8 * aro * inten) * swayBoost;
      let tPitch = -onset * (1.1 + 1.8 * aro + 0.9 * inten) - (a.singing ? a.bassBeat * 2.2 : 0);
      const tYaw = Math.sin(t * 1.45 + 0.7) * (1.1 + 1.5 * aro) * arSmoothstep(env / 0.15);

      if (a.singing) {
        const high = arClamp(a.singHighNote, 0, 1);
        const feel = arClamp(a.singFeeling, 0, 1);
        const singingNow = a.singGateOpen ? 1 : 0;
        const ve = arClamp(a.vocalEnergy, 0, 1);
        // Slow melodic phrasing waves keep expressions subtly alive even between switches.
        const w1 = Math.sin(t * 1.15);
        const w2 = Math.sin(t * 0.63 + 1.4);
        tBrowL = 0.06 * ve + 0.04 * w1 + 0.025 * w2 + 0.09 * high;
        tBrowR = 0.06 * ve + 0.04 * w1 - 0.025 * w2 + 0.09 * high;
        tBrowForm = 0.38 * high + 0.14 * feel + 0.05 * w2;
        // High-note effort squint + soft heartfelt eye-smile + rosy feeling blush.
        tEyeOpen = -0.45 * high - 0.08 * feel * (0.5 + 0.5 * w2) + 0.03 * onset * singingNow;
        tEyeSmile = arClamp(0.26 * feel + 0.22 * high + 0.10 * ve + 0.05 * (0.5 + 0.5 * w1), 0, 0.56);
        tCheek = arClamp(0.46 * feel + 0.18 * high + 0.06 * ve, 0, 0.58);
        tMouthForm = singingNow * arClamp(tMouthForm + 0.14 * feel + 0.07 * w1 - 0.09 * high, -0.18, 0.22);
        tPitch = 2.8 * high - a.bassBeat * 2.2 * (1 - high * 0.65) + 1.2 * w1;
        // Natural musical gaze drift; softens slightly upward and steadies on high notes.
        a.microGazeX = mix(a.microGazeX, w2 * 0.09, follow(2.2)) * (1 - 0.60 * high);
        a.microGazeY = mix(a.microGazeY, 0.07 * high + 0.04 * w1, follow(2.5));
      }

      const fFast = follow(12);
      const fSlow = follow(6);
      m.browL = mix(m.browL, tBrowL, fFast);
      m.browR = mix(m.browR, tBrowR, fFast);
      m.browForm = mix(m.browForm, tBrowForm, fFast);
      m.eyeSmile = mix(m.eyeSmile, tEyeSmile, fFast);
      m.eyeOpen = mix(m.eyeOpen, tEyeOpen, fFast);
      m.mouthForm = mix(m.mouthForm, tMouthForm, fFast);
      m.cheek = mix(m.cheek, tCheek, fSlow);
      m.gazeX = mix(m.gazeX, a.microGazeX, fSlow);
      m.gazeY = mix(m.gazeY, a.microGazeY, fSlow);
      m.roll = mix(m.roll, tRoll, fSlow);
      m.pitch = mix(m.pitch, tPitch, fSlow);
      m.yaw = mix(m.yaw, tYaw, fSlow);
    }

    function setAmaStatus(statusText, mode = 'idle') {
      const st = document.getElementById('ama-status');
      const dot = document.getElementById('ama-dot');
      if (!st || !dot) return;
      st.textContent = statusText;
      if (mode === 'speaking') {
        st.className = 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/40';
        dot.className = 'w-2 h-2 rounded-full bg-sky-400 animate-ping';
      } else if (mode === 'listening') {
        st.className = 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40';
        dot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
      } else if (mode === 'thinking') {
        st.className = 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-violet-500/20 text-violet-300 border border-violet-500/40';
        dot.className = 'w-2 h-2 rounded-full bg-violet-400 animate-pulse';
      } else {
        st.className = 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
      }
    }

    // ================= LOCAL HAZEL GPT-SOVITS VOICE BRIDGE =================
    const HZM_BRIDGE_PAGE = window.location.protocol.startsWith('http') && window.location.port !== '8766';
    const LOCAL_VOICE_BASE = HZM_BRIDGE_PAGE ? window.location.origin : 'http://127.0.0.1:8766';
    const voiceBridge = { online: false, info: null, checking: false };

    function setVoiceUI(online, statusText, detailText) {
      const dot = document.getElementById('voice-dot');
      const st = document.getElementById('voice-status');
      const dt = document.getElementById('voice-detail');
      if (dot) {
        dot.className = online
          ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] shrink-0'
          : 'w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0';
      }
      if (st) {
        st.textContent = statusText;
        st.className = online ? 'text-[11px] text-emerald-300 truncate' : 'text-[11px] text-slate-300 truncate';
      }
      if (dt) dt.textContent = detailText;
    }

    async function checkVoiceService(showFeedback = false) {
      if (voiceBridge.checking) return voiceBridge.info;
      voiceBridge.checking = true;
      setVoiceUI(false, '正在检测本地语音', '正在连接 '+LOCAL_VOICE_BASE+' …');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(LOCAL_VOICE_BASE + '/health', { cache: 'no-store', signal: ctrl.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const info = await res.json();
        if (info.ok === false) throw new Error(info.core_error || info.error || 'voice service not ready');
        voiceBridge.online = true;
        voiceBridge.info = info;
        const modelLabel = info.model_label || info.model_name || '灰泽满 GPT-SoVITS · 参考音色';
        const epochTxt = info.epochs ? ` · ${info.epochs} epochs` : '';
        const srTxt = info.sample_rate ? ` · ${info.sample_rate} Hz` : '';
        setVoiceUI(true, '本地灰泽满语音：在线', `${modelLabel}${epochTxt}${srTxt} · ${String(info.device || 'cuda').toUpperCase()} · AI 合成音色`);
        const urlInput = document.getElementById('ama-tts-url');
        if (urlInput && !urlInput.value.trim()) urlInput.value = LOCAL_VOICE_BASE + '/tts';
        if (showFeedback) showToast('本地语音服务已连接：' + modelLabel);
        return info;
      } catch (err) {
        voiceBridge.online = false;
        voiceBridge.info = null;
        setVoiceUI(false, '本地灰泽满语音离线', '运行“02-Chat.cmd 和 03-Voice.cmd”后点“检测”。也可导入本地音频测试口型。');
        if (showFeedback) showToast('本地语音服务未启动，请先运行启动脚本');
        return null;
      } finally {
        clearTimeout(timer);
        voiceBridge.checking = false;
      }
    }

    async function testLocalVoice() {
      const urlInput = document.getElementById('ama-tts-url');
      if (urlInput && !urlInput.value.trim()) urlInput.value = LOCAL_VOICE_BASE + '/tts';
      stopAmadeusSpeech();
      const testLine = '听得到吗？我是灰泽满，今天也要好好聊天哦！';
      const testTimeline = [
        { index: 0, text: '听得到吗？', expr: 'curious', start_ratio: 0.0, end_ratio: 0.28, valence: 0.25, arousal: 0.58, dominance: 0.05, intensity: 0.68, blend_ms: 220 },
        { index: 1, text: '我是灰泽满，', expr: 'softsmile', start_ratio: 0.28, end_ratio: 0.60, valence: 0.48, arousal: 0.42, dominance: 0.12, intensity: 0.65, blend_ms: 245 },
        { index: 2, text: '今天也要好好聊天哦！', expr: 'smile', start_ratio: 0.60, end_ratio: 1.0, valence: 0.72, arousal: 0.66, dominance: 0.25, intensity: 0.78, blend_ms: 245 },
      ];
      amadeus.timeline = testTimeline;
      amadeus.beatIndex = 0;
      amadeus.vadTarget = { valence: 0.25, arousal: 0.58, dominance: 0.05, intensity: 0.68 };
      applyExpression('curious');
      setAmaStatus('THINKING', 'thinking');
      showToast('正在播放多拍表情语音试听');
      await speakAmadeusReply(testLine, { emotion: 'curious', vad: amadeus.vadTarget, timeline: testTimeline });
    }

    function initVoiceBridge() {
      document.getElementById('voice-reconnect')?.addEventListener('click', () => checkVoiceService(true));
      document.getElementById('voice-test')?.addEventListener('click', testLocalVoice);
      checkVoiceService(false).then(info => {
        // If the page was opened manually before the model finished loading, try once more.
        if (!info) setTimeout(() => checkVoiceService(false), 8000);
      });
    }

    function appendAmaMessage(role, text, emotionTag = null) {
      const box = document.getElementById('ama-messages');
      if (!box) return;
      const wrap = document.createElement('div');
      wrap.className = role === 'user' ? 'flex justify-end' : 'flex justify-start';
      const bubble = document.createElement('div');
      bubble.className = role === 'user'
        ? 'max-w-[85%] px-3 py-2 rounded-xl rounded-br-sm bg-emerald-500/15 border border-emerald-500/30 text-slate-100 leading-relaxed'
        : 'max-w-[88%] px-3 py-2 rounded-xl rounded-bl-sm bg-[#181d2c] border border-slate-700/80 text-slate-200 leading-relaxed';
      if (role === 'assistant' && emotionTag) {
        const badge = document.createElement('span');
        badge.className = 'inline-block mr-1.5 px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-500/15 text-sky-300 border border-sky-500/30 align-middle';
        badge.textContent = '[' + emotionTag + ']';
        bubble.appendChild(badge);
      }
      const span = document.createElement('span');
      span.textContent = text;
      bubble.appendChild(span);
      wrap.appendChild(bubble);
      if (role === 'assistant') replyReader?.attach(wrap,bubble,text,showToast);
      box.appendChild(wrap);
      box.scrollTop = box.scrollHeight;
    }

    function appendAmaNotice(text) {
      const box = document.getElementById('ama-messages');
      if (!box) return;
      const note = document.createElement('div');
      note.className = 'text-center text-[11px] text-slate-500 px-2 py-1';
      note.textContent = text;
      box.appendChild(note);
      box.scrollTop = box.scrollHeight;
    }

    // Amplitude opens the jaw. Compare two speech bands for a smooth lip
    // shape estimate, without treating a spectral estimate as a transcript.
    function stepAmadeusLipSync(now, dt) {
      const a = amadeus;
      const follow = speed => 1-Math.exp(-speed*dt);
      let target = 0, round = 0, spread = 0;
      if (a.singing && (!a.activeAudioEl || a.activeAudioEl.paused || a.activeAudioEl.seeking ||
          a.activeAudioEl.readyState < 2 || !a.speaking)) {
        resetVocalGate(a);
        return 0;
      }
      if (a.activeAudioEl) {
        if (a.singing && a.singTrackData && Array.isArray(a.singTrackData.m) && a.singTrackData.fps > 0
            && !a.activeAudioEl.paused && a.activeAudioEl.readyState >= 2) {
          // Path A: Precomputed HTDemucs dry-vocal + Parselmouth F0 curves (exact silence & high notes).
          const td = a.singTrackData;
          const len = td.m.length;
          if (len > 0) {
            const frame = a.activeAudioEl.currentTime * td.fps;
            const pos = arClamp(frame, 0, len - 1);
            const i0 = Math.floor(pos);
            const i1 = Math.min(len - 1, i0 + 1);
            const frac = pos - i0;
            const m = mix(td.m[i0], td.m[i1], frac) / 100;
            const rv = mix(td.r[i0], td.r[i1], frac) / 100;
            const sv = mix(td.s[i0], td.s[i1], frac) / 100;
            const hv = mix(td.h[i0], td.h[i1], frac) / 100;
            const bv = mix(td.b[i0], td.b[i1], frac) / 100;
            a.bassBeat = mix(a.bassBeat, bv, follow(10));
            if (frame < len && m >= 0.025) {
              a.singGateOpen = true;
              a.singSilentTime = 0;
              target = arClamp(m, 0, 0.96);
              round = arClamp(rv * 0.78, 0, 0.85);
              spread = arClamp(sv * 0.88, 0, 0.90);
              a.vocalEnergy = mix(a.vocalEnergy, m, follow(14));
              a.singHighNote = mix(a.singHighNote, hv, follow(hv > a.singHighNote ? 5.5 : 2.8));
              const moodWarm = (a.singMood === 'tender' || a.singMood === 'warm' || a.singMood === 'gentle') ? 1.18 : 0.96;
              const feelDrive = arClamp((m * 0.75 + hv * 0.55) * moodWarm, 0, 1);
              a.singFeeling = mix(a.singFeeling, feelDrive, follow(feelDrive > a.singFeeling ? 0.65 : 0.24));
            } else {
              a.singGateOpen = false;
              a.singSilentTime += dt;
              target = 0; round = 0; spread = 0;
              a.vocalEnergy = mix(a.vocalEnergy, 0, follow(11));
              a.singHighNote = mix(a.singHighNote, 0, follow(3.5));
              a.singFeeling = mix(a.singFeeling, 0, follow(0.28));
            }
          }
        } else if (a.singing && a.analyser && a.sideAnalyser && a.freqData && a.sideFreqData
            && !a.activeAudioEl.paused && a.activeAudioEl.readyState >= 2) {
          // The classifier decides whether to sing. Band energy controls
          // the shape and strength only, so the beat can continue independently.
          const hz = a.audioCtx.sampleRate / a.analyser.fftSize;
          const mData = a.freqData, sData = a.sideFreqData;
          const maxBin = mData.length - 1;
          const iCoreLo = Math.max(1, Math.ceil(280 / hz));
          const iCoreHi = Math.min(maxBin, Math.floor(2800 / hz));
          let midSum = 0, sideSum = 0;
          for (let i = iCoreLo; i <= iCoreHi; i++) {
            midSum += Math.max(0, (mData[i] - 64) / 191);
            sideSum += Math.max(0, (sData[i] - 64) / 191);
          }
          const sideCancel = sideSum > midSum * 0.05 ? 0.58 : 0;

          const topPush = (arr, v) => {
            if (v > arr[0]) {
              arr[0] = v;
              let k = 0;
              const last = arr.length - 1;
              while (k < last && arr[k] > arr[k + 1]) {
                const tmp = arr[k]; arr[k] = arr[k + 1]; arr[k + 1] = tmp;
                k++;
              }
            }
          };
          const avgArr = arr => {
            let s = 0;
            for (let i = 0; i < arr.length; i++) s += arr[i];
            return s / arr.length;
          };
          const tBass = [0, 0, 0, 0, 0];
          const tLow = [0, 0, 0, 0, 0, 0];
          const tMid = [0, 0, 0, 0, 0, 0, 0, 0];
          const tHigh = [0, 0, 0, 0, 0, 0, 0, 0];
          const tUp = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
          const tSizz = [0, 0, 0, 0, 0, 0, 0, 0];

          const iLo = Math.max(1, Math.ceil(45 / hz));
          const iHi = Math.min(maxBin, Math.floor(9500 / hz));
          for (let i = iLo; i <= iHi; i++) {
            const f = i * hz;
            const mNorm = Math.max(0, (mData[i] - 64) / 191);
            const sNorm = Math.max(0, (sData[i] - 64) / 191);
            const cNorm = Math.max(0, mNorm - sideCancel * sNorm);
            if (f <= 170) topPush(tBass, mNorm);
            else if (f >= 240 && f <= 720) topPush(tLow, cNorm);
            else if (f > 720 && f <= 1650) topPush(tMid, cNorm);
            else if (f > 1650 && f <= 3400) topPush(tHigh, cNorm);
            else if (f >= 5200 && f <= 9500) topPush(tSizz, mNorm);
            if (f >= 1150 && f <= 3600) topPush(tUp, cNorm);
          }

          const bass = avgArr(tBass);
          const vLow = avgArr(tLow);
          const vMid = avgArr(tMid);
          const vHigh = avgArr(tHigh);
          const vUp = avgArr(tUp);
          const sizzle = avgArr(tSizz);
          a.bassBeat = mix(a.bassBeat, arClamp(bass * 1.4, 0, 1), follow(10));

          const vocalRaw = 0.34 * vLow + 0.44 * vMid + 0.22 * vHigh;
          const vocalNet = Math.max(0, vocalRaw - 0.14 * bass - 0.18 * sizzle);

          if (!a.singGateOpen) {
            a.singFloor = mix(a.singFloor, Math.min(vocalNet, a.singPeak * 0.52), follow(vocalNet < a.singFloor ? 1.6 : 0.28));
          } else {
            a.singFloor = mix(a.singFloor, Math.min(a.singFloor, vocalNet * 0.65), follow(0.20));
          }
          a.singFloor = arClamp(a.singFloor, 0.04, 0.28);
          a.singPeak = Math.max(0.24, vocalNet, a.singPeak * Math.exp(-0.18 * dt));

          const rel = (vocalNet - a.singFloor * 1.08) / Math.max(0.14, a.singPeak - a.singFloor * 0.90);
          a.singGateOpen = a.vocalDetected && vocalNet > .06 && rel > .04;
          if (a.singGateOpen) {
            a.singSilentTime = 0;
            const normEnv = arClamp(Math.pow(arClamp(rel, 0, 1.15), 0.72), 0, 1);
            a.singVocalSmooth = mix(a.singVocalSmooth, normEnv, follow(3.5));
            target = arClamp(0.16 + 0.66 * normEnv + Math.max(0, normEnv - a.singVocalSmooth) * 0.55, 0, 0.94);
            a.vocalEnergy = mix(a.vocalEnergy, normEnv, follow(12));

            const formBal = vHigh / (vLow + vHigh + 0.02);
            const active = arSmoothstep(target / 0.20);
            round = 0.72 * active * (1 - arSmoothstep((formBal - 0.18) / 0.28));
            spread = 0.86 * active * arSmoothstep((formBal - 0.30) / 0.34);

            const highRatio = vUp / (vLow + vUp + 0.02);
            const highRaw = arSmoothstep((a.vocalEnergy - 0.46) / 0.30) * arSmoothstep((highRatio - 0.40) / 0.18);
            a.singHighNote = mix(a.singHighNote, highRaw, follow(highRaw > a.singHighNote ? 4.5 : 2.5));

            const moodWarm = (a.singMood === 'tender' || a.singMood === 'warm' || a.singMood === 'gentle') ? 1.18 : 0.96;
            const feelDrive = arClamp((a.vocalEnergy * 0.80 + a.singHighNote * 0.45) * moodWarm, 0, 1);
            a.singFeeling = mix(a.singFeeling, feelDrive, follow(feelDrive > a.singFeeling ? 0.55 : 0.22));
          } else {
            a.singSilentTime += dt;
            a.vocalEnergy = mix(a.vocalEnergy, 0, follow(10));
            a.singVocalSmooth = mix(a.singVocalSmooth, 0, follow(6));
            a.singHighNote = mix(a.singHighNote, 0, follow(3.2));
            a.singFeeling = mix(a.singFeeling, 0, follow(0.25));
            target = 0; round = 0; spread = 0;
          }
        } else if (!a.singing && a.analyser && !a.activeAudioEl.paused && a.activeAudioEl.readyState >= 2) {
          a.analyser.getFloatTimeDomainData(a.waveform);
          let energy = 0;
          for (const sample of a.waveform) energy += sample*sample;
          const rms = Math.sqrt(energy / a.waveform.length);
          a.speechPeak = Math.max(.063, rms, a.speechPeak * Math.exp(-1.48*dt));
          const level = arClamp((rms-.0035)/(a.speechPeak+.009),0,1);
          target = .91*Math.pow(level,.73)*arSmoothstep(rms/.014);
          if (target>.028) {
            a.analyser.getByteFrequencyData(a.freqData);
            const hz = a.audioCtx.sampleRate / a.analyser.fftSize;
            const band = (lo,hi) => {
              const first = Math.ceil(lo/hz);
              const last = Math.min(Math.floor(hi/hz),a.freqData.length-1);
              let energy = 0;
              for (let i=first;i<=last;i++) {
                const strength = Math.max(0, a.freqData[i]-77) / 178;
                energy += strength*strength;
              }
              return energy/Math.max(1,last-first+1);
            };
            const low = band(260,930), high = band(1450,3400);
            const balance = high/(low+high+.007);
            const active = arSmoothstep(target/.27);
            round = .66 * active * (1-arSmoothstep((balance-.055)/.27));
            spread = .88 * active * arSmoothstep((balance-.19)/.38);
          }
        }
      } else {
        // Browsers provide no audio stream for SpeechSynthesis. Combine
        // syllable boundaries with a clock for that path and the preview.
        a.syllablePulse *= Math.exp(-9*dt);
        const beat = now*.001*Number(document.getElementById('ama-rate')?.value || 1);
        const envelope = Math.sin(beat*15.8+.41*Math.sin(beat*5.3));
        const accent = .62+.23*Math.sin(beat*8.78)+.15*Math.cos(beat*4.4);
        const pause = arSmoothstep((Math.sin(beat*3.6)+.91)/.24);
        target = arClamp((.047 + .79*accent*envelope*envelope)*pause + a.syllablePulse*.31,0,.92);
        round = arSmoothstep(.62*Math.cos(beat*9.4)+.45)*.64*pause;
        spread = arSmoothstep(-.57*Math.cos(beat*9.4)+.43)*.80*pause;
      }
      if (a.singing && !a.singGateOpen) {
        a.mouthEnv = a.speechBeat = 0;
        state.visemeRound = state.visemeSpread = 0;
        drawAmaWaveform(0);
        return 0;
      }
      const before = a.mouthEnv;
      const jawRate = a.singing
        ? (target > before ? 34 : (a.singGateOpen ? 16 : 24))
        : (target > before ? 47 : 24);
      a.mouthEnv = mix(before,target,follow(jawRate));
      a.speechBeat = mix(a.speechBeat,Math.max(0,a.mouthEnv-before)*3.4,follow(13));
      state.visemeRound = mix(state.visemeRound,round,follow(27));
      state.visemeSpread = mix(state.visemeSpread,spread,follow(25));
      drawAmaWaveform(a.mouthEnv);
      return a.mouthEnv;
    }

    function drawAmaWaveform(level) {
      const c = document.getElementById('ama-wave');
      if (!c) return;
      const g = c.getContext('2d');
      const w = c.width, h = c.height;
      g.clearRect(0, 0, w, h);
      const bars = 24;
      const bw = w / bars;
      const t = performance.now() / 120;
      for (let i = 0; i < bars; i++) {
        const dist = 1 - Math.abs((i / (bars - 1)) - 0.5) * 1.6;
        const amp = amadeus.speaking || state.talkSim
          ? Math.max(0.12, level * dist * (0.65 + 0.35 * Math.sin(t + i * 0.7)))
          : 0.08;
        const bh = Math.max(2, amp * (h - 6));
        g.fillStyle = amadeus.speaking || state.talkSim ? 'rgba(56, 189, 248, 0.85)' : 'rgba(100, 116, 139, 0.45)';
        g.fillRect(i * bw + 2, (h - bh) * 0.5, bw - 4, bh);
      }
    }

    // Analyze the original signal at full strength. Explicit stereo duplicates
    // a mono vocal into both channels so the side band stays silent.
    function connectSingingAudio(a, volume = 1) {
      const stereo = a.audioCtx.createGain();
      stereo.channelCount = 2;
      stereo.channelCountMode = 'explicit';
      a.audioSource.connect(stereo);
      a.singGain = a.audioCtx.createGain();
      a.singGain.gain.value = volume;
      stereo.connect(a.singGain);
      a.singGain.connect(a.audioCtx.destination);
      const splitter = a.audioCtx.createChannelSplitter(2);
      const midL = a.audioCtx.createGain(); midL.gain.value = 0.5;
      const midR = a.audioCtx.createGain(); midR.gain.value = 0.5;
      const sideL = a.audioCtx.createGain(); sideL.gain.value = 0.5;
      const sideR = a.audioCtx.createGain(); sideR.gain.value = -0.5;
      a.analyser = a.audioCtx.createAnalyser();
      a.sideAnalyser = a.audioCtx.createAnalyser();
      for (const analyser of [a.analyser, a.sideAnalyser]) {
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0;
        analyser.minDecibels = -100;
        analyser.maxDecibels = -5;
      }
      const silentSink = a.audioCtx.createGain(); silentSink.gain.value = 0;
      stereo.connect(splitter);
      splitter.connect(midL, 0); splitter.connect(midR, 1);
      midL.connect(a.analyser); midR.connect(a.analyser);
      splitter.connect(sideL, 0); splitter.connect(sideR, 1);
      sideL.connect(a.sideAnalyser); sideR.connect(a.sideAnalyser);
      a.analyser.connect(silentSink); a.sideAnalyser.connect(silentSink);
      silentSink.connect(a.audioCtx.destination);
      a.singNodes = [stereo, a.singGain, splitter, midL, midR, sideL, sideR, a.sideAnalyser, silentSink];
      a.freqData = new Uint8Array(a.analyser.frequencyBinCount);
      a.sideFreqData = new Uint8Array(a.sideAnalyser.frequencyBinCount);
      // Sample once per audio interval, independent of graphics frame rate.
      a.vocalGate = createVocalGate(a.audioCtx.sampleRate / a.analyser.fftSize, a.freqData.length);
      a.vocalTimer = window.setInterval(() => {
        const audio = a.activeAudioEl;
        if (!audio || a.singTrackData) return;
        if (!a.speaking || audio.paused || audio.seeking || audio.readyState < 2) {
          resetVocalGate(a);
          return;
        }
        a.analyser.getByteFrequencyData(a.freqData);
        a.sideAnalyser.getByteFrequencyData(a.sideFreqData);
        a.vocalDetected = a.vocalGate.sample(a.freqData, a.sideFreqData, audio.currentTime);
      }, 40);
    }

    function resetVocalGate(a) {
      a.vocalGate?.reset();
      a.vocalDetected = a.singGateOpen = false;
      a.mouthEnv = a.speechBeat = a.vocalEnergy = a.singVocalSmooth = 0;
      state.visemeRound = state.visemeSpread = 0;
    }

    function setSingingVoice(on){
      const a=amadeus;
      if(!a.singing)return;
      a.speaking=on;
      if(!on){
        resetVocalGate(a);
        a.bassBeat=a.singHighNote=a.singFeeling=0;
      }
    }

    function releaseSpeech() {
      const a = amadeus;
      window.clearInterval(a.vocalTimer);
      a.vocalTimer = a.vocalGate = null;
      a.vocalDetected = false;
      window.clearTimeout(a.playbackTimer);
      a.playbackTimer = null;
      const audio = a.activeAudioEl;
      if (audio) {
        audio.onseeking = audio.onwaiting = audio.onended = audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      for (const n of a.singNodes || []) { try { n.disconnect(); } catch (_) {} }
      a.singNodes = [];
      a.singGain = null;
      a.audioSource?.disconnect();
      a.analyser?.disconnect();
      if (a.blobUrl) URL.revokeObjectURL(a.blobUrl);
      a.activeAudioEl = a.audioSource = a.analyser = a.sideAnalyser = a.freqData = a.sideFreqData = a.waveform = a.blobUrl = null;
      a.speaking = false;
      a.singing = false;
      a.vocalEnergy = 0;
      a.bassBeat = 0;
      a.singFloor = 0.08;
      a.singPeak = 0.42;
      a.singGateOpen = false;
      a.singSilentTime = 0;
      a.singHighNote = 0;
      a.singFeeling = 0;
      a.singVocalSmooth = 0;
      a.singTrackData = null;
      a.timeline = [];
      a.beatIndex = -1;
      a.speechPeak = .105;
      a.mouthEnv = a.speechBeat = a.syllablePulse = 0;
      state.visemeRound = state.visemeSpread = 0;
      drawAmaWaveform(0);
      if (typeof updateCoverPlayButton === 'function') updateCoverPlayButton(false);
    }

    function stopAmadeusSpeech() {
      amadeus.generation++;
      reportReplay('stopped');
      amadeus.request?.abort();
      amadeus.request = null;
      clearTimeout(amadeus.returnTimer);
      clearTimeout(amadeus.softReturnTimer);
      amadeus.returnTimer = null;
      amadeus.softReturnTimer = null;
      amadeus.timeline = [];
      amadeus.beatIndex = -1;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      releaseSpeech();
      setAmaStatus('STANDBY', 'idle');
      if (document.getElementById('ama-auto-neutral')?.checked) {
        applyExpression('neutral');
        phys.depthTarget = 0;
      }
    }

    function finishAmadeusSpeech(id=amadeus.generation,phase='ended') {
      if (id!==amadeus.generation) return;
      const wasSinging = amadeus.singing;
      const finishedTrack = amadeus.coverTrack;
      const lastValence = amadeus.vad?.valence || 0;
      releaseSpeech();
      reportReplay(phase);
      if (id!==amadeus.generation) return;
      if (wasSinging && finishedTrack && document.getElementById('cover-auto-next')?.checked && typeof playRelativeCover === 'function') {
        playRelativeCover(1);
        return;
      }
      setAmaStatus('STANDBY', 'idle');
      if (document.getElementById('ama-auto-neutral')?.checked) {
        clearTimeout(amadeus.returnTimer);
        clearTimeout(amadeus.softReturnTimer);
        if (lastValence > 0.22 && state.expr !== 'softsmile' && state.expr !== 'neutral') {
          amadeus.softReturnTimer = setTimeout(() => {
            if (id===amadeus.generation && !amadeus.speaking && !state.routine && !state.stressActive) {
              applyExpression('softsmile', { animate: true, duration: 360, gestureScale: 0.35 });
            }
          }, 1600);
          amadeus.returnTimer = setTimeout(() => {
            if (id===amadeus.generation && !amadeus.speaking && !state.routine && !state.stressActive) {
              applyExpression('neutral', { animate: true, duration: 380, gestureScale: 0.25 });
              phys.depthTarget = 0;
            }
          }, 4400);
        } else {
          amadeus.returnTimer = setTimeout(() => {
            if (id===amadeus.generation && !amadeus.speaking && !state.routine && !state.stressActive) {
              applyExpression('neutral');
              phys.depthTarget = 0;
            }
          }, 2200);
        }
      }
    }

    async function playAudioBlobWithLipSync(blobOrUrl,id=amadeus.generation,{singing=false,onReady=null}={}) {
      if (id!==amadeus.generation) return;
      const a = amadeus;
      if (!a.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        a.audioCtx = new AC();
      }
      if (a.audioCtx.state==='suspended') await a.audioCtx.resume();
      if (id!==a.generation) return;
      // A fast local server can deliver the curve while AudioContext resumes.
      const readyCurve = singing ? a.singTrackData : null;
      releaseSpeech();
      a.singTrackData = readyCurve;
      a.singing = !!singing;
      if (typeof onReady === 'function') onReady();
      const audio = new Audio();
      a.activeAudioEl = audio;
      audio.crossOrigin = 'anonymous';
      audio.src = typeof blobOrUrl==='string' ? blobOrUrl : (a.blobUrl=URL.createObjectURL(blobOrUrl));
      try {
        a.audioSource = a.audioCtx.createMediaElementSource(audio);
        if (a.singing) {
          connectSingingAudio(a);
          audio.onseeking = audio.onwaiting = () => resetVocalGate(a);
        } else {
          a.analyser = a.audioCtx.createAnalyser();
          a.analyser.fftSize = 1024;
          a.analyser.smoothingTimeConstant = .36;
          a.analyser.minDecibels = -92;
          a.analyser.maxDecibels = -15;
          a.freqData = new Uint8Array(a.analyser.frequencyBinCount);
          a.waveform = new Float32Array(a.analyser.fftSize);
          a.audioSource.connect(a.analyser);
          a.analyser.connect(a.audioCtx.destination);
        }
        await audio.play();
        if (id!==a.generation || a.activeAudioEl!==audio) return;
        a.speaking = true;
        a.speechStartTime = performance.now();
        setAmaStatus(a.singing ? 'SINGING' : 'SPEAKING', 'speaking');
        audio.onended = () => finishAmadeusSpeech(id);
        audio.onerror = () => {
          finishAmadeusSpeech(id,'error');
          showToast('无法继续播放音频');
        };
      } catch (error) {
        if (id!==a.generation || a.activeAudioEl!==audio) return;
        releaseSpeech();
        throw error;
      }
    }

    async function speakAmadeusReply(cleanText, { emotion = null, vad = null, timeline = null } = {}) {
      const id = amadeus.generation;
      const signal = (amadeus.request = new AbortController()).signal;
      const activeTimeline = (Array.isArray(timeline) && timeline.length)
        ? timeline
        : buildClientTimeline(cleanText, emotion || state.expr, vad);
      const rateVal = Number(document.getElementById('ama-rate')?.value || 1.00);
      const beginPlaybackTimeline = () => {
        amadeus.timeline = activeTimeline;
        amadeus.beatIndex = 0;
        amadeus.speechStartTime = performance.now();
        amadeus.speechEstDurationMs = Math.max(1200, cleanText.length * 195 / rateVal);
        if (vad) {
          if (Number.isFinite(vad.valence)) amadeus.vadTarget.valence = vad.valence;
          if (Number.isFinite(vad.arousal)) amadeus.vadTarget.arousal = vad.arousal;
          if (Number.isFinite(vad.dominance)) amadeus.vadTarget.dominance = vad.dominance;
          if (Number.isFinite(vad.intensity)) amadeus.vadTarget.intensity = vad.intensity;
        }
      };
      const ttsOn = document.getElementById('ama-tts-enable')?.checked;
      if (!ttsOn) {
        // Silent visual lip-sync fallback so Live2D still speaks even when muted
        beginPlaybackTimeline();
        amadeus.speaking = true;
        setAmaStatus('SPEAKING', 'speaking');
        const dur = Math.min(6000, Math.max(1400, cleanText.length * 165));
        amadeus.playbackTimer = setTimeout(() => finishAmadeusSpeech(id), dur);
        return;
      }

      const ttsUrl = (document.getElementById('ama-tts-url')?.value || '').trim();
      const ttsVoice = (document.getElementById('ama-tts-voice')?.value || '').trim();
      if (ttsUrl) {
        try {
          // The page's speed slider controls local edge-tts speed as well as the browser fallback.
          const ratePct = Math.round((rateVal - 1.0) * 100);
          const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;
          const reqBody = {
            input: cleanText, text: cleanText,
            voice: ttsVoice || 'default', speaker: ttsVoice || 'default',
            rate: rateStr
          };
          const voiceEmo = vad?.voice_emotion || emotion || undefined;
          if (voiceEmo) reqBody.emotion = voiceEmo;
          if (vad && typeof vad === 'object') reqBody.vad = vad;
          const res = await fetch(ttsUrl, {
            signal,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reqBody)
          });
          if (res.ok) {
            const blob = await res.blob();
            await playAudioBlobWithLipSync(blob, id, { onReady: beginPlaybackTimeline });
            return;
          }
        } catch (err) {
          if (id!==amadeus.generation) return;
          showToast('本地 TTS 接口连接失败，已自动切换为浏览器语音');
        }
      }

      if (id!==amadeus.generation) return;
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(cleanText);
        u.lang = 'zh-CN';
        u.pitch = Number(document.getElementById('ama-pitch')?.value || 1.15);
        u.rate = rateVal;
        const voices = window.speechSynthesis.getVoices();
        const zhVoice = voices.find(v => /zh|CN/i.test(v.lang) && /Xiaoyi|Xiaoxiao|Tingting|Mei-Jia|Female|女/i.test(v.name)) || voices.find(v => /zh/i.test(v.lang));
        if (zhVoice) u.voice = zhVoice;
        u.onstart = () => { if (id!==amadeus.generation) return; beginPlaybackTimeline(); amadeus.speaking = true; setAmaStatus('SPEAKING', 'speaking'); };
        u.onboundary = () => { if (id===amadeus.generation) amadeus.syllablePulse = 1.0; };
        u.onend = () => finishAmadeusSpeech(id);
        u.onerror = () => finishAmadeusSpeech(id);
        beginPlaybackTimeline();
        amadeus.speaking = true;
        setAmaStatus('SPEAKING', 'speaking');
        window.speechSynthesis.speak(u);
      } else {
        beginPlaybackTimeline();
        amadeus.speaking = true;
        setAmaStatus('SPEAKING', 'speaking');
        amadeus.playbackTimer = setTimeout(() => finishAmadeusSpeech(id), Math.max(1500, cleanText.length * 160));
      }
    }

    let chatRoom, browserHistory, replyReader;
    let replayId = 0, pendingReply = 0;

    function reportReplay(phase) {
      if (!replayId) return;
      const id = replayId;
      if (phase !== 'playing') replayId = 0;
      replyReader.progress({id,phase});
    }

    // A click is a one-off read, independent of automatic speech. Never
    // forward saved conversations to a custom URL or browser cloud voice.
    async function replayReply({id,text,stop}) {
      if (stop) {
        if (replayId === id) stopAmadeusSpeech();
        return;
      }
      if (amadeus.singing || pendingReply) {
        replyReader.progress({id,phase:amadeus.singing ? 'singing' : 'busy'});
        return;
      }
      stopAmadeusSpeech();
      replayId = id;
      const generation = amadeus.generation;
      const controller = amadeus.request = new AbortController();
      const options = {signal:controller.signal,cache:'no-store',credentials:'omit',
        redirect:'error',referrerPolicy:'no-referrer'};
      const base = 'http://127.0.0.1:8766';
      let timer = setTimeout(() => controller.abort(),5000);
      let failure = 'offline';
      try {
        const res = await fetch(base+'/health',options);
        const health = res.ok && await res.json();
        if (!health?.ok || health.service !== 'hazel-voice-bridge') throw Error('offline');
        if (generation !== amadeus.generation) return;
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(),95000);
        failure = 'error';
        const rate = Number(document.getElementById('ama-rate')?.value || 1);
        const pct = Math.round((rate-1)*100);
        const speech = await fetch(base+'/tts',{...options,method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({text,rate:(pct>=0?'+':'')+pct+'%'})});
        if (!speech.ok || Number(speech.headers.get('content-length')) > 24000000) throw Error('tts');
        const blob = await speech.blob();
        if (!blob.size || blob.size > 24000000 || !/^audio\/(x-)?wav\b/i.test(blob.type)) throw Error('audio');
        if (generation !== amadeus.generation) return;
        await playAudioBlobWithLipSync(blob,generation);
        if (generation === amadeus.generation) reportReplay('playing');
      } catch (_) {
        if (generation !== amadeus.generation) return;
        reportReplay(failure);
        stopAmadeusSpeech();
      } finally {
        clearTimeout(timer);
        if (amadeus.request === controller) amadeus.request = null;
      }
    }
    const localStudio = location.protocol === 'http:' && ['127.0.0.1','localhost'].includes(location.hostname);
    function setupConversation() {
      if (chatRoom) return;
      replyReader = createReplyReader({replay:replayReply});
      window.addEventListener('pagehide',() => replyReader.stop());
      browserHistory = createStudioHistory({
        shared:localStudio,
        warn:message => appendAmaNotice(message),
        restore(rows) {
          const list = document.getElementById('ama-messages');
          replyReader.stop(list);
          list.replaceChildren();
          if (!rows.length) amadeus.history.length = 0;
          for (const item of rows.slice(-24)) {
            appendAmaMessage('user',item.user);
            appendAmaMessage('assistant',item.reply);
          }
        }
      });
      chatRoom = createHazelConversation({
        reader:replyReader,
        session:!localStudio,
        page:browserHistory.page,
        update:browserHistory.update,
        bindDraft:browserHistory.bindDraft,
        send:handleAmadeusSend
      });
      browserHistory.listen(chatRoom.reload);
      browserHistory.reconnect();
      document.getElementById('chat-open').onclick = () => chatRoom.open();
      function openLinkedConversation() {
        if (location.hash === '#chat') chatRoom.open();
      }
      window.addEventListener('hashchange',openLinkedConversation);
      if (document.documentElement.hasAttribute('data-open-chat')) chatRoom.open();
      else openLinkedConversation();
    }

    async function handleAmadeusSend(rawText) {
      const text = (rawText || '').trim();
      if (!text) return;
      const sent = Date.now();
      stopRoutine();
      stopStress();
      stopAmadeusSpeech();
      const id = amadeus.generation;
      const signal = (amadeus.request = new AbortController()).signal;
      appendAmaMessage('user', text);
      const userMessage = {role:'user',content:text};
      setAmaStatus('THINKING', 'thinking');

      let replyRaw = '';
      let replyMeta = null;
      const llmUrl = (document.getElementById('ama-llm-url')?.value || '').trim();
      const llmKey = (document.getElementById('ama-llm-key')?.value || '').trim();
      const llmModel = (document.getElementById('ama-llm-model')?.value || 'hzm-ai-bot').trim();
      if (!llmUrl || !llmKey) {
        showToast('LLM 未连接：请从 http://127.0.0.1:8767/ 打开本页');
        appendAmaNotice('LLM 未连接，未生成回复。');
        setAmaStatus('STANDBY', 'idle');
        return {ok:false,error:'请先运行 02-Chat.cmd'};
      }
      try {
        pendingReply = id;
        const ep = llmUrl.replace(/\/+$/, '') + '/chat/completions';
        const res = await fetch(ep, {
          signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + llmKey },
          body: JSON.stringify({
            model: llmModel,
            messages: [...amadeus.history.slice(-7),userMessage],
            temperature: 0.75
          })
        });
        if (!res.ok) {
          let detail = '';
          try { const e = await res.json(); detail = e.error || ''; } catch (_) {}
          throw new Error('HTTP ' + res.status + (detail ? '：' + detail : ''));
        }
        const data = await res.json();
        if (id!==amadeus.generation) return;
        replyRaw = data.choices?.[0]?.message?.content || '';
        replyMeta = data.hzm_meta || null;
        if (!replyRaw) throw new Error('接口返回空回复');
      } catch (err) {
        if (id!==amadeus.generation) return;
        showToast('LLM 接口请求失败：' + (err?.message || err));
        appendAmaNotice('回复生成失败，未使用任何离线默认台词。');
        setAmaStatus('STANDBY', 'idle');
        return {ok:false,error:'未能生成回复，请检查对话服务'};
      } finally {
        if (pendingReply === id) pendingReply = 0;
      }

      // Parse [emotion] & [lean] tags cleanly
      const validExprs = Object.keys(FACE);
      let exprTag = 'neutral';
      let wantLean = false;
      let cleanText = replyRaw.replace(/\[([a-zA-Z_-]+)\]/g, (_, tag) => {
        const k = tag.toLowerCase();
        if (validExprs.includes(k)) exprTag = k;
        if (k === 'lean') wantLean = true;
        return '';
      }).trim();
      if (!cleanText) {
        appendAmaNotice('接口没有返回可用的回复内容。');
        setAmaStatus('STANDBY','idle');
        return {ok:false,error:'没有收到回复'};
      }
      const vad = replyMeta?.vad || null;
      if (replyMeta?.mood_state) renderMoodUI(replyMeta.mood_state);
      const rawTimeline = Array.isArray(replyMeta?.timeline) ? replyMeta.timeline : null;
      const activeTimeline = (rawTimeline && rawTimeline.length)
        ? rawTimeline
        : buildClientTimeline(cleanText, exprTag, vad);
      const openingBeat = activeTimeline[0] || { expr: exprTag };
      const openingExpr = Object.hasOwn(FACE, openingBeat.expr) ? openingBeat.expr : exprTag;
      const beatTags = activeTimeline
        .map(b => b.expr)
        .filter((e, i, arr) => e && (i === 0 || e !== arr[i - 1]))
        .join(' → ');

      browserHistory.remember(text,cleanText,sent,replyMeta);
      amadeus.history.push(userMessage);
      amadeus.history.push({ role: 'assistant', content: cleanText });
      appendAmaMessage('assistant', cleanText, beatTags || openingExpr);

      // Drive Live2D opening expression + SoulLink multi-beat timeline + optional 3D lean
      amadeus.timeline = activeTimeline;
      amadeus.beatIndex = 0;
      if (vad) {
        if (Number.isFinite(vad.valence)) amadeus.vadTarget.valence = vad.valence;
        if (Number.isFinite(vad.arousal)) amadeus.vadTarget.arousal = vad.arousal;
        if (Number.isFinite(vad.dominance)) amadeus.vadTarget.dominance = vad.dominance;
        if (Number.isFinite(vad.intensity)) amadeus.vadTarget.intensity = vad.intensity;
      }
      applyExpression(openingExpr, { animate: true, duration: openingBeat.blend_ms || null });
      phys.depthTarget = wantLean ? 0.78 : 0.0;
      void speakAmadeusReply(cleanText, {
        emotion: vad?.voice_emotion || openingExpr,
        vad,
        timeline: activeTimeline,
      }).catch(() => setAmaStatus('STANDBY','idle'));
      chatRoom?.refresh();
      return {ok:true,text:cleanText,historyId:replyMeta?.history_id};
    }

    function initAmadeus() {
      setupConversation();
      drawAmaWaveform(0);
      setInterval(() => {
        const sec = Math.floor((Date.now() - amadeus.callStart) / 1000);
        const mm = String(Math.floor(sec / 60)).padStart(2, '0');
        const ss = String(sec % 60).padStart(2, '0');
        const el = document.getElementById('ama-timer');
        if (el) el.textContent = mm + ':' + ss;
      }, 1000);

      const input = document.getElementById('ama-input');
      const sendBtn = document.getElementById('ama-send');
      if (sendBtn && input) {
        const saveInput = browserHistory.bindDraft('sidebar',input);
        const submit = async () => {
          const value = input.value;
          if (!value.trim()) return;
          input.value = '';
          const answer = await handleAmadeusSend(value);
          if (!answer?.ok && !input.value) input.value = value;
          saveInput();
        };
        sendBtn.addEventListener('click', submit);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            if (!e.repeat) void submit();
          }
        });
      }

      document.querySelectorAll('.ama-quick').forEach(btn => {
        btn.addEventListener('click', () => handleAmadeusSend(btn.getAttribute('data-quick')));
      });

      document.getElementById('ama-stop')?.addEventListener('click', stopAmadeusSpeech);

      function applyHzmBridgePreset(silent = false, baseOrigin = null) {
        const origin = baseOrigin || (HZM_BRIDGE_PAGE
          ? window.location.origin
          : 'http://127.0.0.1:8767');
        const u = document.getElementById('ama-llm-url');
        const k = document.getElementById('ama-llm-key');
        const m = document.getElementById('ama-llm-model');
        const t = document.getElementById('ama-tts-url');
        if (u) u.value = origin + '/v1';
        if (k) k.value = 'hzm-local';
        if (m) m.value = 'hzm-ai-bot';
        if (t) t.value = origin + '/tts';
        const badge = document.getElementById('hzm-conn-badge');
        if (badge) { badge.title = ''; badge.textContent = '已填入'; badge.className = 'text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200'; }
        if (!silent) showToast('已填入 Hzm-AI-Bot 本地大脑接口 (LLM + GPT-SoVITS TTS)');
      }
      // The health response only advertises available features. Do not fetch
      // any conversation data, and hide the row on older bridge versions.
      function showHzmMemory(memory) {
        const row = document.getElementById('hzm-memory');
        const label = document.getElementById('hzm-memory-state');
        if (!row || !label) return;
        const flags = [
          ['history', '近期对话'], ['session', '会话状态'],
          ['v2_extract', '长期提取'], ['v2_recall', '长期读取']
        ];
        const enabled = flags.filter(([key]) => memory?.[key] === true).map(([, name]) => name);
        const inactive = flags.filter(([key]) => memory?.[key] === false).map(([, name]) => name);
        row.hidden = !enabled.length && !inactive.length;
        label.textContent = [enabled.join(' · '), inactive.length ? '未启用 ' + inactive.join('、') : '']
          .filter(Boolean).join(' ｜ ');
      }
      let bridgeProbe = 0;
      for (const id of ['ama-llm-url', 'ama-llm-key', 'ama-llm-model', 'ama-tts-url']) {
        document.getElementById(id)?.addEventListener('input', () => {
          // An in-flight probe must not overwrite a manual edit.
          ++bridgeProbe;
          if (id === 'ama-tts-url') return;
          showHzmMemory(null);
          const badge = document.getElementById('hzm-conn-badge');
          if (badge) {
            badge.textContent = '手动配置';
            badge.className = '';
            badge.title = '';
          }
        });
      }
      document.getElementById('btn-ama-preset-hzm')?.addEventListener('click', () => {
        applyHzmBridgePreset(false);
        detectHzmBridge();
      });
      // 自动接入桥接服务的 LLM 与 TTS；即使直接双击 HTML 文件，也尝试连接本机 8767。
      async function detectHzmBridge() {
        const probe = ++bridgeProbe;
        showHzmMemory(null);
        const candidates = [];
        if (HZM_BRIDGE_PAGE) candidates.push(window.location.origin);
        if (!candidates.includes('http://127.0.0.1:8767')) candidates.push('http://127.0.0.1:8767');
        for (const origin of candidates) {
          try {
            if (probe !== bridgeProbe) return;
            const r = await fetch(origin + '/v1/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
            if (!r.ok) continue;
            const d = await r.json();
            if (probe !== bridgeProbe) return;
            if (!d || d.engine !== 'Hzm-AI-Bot') continue;
            applyHzmBridgePreset(true, origin);
            if (d.ok) showHzmMemory(d.memory);
            const badge = document.getElementById('hzm-conn-badge');
            if (d.ok && badge) {
              badge.textContent = 'Hzm-AI-Bot 已直连';
              badge.className = 'text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-200';
            } else if (badge) {
              const localNotReady = !!(d && d.config_ready);
              badge.textContent = localNotReady ? '本地服务未就绪' : '需配置 .env.prod';
              badge.className = 'text-[10px] px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200';
              badge.title = d.error || '';
            }
            return;
          } catch (_) {}
        }
      }
      detectHzmBridge();

      document.getElementById('ama-toggle-cfg')?.addEventListener('click', () => {
        document.getElementById('ama-cfg-panel')?.classList.toggle('hidden');
      });

      // Local audio file upload -> real Web Audio AnalyserNode lip-sync test!
      document.getElementById('ama-audio-file')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        stopAmadeusSpeech();
        stopRoutine();
        stopStress();
        try {
          await playAudioBlobWithLipSync(f);
          if (amadeus.speaking) appendAmaNotice('本地音频正在驱动口型 · ' + f.name);
        } catch (error) {
          showToast('音频无法播放，请检查格式和浏览器权限');
          setAmaStatus('STANDBY','idle');
        } finally {
          e.target.value = '';
        }
      });

      // Browser Web Speech API ASR microphone button
      const micBtn = document.getElementById('ama-mic');
      if (micBtn) {
        micBtn.addEventListener('click', () => {
          const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
          if (!SR) {
            showToast('当前浏览器不支持原生语音识别，请直接输入文字或外接 ASR');
            return;
          }
          if (amadeus.listening && amadeus.recognition) {
            amadeus.recognition.stop();
            return;
          }
          const rec = new SR();
          rec.lang = 'zh-CN';
          rec.interimResults = false;
          rec.onstart = () => { amadeus.listening = true; setAmaStatus('LISTENING', 'listening'); micBtn.classList.add('bg-amber-500/30', 'border-amber-400'); };
          rec.onresult = (ev) => {
            const transcript = ev.results?.[0]?.[0]?.transcript || '';
            if (transcript) handleAmadeusSend(transcript);
          };
          rec.onerror = () => { showToast('语音识别未获取到音频，请检查麦克风权限'); };
          rec.onend = () => { amadeus.listening = false; micBtn.classList.remove('bg-amber-500/30', 'border-amber-400'); if (!amadeus.speaking) setAmaStatus('STANDBY', 'idle'); };
          amadeus.recognition = rec;
          rec.start();
        });
      }
      initCoverJukebox();
      initMoodSystem();
    }

    // ================= MOOD ("心情") & PROBABILISTIC CONSENT =================
    function renderMoodUI(mood) {
      if (!mood || typeof mood !== 'object') return;
      amadeus.mood = mood;
      amadeus.moodOnline = true;
      const badge = document.getElementById('ama-mood-badge');
      const fill = document.getElementById('ama-mood-fill');
      const rateEl = document.getElementById('ama-mood-rate');
      const rowEl = document.getElementById('ama-mood-row');
      const fierceBtn = document.getElementById('ama-mood-fierce');
      const score = arClamp(Number(mood.score ?? 78), 0, 100);
      const lvl = mood.level || 'good';
      const lbl = mood.label || '心情不错';
      const pct = Math.round(arClamp(Number(mood.accept_rate ?? 1), 0, 1) * 100);
      const fierceOn = !!mood.fierce_mode;
      const fierceActive = !!mood.fierce_active;
      const fierceTier = mood.fierce_tier || (fierceActive ? 'full' : 'none');
      const autoFierce = !fierceOn && fierceTier !== 'none';
      const lastD = Number(mood.last_delta ?? 0);
      const dStr = lastD ? ` · ${lastD > 0 ? '+' : ''}${lastD.toFixed(1)}` : '';
      const srcStr = mood.source === 'bge_mood' ? ' [BGE语义]' : (mood.source === 'bge_mood+rule' ? ' [BGE+词]' : '');
      const autoNote = autoFierce
        ? (fierceTier === 'full' ? ' · 心情低落已自动进入炸毛凶凶模式（无需手动开启）' : ' · 心情有点小烦已自动进入轻炸毛模式（无需手动开启）')
        : '';
      if (badge) {
        const displayLbl = autoFierce && fierceTier === 'mild' ? `${lbl}（轻炸毛）`
          : (autoFierce && fierceTier === 'full' ? `${lbl}（炸毛）` : lbl);
        badge.textContent = `${displayLbl} · ${Math.round(score)}`;
        badge.dataset.level = fierceTier === 'full' ? 'fierce' : (fierceTier === 'mild' ? 'fierce-mild' : lvl);
        badge.title = mood.reason
          ? `最近原因：${mood.reason}${dStr}${srcStr}（答应率约 ${pct}%）${autoNote}`
          : `答应率约 ${pct}%${autoNote}`;
      }
      if (fill) {
        fill.style.width = `${score}%`;
        fill.dataset.level = lvl;
      }
      if (rateEl) rateEl.textContent = `聊天答应率 ${pct}%`;
      if (rowEl) {
        rowEl.dataset.fierce = String(fierceActive);
        rowEl.dataset.fierceTier = fierceTier;
      }
      if (fierceBtn) {
        fierceBtn.setAttribute('aria-pressed', String(fierceOn));
        fierceBtn.textContent = fierceOn ? '炸毛中' : (autoFierce ? '自动炸毛' : '炸毛');
      }
    }

    async function fetchMoodState() {
      const origin = HZM_BRIDGE_PAGE ? window.location.origin : 'http://127.0.0.1:8767';
      try {
        const r = await fetch(origin + '/mood', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
        if (!r.ok) return;
        const d = await r.json();
        if (d?.ok && d.mood) renderMoodUI(d.mood);
      } catch (_) {}
    }

    async function setFierceMode(enabled) {
      const origin = HZM_BRIDGE_PAGE ? window.location.origin : 'http://127.0.0.1:8767';
      try {
        const r = await fetch(origin + '/mood', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fierce_mode: !!enabled }),
          signal: AbortSignal.timeout(3500),
        });
        if (!r.ok) return null;
        const d = await r.json();
        if (d?.ok && d.mood) {
          renderMoodUI(d.mood);
          return d.mood;
        }
      } catch (_) {}
      return null;
    }

    function initMoodSystem() {
      fetchMoodState();
      document.getElementById('ama-mood-fierce')?.addEventListener('click', async () => {
        const next = !amadeus.mood?.fierce_mode;
        const m = await setFierceMode(next);
        if (m) {
          if (next) {
            applyExpression('angry', { animate: true, gestureScale: 0.95 });
            showToast('炸毛模式已开启：哼，现在说话会有点凶哦（无脏话）');
            appendAmaNotice('💢 灰泽满进入了炸毛凶凶状态（会用『活了 / sm / 区』等口癖吐槽）');
          } else {
            applyExpression('softsmile', { animate: true, gestureScale: 0.7 });
            showToast('炸毛模式已关闭，恢复正常聊天啦～');
            appendAmaNotice('✓ 已退出炸毛状态，恢复日常语气');
          }
        }
      });
    }

    // ================= AI COVER JUKEBOX & SINGING LIVE2D =================
    function fmtAudioTime(sec) {
      if (!Number.isFinite(sec) || sec < 0) return '00:00';
      const s = Math.floor(sec);
      return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }

    function updateCoverPlayButton(isPlaying) {
      const btn = document.getElementById('cover-play');
      if (btn) {
        btn.textContent = isPlaying ? '⏸ 暂停' : '▶ 播放';
        btn.setAttribute('aria-pressed', String(!!isPlaying));
      }
    }

    function filteredCoverTracks() {
      const g = amadeus.coverFilter || 'all';
      return g === 'all' ? amadeus.coverTracks : amadeus.coverTracks.filter(t => t.group === g);
    }

    function renderCoverList() {
      const list = document.getElementById('cover-list');
      const countEl = document.getElementById('cover-count');
      if (!list) return;
      const items = filteredCoverTracks();
      if (countEl) countEl.textContent = items.length ? `${items.length} 首` : '未连接';
      list.innerHTML = '';
      if (!items.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'color:#8fa3b8;font-size:11px;padding:8px;text-align:center;';
        empty.textContent = '未检测到本机歌单（请从 http://127.0.0.1:8767/ 打开或点击「导入」）';
        list.appendChild(empty);
        return;
      }
      for (const t of items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cover-item';
        btn.setAttribute('role', 'option');
        const active = amadeus.coverTrack?.id === t.id;
        btn.setAttribute('aria-pressed', String(active));
        const name = document.createElement('span');
        name.textContent = t.title;
        name.title = t.title;
        const meta = document.createElement('small');
        meta.textContent = t.ext ? `${t.ext.slice(1).toUpperCase()} · ${t.size_mb}M` : '';
        btn.append(name, meta);
        btn.addEventListener('click', () => playCoverTrack(t));
        list.appendChild(btn);
      }
    }

    async function playCoverTrack(track, localBlobOrFile = null) {
      if (!track && !localBlobOrFile) return;
      stopRoutine();
      stopStress();
      stopAmadeusSpeech();
      const id = amadeus.generation;
      const origin = HZM_BRIDGE_PAGE ? window.location.origin : 'http://127.0.0.1:8767';
      amadeus.coverTrack = track || { id: 'local_' + Date.now(), title: localBlobOrFile.name, mood: 'warm' };
      amadeus.singMood = amadeus.coverTrack.mood || 'warm';
      amadeus.singing = true;
      amadeus.singTrackData = null;
      amadeus.nextSingExprAt = performance.now() + 2600;
      if (!localBlobOrFile && track?.id) {
        fetch(origin + '/covers/' + encodeURIComponent(track.id) + '/lipsync', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        })
          .then(r => r.ok ? r.json() : null)
          .then(data => {
            if (id === amadeus.generation && amadeus.singing && validSingingCurve(data)) {
              amadeus.singTrackData = data;
            }
          })
          .catch(() => {});
      }
      const nowEl = document.getElementById('cover-now');
      if (nowEl) nowEl.textContent = '♪ ' + amadeus.coverTrack.title;
      const palette = SING_MOOD_PALETTES[amadeus.singMood] || SING_MOOD_PALETTES.warm;
      if (document.getElementById('cover-expr-sync')?.checked !== false) {
        applyExpression(palette[0], { animate: true, duration: 340, gestureScale: 0.45 });
      }
      renderCoverList();
      try {
        const src = localBlobOrFile || (origin + track.url);
        await playAudioBlobWithLipSync(src, id, { singing: true });
        if (id !== amadeus.generation) return;
        updateCoverPlayButton(true);
        appendAmaNotice('♪ 正在伴唱：' + amadeus.coverTrack.title);
      } catch (err) {
        if (id !== amadeus.generation) return;
        amadeus.singing = false;
        updateCoverPlayButton(false);
        showToast('翻唱播放失败：' + (err?.message || '请确认本机 8767 服务在线'));
      }
    }

    function playRelativeCover(delta) {
      const items = filteredCoverTracks();
      if (!items.length) return;
      const idx = items.findIndex(t => t.id === amadeus.coverTrack?.id);
      const nextIdx = idx < 0 ? 0 : (idx + delta + items.length) % items.length;
      playCoverTrack(items[nextIdx]);
    }

    function initCoverJukebox() {
      const filterBar = document.getElementById('cover-filter');
      const seek = document.getElementById('cover-seek');
      const timeEl = document.getElementById('cover-time');
      let seeking = false;

      filterBar?.querySelectorAll('button[data-cover-group]').forEach(btn => {
        btn.addEventListener('click', () => {
          amadeus.coverFilter = btn.dataset.coverGroup || 'all';
          filterBar.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
          renderCoverList();
        });
      });

      document.getElementById('cover-play')?.addEventListener('click', async () => {
        const audio = amadeus.activeAudioEl;
        if (amadeus.singing && audio) {
          if (audio.paused) {
            await audio.play().catch(() => {});
            if (amadeus.activeAudioEl !== audio || audio.paused) return;
            setSingingVoice(true);
            updateCoverPlayButton(true);
            setAmaStatus('SINGING', 'speaking');
          } else {
            audio.pause();
            setSingingVoice(false);
            updateCoverPlayButton(false);
            setAmaStatus('STANDBY', 'idle');
          }
          return;
        }
        if (amadeus.coverTrack && !String(amadeus.coverTrack.id).startsWith('local_')) {
          playCoverTrack(amadeus.coverTrack);
        } else {
          playRelativeCover(0);
        }
      });
      document.getElementById('cover-prev')?.addEventListener('click', () => playRelativeCover(-1));
      document.getElementById('cover-next')?.addEventListener('click', () => playRelativeCover(1));
      document.getElementById('cover-stop')?.addEventListener('click', () => {
        stopAmadeusSpeech();
        updateCoverPlayButton(false);
        if (timeEl) timeEl.textContent = '00:00 / 00:00';
        if (seek) seek.value = '0';
      });
      document.getElementById('cover-local-file')?.addEventListener('change', e => {
        const f = e.target.files?.[0];
        if (!f) return;
        playCoverTrack({ id: 'local_' + Date.now(), title: f.name.replace(/\.[^.]+$/, ''), mood: 'warm' }, f);
        e.target.value = '';
      });
      document.getElementById('ama-open-covers')?.addEventListener('click', () => {
        document.querySelector('.tab-btn[data-tab="perform"]')?.click();
        document.getElementById('cover-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      if (seek) {
        seek.addEventListener('pointerdown', () => { seeking = true; });
        seek.addEventListener('pointerup', () => { seeking = false; });
        seek.addEventListener('change', () => {
          const audio = amadeus.activeAudioEl;
          if (amadeus.singing && audio && Number.isFinite(audio.duration) && audio.duration > 0) {
            audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
          }
          seeking = false;
        });
      }

      setInterval(() => {
        const audio = amadeus.activeAudioEl;
        if (!amadeus.singing || !audio) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          if (timeEl) timeEl.textContent = fmtAudioTime(audio.currentTime) + ' / ' + fmtAudioTime(audio.duration);
          if (seek && !seeking) seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
        }
      }, 250);

      const origin = HZM_BRIDGE_PAGE ? window.location.origin : 'http://127.0.0.1:8767';
      fetch(origin + '/covers', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        .then(r => r.ok ? r.json() : null)
        .then(d => {
          if (d && Array.isArray(d.tracks)) {
            amadeus.coverTracks = d.tracks;
            renderCoverList();
          } else {
            renderCoverList();
          }
        })
        .catch(() => renderCoverList());
    }

    window.addEventListener('load', initApp);
