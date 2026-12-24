'use strict';
// 沿用原来的奖品顺序，双人房间使用独立云端存档。
const CLOUD_URL=location.hostname==='wangzhan060509-afk.github.io'?'https://snow-night-shared-pool-wang.curiousrose.chatgpt.site':location.origin;
const ROOM_KEY='snow-night.shared.v1';
const ARCHIVE_KEY=ROOM_KEY+'.last-room';
let session=null, connected=false, busy=false, revision=-1, roomInfo=null, roomLog=[], lastSync=0;
const INITIAL_COINS=999999999;
const PRICE=49;
// [文件名（不含 .png），初始库存，兑换目标，所需碎片]。须与服务端奖品顺序一致。
const legacyCatalog=[
  ['午夜探戈',1], ['云间樱语',4], ['水晶喷泉',5],
  ['梦飞船',10], ['天鹅乐盒',15], ['梦幻星球',20],
  ['私人飞机',25], ['法拉利',30], ['皇冠',40],
  ['甜蜜婚纱',50], ['钻戒',60], ['幻羽尾戒',80],
  ['飞机碎片',500,'私人飞机',50], ['法拉利碎片',400,'法拉利',30], ['皇冠碎片',400,'皇冠',20],
  ['婚纱碎片',400,'甜蜜婚纱',10], ['钻戒碎片',400,'钻戒',10], ['暴击号角',90],
  ['借分罗盘',158], ['迷云幻雾',150], ['暗黑月饼',200],
  ['棉花糖',300], ['棒棒糖',1000]
];
const modernCatalog=[["午夜探戈",100],["云间樱语",60],["水晶喷泉",60],["梦飞船",140],["天鹅乐盒",410],["梦幻星球",140],["私人飞机",5],["法拉利",60],["皇冠",60],["甜蜜婚纱",410],["钻戒",410],["幻羽尾戒",410],["飞机碎片",300,"私人飞机",100],["法拉利碎片",250,"法拉利",75],["皇冠碎片",250,"皇冠",60],["婚纱碎片",300,"甜蜜婚纱",60],["钻戒碎片",300,"钻戒",60],["暴击号角",100],["借分罗盘",100],["迷云幻雾",5],["暗黑月饼",100],["棉花糖",180],["棒棒糖",385],["半夏幻旅",100],["夏夜蝶梦",100],["星河入梦",100],["沧澜星瓶",100],["琉月星栖",100],["杜蕾斯",100],["玉桂琼浆",60],["嫦娥奔月",5]];
const revisedCounts=[72,60,60,125,410,145,5,60,60,410,410,410,150,200,205,220,235,160,175,5,190,225,535,85,96,110,32,45,240,60,5];
const revisedCatalog=modernCatalog.map((p,i)=>[p[0],revisedCounts[i],...p.slice(2)]);
let catalogVersion=3,catalog=revisedCatalog,prizes=[],recipes=[],cards=[];
const sortedPrizes=()=>[...prizes].sort((a,b)=>a.total-b.total||a.i-b.i);
let coinValues=[];
const images={};
function configureCatalog(version){
  catalogVersion=[2,3].includes(version)?version:1;
  catalog=catalogVersion===3?revisedCatalog:catalogVersion===2?modernCatalog:legacyCatalog;
  prizes=catalog.map(([name,total,target,need],i)=>({
    i,name,total,need,target:catalog.findIndex(row=>row[0]===target),
    image:images[name] || 'assets/'+(catalogVersion>=2?'items-v2':'items')+'/'+name+(catalogVersion>=2?'.webp':'.png')
  }));
  recipes=prizes.filter(p=>p.need).sort((a,b)=>a.need-b.need);
}
configureCatalog(3);
const poolTotal=()=>prizes.reduce((n,p)=>n+p.total,0);
const $=id=>document.getElementById(id);
const dialog=document.querySelector('dialog');
const fmt=n=>n.toLocaleString('en-US');
const initial=()=>prizes.map(p=>p.total);
const fresh=()=>({coins:INITIAL_COINS,left:initial(),owned:prizes.map(()=>0),log:[]});
let state=fresh(), local=true;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const remaining=()=>state.left.reduce((a,b)=>a+b,0);
const odds=i=>(remaining()?100*state.left[i]/remaining():0).toFixed(3)+'%';
const canTrade=p=>p.need>0 && p.target>=0 && state.owned[p.i]>=p.need;
function element(tag,cls='',text=''){
  const e=document.createElement(tag);
  e.className=cls;
  if(text!=='')e.textContent=text;
  return e;
}
function art(i){
  const frame=element('i','art');
  const img=element('img');
  img.alt='';
  img.src=prizes[i].image;
  img.draggable=false;
  frame.append(img);
  return frame;
}
function show(title,children,extra){
  $('title').textContent=title;
  $('content').replaceChildren(...children);
  if(!local)$('content').append(element('p','notice','浏览器无法记住个人入口，请在房间中保存自己的入口链接，以便找回云端进度。'));
  const close=element('button','','关闭');
  close.onclick=()=>dialog.close();
  $('options').replaceChildren(close);
  if(extra){
    const action=element('button','',extra[0]);
    action.onclick=extra[1];
    $('options').append(action);
  }
  if(!dialog.open)dialog.showModal();
  $('content').scrollTop=0;
  close.focus({preventScroll:true});
}
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
function result(i,order=0,withCount=false){
  const node=element('div','result');
  node.style.setProperty('--wait',order*85+'ms');
  node.append(art(i),element('div','',prizes[i].name));
  if(withCount)node.append(element('div','owned','已拥有 ×'+state.owned[i]));
  return node;
}
function details(p){
  const i=p.i;
  const recipe=p.need?p:recipes.find(r=>r.target===i);
  const list=[result(i,0,true),element('div','','库存 '+state.left[i]+' / '+p.total+'　概率 '+odds(i))];
  if(recipe)list.push(element('div','',recipe.need+' 片'+recipe.name+'可兑换 1 件'+prizes[recipe.target].name));
  if(state.owned[i]>0)list.push(actionButton('查看我的奖品',()=>bagDetails(p)));
  show(p.name,list,recipe?['碎片兑换',exchangeList]:null);
}
function rebuildCards(){
  $('grid').replaceChildren();
  cards=prizes.map(p=>{
  const card=element('button','card');
  const label=element('div','ribbon');
  const count=element('div','count');
  label.append(element('span','',p.name));
  card.append(art(p.i),label,count);
  card.onclick=()=>details(p);
  return {card,count};
  });
  $('grid').append(...sortedPrizes().map(p=>cards[p.i].card));
}
rebuildCards();
function render(){
  const n=remaining();
  $('balance').textContent=fmt(state.coins);
  $('wallet').ariaLabel='剩余金币 '+fmt(state.coins);
  $('remaining').textContent='剩余：'+n;
  for(const [key,count] of [['one',1],['ten',10]]){
    const btn=$(key);
    const reason=!connected?'请先连接共享房间':busy?'正在抽取':session?.pending?'请先确认上一次操作结果':n<count?'奖池库存不足':state.coins<count*PRICE?'金币不足':'';
    btn.disabled=!!reason;
    btn.title=reason;
  }
  const ready=recipes.filter(canTrade).length;
  $('ready').hidden=!ready;
  $('ready').textContent=String(ready);
  cards.forEach(({card,count},i)=>{
    card.className='card'+(state.left[i]?'':' empty');
    count.textContent=state.left[i]+'/'+prizes[i].total;
  });
}
// 剩余成品和碎片都按份抽取，整批预检后再更新账户。
async function draw(count){
 if(bagVisible||dialog.open||busy||!connected||session?.pending||![1,10].includes(count))return;
 await submit('draw',{count});
}
function exchangeList(){
  const list=[element('p','summary','每次兑换 1 件，仅扣除对应碎片。')];
  for(const p of recipes){
    const target=prizes[p.target];
    const amount=state.owned[p.i];
    const row=element('div','trade'+(canTrade(p)?' full':''));
    const info=element('div');
    const track=element('div','track');
    const fill=element('i');
    fill.style.width=Math.min(100,amount/p.need*100)+'%';
    track.append(fill);
    info.append(element('strong','',target.name+' ×1'),
      element('div','progress',p.name+' '+amount+'/'+p.need),track,
      element('div','progress',canTrade(p)?'可兑换 '+Math.floor(amount/p.need)+' 件':'还差 '+(p.need-amount)+' 片'));
    const button=element('button','','兑换');
    button.disabled=!canTrade(p)||busy||!connected||!!session?.pending;
    button.ariaLabel='兑换'+target.name;
    button.onclick=()=>confirmTrade(p);
    row.append(art(target.i),info,button);
    list.push(row);
  }
  show('碎片兑换',list,['兑换记录',()=>historyList(true)]);
}
function confirmTrade(p){
 if(!canTrade(p)||busy||session?.pending||!connected)return;
 const output=prizes[p.target];
 show('确认兑换',[result(output.i),element('div','','消耗 '+p.name+' ×'+p.need+'，兑换后剩余 '+(state.owned[p.i]-p.need)+' 片。')],['确认兑换',async()=>{
   if(busy||session?.pending)return;
   await submit('exchange',{part:p.i});
 }]);
}
function historyList(onlyExchange=false,shared=false){
  const list=[];
  const source=onlyExchange?state.log.filter(e=>e.type==='exchange'):shared?roomLog:state.log;
  let loaded=0;
  const box=element('div','historyBody');
  function more(){
    const rows=source.slice(loaded,loaded+40);
    for(const entry of rows){
      const time=(shared?entry.name+' · ':'')+new Date(entry.time).toLocaleString('zh-CN',{hour12:false});
      const trade=entry.type==='exchange';
      const row=element('div','log'+(trade?' exchangeLog':''));
      if(trade){
        row.append(element('time','',time+' · 碎片兑换'),
          element('div','',prizes[entry.part].name+' ×'+entry.amount+' → '+prizes[entry.id].name+' ×1'));
      }else if(entry.type==='gift'){
        row.append(element('time','',time+' · '+(shared?'赠礼':entry.actor===roomInfo?.me?'送出礼物':'收到礼物')),
          element('div','',entry.name+' → '+entry.toName+'：'+prizes[entry.id].name+' ×'+entry.amount));
      }else if(entry.type==='recycle'){
        row.append(element('time','',time+' · 爆金币'),
          element('div','',prizes[entry.id].name+' ×'+entry.amount+' → +'+fmt(entry.gain)+' 金币'));
      }else{
        const counts=new Map();
        entry.ids.forEach(id=>counts.set(id,(counts.get(id)||0)+1));
        row.append(element('time','',time+' · '+(entry.ids.length===1?'单抽':'十连抽')+' · −'+entry.cost+' 金币'),
          element('div','',Array.from(counts,([id,n])=>prizes[id].name+' ×'+n).join('、')));
      }
      box.append(row);
    }
    loaded+=rows.length;
    if(loaded<source.length){
      const next=element('button','next','查看更多记录');
      next.onclick=()=>{next.remove();more()};
      box.append(next);
    }
  }
  more();
  list.push(source.length?box:element('div','','暂无'+(onlyExchange?'兑换':'操作')+'记录'));
  show(onlyExchange?'兑换记录':shared?'两人的抽奖与操作记录':'我的抽奖与操作记录',list,onlyExchange?['返回兑换',exchangeList]:shared?['只看我的',()=>historyList()]:['两人的记录',()=>historyList(false,true)]);
}
function pool(){
  const rows=sortedPrizes().map(p=>{
    const row=element('div','row');
    row.append(art(p.i),element('div','',p.name),element('span','',state.left[p.i]+' 份 · '+odds(p.i)));
    return row;
  });
  show('共享奖池 · 剩余 '+remaining(),rows);
}
$('rules').onclick=()=>show('活动说明',[
  '初始虚拟金币 '+fmt(INITIAL_COINS)+' 枚。单抽消耗 '+PRICE+' 枚，十连抽消耗 '+(10*PRICE)+' 枚。仅供个人娱乐，金币和奖品不可提现或兑换实物。',
  '此双人房间固定 '+fmt(poolTotal())+' 份库存。每份机会相同，抽出后移除，抽空后不补回。两人各自持有金币和背包。',
  '每份碎片计 1 片。通过「碎片兑换」合成对应奖品，不扣金币或奖池库存。兑换和抽奖均保存在云端。可在背包选择任意奖品赠送给同房好友，或按固定虚拟金币价格回收；赠礼和回收不改变奖池。',
  '活动日期仅作展示。每约 3 秒同步一次库存，开奖结果以服务端为准。请保存个人入口，以便换手机或清理浏览器后找回进度。'
].map(s=>element('p','',s)));
$('pool').onclick=pool;
$('one').onclick=()=>draw(1);
$('ten').onclick=()=>draw(10);
$('history').onclick=()=>historyList();
$('exchange').onclick=exchangeList;
for(let i=0;i<36;i++){
  const dot=element('i');
  const size=1.3+Math.random()*3.6;
  Object.assign(dot.style,{left:Math.random()*98+'%',width:size+'px',height:size+'px',
    opacity:.28+Math.random()*.6,animationDuration:6+Math.random()*10+'s',animationDelay:-Math.random()*17+'s'});
  $('snow').append(dot);
}
render();

// 背包显示自己的云端持有量。累计抽取只读本人的抽奖记录，兑换不计入抽取。
let bagVisible=false, bagMode='stock', bagGroup='all';
const groups=['all','gift','piece'];
const modes=['stock','draw'];
function canAct(){return connected&&!busy&&!session?.pending}
function otherMember(){return roomInfo?.members.find(m=>!m.mine)}
function actionButton(label,fn,disabled=false){
 const button=element('button','item-action',label);button.disabled=disabled;button.onclick=fn;return button;
}
function friendPanel(){
 const friend=otherMember(),view=element('div','friend-panel');
 if(!friend){
  view.append(element('p','summary','当前房间只有你。邀请另一位玩家即可互相赠送奖品。'),actionButton('邀请好友',roomPanel));
 }else{
  const member=element('div','friend-member');
  member.append(element('span','friend-avatar',friend.name.slice(0,1)),element('div','friend-name',friend.name),element('span','friend-tag','同房好友'));
  view.append(member,actionButton('送礼物',()=>chooseGift(friend),!canAct()));
  const logs=roomLog.filter(e=>e.type==='gift'&&(e.actor===roomInfo.me||e.to===roomInfo.me));
  view.append(element('h3','','赠礼记录'));
  if(!logs.length)view.append(element('p','summary','暂无赠礼记录'));
  for(const e of logs.slice(0,30)){
   const row=element('div','friend-record');
   row.append(bagImage(prizes[e.id]),element('div','',((e.actor===roomInfo.me?'送给 '+e.toName:'收到 '+e.name+' 的礼物')+' · '+prizes[e.id].name+' ×'+e.amount)),element('small','',new Date(e.time).toLocaleString('zh-CN',{hour12:false})));
   view.append(row);
  }
 }
 show('好友', [view],['刷新',async()=>{try{await sync(true);friendPanel()}catch(e){show('连接提示',[element('p','',e.message)])}}]);
}
function chooseGift(friend){
 const list=element('div','gift-selection');
 const owned=sortedPrizes().filter(p=>state.owned[p.i]>0);
 if(!owned.length)list.append(element('p','summary','背包还没有可赠送的奖品。'));
 for(const p of owned){
   const b=element('button','gift-choice');
   b.append(bagImage(p),element('span','',p.name),element('small','','×'+fmt(state.owned[p.i])));
   b.disabled=!canAct();b.onclick=()=>transferForm('gift',p,friendPanel);list.append(b);
 }
 show('送给 '+friend.name,[list],['返回好友',friendPanel]);
}
function transferForm(action,p,back=()=>bagDetails(p)){
 if(!canAct()||state.owned[p.i]<1)return;
 const friend=otherMember(),gift=action==='gift';
 if(gift&&!friend)return friendPanel();
 const box=element('div','transfer-form'),qty=element('input');
 qty.type='number';qty.min='1';qty.max=String(state.owned[p.i]);qty.step='1';qty.value='1';qty.inputMode='numeric';qty.id='transferQty';
 const label=element('label','','数量（持有 '+fmt(state.owned[p.i])+' 件）');label.htmlFor=qty.id;
 const max=actionButton('全部',()=>{qty.value=String(state.owned[p.i]);update()});
 const group=element('div','quantity-row');group.append(qty,max);
 const preview=element('p','transfer-preview'),error=element('p','transfer-error');
 const confirm=actionButton(gift?'确认赠送':'确认爆金币',async()=>{
   const n=Number(qty.value);
   if(!Number.isSafeInteger(n)||n<1||n>state.owned[p.i]||!canAct())return update();
   await submit(action,{item:p.i,amount:n,...(gift?{to:friend.seat}:{})});
 });
 function update(){
  const n=Number(qty.value),ok=Number.isSafeInteger(n)&&n>=1&&n<=state.owned[p.i]&&canAct();
  confirm.disabled=!ok;
  preview.textContent=ok?(gift?'赠送 '+friend.name+' · '+p.name+' ×'+fmt(n):'获得 +'+fmt(n*(coinValues[p.i]||0))+' 金币'):'';
  error.textContent=ok?'':'请输入有效数量，且不得超过当前持有量。';
 }
 qty.oninput=update;
 box.append(bagImage(p,'bag-icon'),element('strong','',p.name),label,group,preview,error,element('p','summary',gift?'确认后奖品直接进入对方背包。':'回收会消耗奖品，金币直接计入余额，无法撤回。'));
 show(gift?'赠送奖品':'爆金币',[box],['返回',back]);$('options').append(confirm);update();
}
function bagStats(){
  const drawn=prizes.map(()=>0), added=prizes.map(()=>0), spent=prizes.map(()=>0);
  for(const e of state.log){
    if(e.type==='exchange'){added[e.id]++;spent[e.part]+=e.amount}
    else if(Array.isArray(e.ids))for(const id of e.ids)drawn[id]++;
  }
  return {drawn,added,spent};
}
function bagImage(p,cls=''){
  const img=element('img',cls);
  img.src=p.image;img.alt='';img.draggable=false;
  return img;
}
function bagDetails(p){
  const {drawn,added,spent}=bagStats();
  const i=p.i;
  const line=(label,n)=>{
    const row=element('div','bag-data');
    row.append(element('span','',label),element('b','',fmt(n)));
    return row;
  };
  const contents=[bagImage(p,'bag-icon'),line('当前持有',state.owned[i]),line('累计抽到',drawn[i])];
  const recipe=p.need?p:recipes.find(r=>r.target===i);
  if(p.need){
    contents.push(line('兑换已消耗',spent[i]),element('p','summary',p.need+' 片可兑换 1 件'+prizes[p.target].name));
  }else if(recipe)contents.push(line('碎片兑换获得',added[i]));
  const actions=element('div','item-actions');
  const enabled=canAct()&&state.owned[i]>0;
  actions.append(actionButton('赠送好友',()=>transferForm('gift',p),!enabled||!otherMember()),
    actionButton('爆金币 · '+fmt(coinValues[i]||0)+'/件',()=>transferForm('recycle',p),!enabled||!coinValues[i]));
  contents.push(actions);
  if(!otherMember())contents.push(element('p','summary','另一位玩家加入房间后即可赠礼。'));
  show(p.name,contents,recipe?['碎片兑换',exchangeList]:null);
}
function renderBag(){
  const {drawn}=bagStats();
  const amount=bagMode==='draw'?drawn:state.owned;
  const list=prizes.filter(p=>bagGroup==='all'||(bagGroup==='piece'?!!p.need:!p.need));
  const total=counts=>list.reduce((sum,p)=>sum+counts[p.i],0);
  $('stockTotal').textContent=fmt(total(state.owned));
  $('drawTotal').textContent=fmt(total(drawn));
  for(const key of groups)$(key+'Tab').setAttribute('aria-pressed',String(key===bagGroup));
  for(const key of modes)$(key+'Mode').setAttribute('aria-pressed',String(key===bagMode));
  // 已获得的排前面，顺序稳定，空位保留图标便于查看未收集的奖品。
  list.sort((a,b)=>Number(amount[b.i]>0)-Number(amount[a.i]>0)||a.total-b.total||a.i-b.i);
  $('bagGrid').replaceChildren(...list.map(p=>{
    const qty=amount[p.i];
    const card=element('button','bag-item'+(qty?'':' uncollected'));
    const empty=bagMode==='draw'?'未抽到':drawn[p.i]?'已用完':'未拥有';
    card.append(bagImage(p),element('span','bag-name',p.name),element('span','bag-qty',qty?'×'+fmt(qty):empty));
    card.onclick=()=>bagDetails(p);
    return card;
  }));
}
function filterBag(group,mode){
  bagGroup=group;bagMode=mode;
  renderBag();
  $('bagScroll').scrollTop=0;
}
for(const key of groups)$(key+'Tab').onclick=()=>filterBag(key,bagMode);
for(const key of modes)$(key+'Mode').onclick=()=>filterBag(bagGroup,key);
function toggleBag(open){
  if(dialog.open)return;
  bagVisible=open;
  $('bag').hidden=!open;
  $('lobby').inert=open;
  $('controls').inert=open;
  $('wallet').hidden=open;
  if(open)filterBag('all','stock');
  $(open?'bagBack':'bagOpen').focus({preventScroll:true});
}
$('bagOpen').onclick=()=>toggleBag(true);
$('friends').onclick=friendPanel;
$('bagBack').onclick=()=>toggleBag(false);
$('bag').onkeydown=e=>{
  if(e.key==='Escape'&&!dialog.open)toggleBag(false);
};

// 云端房间。浏览器只保留个人入口和待确认请求，不决定库存或开奖结果。
const hex=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
const newId=()=>crypto.randomUUID();
let syncing=false,pollTimer=null;
function saveSession(){try{localStorage.setItem(ROOM_KEY,JSON.stringify(session));local=true}catch{local=false}}
function statusText(text,error=false){$('roomStatus').textContent=text;$('roomStatus').className=error?'net-error':''}
function applyState(data){
 if(data.unchanged){lastSync=Date.now();connected=true;render();return}
 if(data.revision<revision)return;
 const version=[2,3].includes(data.catalogVersion)?data.catalogVersion:1;
 if(version!==catalogVersion){configureCatalog(version);rebuildCards()}
 revision=data.revision;roomInfo=data;roomLog=data.roomLog;coinValues=data.coinValues||[];
 state={coins:data.coins,left:data.left,owned:data.owned,log:data.log};
 connected=true;lastSync=Date.now();
 const other=data.members.find(p=>!p.mine);
 statusText(other?'与 '+other.name+' 共享奖池 · 房间':'等待另一位加入 · 邀请');
 render();if(bagVisible)renderBag();
}
async function requestAPI(path,{method='GET',body,token=session?.player}={}){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000);
 try{
  const response=await fetch(CLOUD_URL+'/api'+path+(path.includes('?')?'&':'?')+'cv=3',{method,headers:{'Authorization':'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:abort.signal,cache:'no-store',credentials:'omit'});
  let data;try{data=await response.json()}catch{throw new Error('云端暂时没有返回有效结果，请稍后重试。')}
  if(!response.ok)throw Object.assign(new Error(data.error||'连接暂时不可用。'),{status:response.status});
  return data;
 }catch(e){
  if(!e.status&&(e.name==='TypeError'||e.name==='AbortError')){
   const reason=e.name==='AbortError'?'云端连接超时，尚未确认本次结果。':'未能连接云端，尚未确认本次结果。';
   revealConnectionHelp();
   throw Object.assign(new Error(reason+' 可以重试；也可以使用下方备用入口，或复制到 Safari 打开。'),{networkError:true});
  }
  throw e;
 }finally{clearTimeout(timer)}
}
function backupURL(){
 const input=$('inviteInput').value.trim();
 const incoming=parseLink(location.href)?location.href:'';
 return LotteryConnection.build(session,$('nickname').value,input&&parseLink(input)?input:incoming);
}
function revealConnectionHelp(){
 $('connectionHelp').hidden=false;
 $('backupNote').textContent=location.origin===new URL(CLOUD_URL).origin?
  '可复制个人入口到 Safari 打开，或更换网络后重试。':
  '备用入口直接连接同一个云端服务。可以复制到 Safari 打开；个人入口请勿转发。';
}
function connectionPanel(){
 const box=element('div','room-form');
 box.append(element('p','','当前房间及待确认操作会保留。打开备用入口后可继续重试；个人入口请勿转发。'));
 const link=element('a','backup-link','打开备用入口');link.href=backupURL();link.rel='noreferrer';
 const copy=element('button','','复制到 Safari 打开');copy.onclick=()=>copyField('我的备用入口',backupURL(),'这是个人入口，请只粘贴到自己的 Safari 地址栏，不要发给好友。');
 box.append(link,copy);show('连接帮助',[box]);
}
$('backupEntry').onclick=e=>{
 if(busy||syncing){e.preventDefault();return}
 try{$('backupEntry').href=backupURL()}catch(err){e.preventDefault();$('gateError').textContent=err.message}
};
$('copyBackup').onclick=async()=>{
 if(busy||syncing)return;
 try{const url=backupURL();try{await navigator.clipboard.writeText(url);$('backupNote').textContent='已复制。请粘贴到 Safari 地址栏打开；此个人入口请勿转发。'}catch{copyField('我的备用入口',url,'长按下面的个人入口复制，再粘贴到 Safari 地址栏打开。请勿转发。')}}catch(e){$('gateError').textContent=e.message}
};
function personalURL(){const u=new URL(location.href);u.hash=new URLSearchParams({room:session.id,player:session.player}).toString();return u.href}
function invitationURL(){const u=new URL(location.href);u.hash=new URLSearchParams({room:session.id,invite:session.invite}).toString();return u.href}
function parseLink(value){
 try{const u=new URL(value),v=new URLSearchParams(u.hash.slice(1));const room=v.get('room');
 if(!/^[a-f0-9-]{36}$/i.test(room||''))return null;
 const secret=v.get('invite')||v.get('player');if(!/^[a-f0-9]{64}$/.test(secret||''))return null;
 return {id:room,invite:v.get('invite'),player:v.get('player')};
 }catch{return null}
}
function copyField(title,value,description){
 const wrapper=element('div','room-form');
 wrapper.append(element('p','',description));
 const area=element('textarea');area.value=value;area.readOnly=true;area.ariaLabel=title;
 const copy=element('button','','复制链接');
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(value);copy.textContent='已复制'}catch{area.focus();area.select();copy.textContent='链接已选中，请复制'}};
 wrapper.append(area,copy);show(title,[wrapper]);
}
function roomPanel(){
 if(!session||!roomInfo){openGate();return}
 const view=element('div','room-form');
 for(const m of roomInfo.members)view.append(element('div','member',m.name+(m.mine?'（我）':'')));
 if(roomInfo.members.length<2){
  view.append(element('p','','还差一位玩家。把邀请链接发给对方，即可共用这份奖池。'));
  if(session.invite){const invite=element('button','','复制邀请链接');invite.onclick=()=>copyField('邀请另一位',invitationURL(),'此链接只允许第二位玩家加入。');view.append(invite)}
 }
 const recovery=element('button','','保存我的个人入口');
 recovery.onclick=()=>copyField('我的个人入口',personalURL(),'请自己保存。换手机时打开它可回到当前金币和背包，分享给别人会让对方使用你的身份。');
 const roomRecord=element('button','','查看两人的记录');roomRecord.onclick=()=>historyList(false,true);
 const refresh=element('button','','刷新库存');refresh.onclick=async()=>{try{await sync(true);roomPanel()}catch(e){show('连接提示',[element('p','',e.message)])}};
 const exit=element('button','danger','退出房间（保留记录）');
 exit.onclick=()=>show('退出房间',[element('p','','退出不会删除房间、奖品或记录。请先保存下方个人入口，以后可重新进入。'),(()=>{const a=element('textarea');a.value=personalURL();a.readOnly=true;a.ariaLabel='个人入口';return a})()],['确认退出',leaveRoom]);
 view.append(recovery,roomRecord,refresh,actionButton('连接帮助 / 备用入口',connectionPanel),exit);
 if(session.pending){const retry=element('button','','确认上一笔操作');retry.onclick=()=>resumePending();view.append(retry)}
 view.append(element('p','','当前房间共 '+remaining()+' / '+fmt(poolTotal())+' 份。抽走后不补回；双方金币与背包分别保存。'));
 show('双人房间', [view]);
}
function resultReceipt(receipt){
 if(receipt.type==='draw'){
  const box=element('div',receipt.ids.length===1?'single':'results');box.append(...receipt.ids.map((id,k)=>result(id,k)));
  show('恭喜获得',[element('p','summary','消耗 '+receipt.cost+' 金币　余额 '+fmt(state.coins)),box]);
  for(const [label,count] of [['再来一次',1],['再来十次',10]]){
    const button=element('button','repeat-draw',label);
    button.disabled=!connected||!!session?.pending||remaining()<count||state.coins<count*PRICE;
    button.onclick=async()=>{if(busy||!connected||session?.pending||remaining()<count||state.coins<count*PRICE)return;await submit('draw',{count})};
    $('options').append(button);
  }
 }else if(receipt.type==='exchange')show('兑换成功',[result(receipt.id,0,true),element('div','',prizes[receipt.part].name+'剩余 '+state.owned[receipt.part]+' 片')],['返回兑换',exchangeList]);
 else if(receipt.type==='gift')show('赠送成功',[result(receipt.id,0,true),element('p','summary','已送给 '+receipt.toName+'：'+prizes[receipt.id].name+' ×'+receipt.amount)],['好友',friendPanel]);
 else if(receipt.type==='recycle')show('爆金币成功',[result(receipt.id,0,true),element('div','coin-gain','+'+fmt(receipt.gain)+' 金币'),element('p','summary','余额 '+fmt(state.coins))],['返回奖品',()=>bagDetails(prizes[receipt.id])]);
}
async function submit(action,details){
 if(busy||!session||!connected||session.pending)return;
 session.pending={action,body:{...details,op:newId()}};saveSession();
 await resumePending();
}
async function resumePending(){
 if(busy||!session?.pending)return;
 busy=true;render();
 const pending=session.pending;
 for(const e of $('options').children)e.disabled=true;
 statusText('正在确认本次操作…');
 try{
  const data=await requestAPI('/rooms/'+session.id+'/'+pending.action,{method:'POST',body:pending.body});
  delete session.pending;saveSession();applyState(data);resultReceipt(data.receipt);
 }catch(e){
  connected=false;
  if(e.status&&e.status<500&&e.status!==429){
   delete session.pending;saveSession();
   show('本次未完成',[element('p','',e.message)],['刷新库存',()=>sync(true).catch(()=>{})]);
  }else{
   show('正在等待结果确认',[element('p','','网络未能确认本次结果。重试会继续核对同一笔操作，不会重复扣金币。'),actionButton('连接帮助 / 备用入口',connectionPanel)],['重试这次操作',resumePending]);
  }
  statusText('同步暂时中断 · 点击重连',true);
 }finally{busy=false;render()}
}
async function sync(force=false){
 if(syncing||busy||!session?.player)return;
 syncing=true;
 try{
  const data=await requestAPI('/rooms/'+session.id+(force||revision<0?'':'?version='+revision));applyState(data);
  if(data.unchanged){const other=roomInfo?.members.find(p=>!p.mine);statusText(other?'与 '+other.name+' 共享奖池 · 房间':'等待另一位加入 · 邀请')}
 }catch(e){
  connected=false;statusText('同步暂时中断 · 点击重连',true);render();throw e;
 }finally{syncing=false}
}
function openGate(hint=''){
 $('roomGate').hidden=false;$('lobby').inert=true;$('controls').inert=true;
 if(hint)$('gateError').textContent=hint;
 try{$('returnRoom').hidden=!localStorage.getItem(ARCHIVE_KEY)}catch{$('returnRoom').hidden=true}
 $('leaveGate').hidden=!session;
}
function leaveRoom(){
 if(busy||syncing||!session)return;
 try{localStorage.setItem(ARCHIVE_KEY,JSON.stringify(session));localStorage.removeItem(ROOM_KEY)}catch{show('无法保存入口',[element('p','','当前浏览器无法保存房间入口。请先复制个人入口并重试；未退出原房间。')]);return}
 session=null;connected=false;revision=-1;roomInfo=null;roomLog=[];coinValues=[];lastSync=0;
 if(pollTimer){clearInterval(pollTimer);pollTimer=null}
 if(dialog.open)dialog.close();
 configureCatalog(3);rebuildCards();state=fresh();
 $('createRoom').textContent='创建双人房间';$('createRoom').onclick=()=>enterRoom('create');
 $('nickname').value='';$('inviteInput').value='';
 $('gateTitle').textContent='一起抽，共享惊喜';$('gateHint').textContent='同一个奖池，两个人的收藏。';
 history.replaceState(null,'',location.pathname+location.search);openGate('已退出，原房间记录保留。');
 statusText('连接双人房间');render();
}
function closeGate(){
 $('roomGate').hidden=true;$('lobby').inert=false;$('controls').inert=false;
 if(!pollTimer)pollTimer=setInterval(()=>{if(!document.hidden&&session&&!busy)sync().catch(()=>{})},3000);
}
function gateBusy(on){$('copyBackup').disabled=on;$('backupEntry').setAttribute('aria-disabled',String(on));$('createRoom').disabled=on;$('joinRoom').disabled=on;$('nickname').disabled=on;$('gateError').textContent=on?'正在连接云端…':''}
async function enterRoom(kind){
 if(busy||syncing)return;
 busy=true;gateBusy(true);
 try{
  if(kind==='create'){
   if(!session?.creating)session={id:newId(),player:hex(),invite:hex(),name:$('nickname').value.trim().slice(0,16)||'玩家一',creating:true};
   saveSession();
   const data=await requestAPI('/rooms',{method:'POST',body:{id:session.id,invite:session.invite,name:session.name}});
   delete session.creating;saveSession();revision=-1;applyState(data);closeGate();roomPanel();
  }else{
   const link=parseLink($('inviteInput').value.trim());
   if(!link)throw new Error('请粘贴完整的邀请链接或你的个人入口。');
   if(link.player){if(session?.id!==link.id||session?.player!==link.player){if(session)try{localStorage.setItem(ARCHIVE_KEY,JSON.stringify(session))}catch{}session={id:link.id,player:link.player}}saveSession();revision=-1;applyState(await requestAPI('/rooms/'+session.id));closeGate()}
   else{
    if(session?.id===link.id&&!session.joining&&!session.creating){revision=-1;applyState(await requestAPI('/rooms/'+session.id));closeGate();return}
    if(!session?.joining||session.id!==link.id)session={id:link.id,player:hex(),joinInvite:link.invite,name:$('nickname').value.trim().slice(0,16)||'玩家二',joining:true};
    saveSession();
    const data=await requestAPI('/rooms/'+session.id+'/join',{method:'POST',token:session.joinInvite,body:{player:session.player,name:session.name}});
    delete session.joining;delete session.joinInvite;saveSession();revision=-1;applyState(data);closeGate();
   }
  }
  history.replaceState(null,'',location.pathname+location.search);
 }catch(e){$('gateError').textContent=e.message||'连接失败，请稍后重试。'}
 finally{busy=false;$('copyBackup').disabled=false;$('backupEntry').setAttribute('aria-disabled','false');$('createRoom').disabled=false;$('joinRoom').disabled=false;$('nickname').disabled=false;render()}
}
$('returnRoom').onclick=async()=>{
 if(busy||syncing||session)return;
 try{const old=JSON.parse(localStorage.getItem(ARCHIVE_KEY));if(!old?.id||!old?.player)return;
 session=old;saveSession();revision=-1;
 if(session.creating||session.joining){location.reload();return}
 await sync(true);closeGate();if(session.pending)await resumePending();
 }catch(e){openGate(e.message)}
};
$('leaveGate').onclick=()=>{if(!busy&&!syncing&&session){show('退出房间',[element('p','','退出会保留进度和待确认请求。建议先复制个人入口。'),(()=>{const a=element('textarea');a.value=personalURL();a.readOnly=true;return a})()],['确认退出',leaveRoom])}};
$('createRoom').onclick=()=>enterRoom('create');
$('joinRoom').onclick=()=>enterRoom('join');
$('roomStatus').onclick=()=>roomPanel();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session)sync(true).catch(()=>{})});
window.addEventListener('online',()=>{if(session)sync(true).catch(()=>{})});
window.addEventListener('storage',event=>{
 if(event.key===ROOM_KEY&&event.newValue){try{const update=JSON.parse(event.newValue);if(update?.id===session?.id&&update.player===session.player){session=update;sync(true).catch(()=>{})}}catch{}}
});
async function boot(){
 try{const v=JSON.parse(localStorage.getItem(ROOM_KEY));if(v?.id&&v?.player)session=v}catch{local=false}
 let transfer;
 try{transfer=LotteryConnection.read(location.href)}catch(e){openGate('备用入口不完整，请回原页面重新复制。');revealConnectionHelp();return}
 if(transfer){
  if(transfer.session){
   if(session&&(session.id!==transfer.session.id||session.player!==transfer.session.player))try{localStorage.setItem(ARCHIVE_KEY,JSON.stringify(session))}catch{}
   session=transfer.session;saveSession();
  }
  $('nickname').value=transfer.name;
  if(transfer.link)$('inviteInput').value=transfer.link;
  history.replaceState(null,'',location.pathname+location.search);
 }
 const incoming=parseLink(transfer?.link||location.href);
 if(incoming?.player){if(session?.id!==incoming.id||session?.player!==incoming.player){if(session)try{localStorage.setItem(ARCHIVE_KEY,JSON.stringify(session))}catch{}session={id:incoming.id,player:incoming.player}}saveSession()}
 if(incoming?.invite&&session?.id!==incoming.id){$('inviteInput').value=transfer?.link||location.href;$('gateTitle').textContent='加入同一个奖池';$('gateHint').textContent='填好昵称，就能和对方一起抽。';openGate();return}
 if(session?.creating){$('nickname').value=session.name;openGate('上次创建尚未确认，再点创建将恢复同一个房间。');return}
 if(session?.joining){$('nickname').value=session.name;const u=new URL(location.href);u.hash=new URLSearchParams({room:session.id,invite:session.joinInvite}).toString();$('inviteInput').value=u.href;openGate('上次加入尚未确认，再点加入将继续同一次请求。');return}
 if(session){
  openGate();gateBusy(true);
  try{await sync(true);closeGate();history.replaceState(null,'',location.pathname+location.search);if(session.pending)await resumePending()}
  catch(e){openGate(e.message);$('createRoom').textContent='重新连接我的房间';$('createRoom').onclick=async()=>{gateBusy(true);try{await sync(true);closeGate();if(session.pending)await resumePending()}catch(e){$('gateError').textContent=e.message}finally{$('copyBackup').disabled=false;$('backupEntry').setAttribute('aria-disabled','false');$('createRoom').disabled=false;$('joinRoom').disabled=false;$('nickname').disabled=false}}}
  finally{$('copyBackup').disabled=false;$('backupEntry').setAttribute('aria-disabled','false');$('createRoom').disabled=false;$('joinRoom').disabled=false;$('nickname').disabled=false}
 }
 else openGate();
}
boot();
