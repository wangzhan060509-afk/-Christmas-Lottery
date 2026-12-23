'use strict';
// 背包沿用第三版存档及其奖品顺序。
const SAVE_KEY='snow-night.pool10.v3';
const INITIAL_COINS=999999999;
const PRICE=49;
// [文件名（不含 .png），初始库存，兑换目标，所需碎片]。调整配置时请更换 SAVE_KEY。
const catalog=[
  ['午夜探戈',1], ['云间樱语',4], ['水晶喷泉',5],
  ['梦飞船',10], ['天鹅乐盒',15], ['梦幻星球',20],
  ['私人飞机',25], ['法拉利',30], ['皇冠',40],
  ['甜蜜婚纱',50], ['钻戒',60], ['幻羽尾戒',80],
  ['飞机碎片',500,'私人飞机',50], ['法拉利碎片',400,'法拉利',30], ['皇冠碎片',400,'皇冠',20],
  ['婚纱碎片',400,'甜蜜婚纱',10], ['钻戒碎片',400,'钻戒',10], ['暴击号角',90],
  ['借分罗盘',158], ['迷云幻雾',150], ['暗黑月饼',200],
  ['棉花糖',300], ['棒棒糖',1000]
];
// 单文件版由打包脚本在这里放入原始 PNG。
const images={};
const prizes=catalog.map(([name,total,target,need],i)=>({
  i,name,total,need,target:catalog.findIndex(row=>row[0]===target),
  image:images[name] || 'assets/items/'+name+'.png'
}));
const recipes=prizes.filter(p=>p.need).sort((a,b)=>a.need-b.need);
const $=id=>document.getElementById(id);
const dialog=document.querySelector('dialog');
const fmt=n=>n.toLocaleString('en-US');
const initial=()=>prizes.map(p=>p.total);
const fresh=()=>({coins:INITIAL_COINS,left:initial(),owned:prizes.map(()=>0),log:[]});
let state=fresh(), local=true;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
function load(){
  try{
    const raw=localStorage.getItem(SAVE_KEY);
    if(!raw)return;
    const data=JSON.parse(raw);
    if(valid(data.coins)&&Array.isArray(data.log)&&
       Array.isArray(data.left)&&data.left.length===prizes.length&&
       data.left.every((v,i)=>valid(v)&&v<=prizes[i].total)&&
       Array.isArray(data.owned)&&data.owned.length===prizes.length&&data.owned.every(valid)){
      state=data;
    }else local=false;
  }catch{local=false}
}
function commit(){
  try{localStorage.setItem(SAVE_KEY,JSON.stringify(state));local=true}
  catch{local=false}
  render();
  if(bagVisible)renderBag();
}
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
  if(!local)$('content').append(element('p','notice','浏览器无法保存进度，关闭页面后本次操作可能丢失。'));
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
  show(p.name,list,recipe?['碎片兑换',exchangeList]:null);
}
const cards=prizes.map(p=>{
  const card=element('button','card');
  const label=element('div','ribbon');
  const count=element('div','count');
  label.append(element('span','',p.name));
  card.append(art(p.i),label,count);
  card.onclick=()=>details(p);
  $('grid').append(card);
  return {card,count};
});
function render(){
  const n=remaining();
  $('balance').textContent=fmt(state.coins);
  $('wallet').ariaLabel='剩余金币 '+fmt(state.coins);
  $('remaining').textContent='剩余：'+n;
  for(const [key,count] of [['one',1],['ten',10]]){
    const btn=$(key);
    const reason=n<count?'奖池库存不足':state.coins<count*PRICE?'金币不足':'';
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
function draw(count){
  const cost=count*PRICE;
  if(bagVisible || dialog.open || ![1,10].includes(count) || remaining()<count || state.coins<cost)return;
  const ids=[];
  for(let j=0;j<count;j++){
    let ticket=Math.floor(Math.random()*remaining());
    const id=state.left.findIndex(amount=>(ticket-=amount)<0);
    state.left[id]--;
    state.owned[id]++;
    ids.push(id);
  }
  state.coins-=cost;
  state.log.unshift({time:Date.now(),type:'draw',ids,cost,balance:state.coins});
  commit();
  const box=element('div',count===1?'single':'results');
  box.append(...ids.map((id,k)=>result(id,k)));
  const list=[element('p','summary','消耗 '+cost+' 金币　余额 '+fmt(state.coins)),box];
  const parts=ids.some(i=>prizes[i].need);
  if(count===1 && parts){
    const p=prizes[ids[0]];
    list.push(element('div','', '已集 '+state.owned[p.i]+' / '+p.need+' 片 · 兑换目标为'+prizes[p.target].name));
  }
  show('恭喜获得',list,parts?['碎片兑换',exchangeList]:['抽奖记录',historyList]);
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
    button.disabled=!canTrade(p);
    button.ariaLabel='兑换'+target.name;
    button.onclick=()=>confirmTrade(p);
    row.append(art(target.i),info,button);
    list.push(row);
  }
  show('碎片兑换',list,['兑换记录',()=>historyList(true)]);
}
function confirmTrade(p){
  if(!canTrade(p))return;
  const output=prizes[p.target];
  let done=false;
  show('确认兑换',[result(output.i),element('div','','消耗 '+p.name+' ×'+p.need+'，兑换后剩余 '+(state.owned[p.i]-p.need)+' 片。')],['确认兑换',()=>{
    if(done||!canTrade(p))return;
    done=true;
    state.owned[p.i]-=p.need;
    state.owned[output.i]++;
    state.log.unshift({time:Date.now(),type:'exchange',part:p.i,amount:p.need,id:output.i});
    commit();
    show('兑换成功',[result(output.i,0,true),element('div','',p.name+'剩余 '+state.owned[p.i]+' 片')],['返回兑换',exchangeList]);
  }]);
}
function historyList(onlyExchange=false){
  const list=[];
  const source=onlyExchange?state.log.filter(e=>e.type==='exchange'):state.log;
  let loaded=0;
  const box=element('div','historyBody');
  function more(){
    const rows=source.slice(loaded,loaded+40);
    for(const entry of rows){
      const time=new Date(entry.time).toLocaleString('zh-CN',{hour12:false});
      const trade=entry.type==='exchange';
      const row=element('div','log'+(trade?' exchangeLog':''));
      if(trade){
        row.append(element('time','',time+' · 碎片兑换'),
          element('div','',prizes[entry.part].name+' ×'+entry.amount+' → '+prizes[entry.id].name+' ×1'));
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
  list.push(source.length?box:element('div','','暂无'+(onlyExchange?'兑换':'抽奖')+'记录'));
  show(onlyExchange?'兑换记录':'抽奖记录',list,onlyExchange?['返回兑换',exchangeList]:['碎片兑换',exchangeList]);
}
function pool(){
  const rows=prizes.map(p=>{
    const row=element('div','row');
    row.append(art(p.i),element('div','',p.name),element('span','',state.left[p.i]+' 份 · '+odds(p.i)));
    return row;
  });
  show('奖池十 · 剩余 '+remaining(),rows,['重置奖池',()=>{
    show('重置奖池',[element('p','','恢复全部奖池库存。金币、已获得的奖品、碎片和记录都会保留。')],['确认重置',()=>{
      state.left=initial();commit();dialog.close();
    }]);
  }]);
}
$('rules').onclick=()=>show('活动说明',[
  '初始虚拟金币 '+fmt(INITIAL_COINS)+' 枚。单抽消耗 '+PRICE+' 枚，十连抽消耗 '+(10*PRICE)+' 枚。仅供个人娱乐，金币和奖品不可提现或兑换实物。',
  '每份库存的抽取机会相同，抽出后移除。点击奖品查看持有量，点击「奖池十」查看当前概率或重置库存。',
  '每份碎片计 1 片。通过「碎片兑换」合成对应奖品，不扣金币或奖池库存。兑换和抽奖均在本机记录。',
  '活动日期仅作展示。进度保存在当前浏览器，清除网站数据会失去进度。'
].map(s=>element('p','',s)));
$('pool').onclick=pool;
$('one').onclick=()=>draw(1);
$('ten').onclick=()=>draw(10);
$('history').onclick=()=>historyList();
$('exchange').onclick=exchangeList;
load();
for(let i=0;i<36;i++){
  const dot=element('i');
  const size=1.3+Math.random()*3.6;
  Object.assign(dot.style,{left:Math.random()*98+'%',width:size+'px',height:size+'px',
    opacity:.28+Math.random()*.6,animationDuration:6+Math.random()*10+'s',animationDelay:-Math.random()*17+'s'});
  $('snow').append(dot);
}
render();

// 背包按第三版存档里的实际持有量显示。累计抽取只读抽奖记录，兑换不计入抽取。
let bagVisible=false, bagMode='stock', bagGroup='all';
const groups=['all','gift','piece'];
const modes=['stock','draw'];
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
  list.sort((a,b)=>Number(amount[b.i]>0)-Number(amount[a.i]>0));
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
$('bagBack').onclick=()=>toggleBag(false);
$('bag').onkeydown=e=>{
  if(e.key==='Escape'&&!dialog.open)toggleBag(false);
};
