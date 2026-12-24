export const CATALOG = [
 ['午夜探戈',1],['云间樱语',4],['水晶喷泉',5],['梦飞船',10],['天鹅乐盒',15],['梦幻星球',20],
 ['私人飞机',25],['法拉利',30],['皇冠',40],['甜蜜婚纱',50],['钻戒',60],['幻羽尾戒',80],
 ['飞机碎片',500,6,50],['法拉利碎片',400,7,30],['皇冠碎片',400,8,20],['婚纱碎片',400,9,10],['钻戒碎片',400,10,10],
 ['暴击号角',90],['借分罗盘',158],['迷云幻雾',150],['暗黑月饼',200],['棉花糖',300],['棒棒糖',1000],
];
export const TOTAL=CATALOG.reduce((n,p)=>n+p[1],0);
const SECRET=/^[0-9a-f]{64}$/;
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COINS=999999999, PRICE=49;
const sum=a=>a.reduce((x,y)=>x+y,0);
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const cleanName=(value,other='玩家')=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,16)||other:other;
async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join('')}
function player(auth,name){return {auth,name,coins:COINS,owned:CATALOG.map(()=>0)}}
function ticket(total){const v=new Uint32Array(1),limit=4294967296-4294967296%total;do{crypto.getRandomValues(v)}while(v[0]>=limit);return v[0]%total}
const countLeft=data=>sum(data.left);
function seat(data,auth){const i=data.players.findIndex(p=>p.auth===auth);if(i<0)fail(403,'此个人入口无权访问该房间，请使用你保存的个人入口。');return i}
export function snapshot(row,me,receipt=null){
 const r=JSON.parse(row.data),p=r.players[me];
 return {room:row.id,revision:row.revision,created:r.created,me,members:r.players.map((p,i)=>({name:p.name,mine:i===me})),
  coins:p.coins,left:r.left,owned:p.owned,log:r.log.filter(e=>e.actor===me),roomLog:r.log,receipt};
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
  const url=new URL(req.url),path=url.pathname;
  if(path==='/api/health'&&req.method==='GET')return json({ok:true,version:1,total:TOTAL,capacity:2});
  if(!['POST','GET'].includes(req.method))fail(405,'不支持此操作。');
  const db=binding.withSession?binding.withSession('first-primary'):binding;
  const raw=bearer(req),auth=await hash(raw);
  if(path==='/api/rooms'&&req.method==='POST'){
   const b=await bodyOf(req);
   if(!ID.test(b.id||'')||!SECRET.test(b.invite||'')||b.invite===raw)fail(400,'房间凭证格式不正确。');
   const invite=await hash(b.invite);
   const old=await db.prepare('SELECT id, revision, data FROM rooms WHERE id = ?').bind(b.id).first();
   if(old){const r=JSON.parse(old.data);if(r.players[0].auth!==auth||r.invite!==invite)fail(409,'房间编号已使用。');return json(snapshot(old,0));}
   const ip=req.headers.get('cf-connecting-ip');
   if(ip){
    const key=(await hash(ip))+':'+Math.floor(Date.now()/3600000);
    const budget=await db.prepare('INSERT INTO create_limits (key,count) VALUES (?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<15 RETURNING count').bind(key).first();
    if(!budget)fail(429,'创建房间过于频繁，请稍后再试。');
   }
   const r={created:Date.now(),invite,left:CATALOG.map(p=>p[1]),players:[player(auth,cleanName(b.name,'玩家一'))],log:[]};
   await db.prepare('INSERT INTO rooms (id,revision,data) VALUES (?,0,?) ON CONFLICT(id) DO NOTHING').bind(b.id,JSON.stringify(r)).run();
   const row=await getRow(db,b.id),saved=JSON.parse(row.data);
   if(saved.players[0].auth!==auth||saved.invite!==invite)fail(409,'房间编号已使用。');
   return json(snapshot(row,0));
  }
  const m=path.match(/^\/api\/rooms\/([^/]+)(?:\/(join|draw|exchange))?$/);
  if(!m||!ID.test(m[1]))fail(404,'接口不存在。');
  const id=m[1],action=m[2];
  if(!action&&req.method==='GET'){
   const row=await getRow(db,id),me=seat(JSON.parse(row.data),auth);
   if(url.searchParams.get('version')===String(row.revision))return json({unchanged:true,revision:row.revision});
   return json(snapshot(row,me));
  }
  if(req.method!=='POST')fail(405,'不支持此操作。');
  const b=await bodyOf(req);
  if(action==='join'){
   if(!SECRET.test(b.player||'')||b.player===raw)fail(400,'个人凭证格式不正确。');
   const guest=await hash(b.player);
   return json(await mutate(db,id,r=>{
    if(r.invite!==auth)fail(403,'邀请链接不正确。');
    if(r.players.length===2){if(r.players[1].auth===guest)return {readonly:true,me:1};fail(409,'房间已有两人。请使用你自己的个人入口返回。');}
    if(r.players[0].auth===guest)fail(400,'请为第二位玩家使用独立的个人入口。');
    r.players.push(player(guest,cleanName(b.name,'玩家二')));return {me:1};
   }));
  }
  if(!['draw','exchange'].includes(action))fail(404,'接口不存在。');
  if(!ID.test(b.op||''))fail(400,'请求编号不正确。');
  return json(await mutate(db,id,r=>{
   const me=seat(r,auth),p=r.players[me];
   const old=r.log.find(e=>e.op===b.op&&e.actor===me);
   if(old){if(old.type!==action||(action==='draw'&&old.ids.length!==b.count)||(action==='exchange'&&old.part!==b.part))fail(409,'同一请求编号不能用于不同操作。');return {readonly:true,me,receipt:old};}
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
   }else{
    const recipe=Number.isInteger(b.part)?CATALOG[b.part]:null;
    if(!recipe||recipe.length!==4)fail(400,'碎片种类不正确。');
    if(p.owned[b.part]<recipe[3])fail(409,'碎片不足，请刷新后再试。');
    p.owned[b.part]-=recipe[3];p.owned[recipe[2]]++;
    event={op:b.op,time:Date.now(),type:'exchange',actor:me,name:p.name,part:b.part,amount:recipe[3],id:recipe[2]};
   }
   r.log.unshift(event);return {me,receipt:event};
  }));
 }catch(e){return json({error:e.status?e.message:'服务暂时不可用，请稍后用原请求重试。'},e.status||503)}
}
