/* Page controller: loads the kitchen, renders pages, and routes every
 * data-action click and data-form submit to the feature that owns it. */
import { C, A, KEY, state, store, setState, setStore, setRenderer, render, persist, transact } from './context.js';
import { toast, closeSheet, installSheet } from './sheets.js';
import { oneRecipe, fixedIcon } from './helpers.js';
import * as controls from './controls.js';
import * as account from './account.js';
import * as generation from './generation.js';
import * as kitchen from './kitchen.js';
import * as recipes from './recipes.js';
import * as meal from './meal.js';
import * as records from './records.js';
import * as pick from './pick.js';

// Guest kitchen from this device, migrating older recipe storage and portions.
function loadLocal() {
  try {
    const saved=JSON.parse(localStorage.getItem(KEY) || 'null');
    const original=RecipeData.createStore(JSON.parse(localStorage.getItem('together-recipes') || '[]'));
    setStore(RecipeData.createStore(saved?.recipeData || original.snapshot(original.recipes)));
    setState(saved?.state?.version===1 ? {...saved.state,recipes:store.recipes} : C.seed());
    for(const card of original.recipes) if(!state.recipes.some(row=>row.id===card.id)) state.recipes.push(store.normalize({...card,evidence:original.resolve(card)}));
    state.stocks=state.stocks.map(stock=>({...stock,iconId:fixedIcon(stock)}));
    state.recipes=state.recipes.map(card=>{
      if(card.servings!==1 && state.meal.status==='draft')for(const selection of state.meal.selections)if(selection.recipeId===card.id)selection.servings/=card.servings;
      return store.normalize(oneRecipe({...card,ingredients:card.ingredients.map(row=>({...row,iconId:fixedIcon(row)}))}));
    });
    return '';
  } catch(error) {setState(C.seed());setStore(RecipeData.createStore());return '本机记录读取失败，本次先显示演示数据。原记录未删除。';}
}

function syncNote() {
  if(!A.user || !(A.offline || A.syncing || A.pending))return null;
  return A.offline?{text:'当前离线 · 正在查看本机留档。',action:'reconnect',label:'重新连接'}:A.syncing?{text:'正在保存到家庭…'}:{text:'上次修改尚未确认。',action:'retry-sync',label:'重试同步'};
}
const pages={kitchen:kitchen.kitchenModel,recipes:recipes.recipesModel,meal:meal.mealModel,mine:records.mineModel};
// The foodie's 点菜 page opens on 今天吃什么; a button switches to the recipe list.
const viewOf=page=>page==='recipes'&&pick.pickMode()?'pick':page;
function renderPage() {
  if(state.role==='foodie' && state.page==='kitchen') state.page='recipes';
  window.KonstaUI.roles(state.role,account.avatarModel(A.user));
  const tabs=[...(state.role==='chef'?[['kitchen','厨房','kitchen']]:[]),['recipes',state.role==='chef'?'菜谱':'点菜',state.role==='chef'?'recipes':'order'],['meal','这一餐','meal'],['mine','我的','mine']];
  window.KonstaUI.navigation(tabs.map(([page,label,graphic])=>`<button data-action="nav" data-page="${page}" class="${state.page===page?'active':''}" ${state.page===page?'aria-current="page"':''}><img class="navigation-image" src="/assets/navigation/v1/128/${graphic}.png" width="32" height="32" alt=""><span>${label}</span>${page==='meal'&&state.meal.selections.length?`<b class="nav-count">${state.meal.selections.length}</b>`:''}</button>`).join(''));
  const page=pages[state.page]?state.page:'kitchen';
  const name=viewOf(page);
  window.KonstaUI.view('screen',name,name==='pick'?pick.pickModel():pages[page](),name,syncNote());
}

const shellActions={
  close() {closeSheet();},
  nav(d) {transact(()=>{state.page=d.page;},false);window.scrollTo({top:0,behavior:'instant'});},
  role(d) {
    if(d.role===state.role)return;
    transact(()=>{state.role=d.role;if(state.page==='kitchen'&&d.role==='foodie')state.page='recipes';},false);
  },
};
// One owner per action and per form; a duplicate name is a wiring mistake.
function merge(...maps) {
  const merged={};
  for(const map of maps)for(const [name,handler] of Object.entries(map)) {if(merged[name])throw Error('重复的操作：'+name);merged[name]=handler;}
  return merged;
}
const actions=merge(shellActions,controls.actions,account.actions,generation.actions,kitchen.actions,recipes.actions,meal.actions,records.actions,pick.actions);
const forms=merge(generation.forms,kitchen.forms,recipes.forms,meal.forms);
// Reading and navigating stay available while a household change is saving.
const whileSyncing=['nav','role','space','close','recipe','stock','zone-stocks','settings','family','copy-invite'];

function installDispatch() {
  document.addEventListener('click',async event=>{
    const target=event.target.closest('[data-action]');if(!target || target.disabled || Date.now()-Math.max(meal.lastSwipe,pick.lastSwipe)<250) return;
    const d=target.dataset,handler=actions[d.action];if(!handler)return;
    if(!A.ready){toast('正在检查登录状态，请稍等');return;}
    // 今天吃什么 only touches the household when a dish is added.
    if(A.syncing && !whileSyncing.includes(d.action) && !(d.action.startsWith('pick-') && d.action!=='pick-add')){toast('正在保存到家庭，请稍等');return;}
    if(state.meal.status!=='draft' && ['pick','random'].includes(d.action)){toast('本餐菜单已固定，暂无法点菜',null,2400);return;}
    // Handlers run synchronously up to their first await, so guest changes show at once.
    try {const result=handler(d,target,event);if(result?.then)await result;}
    catch(error) {toast(error.message);}
  });
  document.addEventListener('submit',async event=>{
    const element=event.target.closest('[data-form]');if(!element) return;event.preventDefault();
    const values=Object.fromEntries(new FormData(element)),type=element.dataset.form;
    if(type.startsWith('account-')){await account.accountSubmit(element,values);return;}
    if(!A.ready || A.syncing){element.querySelector('.form-error').textContent='正在同步，请稍后再保存';return;}
    try {const result=forms[type]?.(element,values);if(result?.then)await result;}
    catch(error) {element.querySelector('.form-error').textContent=error.message;}
  });
}

export function start() {
  const bootError=loadLocal();
  setRenderer(renderPage);
  // Order matters: open lists close before an action runs.
  installSheet();controls.installControls();installDispatch();
  account.installAccount();generation.installGeneration();kitchen.installKitchen();recipes.installRecipes();meal.installMeal();records.installRecords();pick.installPick();
  // Another tab changed the guest kitchen.
  window.addEventListener('storage',event=>{if(A.user || event.key!==KEY || !event.newValue)return;try{const saved=JSON.parse(event.newValue);setStore(RecipeData.createStore(saved.recipeData));setState({...saved.state,recipes:store.recipes});render();}catch{toast('本机页面同步失败，请刷新后核对');}});
  let viewAccountId=null;
  void A.start({
    apply(data) {
      let view={role:state.role,page:state.page,spaceIndex:state.spaceIndex};
      if(viewAccountId!==A.user.id){generation.forgetJobs();try{const cached=JSON.parse(localStorage.getItem('together-account-cache-'+A.user.id));if(cached?.state)view={role:cached.state.role==='foodie'?'foodie':'chef',page:['kitchen','recipes','meal','mine'].includes(cached.state.page)?cached.state.page:'kitchen',spaceIndex:Number.isInteger(cached.state.spaceIndex)?cached.state.spaceIndex:0};}catch(_){}viewAccountId=A.user.id;}
      setStore(RecipeData.createStore(data.recipeData));
      setState({...data.state,...view,recipes:store.recipes.map(card=>store.normalize(oneRecipe(card)))});
      state.stocks=state.stocks.map(stock=>({...stock,iconId:fixedIcon(stock)}));
      persist();
    },
    guest() {
      closeSheet();viewAccountId=null;kitchen.forgetKitchenView();recipes.forgetRecipesView();pick.forgetPickView();account.forgetProfile();generation.forgetJobs();
      let saved;try{saved=JSON.parse(localStorage.getItem(KEY) || 'null');}catch(_){}
      const initial=saved?.state || C.seed();setStore(RecipeData.createStore(saved?.recipeData || initial.recipes));
      setState({...initial,recipes:store.recipes,page:'mine'});
    },render,notify:toast
  });
  render();if(bootError)toast(bootError);
  if(navigator.serviceWorker && !window.Capacitor?.isNativePlatform?.())navigator.serviceWorker.register('/offline-worker.js').catch(()=>{});
}
