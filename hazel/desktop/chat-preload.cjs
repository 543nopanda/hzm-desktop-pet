'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('petConversation',{
  page:options=>ipcRenderer.invoke('conversation:page',options),
  update:options=>ipcRenderer.invoke('conversation:profile',options),
  send:text=>ipcRenderer.invoke('pet:chat',text),
  window:action=>ipcRenderer.send('conversation:window',action),
  onRefresh:callback=>ipcRenderer.on('conversation:refresh',()=>callback())
});
