'use strict';
const {app,BrowserWindow,Menu,Tray,globalShortcut,screen,ipcMain,session,protocol,dialog}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const service=require('./service.cjs');
const {MusicLibrary,extensions}=require('./music-library.cjs');
const library=new MusicLibrary();
protocol.registerSchemesAsPrivileged([{scheme:'hazel-song',privileges:{
  standard:true,secure:true,corsEnabled:true,stream:true,supportFetchAPI:true
}}]);
let song={id:'',phase:'idle',time:0,duration:0,curve:false};

const fitting=app.isPackaged===false&&process.argv.includes('--fitting');
const title=fitting?'灰泽满桌宠 · 试装':'灰泽满桌宠';
const {place,moveDrag}=require('./window-layout.cjs');
const testing=app.isPackaged===false&&process.argv.includes('--self-test');
const entry=pathToFileURL(path.join(__dirname,service.page)).href;
app.setName(title);
app.setAppUserModelId(fitting?'org.hzm.desktop.pet.fitting':'org.hzm.desktop.pet');
const profile=service.identity+(fitting?'-fitting':'')+(testing?'-test':'');
app.setPath('userData',path.join(app.getPath('appData'),profile));
const config=path.join(app.getPath('userData'),'layout.json');
app.enableSandbox();
let win=null,watch=null,anchor=null,expressions=[],lastPoint='',forceHit=false,first=true;
const settings={zoom:1,tracking:true,voice:false,top:true,glasses:0,showMood:true,clickThrough:false,
  singNext:true,singMic:true,singExpr:true,singVolume:.65,
  hair:'bob',outfit:'uniform',hat:fitting?3:0,ears:false,pin:false,shadow:true,blink:true,breath:true,
  view:572,sway:.36,physics:1,hairMotion:1,turn:25,loop:false,speed:1,quality:'balanced'};
const scales=[.8,1,1.2,1.45];
function validZoom(value){
  return Number.isFinite(value)&&value>=.6&&value<=2&&Math.round(value*100)/100===value;
}
function zoomStep(direction){
  if(anchor||![-1,0,1].includes(direction))return;
  const percent=Math.round(settings.zoom*100);
  const next=direction===0?1:Math.max(60,Math.min(200,percent+5*direction))/100;
  setSetting('zoom',next);
}
const hats=[[0,'不戴帽'],[1,'夜蓝贝雷帽'],[3,'浣熊贝雷帽']];
const hairstyles=[['bob','原版短发'],['long','缎带长发'],['twin','樱桃双马尾']];
const outfits=[['uniform','原版制服'],['cream','奶油白裙']];
const choices={hat:hats.map(([id])=>id),glasses:[0,1,2],view:[420,572,730,1000,1650],hair:hairstyles.map(([id])=>id),
  outfit:outfits.map(([id])=>id),
  turn:[15,20,25],speed:[.65,.85,1,1.25],quality:['eco','balanced','detail']};
const ranges={singVolume:[0,1],physics:[0,1.5],sway:[0,1],hairMotion:[0,1.5]};
const panelUrl=pathToFileURL(path.join(__dirname,'panel.html')).href;
const movements=[
  ['sway','娘摇'],['ma','前倾 Mua'],['encore','可爱连招'],['turn','左右转头'],['pitch','抬头低头'],
  ['rest','侧倾小憩'],['twist','转身'],['sweep','发梢回摆'],['fringe','刘海轻摆'],['full','综合展示']
];
let panel=null,status={fps:0,expr:'neutral',motion:'',busy:false,paused:false,notice:''};
function allowed(key,v){
  if(key==='zoom')return validZoom(v);
  if(!Object.hasOwn(settings,key))return false;
  if(Object.hasOwn(choices,key))return choices[key].includes(v);
  if(Object.hasOwn(ranges,key))return Number.isFinite(v)&&v>=ranges[key][0]&&v<=ranges[key][1];
  return typeof v==='boolean';
}
function syncPanel(){
  if(panel&&!panel.isDestroyed())panel.webContents.send('panel:state',{
    settings,status,expressions,movements,fitting,controls:{key:recoveryKey,tray:!!recoveryTray}
  });
}
// Electron 45 on Windows can leave a floating window without WS_EX_TOPMOST.
function applyPin(target){
  if(!target||target.isDestroyed())return;
  if(settings.top&&process.platform==='win32')target.setAlwaysOnTop(true,'pop-up-menu');
  else target.setAlwaysOnTop(settings.top);
}
function bindPin(target){
  const refresh=()=>{if(settings.top)applyPin(target);};
  target.on('show',refresh);
  target.on('restore',refresh);
  refresh();
}
// Only the avatar is transparent to clicks. Keep other windows interactive.
let recoveryTray=null,recoveryKey=false;
const restoreKey='Control+Alt+P';
function stopRecovery(){
  if(recoveryKey){globalShortcut.unregister(restoreKey);recoveryKey=false;}
  if(recoveryTray){recoveryTray.destroy();recoveryTray=null;}
}
function startRecovery(){
  const restore=()=>setSetting('clickThrough',false);
  try{recoveryKey=globalShortcut.register(restoreKey,restore);}catch(_){recoveryKey=false;}
  try{
    recoveryTray=new Tray(service.icon);
    recoveryTray.setToolTip(title+' · 单击恢复鼠标操作'+(recoveryKey?' (Ctrl+Alt+P)':''));
    recoveryTray.on('click',restore);
    recoveryTray.setContextMenu(Menu.buildFromTemplate([
      {label:'恢复鼠标操作',click:restore},
      {label:'打开控制台',click:()=>togglePanel()},
      {type:'separator'},{label:'退出'+title,click:()=>app.quit()}
    ]));
  }catch(_){
    if(recoveryTray){recoveryTray.destroy();recoveryTray=null;}
  }
  // Reopening the app also restores input, even if a shortcut is occupied.
}
function changeClickThrough(enabled){
  if(enabled)startRecovery();else stopRecovery();
  anchor=null;hit=false;lastPoint='';
  if(enabled&&win.isFocused())win.blur();
  command('clickThrough',enabled);
  if(enabled)command('passHint',recoveryKey?'Ctrl+Alt+P 恢复':recoveryTray?'点托盘樱桃恢复':'再开桌宠恢复');
  applyHit();
  point();
}

// A response to a slow background read must not replace a newer chat result.
const moodEnabled=!testing||process.argv.includes('--test-mood');
let moodWatch=null,moodRevision=0,moodPending=false;
async function refreshMood(){
  if(!settings.showMood||moodPending||!moodEnabled||!service.readMood)return;
  moodPending=true;
  const version=moodRevision;
  let value=null;
  try{value=await service.readMood();}catch(_){}
  finally{moodPending=false;}
  if(settings.showMood&&version===moodRevision)command('mood',value);
}
function watchMood(){
  clearInterval(moodWatch);moodWatch=null;
  command('showMood',settings.showMood);
  if(!settings.showMood||!moodEnabled||!service.readMood)return;
  void refreshMood();
  moodWatch=setInterval(refreshMood,30000);
  moodWatch.unref();
}

function setSetting(key,v){
  if(!allowed(key,v)||settings[key]===v)return;
  if(key==='view'&&v>=1000&&settings.outfit!=='cream')return;
  if(key==='zoom')resize(v);
  else{
    if(key==='ears'&&v)settings.hat=0;
    if(key==='hat'&&v)settings.ears=false;
    if(key==='outfit'&&v==='uniform'&&settings.view>=1000)settings.view=730;
    settings[key]=v;
    if(key==='clickThrough')changeClickThrough(v);
    else if(key==='showMood')watchMood();
    else if(key==='top'){
      applyPin(win);
      applyPin(panel);
      applyPin(conversation);
    }else if(['tracking','voice','glasses'].includes(key))command(key,v);
    else command('configure',settings);
    saveLayout();
  }
  syncPanel();
}
function home(){
  resizeOrigin=null;win.setBounds(place(screen.getPrimaryDisplay(),settings.zoom));saveLayout();lastPoint='';
}
const conversationUrl=pathToFileURL(path.join(__dirname,'chat.html')).href;
let conversation=null;
function fromConversation(e){
  return !!conversation&&!conversation.isDestroyed()&&e.sender===conversation.webContents&&
    e.senderFrame===conversation.webContents.mainFrame&&e.senderFrame.url===conversationUrl;
}
function openConversation(){
  if(conversation&&!conversation.isDestroyed()){
    if(conversation.isMinimized())conversation.restore();
    conversation.show();conversation.focus();
    conversation.webContents.send('conversation:refresh');
    return;
  }
  const b=win.getBounds(),area=screen.getDisplayMatching(b).workArea;
  const width=Math.min(458,area.width),height=Math.min(696,area.height);
  const left=b.x-area.x>=width+10?b.x-width-10:b.x+b.width+10;
  const x=Math.max(area.x,Math.min(left,area.x+area.width-width));
  const y=Math.max(area.y,Math.min(b.y+b.height-height,area.y+area.height-height));
  const room=conversation=new BrowserWindow({
    width,height,x,y,minWidth:Math.min(width,334),minHeight:Math.min(height,416),show:false,
    title:'灰泽满 · 聊天',frame:false,icon:service.icon,backgroundColor:'#ededed',fullscreenable:false,
    alwaysOnTop:settings.top,webPreferences:{preload:path.join(__dirname,'chat-preload.cjs'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,devTools:testing,spellcheck:false}
  });
  bindPin(room);
  room.setMenu(null);
  room.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  room.webContents.on('will-navigate',e=>e.preventDefault());
  room.webContents.on('will-attach-webview',e=>e.preventDefault());
  room.once('ready-to-show',()=>{if(!testing&&conversation===room){room.show();room.focus();}});
  room.on('closed',()=>{if(conversation===room)conversation=null;});
  room.loadURL(conversationUrl).catch(()=>{if(!room.isDestroyed())room.close();});
}
function conversationControls(){
  ipcMain.on('pet:conversation',e=>{if(valid(e)&&!settings.clickThrough)openConversation();});
  ipcMain.on('conversation:window',(e,action)=>{
    if(!fromConversation(e))return;
    if(action==='minimize')conversation.minimize();
    if(action==='maximize')conversation.isMaximized()?conversation.unmaximize():conversation.maximize();
    if(action==='close')conversation.close();
  });
  for(const key of ['page','profile']){
    ipcMain.handle('conversation:'+key,async(e,data)=>{
      if(!fromConversation(e)||!data||typeof data!=='object'||Array.isArray(data))return {ok:false};
      try{
        if(JSON.stringify(data).length>160000)return {ok:false};
        return await service.conversation(key,data);
      }catch(_){return {ok:false};}
    });
  }
}

function togglePanel(page){
  if(panel&&!panel.isDestroyed()){
    if(page==='sing'){
      if(!testing){panel.restore();panel.show();panel.focus();}
      panel.webContents.send('panel:sing');
    }else if(panel.isMinimized()){panel.restore();panel.focus();}
    else if(!panel.isFocused()){panel.show();panel.focus();}
    else panel.close();
    return;
  }
  const b=win.getBounds(),area=screen.getDisplayMatching(b).workArea;
  const width=Math.min(424,area.width),height=Math.min(708,area.height-8);
  const x=b.x-area.x>=width+8?b.x-width-8:Math.min(b.x+b.width+8,area.x+area.width-width);
  const y=Math.max(area.y,Math.min(b.y+b.height-height,area.y+area.height-height));
  const p=panel=new BrowserWindow({width,height,x,y,minWidth:380,minHeight:460,show:false,
    title:'灰泽满桌宠 · 控制台',icon:service.icon,backgroundColor:'#f4f6f5',autoHideMenuBar:true,
    alwaysOnTop:settings.top,webPreferences:{preload:path.join(__dirname,'panel-preload.cjs'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:testing,spellcheck:false}});
  bindPin(p);
  p.setMenu(null);
  p.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  p.webContents.on('will-navigate',event=>event.preventDefault());
  p.webContents.on('did-finish-load',()=>{
    if(panel!==p)return;
    syncPanel();command('report',true);
    p.webContents.send('panel:song',song);
    if(page==='sing')p.webContents.send('panel:sing');
    if(!testing)p.show();
  });
  p.on('closed',()=>{if(panel===p){panel=null;command('report',false);}});
  p.loadURL(panelUrl).catch(()=>{if(!p.isDestroyed())p.close();});
}
function attachControls(){
  const fromPanel=e=>panel&&!panel.isDestroyed()&&e.sender===panel.webContents&&
    e.senderFrame===panel.webContents.mainFrame&&e.senderFrame.url===panelUrl;
  let picking=false;
  ipcMain.handle('music:catalog',async(e,action)=>{
    if(!fromPanel(e)||!['list','refresh','import'].includes(action))return null;
    if(action==='import'){
      if(picking)return null;
      picking=true;
      try{
        const owner=panel;
        const result=await dialog.showOpenDialog(owner,{
          title:'导入本地歌曲',properties:['openFile','multiSelections','dontAddToRecent'],
          filters:[{name:'音频文件',extensions}]
        });
        if(owner!==panel||owner.isDestroyed()||result.canceled||!result.filePaths.length)return null;
        return await library.add(result.filePaths);
      }finally{picking=false;}
    }
    const list=await library.load(action==='refresh');
    if(song.id&&!library.tracks.has(song.id))command('song',{op:'reset'});
    return list;
  });
  ipcMain.handle('music:track',(e,id,move)=>{
    if(!valid(e)||typeof id!=='string'||id.length>36)return null;
    return library.resolve(id,move);
  });
  ipcMain.on('music:state',(e,data)=>{
    if(!valid(e)||!data||!['idle','loading','playing','paused','error'].includes(data.phase))return;
    const seconds=n=>Number.isFinite(n)&&n>=0?n:0;
    song={id:library.tracks.has(data.id)?data.id:'',phase:data.phase,curve:!!data.curve,
      time:seconds(data.time),duration:seconds(data.duration)};
    if(panel&&!panel.isDestroyed())panel.webContents.send('panel:song',song);
  });
  ipcMain.on('panel:action',(e,action,value)=>{
    if(!fromPanel(e)||!win||win.isDestroyed())return;
    switch(action){
      case 'set':if(Array.isArray(value))setSetting(value[0],value[1]);break;
      case 'home':home();break;
      case 'song-group':library.select(value);break;
      case 'song':{
        const op=value?.op;
        if(['toggle','next','prev','stop'].includes(op))command('song',{op});
        else if(op==='play'&&library.tracks.has(value.id))command('song',{op,id:value.id});
        else if(op==='seek'&&Number.isFinite(value.fraction)&&value.fraction>=0&&value.fraction<=1)
          command('song',{op,fraction:value.fraction});
        break;
      }
      case 'expression':if(expressions.some(([key])=>key===value))command('expression',value);break;
      case 'motion':{
        const match=movements.find(([id])=>id===value);
        if(match)command('motion',match[0]);
        break;
      }
      case 'stop':case 'pause':command(action);break;
      case 'hide':panel.close();break;
      case 'chat':openConversation();break;
      case 'quit':app.quit();break;
    }
  });
  ipcMain.on('pet:panel',(e,page)=>{if(valid(e))togglePanel(page==='sing'?'sing':undefined);});
  ipcMain.on('pet:status',(e,data)=>{
    if(!valid(e)||!panel||!data)return;
    status={fps:Math.max(0,Math.min(240,Math.round(+data.fps||0))),busy:!!data.busy,paused:!!data.paused,
      expr:String(data.expr||'').slice(0,26),motion:String(data.motion||'').slice(0,18),
      notice:String(data.notice||'').slice(0,100)};
    syncPanel();
  });
  win.webContents.on('before-input-event',(event,k)=>{
    if(k.type!=='keyDown'||k.isAutoRepeat)return;
    if(k.key==='F4'&&!k.alt&&!k.control&&!k.meta&&!k.shift){
      event.preventDefault();openConversation();
    }
    if(k.key==='F2'){event.preventDefault();togglePanel();}
    if(k.key==='F3'){event.preventDefault();setSetting('tracking',!settings.tracking);}
  });
}
if(!testing&&!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',(_,argv)=>{
    if(!win||win.isDestroyed())return;
    if(settings.clickThrough)setSetting('clickThrough',false);
    if(testing)return;
    if(win.isMinimized())win.restore();
    win.show();applyPin(win);win.focus();
    if(argv.includes('--chat'))openConversation();
    else if(argv.includes('--sing'))togglePanel('sing');
    else if(argv.includes('--controls'))togglePanel();else command('focus');
  });
  app.whenReady().then(start).catch(()=>app.exit(1));
}
function initialBounds(){
  const primary=screen.getPrimaryDisplay();
  if(testing)return place(primary,settings.zoom);
  try{
    const saved=JSON.parse(fs.readFileSync(config,'utf8'));
    if(saved.hat===2)saved.hat=0;
    for(const key of Object.keys(settings))if(key!=='clickThrough'&&allowed(key,saved[key]))settings[key]=saved[key];
    if(settings.hat)settings.ears=false;
    if(settings.outfit!=='cream'&&settings.view>=1000)settings.view=730;
    if(Number.isSafeInteger(saved.x)&&Number.isSafeInteger(saved.y)){
      const point={x:saved.x,y:saved.y};
      return place(screen.getDisplayNearestPoint(point),settings.zoom,point.x,point.y);
    }
  }catch(_){}
  return place(primary,settings.zoom);
}
function saveLayout(){
  if(testing||!win||win.isDestroyed())return;
  const {x,y}=win.getBounds();
  try{fs.writeFileSync(config,JSON.stringify({...settings,clickThrough:false,x,y}));}catch(_){}
}
// Keep one bottom-centre reference for a sequence of zoom steps so
// fractional rounding cannot make the window walk across the desktop.
let resizeOrigin=null;
function resize(zoom){
  if(!win||win.isDestroyed())return;
  const old=win.getBounds();
  const display=screen.getDisplayMatching(old);
  if(!resizeOrigin||display.id!==resizeOrigin.display){
    resizeOrigin={cx:old.x+old.width/2,bottom:old.y+old.height,display:display.id};
  }
  settings.zoom=zoom;
  const fresh=place(display,zoom);
  win.setBounds(place(display,zoom,resizeOrigin.cx-fresh.width/2,resizeOrigin.bottom-fresh.height));
  saveLayout();lastPoint='';
}
function command(action,value){
  if(win&&!win.isDestroyed())win.webContents.send('pet:command',{action,value});
}
function menu(){
  if(!win||win.isDestroyed())return;
  const option=(label,key)=>({label,type:'checkbox',checked:settings[key],click:item=>setSetting(key,item.checked)});
  const faces=expressions.map(([key,label])=>({label,click:()=>command('expression',key)}));
  const glasses=['摘下眼镜','银白下半框','全黑大框墨镜'].map((label,k)=>({
    label,type:'radio',checked:settings.glasses===k,
    click:()=>setSetting('glasses',k)
  }));
  const items=[
    {label:'聊天记录 · F4',click:openConversation},
    {label:'唱歌',click:()=>togglePanel('sing')},
    ...(['playing','paused','loading'].includes(song.phase)?[
      {label:song.phase==='paused'?'继续演唱':'暂停演唱',enabled:song.phase!=='loading',click:()=>command('song',{op:'toggle'})},
      {label:'下一首',click:()=>command('song',{op:'next'})},
      {label:'停止演唱',click:()=>command('song',{op:'stop'})}
    ]:[]),
    {label:'打开控制台 · F2',click:()=>togglePanel()},
    {label:settings.tracking?'关闭视线追踪 · F3':'开启视线追踪 · F3',click:()=>setSetting('tracking',!settings.tracking)},
    {type:'separator'},
    {label:'切换表情',enabled:faces.length>0,submenu:faces.slice(0,10)},
    ...(faces.length>10?[{label:'更多表情',submenu:faces.slice(10)}]:[]),
    {label:'眼镜',submenu:glasses},
    {label:'发型',submenu:hairstyles.map(([k,label])=>({
      label,type:'radio',checked:settings.hair===k,click:()=>setSetting('hair',k)
    }))},
    {label:'帽子',submenu:hats.map(([k,label])=>({
      label,type:'radio',checked:settings.hat===k,click:()=>setSetting('hat',k)
    }))},
    {label:'服装',submenu:outfits.map(([k,label])=>({
      label,type:'radio',checked:settings.outfit===k,click:()=>setSetting('outfit',k)
    }))},
    ...(service.hasVoice?[option('语音回复','voice')]:[]),
    {label:'停止朗读',visible:service.hasVoice&&settings.voice,click:()=>command('stop')},
    {type:'separator'},option('保持置顶','top'),option('显示心情值','showMood'),
    option('点击穿透','clickThrough'),
    {label:'大小',submenu:[...scales.map(value=>({label:Math.round(value*100)+'%',type:'radio',
      checked:settings.zoom===value,click:()=>setSetting('zoom',value)})),
      {type:'separator'},
      {label:'放大 5%  ·  Ctrl + 滚轮上',enabled:settings.zoom<2,click:()=>zoomStep(1)},
      {label:'缩小 5%  ·  Ctrl + 滚轮下',enabled:settings.zoom>.6,click:()=>zoomStep(-1)},
      {label:'恢复 100%  ·  Ctrl + 0',click:()=>zoomStep(0)}
    ]},
    {label:'回到屏幕右下角',click:home},
    {type:'separator'},{label:'退出'+title,click:()=>app.quit()}
  ];
  forceHit=true;applyHit();
  Menu.buildFromTemplate(items).popup({window:win,callback:()=>{forceHit=false;lastPoint='';applyHit();}});
}
let hit=false;
function applyHit(){
  if(!win||win.isDestroyed())return;
  if(settings.clickThrough)win.setIgnoreMouseEvents(true);
  else if(hit||anchor||forceHit)win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true,{forward:true});
}
function point(){
  if(!win||win.isDestroyed()||win.isMinimized())return;
  const p=screen.getCursorScreenPoint();
  if(anchor){
    moveDrag(win,anchor,p,screen.getDisplayNearestPoint(p),settings.zoom);
  }
  const b=win.getContentBounds();
  const x=p.x-b.x,y=p.y-b.y;
  const key=x+','+y;
  if(lastPoint!==key){win.webContents.send('pet:point',{x,y});lastPoint=key;}
}
function valid(e){
  return !!win&&!win.isDestroyed()&&e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame&&e.senderFrame.url===entry;
}
function ipc(){
  ipcMain.on('pet:ready',(event,opts)=>{
    if(!valid(event)||!Array.isArray(opts?.expressions))return;
    expressions=opts.expressions.filter(pair=>Array.isArray(pair)&&pair.length===2&&
      pair.every(v=>typeof v==='string'&&v.length<=26)).slice(0,32);
    command('configure',settings);command('glasses',settings.glasses);command('tracking',settings.tracking);
    if(service.hasVoice)command('voice',settings.voice);
    watchMood();command('clickThrough',settings.clickThrough);
    if(process.argv.includes('--check-render'))command('check-render');
    if(panel){syncPanel();command('report',true);}
    if(!testing&&first){
      win.showInactive();
      if(process.argv.includes('--sing'))togglePanel('sing');
      else if(process.argv.includes('--controls'))togglePanel();
      if(process.argv.includes('--chat'))openConversation();
    }
    first=false;lastPoint='';if(!testing)point();
  });
  if(!testing&&process.argv.includes('--check-render')){
    ipcMain.once('pet:metrics',(event,stats)=>{
      if(!valid(event)||!Number.isFinite(stats?.fps))return;
      const out={fps:stats.fps,p95:stats.p95,backend:stats.backend,smiling:!!stats.smiling,
        visible:!!stats.visible,at:new Date().toISOString()};
      fs.writeFileSync(path.join(app.getPath('userData'),'performance.json'),JSON.stringify(out));
    });
  }
  ipcMain.on('pet:hit',(e,enabled)=>{if(valid(e)&&!settings.clickThrough){hit=enabled===true;applyHit();}});
  ipcMain.on('pet:drag',(e,dragging)=>{
    if(!valid(e)||settings.clickThrough)return;
    if(dragging&&!anchor){
      const {x,y}=screen.getCursorScreenPoint(),[left,top]=win.getPosition();
      resizeOrigin=null;
      anchor={x,y,left,top,last:{...win.getBounds()},display:screen.getDisplayNearestPoint({x,y}).id};
    }else if(!dragging&&anchor){
      point();
      anchor=null;saveLayout();
    }
    applyHit();
  });
  ipcMain.on('pet:zoom',(e,direction)=>{if(valid(e)&&!settings.clickThrough)zoomStep(direction);});
  win.webContents.on('before-input-event',(e,key)=>{
    if(!settings.clickThrough&&key.type==='keyDown'&&key.control&&!key.alt&&['0','+','=','-'].includes(key.key)){
      e.preventDefault();
      zoomStep(key.key==='0'?0:key.key==='-'?-1:1);
    }
  });
  ipcMain.on('pet:menu',e=>{if(valid(e)&&!settings.clickThrough)menu();});
  let busy=false;
  ipcMain.handle('pet:chat',async(e,input)=>{
    const room=fromConversation(e);
    if((!room&&(!valid(e)||settings.clickThrough))||typeof input!=='string'||!input.trim()||input.length>400)return {ok:false};
    if(busy)return {ok:false,error:'上一条消息还在等回复'};
    if(room&&/^[\/／]/.test(input.trim())){
      command('shortcut',input.trim());
      return {ok:true,command:true,text:'已交给桌宠'};
    }
    busy=true;
    try{
      const result=await service.ask(input.trim());
      if(result.ok){
        moodRevision++;
        if(settings.showMood){
          if(result.mood)command('mood',result.mood);
          else void refreshMood();
        }
        if(room)command('conversation-reply',result);
        else if(conversation&&!conversation.isDestroyed())conversation.webContents.send('conversation:refresh');
      }
      return result;
    }
    catch(_){return {ok:false,error:'请先运行 02-Chat.cmd，检查 8767 连接后重试'};}
    finally{busy=false;}
  });
  ipcMain.handle('pet:voice',async(e,body)=>{
    if(!valid(e)||!settings.voice||!service.hasVoice||typeof body?.text!=='string'||body.text.length>2000)return null;
    try{return await service.voice(body.text,body.emotion);}catch(_){return null;}
  });
}

function start(){
  protocol.handle('hazel-song',request=>library.serve(request));
  session.defaultSession.setPermissionRequestHandler((_,__,answer)=>answer(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  const bounds=initialBounds();
  win=new BrowserWindow({
    ...bounds,title,show:false,transparent:true,backgroundColor:'#00000000',
    icon:service.icon,
    frame:false,resizable:false,maximizable:false,fullscreenable:false,hasShadow:false,
    alwaysOnTop:settings.top,autoHideMenuBar:true,skipTaskbar:false,
    webPreferences:{
      preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,
      sandbox:true,webSecurity:true,allowRunningInsecureContent:false,
      backgroundThrottling:false,devTools:testing,spellcheck:false
    }
  });
  bindPin(win);
  // Initial BrowserWindow creation may round the frame twice on Windows.
  if(process.platform==='win32')win.setBounds(bounds,false);
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  win.on('close',saveLayout);
  win.on('closed',()=>{clearInterval(watch);win=null;if(panel)panel.close();if(conversation)conversation.close();app.quit();});
  win.webContents.on('render-process-gone',()=>{if(!app.isQuitting)app.quit();});
  screen.on('display-removed',()=>resize(settings.zoom));
  screen.on('display-metrics-changed',()=>resize(settings.zoom));
  ipc();attachControls();conversationControls();
  if(!testing){
    watch=setInterval(point,1000/40);
    win.on('minimize',()=>{clearInterval(watch);anchor=null;});
    win.on('restore',()=>{clearInterval(watch);lastPoint='';watch=setInterval(point,1000/40);});
  }
  win.loadURL(entry).catch(()=>app.quit());
}
app.on('before-quit',()=>{app.isQuitting=true;clearInterval(watch);clearInterval(moodWatch);stopRecovery();service.close();});
