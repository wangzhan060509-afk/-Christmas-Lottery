export const CATALOG = [
 ['午夜探戈',1],['云间樱语',4],['水晶喷泉',5],['梦飞船',10],['天鹅乐盒',15],['梦幻星球',20],
 ['私人飞机',25],['法拉利',30],['皇冠',40],['甜蜜婚纱',50],['钻戒',60],['幻羽尾戒',80],
 ['飞机碎片',500,6,50],['法拉利碎片',400,7,30],['皇冠碎片',400,8,20],['婚纱碎片',400,9,10],['钻戒碎片',400,10,10],
 ['暴击号角',90],['借分罗盘',158],['迷云幻雾',150],['暗黑月饼',200],['棉花糖',300],['棒棒糖',1000],
];
export const CATALOG_V2 = [["午夜探戈",100],["云间樱语",60],["水晶喷泉",60],["梦飞船",140],["天鹅乐盒",410],["梦幻星球",140],["私人飞机",5],["法拉利",60],["皇冠",60],["甜蜜婚纱",410],["钻戒",410],["幻羽尾戒",410],["飞机碎片",300,6,100],["法拉利碎片",250,7,75],["皇冠碎片",250,8,60],["婚纱碎片",300,9,60],["钻戒碎片",300,10,60],["暴击号角",100],["借分罗盘",100],["迷云幻雾",5],["暗黑月饼",100],["棉花糖",180],["棒棒糖",385],["半夏幻旅",100],["夏夜蝶梦",100],["星河入梦",100],["沧澜星瓶",100],["琉月星栖",100],["杜蕾斯",100],["玉桂琼浆",60],["嫦娥奔月",5]];
// 新房间使用 v3；索引与 v2 相同，旧房间继续采用各自的固定库存。
const COUNTS_V3=[72,60,60,125,410,145,5,60,60,410,410,410,150,200,205,220,235,160,175,5,190,225,535,85,96,110,32,45,240,60,5];
export const CATALOG_V3=CATALOG_V2.map((p,i)=>[p[0],COUNTS_V3[i],...p.slice(2)]);
// 每件固定回收价（仅虚拟金币），包括所有碎片。服务端统一结算。
export const COIN_VALUES=[180,260,260,110,25,100,1200,260,260,25,25,25,12,10,8,6,6,80,70,1000,48,35,8,150,140,125,450,350,30,260,1500];
const versionOf=r=>[2,3].includes(r.catalogVersion)?r.catalogVersion:1;
const catalogByVersion=v=>v===3?CATALOG_V3:v===2?CATALOG_V2:CATALOG;
const catalogOf=r=>catalogByVersion(versionOf(r));
const requireClient=(r,cv)=>{if(cv<Math.max(versionOf(r),r.featureVersion||1))fail(409,'此房间需要新版页面，请刷新后再进入。')};
export const TOTAL=CATALOG.reduce((n,p)=>n+p[1],0);
const SECRET=/^[0-9a-f]{64}$/;
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COINS=999999999, PRICE=49;
const sum=a=>a.reduce((x,y)=>x+y,0);
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const cleanName=(value,other='玩家')=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,16)||other:other;
async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join('')}
function player(auth,name,catalog){return {auth,name,coins:COINS,owned:catalog.map(()=>0)}}
function ticket(total){const v=new Uint32Array(1),limit=4294967296-4294967296%total;do{crypto.getRandomValues(v)}while(v[0]>=limit);return v[0]%total}
const countLeft=data=>sum(data.left);
function seat(data,auth){const i=data.players.findIndex(p=>p.auth===auth);if(i<0)fail(403,'此个人入口无权访问该房间，请使用你保存的个人入口。');return i}
export function snapshot(row,me,receipt=null){
 const r=JSON.parse(row.data),p=r.players[me];
 return {room:row.id,revision:row.revision,catalogVersion:versionOf(r),created:r.created,me,members:r.players.map((p,i)=>({name:p.name,mine:i===me,seat:i})),
  coins:p.coins,left:r.left,owned:p.owned,coinValues:COIN_VALUES.slice(0,r.left.length),log:r.log.filter(e=>e.actor===me||(e.type==='gift'&&e.to===me)),roomLog:r.log,receipt};
}
async function getRow(db,id){const row=await db.prepare('SELECT id, revision, data FROM rooms WHERE id = ?').bind(id).first();if(!row)fail(404,'没有找到房间，请检查邀请链接。');return row}
async function mutate(db,id,fn){
 for(let attempt=0;attempt<16;attempt++){
  const row=await getRow(db,id),r=JSON.parse(row.data);
  const result=fn(r);
  if(result.readonly)return snapshot(row,result.me,result.receipt);
  const next=JSON.stringify(r);
  const updated=await db.prepare('UPDATE rooms SET data = ?, revision = revision + 1 WHERE id = ? AND revision = ? RETURNING revision').bind(next,id,row.revision).first();
  if(updated)return snapshot({id,revision:updated.revision,data:next},result.me,result.receipt);
 }
 fail(409,'另一位正在操作，请用原请求重试。');
}
async function bodyOf(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'请使用 JSON 请求。');
 if(Number(request.headers.get('content-length'))>4096)fail(413,'请求过大。');
 const text=await request.text();if(text.length>4096)fail(413,'请求过大。');
 let v;try{v=JSON.parse(text)}catch{fail(400,'请求格式不正确。')}
 if(!v||typeof v!=='object'||Array.isArray(v))fail(400,'请求格式不正确。');return v;
}
function bearer(req){const v=req.headers.get('authorization')?.replace(/^Bearer /,'');if(!SECRET.test(v||''))fail(401,'需要有效的个人入口。');return v}
function cors(req){
 const origin=req.headers.get('origin');
 const self=new URL(req.url).origin;
 const allowed=origin==='https://wangzhan060509-afk.github.io'||origin===self;
 return {origin,allowed};
}
export async function handleAPI(req,binding){
 const {origin,allowed}=cors(req);
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
 if(allowed)Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'});
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
 try{
  if(origin&&!allowed)fail(403,'此来源不能访问共享奖池。');
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  const url=new URL(req.url),path=url.pathname,cv=Number(url.searchParams.get('cv'))===3?3:Number(url.searchParams.get('cv'))===2?2:1;
  if(path==='/api/health'&&req.method==='GET')return json({ok:true,version:cv,total:sum(catalogByVersion(cv).map(p=>p[1])),capacity:2});
  if(!['POST','GET'].includes(req.method))fail(405,'不支持此操作。');
  const db=binding.withSession?binding.withSession('first-primary'):binding;
  const raw=bearer(req),auth=await hash(raw);
  if(path==='/api/rooms'&&req.method==='POST'){
   const b=await bodyOf(req);
   if(!ID.test(b.id||'')||!SECRET.test(b.invite||'')||b.invite===raw)fail(400,'房间凭证格式不正确。');
   const invite=await hash(b.invite);
   const old=await db.prepare('SELECT id, revision, data FROM rooms WHERE id = ?').bind(b.id).first();
   if(old){const r=JSON.parse(old.data);requireClient(r,cv);if(r.players[0].auth!==auth||r.invite!==invite)fail(409,'房间编号已使用。');return json(snapshot(old,0));}
   const ip=req.headers.get('cf-connecting-ip');
   if(ip){
    const key=(await hash(ip))+':'+Math.floor(Date.now()/3600000);
    const budget=await db.prepare('INSERT INTO create_limits (key,count) VALUES (?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<15 RETURNING count').bind(key).first();
    if(!budget)fail(429,'创建房间过于频繁，请稍后再试。');
   }
   const catalog=catalogByVersion(cv);
   const r={catalogVersion:cv,created:Date.now(),invite,left:catalog.map(p=>p[1]),players:[player(auth,cleanName(b.name,'玩家一'),catalog)],log:[]};
   await db.prepare('INSERT INTO rooms (id,revision,data) VALUES (?,0,?) ON CONFLICT(id) DO NOTHING').bind(b.id,JSON.stringify(r)).run();
   const row=await getRow(db,b.id),saved=JSON.parse(row.data);
   requireClient(saved,cv);
   if(saved.players[0].auth!==auth||saved.invite!==invite)fail(409,'房间编号已使用。');
   return json(snapshot(row,0));
  }
  const m=path.match(/^\/api\/rooms\/([^/]+)(?:\/(join|draw|exchange|gift|recycle))?$/);
  if(!m||!ID.test(m[1]))fail(404,'接口不存在。');
  const id=m[1],action=m[2];
  if(!action&&req.method==='GET'){
   const row=await getRow(db,id),r=JSON.parse(row.data);requireClient(r,cv);const me=seat(r,auth);
   if(url.searchParams.get('version')===String(row.revision))return json({unchanged:true,revision:row.revision});
   return json(snapshot(row,me));
  }
  if(req.method!=='POST')fail(405,'不支持此操作。');
  const b=await bodyOf(req);
  if(action==='join'){
   if(!SECRET.test(b.player||'')||b.player===raw)fail(400,'个人凭证格式不正确。');
   const guest=await hash(b.player);
   return json(await mutate(db,id,r=>{
    requireClient(r,cv);
    if(r.invite!==auth)fail(403,'邀请链接不正确。');
    if(r.players.length===2){if(r.players[1].auth===guest)return {readonly:true,me:1};fail(409,'房间已有两人。请使用你自己的个人入口返回。');}
    if(r.players[0].auth===guest)fail(400,'请为第二位玩家使用独立的个人入口。');
    r.players.push(player(guest,cleanName(b.name,'玩家二'),catalogOf(r)));return {me:1};
   }));
  }
  if(!['draw','exchange','gift','recycle'].includes(action))fail(404,'接口不存在。');
  if(['gift','recycle'].includes(action)&&cv<3)fail(409,'请刷新页面后使用赠送和回收功能。');
  if(!ID.test(b.op||''))fail(400,'请求编号不正确。');
  return json(await mutate(db,id,r=>{
   requireClient(r,cv);
   const me=seat(r,auth),p=r.players[me];
   const old=r.log.find(e=>e.op===b.op&&e.actor===me);
   if(old){if(old.type!==action||(action==='draw'&&old.ids.length!==b.count)||(action==='exchange'&&old.part!==b.part)||(['gift','recycle'].includes(action)&&(old.id!==b.item||old.amount!==b.amount||(action==='gift'&&old.to!==b.to))))fail(409,'同一请求编号不能用于不同操作。');return {readonly:true,me,receipt:old};}
   let event;
   if(action==='draw'){
    if(![1,10].includes(b.count))fail(400,'只支持单抽或十连抽。');
    const cost=b.count*PRICE;if(countLeft(r)<b.count)fail(409,'共享奖池剩余数量不足，请刷新后再试。');
    if(p.coins<cost)fail(409,'金币不足。');
    const ids=[];
    for(let i=0;i<b.count;i++){
     let roll=ticket(countLeft(r));const index=r.left.findIndex(n=>(roll-=n)<0);
     r.left[index]--;p.owned[index]++;ids.push(index);
    }
    p.coins-=cost;
    event={op:b.op,time:Date.now(),type:'draw',actor:me,name:p.name,ids,cost,balance:p.coins};
   }else if(action==='exchange'){
    const recipe=Number.isInteger(b.part)?catalogOf(r)[b.part]:null;
    if(!recipe||recipe.length!==4)fail(400,'碎片种类不正确。');
    if(p.owned[b.part]<recipe[3])fail(409,'碎片不足，请刷新后再试。');
    p.owned[b.part]-=recipe[3];p.owned[recipe[2]]++;
    event={op:b.op,time:Date.now(),type:'exchange',actor:me,name:p.name,part:b.part,amount:recipe[3],id:recipe[2]};
   }
   else {
    if(!Number.isInteger(b.item)||!catalogOf(r)[b.item]||!Number.isSafeInteger(b.amount)||b.amount<1)fail(400,'奖品或数量不正确。');
    if(p.owned[b.item]<b.amount)fail(409,'背包数量不足，请刷新后再试。');
    if(action==='gift'){
     if(!Number.isInteger(b.to)||b.to===me||!r.players[b.to])fail(400,'只能赠送给当前房间的另一位玩家。');
     const receiver=r.players[b.to];
     p.owned[b.item]-=b.amount;
     receiver.owned[b.item]+=b.amount;
     event={op:b.op,time:Date.now(),type:'gift',actor:me,name:p.name,to:b.to,toName:receiver.name,id:b.item,amount:b.amount};
    }else{
     const gain=COIN_VALUES[b.item]*b.amount;
     if(!Number.isSafeInteger(p.coins+gain))fail(409,'金币余额已达上限。');
     p.owned[b.item]-=b.amount;p.coins+=gain;
     event={op:b.op,time:Date.now(),type:'recycle',actor:me,name:p.name,id:b.item,amount:b.amount,gain,balance:p.coins};
    }
    r.featureVersion=3;
   }
   r.log.unshift(event);return {me,receipt:event};
  }));
 }catch(e){return json({error:e.status?e.message:'服务暂时不可用，请稍后用原请求重试。'},e.status||503)}
}
