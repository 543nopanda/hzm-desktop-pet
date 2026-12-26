'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('petControls',{
  mac:process.platform==='darwin',
  songs:action=>ipcRenderer.invoke('music:catalog',action),
  onSong:fn=>{ipcRenderer.on('panel:song',(_,data)=>fn(data));},
  onSing:fn=>{ipcRenderer.on('panel:sing',()=>fn());},
  send:(action,value)=>ipcRenderer.send('panel:action',action,value),
  subscribe:fn=>{ipcRenderer.on('panel:state',(_,data)=>fn(data));}
});
