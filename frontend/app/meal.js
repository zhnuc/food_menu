/* This meal: menu, preparing food (buttons or left/right swipe), seasonings,
 * the shopping list, cooking and finishing. */
import { C, state, render, mutate, after } from './context.js';
import { toast, sheetView, noteSheet, openScene, closeSheet, sheetOpen } from './sheets.js';
import { fmt, coverUrl, quantityLabel, unitField, stapleLabels, location } from './helpers.js';
import { openRecipe } from './recipes.js';

export function mealModel() {
  const status=state.meal.status,draft=status==='draft',chef=state.role==='chef';
  const dishes=(draft?C.draftDishes(state):state.meal.dishes).map(dish=>{const cover=coverUrl(dish);return {id:dish.id,name:dish.name,cover,illustration:cover.startsWith('/assets/dishes/'),servings:fmt(dish.targetServings),buy:Boolean(dish.buy)};});
  const vm={status,chef,label:{draft:'选菜中',locked:'准备中',cooking:'烹饪中',done:'已完成',cancelled:'已取消'}[status],step:['draft','locked','cooking','done'].indexOf(status),empty:draft && !dishes.length,dishes};
  if(draft)vm.needs=C.needsFor(C.draftDishes(state)).filter(need=>!C.water(need)).map(need=>({id:need.id,label:`${need.name} ${quantityLabel(need)}`,staple:C.staple(state,need)}));
  if(status==='locked') {
    // Water is always at hand; staples are ready by status; the rest is counted.
    const needs=state.meal.needs.filter(need=>!C.water(need)),done=needs.filter(need=>C.ready(state,need)),icon=need=>IngredientIcons.url(need.name,'other',need.iconId);
    const staples=needs.filter(need=>C.staple(state,need)),counted=needs.filter(need=>!C.staple(state,need));
    const rows=counted.filter(need=>!C.ready(state,need)).map(need=>{
      const have=C.totalAvailable(state,need),left=C.remaining(state,need),used=C.allocations(state,need.id);
      return {id:need.id,name:need.name,icon:icon(need),recipes:need.recipes.join('、'),requirement:left===null?'+':fmt(left)+need.unit+(need.unknown?'+':''),
        used:used?fmt(used)+need.unit:'',have:have?fmt(have)+need.unit:'',unknown:Boolean(need.unknown),canUse:have>0 && left!==null,
        // Shortfall against what the kitchen has on record; unrecorded food counts until it is added.
        gap:left===null?(have?'':'适量'):left>have?fmt(C.amount(left-have,need.unit).quantity)+need.unit:''};
    });
    const pantry=staples.map(need=>{
      const info=C.stapleInfo(state,need),amount=`${need.required===null?'适量':fmt(need.required)+need.unit} · ${need.recipes.join('、')}`;
      return {id:need.id,name:need.name,icon:icon(need),iconId:need.iconId || IngredientIcons.id(need.name),status:info.status,estimated:info.estimated,
        label:info.estimated?'可能快用完':info.counted?'家里有（记了数量）':stapleLabels[info.status],stockId:info.counted?.id || '',
        usage:info.estimated?`这瓶已做 ${info.uses} 顿，前几瓶平均 ${info.expected} 顿`:info.counted?`家里记了 ${fmt(C.available(state,info.counted))}${info.counted.unit} · ${amount}`:amount};
    });
    // Ticked items (shared by everyone in the household) sink to the bottom.
    const bought=new Set(state.meal.bought || []);
    const shopping=[...pantry.filter(row=>row.status!=='full').map(row=>({name:row.name,detail:row.estimated?'估计快用完了':{low:'快用完了',out:'用完了',missing:'家里没记录'}[row.status],tone:row.status})),
      ...rows.filter(row=>row.gap).map(row=>({name:row.name,detail:row.gap,tone:'need'}))].map(item=>({...item,bought:bought.has(item.name)})).sort((a,b)=>a.bought-b.bought);
    const recent=state.operations.filter(op=>op.mealId===state.meal.id&&op.status==='active').at(-1);
    vm.prep={done:done.length,total:needs.length,percent:needs.length?done.length/needs.length*100:0,rows,staples:pantry,shopping,
      ready:counted.filter(need=>C.ready(state,need)).map(need=>({id:need.id,name:need.name,declared:need.declared,quantity:quantityLabel(need),fresh:fresh.has(need.id)})),undoId:chef?recent?.id || '':''};
  }
  if(status==='done')vm.record=state.records.find(row=>row.mealId===state.meal.id) || null;
  return {vm};
}
function shoppingText() {
  const left=mealModel().vm.prep?.shopping.filter(item=>!item.bought) || [];if(!left.length)throw Error('要买的都买齐了');
  return '要买：'+left.map(item=>`${item.name}（${item.detail}）`).join('、');
}

// Left: use food the kitchen has on record. Right: record food never counted or just bought.
function openPrepare(id,type) {
  const need=state.meal.needs.find(row=>row.id===id);if(!need) throw Error('找不到食材');
  if(type==='left' && need.required!==null && !C.totalAvailable(state,need)){toast(`家里还没记录${need.name}，往右滑补录一份`);return;}
  if(type==='left' && need.required===null){noteSheet('这项用量没有写明','可以标记已备好，系统不会猜数量扣库存。实际用了多少，也可以在厨房里手动记下。',[{tone:'primary',label:'已经备好',action:'declare',id}]);return;}
  const left=C.remaining(state,need),have=C.totalAvailable(state,need),right=type==='right',unit=need.unit ?? '';
  const preset=type==='left'?Math.min(left,have):left;
  // The same food kept in several places: show each, and let the chef pick one.
  const places=type==='left'?C.matching(state,need).filter(stock=>C.available(state,stock)>0):[];
  const place=places.length>1?{label:'从哪里取',name:'stock',selected:'',choices:[['','依次使用（先用'+location(places[0]).split(' · ').pop()+'）'],...places.map(stock=>[stock.id,location(stock)+' · 可用 '+fmt(C.available(state,stock))+unit])]}:null;
  sheetView(right?'补录这一份食材':'用家里已经记录的','prepare',{vm:{id,type,name:need.name,status:left===null?'本餐用量未明确':'本餐还差 '+fmt(left)+unit,hint:right?'家里已有但没录过，或刚买到，都可以在这里录入。多出的部分会留在厨房。':'厨房已记录 '+fmt(have)+unit+'可用'+(places.length===1?'，在'+location(places[0])+'。':'。'),unknown:Boolean(need.unknown),quantityLabel:right?'本次补录总量':'本餐使用量',preset:preset || '',unitField:right?unitField(need.unit || '克'):null,unitText:unit,place}},openScene('prepare'));
}

// Food that just became ready is crossed off with a short pen-stroke animation.
const fresh=new Set();
function markFresh(id) {
  const need=state.meal.needs.find(row=>row.id===id);if(!need || !C.ready(state,need))return;
  fresh.add(id);render();setTimeout(()=>{fresh.delete(id);render();},1600);
}

// A swipe opens a sheet on release; the click that follows it is ignored.
export let lastSwipe=0;
let swipe=null;

export const actions={
  'meal-recipe'(d) {openRecipe(state.meal.dishes.find(row=>row.id===d.id),true);},
  pick(d) {return after(mutate('meal.pick',{recipeId:d.id,selected:!state.meal.selections.some(row=>row.recipeId===d.id)},()=>C.toggleDish(state,d.id)),()=>{if(sheetOpen())closeSheet();});},
  servings(d) {const row=state.meal.selections.find(row=>row.recipeId===d.id),servings=Math.max(0.5,row.servings+Number(d.delta));return mutate('meal.servings',{recipeId:d.id,servings},()=>C.setServings(state,d.id,servings));},
  // 外面买 dishes need no food from the kitchen; only the chef marks them, before locking.
  buy(d) {const buy=d.buy==='true';return mutate('meal.buy',{recipeId:d.id,buy},()=>C.setBuy(state,d.id,buy));},
  lock() {return mutate('meal.lock',{},()=>C.lock(state));},
  prepare(d) {openPrepare(d.id,d.type);},
  declare(d) {return after(mutate('meal.declare',{needId:d.id},()=>C.declare(state,d.id)),()=>{closeSheet();markFresh(d.id);});},
  undo(d) {return mutate('meal.undo',{operationId:d.id},()=>C.undo(state,d.id));},
  begin() {return mutate('meal.begin',{},()=>C.begin(state));},
  finish() {return mutate('meal.finish',{},()=>C.finish(state));},
  'new-meal'() {return mutate('meal.new',{},()=>C.newMeal(state));},
  'unlock-meal'() {noteSheet('回到选菜，改一下菜单？','已为这一餐预留的家里食材会先释放，补录进来的食材仍留在厨房。改好菜单重新确认后，再按新的需求左右滑准备。',[{tone:'primary',label:'回到选菜',action:'confirm-unlock'}]);},
  'confirm-unlock'() {return after(mutate('meal.unlock',{},()=>C.unlock(state)),closeSheet);},
  'cancel-meal'() {noteSheet('这餐先不做了？','留给这餐的食材会恢复可用，已经补录的食材仍留在厨房。',[{tone:'warm',label:'确认取消这一餐',action:'confirm-cancel'}]);},
  'confirm-cancel'() {return after(mutate('meal.cancel',{},()=>C.cancel(state)),closeSheet);},
  shop(d) {return mutate('meal.shop',{name:d.name,bought:d.bought!=='true'},()=>C.shop(state,d.name,d.bought!=='true'));},
  'copy-shopping'() {const text=shoppingText();void navigator.clipboard.writeText(text).then(()=>toast('要买的清单已复制，可以发给对方')).catch(()=>toast(text,null,8000));},
};
export const forms={
  prepare(element,values) {return after(mutate('meal.prepare',{needId:element.dataset.id,direction:element.dataset.type,quantity:values.quantity,unit:values.unit,...(values.stock?{stockIds:[values.stock]}:{})},()=>C.prepare(state,element.dataset.id,element.dataset.type,values.quantity,values.unit,values.stock?[values.stock]:undefined)),()=>{closeSheet();markFresh(element.dataset.id);});},
};

function settle(row) {const shell=row.parentElement;delete shell.dataset.dir;shell.classList.remove('is-armed');}

export function installMeal() {
  // Preparation rows only; storage spaces scroll natively in the kitchen view.
  document.addEventListener('pointerdown',event=>{
    if(event.target.closest('button,input,select,textarea,a') || state.role!=='chef' || sheetOpen())return;
    const row=event.target.closest('[data-swipe]');
    if(row)swipe={x:event.clientX,y:event.clientY,element:row,need:row.dataset.need,pointerId:event.pointerId};
  });
  document.addEventListener('pointermove',event=>{
    if(!swipe || event.pointerId!==swipe.pointerId)return;
    const dx=event.clientX-swipe.x,dy=event.clientY-swipe.y;
    if(Math.abs(dy)>30&&Math.abs(dy)>Math.abs(dx)){swipe.element.style.transform='';settle(swipe.element);swipe=null;return;}
    if(swipe.need&&Math.abs(dx)>12){
      swipe.element.style.transition='none';swipe.element.style.transform=`translateX(${Math.max(-95,Math.min(95,dx))}px)`;
      // The underlay shows which way this goes; crossing the release distance gives a light tap.
      const shell=swipe.element.parentElement,armed=Math.abs(dx)>=55;
      shell.dataset.dir=dx<0?'left':'right';shell.classList.toggle('is-armed',armed);
      if(armed && !swipe.armed)navigator.vibrate?.(10);
      swipe.armed=armed;
    }
  });
  document.addEventListener('pointerup',event=>{
    if(!swipe || event.pointerId!==swipe.pointerId)return;
    const item=swipe;swipe=null;item.element.style.transform='';item.element.style.transition='';settle(item.element);
    const dx=event.clientX-item.x,dy=event.clientY-item.y;
    if(Math.abs(dx)<55 || Math.abs(dy)>35)return;
    lastSwipe=Date.now();try{openPrepare(item.need,dx<0?'left':'right');}catch(error){toast(error.message);}
  });
  document.addEventListener('pointercancel',()=>{if(swipe){swipe.element.style.transform='';swipe.element.style.transition='';settle(swipe.element);}swipe=null;});
}
