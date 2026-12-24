import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { handleAPI,CATALOG,TOTAL } from '../api/pool.mjs';
const sql=new DatabaseSync(':memory:');
for(const file of readdirSync('drizzle').filter(x=>x.endsWith('.sql')))sql.exec(readFileSync('drizzle/'+file,'utf8'));
const pause=()=>new Promise(resolve=>setImmediate(resolve));
const db={withSession:()=>db,prepare(query){let values=[];return {bind(...v){values=v;return this},async first(){await pause();return sql.prepare(query).get(...values)||null},async run(){await pause();return sql.prepare(query).run(...values)}}}};
const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const id=()=>crypto.randomUUID();
const origin='https://wangzhan060509-afk.github.io';
async function request(path,token,body,method=body?'POST':'GET',requestOrigin=origin){
 const req=new Request('https://backend.test/api'+path,{method,headers:{Origin:requestOrigin,...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const r=await handleAPI(req,db);return {status:r.status,headers:r.headers,data:r.status===204?null:await r.json()};
}
async function room(){const r={id:id(),owner:secret(),invite:secret(),guest:secret()};
 let response=await request('/rooms',r.owner,{id:r.id,invite:r.invite,name:'甲'});assert.equal(response.status,200);assert.equal(response.data.left.reduce((a,b)=>a+b,0),TOTAL);
 response=await request('/rooms',r.owner,{id:r.id,invite:r.invite,name:'甲'});assert.equal(response.status,200);
 return r;
}
assert.equal((await request('/health')).data.total,4338);
assert.equal((await request('/health',null,null,'GET','https://evil.example')).status,403);
assert.equal((await request('/health',null,null,'OPTIONS')).headers.get('access-control-allow-origin'),origin);
const r=await room();
assert.equal((await request('/rooms/'+r.id)).status,401);
assert.equal((await request('/rooms/'+r.id,secret())).status,403);
const joins=await Promise.all([r.guest,secret()].map(player=>request('/rooms/'+r.id+'/join',r.invite,{player,name:'乙'})));
assert.deepEqual(joins.map(x=>x.status).sort(),[200,409]);
const winner=joins[0].status===200?r.guest:null;assert(winner);
assert.equal((await request('/rooms/'+r.id+'/join',r.invite,{player:winner,name:'乙'})).status,200);
const op=id();const repeated=await Promise.all(Array.from({length:8},()=>request('/rooms/'+r.id+'/draw',r.owner,{op,count:10})));
assert(repeated.every(x=>x.status===200));assert(repeated.every(x=>JSON.stringify(x.data.receipt.ids)===JSON.stringify(repeated[0].data.receipt.ids)));
let snapshot=(await request('/rooms/'+r.id,r.owner)).data;
assert.equal(snapshot.coins,999999509);assert.equal(snapshot.log.length,1);assert.equal(snapshot.left.reduce((a,b)=>a+b,0),4328);
assert.equal((await request('/rooms/'+r.id+'/draw',r.owner,{op,count:1})).status,409);
assert.equal((await request('/rooms/'+r.id+'/exchange',r.owner,{op:id(),part:0})).status,400);
assert.equal((await request('/rooms/'+r.id+'/exchange',r.owner,{op:id(),part:12})).status,409);
const draws=await Promise.all(Array.from({length:12},(_,i)=>request('/rooms/'+r.id+'/draw',i%2?r.guest:r.owner,{op:id(),count:10})));
assert(draws.every(x=>x.status===200));
snapshot=(await request('/rooms/'+r.id,r.owner)).data;
assert.equal(snapshot.left.reduce((a,b)=>a+b,0),4208);assert.equal(snapshot.coins,999999999-70*49);
assert.equal((await request('/rooms/'+r.id,r.guest)).data.coins,999999999-60*49);
assert(!JSON.stringify(snapshot).includes(r.owner));assert(!JSON.stringify(snapshot).includes('"auth"'));assert(!JSON.stringify(snapshot).includes(r.invite));
assert.equal((await request('/rooms/'+r.id+'?version='+snapshot.revision,r.owner)).data.unchanged,true);
// 最后一件的并发争抢，只能发出一份，失败方不扣金币。
let row=sql.prepare('SELECT * FROM rooms WHERE id=?').get(r.id),data=JSON.parse(row.data);
data.left=CATALOG.map((_,i)=>i===0?1:0);data.players.forEach(p=>{p.coins=999999999;p.owned.fill(0)});data.log=[];
sql.prepare('UPDATE rooms SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(data),r.id);
const last=await Promise.all([r.owner,r.guest].map(token=>request('/rooms/'+r.id+'/draw',token,{op:id(),count:1})));
assert.deepEqual(last.map(x=>x.status).sort(),[200,409]);
const final=JSON.parse(sql.prepare('SELECT data FROM rooms WHERE id=?').get(r.id).data);
assert.equal(final.left[0],0);assert.equal(final.players.reduce((s,p)=>s+p.owned[0],0),1);assert.equal(final.players.reduce((s,p)=>s+p.coins,0),2*999999999-49);
// 同时兑换相同请求只执行一次，同时两个独立请求最多消费现有碎片。
final.players[0].owned[15]=10;
sql.prepare('UPDATE rooms SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(final),r.id);
const ex=id();const redeemed=await Promise.all(Array.from({length:4},()=>request('/rooms/'+r.id+'/exchange',r.owner,{op:ex,part:15})));
assert(redeemed.every(x=>x.status===200));
snapshot=(await request('/rooms/'+r.id,r.owner)).data;assert.equal(snapshot.owned[15],0);assert.equal(snapshot.owned[9],1);assert.equal(snapshot.left.reduce((a,b)=>a+b,0),0);
assert.equal((await request('/rooms/'+r.id+'/exchange',r.guest,{op:id(),part:15})).status,409);
// 整池守恒，两个玩家都收到自己的份额。
const f=await room();await request('/rooms/'+f.id+'/join',f.invite,{player:f.guest,name:'乙'});
for(let i=0;i<433;i++){let res=await request('/rooms/'+f.id+'/draw',i%2?f.guest:f.owner,{op:id(),count:10});assert.equal(res.status,200)}
for(let i=0;i<8;i++)assert.equal((await request('/rooms/'+f.id+'/draw',i%2?f.guest:f.owner,{op:id(),count:1})).status,200);
const sa=(await request('/rooms/'+f.id,f.owner)).data,sb=(await request('/rooms/'+f.id,f.guest)).data;
assert(sa.left.every(x=>x===0));assert(CATALOG.every((p,i)=>sa.owned[i]+sb.owned[i]===p[1]));assert.equal(sa.coins+sb.coins,2*999999999-4338*49);
console.log('PASS: double join, authentication, CORS, duplicate requests, 12 concurrent draws, last-item race, exchange idempotency, full 4338-item conservation.');
