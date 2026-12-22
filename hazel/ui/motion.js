    // One-shot conversational movements, shared by the expression tray and
    // dialogue tags. Seconds, head yaw/pitch, chest turn, shrug, slope, lean.
    const ACCENTS = {
      softsmile:[1.22, 1.8,-1.9, .74,-.12, .08, .057],
      smile:    [1.06,-2.8,-3.2,-.84, .22,-.12, .064],
      grin:     [1.22,-3.2, 4.6,-1.1, .40,-.12,-.115],
      wink:     [1.12, 4.9,-2.6, 1.6, .27, .34, .112],
      winkr:    [1.12,-4.9,-2.6,-1.6, .27,-.34, .112],
      curious:  [1.74, 4.1, 1.8, 1.7, .06,-.29, .156],
      surprise: [1.08, 0.0, 5.2, 0.0, .57, .05,-.196],
      angry:    [1.18,-2.6,-4.7,-.89, .19,-.08, .152],
      pout:     [1.61, 6.3, 2.6, 2.2, .19, .24,-.028],
      cry:      [1.95, 1.8,-4.2, .42, .29, .12, .044],
      dark:     [1.51, 1.7,-3.8, .35,-.20, .11, .046],
      shy:      [2.03,-8.5,-5.4,-2.7, .31, .22,-.074],
      jelly:    [1.37,-1.8, 4.2,-.55, .28,-.14, .165],
      pleading: [1.73,-2.8, 2.1,-.48, .13,-.06, .082],
      half:     [1.92, 2.4,-3.9, 1.12,-.18, .19, .058],
      smug:     [1.66, 7.3, 3.6, 2.4,-.09,-.21,-.071],
      think:    [1.68, 5.4, 2.8, 1.5, .12, .24,-.045],
      tease:    [1.34,-5.2,-1.8,-1.4, .18,-.26, .118],
      warm:     [1.55, 2.2,-2.6, .92,-.14, .18, .092],
      awestruck:[1.26,-1.6, 4.4,-.65, .34,-.12, .148],
      fluster:  [1.24, 6.8, 2.4, 2.1, .38,-.22,-.135],
      sigh:     [1.82,-2.2,-4.6,-.65,-.24, .18,-.038],
      serious:  [1.32, 0.0,-2.2, .25, .16,-.14, .135],
      listen:   [1.42,-2.4, 1.4,-.85, .14, .22, .088]
    };

    function gestureAt(now) {
      const g=state.gesture;
      if (!g) return null;
      const elapsed = Math.max(0,(now-g.start)/1000);
      const [duration,yaw,pitch,chest,shrug,slope,lean] = g.key;
      if (elapsed>=duration) {
        state.gesture=null;
        return null;
      }
      const pulse=(delay,attack,hold)=>{
        const t=(elapsed-delay)/(duration-delay);
        return arSmoothstep(t/attack)*(1-arSmoothstep((t-hold)/(1-hold)));
      };
      const turn=pulse(0,.28,.36);
      const lift=pulse(.048,.18,.25);
      const weight=pulse(.092,.36,.49);
      const fade=1-arSmoothstep(elapsed/.31);
      const pose={
        yaw:yaw*turn, pitch:pitch*lift, chest:chest*weight, lean:lean*weight,
        shoulder:shrug*lift, slope:slope*turn,
        waist:-chest*.096*weight, roll:chest*.37*turn,
        left:weight*(shrug*.32-slope*.53),right:weight*(shrug*.32+slope*.53)
      };
      if (g.from && fade>0) {
        for(const key of Object.keys(pose)) pose[key]=mix(pose[key],g.from[key],fade);
      }
      return pose;
    }

    function beginGesture(name,now,scale=1.0) {
      const from=gestureAt(now);
      const raw=ACCENTS[name];
      // Blend back from a mid-gesture expression change, including a
      // cancel or a timed return to neutral, without stacking impulses.
      if (!raw && !from) return;
      const base=raw || [.36,0,0,0,0,0,0];
      const key=scale===1.0 ? base : [base[0],base[1]*scale,base[2]*scale,base[3]*scale,base[4]*scale,base[5]*scale,base[6]*scale];
      state.gesture={start:now,key,from};
    }

    function livePosture(now,dt,speech) {
      const p=state.p;
      if (!dt || state.routine || state.stressActive || state.poseLock || state.exporting) return p;
      const g=gestureAt(now);
      const stress=joint('speechLift',speech?arClamp(amadeus.speechBeat,0,1):0,11,.95,dt);
      const follow=state.mouseTrack ? p.ParamAngleX/30 : 0;
      if (!g && stress<.0001 && !follow) return p;
      const clamp=(v,n=1)=>arClamp(v,-n,n);
      const edge=1-arSmoothstep(Math.abs(p.ParamAngleX)/state.turnLimit);
      return {...p,
        ParamAngleX:clamp(p.ParamAngleX+(g?.yaw||0)*edge,state.turnLimit),
        ParamAngleY:clamp(p.ParamAngleY+(g?.pitch||0),30),
        ParamBodyAngleX:clamp(p.ParamBodyAngleX+(g?.chest||0),10),
        ParamBodyAngleZ:clamp(p.ParamBodyAngleZ+(g?.roll||0)+follow*.55,7),
        ParamShoulder:clamp(p.ParamShoulder+(g?.shoulder||0)+stress*.23),
        ParamShoulderTilt:clamp(p.ParamShoulderTilt+(g?.slope||0)+follow*.17),
        ParamWaist:clamp(p.ParamWaist+(g?.waist||0)-follow*.33),
        ParamArmL:clamp(p.ParamArmL+(g?.left||0)-follow*.32),
        ParamArmR:clamp(p.ParamArmR+(g?.right||0)+follow*.29),
        ParamDepthZ:clamp(p.ParamDepthZ+(g?.lean||0))
      };
    }

    // Seconds, yaw, pitch, roll, chest yaw, lift, bank, lean, waist,
    // shoulder slope, shrug, left sleeve, right sleeve.
    const MOTION_KEYS = ['ParamAngleX','ParamAngleY','ParamAngleZ','ParamBodyAngleX',
      'ParamBodyAngleY','ParamBodyAngleZ','ParamDepthZ','ParamWaist','ParamShoulderTilt',
      'ParamShoulder','ParamArmL','ParamArmR'];
    const ROUTINE = [
      [0,        0,  0, 0,  0,  0,   0,    0,    0,   0,   0,   0,   0],
      [.48,     -3,  2,-1,  0,  1,   0, -.03,    0,   0, .08,   0,   0],
      [1.35,   -30,  4, 3, -6,  2,-1.8, -.10,  .25,-.25, .08, .12,-.22],
      [1.78,   -29,  2, 1, -7,  1,-2.3, -.04,  .23,-.31, .12, .17,-.32],
      [2.33,     1, -4, 0, -2, -1, -.7,  .19,  .06,   0,-.14,-.19, .12],
      [2.98,    30,  3,-3,  7,  3, 2.1,  .01, -.28, .24, .11,-.27, .23],
      [3.42,    29,  4,-2,  8,  2, 2.6, -.03, -.24, .38, .19,-.38, .29],
      [4.00,    13, -3,-1,  4, -1, 1.6,  .19, -.22, .09,-.09,-.24, .06],
      [4.58,     1,  5,-4,  0,  1,  .2,  .51,  .07,-.26, .18, .03, .24],
      [5.05,    -5,  7,-5, -1,  1,-1.1,  .57,  .22,-.33, .34, .12, .32],
      [5.60,   -10, -8, 2, -3, -3,-2.4,  .39,  .10,-.12,-.10, .16, .12],
      [6.12,     3,  3, 7,  1,  3, 1.7,  .08, -.15, .42, .36,-.24, .37],
      [6.64,     4,  1, 5,  2,  2, 1.6,  .15, -.26, .39, .20,-.32, .28],
      [7.22,    -1,  6, 0,  0,  2,  .2, -.23,    0, .03, .04, .01,-.12],
      [8.17,   -22,  6,-7, -9,  4,-4.3, -.22,  .91,-.71, .31, .64,-.44],
      [8.81,    14, -3, 5, -8, -2,-3.5,  .37,  .92,-.54,-.12, .41,-.55],
      [9.42,    26,  3, 7,  5,  3, 2.4,  .23, -.32, .38, .30,-.34, .31],
      [10.16,   16,  7, 5, 10,  5, 4.7, -.21, -.93, .85, .40,-.61, .85],
      [10.98,  -19, -1,-8,  8, -1, 2.8,  .20, -.94, .42,-.15,-.28, .56],
      [11.73,  -28, -9, 1, -7, -5,-3.2,  .58,  .86,-.67, .36, .52,-.37],
      [12.35,   -9,  4, 6, -5,  4,-2.2,  .81,  .50,-.21, .61, .72, .37],
      [12.93,    3, 10, 0,  2,  5, 1.2,  .44, -.12, .31, .21, .24, .37],
      [13.66,   20, 16,-5,  6,  6, 2.5, -.19, -.24, .45, .03,-.19, .12],
      [14.18,    5, -6, 0,  1, -2,  .8,  .48, -.02,   0,-.14,-.09, .03],
      [14.77,  -10, -1,-6, -3,  1,-1.9,  .72,  .24,-.32, .41, .43, .30],
      [15.26,   -7,  3,-4, -2,  2,-1.2,  .58,  .17,-.24, .24, .22, .15],
      [15.92,    2, -3, 3,  1, -3,  .5,  .27, -.17, .02,-.15,-.05, .03],
      [16.43,    5,  5, 1,  2,  1,  .9,  .12, -.10, .14, .17, .04, .08],
      [17.28,    0, -1, 0,  0, -1,   0,  .03,    0,   0,-.05,   0,   0],
      [18,       0,  0, 0,  0,  0,   0,    0,    0,   0,   0,   0,   0]
    ];
    const ROUTINE_DURATION = ROUTINE[ROUTINE.length-1][0];
    // Keep the same expression and lens for the comparison. Slow sweeps
    // expose the temples first, then a pair of quick glances tests inertia.
    const FRINGE_SWEEP = [
      [0,    0,  0, 0], [.44,   0,  0, 0], [1.38,-30, 3, 2.5], [1.77,-30, 1, 1],
      [2.46, 0, -5, 0], [3.16, 30,  4,-3], [3.54, 30, 2,-1.3], [4.17,  4,-3, 0],
      [4.55, 0,  2, 1], [4.95,-26, -4, 6], [5.31,-26,-3, 3], [5.77, 28, 5,-6],
      [6.04,28,  4,-5], [6.55, -6,-10, 3], [6.97,  2, 4,-1], [7.42,  0, 0, 0],
      [8,    0,  0, 0]
    ];
    const PITCH_SWEEP=[
      [0,0,0,0],[.32,0,0,0],[1.19,0,27,0],[1.54,0,30,0],
      [2.33,0,-18,1],[2.79,0,-30,1.8],[3.24,0,-30,1.8],
      [3.88,-23,-20,-2],[4.12,-28,-15,-1.7],[4.8,-10,20,1],
      [5.63,25,10,3.2],[6.19,24,-27,2],[6.48,17,-28,1.1],
      [7.05,0,5,0],[7.44,0,-3.2,0],[7.72,0,0,0],[8,0,0,0]
    ];
    const FRINGE_DURATION=FRINGE_SWEEP[FRINGE_SWEEP.length-1][0];
    const ROUTINE_EMOTIONS = [
      [0,'neutral'],[1.23,'softsmile'],[2.10,'neutral'],[3.29,'softsmile'],
      [4.04,'curious'],[5.24,'softsmile'],[5.77,'wink'],[6.51,'softsmile'],
      [7.53,'neutral'],[8.39,'smug'],[9.29,'softsmile'],[10.56,'curious'],
      [11.36,'pout'],[12.18,'surprise'],[12.85,'neutral'],[13.81,'shy'],
      [14.49,'winkr'],[15.22,'softsmile'],[15.66,'grin'],[16.16,'smile'],
      [16.74,'softsmile'],[17.41,'neutral']
    ];

    // Monotone Hermite interpolation avoids overshooting a joint limit and
    // maintains velocity across keys in the same direction.
    function poseCurve(t, k, a=ROUTINE) {
      let i = 0;
      while (i<a.length-2 && t>a[i+1][0]) i++;
      const slope = j => (a[j+1][k]-a[j][k])/(a[j+1][0]-a[j][0]);
      const tangent = j => {
        if (j===0 || j===a.length-1) return 0;
        const p=slope(j-1), q=slope(j);
        return p*q<=0 ? 0 : 2*p*q/(p+q);
      };
      const span = a[i+1][0]-a[i][0];
      const u = arClamp((t-a[i][0])/span,0,1);
      return mix(a[i][k],a[i+1][k],arSmoothstep(u))
             + u*(1-u)*span*((1-u)*tangent(i) - u*tangent(i+1));
    }

    const TWIST_SWEEP = [
      [0,      0, 0, 0,   0, 0,  0,   0,   0,   0,   0,   0,   0],
      [.45,    0, 0, 0,   0, 0,  0,   0,   0,   0,   0,   0,   0],
      [1.32, -21, 5,-6, -10, 3, -4, .12, .92,-.86, .39, .69,-.73],
      [1.84, -18, 2,-5,  -9, 2, -3, .19, .85,-.76, .24, .89,-.58],
      [2.48,  12,-3, 1,  -1,-2,  0, .02, .17,-.12,-.21, .25, .16],
      [3.16,  24, 4, 5,  10, 5,4.6,-.16,-.95, .85, .46,-.77, .84],
      [3.70,  21, 1, 4,   9, 4,  4,-.12,-.87, .77, .35,-.62, .91],
      [4.28,  -5,-1, 0,   1, 0,.12, .14,-.32,-.08, .03, .26, .44],
      [4.83, -26,-5,-7,  -9,-2, -4, .56, .86,-.62, .69, .82,-.41],
      [5.15, -17, 1,-3,  -8, 1, -2, .38, .71,-.42, .38, .73,-.23],
      [5.72,  22, 4, 6,   9, 3,  4,-.28,-.85, .71, .13,-.57, .69],
      [6.10,  19, 2, 5,   7, 2,  3,-.12,-.78, .65, .05,-.49, .86],
      [6.72,  -4,-4,-1,  -3,-3, -2, .46, .37,-.34, .48, .51, .28],
      [7.26,   0, 2, 0,   0, 1,  0, .04,   0,   0,-.14,-.11,-.16],
      [7.68,   0, 0, 0,   0, 0,  0,   0,   0,   0,   0,   0,   0],
      [8,      0, 0, 0,   0, 0,  0,   0,   0,   0,   0,   0,   0]
    ];
    const TWIST_DURATION=TWIST_SWEEP.at(-1)[0];

    function sampleTwist(d,t,blend) {
      const at=(time,k)=>poseCurve(time,k,TWIST_SWEEP);
      MOTION_KEYS.forEach((key,i)=>{
        const delay=i<3?0:i<7?.046:i===7?.118:.081;
        state.p[key]=mix(d.snapshot[key],motionTarget(i,at(t-delay,i+1)),blend);
      });
      state.trackingX=mix(d.gaze[0],at(t+.14,1)/56,blend);
      state.trackingY=mix(d.gaze[1],at(t+.12,2)/32,blend);
      if(!d.lockCamera) {
        const from=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(from,740,blend);
      }
    }

    // A phrase is (time, head roll, turn, nod, weight shift, dip). Roll
    // is in degrees, shift and dip are in the local 768-unit stage. Each
    // accent has its own timing, balance and recovery. See DEVELOPMENT.md.
    const SWAY = [
      [0,      0,  0,  0,   0, 0], [.32,    0,   0,  0,   0, 0],
      [.62,  1.7,  2,  2, 1.6, 0], [.89, -3.6, 2.2, -2,   6, 3],
      [1.19, 4.2, -1, -3,  -5, 5], [1.50,-5.8, 4.2, -6, 9.5, 9],
      [1.72,  .3, -3, -4,  -4, 6], [2.02,-10.4, -4, -9,   8,15],
      [2.42, 3.6,  4, -8,  -6,12], [2.73,  .8,   4, -2,   2, 4],
      [3.04,  .1,  1,  2,   0, 0], [3.32,-4.4,  -2,  3,  -4, 0],
      [3.50, -4.7, 0,  3,  -4, 0], [3.70, -.7,    0,  2,  -4, 1],
      [3.97,14.9, -2, -3,  -5, 9], [4.10,10.4,   1, -3,  -6, 7],
      [4.20,-3.8, -5, -4, -10, 5], [4.37,-17.2,-11, -6, -16,10],
      [4.50,-3.5,  2, -3,  -1, 4], [4.70,13.8,  10, -7,  17,10],
      [4.84, 3.2,  2, -2,   4, 1], [5.03,-13.7,-12, -5, -12, 6],
      [5.20,-3.6,  1, -4,   5, 5], [5.40, 5.7,  10, -7,  17, 9],
      [5.54,-.35,  0, -3,   3, 4], [5.80,-10.9,-10, -2, -13, 3],
      [6.02,-6.2, -3, -1,  -3, 4], [6.30,-2.3,   3,  2,   2, 1],
      [6.65,  .7,  0,  3,   0, 0], [6.90,  .3,  -1,  3,   0, 0],
      [7.00,-1.6, -5, -3,   2, 5], [7.20, 6.2,   1, -6,  -7,10],
      [7.30, 1.7,  7,  0,   7, 4], [7.43,-6.4,   3, -7,  16,13],
      [7.56, 2.2, -3, -1,  -2, 6], [7.70,12.4,   4,-10, -13,20],
      [7.84, -.5,  7, -1,   8, 6], [8.00,-10.4, -2,-10,  18,18],
      [8.20, 5.6,  0, -8,  -8,15], [8.31,-1.2,  -4, -1,   4, 7],
      [8.47,-12.2,-6,-10,  17,19], [8.63,  .8,   0, -2,  -3, 8],
      [8.77, 7.6,  3, -9,  -9,15], [8.97, -.6,   4, -2,   7, 5],
      [9.26, 5.6,  6, -6,   6,11], [9.55,  .6,   1,  1,   0, 2],
      [9.96,10.7,  6, -3,  11, 8], [10.31,9.3,   8, -2,  10, 6],
      [10.81, -2, -3,  2,  -2, 0], [11.14,1.3,   1, -3,   1, 4],
      [11.58,  0,  0,  0,   0, 0], [12,     0,   0,  0,   0, 0]
    ];
    const SWAY_DURATION=SWAY.at(-1)[0];
    // Time, openness, smile, mouth, cheek, brow, eye shape. Fast lids
    // and a slower blush overlap the turn instead of changing on a beat.
    const SWAY_FACE = [
      [0,1, .0,0, .0,0,'neutral'],[.34,1.04,.20,.14,.18,.32,'jelly'],
      [.94,.93,.37,.05,.25,.13,'softsmile'],[1.25,.95,.34,.16,.33,.16,'softsmile'],
      [1.56,.87,.47,0,.4,.06,'softsmile'],[2.03,.74,.52,0,.58,.05,'smug'],
      [2.48,.86,.46,0,.54,.13,'softsmile'],[2.85,.64,.49,0,.44,-.1,'smug'],
      [3.35,.84,.3,.04,.33,.14,'softsmile'],[3.74,.87,.26,.06,.32,.23,'softsmile'],
      [4.04,.79,.32,.10,.42,.15,'softsmile'],[4.37,.70,.54,.02,.48,.11,'softsmile'],
      [4.69,.8,.45,.14,.52,.15,'softsmile'],[5.03,.69,.46,.06,.58,.08,'softsmile'],
      [5.46,.79,.44,.12,.56,.19,'softsmile'],[5.78,.75,.52,0,.53,.11,'softsmile'],
      [6.36,.9,.36,0,.45,.11,'softsmile'],[6.83,1.03,.33,.38,.37,.35,'jelly'],
      [7.14,.88,.57,.24,.52,.24,'softsmile'],[7.37,.61,.79,.03,.61,.12,'softsmile'],
      [7.57,.73,.65,.06,.54,.18,'softsmile'],[7.71,.0,1,.08,.67,.11,'smile'],
      [7.93,.43,.79,.07,.65,.10,'smile'],[8.11,.0,1,.08,.68,.14,'smile'],
      [8.51,.0,1,0,.69,.17,'smile'],[8.94,.0,1,.08,.61,.12,'smile'],
      [9.51,.0,1,0,.6,.22,'smile'],[10.06,.0,1,.02,.58,.12,'smile'],
      [10.33,.0,1,.0,.48,.11,'smile'],[10.65,.86,.53,.09,.39,.19,'softsmile'],
      [11.12,.8,.47,0,.43,.06,'softsmile'],[11.66,1,0,0,0,0,'neutral'],
      [12,1,0,0,0,0,'neutral']
    ];
    const SWAY_NEUTRAL=expressionParams(FACE.neutral);

    function sampleSway(d,t,blend,present) {
      const at=(time,k)=>poseCurve(time,k,SWAY);
      const roll=at(t,1),turn=at(t,2),nod=at(t,3),weight=at(t,4),dip=at(t,5);
      const transfer=at(t+.073,4),lift=at(t+.06,5),trail=at(t-.08,1);
      const depth=dip*.009;
      // The shoulders can move against the head in the short, light beats.
      // Use measured weight transfer to keep a long counterturn independent
      // of the quicker nods. Avoid a duplicate roll from leaning forward.
      const pose=[turn,nod+depth*8,roll-depth*2.8-transfer*.038,
        transfer*.171+at(t-.066,2)*.063,-dip*.17,transfer*.078-roll*.052,depth,
        -at(t+.13,4)*.019,arClamp(-.020*transfer+.012*trail,-.86,.86),
        .019*lift-.011*dip,-.029*at(t+.03,4)+.009*trail,.025*transfer-.012*trail];
      const p=state.p;
      MOTION_KEYS.forEach((key,i)=>{p[key]=mix(d.snapshot[key],motionTarget(i,pose[i]),blend);});
      d.shift=.48*weight*blend;
      d.dip=.66*dip*blend;
      const face=k=>poseCurve(t,k,SWAY_FACE);
      const smile=face(2),open=face(1),brow=face(5);
      const accent=arSmoothstep((t-.16)/.48)*(1-arSmoothstep((t-11.13)/.51));
      const glance=arSmoothstep((t-1.65)/.50)*(1-arSmoothstep((t-2.26)/.50));
      const wink=arSmoothstep((t-2.3)/.5)*(1-arSmoothstep((t-2.85)/.41));
      const target={...SWAY_NEUTRAL,
        ParamEyeLOpen:open*(1-.12*wink),ParamEyeROpen:open,
        ParamEyeSmile:smile,ParamBrowRY:brow+.084*wink,ParamBrowLY:brow-.11*wink,
        ParamBrowForm:.24*accent-.35*wink,ParamMouthOpenY:face(3),
        ParamMouthForm:.13+.76*smile+.11*accent,ParamCheek:face(4),
        ParamSkew:arClamp(.024*roll+.38*glance,-.60,.60),
        ParamSparkle:.53*arSmoothstep((t-6.36)/.38)*(1-arSmoothstep((t-6.86)/.48))};
      for(const key of EXPR_PARAM_KEYS)p[key]=mix(d.snapshot[key],target[key],blend);
      state.trackingX=mix(d.gaze[0],.21*glance+.024*(at(t+.136,2)-turn)-.011*turn,blend);
      state.trackingY=mix(d.gaze[1],.037*accent-.11*glance+.011*at(t+.11,3),blend);
      if(!d.lockCamera){
        const from=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(from,430,blend);
      }
      if(present){
        const name=SWAY_FACE.findLast(key=>t>=key[0])[6];
        if(state.expr!==name){state.expr=name;markExpression(name);}
      }
      return routineBlink(t,[.346,3.025,6.288,10.987]);
    }

    // A closed labial onset, then release into a small open vowel.
    // The shoulders lead. The eyes are fully closed before the mouth
    // opens, then the chin and the airborne tips settle independently.
    // time, yaw, pitch, roll, lean, shrug, aperture, smile, jaw, round, blush
    const MA_PHRASE=[
      [0,0,0,0,0,0,1,0,0,0,0],
      [.28,-4.3,2,-4,-.08,.13,1.065,.14,.04,.18,.15],
      [.54,-5.4,3.6,-5,.05,.41,.93,.25,0,.4,.33],
      [.80,-2.8,6.6,-3.8,.56,.62,.28,.61,0,.95,.59],
      [.94,-.9,8.9,-2.6,.83,.60,0,.74,0,1,.74],
      [1.04,.2,10.6,-2,.96,.48,0,.83,0,1,.79],
      [1.12,1.15,12.1,-1.6,.99,.39,0,.87,.015,1,.84],
      [1.19,1.9,12.6,-1.1,1,.32,0,.91,.47,.87,.86],
      [1.26,2.2,12.34,-.4,1,.29,0,.94,.29,.72,.86],
      [1.38,2.4,11.7,.6,.97,.29,0,.96,.044,.54,.85],
      [1.56,2.6,9.2,2,.82,.34,0,.99,0,.32,.80],
      [1.76,3.3,5.5,4.9,.55,.38,0,1,0,.1,.69],
      [1.98,4.7,1.5,7.6,.24,.18,.44,.76,.046,.08,.58],
      [2.22,4,-1.7,6.9,.03,-.07,.91,.40,0,0,.42],
      [2.58,1.6,-.6,2.1,-.036,.02,.94,.23,0,0,.18],
      [3,0,0,0,0,0,1,0,0,0,0]
    ];

    function sampleMa(d,t,blend,present){
      const at=(k,lag=0)=>poseCurve(t-lag,k,MA_PHRASE);
      const pose=[at(1),at(2),at(3),.55*at(1,-.08),2*at(5,-.06),-.19*at(3,-.09),
        at(4),-.044*at(1,-.14),-.04*at(3,-.11),at(5,-.055),.74*at(5,-.1),.65*at(5,-.07)];
      const p=state.p;
      MOTION_KEYS.forEach((key,i)=>{p[key]=mix(d.snapshot[key],motionTarget(i,pose[i]),blend);});
      const smile=at(7),round=at(9),wide=at(6);
      const target={...SWAY_NEUTRAL,ParamEyeLOpen:wide,ParamEyeROpen:wide,
        ParamEyeSmile:smile,ParamCheek:at(10),ParamRound:round,ParamMouthOpenY:at(8),
        ParamMouthForm:.13+.62*smile-.53*round,ParamPuff:.29*round*(1-smile*.42),
        ParamBrowLY:.19*smile+.11*round,ParamBrowRY:.20*smile+.08*round,
        ParamBrowForm:.36*smile,ParamSparkle:.32*arSmoothstep((t-1.9)/.17)*(1-arSmoothstep((t-2.1)/.45))};
      for(const key of EXPR_PARAM_KEYS)p[key]=mix(d.snapshot[key],target[key],blend);
      state.trackingX=mix(d.gaze[0],-.022*at(1,-.07),blend);
      state.trackingY=mix(d.gaze[1],-.18*at(4),blend);
      if(!d.lockCamera){
        const h=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(h,432-33*at(4,.09),blend);
      }
      if(present){
        const name=wide<.12?'smile':wide<.96?'softsmile':'neutral';
        if(state.expr!==name){state.expr=name;markExpression(name);}
      }
      return 1;
    }

    // A single performance clock for the stage and the film.
    // The pickup, two bars of the original sway, and the Ma gesture share
    // their spring history. No resetting hair, neck or eyes on a beat.
    // time, yaw, nod, roll, lean, lift, gaze-x, gaze-y, eyes, smile, blush
    const ENCORE=[
      [0,0,0,0,0,0,0,0,1,0,0],
      [.31,-9,-2.5,-3.1,-.07,.07,-.51,-.21,1.05,.15,.16],
      [.58,-12,3,-6.7,.02,.23,-.18,.03,.95,.37,.32],
      [.86,-7.3,6,-10.3,.14,.48,.11,.06,.8,.85,.60],
      [1.12,-4,2,-8,.21,.19,.13,.08,.84,.72,.56],
      [1.28,1,-4,-3.8,.13,-.06,.20,-.25,.25,.65,.48],
      [1.54,8,6.3,6.6,-.08,.36,.19,.44,1.12,.19,.35],
      [1.89,9,4,9.8,-.04,.20,-.19,.12,.89,.84,.55],
      [2.12,6,2,8,.04,.11,-.14,.06,.96,.68,.53],
      [2.36,0,-5,3.6,.17,-.06,-.21,-.13,0,.97,.66],
      [2.63,-7,-1,-6,.15,.14,.04,.04,.75,.64,.66],
      [3.17,-11,-6,-15,.10,.09,.09,-.01,.71,.65,.57],
      [3.62,9,-3,14,.13,.18,-.09,.06,.87,.56,.55],
      [4.00,-7,-5,-12,.17,.13,.08,.01,.80,.84,.69],
      [4.11,-10,-4,-11,.17,.14,.12,0,.77,.94,.69],
      [4.27,-6,-2,-5.5,.11,.07,.18,0,.81,.87,.70],
      [4.57,7,2,8,.06,.18,.11,-.05,.89,.58,.62],
      [4.98,15,4,11.8,.01,.35,-.25,.05,.77,.83,.70],
      [5.29,13,3,8,.08,.20,-.25,.04,.81,.68,.60],
      [5.56,7,1,5,.12,.05,-.14,.06,.99,.38,.42],
      [5.93,-6,3,-6,.06,.21,.18,.01,.89,.54,.55],
      [6.22,-13,5,-10.4,.08,.37,.09,-.01,.69,.68,.64],
      [6.49,-14.1,2,-11.7,.19,.30,.10,-.05,0,.99,.70],
      [6.68,-12,1,-10.5,.22,.25,.09,-.04,0,.96,.73],
      [6.99,-5.2,-1,-6.7,.14,.1,.04,-.19,.70,.58,.61],
      [7.35,-4.2,1.6,-4.8,-.06,.14,.08,.04,1.03,.36,.45],
      [7.80,-2,4,-3,.36,.54,.05,-.11,.58,.52,.56],
      [8.28,0,12,0,1,.35,0,-.12,0,.92,.86],
      [8.96,3,5,5,.45,.29,-.04,-.08,.04,.98,.70],
      [9.33,4,-1,6.9,.03,-.08,-.02,.02,.85,.52,.50],
      [9.60,0,0,0,0,0,0,0,1,0,0]
    ];
    // Vowel timing in seconds. The lips meet before the final close-up.
    // The last vowel and the recovery belong to MA_PHRASE.
    const ENCORE_LIPS=[
      [0,0,0],[.34,.13,.64],[.63,.02,.38],[.9,.24,.16],[1.16,0,.07],
      [1.35,.04,.32],[1.57,.38,.89],[1.94,.21,.64],[2.28,0,.08],[2.51,0,.16],
      [2.64,.42,.74],[2.74,.21,.27],[2.84,.47,.11],[2.99,.15,.41],
      [3.09,.30,.14],[3.16,.10,.17],[3.27,.45,.22],[3.39,.02,.33],
      [3.49,.34,.14],[3.59,.23,.14],[3.76,.62,.11],[3.87,.11,.03],
      [4.01,.32,0],[4.22,.15,.06],[4.31,.01,.12],[4.46,.37,.32],
      [4.62,.20,.12],[4.71,.44,.08],[4.87,.02,.29],[5.03,.33,.15],
      [5.17,.19,.02],[5.31,.46,.61],[5.43,.13,.31],[5.55,.34,.47],
      [5.66,.16,.17],[5.79,.48,.11],[5.95,.26,.07],[6.11,0,.18],
      [6.27,.06,.31],[6.40,.44,.31],[6.52,.22,.01],[6.64,.43,.11],
      [6.76,.02,.28],[6.92,.36,.02],[7.03,.19,.12],[7.16,.47,.66],
      [7.27,.15,.23],[7.39,.39,.43],[7.54,.19,.16],[7.73,.48,.12],
      [7.92,.22,.07],[8.05,0,.86],[8.14,0,1]
    ];

    function sampleEncore(d,t,blend,present){
      const at=(k,lead=0)=>poseCurve(t+lead,k,ENCORE);
      const rise=(a,b)=>arSmoothstep((t-a)/(b-a));
      // An answering pair on the pickup, then one per side on the chorus.
      const winkL=rise(1.69,1.85)*(1-rise(2.02,2.21))+rise(4.79,4.96)*(1-rise(5.17,5.38));
      const winkR=rise(.64,.82)*(1-rise(1.02,1.23))+rise(3.89,4.045)*(1-rise(4.21,4.42));
      const sway=rise(2.35,2.81)*(1-rise(4.34,4.75));
      const ma=rise(7.07,7.63)*(1-rise(9.33,9.60));
      const open=at(8),smile=at(9);
      const listen=rise(1.31,1.62)*(1-rise(1.82,2.32));
      const lead=at(3,.084);
      const pose=[at(1),at(2),at(3),.33*at(1,.06),1.2*at(5,.1),.09*lead,
        at(4),-.025*at(3,.14),-.037*lead,at(5,.063),.66*at(5)-.022*lead,.76*at(5)+.021*lead];
      const p=state.p;
      d.shift=d.dip=0;
      if(sway){
        sampleSway(d,4.37+(t-3.165)*.732,blend,false);
        d.shift*=sway;d.dip*=sway;
      }
      if(ma)sampleMa(d,t-7.09,blend,false);
      MOTION_KEYS.forEach((key,i)=>{
        const basic=mix(d.snapshot[key],motionTarget(i,pose[i]),blend);
        p[key]=mix(basic,p[key],sway+ma);
      });
      const lips=poseCurve(t,1,ENCORE_LIPS);
      const round=poseCurve(t,2,ENCORE_LIPS);
      const target={...SWAY_NEUTRAL,ParamEyeLOpen:open*(1-winkL),ParamEyeROpen:open*(1-winkR),
        ParamEyeSmile:smile,ParamCheek:at(10),ParamSparkle:.67*listen+.24*(winkL+winkR),
        ParamBrowRY:.22*smile+.41*listen-.24*winkR,ParamBrowLY:.2*smile+.37*listen-.24*winkL,
        ParamBrowForm:.21*smile,ParamMouthOpenY:lips,ParamMouthForm:.13+.78*smile-.17*round,
        ParamRound:round,ParamSkew:.25*(winkL-winkR)};
      for(const key of EXPR_PARAM_KEYS){
        const lip=key==='ParamMouthOpenY'||key==='ParamRound';
        const over=lip?ma*rise(7.95,8.10):ma;
        p[key]=mix(mix(d.snapshot[key],target[key],blend),p[key],over);
      }
      const follow=.61*sway+ma;
      state.trackingX=mix(mix(d.gaze[0],at(6),blend),state.trackingX,follow);
      state.trackingY=mix(mix(d.gaze[1],at(7),blend),state.trackingY,follow);
      if(!d.lockCamera){
        const from=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(from,447-44*at(4,-.09),blend);
      }
      if(present){
        const name=winkL>.55?'wink':winkR>.55?'winkr':open<.19?'smile':listen>.52?'jelly':
          smile>.17?'softsmile':'neutral';
        if(state.expr!==name){state.expr=name;markExpression(name);}
      }
      return 1;
    }

    // One common take for a side-by-side hair review. Give both turns a
    // hold, let the gaze lead, then reverse the tilt before the tips settle.
    // Columns are time, yaw, pitch, roll, eye opening, smile and jaw.
    const HAIR_SWEEP=[
      [0,0,0,0,1,0,0],[.23,-3,2,-1.4,1,.08,.025],
      [.87,-26,3,-4.5,.94,.16,.09],[1.16,-30,.5,-1.7,.98,.11,.045],
      [1.55,-30,-1,-1,.95,.16,.03],[1.97,-18,-5,-3,.41,.21,.04],
      [2.30,-3,-2,.5,.39,.15,.02],[2.65,4,1,2,.41,.23,.02],
      [2.84,12,1,3,0,.59,.06],[3.07,23,3,4.5,.92,.34,.12],
      [3.46,30,1,1.3,1,.08,.04],[3.81,30,0,.8,.97,.12,.035],
      [4.22,21,9,7.9,.9,.35,.105],[4.69,8,5,12,.81,.73,.16],
      [5.06,-2,-5,3,.73,.72,.11],[5.62,-17,-7,-13.4,.91,.48,.16],
      [6.17,15,2,13.9,.88,.53,.14],[6.68,-11,1,-9.3,.83,.66,.08],
      [7.08,-5,-1,-6.6,.76,.8,.13],[7.45,2,-4,-1,.46,.6,.07],
      [7.69,4,-7,2,0,1,.19],[7.95,3,-4,3.1,0,.99,.14],
      [8.25,0,2,.8,.62,.55,.075],[8.57,-1,.3,-.84,1,.14,.03],
      [8.84,0,0,0,1,0,0],[9,0,0,0,1,0,0]
    ];

    // Reserve space for both projected tails at every point in the take.
    // The same lens is used for bare hair, the ribbon and the twin tails.
    const sweepLens={width:482,height:522,top:-5,offset:4};
    function usesSweepLens(){
      const d=state.routine;
      return state.camera==='review'||(d?.kind==='sweep'&&!d.lockCamera&&!state.exporting);
    }

    function sampleHairSweep(d,t,blend,present){
      const at=(k,lead=0)=>poseCurve(t+lead,k,HAIR_SWEEP);
      const wink=(from,to)=>arSmoothstep((t-from)/.14)*(1-arSmoothstep((t-to)/.17));
      const left=wink(4.46,4.77),right=wink(6.67,7.02);
      const yaw=at(1),pitch=at(2),roll=at(3);
      const chest=.114*at(1,-.093),tilt=at(3,-.082);
      const bank=.085*tilt,open=at(4),smile=at(5);
      const lean=.076*smile+.041*Math.sin(2.41*t)*arSmoothstep(t/.58)*(1-arSmoothstep((t-8.11)/.66));
      const p=state.p;
      const pose=[yaw,pitch,roll-.4*(bank+.065*roll),chest,.05*pitch,bank,lean,
        -.054*chest,-.016*tilt,.14*smile,-.035*chest+.13*smile,.035*chest+.13*smile];
      MOTION_KEYS.forEach((key,i)=>{p[key]=mix(d.snapshot[key],motionTarget(i,pose[i]),blend);});
      const sleepy=arSmoothstep((t-1.69)/.37)*(1-arSmoothstep((t-2.59)/.32));
      const target={...SWAY_NEUTRAL,ParamEyeLOpen:open*(1-left),ParamEyeROpen:open*(1-right),
        ParamEyeSmile:smile,ParamBrowLY:.18*smile-.16*sleepy-.15*left,
        ParamBrowRY:.18*smile-.16*sleepy-.15*right,ParamBrowForm:.23*smile,
        ParamMouthOpenY:at(6),ParamMouthForm:.12+.71*smile,ParamCheek:.63*smile+.14*sleepy,
        ParamSkew:.13*(left-right)};
      for(const key of EXPR_PARAM_KEYS)p[key]=mix(d.snapshot[key],target[key],blend);
      const lead=motionTarget(0,at(1,.134))-motionTarget(0,yaw);
      state.trackingX=mix(d.gaze[0],arClamp(.031*lead-.0038*yaw,-.44,.44),blend);
      state.trackingY=mix(d.gaze[1],.009*at(2,.097)+.035*sleepy,blend);
      if(!d.lockCamera)state.shotHeight=sweepLens.height;
      if(present){
        const label=left>.5?'wink':right>.5?'winkr':open<.1?'smile':sleepy>.6?'half':
          smile>.27?'softsmile':'neutral';
        if(state.expr!==label){state.expr=label;markExpression(label);}
      }
      return 1;
    }

    // Each hold gives the fringe enough time to settle. The gaze anticipates
    // the turn. The shoulders follow it and counterbalance the long head tilt.
    // seconds, yaw, pitch, roll, shoulder yaw, shoulder roll
    const TURN_SWEEP = [
      [0,0,0,0,0,0], [.51,-5,3,-2,-.5,.15],
      [1.45,-30,0,-1,-3.8,1.2],[1.88,-30,0,-1,-4.3,1.4],
      [2.59,0,-3,1,-1.6,.2],[3.34,30,0,1,3.9,-1.3],[3.83,30,0,1,4.4,-1.3],
      [4.17,25,3,4.2,4.1,-1.65],[4.85,30,0,18.55,2.45,-1.35],
      [5.73,30,0,18.55,2.25,-1.35],[6.17,9,-6,7.5,1.5,-.6],
      [6.81,-30,0,-12.6,-3.6,.62],[7.38,-30,0,-10.8,-3.84,1.18],
      [8.03,-11,22,-2.7,-2.1,1.2],[8.9,29,-24,5.3,3.12,-1.4],
      [9.18,29,-23,4.9,3.9,-1.5],[10.13,-28,22,-5.8,-3.15,.65],
      [10.43,-28,20,-5.53,-3.77,1],[11.25,3,-4,3,.44,-.38],
      [11.82,0,0,0,0,0],[12,0,0,0,0,0]
    ];
    // seconds, opening, lid curve, jaw, mouth form, roundness, blush, brow, skew
    const TURN_FACE = [
      [0,1,0,0,.13,0,0,0,0],[.68,1.06,0,.12,.04,.53,.04,.23,.04],
      [1.59,1,0,0,.27,0,.1,.035,0],[2.78,.96,.11,.04,.46,.1,.17,.045,.03],
      [3.5,1,0,0,.29,0,.1,.05,0],[4.18,.87,.27,.095,.5,.37,.21,.13,.19],
      [4.68,0,.2,.4,.18,.8,.38,-.05,.55],[4.95,0,.2,.43,.18,.8,.38,-.05,.55],
      [5.56,0,.2,.43,.18,.8,.38,-.05,.55],[5.94,.78,.42,.08,.52,.13,.32,.01,.29],
      [6.36,.87,.28,0,.41,.11,.2,.14,.06],[6.72,0,.26,.18,.27,.49,.36,-.04,-.29],
      [6.97,0,.27,.19,.33,.43,.31,0,-.31],[7.29,.98,.04,.04,.28,.18,.15,.16,-.23],
      [8.17,1.02,.03,.16,.26,.52,.13,.35,-.09],[9,1,0,.02,.19,.12,.26,.03,.14],
      [10.23,1,0,.07,.44,.1,.17,.14,-.1],[10.84,.87,.31,.01,.53,0,.22,.12,0],
      [11.14,0,.97,.32,.79,.01,.39,.14,.07],[11.4,0,.99,.24,.83,0,.38,.13,.07],
      [11.95,1,0,0,.13,0,0,0,0],[12,1,0,0,.13,0,0,0,0]
    ];
    function sampleTurn(d,t,blend,present) {
      const at=(time,k)=>poseCurve(time,k,TURN_SWEEP);
      const yaw=at(t,1),pitch=at(t,2),roll=at(t,3),body=at(t,4);
      const pose=[yaw,pitch,roll,body,.042*pitch,at(t,5),0,-.058*body,
        -.017*roll,.006*Math.abs(roll),-.066*body,.066*body];
      const p=state.p;
      MOTION_KEYS.forEach((key,i)=>{p[key]=mix(d.snapshot[key],motionTarget(i,pose[i]),blend);});
      const face=k=>poseCurve(t,k,TURN_FACE);
      const target={...SWAY_NEUTRAL,
        ParamEyeLOpen:face(1),ParamEyeROpen:face(1),ParamEyeSmile:face(2),
        ParamBrowRY:face(7),ParamBrowLY:face(7),ParamBrowForm:.55*face(2),
        ParamMouthOpenY:face(3),ParamMouthForm:face(4),ParamRound:face(5),
        ParamCheek:face(6),ParamSkew:face(8)};
      for(const key of EXPR_PARAM_KEYS)p[key]=mix(d.snapshot[key],target[key],blend);
      state.trackingX=mix(d.gaze[0],.028*(at(t+.155,1)-yaw)-.003*yaw,blend);
      state.trackingY=mix(d.gaze[1],.01*at(t+.127,2),blend);
      if(!d.lockCamera){
        const from=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(from,324,blend);
      }
      if(present) {
        const name=face(1)<.4?'smile':face(2)>.18?'softsmile':'neutral';
        if(state.expr!==name){state.expr=name;markExpression(name);}
      }
      return routineBlink(t,[.31,2.54,4.06,7.87,9.56]);
    }

    // The reference is a still. Yaw goes through the shared 20/25 degree
    // limiter. The shoulder lags behind the head, giving the hair enough
    // time to settle on both holds. The roll and the yaw are independent.
    // Seconds, yaw control, pitch, tilt, eyelid aperture, smile.
    const REST_SWEEP=[
      [0,0,0,0,1,0], [.30,0,0,0,1,0], [.73,9,1,2,.95,.09],
      [1.18,23,-4,12,.63,.19], [1.53,29,-9,21,.05,.26],
      [1.90,30,-11,24,0,.31], [2.96,30,-11,24,0,.28],
      [3.45,23,-6,15,.27,.33], [3.93,3,2,2,.91,.29],
      [4.42,-15,0,-7,.88,.18], [4.86,-26,-6,-17,.36,.26],
      [5.32,-30,-11,-24,0,.35], [6.35,-30,-11,-24,0,.33],
      [6.84,-19,-4,-12,.62,.30], [7.47,0,1,0,1,.10],
      [7.83,0,0,0,1,0], [8,0,0,0,1,0]
    ];
    function sampleRest(d,t,blend,present){
      const at=(time,key)=>poseCurve(time,key,REST_SWEEP);
      const yaw=at(t,1),pitch=at(t,2),tilt=at(t,3);
      const chest=.112*at(t-.094,1),bank=.065*at(t-.085,3);
      // Compensate the neck coupling at the two resting points.
      const pose=[yaw,pitch,tilt-.4*(bank+.065*tilt),chest,.06*pitch,bank,0,
        -.044*chest,-.011*tilt,-.012*pitch,-.04*chest,.04*chest];
      const p=state.p;
      MOTION_KEYS.forEach((key,i)=>{p[key]=mix(d.snapshot[key],motionTarget(i,pose[i]),blend);});
      const aperture=at(t,4),smile=at(t,5);
      const target={...SWAY_NEUTRAL,ParamEyeLOpen:aperture,ParamEyeROpen:aperture,
        ParamEyeSmile:smile,ParamBrowLY:-.16*smile,ParamBrowRY:-.16*smile,
        ParamMouthForm:.13+.65*smile,ParamMouthOpenY:.03*smile,ParamCheek:.8*smile};
      for(const key of EXPR_PARAM_KEYS)p[key]=mix(d.snapshot[key],target[key],blend);
      const lead=motionTarget(0,at(t+.18,1))-motionTarget(0,yaw);
      state.trackingX=mix(d.gaze[0],arClamp(.034*lead+.003*yaw,-.62,.62),blend);
      state.trackingY=mix(d.gaze[1],.009*at(t+.126,2),blend);
      if(!d.lockCamera){
        const from=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(from,324,blend);
      }
      if(present){
        const label=aperture<.28?'smile':smile>.12?'softsmile':'neutral';
        if(state.expr!==label){state.expr=label;markExpression(label);}
      }
      return 1;
    }

    // Review frames must replay the actual motion with the same
    // velocity history, even when visiting them in reverse order. A pose
    // preset would settle the loose ends at a different position.
    function reviewStart(){
      const rows=[...hairDynamics.values(),...capDynamics.values()];
      return {springs:rows.map(row=>[row,{...row}]),drag:state.dragImpulse,
        body:structuredClone(joints),physics:structuredClone(phys)};
    }

    function holdReviewFrame(kind,at,now=performance.now()){
      if(state.routine?.kind!==kind){
        stopRoutine();
        startRoutine(now,document.getElementById('act-loop').checked,kind);
      }
      const d=state.routine,seed=d.reviewStart;
      for(const [spring,initial] of seed.springs)Object.assign(spring,initial);
      for(const key of Object.keys(joints))delete joints[key];
      Object.assign(joints,structuredClone(seed.body));
      Object.assign(phys,structuredClone(seed.physics));
      state.dragImpulse=seed.drag;
      Object.assign(state.p,d.snapshot);
      Object.assign(d,{start:now,anchor:at,elapsed:0,tick:-1,frame:null,paused:true,step:true,
        faceStart:0,faceFrom:d.faceTarget?{...d.snapshot}:null});
      // Integrate at playback cadence. No intermediate frames are
      // displayed or sent to the transparent output.
      advanceRoutine(now,document.getElementById('live2d-canvas'),true);
      syncPlayback(d);
    }

    function syncPlayback(d) {
      if(typeof updateActButtons==='function')updateActButtons();
      const pause=document.getElementById('motion-play');
      pause.textContent=d.paused?'继续':'暂停';
      pause.setAttribute('aria-pressed',String(d.paused));
      document.getElementById('motion-loop').setAttribute('aria-pressed',String(d.loop));
      document.getElementById('motion-rate').value=String(d.rate);
      document.getElementById('motion-title').textContent=
        d.kind==='sweep'?'转头与回摆':d.kind==='encore'?'心动连拍':d.kind==='ma'?'前倾 · Mua':d.kind==='rest'?'侧倾小憩':d.kind==='turn'?'立体转头':d.kind==='pitch'?'俯仰露发':d.kind==='fringe'?'刘海试转':d.kind==='twist'?'肩腰试转':d.kind==='sway'?'满满娘摇':'动作展示';
      document.getElementById('motion-progress').max=d.duration;
      showMotionTime(d,d.elapsed%d.duration);
    }

    function showMotionTime(d,t) {
      document.getElementById('motion-progress').value=t;
      const text=t.toFixed(2)+' / '+d.duration+' s';
      const field=document.getElementById('motion-time');
      if(field.value!==text)field.value=text;
    }

    function controlPlayback(action,value,now=performance.now()) {
      const d=state.routine;
      if(!d)return;
      if(action==='stop')return stopRoutine();
      if(action==='loop') {
        d.loop=!d.loop;
        if(!d.loop) {
          const cycles=Math.floor(d.elapsed/d.duration);
          d.tick-=cycles*d.duration*PLAYBACK_HZ;
          d.origin+=cycles*d.duration*1000;
          d.elapsed%=d.duration;
          d.anchor=d.elapsed;
          d.start=now;
        }
      }
      else {
        // Rebase on the last displayed frame. Resuming or adjusting rate
        // never injects the time spent paused into the velocity estimate.
        d.anchor=d.elapsed;
        d.start=now;
        if(action==='pause'){
          d.paused=!d.paused;
          if(d.paused)stopKissSound(d);
          if(d.paused&&d.frame)drawHeldFrame(document.getElementById('live2d-canvas'),d.frame);
        }
        if(action==='rate')d.rate=value;
        if(action==='next') {
          d.paused=true;
          d.anchor+=1/60;
          d.step=true;
          renderSingleFrame(now,true);
          if (!state.routine)return;
        }
      }
      syncPlayback(d);
    }

    function setMotionCue(on) {
      const button = document.getElementById('btn-routine');
      button.setAttribute('aria-pressed',String(on));
      button.textContent = on ? '■ 停止展示' : '▶ 动作展示';
      for(const [key,label] of [['turn','立体转头'],['pitch','俯仰露发'],['fringe','试转刘海'],['twist','试转身体'],['sway','娘摇']]) {
        const control=document.getElementById('btn-'+key);
        const playing=on&&state.routine.kind===key;
        control.setAttribute('aria-pressed',String(playing));
        control.textContent=playing?(key==='sway'?'■ 停止娘摇':'■ 停止试转'):'▶ '+label;
      }
      document.getElementById('motion-player').classList.toggle('hidden',!on);
      if(on)syncPlayback(state.routine);
      if(typeof updateActButtons==='function')updateActButtons();
    }

    // Both takes share the same 310 ms recording. Its onset is 60 ms
    // into the file, with a peak ~100 ms in. Trigger once per cycle.
    // Seeking, exporting and the transparent second window stay silent.
    function stopKissSound(d){
      if(d?.cue?.audio&&!d.cue.audio.paused)d.cue.audio.pause();
    }

    function playKissSound(d,from,to){
      const cue=d.cue;
      if(!cue||d.paused||state.capture||state.exporting||performing.stage)return;
      const cycle=Math.floor(to/d.duration);
      const hit=cycle*d.duration+cue.time;
      if(from>=hit||to<hit||!document.getElementById('act-sound').checked)return;
      const audio=cue.audio;
      audio.currentTime=0;
      audio.volume=.84;
      audio.playbackRate=arClamp(d.rate,.5,1.5);
      audio.play().catch(error=>{
        if(error.name==='NotAllowedError'&&state.routine===d)
          showToast('浏览器已暂停声音，点击「前倾 Mua」可重新播放');
      });
    }

    function startRoutine(now=performance.now(),loop=false,kind='full') {
      if (state.routine) return;
      if (state.stressActive) stopStress();
      clearTimeout(amadeus.returnTimer);
      const duration=kind==='pitch'?PITCH_SWEEP.at(-1)[0]:kind==='fringe'?FRINGE_DURATION:kind==='twist'?TWIST_DURATION:
        kind==='sweep'?HAIR_SWEEP.at(-1)[0]:kind==='encore'?ENCORE.at(-1)[0]:kind==='ma'?MA_PHRASE.at(-1)[0]:kind==='rest'?REST_SWEEP.at(-1)[0]:kind==='turn'?TURN_SWEEP.at(-1)[0]:kind==='sway'?SWAY_DURATION:ROUTINE_DURATION;
      state.routine = {start:now,loop,kind,duration,origin:now,elapsed:0,anchor:0,rate:1,paused:false,tick:-1,
        expr:state.expr,snapshot:{...state.p},track:state.mouseTrack,
        camera:state.camera,headMode:state.headMode,depthTarget:phys.depthTarget,
        gaze:[state.trackingX,state.trackingY],transition:state.exprTransition};
      state.gesture = null;
      state.exprTransition = null;
      state.trackingX = state.trackingY = 0;
      state.headMode = 'spherical-xy';
      document.getElementById('head-mode-select').value = state.headMode;
      phys.depthTarget = null;
      if(['rest','turn','ma','encore','sweep'].includes(kind))state.routine.reviewStart=reviewStart();
      if(kind==='ma'||kind==='encore'){
        state.routine.cue={audio:document.getElementById('mua-audio'),time:kind==='ma'?1.09:8.18};
      }
      setMotionCue(true);
      setMouseTrack(false);
    }

    function stopRoutine(restore=true) {
      const saved = state.routine;
      if (!saved) return;
      stopKissSound(saved);
      state.routine = null;
      state.shotHeight = null;
      state.trackingX = state.trackingY = 0;
      setMotionCue(false);
      if (restore) {
        state.p = {...saved.snapshot};
        state.headMode = saved.headMode;
        state.expr = saved.expr;
        document.getElementById('head-mode-select').value = state.headMode;
        setMouseTrack(saved.track);
        [state.trackingX,state.trackingY]=saved.gaze;
        phys.depthTarget=saved.depthTarget;
        state.exprTransition=saved.transition;
        markExpression(saved.expr);
      }
      syncSlidersUI();
    }

    function sampleFringe(d,t,blend) {
      const at=(time,k)=>poseCurve(time,k,d.kind==='pitch'?PITCH_SWEEP:FRINGE_SWEEP);
      const yaw=at(t,1);
      const body=at(t-.08,1);
      const pose=[yaw,at(t,2),at(t,3),body*.139,at(t-.05,2)*.15,body*.028,
        0,-body*.004,body*.004,0,0,0];
      MOTION_KEYS.forEach((key,i)=>{ state.p[key]=mix(d.snapshot[key],motionTarget(i,pose[i]),blend); });
      const future=at(t+.16,1);
      state.trackingX=mix(d.gaze[0],arClamp(future/64+(future-yaw)*.018,-.8,.8),blend);
      state.trackingY=mix(d.gaze[1],at(t+.13,2)/34,blend);
      if (!d.lockCamera) {
        const from=d.camera==='face'?324:d.camera==='wide'?740:467;
        state.shotHeight=mix(from,324,blend);
      }
    }

    function routineBlink(t,list) {
      for (const at of list) {
        const s=t-at;
        if (s>=0 && s<.232) return 1-arSmoothstep(s/.081)+arSmoothstep((s-.114)/.118);
      }
      return 1;
    }

    function routineTime(d,now) {
      return d.anchor+(d.paused?0:Math.max(0,(now-d.start)/1000)*d.rate);
    }

    const sampledTakes={sweep:sampleHairSweep,encore:sampleEncore,ma:sampleMa,
      rest:sampleRest,turn:sampleTurn,sway:sampleSway};

    function sampleRoutine(now,at=null,present=true) {
      const d = state.routine;
      const elapsed=at??routineTime(d,now);
      d.elapsed=elapsed;
      if (!d.loop && elapsed >= d.duration-1e-9) {
        stopRoutine();
        return 1;
      }
      const t = elapsed % d.duration;
      if(present)showMotionTime(d,t);
      const p = state.p;
      const blendIn = d.loop && elapsed>=d.duration ? 1 : arSmoothstep(t/.45);
      const easeOut=d.kind==='encore'?.29:.6;
      const blendOut = d.loop ? 0 : arSmoothstep((t-d.duration+easeOut)/easeOut);
      const take=sampledTakes[d.kind];
      if(take) {
        const blink=take(d,t,blendIn*(1-blendOut),present);
        if(present && !document.getElementById('tab-params').classList.contains('hidden')) syncSlidersUI();
        return blink;
      }
      if (d.kind==='fringe'||d.kind==='pitch'||d.kind==='twist') {
        const sample=d.kind==='twist'?sampleTwist:sampleFringe;
        sample(d,t,blendIn*(1-blendOut));
        if (present && !document.getElementById('tab-params').classList.contains('hidden')) syncSlidersUI();
        return routineBlink(t,d.kind==='pitch'?[.24,1.88,4.27,5.85,7.33]:d.kind==='fringe'?[.36,2.21,4.61,6.43]:[.37,2.17,4.13,6.64]);
      }
      for (let i=0;i<MOTION_KEYS.length;i++) {
        const k = MOTION_KEYS[i];
        const delay = i<3 ? 0 : i<8 ? .058 : .115;
        p[k] = mix(d.snapshot[k],motionTarget(i,poseCurve(t-delay,i+1)),blendIn*(1-blendOut));
      }
      let idx = 0;
      while(idx<ROUTINE_EMOTIONS.length-1 && t>=ROUTINE_EMOTIONS[idx+1][0]) idx++;
      const [time,name] = ROUTINE_EMOTIONS[idx];
      const prev = idx ? expressionParams(FACE[ROUTINE_EMOTIONS[idx-1][1]])
                       : elapsed < ROUTINE_DURATION ? d.snapshot : expressionParams(FACE.neutral);
      const goal = expressionParams(FACE[name]);
      const duration = ['wink','winkr','surprise'].includes(name) ? .173 : .31;
      for (const k of EXPR_PARAM_KEYS) {
        const pace = k.startsWith('ParamEye') ? .77 : k==='ParamCheek' ? 1.3 : 1;
        const value = mix(prev[k],goal[k],arSmoothstep((t-time)/(duration*pace)));
        p[k] = mix(value,d.snapshot[k],blendOut);
      }
      if (present && state.expr!==name) {
        state.expr = name;
        markExpression(name);
      }
      const lookAhead = motionTarget(0,poseCurve(t+.19,1));
      state.trackingX = arClamp(lookAhead/69+(lookAhead-p.ParamAngleX)*.022,-.84,.84);
      state.trackingY = arClamp(poseCurve(t+.17,2)/32,-.50,.50);
      const blink=routineBlink(t,[.395,2.04,3.79,7.10,9.03,11.16,13.85,17.0]);
      if (!d.lockCamera) {
        const from = d.camera==='face'?324:d.camera==='wide'?740:467;
        const close=arSmoothstep(t/.72);
        const body=arSmoothstep((t-6.46)/1.38) - arSmoothstep((t-12.10)/1.63);
        const end=arSmoothstep((t-16.41)/1.59);
        state.shotHeight = mix(mix(from,366,close)+body*356,from,end);
      }
      if (present && !document.getElementById('tab-params').classList.contains('hidden')) syncSlidersUI();
      return blink;
    }

    function stopStress() {
      if (!state.stressActive) return;
      state.stressActive = false;
      document.getElementById('stress-hud').classList.add('hidden');
      document.getElementById('btn-stress').textContent = '▶ 28s 压力测试';
      if (state.beforeStress) {
        const saved = state.beforeStress;
        state.p = {...saved.p};
        state.expr = saved.expr;
        markExpression(saved.expr);
        state.beforeStress = null;
        syncSlidersUI();
      }
    }
