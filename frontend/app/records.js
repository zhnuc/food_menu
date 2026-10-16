/* 我的 and meal records: profile summary, cooking calendar, a record's photo,
 * share cards and the recipe backup. */
import { C, A, $, state, store, render, mutate } from './context.js';
import { toast, sheetView } from './sheets.js';
import { dayKey, savedRecipes } from './helpers.js';
import { avatarModel } from './account.js';

let calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),calendarDay='',photoRecord=null,shareImage='',shareContext=null;
const defaultLine='好好吃饭，也好好在一起。';

export function mineModel() {
  const user=A.user,year=calendarMonth.getFullYear(),month=calendarMonth.getMonth(),prefix=dayKey(calendarMonth).slice(0,7);
  const records=state.records.filter(record=>dayKey(new Date(record.at)).startsWith(prefix));
  const counts=new Map();for(const record of records){const key=dayKey(new Date(record.at));counts.set(key,(counts.get(key)||0)+1);}
  const today=dayKey(new Date()),offset=(calendarMonth.getDay()+6)%7,total=new Date(year,month+1,0).getDate();
  const visible=calendarDay?records.filter(record=>dayKey(new Date(record.at))===calendarDay):records;
  const days=new Set(state.records.map(record=>dayKey(new Date(record.at)))).size;
  return {vm:{
    avatar:avatarModel(user),
    profile:{name:user?.nickname || '本机体验',place:user?A.household.name:'尚未登录 · 记录保存在本机',role:state.role==='chef'?'主厨':'美食家',editAction:user?'edit-profile':'account-login',editLabel:user?'编辑':'登录'},
    sync:user?(A.offline?'离线留档 · 家庭修改需联网':A.syncing?'正在保存到家庭…':'家庭记录已同步'):'',
    stats:{recipes:savedRecipes().length,meals:state.records.length,days},
    calendar:{title:`${year} 年 ${month+1} 月`,count:records.length,heading:calendarDay?`${month+1} 月 ${Number(calendarDay.slice(-2))} 日`:'本月记录',selected:Boolean(calendarDay),
      leading:Array.from({length:offset},(_,i)=>i),
      days:Array.from({length:total},(_,i)=>{const date=dayKey(new Date(year,month,i+1)),count=counts.get(date)||0;return {date,day:i+1,label:`${month+1}月${i+1}日，${count}餐`,marked:count>0,today:date===today,pressed:calendarDay===date};}),
      records:visible.map(record=>{const at=new Date(record.at);return {id:record.id,day:at.getDate(),month:at.getMonth()+1,title:record.dishes[0]?.name || '一起吃饭',detail:`${record.dishes.length} 道菜 · ${record.photo?'留下了一张照片':'等一张照片，也可以只记下'}`,photo:record.photo || ''};}),
      emptyText:calendarDay?'这天还没有做饭记录。':'这个月还没有记录，做好一餐后就会留在这里。'}}};
}

function showRecord(record) {sheetView('这一餐，值得留念','record',{vm:{id:record.id,when:`${new Date(record.at).toLocaleString('zh-CN')} · ${record.dishes.length} 道菜`,dishes:record.dishes.map(dish=>dish.name),photo:record.photo || '',unrecorded:record.unrecorded.length>0}},'record-'+record.id);}

// Share cards use the notebook colours: paper, soy-brown ink, tomato accents.
const ink={paper:'#fbf6ec',frame:'#e0cfb3',text:'#3b2a20',muted:'#8a7563',tomato:'#c94d33',rule:'#ebdfcb',yolk:'#f7d77a',serif:'"Songti SC","Noto Serif SC","SimSun",serif',sans:'"PingFang SC","Microsoft YaHei",sans-serif'};
function paper(ctx,width,height) {
  ctx.fillStyle=ink.paper;ctx.fillRect(0,0,width,height);
  // Faint ruled lines, like the app's own paper.
  ctx.strokeStyle='rgba(160,120,70,.10)';ctx.lineWidth=1;
  for(let y=56;y<height-30;y+=34){ctx.beginPath();ctx.moveTo(30,y);ctx.lineTo(width-30,y);ctx.stroke();}
  ctx.strokeStyle=ink.frame;ctx.lineWidth=2;ctx.strokeRect(25,25,width-50,height-50);
}
async function makeMenuCard(dishes,record,line=defaultLine) {
  let photo=null;
  if(record?.photo) {photo=new Image();photo.src=window.PrivateAssets?.valid(record.photo)?await PrivateAssets.load(record.photo):record.photo;if(!photo.src)throw Error('照片尚未下载，请联网打开后再试');await photo.decode();}
  const offset=photo?405:0,note=line.trim();
  const canvas=document.createElement('canvas');canvas.width=750;canvas.height=420+dishes.length*86+offset;const ctx=canvas.getContext('2d');
  paper(ctx,canvas.width,canvas.height);
  ctx.fillStyle=ink.muted;ctx.font=`26px ${ink.serif}`;ctx.fillText('一起吃饭',65,100);
  const title=record?'这一餐的烟火':'今天这一餐';
  ctx.font=`bold 62px ${ink.serif}`;const titleWidth=ctx.measureText(title).width;
  ctx.fillStyle=ink.yolk;ctx.fillRect(60,168,titleWidth+10,20);   // the highlighter stroke
  ctx.fillStyle=ink.text;ctx.fillText(title,65,190);
  ctx.font=`20px ${ink.sans}`;ctx.fillStyle=ink.muted;ctx.fillText(new Date(record?record.at:Date.now()).toLocaleDateString('zh-CN'),65,240);
  if(photo){const scale=Math.min(620/photo.naturalWidth,350/photo.naturalHeight),width=photo.naturalWidth*scale,height=photo.naturalHeight*scale;ctx.drawImage(photo,65+(620-width)/2,275+(350-height)/2,width,height);}
  dishes.forEach((dish,index)=>{const y=315+offset+index*86;ctx.fillStyle=ink.tomato;ctx.font=`22px ${ink.serif}`;ctx.fillText(String(index+1).padStart(2,'0'),65,y);ctx.fillStyle=ink.text;ctx.font=`bold 32px ${ink.serif}`;ctx.fillText(dish.name,112,y,550);ctx.strokeStyle=ink.rule;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(65,y+29);ctx.lineTo(685,y+29);ctx.stroke();});
  // The note is the point of the card, so it is large and tomato red.
  ctx.fillStyle=ink.tomato;ctx.font=`bold 34px ${ink.serif}`;ctx.textAlign='center';ctx.fillText(note,canvas.width/2,canvas.height-70,620);ctx.textAlign='start';
  return canvas.toDataURL('image/png');
}
// The family menu: saved recipes laid out like a restaurant menu. Only dish names
// and main ingredients; never stock, members or shopping.
function makeBookCard(cards) {
  const shown=cards.slice(0,30),rest=cards.length-shown.length;
  const canvas=document.createElement('canvas');canvas.width=750;canvas.height=400+shown.length*92+(rest?60:0);const ctx=canvas.getContext('2d');
  paper(ctx,canvas.width,canvas.height);ctx.strokeRect(37,37,676,canvas.height-74);
  ctx.textAlign='center';ctx.fillStyle=ink.muted;ctx.font=`20px ${ink.serif}`;ctx.fillText('— MENU —',375,105);
  ctx.fillStyle=ink.text;ctx.font=`bold 54px ${ink.serif}`;ctx.fillText((A.user?A.household?.name:'') || '我们家的菜单',375,175,600);
  ctx.fillStyle=ink.muted;ctx.font=`20px ${ink.sans}`;ctx.fillText(`${cards.length} 道家常味道 · 想吃哪道告诉我`,375,222,600);
  ctx.strokeStyle=ink.tomato;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(305,262);ctx.lineTo(445,262);ctx.stroke();
  shown.forEach((card,index)=>{
    const y=320+index*92;
    ctx.fillStyle=ink.text;ctx.font=`bold 31px ${ink.serif}`;ctx.fillText(card.name,375,y,600);
    ctx.fillStyle=ink.muted;ctx.font=`18px ${ink.sans}`;ctx.fillText(card.ingredients.slice(0,4).map(row=>row.name).join(' · '),375,y+34,600);
  });
  ctx.fillStyle=ink.muted;
  if(rest){ctx.font=`20px ${ink.serif}`;ctx.fillText(`还有 ${rest} 道，来家里慢慢点`,375,320+shown.length*92+10);}
  ctx.fillStyle=ink.tomato;ctx.font=`22px ${ink.serif}`;ctx.fillText('一起吃饭',375,canvas.height-65);return canvas.toDataURL('image/png');
}
// A share card for a past meal (with its photo), the meal being planned, or the family menu.
function presentShare() {
  const context=shareContext,{kind,record}=context;
  const title=kind==='book'?'分享家庭菜单':record?'分享这一餐':'分享本餐菜单';
  const note=kind==='book'?'收藏的菜排成一份菜单，不包含库存和家庭信息。保存后发给伴侣或朋友点菜。':`${record?.photo?'成品照片、':''}菜单与日期，可以写一句想说的话，保存后发给喜欢的人。`;
  sheetView(title,'share',{vm:{note,image:shareImage,busy:context.busy,link:A.user?{url:context.link || '',busy:Boolean(context.linking)}:null,line:kind==='book'?null:{value:context.line===defaultLine?'':context.line,placeholder:defaultLine}}},kind==='book'?'share-book':record?'share-'+record.id:'share-menu');
}
async function drawShare() {
  const context=shareContext;context.busy=true;
  try {
    const image=context.kind==='book'?makeBookCard(context.cards):await makeMenuCard(context.dishes,context.record,context.line);
    if(shareContext!==context)return;shareImage=image;context.busy=false;presentShare();
  } catch(error) {context.busy=false;toast('分享卡生成失败，请重试或更换照片。');}
}
// A read-only web link for someone without the app; the server keeps only names,
// main ingredients, the date and the line, for 30 days.
async function shareLink() {
  const context=shareContext;if(!context || !A.user)return;
  if(A.offline)throw Error('生成链接需要联网');
  const dishes=(context.kind==='book'?context.cards:context.dishes).map(dish=>({name:dish.name,ingredients:(dish.ingredients || []).slice(0,4).map(row=>row.name)}));
  const date=context.kind==='book'?'':new Date(context.record?.at || Date.now()).toLocaleDateString('zh-CN');
  context.linking=true;presentShare();
  try {
    const result=await A.share({kind:context.kind==='book'?'book':'menu',title:context.kind==='book'?'我们家的菜单':context.record?'这一餐的烟火':'今天这一餐',line:context.kind==='book'||context.line===defaultLine?'':context.line,date,dishes});
    context.link=new URL(result.path,location.origin).href;
    try{await navigator.clipboard.writeText(context.link);toast('链接已复制，30 天内有效');}catch(_){toast('链接已生成，长按复制');}
  } finally {context.linking=false;if(shareContext===context)presentShare();}
}
function shareMenu(record) {
  const dishes=record?.dishes || (state.meal.status==='draft'?C.draftDishes(state):state.meal.dishes);if(!dishes.length) throw Error('先选好这一餐的菜');
  shareContext={kind:'meal',record,dishes,line:defaultLine};return drawShare();
}
function shareBook() {
  const cards=savedRecipes();if(!cards.length)throw Error('先收藏几道菜，再排成菜单');
  shareContext={kind:'book',cards};return drawShare();
}

export const actions={
  'calendar-month'(d) {calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+Number(d.delta),1);calendarDay='';render();},
  'calendar-day'(d) {calendarDay=calendarDay===d.date?'':d.date;render();},
  'calendar-clear'() {calendarDay='';render();},
  record(d) {showRecord(state.records.find(row=>row.id===d.id));},
  photo(d) {photoRecord=d.id;$('photo-file').click();},
  'share-record'(d) {shareMenu(state.records.find(row=>row.id===d.id));},
  'share-menu'() {shareMenu();},
  'share-book'() {shareBook();},
  'share-link'() {return shareLink();},
  'share-line'() {
    const value=($('share-line')?.value || '').trim().slice(0,30);
    if(!shareContext || shareContext.kind==='book')return;
    shareContext.line=value || defaultLine;shareContext.link='';shareContext.busy=true;presentShare();return drawShare().then(()=>toast(value?'已写进图片底部':'已恢复默认的话'));
  },
  'download-share'() {const a=document.createElement('a');a.href=shareImage;a.download=shareContext?.kind==='book'?'一起吃饭-家庭菜单.png':'一起吃饭-菜单.png';a.click();},
  export() {const blob=new Blob([JSON.stringify(store.snapshot(savedRecipes().filter(card=>!card.id.startsWith('demo-'))),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='一起吃饭-食谱备份.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},
};

export function installRecords() {
  $('photo-file').addEventListener('change',async event=>{
    const file=event.target.files[0],recordId=photoRecord;if(!file)return;
    let url;
    try {
      if(!file.type.startsWith('image/'))throw Error('请选择图片');
      url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();
      const scale=Math.min(1,900/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      const photo=canvas.toDataURL('image/jpeg',.72);await mutate('record.photo',{recordId,photo},()=>{const record=state.records.find(row=>row.id===recordId);if(!record)throw Error('本餐记录不存在');record.photo=photo;});showRecord(state.records.find(row=>row.id===recordId));
    } catch(error){toast(error.message || '这张图片暂时无法读取，请换一张');}
    finally{if(url)URL.revokeObjectURL(url);event.target.value='';}
  });
}
