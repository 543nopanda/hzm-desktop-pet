'use strict';
// Run using Electron tests/drag-native.cjs --self-test --force-device-scale-factor=1.25
// Only the app window is captured. No desktop input, network, chat or user preferences.
const {app,screen,Menu,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
assert(process.argv.includes('--self-test')&&!app.isPackaged);
const target=process.env.HAZEL_APP||path.resolve(__dirname,'../hazel/desktop');
const {place,moveDrag}=require(path.join(target,'window-layout.cjs'));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const out=process.env.HAZEL_DRAG_REPORT;
function finish(code,value){
  const data=JSON.stringify(value);
  if(out)fs.writeFileSync(out,data);
  console.log(data);app.exit(code);
}
function fail(e){finish(1,{error:String(e.stack||e)});}
const timer=setTimeout(()=>fail('timeout'),120000);
process.on('unhandledRejection',fail);
process.on('uncaughtException',fail);
let win,items;
const build=Menu.buildFromTemplate;
Menu.buildFromTemplate=template=>{
  const menu=build.call(Menu,template);
  if(template.some(v=>v.label==='大小')){
    items=template;
    menu.popup=opts=>opts.callback();
  }
  return menu;
};
app.once('browser-window-created',(_,w)=>{win=w;});
ipcMain.once('pet:ready',(_,data)=>run(data).catch(fail));
async function run(data){
  assert(!data.error&&!win.isVisible());
  const display=screen.getPrimaryDisplay(),wc=win.webContents;
  const js=code=>wc.executeJavaScript(code);
  const sample=()=>js(`[innerWidth,innerHeight,document.querySelector('#composer').getBoundingClientRect().width,
      document.querySelector('canvas').width,document.querySelector('canvas').height]`);
  const stats={dpi:display.scaleFactor,sizes:[],moves:0};
  const tick=()=>js('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(1))))');
  await tick();
  await js("document.querySelector('#portrait').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");
  await pause(120);
  const menu=items.find(x=>x.label==='大小').submenu;
  const sizeEvents=[];
  win.on('resize',()=>sizeEvents.push(win.getSize()));
  await js(`window.changeCount=0;new MutationObserver(l=>changeCount+=l.length)
    .observe(document.querySelector('canvas'),{attributes:true,attributeFilter:['width','height']});
    document.querySelector('#input').value='保留草稿';true`);
  for(const zoom of [.8,1,1.2,1.45]){
    menu.find(o=>o.label===Math.round(zoom*100)+'%').click();
    await tick();await pause(60);
    const before=await sample(),dim=win.getSize();
    const origin={left:0,top:0,x:0,y:0};
    sizeEvents.length=0;
    await js('changeCount=0');
    for(let i=0;i<260;i++){
      const cursor={x:(13*i)%411-12,y:(7*i)%183-6};
      moveDrag(win,origin,cursor,display,zoom);
      stats.moves++;
      if(i%32===0)await pause(15);
      assert.deepEqual(win.getSize(),dim,'window changed at '+zoom+' sample '+i);
    }
    await tick();
    const after=await sample();
    stats.sizes.push({zoom,dim,before,after,events:sizeEvents.length});
    assert.deepEqual(after,before,'viewport, composer or canvas drift');
    assert.equal(sizeEvents.length,0,'unexpected native resize');
    assert.equal(await js('changeCount'),0,'canvas reset');
    assert.equal(await js("document.querySelector('#input').value"),'保留草稿');
    const bounds=place(display,zoom);
    assert(Math.abs(dim[0]-bounds.width)<=2&&Math.abs(dim[1]-bounds.height)<=2);
  }
  clearTimeout(timer);finish(0,stats);
}
require(path.join(target,'main.cjs'));
