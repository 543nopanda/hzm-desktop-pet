'use strict';
const {app,ipcMain,Menu,screen}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const assert=require('node:assert/strict');
const check=process.env.HAZEL_CHECK_DIR;
const tag=process.env.HAZEL_CHECK_LABEL;
const local=process.env.HAZEL_TARGET==='local',target=process.env.HAZEL_APP;
const base=path.join(check,'pet-'+tag);
const log=(...msgs)=>fs.appendFileSync(base+'.log',msgs.map(a=>typeof a==='string'?a:JSON.stringify(a)).join(' ')+'\n');
fs.writeFileSync(base+'.log','');
const finish=(status,msg)=>{log(msg);app.exit(status);};
const fail=e=>finish(1,String(e.stack||e).slice(0,600));
const wait=m=>new Promise(r=>setTimeout(r,m));
process.on('uncaughtException',fail);
process.on('unhandledRejection',fail);
setTimeout(()=>finish(2,'TIMEOUT'),125000);
assert(process.argv.includes('--self-test'));
app.commandLine.appendSwitch('mute-audio');
if(process.env.HAZEL_SHARP==='1'){
  app.commandLine.appendSwitch('force-device-scale-factor','2');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}
const service=require(path.join(target,'service.cjs'));
let count=0,dragged=[],hits=[],faults=[],menuItems;
service.ask=async text=>{
  count++;await wait(80);
  if(text==='笑一个')return {ok:true,text:'我现在心情不好，先不做表情了。',expr:'half',timeline:[{start_ratio:0,expr:'half'}]};
  if(text==='offline')throw Error('offline');
  return {ok:true,text:'下午好，今天也要记得喝水呀。',expr:'softsmile',
    lean:true,vad:{valence:.52,intensity:.46,arousal:.32,dominance:.25},
    timeline:[{start_ratio:0,expr:'softsmile',blend_ms:180},{start_ratio:.42,expr:'wink',blend_ms:150}]};
};
const oldMenu=Menu.buildFromTemplate;
Menu.buildFromTemplate=items=>{
  const m=oldMenu.call(Menu,items);
  if(items.some(item=>item.label==='切换表情')){
    menuItems=items;
    m.popup=opts=>opts.callback();
  }
  return m;
};
ipcMain.on('pet:hit',(_,h)=>hits.push(h));
ipcMain.on('pet:drag',(_,h)=>dragged.push(h));
let win;
app.on('browser-window-created',(_,window)=>{
  if(win)return;
  win=window;
  const wc=window.webContents;
  log('window',window.getBounds(),window.isVisible());
  wc.on('preload-error',(_,p,e)=>fail(e));
  wc.on('did-fail-load',(_,code,msg)=>fail(Error(msg)));
  wc.on('console-message',(e,details,msg,line)=>{
    const d=details?.message?details:e;
    const text=String(d.message||msg||'').slice(0,285);
    if(d.level==='error'||details===3)faults.push(text);
    if(!/GPU stall|Multiple readback/.test(text))log('console',text,d.lineNumber||line||0);
  });
  wc.once('did-finish-load',()=>log('loaded'));
  wc.once('render-process-gone',(_,info)=>fail(Error(info.reason)));
});
ipcMain.once('pet:ready',(_,data)=>{log('ready',data?.expressions?.length,data?.error||false);run(data).catch(fail);});
async function run(data){
  const wc=win.webContents,js=code=>wc.executeJavaScript(code);
  const point=async(x,y,ms=200)=>{wc.send('pet:point',{x,y});await js('true');await wait(ms);};
  const cmd=async(action,value,ms=100)=>{wc.send('pet:command',{action,value});await wait(ms);};
  const snap=async name=>{
    await js("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
    win.webContents.invalidate();
    await wait(140);
    log('frame',await js("({eye:state.eyewear,expr:state.expr,rate:state.desktopRate,body:document.querySelector('#message').hidden,drawn:renderer.drawn?.length,lens:renderer.drawn?.filter(t=>String(t).includes('silver')).length})"));
    const img=await wc.capturePage(undefined,{stayHidden:true});
    const bmp=img.toBitmap();
    let solid=0,clear=0;
    for(let i=3;i<bmp.length;i+=4){solid+=bmp[i]>230;clear+=bmp[i]<3;}
    fs.writeFileSync(base+'-'+name+'.png',img.toPNG());
    log(name,img.getSize(),{clear,solid});
    assert(clear>2200&&solid>16000);
  };
  await wait(470);
  assert(!win.isVisible()&&win.isAlwaysOnTop());
  assert.equal(data?.expressions?.length,local?25:5);
  if(local)assert.ok(data.expressions.some(([key,label])=>key==='pleading'&&label==='眼巴巴'));
  assert.equal(await js("typeof require+','+typeof process+','+document.querySelectorAll('input').length+','+document.querySelectorAll('button').length"),local?'undefined,undefined,1,1':'undefined,undefined,1,0');
  const pref=wc.getLastWebPreferences();
  assert(pref.contextIsolation&&pref.sandbox&&!pref.nodeIntegration&&pref.webSecurity);
  if(local)assert.equal(await js("document.querySelector('button').id"),'open-chat');
  log('sandbox, 1 input, chat opener only on the Hazel target');
  await snap('live');await point(158,159,500);assert.equal(hits.at(-1),true);
  await point(3,4);assert.equal(hits.at(-1),false);
  await point(152,Math.min(411,win.getContentBounds().height-25));assert.equal(hits.at(-1),true);
  await point(-370,132);assert.equal(hits.at(-1),false);
  if(local){const a=await js("state.targetMouse.x");await point(600,132);
    const b=await js("state.targetMouse.x");log("aim",a,b);assert(a<-.4&&b>.4);}
  await cmd('tracking',false);
  if(local)assert.equal(await js("state.targetMouse.x"),0);
  await js("document.querySelector('#portrait').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");
  await wait(125);
  assert(menuItems?.length>6);
  const find=label=>menuItems.find(item=>item.label===label);
  assert.equal(find('眼镜').submenu[1].label,'银白下半框');
  if(local){
    const options=find('帽子').submenu;
    assert.deepEqual(options.map(item=>item.label),['不戴帽','夜蓝贝雷帽','浣熊贝雷帽']);
    assert.equal(await js('state.hat'),process.argv.includes('--fitting')?3:0);
    options[2].click();await wait(280);
    assert.equal(await js('state.hat'),3);
    await snap('raccoon');
    const cuts=find('发型').submenu;
    assert.deepEqual(cuts.map(item=>item.label),['原版短发','缎带长发','樱桃双马尾']);
    cuts[2].click();await wait(280);
    assert(await js("state.hairStyle==='twin'&&state.hat===3"));
    cuts[0].click();await wait(280);
    assert.equal(await js('state.hairStyle'),'bob');
    const clothes=find('服装').submenu;
    assert.deepEqual(clothes.map(item=>item.label),['原版制服','奶油白裙']);
    clothes[1].click();await wait(280);
    await js('petModel.draw(performance.now()+33);true');
    assert(await js("state.outfit==='cream'&&state.hat===3&&renderer.drawn.includes('cream-dress')"));
    await snap('cream-hat');
    clothes[0].click();await wait(180);
    assert.equal(await js('state.outfit'),'uniform');
    options[0].click();await wait(180);
    assert.equal(await js('state.hat'),0);
  }
  assert.equal(!!find('语音回复'),local);
  find('切换表情').submenu[1].click();
  find('眼镜').submenu[1].click();
  await wait(520);
  assert.equal(await js("state.eyewear"),1);
  await cmd('expression',local?'softsmile':'smile',720);
  await snap('glasses');
  assert.equal(await js("renderer.drawn.filter(k=>k.includes('silver')).length"),3);
  await cmd('glasses',0);await cmd('expression','neutral',620);
  await snap('neutral');
  await point(158,150);
  wc.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:158,y:150});
  await wait(110);
  wc.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:158,y:150});
  await wait(100);log('drag',dragged);
  assert.deepEqual(dragged,[true,false]);
  const setText=s=>js("document.querySelector('input').value="+JSON.stringify(s)+";document.querySelector('input').dispatchEvent(new Event('input'))");
  const submit=()=>js("document.querySelector('form').requestSubmit()");
  if(local){
    for(const [input,expected] of [['/笑','smile'],['／微笑','softsmile'],['/大笑','grin'],['/眨眼','wink'],['/恢复','neutral']]){
      await setText(input);await submit();await wait(110);
      assert.equal(await js('state.expr'),expected);assert.equal(count,0);
      if(expected==='smile'){
        await wait(510);await snap('smile');
        assert(await js('petModel.isSmiling()'));
      }
    }
    assert.equal(count,0);
    await setText('笑一个');await submit();await wait(355);
    assert.equal(await js('state.expr'),'half');
    assert.match(await js("document.querySelector('#message').textContent"),/心情不好/);
    await snap('refused');assert.equal(count,1);count=0;
    await cmd('expression','neutral',90);
    log('manual actions offline; chat refusal verified');
  }
  await setText('测试输入法');
  await js("document.querySelector('input').dispatchEvent(new CompositionEvent('compositionstart'))");await submit();
  await js("document.querySelector('input').dispatchEvent(new CompositionEvent('compositionend'));document.querySelector('form').requestSubmit()");
  await wait(110);assert.equal(count,0);
  await submit();await submit();await wait(540);
  assert.equal(count,1);
  const reply=await js("document.querySelector('#message').textContent");assert(reply.startsWith('下午好'));
  await snap('reply');
  await setText('offline');await submit();await wait(390);
  assert.equal(await js("document.querySelector('input').value"),'offline');
  assert.equal(count,2);
  await js("document.querySelector('#message').click()");
  assert.equal(await js("document.querySelector('input').value"),'offline');
  await js("document.querySelector('input').focus()");
  await setText('another');await submit();await setText('草稿');
  await wait(200);
  assert.equal(count,3);
  assert.equal(await js("document.querySelector('input').value"),'草稿');
  assert.equal(await js("document.querySelector('#composer').classList.contains('pending')"),true);
  await submit();await wait(90);assert.equal(count,3);
  assert.equal(await js("document.querySelector('#message').hidden"),false);
  await js("document.querySelector('#message').click()");
  assert.equal(await js("document.querySelector('input').value"),'草稿');
  log('IME, same field, retries, offline retained, draft while waiting');
  if(local){
    const open=menuItems.find(item=>item.label?.includes('打开控制台'));
    const track=menuItems.find(item=>item.label?.includes('关闭视线追踪'));
    assert(open&&track);
    track.click();await point(-370,132);
    assert.equal(await js('state.targetMouse.x'),0);
    const {BrowserWindow}=require('electron');
    await js("document.querySelector('#portrait').dispatchEvent(new MouseEvent('dblclick',{button:0,bubbles:true}))");
    let panel;
    for(let i=0;i<30;i++){
      await wait(90);
      panel=BrowserWindow.getAllWindows().find(w=>w!==win);
      if(panel&&!panel.webContents.isLoading()&&await panel.webContents.executeJavaScript("document.querySelectorAll('[data-expr]').length===25"))break;
    }
    assert(panel&&!panel.isVisible());
    const pc=code=>panel.webContents.executeJavaScript(code);
    const click=async selector=>{await pc('document.querySelector('+JSON.stringify(selector)+').click()');await wait(180);};
    const capture=async name=>{
      await wait(190);panel.webContents.invalidate();
      const shot=await panel.webContents.capturePage(undefined,{stayHidden:true});
      fs.writeFileSync(base+'-'+name+'.png',shot.toPNG());log('panel',name,shot.getSize());
    };
    assert.equal(await pc("document.querySelectorAll('[data-expr]').length"),25);
    assert.equal(await pc("document.querySelectorAll('[data-motion]').length"),10);
    const firstTab=process.argv.includes('--fitting')?'look':'face';
    assert.equal(await pc("document.querySelector('[data-tab].current').dataset.tab"),firstTab);
    if(firstTab==='look')await click('[data-tab=face]');
    await capture('panel');
    await click('#tracking');await point(600,132);assert(await js('state.targetMouse.x>.4'));
    await click('#tracking');await point(-370,132);assert.equal(await js('state.targetMouse.x'),0);
    await click('[data-expr=pleading]');
    assert.equal(await js('state.expr'),'pleading');
    await wait(390);
    // A hidden Electron window may go a full second between frames.
    await js('petModel.draw(performance.now());true');
    assert.ok(await js('state.p.ParamPleading>.999'));
    await snap('pleading');
    await click('[data-expr=smile]');
    assert.equal(await js('state.expr'),'smile');
    await click('[data-tab=motion]');
    assert.equal(count,3);
    for(const kind of ['sway','ma','encore','rest','full','twist','turn','pitch','fringe','sweep']){
      await click('[data-motion='+kind+']');
      log('clip',kind,await js('state.routine?.kind'),faults[0]||'ok');
      assert.equal(await js('state.routine?.kind'),kind);
      await js('petModel.draw(performance.now()+34);true');
      if(kind==='sway'){
        await capture('motion');
        await wait(890);await click('#pause');assert(await js('state.routine.paused'));
        await wait(950);await click('#pause');assert(!await js('state.routine.paused'));
      }
      if(faults.length)throw Error(kind+' '+faults[0]);
    }
    await click('#pause');assert(await js('state.routine.paused'));
    const tick=await js('state.routine.tick');
    await click('[data-tab=look]');
    const chooseHat=id=>click('[data-option=hat][data-value="'+id+'"]');
    const pieces={1:'hat-beret-bow',3:'hat-raccoon-face'};
    assert.equal(await pc('document.querySelectorAll("[data-option=hat]").length'),3);
    for(const kind of ['long','twin','bob']){
      await click('[data-value='+kind+']');
      assert.equal(await js('state.hairStyle'),kind);
      for(const id of [3,1,0]){
        await chooseHat(id);
        await js('petModel.draw(performance.now()+33);true');
        assert.equal(await js('state.hat'),id);
        const drawn=await js("renderer.drawn.filter(k=>k.startsWith('hat-'))");
        assert(id?drawn.includes(pieces[id]):!drawn.length,kind+' '+id);
        if(id===3&&kind==='bob')await capture('looks');
      }
      await js('petModel.draw(performance.now()+33);true');
      assert.equal(await js('state.targetMouse.x'),0);
      if(faults.length)throw Error(kind+' '+faults[0]);
    }
    await chooseHat(1);
    await click('[data-option=outfit][data-value=cream]');
    await js('petModel.draw(performance.now()+33);true');
    assert(await js("state.outfit==='cream'&&state.hat===1&&renderer.drawn.includes('cream-dress')&&!renderer.drawn.includes('torso_core')"));
    for(const height of [1000,1650]){
      await click('[data-option=view][data-value="'+height+'"]');
      await js('petModel.draw(performance.now()+33);true');
      assert.equal(await js('state.shotHeight'),height);
    }
    await capture('cream');
    await click('[data-option=outfit][data-value=uniform]');
    await js('petModel.draw(performance.now()+33);true');
    assert(await js("state.outfit==='uniform'&&state.shotHeight===730&&renderer.drawn.includes('torso_core')"));
    await click('[data-option=view][data-value="572"]');
    await click('[data-toggle=pin]');await click('[data-toggle=ears]');
    assert(await js('state.starPin&&state.catEars'));
    await chooseHat(3);assert(await js('state.starPin&&!state.catEars&&state.hat===3'));
    await click('[data-toggle=ears]');assert(await js('state.starPin&&state.catEars&&!state.hat'));
    assert.equal(await js('state.routine.tick'),tick,'wardrobe advanced paused clip');
    await click('[data-tab=motion]');
    await click('[data-action=stop]');assert(!await js('!!state.routine'));
    await js('petModel.draw(performance.now()+33);true');
    await click('[data-tab=window]');await capture('settings');
    const checkPin=value=>{
      assert.equal(win.isAlwaysOnTop(),value,'pet topmost');
      assert.equal(panel.isAlwaysOnTop(),value,'panel topmost');
    };
    checkPin(true);
    await click('[data-toggle=top]');checkPin(false);
    win.emit('restore');panel.emit('show');checkPin(false);
    await click('[data-toggle=top]');checkPin(true);
    win.setAlwaysOnTop(false);panel.setAlwaysOnTop(false);
    win.emit('restore');panel.emit('show');checkPin(true);
    log('topmost PASS: pet + panel, off/on and reapply');
    for(const quality of ['detail','eco','balanced']){
      await click('[data-value='+quality+']');
      await js('petModel.draw(performance.now()+33);true');
      if(faults.length)throw Error(quality+' '+faults[0]);
    }
    await click('[data-action=hide]');assert(panel.isDestroyed());
    assert.equal(await js('state.targetMouse.x'),0);
    log('panel PASS: 25 poses + 10 motions, refusal, pause/resume, 3 hairstyles, 3 quality levels, tracking on/off');
    // Use an in-process transport and a fictitious profile. Never contact a
    // developer's running 02 service during window regressions.
    const replies=[{id:1,user:'窗外下雨了吗？',reply:'还好，带把伞吧。',sent:1,received:2}];
    service.conversation=async(key,opts)=>{
      assert.equal(key,'page');
      return {ok:true,thread:'test',avatar:'',version:0,more:false,turns:replies.filter(r=>r.id>(opts.after||0))};
    };
    service.ask=async text=>{
      await wait(35);
      replies.push({id:2,user:text,reply:'好呀。',sent:3,received:4});
      return {ok:true,text:'好呀。',historyId:2,expr:'softsmile',timeline:[]};
    };
    let prevented=false;
    wc.emit('before-input-event',{preventDefault(){prevented=true;}},{type:'keyDown',key:'F4',alt:true});
    assert(!prevented,'Alt+F4 must remain a system shortcut');
    await js("document.querySelector('#open-chat').click();true");
    let room;
    for(let i=0;i<120&&!room;i++){
      await wait(75);
      const active=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/chat.html'));
      if(active&&!active.webContents.isLoading())room=active;
    }
    assert(room,'chat opens');
    const roomPrefs=room.webContents.getLastWebPreferences();
    assert(roomPrefs.contextIsolation&&roomPrefs.sandbox&&!roomPrefs.nodeIntegration&&roomPrefs.webSecurity);
    const talk=source=>room.webContents.executeJavaScript("(()=>{const root=document.querySelector('#hz-conversation').shadowRoot;"+source+"})()");
    for(let i=0;i<60&&!await talk("return !!root.querySelector('.bubble')");i++)await wait(90);
    assert.equal(await talk("return root.querySelector('.bubble').textContent"),replies[0].user);
    // Reread a saved reply without auto-voice, a chat request or a live
    // synthesizer. Use the existing short WAV only as a muted media fixture.
    const wav=fs.readFileSync(path.join(__dirname,'../voice/model/hazel_ref.wav'));
    const reads=[];
    service.readReply=async(text,signal)=>{
      reads.push({text,signal});
      return {audio:wav};
    };
    const pressVoice=()=>talk("root.querySelector('.reply-voice').click();return true");
    const untilVoice=async phase=>{
      for(let i=0;i<80;i++){
        if(await talk("return root.querySelector('.reply-voice').dataset.phase")===phase)return;
        await wait(65);
      }
      assert.fail('voice did not reach '+phase);
    };
    assert.equal(await talk("return root.querySelectorAll('.reply-voice').length"),1);
    assert.equal(await talk("return !!root.querySelector('.mine .reply-voice')"),false);
    await pressVoice();await untilVoice('playing');
    assert.equal(reads[0].text,replies[0].reply);
    assert(await js("amadeus.speaking&&!!amadeus.activeAudioEl&&!!amadeus.analyser"));
    await pressVoice();await untilVoice('idle');
    for(let i=0;i<40&&await js('!!amadeus.activeAudioEl');i++)await wait(50);
    assert(await js("!amadeus.speaking&&!amadeus.activeAudioEl"));
    assert(reads[0].signal.aborted);
    assert.equal(replies.length,1);
    const normalRead=service.readReply;
    service.readReply=async()=>({phase:'offline'});
    await pressVoice();await untilVoice('idle');
    assert.match(await talk("return root.querySelector('#voice-notice').textContent"),/03-Voice/);
    // Switching while a request is pending must cancel its signal. Returning
    // that first response late must not start it or interrupt the new audio.
    let finishLate, pendingSignal;
    service.readReply=(_text,signal)=>new Promise(resolve=>{
      pendingSignal=signal;finishLate=()=>resolve({audio:wav});
    });
    await pressVoice();await untilVoice('loading');
    for(let i=0;i<60&&!finishLate;i++)await wait(50);
    assert(finishLate);
    assert(await talk("return root.querySelector('#voice-notice').hidden"));
    await pressVoice();await untilVoice('idle');
    service.readReply=normalRead;
    await pressVoice();await untilVoice('playing');
    assert(pendingSignal.aborted);
    const active=await js("amadeus.activeAudioEl.src");
    finishLate();await wait(180);
    assert.equal(await js("amadeus.activeAudioEl.src"),active);
    await pressVoice();await untilVoice('idle');
    log('chat voice PASS: explicit play, lip sync, stop, offline notice and late response');
    assert.equal(await talk(`
      const img = root.querySelector('.mine img.jelly');
      return img.decode().then(() => img.src.endsWith('/lvdong.webp') && img.naturalWidth === 512);
    `),true);
    assert.equal(await talk(`
      const field = root.querySelector('textarea');
      field.value = '一起回去？';
      root.querySelector('#smile').click();
      root.querySelector('#emojis [title="流汗黄豆"]').click();
      return field.value;
    `),'一起回去？😅');
    await talk("root.querySelector('#send').click();return true");
    for(let i=0;i<60&&!await talk("return root.querySelectorAll('.turn').length===2");i++)await wait(90);
    assert.deepEqual(await talk("return [...root.querySelectorAll('.bubble')].map(el=>el.textContent)"),
      replies.flatMap(item=>[item.user,item.reply]));
    assert.equal(replies.length,2);
    assert.equal(replies[1].user,'一起回去？😅');
    await pressVoice();await untilVoice('playing');
    room.close();
    for(let i=0;i<40&&await js('!!amadeus.activeAudioEl');i++)await wait(50);
    assert(await js("!amadeus.activeAudioEl"));
    assert.equal(replies.length,2);
    log('chat PASS: sandbox, previous messages, animated Lvdong, sweat emoji, one live reply');
  }
  const old=win.getBounds();find('大小').submenu[2].click();await wait(250);
  const fresh=win.getBounds();log('scaled',fresh);assert(fresh.width>old.width);
  if(faults.length)throw Error(faults[0]);
  finish(0,'PASS');
}
require(path.join(target,'main.cjs'));
