    // Small offline singing-activity classifier. Feature order is defined below.
    const vocalCalibration = {
      mean: [174.14623,-1.9512,18.58753,72.11522,106.88177,95.41784,10.81934,14.49731,27.10027,41.74711,52.88536,54.81957,12.16649,0.16001,0.2016,4.70209,196.5624,6.95397,2.03725,0.46826,0.49072,0.12558,6.06342,8.36479,6.1398,8.00984,8.53016,7.24466,61.44662,0.12232],
      scale: [16.83305,4.09264,43.64881,23.58392,75.09515,20.56635,26.77105,12.52801,17.84052,17.8555,19.89256,18.66348,5.48774,0.06177,0.13343,2.31022,86.20043,3.38818,0.90291,0.21238,0.42955,0.07348,4.37153,5.33398,4.55847,5.30352,5.13915,5.32812,49.37856,0.09656],
      weights: [
        [0.50166,0.21653,-0.50662,-0.11261,-1.07419,1.54001,-0.07263,-0.22151,0.3475,-0.02759,0.11751,0.98205,-0.52307,-0.12767,0.08196,-0.36714,-0.33075,-0.61004,0.90706,-1.17786,0.08988,0.38623,-0.03627,0.26866,0.07934,0.08546,-0.08636,0.50544,0.06448,-0.55575],
        [0.32965,0.02935,0.15236,-0.04498,-0.14589,-0.24682,0.14137,-0.08188,-0.1232,0.26836,-0.27788,0.43225,0.73258,0.06918,-0.32711,-1.85884,-0.60888,-0.6897,0.8793,0.43872,0.42187,-0.87495,-0.1716,-0.01804,-0.00038,0.13514,-0.01227,-0.28939,0.04994,-0.13445],
        [0.79222,0.17238,-0.36352,0.09372,0.14964,-0.67768,0.41738,-0.33583,1.02963,-0.26131,0.0309,-0.52241,0.10689,-0.01612,-0.35672,0.15822,-0.19841,0.272,0.2179,0.01057,0.0516,-0.09845,0.03092,-0.06441,-0.01172,-0.09034,-0.05526,-0.2255,-0.24288,0.4119],
        [-0.56581,0.39456,-0.10002,-0.55716,-0.3235,-0.14018,0.12479,-0.28231,0.91586,0.47556,0.79567,0.35664,0.82746,-0.18434,0.15253,0.4685,0.00803,-0.80793,0.0166,0.47445,-0.16419,-0.04294,0.2456,-0.00101,-0.07867,-0.11783,-0.16957,-0.09201,0.06457,-0.27184],
        [0.23105,-0.02318,0.5198,1.25624,-0.38478,-2.27635,0.30809,0.28948,-0.15526,0.27899,0.50969,0.55718,-0.16647,0.43097,-0.73082,0.66078,0.14631,-0.47059,0.05859,0.20235,-0.00192,0.07233,0.14885,-0.12909,-0.05215,0.09267,0.02793,0.01623,-0.23635,-0.08203],
        [0.89067,0.08605,0.66431,0.53755,0.09957,0.30406,-0.16956,-0.16961,-0.36178,-0.69532,0.17613,0.07212,0.43989,0.23389,-0.22929,-0.32077,0.05941,-0.65602,1.01839,0.07722,-0.30236,0.04562,-0.26391,-0.44224,0.08615,0.09271,-0.01088,-0.09145,0.03999,0.0166],
        [0.98904,-0.06569,0.14011,-0.59103,-0.67046,-0.98246,-0.84768,0.25041,-0.25125,0.17445,0.32876,0.81938,-0.32794,0.2722,0.19245,-0.23878,0.13881,-0.15663,-0.07675,-0.09775,0.36252,0.12082,0.21757,-0.11135,-0.06296,-0.00713,0.03973,0.05469,0.10099,-0.03339],
        [-0.03355,-0.00132,0.51974,-0.38663,-0.38452,0.43884,0.77235,0.04032,-0.68978,0.46092,0.62657,0.33654,-0.1897,1.23686,-0.08307,0.03238,0.04841,-0.0498,0.06556,-0.00977,0.32057,0.02617,0.06669,0.20153,-0.22527,0.02445,0.02915,-0.06653,-0.09929,-0.05006],
        [1.08438,0.42372,0.29468,-0.33371,-0.18148,-0.01645,-0.20136,0.06096,-0.29066,0.67134,-0.2281,0.29895,0.04869,0.22353,-0.30366,-0.10719,0.16619,0.14237,0.09185,0.19054,-0.24332,0.15727,0.6631,0.20214,0.06911,-0.00813,0.1199,-0.22928,0.07194,0.22592],
        [-0.36986,-0.0849,0.34877,1.27583,0.14522,0.24022,-0.18852,0.05572,-0.72025,-0.38996,0.14918,-0.14,-0.0179,-0.50728,-0.07109,0.73766,-0.06284,-0.00884,-0.63686,0.20543,-0.03922,0.0212,0.08424,-0.29292,0.12791,0.12157,-0.01449,0.07584,0.08863,0.20152]
      ],
      bias: [0.24468,-2.9446,1.44704,1.23229,-2.13459,-1.13029,0.70197,0.6377,-1.75804,0.58373],
      output: [-1.43573,2.97372,2.27202,1.47309,-2.54111,2.2295,2.39816,1.73372,2.0441,1.4834],
      offset: -0.5295
    };

    // Measure a possible vocal line in the centre of the mix. Frequencies
    // between peaks and changes over time help reject drumming and chords.
    function vocalFeatures(mid, side, hz, last) {
      const bins = [], bands = [0,0,0,0,0,0,0], edges=[155,380,750,1250,2150,3700];
      let noise=0, count=0, wide=0, variation=0, total=0, band=0;
      for(let i=2;i+1<mid.length && i*hz<5300;i++){
        const f=i*hz, v=mid[i];
        if(f>=edges[band])++band;
        bands[band]=Math.max(bands[band],v);
        if(f<165||f>4100)continue;
        wide=Math.max(wide,side[i]);
        noise+=v;
        ++count;
        if(v<=70||v<mid[i-1]||v<=mid[i+1])continue;
        const delta=(mid[i-1]-mid[i+1])/(2*(mid[i-1]+mid[i+1]-2*v));
        const center=v-Math.max(side[i],side[i-1],side[i+1]);
        const strength=v-Math.max(0,32-center)*0.75;
        const shift=last?Math.abs(v-last[i]):0;
        bins.push({f:(i+delta)*hz,strength,center,shift,v});
      }
      bins.sort((a,b)=>b.strength-a.strength);
      if(bins.length<3 || bins[0].strength<86)return null;
      const peak=bins[0].strength;
      let centered=0, upper=0, tuning=0;
      for(const p of bins){
        if(p.strength<peak-63)break;
        p.w=Math.exp((p.strength-peak)*0.044);
        total+=p.w;
        centered+=p.w*Math.min(70,p.center);
        if(p.f>1180)upper+=p.w;
        const note=12*Math.log2(p.f/440);
        tuning+=p.w*Math.abs(note-Math.round(note));
        variation+=p.w*p.shift;
      }
      // Test the strongest peaks as possible harmonics of the same vowel.
      let best=0, pitch=0, support=0, strength=0, high=0, offset=0;
      for(const base of bins.slice(0,5)){
        for(let k=1;k<=6;k++){
          const f0=base.f/k;
          if(f0<105||f0>820)continue;
          let sum=0, treble=0, error=0, n=0, low=0;
          for(const p of bins){
            if(!p.w)break;
            const h=Math.round(p.f/f0);
            if(h<1||h>18)continue;
            const diff=Math.abs(p.f-h*f0)/(hz*.68+p.f*.008);
            if(diff>1)continue;
            const w=p.w*(1-.55*diff);
            if(h<=2)low+=w;
            if(p.f>1180)treble+=w;
            sum+=w;
            error+=w*diff;
            ++n;
          }
          if(n<3||low<.14||!treble)continue;
          const merit=sum*(1+.25*Math.min(1,treble)+.12*Math.min(1,f0/320));
          if(merit<=best)continue;
          best=merit; pitch=f0; support=n; strength=sum; high=treble; offset=error/sum;
        }
      }
      const level=Math.max(...bands.slice(1,6));
      return [level,peak-level,level-bands[0],level-bands[6],level-wide,level-noise/count,
        ...bands.slice(1,6).map(v=>level-v),centered/total,variation/total,tuning/total,
        upper/total,total,pitch,support,strength,strength/total,high,offset];
    }

    // Six 40 ms snapshots. Only summary statistics are kept, never PCM.
    // The first 22 inputs are means, the last eight are deviations.
    function singingConfidence(rows) {
      const {mean,scale,weights,bias,output,offset}=vocalCalibration;
      const x=Array(30).fill(0);
      for (const row of rows) for(let j=0;j<22;j++)x[j]+=row[j]/rows.length;
      // Reject a frozen spectrum or sustained unmodulated synthesizer.
      if(x[12]<1.4 || x[17]<1.5)return 0;
      const varying=[0,5,7,8,9,12,16,19];
      for(let j=0;j<varying.length;j++){
        const key=varying[j];
        for(const row of rows)x[22+j]+=(row[key]-x[key])**2/rows.length;
        x[22+j]=Math.sqrt(x[22+j]);
      }
      for(let j=0;j<x.length;j++) x[j]=Math.max(-3,Math.min(3,(x[j]-mean[j])/scale[j]));
      let score=offset;
      for(let i=0;i<weights.length;i++){
        let unit=bias[i];
        for(let j=0;j<x.length;j++)unit+=x[j]*weights[i][j];
        score+=output[i]*Math.tanh(unit);
      }
      return 1/(1+Math.exp(-score));
    }

    function createVocalGate(hz, size) {
      const rows=[], previous=new Uint8Array(size);
      let time=-1, open=false, hits=0, lastVoice=-10;
      function reset(){
        time=-1;
        rows.length=0;
        open=false;
        hits=0;
        lastVoice=-10;
      }
      function sample(mid, side, position) {
        if(!Number.isFinite(position)){reset();return false;}
        if(position<time || position-time>.28)reset();
        if(position-time<.025)return open;
        const row=vocalFeatures(mid,side,hz,time<0?null:previous);
        previous.set(mid);
        time=position;
        if(!row){reset();return false;}
        rows.push(row);
        if(rows.length>6)rows.shift();
        if(rows.length<6)return false;
        const confidence=singingConfidence(rows);
        // Require a sustained phrase after an intro or solo. For short gaps
        // between syllables we can reopen more quickly.
        const phrase=position-lastVoice<1.25;
        hits=confidence>=(phrase ? .89 : .988)?hits+1:0;
        open=open?confidence>=.65:hits>=(phrase?2:5);
        if(open)lastVoice=position;
        return open;
      }
      return {sample,reset};
    }

    // A slow software-rendered frame can block several 40 ms timer ticks.
    // Only when that happens, retain the last 480 ms on the silent analysis
    // branch. DelayNodes run on the Web Audio clock, independent of painting.
    // The audible signal always goes straight through the volume control.
    function createVocalSampler(a, silentSink) {
      const interval=.04, taps=[[a.analyser,a.sideAnalyser]];
      const gate=createVocalGate(a.audioCtx.sampleRate/a.analyser.fftSize,a.freqData.length);
      let last=null;
      function delayAnalyser(source){
        const delay=a.audioCtx.createDelay(interval);
        delay.delayTime.value=interval;
        const analyser=a.audioCtx.createAnalyser();
        analyser.fftSize=source.fftSize;
        analyser.smoothingTimeConstant=0;
        analyser.minDecibels=source.minDecibels;
        analyser.maxDecibels=source.maxDecibels;
        source.connect(delay);
        delay.connect(analyser);
        a.singNodes.push(delay,analyser);
        return analyser;
      }
      function sample(time){
        const elapsed=last===null?0:time-last;
        // A new bank cannot reconstruct audio from before its creation.
        const count=Math.max(0,Math.min(taps.length-1,Math.round(elapsed/interval)-1));
        if(elapsed>.12&&taps.length===1){
          for(let i=0;i<12;i++)taps.push(taps.at(-1).map(delayAnalyser));
          for(const analyser of taps.at(-1))analyser.connect(silentSink);
        }
        // Only replay intervals after the last sample. A seek, pause or
        // buffering event starts a new epoch and must not reuse old vocals.
        let detected=false;
        for(let i=count;i>=0;i--){
          const [mid,side]=taps[i];
          mid.getByteFrequencyData(a.freqData);
          side.getByteFrequencyData(a.sideFreqData);
          detected=gate.sample(a.freqData,a.sideFreqData,time-i*interval);
        }
        last=time;
        return detected;
      }
      return {sample,reset(){last=null;gate.reset();}};
    }

    function validSingingCurve(data) {
      const n = data?.m?.length;
      return Number.isFinite(data?.fps) && data.fps > 0 && data.fps <= 240 && n > 0 && n <= 180000 &&
        ['m','r','s','h','b'].every(k => Array.isArray(data[k]) && data[k].length === n &&
          data[k].every(v => Number.isFinite(v) && v >= 0 && v <= 100));
    }
