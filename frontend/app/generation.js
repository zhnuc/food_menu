/* Recipe generation: links, photos and prompts become reviewed recipe cards.
 * Household jobs run on the server and are polled; the guest kitchen streams. */
import { C, A, $, state, store, render, transact, mutate } from './context.js';
import { toast, sheetView, noteSheet, openScene, closeSheet, sheetOpen, sheetVersion, onSheetLeave } from './sheets.js';
import { fmt, displayUnit, oneRecipe, safeAsset, inKitchen, rememberReal } from './helpers.js';
import { authSheet } from './account.js';

// The newest unconfirmed job, shown on the recipes page; the guest job lives here only.
export let latestJob=null, parseBusy=false, parseMessage='';
let localJob=null, reviewTimer=null, activeReview=null;
const savingJobs=new Set();
export function forgetJobs() {latestJob=null;localJob=null;}

export function jobNotice(job) {
  if(job.status==='succeeded')return {id:job.id,tone:'ready',title:'菜谱整理好了',detail:'点开核对一下，再收进菜谱'};
  if(job.status==='failed')return {id:job.id,tone:'failed',title:'这次生成没成功',detail:'点开看看原因，可以重新生成'};
  if(job.status==='cancelled')return {id:job.id,tone:'muted',title:'生成已取消',detail:'需要的话可以重新添加'};
  return {id:job.id,tone:'running',title:'菜谱正在生成',detail:'关掉页面也会继续，好了会在这里提醒'};
}

function importSheet(input) {if(A.available && !A.user)return authSheet();sheetView(input?'换个方式再试':'把链接变成一道菜','import',{vm:{share:input?.share || '',article:input?.article || ''}},openScene('import'));}
function generationSheet(kind) {
  if(!A.user)return authSheet();
  if(A.offline)throw Error('生成菜谱需要联网');
  const title=kind==='image'?'识别菜谱图片':kind==='ingredients'?'用家里的食材想几道菜':'说说你想做什么';
  sheetView(title,'generation',{vm:{kind,note:kind==='image'?'识别图片中的食材和做法文字，完成后在这里核对并收藏。':'生成后核对食材和做法。每道菜可以直接加入本餐，喜欢再收进菜谱；不满意可以换一批。',ingredients:kind==='ingredients'?state.stocks.filter(inKitchen).map(row=>row.name).join('、'):'',promptLabel:kind==='text'?'想做什么':'补充要求（可选）',promptRequired:kind==='text'}},openScene('generate'));
}

const jobStatus=value=>({queued:'等待处理',running:'正在处理',succeeded:'已完成',failed:'需要重试',cancelled:'已取消'})[value] || value;
const jobKinds={link:['链接整理','link'],image:['图片识别','image'],text:['文字创作','sparkle'],ingredients:['食材想菜','basket']};
function when(seconds) {
  const date=new Date(seconds*1000),now=new Date(),time=`${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
  const days=Math.round((new Date(now.getFullYear(),now.getMonth(),now.getDate())-new Date(date.getFullYear(),date.getMonth(),date.getDate()))/86400000);
  return days===0?`今天 ${time}`:days===1?`昨天 ${time}`:`${date.getMonth()+1}月${date.getDate()}日`;
}
function jobsModel(jobs) {
  const rows=jobs.map(job=>{
    const [kind,graphic]=jobKinds[job.kind] || ['菜谱生成','sparkle'],dishes=(job.recipes || []).filter(row=>row.name);
    const saved=dishes.length && dishes.every(row=>state.recipes.some(card=>card.id===row.id));
    const [tone,label]=job.status==='queued'?['running','排队中']:job.status==='running'?['running','整理中']:job.status==='failed'?['failed','需要重试']:job.status==='cancelled'?['muted','已取消']:saved?['done','已收藏']:dishes.length?['ready','待确认']:['muted','没整理出菜谱'];
    const title=dishes.length?dishes.slice(0,2).map(row=>row.name).join('、')+(dishes.length>2?` 等${dishes.length}道`:''):job.title || kind;
    return {id:job.id,kind:job.kind,icon:graphic,title,meta:[dishes.length?job.title || kind:kind,job.creator,when(job.createdAt)].filter(Boolean).join(' · '),tone,label};
  });
  const open=rows.filter(row=>['running','ready','failed'].includes(row.tone)),rest=rows.filter(row=>!open.includes(row));
  return {groups:[...(open.length?[{title:'等你处理',jobs:open}]:[]),...(rest.length?[{title:'最近的记录',jobs:rest}]:[])]};
}
async function showJobs() {
  if(!A.user)return authSheet();
  const version=sheetVersion,account=A.user.id,family=A.household?.id;
  const {jobs}=await JobsClient.list();
  if(sheetVersion!==version || A.user?.id!==account || A.household?.id!==family)return;
  sheetView('生成记录','jobs',{vm:jobsModel(jobs)},'jobs');
}

function jobOutput(job) {
  const events=job.events || [],evidence=job.result?.evidence?.length?job.result.evidence:events.filter(row=>row.type==='source').flatMap(row=>row.evidence || []);
  const rows=job.result?.recipes?.length?job.result.recipes:events.filter(row=>row.type==='recipes').flatMap(row=>row.recipes || []);
  return {evidence,cards:[...new Map(rows.map(row=>[row.id || JSON.stringify([row.name,row.source]),row])).values()]};
}
function presentJob(job,fetchError='',note='') {
  const kept=card=>state.recipes.some(row=>row.id===card.id && !row.trial);
  const {cards,evidence}=jobOutput(job),busy=['queued','running'].includes(job.status),saved=cards.length && cards.every(kept);
  const progress=(job.events || []).filter(row=>row.type==='progress' && row.message).at(-1)?.message || jobStatus(job.status);
  latestJob=saved?null:{id:job.id,status:job.status};
  const local=job.id===localJob?.id,actions=[];
  if(cards.length && !busy && !saved)actions.push({action:'job-save',label:cards.length>1?`全部收藏 · ${cards.length}道菜`:'确认收藏',style:'primary'});
  if(!busy && !local && ['text','ingredients'].includes(job.kind) && job.input)actions.push({action:'job-again',label:'换一批',style:'secondary'});
  // A failed link keeps what was pasted: edit it, add the post text, or write it by hand.
  if(job.kind==='link' && (job.status==='failed' || !busy && !cards.length) && (job.input?.share || local))actions.push({action:'job-edit',label:'修改链接或补充正文',style:'secondary'});
  if(job.status==='failed' && !local)actions.push({action:'job-retry',label:'重新生成',style:cards.length?'secondary':'primary'});
  if(busy)actions.push({action:'close',label:'先去忙，好了再来看',style:'secondary'});
  if(fetchError)actions.push({action:'job-detail',label:'刷新进度',style:'link'});
  if(busy && !local)actions.push({action:'job-cancel',label:'不要了，取消这次生成',style:'link'});
  const assets=new Map(evidence.map(row=>[row.id,safeAsset(row.asset)]));
  const vm={id:job.id,busy,tone:busy?'running':job.status==='failed'?'failed':cards.length?'ready':'muted',
    headline:busy?progress:saved?'已在你的菜谱里':cards.length?`整理好了 ${cards.length} 道菜`:'这次还没有整理出菜谱',
    detail:note || (busy?'可以留在这里等，关掉弹窗也会继续。':saved || !cards.length?'':'看看食材和做法，没问题就收进菜谱。'),
    error:fetchError || job.error || '',warnings:job.result?.warnings || [],emptyHint:!busy && !cards.length,actions,
    cards:cards.map((card,index)=>{
      const cover=(card.evidenceIds || []).map(id=>assets.get(id)).find(Boolean) || '/assets/dishes/v1/256/default-dish.png';
      const picked=state.meal.selections.some(row=>row.recipeId===card.id);
      // Each finished dish can be saved, or tried in this meal, before the rest arrive.
      return {key:card.id || 'card-'+index,index,name:card.name,saved:kept(card),
        meal:state.meal.status!=='draft' || local?'':picked?'已在本餐':'加入本餐',picked,cover,illustration:cover.startsWith('/assets/'),steps:card.steps || [],
        ingredients:(card.ingredients || []).map(row=>row.name+(row.quantity==null?'':` ${fmt(row.quantity)}${displayUnit(row.unit)}`))};
    })};
  sheetView(busy?'正在整理菜谱':cards.length?'确认菜谱':'添加菜谱','job-review',{vm},job.id,job.id);
  render();
}
// Polls a server job while its review sheet stays open; the sheet patches in place.
function watchJob(job) {
  const review={id:job.id,job,account:A.user?.id,family:A.household?.id,signature:JSON.stringify(job)};activeReview=review;
  if(job.id===localJob?.id || !['queued','running'].includes(job.status))return;
  const poll=async()=>{
    if(activeReview!==review || !sheetOpen())return;
    try {
      const next=await JobsClient.get(review.id);
      if(activeReview!==review || A.user?.id!==review.account || A.household?.id!==review.family)return;
      const signature=JSON.stringify(next);if(signature!==review.signature){review.job=next;presentJob(next);review.signature=signature;}
      if(!['queued','running'].includes(next.status))return;
    } catch(error) {if(activeReview!==review)return;review.signature='';presentJob(review.job,'','暂时无法更新进度，联网后会继续，也可以在生成记录里查看。');}
    if(activeReview===review)reviewTimer=setTimeout(poll,2000);
  };
  reviewTimer=setTimeout(poll,1500);
}
async function showJob(id) {
  const version=sheetVersion,account=A.user?.id,family=A.household?.id,job=id===localJob?.id?localJob:await JobsClient.get(id);
  if(version!==sheetVersion || A.user?.id!==account || A.household?.id!==family)return;
  clearTimeout(reviewTimer);presentJob(job);watchJob(job);
}
async function beginJob(kind,input,version=sheetVersion) {
  const account=A.user?.id,family=A.household?.id,job=await JobsClient.create(kind,input);
  if(A.user?.id!==account || A.household?.id!==family)throw Error('账号或家庭已切换，请在原家庭查看生成记录');
  latestJob={id:job.id,status:job.status};render();
  if(sheetVersion===version && sheetOpen()){presentJob(job);watchJob(job);}
}
async function saveJob(id) {
  if(savingJobs.has(id))return;savingJobs.add(id);
  const account=A.user?.id,family=A.household?.id;
  const submit=$('sheet-body').querySelector('[data-action="job-save"]');if(submit)submit.disabled=true;
  try {
    const job=id===localJob?.id?localJob:await JobsClient.get(id),{evidence:source,cards}=jobOutput(job);
    if(['queued','running'].includes(job.status))throw Error('菜谱还在整理，请完成后确认收藏');
    for(const raw of cards) {
      if(A.user?.id!==account || A.household?.id!==family)throw Error('账号或家庭已切换，请重新打开任务');
      const existing=state.recipes.find(row=>row.id===raw.id);
      if(existing?.trial){const {trial,...card}=existing;await mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>{state.recipes[state.recipes.indexOf(existing)]=card;});rememberReal(card);}
      if(existing)continue;
      store.register(source);const card=oneRecipe(store.normalize(raw));
      await mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>state.recipes.unshift(card));
      rememberReal(card);
    }
    latestJob=null;closeSheet();transact(()=>{state.page='recipes';},false);
  } finally {savingJobs.delete(id);if(submit)submit.disabled=false;}
}
// One dish from a job: saved to the recipe book, or tried in this meal only
// (stored as a trial card, so the meal's snapshot and needs work as usual).
async function keepCard(id,index,trial) {
  const key=id+':'+index;if(savingJobs.has(key))return;savingJobs.add(key);
  const account=A.user?.id,family=A.household?.id;
  try {
    const job=id===localJob?.id?localJob:await JobsClient.get(id),{evidence:source,cards}=jobOutput(job),raw=cards[Number(index)];
    if(!raw)throw Error('找不到这道菜，请刷新后再试');
    if(A.user?.id!==account || A.household?.id!==family)throw Error('账号或家庭已切换，请重新打开任务');
    const existing=state.recipes.find(row=>row.id===raw.id);
    if(!existing) {
      store.register(source);const card=oneRecipe(store.normalize(raw));if(trial)card.trial=true;
      await mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>state.recipes.unshift(card));
      if(!trial)rememberReal(card);
    } else if(!trial && existing.trial) {
      const {trial:_,...card}=existing;
      await mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>{state.recipes[state.recipes.indexOf(existing)]=card;});
      rememberReal(card);
    }
    if(trial && !state.meal.selections.some(row=>row.recipeId===raw.id)) {
      if(state.meal.status!=='draft')throw Error('本餐菜单已固定，暂时不能加菜');
      await mutate('meal.pick',{recipeId:raw.id,selected:true},()=>C.toggleDish(state,raw.id));
    }
    if(activeReview?.id===id && sheetOpen())presentJob(activeReview.job || job);
    return trial?`${raw.name} 已加入本餐`:`${raw.name} 已收进菜谱`;
  } finally {savingJobs.delete(key);}
}
// Another batch from the same ingredients or idea, avoiding the dishes just offered.
async function againJob(id) {
  const job=await JobsClient.get(id),{cards}=jobOutput(job);
  const prompt=String(job.input?.prompt || '').replace(/\s*换一批，不要再推荐：.*$/s,'');
  const avoid=cards.map(card=>card.name).filter(Boolean).join('、');
  await beginJob(job.kind,{...job.input,prompt:(prompt+(avoid?` 换一批，不要再推荐：${avoid}`:'')).trim()});
}
// Guest kitchen: stream a link straight from the parser; a household queues a job.
async function parseRecipes(body) {
  if(parseBusy) return;
  const account=A.user?.id,family=A.household?.id,version=sheetVersion;
  parseBusy=true;
  try {
    if(A.user){await beginJob('link',body,version);return;}
    const job={id:'local-'+C.uid(),kind:'link',status:'running',result:{},events:[],input:{share:body.share || '',article:body.article || ''}};localJob=job;presentJob(job);watchJob(job);
    const consume=async event=>{
      if(A.user?.id!==account || A.household?.id!==family)throw Error('账号或家庭已切换，任务仍保留在原家庭');
      job.events.push(event);
      if(event.type==='done'){job.status='succeeded';job.result.warnings=event.warnings || [];}
      latestJob={id:job.id,status:job.status};
      if(activeReview?.id===job.id && sheetOpen())presentJob(job);else render();
    };
    try{await RecipeStream.generate(body,consume);}catch(error){job.status='failed';job.error=error.message;if(activeReview?.id===job.id && A.user?.id===account)presentJob(job);}
  } finally {parseBusy=false;const submit=$('sheet-body').querySelector('[data-form="parse"] .button-primary');if(submit)submit.disabled=false;render();}
}

export const actions={
  jobs() {return showJobs();},
  'job-detail'(d) {return showJob(d.id);},
  'job-save'(d) {return saveJob(d.id);},
  async 'job-keep'(d) {toast(await keepCard(d.id,d.index,false));},
  async 'job-meal'(d) {toast(await keepCard(d.id,d.index,true));},
  'job-again'(d) {return againJob(d.id);},
  async 'job-edit'(d) {const job=d.id===localJob?.id?localJob:await JobsClient.get(d.id);importSheet(job.input);},
  async 'job-retry'(d) {await JobsClient.action(d.id,'retry');await showJob(d.id);},
  async 'job-cancel'(d) {await JobsClient.action(d.id,'cancel');await showJob(d.id);},
  'generate-image'() {generationSheet('image');},
  'generate-text'() {generationSheet('text');},
  'generate-ingredients'() {generationSheet('ingredients');},
  import() {if(window.STATIC_PREVIEW)noteSheet('手机流程预览','这个入口先体验厨房、点菜和准备一餐。分享链接识别请在电脑页面使用；你也可以先手写一道菜，继续体验。',[{tone:'keep',label:'自己写一道菜',action:'manual'}]);else importSheet();},
};
// These forms stay open: the review sheet replaces them.
export const forms={
  async generate(element,values) {
    const submit=element.querySelector('.button-primary'),version=sheetVersion;submit.disabled=true;
    try{const input={prompt:values.prompt || ''};if(element.dataset.kind==='image')input.image=await JobsClient.upload(values.image);if(element.dataset.kind==='ingredients')input.ingredients=values.ingredients;await beginJob(element.dataset.kind,input,version);}finally{submit.disabled=false;}
  },
  parse(element,values) {element.querySelector('.button-primary').disabled=true;return parseRecipes(values);},
};

export function installGeneration() {
  onSheetLeave(()=>{clearTimeout(reviewTimer);reviewTimer=null;activeReview=null;});
}
