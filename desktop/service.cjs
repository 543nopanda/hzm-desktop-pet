'use strict';
const http=require('node:http');
const port=8768;

function request(path,body){
  return new Promise((resolve,reject)=>{
    const origin='http://127.0.0.1:'+port;
    const data=body===undefined?null:Buffer.from(JSON.stringify(body),'utf8');
    const req=http.request({host:'127.0.0.1',port,path,method:data?'POST':'GET',
      headers:{Origin:origin,'Content-Type':'application/json','Content-Length':data?.length||0}},res=>{
      const parts=[];let size=0;
      res.on('data',part=>{
        size+=part.length;
        if(size>65536){res.destroy();reject(Error('Unexpected reply size'));}
        else parts.push(part);
      });
      res.on('error',reject);
      res.on('end',()=>{
        try{
          if(res.statusCode!==200)throw Error('Unavailable');
          resolve(JSON.parse(Buffer.concat(parts).toString('utf8')));
        }catch(error){reject(error);}
      });
    });
    req.setTimeout(data?65000:2500,()=>req.destroy(Error('Timeout')));
    req.on('error',reject);req.end(data);
  });
}
async function ask(text){
  try{
    const status=await request('/studio/link');
    if(status.app!=='hzm-desktop-pet'||status.chatReady!==true)throw Error('No adapter');
    const reply=await request('/chat',{message:text});
    if(typeof reply.text!=='string'||!reply.text.trim())throw Error('No reply');
    return {ok:true,text:reply.text.slice(0,4000)};
  }catch(_){
    return {ok:false,error:'请先启用本机 Bot，点击返回输入框'};
  }
}
module.exports={identity:'HzmPetLab',page:'pet.html',hasVoice:false,ask,close(){}};
