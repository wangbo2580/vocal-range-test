import {limits} from './limits.mjs';
import {json,err,readJson,nowIso,rateLimit,noteToSemitone as midi,semitoneToNote as note} from './util.mjs';
import {userForRequest,entitlementsForUser} from './auth.mjs';
import {settleTrialTask,accessForEntitlement,allowanceForJob} from './trial-task.mjs';

const fields='id result_id,lowest_note,highest_note,semitones,voice_type,source,created_at';
const voices=['soprano','mezzo-soprano','alto','tenor','baritone','bass','unknown'];
export async function handleResults(request,env){
  const user=await userForRequest(request,env);
  if(!user)return err(401,'unauthorized');
  if(!rateLimit('results:'+user.id,90,3600))return err(429,'too_many_requests');
  const db=env.DB,uid=user.id;
  if(request.method==='GET'){
    const {results}=await db.prepare(`SELECT ${fields} FROM test_results WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT ?`)
      .bind(uid,limits.free.saved_history_entries).all();
    return json({results});
  }
  if(request.method!=='POST')return err(405,'method_not_allowed');
  const b=await readJson(request);
  const low=midi(b.lowest_note),high=midi(b.highest_note),distance=high-low;
  if(low===null||high===null||low<0||high>127||distance<1||distance>60||
    (b.semitones!==undefined&&b.semitones!==distance))return err(400,'invalid_range');
  const voice=b.voice_type||'unknown';
  if(!voices.includes(voice)||!['manual','mic','recording','upload','file'].includes(b.source)||
    typeof b.client_id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(b.client_id))return err(400,'invalid_result');
  const key=uid+':'+b.client_id,now=nowIso();
  const ins=await db.prepare('INSERT OR IGNORE INTO test_results(user_id,lowest_note,highest_note,semitones,voice_type,source,client_id,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(uid,note(low),note(high),distance,voice,b.source,key,now).run();
  const row=await db.prepare(`SELECT ${fields} FROM test_results WHERE user_id=? AND client_id=?`).bind(uid,key).first();
  if(!row||row.lowest_note!==note(low)||row.highest_note!==note(high)||row.voice_type!==voice||row.source!==b.source)return err(409,'result_conflict');
  if(ins.meta.changes){
    const ent=await entitlementsForUser(env,uid);
    await settleTrialTask(env,request,user,{job:'save_result',stableJobId:'save_result:'+key,access:accessForEntitlement(ent),
      allowance:allowanceForJob('save_result',limits.free),costMicros:null,windowKey:now.slice(0,7),
      path:'/api/results',outcome:'ok',reachedLimit:false});
  }
  return json({saved:true,result_id:row.result_id,plan_regenerated:false,replayed:!ins.meta.changes});
}

// Owner-requested data portability. Never export session cookies or payment identifiers.
export async function handleData(request,env,path){
  const user=await userForRequest(request,env);
  if(!user)return err(401,'unauthorized');
  if(!rateLimit('privacy:'+user.id,8,3600))return err(429,'too_many_requests');
  const q=sql=>env.DB.prepare(sql).bind(user.id);
  if(request.method==='GET'&&path==='/api/me/export'){
    const reads=[`SELECT ${fields} FROM test_results`, 'SELECT id,result_id,low,high,chosen_at FROM range_selections',
      'SELECT order_id,day_no,phase,targets,cents,finished,units FROM training_sessions',
      'SELECT id,product,status,period_end,created_at FROM orders',
      'SELECT plan_item_id,day_index,completed_at FROM practice_progress'];
    const rows=await env.DB.batch(reads.map(sql=>q(sql+' WHERE user_id=?')));
    return json({profile:{email:user.email,name:user.name},...Object.fromEntries(['results','ranges','takes','orders','legacy'].map((k,i)=>[k,rows[i].results]))});
  }
  if(request.method==='DELETE'&&path==='/api/me/practice'){
    if((await readJson(request)).confirm!=='DELETE_MY_PRACTICE')return err(400,'confirmation_required');
    // Retain only the minimum usage evidence, not the singer's pitch or range.
    await env.DB.batch([q("UPDATE training_sessions SET targets='[]',cents='[]',score=0,phase='erased' WHERE user_id=?"),
      ...['practice_progress','practice_plan_items','range_selections','test_results'].map(table=>q('DELETE FROM '+table+' WHERE user_id=?'))]);
    return json({deleted:true,orders_retained:true,usage_retained:true});
  }
  return err(405,'method_not_allowed');
}
