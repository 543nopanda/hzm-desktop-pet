'use strict';
// Electron tests/desktop-mood-native.cjs --self-test --test-mood
// Hidden avatar only. All chat and mood reads are replaced before loading the client.
const {app,ipcMain,BrowserWindow,Menu,Tray,globalShortcut}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
assert(!app.isPackaged&&process.argv.includes('--self-test')&&process.argv.includes('--test-mood'));
const target=process.env.HAZEL_APP||path.resolve(__dirname,'../hazel/desktop');
const dir=process.env.HAZEL_CHECK_DIR;
const prefix=dir&&path.join(dir,'pet-'+(process.env.HAZEL_CHECK_LABEL||'mood'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const log=(...line)=>{
  if(prefix)fs.appendFileSync(prefix+'.log',line.join(' ')+'\n');
  else console.log(...line);
};
if(prefix)fs.writeFileSync(prefix+'.log','');
function finish(code,message){log(message);app.exit(code);}
function fail(err){finish(1,err.stack||String(err));}
process.on('uncaughtException',fail);
process.on('unhandledRejection',fail);
setTimeout(()=>fail('timeout'),100000);
async function until(f,msg){
  for(let n=0;n<120;n++){if(await f())return;await wait(60);}
  throw Error(msg);
}
async function snap(w,name){
  if(!prefix)return;
  w.webContents.invalidate();
  await w.webContents.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(1))))');
  const frame=await w.webContents.capturePage(undefined,{stayHidden:true});
  assert(!frame.isEmpty());
  fs.writeFileSync(prefix+'-'+name+'.png',frame.toPNG());
}
function verifyNative(w,passed){
  if(process.platform!=='win32')return;
  const handle=w.getNativeWindowHandle().readUInt32LE(0);
  const command=[
    "$ProgressPreference='SilentlyContinue'",
    "Add-Type -Namespace Hazel -Name Native -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"user32.dll\")] public static extern int GetWindowLongW(System.IntPtr w, int n);'",
    '[Hazel.Native]::GetWindowLongW([IntPtr]'+handle+',-20)'
  ].join('; ');
  const out=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(command,'utf16le').toString('base64')],
    {encoding:'utf8',windowsHide:true,timeout:18000});
  const style=Number(out.trim());
  assert(Number.isInteger(style)&&style!==0,'invalid window style');
  assert.equal(!!(style&0x20),passed,'WS_EX_TRANSPARENT');
  log('Windows WS_EX_TRANSPARENT',passed,style.toString(16));
}
const service=require(path.join(target,'service.cjs'));
const fixture=score=>({score,level:score>75?'great':score>=52?'good':'bad',offline:false});
let current=fixture(74),answer=0,reads=0,asked=0,late=null;
service.readMood=async()=>{reads++;return late?late:current;};
service.ask=async()=>{asked++;return {ok:true,text:'好呀。',expr:'softsmile',timeline:[],mood:fixture(answer)};};
service.conversation=async()=>({ok:true,thread:'test',avatar:'',version:0,more:false,turns:[]});
let win,items,menuCallback,restoreShortcut,conflict=false,recoveryMenu,activeTray,registration;
const nativeRegister=globalShortcut.register.bind(globalShortcut);
const nativeUnregister=globalShortcut.unregister.bind(globalShortcut);
// In CI test the callbacks without taking a global shortcut.
globalShortcut.register=(key,fn)=>{
  assert.equal(key,'Control+Alt+P');
  if(conflict)return false;
  if(process.env.HAZEL_TEST_KEY==='1')assert(nativeRegister(key,fn),'key unavailable');
  registration=key;restoreShortcut=fn;return true;
};
globalShortcut.unregister=key=>{
  assert.equal(key,registration);
  if(process.env.HAZEL_TEST_KEY==='1')nativeUnregister(key);
  registration=null;restoreShortcut=null;
};
const traySetup=Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu=function(menu){activeTray=this;return traySetup.call(this,menu);};
const build=Menu.buildFromTemplate;
Menu.buildFromTemplate=template=>{
  const menu=build.call(Menu,template);
  if(template.some(v=>v.label==='大小')){
    items=template;menu.popup=opts=>{menuCallback=opts.callback;};
  }
  if(template.some(v=>v.label==='恢复鼠标操作'))recoveryMenu=template;
  return menu;
};
app.once('browser-window-created',(_,w)=>{win=w;});
ipcMain.once('pet:ready',(_,data)=>run(data).catch(fail));
async function run(data){
  assert(!data.error&&!win.isVisible());
  const wc=win.webContents;
  const js=code=>wc.executeJavaScript(code);
  const {place}=require(path.join(target,'window-layout.cjs'));
  const score=()=>js("document.querySelector('#mood-score').textContent");
  const ready=async n=>until(async()=>await score()===String(n),'expected score '+n);
  const point=async(x,y)=>{wc.send('pet:point',{x,y});await wait(110);};
  const inField=()=>point(145,win.getContentBounds().height-32);
  async function openMenu(){
    items=null;
    await js('desktopPet.menu()');
    await until(()=>items,'menu');
  }
  const find=label=>items.find(item=>item.label===label);
  const child=name=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/'+name+'.html')&&!w.webContents.isLoading());
  await ready(74);assert.equal(reads,1);
  await wait(300);await snap(win,'desktop');
  await js('desktopPet.panel()');
  await until(()=>child('panel'),'panel');
  const panel=child('panel'),pc=code=>panel.webContents.executeJavaScript(code);
  const click=async selector=>{await pc('document.querySelector('+JSON.stringify(selector)+').click()');await wait(140);};
  await until(()=>pc("document.querySelector('[data-toggle=showMood]').getAttribute('aria-pressed')==='true'"),'control initialized');
  await click('[data-tab=window]');
  await snap(panel,'controls');
  const moodToggle=()=>click('[data-toggle=showMood]');
  const pass=()=>click('[data-toggle=clickThrough]');
  await moodToggle();
  assert(await js("document.querySelector('#mood').hidden"));
  current=null;await moodToggle();await ready('—');
  await moodToggle();current=fixture(100);await moodToggle();await ready(100);
  for(const zoom of [.6,.8,1,2,1]){
    await pc("petControls.send('set',['zoom',"+zoom+"])");
    const display=require('electron').screen.getDisplayMatching(win.getBounds());
    const expected=place(display,zoom);
    await until(async()=>Math.abs(await js("innerWidth")-expected.width)<=1,'resize did not reach '+zoom);
    await wait(160);
    const metrics=await js("(()=>{const q=k=>document.querySelector(k),f=q('input'),r=f.getBoundingClientRect(),m=q('#mood').getBoundingClientRect(),s=getComputedStyle(f),b=q('#composer').getBoundingClientRect();const c=document.createElement('canvas').getContext('2d');c.font=s.fontSize+' '+s.fontFamily;return [innerWidth,r.width-parseFloat(s.paddingRight)-parseFloat(s.paddingLeft),c.measureText(f.placeholder).width,m.left-(r.right-parseFloat(s.paddingRight)),b.right-m.right, m.bottom<=b.bottom];})()");
    log('zoom',zoom,JSON.stringify(metrics));
    assert(metrics[1]+1>=metrics[2]&&metrics[3]>=0&&metrics[4]>=1&&metrics[5],'text collides with score');
    if(zoom===.6||zoom===.8)await snap(win,'zoom'+zoom);
  }
  let resolve;
  await moodToggle();late=new Promise(done=>{resolve=done;});await moodToggle();
  const submit=async text=>js("(()=>{const f=document.querySelector('#input');f.value="+JSON.stringify(text)+";document.querySelector('#composer').requestSubmit()})()");
  await submit('看看');await ready(0);
  resolve(fixture(98));late=null;await wait(180);assert.equal(await score(),'0');
  assert.equal(await js("document.querySelector('#mood').getAttribute('aria-valuenow')"),'0');
  await js("document.querySelector('#message').click()");
  await submit('/笑');assert.equal(asked,1);assert.equal(await score(),'0');
  log('PASS score 0/100/offline, immediate update, stale poll, manual request');
  await js("document.querySelector('#open-chat').click()");
  await until(()=>child('chat'),'chat');
  const room=child('chat');
  await js("document.querySelector('input').value='未发草稿'");
  await inField();verifyNative(win,false);
  await openMenu();assert(!find('点击穿透').checked&&find('显示心情值').checked);
  find('点击穿透').click({checked:true});menuCallback();await wait(200);
  assert(await js("document.querySelector('#composer').inert"));
  assert(registration&&typeof restoreShortcut==='function');
  assert(recoveryMenu&&activeTray&&!activeTray.isDestroyed());
  assert(await pc("document.querySelector('[data-toggle=clickThrough]').getAttribute('aria-pressed')==='true'"));
  const old=win.getBounds();
  assert(!await pc("document.querySelector('#pass-tip').textContent.includes('undefined')"));
  await js("desktopPet.hit(true);desktopPet.drag(true);desktopPet.zoom(1);desktopPet.menu()");
  await point(151,145);await inField();await wait(120);
  assert.deepEqual(win.getBounds(),old);
  verifyNative(win,true);
  await snap(panel,'pass');
  answer=91;
  await room.webContents.executeJavaScript("petConversation.send('窗口里的话')");
  await ready(91);assert.equal(asked,2);
  assert.equal(await js("document.querySelector('input').value"),'未发草稿');
  restoreShortcut();await wait(180);await inField();verifyNative(win,false);
  assert(!registration&&activeTray.isDestroyed());
  assert(!await js("document.querySelector('#composer').inert"));
  await pass();assert(activeTray&&!activeTray.isDestroyed());
  activeTray.emit('click');await wait(130);assert(!registration&&activeTray.isDestroyed());
  await pass();app.emit('second-instance',{},[]);await wait(200);
  assert(!registration&&activeTray.isDestroyed());
  assert(!await js("document.querySelector('#composer').inert"));
  conflict=true;await pass();
  assert(!registration&&!activeTray.isDestroyed());
  assert(!await pc("document.querySelector('#pass-tip').textContent.includes('Ctrl')"));
  await pass();
  assert(!await js("document.querySelector('#composer').inert"));
  log('PASS click-through: panel/menu, OS flags, chat, draft, shortcut, tray, occupied shortcut');
  finish(0,'PASS');
}
require(path.join(target,'main.cjs'));
