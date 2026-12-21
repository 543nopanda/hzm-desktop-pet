'use strict';
const {app,BrowserWindow,Menu,screen,ipcMain,session}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const service=require('./service.cjs');

const title='灰泽满桌宠', baseWidth=316, baseHeight=442;
const testing=app.isPackaged===false&&process.argv.includes('--self-test');
const entry=pathToFileURL(path.join(__dirname,service.page)).href;
app.setName(title);
app.setAppUserModelId('org.hzm.desktop.pet');
app.setPath('userData',path.join(app.getPath('appData'),service.identity+(testing?'-test':'')));
const config=path.join(app.getPath('userData'),'layout.json');
app.enableSandbox();
let win=null,watch=null,anchor=null,expressions=[],lastPoint='',forceHit=false,first=true;
const settings={zoom:1,tracking:true,voice:false,top:true,glasses:0,
  hair:'bob',ears:false,pin:false,shadow:true,blink:true,breath:true,
  view:572,sway:.36,physics:1,hairMotion:1,turn:25,loop:false,speed:1,quality:'balanced'};
const scales=[.8,1,1.2,1.45];
const choices={zoom:scales,glasses:[0,1,2],view:[420,572,730],hair:['bob','long','twin'],
  turn:[15,20,25],speed:[.65,.85,1,1.25],quality:['eco','balanced','detail']};
const ranges={physics:[0,1.5],sway:[0,1],hairMotion:[0,1.5]};
const panelUrl=pathToFileURL(path.join(__dirname,'panel.html')).href;
const movements=[
  ['sway','娘摇'],['ma','前倾 Mua'],['encore','可爱连招'],['turn','左右转头'],['pitch','抬头低头'],
  ['rest','侧倾小憩'],['twist','转身'],['sweep','发梢回摆'],['fringe','刘海轻摆'],['full','综合展示']
];
let panel=null,status={fps:0,expr:'neutral',motion:'',busy:false,paused:false,notice:''};
function allowed(key,v){
  if(!Object.hasOwn(settings,key))return false;
  if(Object.hasOwn(choices,key))return choices[key].includes(v);
  if(Object.hasOwn(ranges,key))return Number.isFinite(v)&&v>=ranges[key][0]&&v<=ranges[key][1];
  return typeof v==='boolean';
}
function syncPanel(){
  if(panel&&!panel.isDestroyed())panel.webContents.send('panel:state',{settings,status,expressions,movements});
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
function setSetting(key,v){
  if(!allowed(key,v)||settings[key]===v)return;
  if(key==='zoom')resize(v);
  else{
    settings[key]=v;
    if(key==='top'){
      applyPin(win);
      applyPin(panel);
    }else if(['tracking','voice','glasses'].includes(key))command(key,v);
    else command('configure',settings);
    saveLayout();
  }
  syncPanel();
}
function home(){
  win.setBounds(place(screen.getPrimaryDisplay().workArea));saveLayout();lastPoint='';
}
function togglePanel(){
  if(panel&&!panel.isDestroyed()){
    if(panel.isMinimized()){panel.restore();panel.focus();}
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
    if(!testing)p.show();
  });
  p.on('closed',()=>{if(panel===p){panel=null;command('report',false);}});
  p.loadURL(panelUrl).catch(()=>{if(!p.isDestroyed())p.close();});
}
function attachControls(){
  const fromPanel=e=>panel&&!panel.isDestroyed()&&e.sender===panel.webContents&&
    e.senderFrame===panel.webContents.mainFrame&&e.senderFrame.url===panelUrl;
  ipcMain.on('panel:action',(e,action,value)=>{
    if(!fromPanel(e)||!win||win.isDestroyed())return;
    switch(action){
      case 'set':if(Array.isArray(value))setSetting(value[0],value[1]);break;
      case 'home':home();break;
      case 'expression':if(expressions.some(([key])=>key===value))command('expression',value);break;
      case 'motion':{
        const match=movements.find(([id])=>id===value);
        if(match)command('motion',match[0]);
        break;
      }
      case 'stop':case 'pause':command(action);break;
      case 'hide':panel.close();break;
      case 'chat':win.show();win.focus();command('focus');break;
      case 'quit':app.quit();break;
    }
  });
  ipcMain.on('pet:panel',e=>{if(valid(e))togglePanel();});
  ipcMain.on('pet:status',(e,data)=>{
    if(!valid(e)||!panel||!data)return;
    status={fps:Math.max(0,Math.min(240,Math.round(+data.fps||0))),busy:!!data.busy,paused:!!data.paused,
      expr:String(data.expr||'').slice(0,26),motion:String(data.motion||'').slice(0,18),
      notice:String(data.notice||'').slice(0,100)};
    syncPanel();
  });
  win.webContents.on('before-input-event',(event,k)=>{
    if(k.type!=='keyDown'||k.isAutoRepeat)return;
    if(k.key==='F2'){event.preventDefault();togglePanel();}
    if(k.key==='F3'){event.preventDefault();setSetting('tracking',!settings.tracking);}
  });
}
if(!testing&&!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',(_,argv)=>{
    if(!win||win.isDestroyed())return;
    if(win.isMinimized())win.restore();
    win.show();applyPin(win);win.focus();
    if(argv.includes('--controls'))togglePanel();else command('focus');
  });
  app.whenReady().then(start).catch(()=>app.exit(1));
}
function place(zone,left,top){
  const fit=Math.min(settings.zoom,(zone.width-12)/baseWidth,(zone.height-12)/baseHeight);
  const width=Math.max(1,Math.round(baseWidth*fit)),height=Math.max(1,Math.round(baseHeight*fit));
  const x=Math.max(zone.x,Math.min(left??zone.x+zone.width-width-24,zone.x+zone.width-width));
  const y=Math.max(zone.y,Math.min(top??zone.y+zone.height-height-14,zone.y+zone.height-height));
  return {x:Math.round(x),y:Math.round(y),width,height};
}
function initialBounds(){
  const primary=screen.getPrimaryDisplay().workArea;
  if(testing)return place(primary);
  try{
    const saved=JSON.parse(fs.readFileSync(config,'utf8'));
    for(const key of Object.keys(settings))if(allowed(key,saved[key]))settings[key]=saved[key];
    if(Number.isSafeInteger(saved.x)&&Number.isSafeInteger(saved.y)){
      const point={x:saved.x,y:saved.y};
      return place(screen.getDisplayNearestPoint(point).workArea,point.x,point.y);
    }
  }catch(_){}
  return place(primary);
}
function saveLayout(){
  if(testing||!win||win.isDestroyed())return;
  const {x,y}=win.getBounds();
  try{fs.writeFileSync(config,JSON.stringify({...settings,x,y}));}catch(_){}
}
function resize(zoom){
  if(!win||win.isDestroyed())return;
  const old=win.getBounds();
  const area=screen.getDisplayMatching(old).workArea;
  settings.zoom=zoom;
  const fresh=place(area);
  win.setBounds(place(area,old.x+(old.width-fresh.width)/2,old.y+old.height-fresh.height));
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
    {label:'打开控制台 · F2',click:togglePanel},
    {label:settings.tracking?'关闭视线追踪 · F3':'开启视线追踪 · F3',click:()=>setSetting('tracking',!settings.tracking)},
    {type:'separator'},
    {label:'切换表情',enabled:faces.length>0,submenu:faces.slice(0,10)},
    ...(faces.length>10?[{label:'更多表情',submenu:faces.slice(10)}]:[]),
    {label:'眼镜',submenu:glasses},
    ...(service.hasVoice?[option('语音回复','voice')]:[]),
    {label:'停止朗读',visible:service.hasVoice&&settings.voice,click:()=>command('stop')},
    {type:'separator'},option('保持置顶','top'),
    {label:'大小',submenu:scales.map(value=>({label:Math.round(value*100)+'%',type:'radio',
      checked:settings.zoom===value,click:()=>setSetting('zoom',value)}))},
    {label:'回到屏幕右下角',click:home},
    {type:'separator'},{label:'退出'+title,click:()=>app.quit()}
  ];
  forceHit=true;win.setIgnoreMouseEvents(false);
  Menu.buildFromTemplate(items).popup({window:win,callback:()=>{forceHit=false;lastPoint='';applyHit();}});
}
let hit=false;
function applyHit(){
  if(!win||win.isDestroyed())return;
  if(hit||anchor||forceHit)win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true,{forward:true});
}
function point(){
  if(!win||win.isDestroyed()||win.isMinimized())return;
  const p=screen.getCursorScreenPoint();
  if(anchor){
    const x=anchor.left+p.x-anchor.x,y=anchor.top+p.y-anchor.y;
    const at=place(screen.getDisplayNearestPoint(p).workArea,x,y);
    win.setPosition(at.x,at.y,false);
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
    if(process.argv.includes('--check-render'))command('check-render');
    if(panel){syncPanel();command('report',true);}
    if(!testing&&first){
      win.showInactive();
      if(process.argv.includes('--controls'))togglePanel();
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
  ipcMain.on('pet:hit',(e,enabled)=>{if(valid(e)){hit=enabled===true;applyHit();}});
  ipcMain.on('pet:drag',(e,dragging)=>{
    if(!valid(e))return;
    const {x,y}=screen.getCursorScreenPoint(),[left,top]=win.getPosition();
    anchor=dragging?{x,y,left,top}:null;
    if(!anchor)saveLayout();
    applyHit();
  });
  ipcMain.on('pet:menu',e=>{if(valid(e))menu();});
  let busy=false;
  ipcMain.handle('pet:chat',async(e,input)=>{
    if(!valid(e)||busy||typeof input!=='string'||!input.trim()||input.length>400)return {ok:false};
    busy=true;
    try{return await service.ask(input.trim());}
    catch(_){return {ok:false,error:'请先运行 02-Chat.cmd，检查 8767 连接后重试'};}
    finally{busy=false;}
  });
  ipcMain.handle('pet:voice',async(e,body)=>{
    if(!valid(e)||!settings.voice||!service.hasVoice||typeof body?.text!=='string'||body.text.length>2000)return null;
    try{return await service.voice(body.text,body.emotion);}catch(_){return null;}
  });
}

function start(){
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
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  win.on('close',saveLayout);
  win.on('closed',()=>{clearInterval(watch);win=null;if(panel)panel.close();app.quit();});
  win.webContents.on('render-process-gone',()=>{if(!app.isQuitting)app.quit();});
  screen.on('display-removed',()=>resize(settings.zoom));
  screen.on('display-metrics-changed',()=>resize(settings.zoom));
  ipc();attachControls();
  if(!testing){
    watch=setInterval(point,1000/40);
    win.on('minimize',()=>{clearInterval(watch);anchor=null;});
    win.on('restore',()=>{clearInterval(watch);lastPoint='';watch=setInterval(point,1000/40);});
  }
  win.loadURL(entry).catch(()=>app.quit());
}
app.on('before-quit',()=>{app.isQuitting=true;clearInterval(watch);service.close();});
