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
const settings={zoom:1,tracking:true,voice:false,top:true,glasses:0};
const scales=[.8,1,1.2,1.45];
if(!testing&&!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{
    if(!win||win.isDestroyed())return;
    if(win.isMinimized())win.restore();
    win.show();win.focus();command('focus');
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
    if(scales.includes(saved.zoom))settings.zoom=saved.zoom;
    for(const key of ['tracking','top','voice'])if(typeof saved[key]==='boolean')settings[key]=saved[key];
    if([0,1,2].includes(saved.glasses))settings.glasses=saved.glasses;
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
  const option=(label,key)=>({label,type:'checkbox',checked:settings[key],click:item=>{
    settings[key]=item.checked;
    if(key==='top')win.setAlwaysOnTop(settings.top);
    else command(key,settings[key]);
    saveLayout();
  }});
  const faces=expressions.map(([key,label])=>({label,click:()=>command('expression',key)}));
  const glasses=['摘下眼镜','银白下半框','全黑大框墨镜'].map((label,k)=>({
    label,type:'radio',checked:settings.glasses===k,
    click:()=>{settings.glasses=k;command('glasses',k);saveLayout();}
  }));
  const items=[
    {label:'切换表情',enabled:faces.length>0,submenu:faces.slice(0,10)},
    ...(faces.length>10?[{label:'更多表情',submenu:faces.slice(10)}]:[]),
    {label:'眼镜',submenu:glasses},option('视线跟随','tracking'),
    ...(service.hasVoice?[option('语音回复','voice')]:[]),
    {label:'停止朗读',visible:service.hasVoice&&settings.voice,click:()=>command('stop')},
    {type:'separator'},option('保持置顶','top'),
    {label:'大小',submenu:scales.map(value=>({label:Math.round(value*100)+'%',type:'radio',
      checked:settings.zoom===value,click:()=>resize(value)}))},
    {label:'回到屏幕右下角',click:()=>{win.setBounds(place(screen.getPrimaryDisplay().workArea));saveLayout();}},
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
    command('glasses',settings.glasses);command('tracking',settings.tracking);
    if(service.hasVoice)command('voice',settings.voice);
    if(!testing&&first)win.showInactive();
    first=false;lastPoint='';if(!testing)point();
  });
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
    catch(_){return {ok:false,error:'对话服务暂时不可用，点击返回输入框'};}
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
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  win.on('close',saveLayout);
  win.on('closed',()=>{clearInterval(watch);win=null;app.quit();});
  win.webContents.on('render-process-gone',()=>{if(!app.isQuitting)app.quit();});
  screen.on('display-removed',()=>resize(settings.zoom));
  screen.on('display-metrics-changed',()=>resize(settings.zoom));
  ipc();
  if(!testing){
    watch=setInterval(point,1000/40);
    win.on('minimize',()=>{clearInterval(watch);anchor=null;});
    win.on('restore',()=>{clearInterval(watch);lastPoint='';watch=setInterval(point,1000/40);});
  }
  win.loadURL(entry).catch(()=>app.quit());
}
app.on('before-quit',()=>{app.isQuitting=true;clearInterval(watch);service.close();});
