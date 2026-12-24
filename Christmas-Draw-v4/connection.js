'use strict';
// The fragment stays in the browser. It preserves the same player and pending
// request across the GitHub and direct cloud entry points; it is not an invite.
(function(root){
 const CLOUD='https://snow-night-shared-pool-wang.curiousrose.chatgpt.site/game/';
 const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const SECRET=/^[0-9a-f]{64}$/;
 function cleanSession(s){
  if(!s||typeof s!=='object'||!ID.test(s.id)||!SECRET.test(s.player))throw Error('无效的个人入口');
  const copy={id:s.id,player:s.player};
  if(typeof s.name==='string')copy.name=s.name.slice(0,16);
  for(const key of ['invite','joinInvite'])if(s[key]!==undefined){if(!SECRET.test(s[key]))throw Error('无效的邀请凭证');copy[key]=s[key]}
  if(s.creating){if(!copy.invite)throw Error('缺少创建凭证');copy.creating=true}
  if(s.joining){if(!copy.joinInvite||s.creating)throw Error('无效的加入状态');copy.joining=true}
  if(s.pending){
   const {action,body:b}=s.pending;
   if(!['draw','exchange','gift','recycle'].includes(action)||!b||!ID.test(b.op))throw Error('无效的待确认请求');
   const body={op:b.op};
   if(action==='draw'){if(![1,10].includes(b.count))throw Error('无效的抽奖次数');body.count=b.count}
   else if(action==='exchange'){if(!Number.isInteger(b.part)||b.part<0||b.part>30)throw Error('无效的碎片');body.part=b.part}
   else{
    if(!Number.isInteger(b.item)||b.item<0||b.item>30||!Number.isSafeInteger(b.amount)||b.amount<1)throw Error('无效的奖品数量');
    body.item=b.item;body.amount=b.amount;
    if(action==='gift'){if(![0,1].includes(b.to))throw Error('无效的收礼人');body.to=b.to}
   }
   copy.pending={action,body};
  }
  return copy;
 }
 function cleanLink(value){
  if(!value)return '';
  const u=new URL(value),p=new URLSearchParams(u.hash.slice(1));
  const room=p.get('room'),invite=p.get('invite'),player=p.get('player');
  if(!ID.test(room)||(!SECRET.test(invite||'')&&!SECRET.test(player||'')))throw Error('无效的邀请链接');
  const out=new URL(CLOUD);out.hash=new URLSearchParams({room,...(invite?{invite}:{player})}).toString();return out.href;
 }
 function build(session,name,link){
  const data={v:1,name:String(name||'').slice(0,16)};
  if(session)data.session=cleanSession(session);
  if(link)data.link=cleanLink(link);
  const u=new URL(CLOUD);u.hash=new URLSearchParams({resume:JSON.stringify(data)}).toString();return u.href;
 }
 function read(url){
  const raw=new URLSearchParams(new URL(url).hash.slice(1)).get('resume');
  if(!raw)return null;
  if(raw.length>8192)throw Error('备用入口过长');
  const data=JSON.parse(raw);if(data?.v!==1)throw Error('备用入口格式不正确');
  return {session:data.session?cleanSession(data.session):null,name:String(data.name||'').slice(0,16),link:cleanLink(data.link||'')};
 }
 root.LotteryConnection=Object.freeze({build,read});
})(globalThis);
