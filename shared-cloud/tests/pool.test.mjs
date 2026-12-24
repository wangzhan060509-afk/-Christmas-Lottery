import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { handleAPI,CATALOG,CATALOG_V2,CATALOG_V3,COIN_VALUES,TOTAL } from '../api/pool.mjs';
const sql=new DatabaseSync(':memory:');
for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')))sql.exec(readFileSync('migrations/'+file,'utf8'));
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

// New clients select v2; unversioned persisted rooms retain exact v1 indices.
const total=a=>a.reduce((n,x)=>n+x,0);
const oldRoom=await room();
const oldRow=JSON.parse(sql.prepare('SELECT data FROM rooms WHERE id=?').get(oldRoom.id).data);
delete oldRow.catalogVersion;
sql.prepare('UPDATE rooms SET data=? WHERE id=?').run(JSON.stringify(oldRow),oldRoom.id);
assert.equal((await request('/rooms/'+oldRoom.id+'?cv=2',oldRoom.owner)).data.catalogVersion,1);
const oldDraw=await request('/rooms/'+oldRoom.id+'/draw?cv=2',oldRoom.owner,{op:id(),count:1});
assert.equal(total(oldDraw.data.left),4337);
assert.equal(oldDraw.data.owned.length,23);
assert.equal((await request('/health?cv=2')).data.total,5200);
const v={id:id(),owner:secret(),invite:secret(),guest:secret()};
const check=await request('/rooms?cv=2',v.owner,{id:v.id,invite:v.invite,name:'测试甲'});
assert.equal(check.status,200);assert.equal(check.data.catalogVersion,2);assert.equal(total(check.data.left),5200);
assert.equal(check.data.left.length,31);
assert.equal((await request('/rooms/'+v.id,v.owner)).status,409);
assert.equal((await request('/rooms/'+v.id+'/join',v.invite,{player:v.guest,name:'测试乙'})).status,409);
assert.equal((await request('/rooms/'+v.id+'/join?cv=2',v.invite,{player:v.guest,name:'测试乙'})).status,200);
const one=await request('/rooms/'+v.id+'/draw?cv=2',v.owner,{op:id(),count:1});
assert.equal(total(one.data.left),5199);
const tenOp=id();
const ten=await request('/rooms/'+v.id+'/draw?cv=2',v.guest,{op:tenOp,count:10});
assert.equal(total(ten.data.left),5189);
assert.equal((await request('/rooms/'+v.id+'/draw?cv=2',v.guest,{op:tenOp,count:10})).data.receipt.op,tenOp);
const a=await request('/rooms/'+v.id+'?cv=2',v.owner);
const b=await request('/rooms/'+v.id+'?cv=2',v.guest);
assert.deepEqual(a.data.left,b.data.left);
assert.equal(total(a.data.owned),1);assert.equal(total(b.data.owned),10);
assert.equal(a.data.coins,999999950);assert.equal(b.data.coins,999999509);
assert.equal(a.data.roomLog.length,2);
assert.equal(CATALOG_V2.reduce((n,p)=>n+p[1],0),5200);
let vr=JSON.parse(sql.prepare('SELECT data FROM rooms WHERE id=?').get(v.id).data);
vr.players[0].owned[12]=99;
sql.prepare('UPDATE rooms SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(vr),v.id);
assert.equal((await request('/rooms/'+v.id+'/exchange?cv=2',v.owner,{op:id(),part:12})).status,409);
vr.players[0].owned[12]=100;
sql.prepare('UPDATE rooms SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(vr),v.id);
const ex2=await request('/rooms/'+v.id+'/exchange?cv=2',v.owner,{op:id(),part:12});
assert.equal(ex2.status,200);assert.equal(ex2.data.owned[12],0);assert.equal(ex2.data.receipt.amount,100);
assert.equal(total(ex2.data.left),5189);
console.log('PASS: v2 5200→5199→5189, separate backpacks and balances, repeat idempotency, v1 legacy compatibility, old-client guard, harder fragment exchange.');

// v3: distinct configurable counts and atomic gift/recycle operations.
assert.equal(total(CATALOG_V3.map(p=>p[1])),5200);
assert.equal(CATALOG_V3.length,31);
assert.deepEqual([6,19,30].map(i=>CATALOG_V3[i][1]),[5,5,5]);
assert.deepEqual([1,2,7,8,29].map(i=>CATALOG_V3[i][1]),Array(5).fill(60));
assert.deepEqual([4,9,10,11].map(i=>CATALOG_V3[i][1]),Array(4).fill(410));
const fixed=new Set([6,19,30,1,2,7,8,29,4,9,10,11]);
const adjustable=CATALOG_V3.filter((_,i)=>!fixed.has(i)).map(p=>p[1]);
assert.equal(new Set(adjustable).size,adjustable.length);
assert.equal(COIN_VALUES.length,31);assert(COIN_VALUES.every(n=>Number.isInteger(n)&&n>0));
const v3={id:id(),owner:secret(),invite:secret(),guest:secret()};
const p3='/rooms/'+v3.id;
const create3=await request('/rooms?cv=3',v3.owner,{id:v3.id,invite:v3.invite,name:'甲'});
assert.equal(create3.status,200);assert.equal(create3.data.catalogVersion,3);assert.equal(total(create3.data.left),5200);
assert.equal((await request(p3+'?cv=2',v3.owner)).status,409);
assert.equal((await request(p3+'/join?cv=3',v3.invite,{player:v3.guest,name:'乙'})).status,200);
const first=await request(p3+'/draw?cv=3',v3.owner,{op:id(),count:10});assert.equal(total(first.data.left),5190);
let seed=JSON.parse(sql.prepare('SELECT data FROM rooms WHERE id=?').get(v3.id).data);
const item=22,part=12,base=seed.players[0].owned[item];
seed.players[0].owned[item]+=10;seed.players[0].owned[part]+=5;
sql.prepare('UPDATE rooms SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(seed),v3.id);
const giftOp=id(),giftBody={op:giftOp,item,amount:4,to:1};
const gifts=await Promise.all(Array.from({length:6},()=>request(p3+'/gift?cv=3',v3.owner,giftBody)));
assert(gifts.every(x=>x.status===200));assert(gifts.every(x=>x.data.receipt.op===giftOp));
let mine=(await request(p3+'?cv=3',v3.owner)).data,other=(await request(p3+'?cv=3',v3.guest)).data;
assert.equal(mine.owned[item],base+6);assert.equal(other.owned[item],4);
assert.equal(other.log.filter(e=>e.type==='gift'&&e.to===1).length,1);
assert.equal(mine.coins,999999509);assert.equal(other.coins,999999999);assert.equal(total(mine.left),5190);
assert.equal((await request(p3+'/gift?cv=3',v3.owner,{...giftBody,amount:3})).status,409);
assert.equal((await request(p3+'/gift?cv=3',v3.owner,{op:id(),item,amount:1,to:0})).status,400);
assert.equal((await request(p3+'/gift?cv=3',v3.owner,{op:id(),item,amount:1,to:2})).status,400);
assert.equal((await request(p3+'/gift?cv=3',v3.owner,{op:id(),item,amount:-1,to:1})).status,400);
assert.equal((await request(p3+'/gift?cv=3',secret(),{op:id(),item,amount:1,to:1})).status,403);
// Competing gift and recycle of the four received items: only one wins.
const races=await Promise.all([
 request(p3+'/gift?cv=3',v3.guest,{op:id(),item,amount:4,to:0}),
 request(p3+'/recycle?cv=3',v3.guest,{op:id(),item,amount:4})
]);
assert.deepEqual(races.map(x=>x.status).sort(),[200,409]);
const recycleBody={op:id(),item:part,amount:5};
const recycled=await Promise.all(Array.from({length:6},()=>request(p3+'/recycle?cv=3',v3.owner,recycleBody)));
assert(recycled.every(x=>x.status===200));assert.equal(recycled[0].data.receipt.gain,5*COIN_VALUES[part]);
mine=(await request(p3+'?cv=3',v3.owner)).data;
assert.equal(mine.coins,999999509+5*COIN_VALUES[part]);assert.equal(mine.log.filter(e=>e.type==='recycle').length,1);
assert.equal(total(mine.left),5190);
assert.equal((await request(p3+'/recycle?cv=3',v3.owner,{op:id(),item:part,amount:999})).status,409);
assert.equal((await request(p3+'/recycle?cv=3',v3.owner,{...recycleBody,amount:4})).status,409);
// v3 client continues legacy rooms, but after a gift/recycle legacy clients need refresh.
let legacyData=JSON.parse(sql.prepare('SELECT data FROM rooms WHERE id=?').get(v.id).data);
legacyData.players[0].owned[22]=3;
sql.prepare('UPDATE rooms SET data=?,revision=revision+1 WHERE id=?').run(JSON.stringify(legacyData),v.id);
assert.equal((await request('/rooms/'+v.id+'/gift?cv=3',v.owner,{op:id(),item:22,amount:2,to:1})).status,200);
assert.equal((await request('/rooms/'+v.id+'?cv=2',v.owner)).status,409);
assert.equal((await request('/rooms/'+v.id+'?cv=3',v.owner)).data.catalogVersion,2);
console.log('PASS: v3 5200, differentiated stock, atomic gift and recycle, quantity/auth checks, duplicate handling, gift/recycle race, receiving record, legacy room support.');
