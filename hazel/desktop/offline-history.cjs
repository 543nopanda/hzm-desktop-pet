'use strict';
const path=require('node:path');
const {existsSync}=require('node:fs');

// Both hazel/desktop in the source tree and resources/app in a Windows
// build are two levels below the installation. Never take a path or a
// user ID from the renderer. The 02 launcher always uses this one ID.
const file=path.resolve(__dirname,'..','..','vendor','Hzm-AI-Bot','user_memory','chat_history.sqlite3');
const owner='amadeus_web_user';
const limit=24;

function readPage(data){
  if(!existsSync(file))return {ok:false};
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(file,{readOnly:true,allowExtension:false});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN');
    const profile=db.prepare('SELECT thread,version FROM profiles WHERE owner=?').get(owner);
    if(!profile)return {ok:false};
    const result={ok:true,readonly:true,...profile};
    const current=data.thread===profile.thread;
    if(!current||profile.version!==data.version){
      result.avatar=db.prepare('SELECT avatar FROM profiles WHERE owner=?').get(owner).avatar;
    }
    const cursor=v=>current&&Number.isSafeInteger(v)&&v>0?v:0;
    const after=cursor(data.after),before=cursor(data.before);
    const args=[owner];
    let sql='SELECT id,user,reply,sent,received FROM turns WHERE owner=?';
    if(typeof data.query==='string'&&data.query){
      sql+=' AND (instr(lower(user),lower(?)) OR instr(lower(reply),lower(?)))';
      const term=data.query.slice(0,80);
      args.push(term,term);
    }
    if(before||after){
      sql+=before?' AND id < ?':' AND id > ?';
      args.push(before||after);
    }
    sql+=after?' ORDER BY id ASC LIMIT ?':' ORDER BY id DESC LIMIT ?';
    const rows=db.prepare(sql).all(...args,limit+1);
    result.more=rows.length>limit;
    result.turns=rows.slice(0,limit);
    if(!after)result.turns.reverse();
    return result;
  }finally{
    db.close();
  }
}
module.exports={readPage};
