'use strict';
const api=window.petControls;
const one=q=>document.querySelector(q);
const all=q=>document.querySelectorAll(q);
let prefs={},built=false;
function button(parent,label,click){
  const el=document.createElement('button');
  el.textContent=label;el.addEventListener('click',click);parent.append(el);
  return el;
}
function active(el,on){
  el.classList.toggle('current',on);
  el.setAttribute('aria-pressed',String(on));
}
function tab(key){
  for(const el of all('section'))el.hidden=el.id!==key;
  for(const el of all('[data-tab]'))active(el,el.dataset.tab===key);
  one('main').scrollTop=0;
}
for(const el of all('[data-tab]'))el.onclick=()=>tab(el.dataset.tab);
tab('face');
const put=(key,val)=>api.send('set',[key,val]);
for(const el of all('[data-toggle]'))el.onclick=()=>put(el.dataset.toggle,!prefs[el.dataset.toggle]);
for(const el of all('[data-action]'))el.onclick=()=>api.send(el.dataset.action);
for(const el of all('select'))el.onchange=()=>put(el.dataset.key,Number(el.value));
const zoom=one('#pet-zoom'),percent=one('#zoom-percent');
zoom.oninput=()=>{percent.textContent=Math.round(Number(zoom.value)*100)+'%';};
zoom.onchange=()=>put('zoom',Number(zoom.value));
const menus={
  hair:[['bob','原版短发'],['long','缎带长发'],['twin','樱桃双马尾']],
  hat:[[0,'不戴帽'],[1,'夜蓝贝雷'],[3,'浣熊贝雷']],
  outfit:[['uniform','原版制服'],['cream','奶油白裙']],
  glasses:[[0,'摘下眼镜'],[1,'银白半框'],[2,'全黑墨镜']],
  zoom:[.8,1,1.2,1.45].map(n=>[n,Math.round(n*100)+'%']),
  view:[[420,'近景'],[572,'半身'],[730,'远景'],[1000,'裙摆'],[1650,'全身']],
  quality:[['eco','轻量'],['balanced','均衡'],['detail','高清']],
  turn:[15,20,25].map(n=>[n,'±'+n+'°'])
};
for(const el of all('[data-choice]')){
  const key=el.dataset.choice;
  for(const [value,name] of menus[key]){
    const b=button(el,name,()=>put(key,value));
    b.dataset.option=key;b.dataset.value=String(value);
  }
}
for(const [key,text,max] of [['sway','身体摇摆',1],['physics','物理摆动',1.5],['hairMotion','发梢跟随',1.5]]){
  const label=document.createElement('label'),bar=document.createElement('input'),out=document.createElement('output');
  bar.type='range';bar.min='0';bar.max=String(max);bar.step='.01';bar.dataset.key=key;
  bar.oninput=()=>{out.textContent=Number(bar.value).toFixed(2)+'×';};
  bar.onchange=()=>put(key,Number(bar.value));
  label.append(text,bar,out);one('#sliders').append(label);
}
api.subscribe(({settings,status,expressions,movements,fitting})=>{
  prefs=settings;
  if(!built&&expressions.length){
    for(const [id,label] of expressions){
      const b=button(one('#faces'),id==='neutral'?'恢复自然':label,()=>api.send('expression',id));
      b.dataset.expr=id;
    }
    for(const [id,label] of movements){
      const b=button(one('#motions'),label,()=>api.send('motion',id));
      b.dataset.motion=id;
    }
    built=true;
    if(fitting)tab('look');
  }
  for(const el of all('[data-toggle]'))el.setAttribute('aria-pressed',String(prefs[el.dataset.toggle]));
  one('#tracking').textContent='视线追踪 '+(prefs.tracking?'开':'关');
  for(const el of all('[data-option]'))active(el,String(prefs[el.dataset.option])===el.dataset.value);
  for(const el of all('[data-option=view]'))el.hidden=Number(el.dataset.value)>=1000&&prefs.outfit!=='cream';
  for(const el of all('[data-key]')){
    if(el.matches(':active'))continue;
    el.value=String(prefs[el.dataset.key]);el.oninput?.();
  }
  for(const el of all('[data-expr],[data-motion]')){
    active(el,el.dataset.expr===status.expr||el.dataset.motion===status.motion);
    el.disabled=false;
  }
  const title=movements.find(([k])=>k===status.motion)?.[1]||expressions.find(([k])=>k===status.expr)?.[1]||'自然';
  one('#summary').textContent=title+' · '+(status.fps?status.fps+' 帧/秒':'准备中');
  one('#pause').disabled=!status.motion;
  one('#pause').textContent=status.paused?'继续':'暂停';
  one('#note').textContent=status.notice||(status.busy?'正在等待回应…':'双击人物打开面板 · F3 切换追踪');
});
window.addEventListener('keydown',e=>{
  if(e.repeat)return;
  if(e.key==='Escape'||e.key==='F2')api.send('hide');
  if(e.key==='F3')put('tracking',!prefs.tracking);
});
