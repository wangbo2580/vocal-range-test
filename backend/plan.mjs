import { json,err,readJson,nowIso,rateLimit,noteToSemitone as midi,semitoneToNote as note } from './util.mjs';
import { userForRequest } from './auth.mjs';
import { purchases,DAY } from './windows.mjs';
import { settleTrialTask,accessForEntitlement,allowanceForJob } from './trial-task.mjs';
import { limits } from './limits.mjs';

const measure = a=>a.reduce((sum,x)=>sum+Math.abs(x),0)/a.length;
const series = (a,b,n)=>Array.from({length:Math.min(n,b-a+1)},(_,i)=>Math.round(a+i*(b-a)/Math.min(n-1,b-a)));
const recent = (db,uid,order)=>db.prepare('SELECT * FROM training_sessions WHERE user_id=? AND order_id=? ORDER BY finished DESC,rowid DESC LIMIT 20').bind(uid,order).all();
const anchor = (db,uid,order,phase)=>db.prepare('SELECT * FROM training_sessions WHERE user_id=? AND order_id=? AND phase=?').bind(uid,order,phase).first();

export function lesson(p,selection,baseline,last){
  const {low,high}=selection, day=p.day;
  const mid=Math.floor((low+high)/2), span=high-low;
  const step=1+(day-1)%Math.min(span,5), root=low+(day-1)%(span-step+1);
  const phase=p.course ? (!baseline?'baseline':day===30?'final':day<=7?'sustain':day<=14?'interval':day<=21?'phrase':'review')
    : ['scale','sustain','interval','phrase','glide','review','scale'][(day-1)%7];
  let targets;
  switch(phase){
    case 'final': targets=JSON.parse(baseline.targets);break;
    case 'sustain':targets=[low+(day-1)%(span+1)];break;
    case 'interval':targets=[root,root+step,root];break;
    case 'glide':targets=[mid,high,low,mid];break;
    case 'phrase':targets=[root,root+step,mid,root+step,root];break;
    case 'review':{
      const weak=last.flatMap(row=>{
        const cents=JSON.parse(row.cents);
        return JSON.parse(row.targets).map((n,i)=>({n,delta:Math.abs(cents[i])}));
      }).filter(x=>x.n>=low&&x.n<=high).sort((a,b)=>b.delta-a.delta);
      targets=[...new Set(weak.map(x=>x.n))].slice(0,3);
      if(!targets.length)targets=[mid];
      break;
    }
    default:targets=series(low,high,5);
  }
  const titles={baseline:'Starting pitch check',sustain:'Hold a steady note',interval:'Sing the interval',phrase:'Sing a short phrase',review:'Revisit difficult notes',final:'Repeat your starting check',scale:'Step through your range',glide:'Glide between notes'};
  const id=[p.order_id,p.starts,selection.id,day,phase,targets.join('.')].join('/');
  return {id,title:titles[phase],phase,targets:targets.map(note),target_low:note(Math.min(...targets)),
    target_high:note(Math.max(...targets)),hold_ms:phase==='sustain'?3000:800,
    description:phase==='sustain'?'Hold one steady note for three seconds.':'Listen first. Sing the pattern back on “ah.”'};
}

async function usage(db,uid,p){
  // Legacy usage is an aggregate with no attempt IDs. Only import an exact
  // calendar match. Never bill an ambiguous historical count to a new order.
  const matched=p.starts.endsWith('-01T00:00:00.000Z')&&!p.course;
  const prev=matched?await db.prepare('SELECT used FROM legacy_meter WHERE user_id=? AND month=?').bind(uid,p.starts.slice(0,7)).first():null;
  const carried=Math.min(p.limit,prev?.used||0);
  const {used}=await db.prepare('SELECT coalesce(sum(units),0) used FROM training_sessions WHERE user_id=? AND order_id=? AND starts=?').bind(uid,p.order_id,p.starts).first();
  return {order_id:p.order_id,plan:p.tier,limit:p.limit,used:used+carried,remaining:Math.max(0,p.limit-used-carried),
    carried,reset_at:!p.course&&(p.renews||!p.period_end||p.ends<p.period_end)?p.ends:null,next_period_at:p.course?null:p.ends,
    ends_at:p.period_end,day:p.day,renews:p.renews};
}
function report(row){
  if(!row||row.phase==='erased')return null;
  const cents=JSON.parse(row.cents);
  return {attempt_id:row.attempt,phase:row.phase,day:row.day_no,completed_at:row.finished,units:row.units,
    results:JSON.parse(row.targets).map((n,i)=>({target:note(n),cents:cents[i],direction:cents[i]<0?'low':cents[i]>0?'high':'on'}))};
}
async function history(db,uid,id){
  const first=report(await anchor(db,uid,id,'baseline')), final=report(await anchor(db,uid,id,'final'));
  const changes=first&&final?first.results.flatMap((t,i)=>{
    const b=final.results[i];
    return t.target===b?.target?[{target:t.target,first:t.cents,final:b.cents,closer_by:Math.abs(t.cents)-Math.abs(b.cents)}]:[];
  }):[];
  return {order_id:id,baseline:first,final,changes,recent:(await recent(db,uid,id)).results.map(report).filter(Boolean)};
}
async function choose(db,uid,body){
  if(!Number.isSafeInteger(body.result_id))return err(400,'invalid_result');
  const r=await db.prepare('SELECT * FROM test_results WHERE user_id=? AND id=?').bind(uid,body.result_id??-1).first();
  if(!r)return err(404,'result_not_found');
  const low=midi(body.lowest_note), high=midi(body.highest_note);
  if(low===null||high===null||low<0||high>127||low>=high||low<midi(r.lowest_note)||high>midi(r.highest_note))return err(400,'invalid_practice_range');
  const current=await selected(db,uid);
  if(current?.result_id===r.id&&current.low===low&&current.high===high)return json({selection_id:current.id});
  const out=await db.prepare('INSERT INTO range_selections(user_id,result_id,low,high,chosen_at) VALUES(?,?,?,?,?)').bind(uid,r.id,low,high,nowIso()).run();
  return json({selection_id:out.meta.last_row_id});
}
const selected=(db,uid)=>db.prepare('SELECT * FROM range_selections WHERE user_id=? ORDER BY id DESC LIMIT 1').bind(uid).first();
const lookup=(db,uid,key)=>db.prepare('SELECT * FROM training_sessions WHERE user_id=? AND attempt=?').bind(uid,key).first();
const keyOK=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(k);
function replay(row,body){
  if(row.order_id!==body.order_id||JSON.stringify(body.cents)!==row.cents)return err(409,'attempt_conflict');
  return json({ok:true,recorded:true,replayed:true,charged_now:0,session:report(row)});
}

async function complete(env,request,user,body,p,meter,selection,item){
  if(body.plan_item_id!==item.id||body.order_id!==p.order_id)return err(409,'refresh_plan');
  const cents=body.cents;
  if(!Array.isArray(cents)||cents.length!==item.targets.length||
     cents.some(c=>!Number.isInteger(c)||Math.abs(c)>2400))return err(422,'incomplete_take');
  const units=item.phase==='final'&&meter.remaining===0?0:1;
  const now=nowIso();
  if(now>=p.ends)return err(409,'refresh_plan');
  const db=env.DB,uid=user.id;
  // D1 serializes this single conditional statement. No client-supplied
  // price, counter, interval, target list, or timestamp is authoritative.
  const insert=await db.prepare(`INSERT OR IGNORE INTO training_sessions
    (user_id,attempt,order_id,starts,selection_id,day_no,phase,targets,cents,score,finished,units)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?
    WHERE EXISTS(SELECT 1 FROM orders WHERE id=? AND user_id=? AND status IN ('active','canceling')
       AND (period_end IS NULL OR period_end>?))
    AND (SELECT max(id) FROM range_selections WHERE user_id=?)=?
    AND (?=0 OR (SELECT coalesce(sum(units),0) FROM training_sessions
      WHERE user_id=? AND order_id=? AND starts=?)<?)`)
    .bind(uid,body.attempt_id,p.order_id,p.starts,selection.id,p.day,item.phase,JSON.stringify(item.targets.map(midi)),
      JSON.stringify(cents),measure(cents),now,units,p.order_id,uid,now,uid,selection.id,units,uid,p.order_id,p.starts,p.limit-meter.carried).run();
  const row=await lookup(db,uid,body.attempt_id);
  if(!insert.meta.changes){
    if(row)return replay(row,body);
    if((await usage(db,uid,p)).remaining===0&&item.phase!=='final')return err(429,'quota_exhausted',{remaining:0});
    return err(409,'refresh_plan');
  }
  const current=await usage(db,uid,p);
  await settleTrialTask(env,request,user,{job:'practice_session',stableJobId:'practice_session:'+uid+':'+body.attempt_id,
    access:accessForEntitlement({tier:p.tier}),allowance:allowanceForJob('practice_session',limits.free),costMicros:null,
    windowKey:p.starts,path:'/api/practice/session',outcome:'ok',reachedLimit:current.remaining===0&&units===1});
  return json({ok:true,recorded:true,charged_now:units,session:report(row),...current});
}

export async function handlePlan(request,env,path){
  const user=await userForRequest(request,env);
  if(!user)return err(401,'not_signed_in');
  const uid=user.id,db=env.DB,get=request.method==='GET',url=new URL(request.url);
  if(!rateLimit('training:'+uid,180,60))return err(429,'too_many_requests');
  const body=get?{}:await readJson(request);
  const id=get?Number(url.searchParams.get('order_id')):body.order_id;
  if(id!=null&&(!Number.isSafeInteger(id)||id<0))return err(400,'invalid_order');
  if(path==='/api/practice/history'&&get){
    const order=await db.prepare('SELECT id FROM orders WHERE user_id=? AND (?=0 OR id=?) ORDER BY id DESC LIMIT 1').bind(uid,id||0,id||0).first();
    if(!order)return err(404,'order_not_found');
    return json(await history(db,uid,order.id));
  }
  if(path==='/api/practice/session'&&get){
    const key=url.searchParams.get('attempt_id');
    if(!keyOK(key))return err(400,'invalid_attempt');
    const row=await lookup(db,uid,key);
    return row?json({recorded:true,session:report(row)}):err(404,'not_recorded');
  }
  const submit=['/api/plan/progress','/api/practice/session'].includes(path)&&request.method==='POST';
  if(submit){
    if(!keyOK(body.attempt_id))return err(400,'invalid_attempt');
    const existing=await lookup(db,uid,body.attempt_id);
    if(existing)return replay(existing,body);
    if(body.done===false)return json({recorded:false,charged_now:0});
  }
  const orders=await purchases(env,uid,Date.now());
  const p=id?orders.find(x=>x.order_id===id):orders[0];
  if(path==='/api/usage'&&get){
    if(id&&!p)return err(404,'order_not_active');
    const latest=await db.prepare('SELECT id,status,period_end FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 1').bind(uid).first();
    const open=await db.prepare("SELECT status,expires_at,opened_at FROM checkouts WHERE user_id=? ORDER BY opened_at DESC,rowid DESC LIMIT 1").bind(uid).first();
    const waiting=open?.status==='opened'&&(open.expires_at?open.expires_at>nowIso():Date.parse(open.opened_at)>Date.now()-1800000);
    const state=p?(p.renews||p.course?'active':'canceling'):waiting?'pending':latest?.status==='refunded'?'refunded':latest?'expired':open?'checkout_incomplete':'free';
    const plans=await Promise.all(orders.map(o=>usage(db,uid,o)));
    return json({state,checkout_pending:waiting,plans,latest_order_id:latest?.id??null,
      ...(p?plans.find(x=>x.order_id===p.order_id):{plan:'free',limit:0,used:0,remaining:0})});
  }
  if(!p)return err(403,'no_entitlement');
  if(path==='/api/plan/range'&&request.method==='POST')return choose(db,uid,body);
  if(!submit&&!(path==='/api/plan'&&get))return err(405,'method_not_allowed');
  const meter=await usage(db,uid,p);
  const s=await selected(db,uid);
  const latest=await db.prepare('SELECT id,lowest_note,highest_note FROM test_results WHERE user_id=? ORDER BY id DESC LIMIT 1').bind(uid).first();
  const empty=reason=>submit?err(409,reason):json({entitled:true,...meter,reason,plan:{day_index:p.day-1,items:[]},latest});
  if(!s)return empty(latest?'choose_range':'measure_range');
  if(p.course&&await anchor(db,uid,p.order_id,'final'))return empty('course_complete');
  const first=p.course?await anchor(db,uid,p.order_id,'baseline'):null;
  const last=(await recent(db,uid,p.order_id)).results;
  const item=lesson(p,s,first,last);
  if(item.targets.some(t=>midi(t)<s.low||midi(t)>s.high))return empty('confirm_original_targets');
  if(submit)return complete(env,request,user,body,p,meter,s,item);
  if(!meter.remaining&&item.phase!=='final')return empty('quota_exhausted');
  return json({entitled:true,...meter,plan:{day_index:p.day-1,items:[item]},latest,
    calibrated_to:{result_id:s.result_id,lowest_note:note(s.low),highest_note:note(s.high)},previous:report(last[0])});
}
