'use strict';
// Run using Electron tests/drag-native.cjs --self-test --force-device-scale-factor=1.25
// Only the app window is captured. No desktop input, network, chat or user preferences.
const {app,screen,Menu,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
assert(process.argv.includes('--self-test')&&!app.isPackaged);
const target=process.env.HAZEL_APP||path.resolve(__dirname,'../hazel/desktop');
const {place,moveDrag}=require(path.join(target,'window-layout.cjs'));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(check,label){
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
    if(await check())return;
    await pause(50);
  }
  throw Error('timeout waiting for '+label);
}
const loaded=(page,name)=>page.getURL().endsWith('/'+name)&&!page.isLoadingMainFrame();
const out=process.env.HAZEL_DRAG_REPORT;
const mac=process.platform==='darwin';
let finished=false,stage='startup';
function finish(code,value){
  if(finished)return;
  finished=true;
  const data=JSON.stringify(value);
  if(out)fs.writeFileSync(out,data);
  console.log(data);app.exit(code);
}
function fail(e){finish(1,{error:String(e.stack||e)});}
// On a hosted Mac without a GPU each frame is rendered in software.
const timer=setTimeout(()=>fail('timeout at '+stage),mac?300000:120000);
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
  stage='context menu';
  assert(!data.error&&!win.isVisible());
  const display=screen.getPrimaryDisplay(),wc=win.webContents;
  const js=code=>wc.executeJavaScript(code);
  const sample=()=>js(`[innerWidth,innerHeight,document.querySelector('#composer').getBoundingClientRect().width,
      document.querySelector('canvas').width,document.querySelector('canvas').height]`);
  const stats={dpi:display.scaleFactor,backend:await js('petModel.backend()'),sizes:[],moves:0};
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
  const controls=items.find(v=>v.label?.includes('打开控制台'));
  let pc=null;
  if(controls){
    controls.click();
    const panel=BrowserWindow.getAllWindows().find(w=>w!==win);
    assert(panel&&!panel.isVisible());
    pc=code=>panel.webContents.executeJavaScript(code);
    await waitFor(()=>loaded(panel.webContents,'panel.html')&&
      pc("document.querySelectorAll('[data-expr]').length>0"),'controls');
    if(mac){
      stage='Mac menu';
      const items=Menu.getApplicationMenu().items.flatMap(item=>item.submenu?.items||[]);
      const command=key=>items.find(item=>item.accelerator==='Command+'+key);
      for(const key of [',','1','2','3'])assert(command(key)?.enabled,'missing Command+'+key);
      for(const role of ['cut','copy','paste','quit'])assert(items.some(item=>item.role===role));
      command('2').click();
      await waitFor(()=>pc("!document.querySelector('#sing').hidden"),'Command+2');
      command('1').click();
      const room=BrowserWindow.getAllWindows().find(w=>w!==win&&w!==panel);
      assert(room&&!room.isVisible());
      const ready=()=>room.webContents.executeJavaScript("!!document.querySelector('#hz-conversation')?.shadowRoot?.querySelector('#compose')");
      await waitFor(()=>loaded(room.webContents,'chat.html')&&ready(),'Command+1');
      room.close();
      stats.macMenu=true;
    }
    await pc("document.querySelector('[data-tab=window]').click()");
    stage='quality changes';
    for(const [mode,ratio] of [['eco',.37],['balanced',.47]]){
      await pc(`document.querySelector('[data-option=quality][data-value=${mode}]').click()`);
      await waitFor(async()=>await js('state.petMesh')===ratio,'quality '+mode);
      await tick();
    }
    stats.panel=true;
  }
  stage='wheel';
  const wheel=async(delta,ctrl=true)=>{
    const previous=win.getSize()[0];
    await js(`document.querySelector('#portrait').dispatchEvent(new WheelEvent('wheel',{
      bubbles:true,cancelable:true,${mac?'metaKey':'ctrlKey'}:${ctrl},clientX:innerWidth/2,clientY:innerHeight*.35,deltaY:${delta}}))`);
    if(!ctrl)await pause(120);
    else await waitFor(()=>win.getSize()[0]!==previous,'wheel zoom');
    await tick();
  };
  menu[1].click();await tick();
  const normal=win.getSize();
  await wheel(-100,false);
  assert.deepEqual(win.getSize(),normal);
  await wheel(100);
  assert(win.getSize()[0]<normal[0],'modified wheel zoom-out');
  if(pc)assert.equal(await pc("document.querySelector('#zoom-percent').textContent"),'95%');
  await wheel(-100);
  assert.deepEqual(win.getSize(),normal);
  menu[0].click();await tick();
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'0',modifiers:[mac?'meta':'control']});
  await waitFor(()=>win.getSize()[0]===normal[0],'reset zoom');
  assert.deepEqual(win.getSize(),normal,'reset zoom');
  for(const zoom of [.8,1,1.2,1.45,...(pc?[.6,.93,1.07,2]:[])]){
    stage='drag '+zoom;
    const button=menu.find(o=>o.label===Math.round(zoom*100)+'%');
    if(button)button.click();
    else await pc(`(()=>{const slider=document.querySelector('#pet-zoom');
      slider.value=${zoom};slider.dispatchEvent(new Event('input'));slider.dispatchEvent(new Event('change'));})()`);
    if(pc)await waitFor(async()=>await pc("document.querySelector('#zoom-percent').textContent")===
      Math.round(zoom*100)+'%','zoom indicator');
    // The native resize, renderer viewport, and backing store may settle
    // on three different frames. Begin counting mutations only once the
    // requested balanced resolution is actually on screen.
    const targetBounds=place(display,zoom);
    await waitFor(async()=>{
      const [w,h]=win.getContentSize();
      if(Math.abs(w-targetBounds.width)>2||Math.abs(h-targetBounds.height)>2)return false;
      return js(`(()=>{
        const p=document.querySelector('#portrait'),c=document.querySelector('canvas');
        const d=Math.min(1.6,Math.max(1.4,devicePixelRatio),850/p.clientHeight);
        return Math.abs(innerWidth-${w})<=2&&Math.abs(innerHeight-${h})<=2&&
          c.width===Math.round(p.clientWidth*d)&&c.height===Math.round(p.clientHeight*d);
      })()`);
    },'canvas resize at '+zoom);
    await tick();
    const before=await sample(),dim=win.getSize();
    assert(before[3]>0&&before[4]>0,'empty canvas');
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
    if(mac)console.log('PASS drag',zoom,stats.moves);
    assert(Math.abs(dim[0]-targetBounds.width)<=2&&Math.abs(dim[1]-targetBounds.height)<=2);
  }
  if(pc&&out){
    const panel=BrowserWindow.getAllWindows().find(w=>w!==win);
    const shot=await panel.webContents.capturePage(undefined,{stayHidden:true});
    fs.writeFileSync(out+'.png',shot.toPNG());
  }
  clearTimeout(timer);finish(0,stats);
}
require(path.join(target,'main.cjs'));
