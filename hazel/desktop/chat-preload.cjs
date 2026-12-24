'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('petConversation',{
  page:options=>ipcRenderer.invoke('conversation:page',options),
  update:options=>ipcRenderer.invoke('conversation:profile',options),
  send:text=>ipcRenderer.invoke('pet:chat',text),
  replay:request=>ipcRenderer.send('conversation:replay',request),
  onReplay:callback=>ipcRenderer.on('conversation:playback',(_,info)=>callback(info)),
  window:action=>ipcRenderer.send('conversation:window',action),
  onRefresh:callback=>ipcRenderer.on('conversation:refresh',()=>callback())
});
