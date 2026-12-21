'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('petControls',{
  send:(action,value)=>ipcRenderer.send('panel:action',action,value),
  subscribe:fn=>{ipcRenderer.on('panel:state',(_,data)=>fn(data));}
});
