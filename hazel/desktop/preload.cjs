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
  panel:()=>ipcRenderer.send('pet:panel'),
  conversation:()=>ipcRenderer.send('pet:conversation'),
  status:data=>ipcRenderer.send('pet:status',data),
  menu:()=>ipcRenderer.send('pet:menu'),
  metrics:stats=>ipcRenderer.send('pet:metrics',stats),
  chat:text=>ipcRenderer.invoke('pet:chat',text),
  voice:text=>ipcRenderer.invoke('pet:voice',text)
});
