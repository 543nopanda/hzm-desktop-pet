'use strict';
// Run in Electron with --self-test. All input comes from a temporary library,
// and only the native picker and the external chat/voice services are faked.
const {app,dialog,ipcMain}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
assert(process.argv.includes('--self-test'));
const target=process.env.HAZEL_APP||path.resolve(__dirname,'../hazel/desktop');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hazel-import-'));
const report=process.env.HAZEL_SING_REPORT;
const log=msg=>{if(report)fs.appendFileSync(report,msg+'\n');else console.log(msg);};
if(report)fs.writeFileSync(report,'');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Leave enough audio on either side of the seek points for an unaccelerated
// Mac runner. The same detector and the same mouth assertions run throughout.
const duration=process.platform==='darwin'||process.argv.includes('--slow-paint')?120:24;
async function until(test,label){
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
    if(await test())return;
    await delay(100);
  }
  throw Error('Timeout: '+label);
}
const fail=e=>{log(String(e.stack||e).slice(0,850));app.exit(1);};
process.on('uncaughtException',fail);
process.on('unhandledRejection',fail);
setTimeout(()=>fail(Error('Test exceeded 300 s')),300000);
app.on('will-quit',()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));

// Static chords and drums surround a synthetic vowel. No recordings.
function wav(){
  const hz=22050,n=hz*duration,data=Buffer.alloc(44+2*n);
  data.write('RIFF',0);data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
  data.writeUInt32LE(hz,24);data.writeUInt32LE(2*hz,28);
  data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);
  data.write('data',36);data.writeUInt32LE(n*2,40);
  let angle=0;
  for(let i=0;i<n;i++){
    const t=i/hz, beat=t%.45;
    let value=.24*Math.sin(2*Math.PI*73*t)*Math.exp(-12*beat);
    if(t<2 || t>=duration/2){
      for(const f of [320,440,660,840,1100,1500,1700,2000,2500,2800,3150]){
        value+=.045*Math.sin(2*Math.PI*f*t);
      }
    }else{
      const pitch=248+5*Math.sin(32*t)+14*Math.sin(7*t);
      angle+=pitch*2*Math.PI/hz;
      for(let h=1;h<=14;h++){
        const resonance=[680,1460,2660].reduce((v,f)=>v+Math.exp(-(((h*pitch-f)/140)**2)),.15);
        value+=.5*(.72+.24*Math.sin(t*20))*resonance*Math.sin(angle*h)/h**1.28;
      }
    }
    data.writeInt16LE(Math.round(30000*value),44+2*i);
  }
  return data;
}
const a=path.join(dir,'中文试音.wav'),b=path.join(dir,'demo.wav'),bad=path.join(dir,'broken.mp3');
fs.writeFileSync(a,wav());fs.copyFileSync(a,b);fs.writeFileSync(bad,'invalid');
const source=require(path.join(target,'music-library.cjs'));
source.MusicLibrary=class extends source.MusicLibrary {constructor(){super(dir);}};
const service=require(path.join(target,'service.cjs'));
let asks=0,voices=0,picks=0,pet,panel,state;
service.ask=async()=>{asks++;return {ok:true,text:'听到了',expr:'warm'};};
service.voice=async()=>{voices++;return null;};
dialog.showOpenDialog=async(owner,options)=>{
  assert.equal(owner,panel);
  assert(options.properties.includes('multiSelections'));
  assert(options.filters[0].extensions.includes('wav'));
  return ++picks===1?{canceled:true,filePaths:[]}:{canceled:false,filePaths:[a,b,b,bad]};
};
app.on('browser-window-created',(_,w)=>{
  w.webContents.setAudioMuted(true);
  w.webContents.setBackgroundThrottling(false);
  w.webContents.on('preload-error',(_,file,e)=>fail(e));
  if(!pet)pet=w;else panel=w;
});
ipcMain.on('music:state',(_,s)=>{state=s;});
const js=s=>pet.webContents.executeJavaScript(s);
const pc=s=>panel.webContents.executeJavaScript(s);
const click=s=>pc('document.querySelector('+JSON.stringify(s)+').click();true');
const submit=s=>js('document.querySelector("#input").value='+JSON.stringify(s)+';document.querySelector("#composer").requestSubmit();true');
const change=(s,v)=>pc('(()=>{const el=document.querySelector('+JSON.stringify(s)+');el.value='+JSON.stringify(v)+';el.dispatchEvent(new Event("input"));el.dispatchEvent(new Event("change"));return true;})()');
const phase=p=>until(()=>state?.phase===p&&pc('document.querySelector(".player").dataset.phase==="'+p+'"'),p);
// Observe an actual displayed frame rather than forcing a second expensive draw.
const draw=()=>js('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
ipcMain.once('pet:ready',async()=>{
  await delay(350);
  log('Renderer: '+await js('petModel.backend()'));
  await submit('/唱歌');
  await until(()=>panel&&panel.webContents.getURL().endsWith('/panel.html')&&!panel.webContents.isLoadingMainFrame()&&pc('document.querySelector("#song-list p")?.textContent.includes("导入")'),'empty list');
  assert.equal(asks,0);
  assert(await pc('document.querySelector("#song-play").disabled'));
  await click('#song-import');
  await until(()=>picks===1&&pc('!document.querySelector("#song-import").disabled'),'cancelled');
  assert.equal(await pc('document.querySelectorAll("[data-song]").length'),0);
  await click('#song-import');
  await phase('playing');
  assert.equal(await pc('document.querySelectorAll("[data-song]").length'),3);
  assert.equal(await pc('document.querySelector("#song-title").textContent'),'中文试音');
  assert.equal(state.curve,false);
  const first=state.id;
  await change('#song-volume',0);
  await until(()=>js('amadeus.singGain.gain.value<.001'),'zero output gain');
  await until(async()=>{await draw();return js('amadeus.singGateOpen&&state.renderedMouth>.1');},'real-time mouth with volume zero');
  assert(await js('amadeus.sideFreqData.every(x=>x===0)'));
  await change('#song-seek',600);
  await until(()=>js('amadeus.activeAudioEl.currentTime>=.599*amadeus.activeAudioEl.duration&&!amadeus.activeAudioEl.seeking'),'instrumental break');
  for(let i=0;i<10;i++){
    await delay(85);await draw();
    assert(await js('!amadeus.singGateOpen&&state.renderedMouth===0&&!state.visemeRound&&!state.visemeSpread'));
  }
  assert(await js('state.singSway>0&&amadeus.bassBeat>0'));
  await change('#song-seek',180);
  await until(async()=>{await draw();return js('amadeus.singGateOpen&&state.renderedMouth>.1');},'voice after break');
  log('PASS command, empty list, cancel, multi-import, deduplication, muted mono analysis');
  await change('#song-search','无结果');
  assert.equal(await pc('document.querySelectorAll("[data-song]").length'),0);
  await change('#song-search','DEMO');
  assert.equal(await pc('document.querySelectorAll("[data-song]").length'),1);
  await change('#song-search','');
  await click('[data-toggle=singMic]');
  await click('[data-toggle=singExpr]');
  await pc('petControls.send("set",["voice",true]);true');
  await until(()=>js('!amadeus.singMicEnabled&&!amadeus.singExprEnabled'),'mic and expressions');
  await submit('测试消息');
  await until(()=>asks===1&&js('!document.querySelector("#composer").hasAttribute("aria-busy")'),'text reply');
  assert.equal(voices,0);
  assert(await js('amadeus.singing&&!amadeus.activeAudioEl.paused'));
  await click('#song-play');await phase('paused');await draw();
  assert(await js('!amadeus.speaking&&state.renderedMouth<.01'));
  await change('#song-seek',500);
  await until(()=>js('Math.abs(amadeus.activeAudioEl.currentTime-amadeus.activeAudioEl.duration/2)<.15&&!amadeus.speaking'),'paused seek');
  await click('#song-play');await phase('playing');
  await change('#song-seek',985);
  await until(()=>state.id!==first&&state.phase==='playing','auto-next');
  await click('#song-prev');
  await until(()=>state.id===first&&state.phase==='playing','previous');
  await click('[data-toggle=singNext]');
  await until(()=>pc('document.querySelector("[data-toggle=singNext]").getAttribute("aria-pressed")==="false"'),'manual end');
  await change('#song-seek',985);
  await phase('idle');
  assert(await js('!amadeus.singing&&!amadeus.activeAudioEl&&!amadeus.singNodes.length'));
  log('PASS search, voice suppression, pause, seek, previous, auto-next on/off, teardown');
  await click('.song-row:last-child');await phase('error');
  assert(await js('!amadeus.singing&&!amadeus.singGain'));
  await change('#song-search','无结果');
  assert(await pc('document.querySelector("#song-play").disabled'));
  await change('#song-search','');
  await click('.song-row');await phase('playing');
  await click('[data-tab=look]');await click('[data-option=hat][data-value="1"]');
  await click('[data-option=outfit][data-value=cream]');
  await until(async()=>{await draw();return js("state.outfit==='cream'&&renderer.drawn.includes('cream-dress')&&amadeus.singing&&!amadeus.activeAudioEl.paused");},
    'change outfit during playback');
  await click('[data-option=hair][data-value=twin]');
  await until(async()=>{await draw();return js("state.hairStyle==='twin'&&renderer.drawn.includes('twin-fall-east')");},
    'change hair during playback');
  assert(await js('amadeus.singing'));
  await click('[data-tab=motion]');await click('[data-motion=turn]');
  await phase('idle');
  assert(await js('!amadeus.singing&&!amadeus.singNodes.length'));
  await js('document.querySelector("#message").click();true');
  await submit('恢复说话');
  await until(()=>voices===1,'chat voice restored');
  log('PASS decoding error, retry, wardrobe, motion interruption and chat voice restored');
  log('PASS complete');
  app.quit();
});
require(path.join(target,'main.cjs'));
