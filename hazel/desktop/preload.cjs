'use strict';
const {contextBridge,ipcRenderer}=require('electron');
function listen(event,callback){
  const dispatch=(_,value)=>callback(value);
  ipcRenderer.on(event,dispatch);
  return ()=>ipcRenderer.removeListener(event,dispatch);
}
contextBridge.exposeInMainWorld('desktopPet',{
  onPointer:fn=>listen('pet:point',fn),
  onCommand:fn=>listen('pet:command',fn),
  hit:value=>ipcRenderer.send('pet:hit',value===true),
  zoom:direction=>ipcRenderer.send('pet:zoom',direction),
  drag:value=>ipcRenderer.send('pet:drag',value===true),
  ready:options=>ipcRenderer.send('pet:ready',options),
  panel:page=>ipcRenderer.send('pet:panel',page),
  track:(id,move)=>ipcRenderer.invoke('music:track',id,move),
  songState:data=>ipcRenderer.send('music:state',data),
  conversation:()=>ipcRenderer.send('pet:conversation'),
  playback:info=>ipcRenderer.send('pet:playback',info),
  status:data=>ipcRenderer.send('pet:status',data),
  menu:()=>ipcRenderer.send('pet:menu'),
  metrics:stats=>ipcRenderer.send('pet:metrics',stats),
  chat:text=>ipcRenderer.invoke('pet:chat',text),
  voice:text=>ipcRenderer.invoke('pet:voice',text)
});
