/* Kitchen: storage spaces, stocks, staples, and the space and stock editors. */
import { C, state, render, transact, mutate, after } from './context.js';
import { sheetView, noteSheet, openScene, closeSheet, sheetOpen } from './sheets.js';
import { fmt, displayUnit, iconOf, location, locationChoices, unitField, shownStatus, stockAmount, inKitchen } from './helpers.js';

let search='';
export function forgetKitchenView() {search='';}
// The locked meal's unfinished need for this counted food, if any.
function mealNeed(stock) {
  if(state.meal.status!=='locked' || C.isStatus(stock) || C.available(state,stock)<=0)return null;
  return state.meal.needs.find(need=>need.required!==null && !C.ready(state,need) && C.matching(state,need).some(row=>row.id===stock.id) && C.remaining(state,need)>0) || null;
}

export function stockRow(stock) {
  return {id:stock.id,name:stock.name,icon:IngredientIcons.url(stock.name,'other',stock.iconId),amount:stockAmount(stock),status:C.isStatus(stock)?shownStatus(stock):'',location:location(stock),zero:!inKitchen(stock)};
}
function setSpace(index) {if(index!==state.spaceIndex && state.spaces[index])transact(()=>{state.spaceIndex=index;},false);}
export function kitchenModel() {
  const index=Math.max(0,Math.min(state.spaceIndex,state.spaces.length-1)),query=search.trim();state.spaceIndex=index;
  const spaces=state.spaces.map(space=>({id:space.id,name:space.name,type:space.type,layout:space.layout,zones:space.zones.map((name,zone)=>{
    const stocks=state.stocks.filter(row=>row.space===space.id&&row.zone===zone);
    return {index:zone,name,total:stocks.length,stocks:stocks.slice(0,3).map(stockRow)};
  })}));
  return {vm:{search,activeIndex:index,spaces,results:query?state.stocks.filter(row=>row.name.includes(query)).map(stockRow):null,unplaced:state.stocks.filter(row=>!row.space && (row.quantity>0 || C.isStatus(row))).map(stockRow)},onSpace:setSpace};
}

function openZoneStocks(spaceId,zone) {
  const space=state.spaces.find(row=>row.id===spaceId);
  if(!space || !Number.isInteger(zone) || zone<0 || zone>=space.zones.length)throw Error('找不到这个分区');
  const stocks=state.stocks.filter(row=>row.space===space.id&&row.zone===zone);
  sheetView(space.zones[zone],'zone-stocks',{vm:{spaceId:space.id,spaceName:space.name,zone,rows:stocks.map(stockRow)}},'zone-'+space.id+'-'+zone);
}
function stapleNote(stock) {
  const {uses,expected,low}=C.estimate(stock);
  if(low)return {cls:'staple-estimate',text:`按前几瓶估算快用完了：这瓶已做 ${uses} 顿饭，平均一瓶 ${expected} 顿。还有很多就点「有」，过几顿再提醒。`};
  if(expected)return {cls:'hint',text:`这瓶已做 ${uses} 顿饭，前几瓶平均能做 ${expected} 顿，快到时会提醒。`};
  return {cls:'hint',text:`${uses?`这瓶已做 ${uses} 顿饭。`:''}用完一瓶后标记快没了或没了，下一瓶就会按次数提醒补货。`};
}
function stockModel(stock,origin) {
  const base={id:stock.id,name:stock.name,location:location(stock),back:origin?{space:origin.space,zone:origin.zone}:null};
  if(C.isStatus(stock))return {...base,staple:{statuses:[['full','有'],['low','快没了'],['out','没了']].map(([value,label])=>({value,label,pressed:String(shownStatus(stock)===value)})),note:stapleNote(stock)}};
  const left=C.available(state,stock),reserved=C.reserved(state,stock.id),unit=displayUnit(stock.unit);
  return {...base,quantity:{amount:fmt(left),unit},reserved:reserved?`另有 ${fmt(reserved)}${unit}留给本餐，完成时记为消耗。`:''};
}
function openStock(stock,origin) {sheetView(stock.name,'stock',{vm:stockModel(stock,origin)},'stock-'+stock.id);}

// Staples have no amount: the quantity row hides and stops being required.
function trackingMode(formElement,mode) {
  const row=formElement?.querySelector('#stock-quantity-row');if(!row)return;
  row.hidden=mode==='status';row.querySelector('[name="quantity"]').required=mode!=='status';
}
function openAddStock(spaceId,zone=0,stock) {
  const space=state.spaces.find(row=>row.id===spaceId) || state.spaces[state.spaceIndex],scene=openScene('add-stock');
  sheetView('给厨房添一点','add-stock',{vm:{icons:IngredientIcons.items,ingredient:{id:'ingredient-'+scene,name:stock?.name || '',iconId:iconOf(stock)},
    tracking:{choices:[['quantity','记数量'],['status','只记有没有（调料、常备）']],selected:'quantity'},unit:unitField(stock?.unit || '克'),
    location:{choices:locationChoices(),selected:!space || stock && !stock.space?'unplaced':space.id+':'+zone}}},scene);
}

// Zone names typed for one layout are kept when switching to another and back.
let spaceDraft=null;
function openSpaceEditor(space) {
  spaceDraft={id:space?.id || '',name:space?.name || '',layout:space?.layout || 'four',names:[...(space?.zones || [])],scene:openScene('space')};spaceSheet();
}
function spaceSheet() {
  const draft=spaceDraft;
  sheetView(draft.id?'空间设置':'再添一个储物空间','space-editor',{vm:{id:draft.id,name:draft.name,layout:draft.layout,
    zones:C.layoutZones(draft.layout).map((position,i)=>({position,value:draft.names[i] || ''}))}},draft.scene);
}
function confirmDeleteSpace(id) {
  const space=state.spaces.find(row=>row.id===id);if(!space)throw Error('找不到这个储物空间');
  const count=state.stocks.filter(row=>row.space===id).length;
  noteSheet('删除这个储物空间？',`将删除「${space.name}」。${count?`里面的${count}项食材会移到“还没安顿的食材”，数量和本餐预留都会保留。`:'这个空间里没有食材。'}`,[{tone:'keep',label:'保留这个空间',action:'layout',id},{tone:'danger',label:'确认删除',action:'confirm-delete-space',id}]);
}
const place=value=>{const [space,zone]=value.split(':');return {space:space==='unplaced'?null:space,zone:Number(zone || 0)};};

export const actions={
  space(d) {transact(()=>{state.spaceIndex=Number(d.index);},false);},
  stock(d) {openStock(state.stocks.find(row=>row.id===d.id),d.originSpace?{space:d.originSpace,zone:Number(d.originZone)}:null);},
  'zone-stocks'(d) {openZoneStocks(d.space,Number(d.zone));},
  'add-stock'(d) {openAddStock(d.space,Number(d.zone || 0));},
  'stock-add'(d) {const stock=state.stocks.find(row=>row.id===d.id);openAddStock(stock.space,stock.zone,stock);},
  'stock-status'(d) {
    const input={stockId:d.id,status:d.status};
    return after(mutate('stock.status',input,()=>C.setStapleStatus(state,input)),()=>{const stock=state.stocks.find(row=>row.id===d.id);if(stock && sheetOpen())openStock(stock);});
  },
  'staple-status'(d) {
    const input=d.stockId?{stockId:d.stockId,status:d.status}:{name:d.name,...(d.icon?{iconId:d.icon}:{}),status:d.status};
    return mutate('stock.status',input,()=>C.setStapleStatus(state,input));
  },
  'stock-reduce'(d) {
    const stock=state.stocks.find(row=>row.id===d.id),need=mealNeed(stock),left=need?C.remaining(state,need):0;
    // Food this meal still needs can be taken for the meal instead, so it is not taken twice.
    const meal=need?{needId:need.id,left:fmt(left),choices:[['daily','日常减少（吃掉、拿走、丢弃）'],['meal',`用于这一餐（还差 ${fmt(left)}${need.unit}）`]]}:null;
    sheetView(meal?'减少这份食材':'记下日常用掉的','reduce',{vm:{id:stock.id,name:stock.name,available:fmt(C.available(state,stock)),unit:stock.unit,meal}},openScene('reduce'));
  },
  'move-stock'(d) {const stock=state.stocks.find(row=>row.id===d.id);sheetView('移动'+stock.name,'move',{vm:{id:stock.id,note:'现在放在：'+location(stock),location:{label:'储物位置',name:'location',choices:locationChoices(),selected:stock.space?stock.space+':'+stock.zone:'unplaced'}}},openScene('move'));},
  'add-space'() {openSpaceEditor();},
  layout(d) {openSpaceEditor(d.id?state.spaces.find(row=>row.id===d.id):state.spaces[state.spaceIndex]);},
  'delete-space'(d) {confirmDeleteSpace(d.id);},
  'confirm-delete-space'(d) {return after(mutate('space.delete',{spaceId:d.id},()=>C.deleteSpace(state,d.id)),closeSheet);},
};

export const forms={
  'add-stock'(element,values) {
    if(values.tracking==='status') {
      const input={name:values.name.trim(),iconId:values.iconId,status:'full',...place(values.location)};
      return after(mutate('stock.status',input,()=>C.setStapleStatus(state,input)),closeSheet);
    }
    const {tracking,...rest}=values,input={...rest,...place(values.location)};
    return after(mutate('stock.add',input,()=>C.addStock(state,input)),closeSheet);
  },
  'reduce-stock'(element,values) {
    const id=element.dataset.id,needId=element.dataset.need;
    // "用于这一餐" is a left swipe from this place: it reuses the meal's allocation record.
    if(values.purpose==='meal' && needId)return after(mutate('meal.prepare',{needId,direction:'left',quantity:values.quantity,stockIds:[id]},()=>C.prepare(state,needId,'left',values.quantity,undefined,[id])),closeSheet);
    return after(mutate('stock.reduce',{stockId:id,quantity:values.quantity},()=>C.reduceStock(state,id,values.quantity)),closeSheet);
  },
  'move-stock'(element,values) {
    const input={stockId:element.dataset.id,...place(values.location)};
    return after(mutate('stock.move',input,()=>C.moveStock(state,input.stockId,input.space,input.zone)),closeSheet);
  },
  'add-space'(element,values) {
    const zones=C.layoutZones(values.layout).map((label,i)=>values[`zone-${i}`]?.trim() || label);
    return after(mutate('space.create',{name:values.name,type:values.type,layout:values.layout,zones},()=>{if(state.role!=='chef')throw Error('请切换到主厨来操作');const name=values.name.trim();if(!name)throw Error('请填写空间名字');state.spaces.push({id:C.uid(),name,type:values.type,layout:values.layout,zones});}),
      ()=>{transact(()=>{state.spaceIndex=state.spaces.length-1;},false);closeSheet();});
  },
  layout(element,values) {
    const zones=C.layoutZones(values.layout).map((label,i)=>values[`zone-${i}`]?.trim() || label);
    return after(mutate('space.update',{spaceId:element.dataset.id,name:values.name,layout:values.layout,zones},()=>C.updateSpace(state,element.dataset.id,values.name,values.layout,zones)),closeSheet);
  },
};

export function installKitchen() {
  // Component pages patch in place, so the field keeps focus and IME state.
  document.addEventListener('input',event=>{if(event.target.id==='stock-search'){search=event.target.value;render();}});
  document.addEventListener('change',event=>{
    if(event.target.matches('[data-tracking-select]'))trackingMode(event.target.closest('form'),event.target.value);
    if(event.target.matches('[data-layout-select]') && spaceDraft) {
      const parent=event.target.closest('form');parent.querySelectorAll('[name^="zone-"]').forEach(input=>{spaceDraft.names[Number(input.name.slice(5))]=input.value;});
      spaceDraft.name=parent.elements.name.value;spaceDraft.layout=event.target.value;spaceSheet();
    }
  });
}
