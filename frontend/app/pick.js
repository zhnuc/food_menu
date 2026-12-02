/* 今天吃什么: the foodie's default way to order (docs/today-pick-integration.md).
 * The engine (web/dish-picker.js, window.DishPicker) ranks the dish library and
 * learns from each choice; this module runs one session, keeps its record (the
 * server per account, or this device for a guest) and adds the chosen dishes to
 * this meal, a library dish as a trial recipe card with its prepared recipe. */
import { C, A, state, store, render, mutate } from './context.js';
import { toast, sheetView, closeSheet, sheetOpen, onSheetLeave } from './sheets.js';
import { fixedIcon, savedRecipes, coverUrl, rememberReal } from './helpers.js';

const P=()=>window.DishPicker;
const MEALS=['早餐','午餐','晚餐','夜宵'];
const OCCASIONS=[{id:'简单',label:'简单吃点',hint:'一碗面、一份盖饭、家常小炒'},{id:'丰盛',label:'吃顿好的',hint:'硬菜、整条鱼、海鲜、火锅'}];
const PLAIN_CHOICES=[{key:'no',label:'不想吃'},{key:'any',label:'都行'},{key:'yes',label:'对'}];
const MODE_KEY='together-pick-mode',SWIPED_KEY='together-pick-swiped';
const read=(key,fallback)=>{try{const value=localStorage.getItem(key);return value?JSON.parse(value):fallback;}catch{return fallback;}};
const keep=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};

// ---- 点菜页的两种模式：今天吃什么（默认）/ 自己从菜谱里挑 ----
let mode=read(MODE_KEY,'pick')==='list'?'list':'pick';
export const pickMode=()=>state.role==='foodie' && mode==='pick';

// ---- 推荐菜库：进点菜页时才加载 ----
let library=null,loading=null,loadError='';
function loadLibrary() {
  // After a failure only 再试一次 loads again, so a render never loops on it.
  if(library || loading || loadError)return loading;
  loadError='';
  // Loaded after this render; the page shows 正在翻开 until then.
  loading=Promise.resolve().then(()=>fetch('/library/dish-library.json')).then(response=>{if(!response.ok)throw Error();return response.json();})
    .then(data=>{if(!Array.isArray(data?.dishes))throw Error();library=data.dishes;})
    .catch(()=>{loadError='推荐菜库没有加载成功，检查网络后再试';})
    .finally(()=>{loading=null;try{render();if(browse.open && sheetOpen())browseSheet();}catch{/* The page was closed meanwhile. */}});
  return loading;
}

// ---- 推荐范围：推荐菜 + 家里的菜谱 ----
// A family recipe joins under the library dish of the same name (also after a
// common prefix like 家常), or with its own tags, which the server's AI adds.
const TAG_VERSION='v3',MIN_BOOK=4;
const PREFIX=/^(家常|简易|简单|快手|自制|正宗|懒人|下饭|经典|秘制|老式|传统|妈妈的|外婆的|私房)+/;
const plain=name=>String(name || '').replace(/\s+/g,'').replace(PREFIX,'');
let byName=null;
function libraryDish(name) {
  if(!byName){byName=new Map();for(const dish of library)byName.set(dish.name,dish);for(const dish of library)if(!byName.has(plain(dish.name)))byName.set(plain(dish.name),dish);}
  const short=plain(name);
  return byName.get(name) || (short.length>1?byName.get(short):null) || null;
}
// The family's recipes: matched by name, tagged, or still waiting for tags.
function bookOf() {
  const matched=new Map(),tagged=[],untagged=[];
  for(const card of savedRecipes()) {
    const dish=libraryDish(card.name);
    if(dish){if(!matched.has(dish.name))matched.set(dish.name,card);}
    else if(card.tags?.v===TAG_VERSION)tagged.push(card);
    else untagged.push(card);
  }
  return {matched,tagged,untagged,count:matched.size+tagged.length};
}
function buildPool(scope) {
  const {matched,tagged}=bookOf();
  const lib=library.map(dish=>matched.has(dish.name)?{...dish,recipeId:matched.get(dish.name).id}:dish);
  const own=tagged.map(card=>{const {v,...tags}=card.tags;return {...tags,region:tags.cuisine.split('/').pop(),id:card.id,name:card.name,img:coverUrl(card),own:true,recipeId:card.id,recipe:{servings:card.servings}};});
  return scope==='book'?[...lib.filter(dish=>dish.recipeId),...own]:[...lib,...own];
}

// Untagged recipes are tagged in the background, ten at a time, once per page visit.
let tagging=false,tagFailed=new Set();
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function tagBook() {
  if(tagging || !A.user || A.offline || !library)return;
  const asked=bookOf().untagged.filter(card=>!tagFailed.has(card.id)).slice(0,10).map(card=>({id:card.id,name:card.name}));
  if(!asked.length)return;
  const account=A.user.id;tagging=true;
  try {
    const data=await request('/api/recipes/tags',{ids:asked.map(row=>row.id)});
    // Saved between the family's own changes: wait for one in progress, try again after a conflict.
    for(let n=0;n<5;n++) {
      for(let k=0;k<40 && A.syncing;k++)await pause(500);
      if(A.user?.id!==account)return;
      const tags={};
      for(const {id,name} of asked)if(data.tags?.[id] && state.recipes.some(card=>card.id===id && card.name===name))tags[id]=data.tags[id];
      if(!Object.keys(tags).length)break;
      try{await mutate('recipe.tags',{tags},()=>{});break;}catch{await pause(3000);}
    }
  } catch {/* Not tagged this time; the next visit asks again. */}
  finally {
    tagging=false;
    // Each recipe is asked for once per visit, whatever came back.
    for(const {id} of asked)tagFailed.add(id);
  }
  try{render();}catch{/* The page was closed meanwhile. */}
  void tagBook();
}

// ---- 记录和偏好：登录后存服务器（只有自己能读），没登录存在这台设备 ----
let owner=null,runs=[],prefs=null,unsynced=new Set(),prefsDirty=false,uploadTimer=null;
const blankPrefs=()=>({occasion:'简单',scope:'all',avoid:[],noAsk:[],forgetBefore:0});
const localKey=()=>'together-picks-'+(A.user?.id || 'guest');
function cleanPrefs(value) {
  const ids=P().AVOIDS.map(row=>row.id),out={...blankPrefs(),...(value || {})};
  out.occasion=out.occasion==='丰盛'?'丰盛':'简单';
  out.scope=out.scope==='book'?'book':'all';
  out.avoid=ids.filter(id=>(value?.avoid || []).includes(id));
  out.noAsk=ids.filter(id=>(value?.noAsk || []).includes(id));
  out.forgetBefore=Number.isFinite(out.forgetBefore)?out.forgetBefore:0;
  return out;
}
function saveLocal() {keep(localKey(),{runs:runs.slice(-300),prefs,unsynced:[...unsynced],prefsDirty});}
async function request(path,body) {
  const response=await fetch(path,{credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error || '记录保存失败');
  return data;
}
// Switching account (or signing out) loads that account's own records.
async function loadRecords() {
  const key=localKey();if(owner===key)return;
  owner=key;
  const saved=read(key,{});
  runs=Array.isArray(saved.runs)?saved.runs:[];prefs=cleanPrefs(saved.prefs);unsynced=new Set(saved.unsynced || []);prefsDirty=Boolean(saved.prefsDirty);
  if(!A.user)return;
  try {
    const data=await request('/api/picks');
    if(owner!==key)return;
    const byId=Object.fromEntries(data.runs.map(row=>[row.id,row]));
    for(const row of runs)if(unsynced.has(row.id) || !byId[row.id])byId[row.id]=row;
    runs=Object.values(byId).sort((a,b)=>a.startedAt<b.startedAt?-1:1);
    if(data.prefs && !prefsDirty)prefs=cleanPrefs(data.prefs);
    saveLocal();upload();
  } catch {/* Offline: the device copy is used and uploaded later. */}
}
// Uploads wait for a quiet moment, so a run of taps is one request.
function upload(delay=0) {
  clearTimeout(uploadTimer);
  if(!A.user)return;
  const key=owner;
  uploadTimer=setTimeout(async()=>{
    try {
      for(const id of [...unsynced]) {
        const row=runs.find(item=>item.id===id);
        if(row)await request('/api/picks',{run:row});
        if(owner!==key)return;
        unsynced.delete(id);
      }
      if(prefsDirty){await request('/api/picks/prefs',{prefs});if(owner===key)prefsDirty=false;}
      if(owner===key)saveLocal();
    } catch {/* Kept as unsynced; tried again with the next change. */}
  },delay);
}
function savePrefs() {prefsDirty=true;saveLocal();upload(800);}

// ---- 一次推荐 ----
let pool=[],st=null,view='occasion',set=[],ask=null,snaps=[],run=null,shownAt=0,dishStart=null,mealChoice=null,profile=null,busy=false;
export let lastSwipe=0;

function autoMeal() {
  const h=new Date().getHours();
  return h>=5&&h<10?'早餐':h>=10&&h<14?'午餐':h>=14&&h<21?'晚餐':'夜宵';
}
// Dishes chosen in the last few days come up less; dishes seen today a little less.
function memoryNow() {
  const now=Date.now(),seen={};
  for(const row of runs) {
    const t=Date.parse(row.startedAt);if(!(now-t<7*864e5))continue;
    for(const screen of row.screens || [])for(const name of screen.shown || [])if(!seen[name]?.chosen)seen[name]={t};
    for(const screen of row.screens || [])if(screen.reason==='recent')for(const name of screen.shown || [])seen[name]={t,chosen:true};
    for(const dish of row.dishes || [])seen[dish.name]={t,chosen:true};
  }
  const out={};
  for(const [name,x] of Object.entries(seen)) {
    const days=(now-x.t)/864e5,value=x.chosen?2.5*Math.exp(-days/3):0.8*Math.exp(-days*2);
    if(value>0.05)out[name]=value;
  }
  return out;
}
function saveRun() {
  if(!run)return;
  const copy=JSON.parse(JSON.stringify(run)),index=runs.findIndex(row=>row.id===copy.id);
  if(index>=0)runs[index]=copy;else runs.push(copy);
  unsynced.add(copy.id);saveLocal();upload(1500);
}
function ensureRun() {
  if(run)return;
  run={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),version:10,app:true,mode:'linear',algo:P().VERSION,tagsVersion:'v3',
    meal:st.mealType || '不限',mealAuto:mealChoice===null,occasion:st.occasion,scope:prefs.scope,avoid:st.avoid.slice(),source:'推荐菜',
    startedAt:new Date().toISOString(),status:'open',dishes:[],screens:[],memory:profile?.k?{sessions:profile.k,fav:P().favorites(profile)}:null};
}
function closeRun() {
  if(run && run.status==='open'){run.status=run.dishes.length?'done':'quit';saveRun();}
  run=null;
}
function begin(asked) {
  closeRun();
  const meal=mealChoice===null?autoMeal():mealChoice==='不限'?null:mealChoice;
  // Only the recipes: needs a few of them to compare; otherwise everything.
  const scope=prefs.scope==='book' && bookOf().count>=MIN_BOOK?'book':'all';
  pool=buildPool(scope);
  profile=P().buildProfile(pool,runs,{forgetBefore:prefs.forgetBefore || 0});
  st=P().create(pool,{mealType:meal,memory:memoryNow(),occasion:asked?prefs.occasion:null,avoid:prefs.avoid,noAsk:prefs.noAsk,profile,recent:profile.recent});
  snaps=[];dishStart=null;ask=null;set=[];
  if(!asked){view='occasion';return;}
  show();
}
function show() {
  set=P().nextSet(st);
  if(!set.length){view='empty';return;}
  if(set.length===1)st.champion=set[0];
  if(P().finished(st) || set.length===1){view='confirm';return;}
  view='choose';shownAt=Date.now();if(dishStart===null)dishStart=shownAt;
}
function push() {snaps.push({state:P().snapshot(st),view,set:set.slice(),ask,run:run?JSON.parse(JSON.stringify(run)):null,shownAt,dishStart});}
function logScreen(pick,extra) {
  const entry={dish:st.picked.length+1,round:st.round+1,shown:set.map(i=>pool[i].name),pick,kind:st.kind,focus:st.focus,
    kept:st.champion!==null&&set.includes(st.champion)?pool[st.champion].name:null,left:P().remaining(st),ms:Date.now()-shownAt,...extra};
  run.screens.push(entry);return entry;
}
const withGuess=entry=>{if(st.last)entry.p=st.last.p;};
function advance() {
  saveRun();
  if(P().finished(st)){view='confirm';return;}
  ask=P().nextAsk(st);
  if(ask){view='ask';shownAt=Date.now();return;}
  show();
}
// Every engine step happens here: a failure leaves the page as it was.
function step(fn) {
  if(!st)return;
  try{fn();}catch(error){toast(error.message || '这一步没有成功');}
  render();
}

// ---- 加进这一餐 ----
// A library dish becomes a trial card with its prepared recipe; a dish the
// family already keeps under the same name uses that recipe instead.
const ownRecipe=dish=>dish.recipeId?savedRecipes().find(card=>card.id===dish.recipeId):null;
function libraryCard(dish,trial=true) {
  const lines=[],ingredients=dish.recipe.ingredients.map(([name,quantity,unit])=>{
    const known=quantity!==null && Boolean(unit),quote=known?`${name} ${quantity}${unit}`:name;lines.push(quote);
    return {name,iconId:fixedIcon({name}),quantity:known?quantity:null,unit:unit || '',pending:!known,evidence:quote};
  });
  const [evidenceId]=store.register([{kind:'article',text:'推荐菜库里的家常做法，由 AI 生成（非来源原文，使用前核对）\n'+lines.join('\n'),locator:'AI生成 · 推荐菜库'}]);
  return store.normalize({id:dish.id,name:dish.name,servings:1,...(trial?{trial:true,tag:'新菜'}:{}),art:dish.img,ingredients,steps:dish.recipe.steps.slice(),
    evidenceIds:[evidenceId],source:'',reviewMode:'推荐菜库 · AI 生成',peopleNote:`大约够 ${dish.recipe.servings} 个人吃`});
}
async function addDishes(indices) {
  if(state.meal.status!=='draft')throw Error('本餐菜单已固定，暂时不能加菜');
  const ids=[];
  for(const i of indices) {
    const dish=pool[i];let id=ownRecipe(dish)?.id;
    if(!id && !dish.recipe.ingredients)throw Error(`菜谱里已经没有${dish.name}了`);
    if(!id) {
      // One step: the trial card (unless it is already there) and its place in this meal.
      id=dish.id;
      const card=state.recipes.find(row=>row.id===id) || libraryCard(dish);
      if(!state.meal.selections.some(row=>row.recipeId===id))
        await mutate('meal.try',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>{if(!state.recipes.some(row=>row.id===id))state.recipes.unshift(card);C.toggleDish(state,id);});
    } else if(!state.meal.selections.some(row=>row.recipeId===id))await mutate('meal.pick',{recipeId:id,selected:true},()=>C.toggleDish(state,id));
    ids.push(id);
  }
  return ids;
}

// ---- 从推荐菜里挑，收进菜谱 ----
const FORMS=['配饭的菜','面粉','饭类','饺包馄饨','粥','饼小吃','锅类','西式','轻食沙拉'];
const MAINS=['猪','牛','羊','鸡鸭','鱼','虾','蟹','贝螺','其他海鲜','蛋','豆制品','蔬菜','内脏','其他肉'];
const SHOWN=60;
let browse={open:false,q:'',form:'',main:'',chosen:new Set()};
function browseSheet() {
  let vm;
  if(!library){loadLibrary();vm={loading:!loadError,error:loadError};}
  else {
    const kept=new Set(savedRecipes().map(card=>libraryDish(card.name)?.name).filter(Boolean));
    const q=browse.q.trim().replace(/\s+/g,'');
    const found=library.filter(dish=>(!browse.form || dish.form.split('/')[0]===browse.form)
      && (!browse.main || dish.mains.some(m=>m.split('/')[0]===browse.main))
      && (!q || dish.name.includes(q) || dish.recipe.ingredients.some(([name])=>name.includes(q))));
    const forms=FORMS.filter(id=>library.some(d=>d.form.split('/')[0]===id)),mains=MAINS.filter(id=>library.some(d=>d.mains.some(m=>m.split('/')[0]===id)));
    vm={q:browse.q,
      forms:[{id:'',label:'全部',on:!browse.form},...forms.map(id=>({id,label:id,on:browse.form===id}))],
      mains:[{id:'',label:'不限主料',on:!browse.main},...mains.map(id=>({id,label:id,on:browse.main===id}))],
      countLabel:found.length?`${found.length} 道`+(browse.chosen.size?`，已勾选 ${browse.chosen.size} 道`:''):'没有找到，换个说法试试',
      rows:found.slice(0,SHOWN).map(dish=>({id:dish.id,name:dish.name,img:dish.img,kept:kept.has(dish.name),chosen:browse.chosen.has(dish.id),
        detail:[P()?.FORM_LABEL?.[dish.form] || leaf(dish.form),dish.mains.map(leaf).slice(0,2).join('、'),dish.time==='快'?'做得快':''].filter(Boolean).join(' · ')})),
      more:Math.max(0,found.length-SHOWN),chosen:browse.chosen.size};
  }
  // The same job id keeps the scroll position while ticking and filtering.
  sheetView('从推荐菜里挑','library',{vm},'library','library');browse.open=true;
}
async function keepChosen() {
  const kept=new Set(savedRecipes().map(card=>libraryDish(card.name)?.name));
  const dishes=library.filter(dish=>browse.chosen.has(dish.id) && !kept.has(dish.name));
  if(!dishes.length)throw Error('先勾选想收的菜');
  if(dishes.length>50)throw Error('一次最多收 50 道菜');
  // A dish already tried in a meal keeps its card; it just stops being a trial.
  const cards=dishes.map(dish=>{const {trial,tag,...card}=state.recipes.find(row=>row.id===dish.id) || libraryCard(dish,false);return card;});
  const evidence=Object.fromEntries(cards.flatMap(card=>store.resolve(card)).map(row=>[row.id,row]));
  await mutate('recipe.keep',{recipes:cards,evidence},()=>{for(const card of cards){const index=state.recipes.findIndex(row=>row.id===card.id);if(index<0)state.recipes.unshift(card);else state.recipes[index]=card;}});
  cards.forEach(rememberReal);closeSheet();toast(`已收进菜谱 ${cards.length} 道`);
}
export const openLibrary=()=>{browse={open:true,q:'',form:'',main:'',chosen:new Set()};browseSheet();};

// ---- 页面数据 ----
const leaf=value=>value.split('/').pop();
function shortTags(d) {
  const out=[];
  if(d.heat>0)out.push(d.spicy==='麻辣'?'麻辣':P().LEVELS.heat[d.heat]);
  const taste=d.flavors.map(v=>v.split('/')[0]).find(v=>['酸','甜','酸甜'].includes(v));if(taste)out.push(taste);
  if(d.rich!==1)out.push(P().LEVELS.rich[d.rich]);
  if(d.soup===2)out.push('带汤');
  if(d.cold)out.push('凉的');
  return out.slice(0,3).join(' · ');
}
function tasteLabel(tag) {
  const [dim,value]=tag.split(':');
  if(dim==='形式')return P().FORM_LABEL[value] || value;
  return tag==='冷热:凉'?'凉的':value;
}
function dishModel(i) {
  const d=pool[i];
  return {index:i,name:d.name,img:d.img,sketch:!d.own,tags:shortTags(d),champ:i===st.champion,source:d.recipeId?'我们的菜谱':'新菜'};
}
const names=list=>list.map(i=>pool[i].name);

export function pickModel() {
  const locked=state.meal.status!=='draft',count=state.meal.selections.length;
  const vm={locked,mealLink:count || locked?{title:count?`这一餐已经有 ${count} 道菜`:'这一餐正在进行',detail:locked?'本餐菜单与准备进度都在这里。':'选好后，交给今天的主厨。'}:null};
  if(!window.DishPicker){vm.view='error';vm.error='推荐功能没有加载成功，请刷新页面';return {vm};}
  // Another account (or none): its own records; the device copy is used at once,
  // the server copy restarts the session only if nothing was chosen yet.
  if(owner!==localKey()){run=null;st=null;void loadRecords().then(()=>{if(!run){st=null;try{render();}catch{}}});}
  if(!library){loadLibrary();vm.view=loadError?'error':'loading';vm.error=loadError;return {vm};}
  if(!st)begin(false);
  const total=P().totalRounds(st),fav=st.fromMemory?P().favorites(profile).map(tasteLabel):[];
  Object.assign(vm,{view,undo:snaps.length>0,
    meals:[...MEALS,'不限'].map(name=>({name,on:name===(st.mealType || '不限')})),
    memo:st.fromMemory?`按你平时的口味起步${fav.length?'，记得你常吃'+fav.join('、'):''}`:'',
    chips:view==='occasion'?[]:P().chips(st),left:P().remaining(st),
    picked:run?run.dishes.map(row=>row.name):[]});
  if(view==='occasion') {
    vm.occasions=OCCASIONS.map(row=>({...row,on:row.id===prefs.occasion}));
    const book=bookOf(),few=book.count<MIN_BOOK;
    vm.scopes=[{id:'all',label:'菜谱 + 推荐菜',on:prefs.scope!=='book' || few},{id:'book',label:'只用菜谱',on:prefs.scope==='book' && !few,off:few}];
    vm.scopeNote=few?`菜谱里能参与推荐的菜有 ${book.count} 道，够 ${MIN_BOOK} 道才能只用菜谱`:`菜谱里有 ${book.count} 道菜参与推荐`;
    if(book.untagged.length)vm.scopeNote+=A.user?(tagging || book.untagged.some(card=>!tagFailed.has(card.id))?`，还有 ${book.untagged.length} 道在整理`:`，${book.untagged.length} 道暂时整理不了`):`，另外 ${book.untagged.length} 道登录后整理好才能参与`;
    void tagBook();
  }
  if(view==='choose') {
    vm.title=st.round>=total-1?'最后选一个':'吃这个，还是那个？';
    vm.meter=`第 ${Math.min(st.round+1,total)} / ${total} 轮`;
    vm.pair=set.map(dishModel);vm.also=names(st.also);
    vm.teach=st.round===0 && !read(SWIPED_KEY,false);
    vm.settle=st.champion!==null?pool[st.champion].name:'';
  }
  if(view==='ask') {
    vm.ask={text:ask.text,why:ask.why.length?`${ask.dir>0?'你刚选了':'你刚跳过了'}：${ask.why.join('、')}`:'',
      choices:ask.choices || PLAIN_CHOICES,
      tip:ask.avoid?'选“以后别推”之后每次都不再出现，可以在上面撤销；“今天不想”只管这一次。':`选“对”还剩 ${ask.kept} 道，选“不想吃”还剩 ${ask.keptNo} 道，随时可以撤销。`};
  }
  if(view==='reason')vm.reasons=P().REASONS;
  if(view==='confirm') {
    const d=pool[st.champion];
    vm.dish={...dishModel(st.champion),region:d.region+(d.region==='家常'?'菜':''),people:d.recipe.servings,
      main:d.mains.map(leaf).slice(0,3).join('、'),method:leaf(d.method)};
    vm.also=names(st.also);vm.backups=names(P().backups(st));vm.more=P().remaining(st)>1;
    vm.addLabel=st.also.length?`这 ${1+st.also.length} 道加入这一餐`:'加入这一餐';
  }
  if(view==='added')vm.added=run?run.dishes.map(row=>({name:row.name,img:pool.find(d=>d.name===row.name)?.img || '/assets/dishes/v1/256/default-dish.png'})):[];
  if(view==='empty')vm.strict=P().chips(st).length>0;
  return {vm};
}

// ---- 操作 ----
function choose(i,via) {
  step(()=>{ensureRun();push();const entry=logScreen(pool[i].name,{via,ms:Date.now()-shownAt});P().pick(st,i,set);withGuess(entry);advance();});
}
function chooseBoth(via) {
  step(()=>{ensureRun();push();const entry=logScreen('两个都想吃',{via,ms:Date.now()-shownAt});P().both(st,set);withGuess(entry);advance();});
}
export const actions={
  'pick-mode'(d) {mode=d.mode==='list'?'list':'pick';keep(MODE_KEY,mode);render();window.scrollTo({top:0,behavior:'instant'});},
  'pick-retry'() {loadError='';loadLibrary();render();},
  'pick-occasion'(d) {step(()=>{prefs.occasion=d.occasion==='丰盛'?'丰盛':'简单';savePrefs();begin(true);});},
  'pick-scope'(d) {if(d.off==='true')return;prefs.scope=d.scope==='book'?'book':'all';savePrefs();render();},
  'library-browse'() {openLibrary();},
  'library-retry'() {loadError='';browseSheet();},
  'library-filter'(d) {browse[d.kind==='main'?'main':'form']=d.value || '';browseSheet();},
  'library-toggle'(d) {if(browse.chosen.has(d.id))browse.chosen.delete(d.id);else browse.chosen.add(d.id);browseSheet();},
  async 'library-keep'() {if(busy)return;busy=true;try{await keepChosen();}finally{busy=false;}},
  'pick-meal'(d) {step(()=>{mealChoice=d.meal;begin(view!=='occasion');});},
  'pick-choose'(d) {if(view==='choose')choose(Number(d.index),'tap');},
  'pick-both'() {if(view==='choose')chooseBoth('tap');},
  'pick-none'() {if(view==='choose'){view='reason';render();}},
  'pick-back'() {view='choose';render();},
  'pick-reason'(d) {step(()=>{ensureRun();push();logScreen('都不想吃',{reason:d.id});P().reject(st,set,d.id);view='choose';advance();});},
  'pick-answer'(d) {
    step(()=>{
      if(!ask)return;
      ensureRun();push();
      const label=(ask.choices || PLAIN_CHOICES).find(row=>row.key===d.choice).label;
      run.screens.push({dish:st.picked.length+1,round:st.round,ask:ask.id,question:ask.text,dir:ask.dir,answer:label,kept:ask.kept,shown:[],via:'tap',ms:Date.now()-shownAt});
      P().answer(st,ask,d.choice);
      // 忌口：答"以后别推"记进账号；答"不是"以后不再问
      if(ask.avoid && d.choice==='yes'){prefs.avoid=st.avoid.slice();savePrefs();}
      if(ask.avoid && d.choice==='any'){prefs.noAsk=[...new Set([...prefs.noAsk,ask.avoid])];savePrefs();}
      ask=null;advance();
    });
  },
  'pick-untag'(d) {
    step(()=>{
      if(d.id.startsWith('v:')){prefs.avoid=prefs.avoid.filter(id=>id!==d.id.slice(2));savePrefs();}
      ensureRun();push();
      run.screens.push({dish:st.picked.length+1,round:st.round,untag:d.id,shown:[],ms:0});
      P().unsure(st,d.id);saveRun();
      if(view==='empty')show();
      else if(view==='ask'){ask=P().nextAsk(st);if(!ask)show();}
    });
  },
  'pick-settle'() {
    step(()=>{if(st.champion===null)return;ensureRun();push();run.screens.push({dish:st.picked.length+1,round:st.round,settle:pool[st.champion].name,left:P().remaining(st),shown:[],ms:Date.now()-shownAt});view='confirm';saveRun();});
  },
  'pick-more'() {step(()=>{push();P().moreRound(st);show();});},
  'pick-redo'() {step(()=>{ensureRun();push();P().redo(st);saveRun();show();});},
  'pick-undo'() {
    step(()=>{const s=snaps.pop();if(!s)return;P().restore(st,s.state);view=s.view;set=s.set;ask=s.ask;run=s.run;shownAt=Date.now();dishStart=s.dishStart;saveRun();});
  },
  async 'pick-add'() {
    if(busy || view!=='confirm')return;
    if(state.meal.status!=='draft')throw Error('本餐菜单已固定，暂时不能加菜');
    busy=true;
    try {
      const main=st.champion,also=st.also.slice();
      const ids=await addDishes([main,...also]);
      ensureRun();
      run.dishes.push({name:pool[main].name,recipeId:ids[0],taps:st.taps,rejects:st.rejects,ms:dishStart?Date.now()-dishStart:0,rounds:st.round,backups:P().backups(st).map(i=>pool[i].name)});
      also.forEach((i,k)=>run.dishes.push({name:pool[i].name,recipeId:ids[k+1],both:true,taps:0,ms:0}));
      run.status='done';
      P().nextDish(st);view='added';dishStart=null;snaps=[];saveRun();
      toast(`${[main,...also].map(i=>pool[i].name).join('、')} 已加入这一餐`);
    } finally {busy=false;render();}
  },
  'pick-next'() {step(()=>{show();});},
  'pick-restart'() {step(()=>{begin(false);});},
  'pick-forget'() {step(()=>{prefs.forgetBefore=Date.now();savePrefs();begin(view!=='occasion');toast('之前的记录不再用来猜口味，记录本身还在');});},
};

// ---- 手势：左右滑选一边，上滑两个都想吃，下滑都不想吃；点一下也行 ----
const FAR=70;
let drag=null;
const cardsOf=box=>[...box.querySelectorAll('.pick-dish')];
function paint(cards,axis,d) {
  const t=Math.max(-1,Math.min(1,d/120)),a=Math.abs(t);
  cards.forEach((card,k)=>{
    card.style.transition='none';
    if(axis==='x') {
      const fav=k===(t>0?1:0);
      card.style.transform=`translateX(${d*.25}px) rotate(${t*(fav?3:1.5)}deg) scale(${fav?1+.08*a:1-.1*a})`;
      card.style.opacity=fav?1:1-.55*a;card.dataset.stamp=fav&&a>.4?'就它':'';
    } else {
      const up=t<0;
      card.style.transform=`translateY(${d*.35}px) rotate(${(k?1:-1)*a*2}deg) scale(${up?1+.05*a:1-.08*a})`;
      card.style.opacity=up?1:1-.55*a;card.dataset.stamp=a>.4?(up?'都要':'不要'):'';
    }
  });
}
function settle(cards) {cards.forEach(card=>{card.style.transition='';card.style.transform='';card.style.opacity='';card.dataset.stamp='';});}
export function installPick() {
  onSheetLeave(()=>{browse.open=false;});
  document.addEventListener('input',event=>{if(event.target.id==='library-search'){browse.q=event.target.value;browseSheet();}});
  document.addEventListener('pointerdown',event=>{
    const box=event.target.closest('[data-pick-pair]');
    if(!box || event.button || view!=='choose')return;
    drag={box,x:event.clientX,y:event.clientY,axis:null,id:event.pointerId};
  });
  document.addEventListener('pointermove',event=>{
    if(!drag || event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.axis){if(Math.abs(dx)<8&&Math.abs(dy)<8)return;drag.axis=Math.abs(dx)>=Math.abs(dy)?'x':'y';}
    if(drag.axis==='y')event.preventDefault();
    paint(cardsOf(drag.box),drag.axis,drag.axis==='x'?dx:dy);
  },{passive:false});
  const end=event=>{
    if(!drag || event.pointerId!==drag.id)return;
    const item=drag;drag=null;
    const cards=cardsOf(item.box);settle(cards);
    if(!item.axis || event.type==='pointercancel')return;
    lastSwipe=Date.now();
    const d=item.axis==='x'?event.clientX-item.x:event.clientY-item.y;
    if(Math.abs(d)<FAR)return;
    keep(SWIPED_KEY,true);
    if(item.axis==='x'){const card=cards[d>0?1:0];if(card)choose(Number(card.dataset.index),'swipe');}
    else if(d<0)chooseBoth('swipe');
    else {view='reason';render();}
  };
  document.addEventListener('pointerup',end);
  document.addEventListener('pointercancel',end);
  document.addEventListener('keydown',event=>{
    if(!pickMode() || state.page!=='recipes' || view!=='choose' || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || document.getElementById('sheet')?.open)return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){const i=set[event.key==='ArrowRight'?1:0];if(i===undefined)return;choose(i,'key');}
    else if(event.key==='ArrowUp')chooseBoth('key');
    else if(event.key==='ArrowDown'){view='reason';render();}
    else return;
    event.preventDefault();
  });
}
// Signing in or out: the next visit loads that account's records and starts fresh.
// Each step was already saved, so the open session is simply dropped.
export function forgetPickView() {tagFailed=new Set();clearTimeout(uploadTimer);run=null;st=null;owner=null;runs=[];unsynced=new Set();view='occasion';}
