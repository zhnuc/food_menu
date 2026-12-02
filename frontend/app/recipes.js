/* Recipes: the list, a recipe's sheet, the editor, random picks and ideas. */
import { C, A, $, state, store, render, transact, mutate, after } from './context.js';
import { toast, sheetView, openScene, closeSheet, sheetOpen } from './sheets.js';
import { syncSelect } from './controls.js';
import { fmt, displayUnit, safeCover, safeAsset, safeLink, coverUrl, iconOf, unitField, inKitchen, rememberReal, savedRecipes } from './helpers.js';
import { latestJob, parseBusy, parseMessage, jobNotice } from './generation.js';

let recipeSearch='',randomRows=[],randomLocked=[],randomCount=2;
export function forgetRecipesView() {recipeSearch='';randomRows=[];randomLocked=[];}

// One card's view model, shared by the recipe list and the ideas sheet.
function recipeCardModel(card) {
  const cover=coverUrl(card);
  return {id:card.id,name:card.name,tag:card.id.startsWith('demo-')?card.tag || '演示菜谱':card.id.startsWith('lib-')?'推荐菜':'我的收藏',summary:card.ingredients.slice(0,3).map(row=>row.name).join(' · '),cover,illustration:cover.startsWith('/assets/dishes/'),tone:['red','green','orange'].includes(card.tone)?card.tone:'green',picked:state.meal.selections.some(row=>row.recipeId===card.id)};
}
export function recipesModel() {
  const locked=state.meal.status!=='draft',query=recipeSearch.trim(),count=state.meal.selections.length;
  const cards=savedRecipes().filter(card=>!query || `${card.name} ${card.ingredients.map(row=>row.name).join(' ')}`.includes(query)).map(recipeCardModel);
  return {vm:{chef:state.role==='chef',locked,search:recipeSearch,count:savedRecipes().length,cards,
    history:A.user?{dot:Boolean(latestJob)}:null,notice:latestJob?jobNotice(latestJob):null,
    parsing:parseBusy?parseMessage || '正在整理新菜谱…':'',
    meal:count || locked?{title:count?`已经选了 ${count} 道菜`:'这一餐正在进行',detail:locked?'本餐菜单与准备进度都在这里。':'选好后，去安排这一餐。'}:null}};
}

export function openRecipe(card,fromMeal=false) {
  const evidence=store.resolve(card);
  const cover=coverUrl(card),picked=state.meal.selections.some(row=>row.recipeId===card.id);
  sheetView(card.name,'recipe',{vm:{
    id:card.id,fromMeal,mealNote:`本餐 ${fmt(card.targetServings)} 份`,
    art:{tone:['red','green','orange'].includes(card.tone)?card.tone:'green',cover,illustration:cover.startsWith('/assets/dishes/')},
    ingredients:card.ingredients.map(row=>(row.name ?? '')+(row.quantity!==null&&!row.pending?' '+fmt(row.quantity)+displayUnit(row.unit):'')),
    steps:card.steps,demo:card.id.startsWith('demo-'),source:safeLink(card.source),
    evidence:evidence.map(row=>({title:row.locator || row.kind,text:row.text,image:safeAsset(row.asset)})),
    pick:!fromMeal && state.meal.status==='draft'?(picked?'从本餐移除':'我想吃这道'):'',
    trial:Boolean(state.recipes.find(row=>row.id===card.id)?.trial),
    library:card.id.startsWith('lib-')?(typeof card.peopleNote==='string'?card.peopleNote.slice(0,40):''):null
  }},'recipe-'+card.id+(fromMeal?'-meal':''));
}

// Editor: rows and steps are keyed so adding or removing one patches the sheet
// in place; values typed into the other rows stay in their inputs.
let recipeDraft=null,draftKey=0;
const ingredientEntry=(row={},originalIndex=-1)=>({key:'i'+(++draftKey),row,originalIndex});
const stepEntry=(text='')=>({key:'s'+(++draftKey),text});
function editRecipe(card) {
  recipeDraft={card,coverImage:safeCover(card?.coverImage),coverBusy:false,scene:openScene('recipe-editor'),
    ingredients:(card?.ingredients || [{}]).map((row,i)=>ingredientEntry(row,card?i:-1)),steps:(card?.steps.length?card.steps:['']).map(text=>stepEntry(text))};
  recipeSheet();
}
function recipeSheet() {
  const draft=recipeDraft,photo=draft.coverImage,src=photo || (draft.card?coverUrl({...draft.card,coverImage:null}):'/assets/dishes/v1/256/default-dish.png');
  sheetView(draft.card?'编辑这道菜':'手写一道喜欢的菜','recipe-editor',{vm:{id:draft.card?.id || '',name:draft.card?.name || '',icons:IngredientIcons.items,
    cover:{src,photo:Boolean(photo),illustration:!photo && src.startsWith('/assets/dishes/'),busy:draft.coverBusy,note:draft.coverBusy?'正在处理图片…':photo?'使用你上传的照片':'没有照片时显示成品菜插画或来源图片'},
    ingredients:draft.ingredients.map(({key,row,originalIndex})=>({key,originalIndex,name:row.name || '',iconId:iconOf(row),quantity:row.quantity ?? '',unit:unitField(row.unit || '','ingredientUnit',true)})),
    steps:draft.steps}},draft.scene);
}
const recipeShown=draft=>recipeDraft===draft && sheetOpen() && Boolean($('sheet-body').querySelector('[data-form="recipe"]'));
async function uploadRecipeCover(file,formElement) {
  const draft=recipeDraft;if(!file || !draft)return;let url;
  draft.coverBusy=true;
  const refresh=()=>{if(recipeShown(draft) && formElement.isConnected)recipeSheet();};
  refresh();
  try {
    if(!file.type.startsWith('image/'))throw Error('请选择图片');
    url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();
    if(!image.naturalWidth || !image.naturalHeight)throw Error('图片无法读取');
    const scale=Math.min(1,1000/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d');context.fillStyle='#f8faf2';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
    const photo=canvas.toDataURL('image/jpeg',.78);if(!safeCover(photo))throw Error('图片过大，请换一张');
    draft.coverImage=photo;
  } catch(error) {if(formElement.isConnected)formElement.querySelector('.form-error').textContent=error.message || '图片读取失败';}
  finally {draft.coverBusy=false;refresh();if(url)URL.revokeObjectURL(url);}
}

function randomSheet(reroll=false) {
  if(state.meal.status!=='draft') throw Error('本餐菜单已固定');
  if(!reroll) {randomLocked=[];randomRows=C.sample(savedRecipes(),randomCount);}
  sheetView('把选择交给一点运气','random',{vm:{count:String(randomCount),countChoices:[1,2,3,4,5,6].map(count=>[String(count),count+' 道']),short:randomCount>savedRecipes().length,rows:randomRows.map(card=>({id:card.id,name:card.name,cover:coverUrl(card),locked:randomLocked.includes(card.id)}))}},'random');
}
function ideas() {
  const names=new Set(state.stocks.filter(inKitchen).map(stock=>C.foodName(stock.name)));
  const candidates=savedRecipes().map(card=>({card,matched:card.ingredients.filter(row=>names.has(C.foodName(row.name))).length})).filter(row=>row.matched>0).sort((a,b)=>b.matched-a.matched).slice(0,4);
  sheetView('家里的食材，可以想一餐','ideas',{vm:{locked:state.meal.status!=='draft',candidates:candidates.map(({card,matched})=>({matched,card:recipeCardModel(card)}))}},'ideas');
}

export const actions={
  recipe(d) {openRecipe(state.recipes.find(row=>row.id===d.id));},
  'add-recipe'() {sheetView('收藏一个新味道','recipe-entry',{},openScene('recipe-entry'));},
  manual() {editRecipe();},
  'edit-recipe'(d) {editRecipe(state.recipes.find(row=>row.id===d.id));},
  'ingredient-add'() {recipeDraft.ingredients.push(ingredientEntry());recipeSheet();$('recipe-ingredient-rows').lastElementChild.querySelector('[data-ingredient-name]').focus();},
  'ingredient-remove'(d,target) {const key=target.closest('.recipe-ingredient-row').dataset.key;recipeDraft.ingredients=recipeDraft.ingredients.filter(row=>row.key!==key);recipeSheet();},
  'step-add'() {recipeDraft.steps.push(stepEntry());recipeSheet();$('recipe-step-rows').lastElementChild.querySelector('textarea').focus();},
  'step-remove'(d,target) {
    // The last step is cleared rather than removed, so the form always has one.
    if(recipeDraft.steps.length===1){const input=$('recipe-step-rows').querySelector('textarea');input.value='';input.focus();return;}
    const key=target.closest('.recipe-step-row').dataset.key;recipeDraft.steps=recipeDraft.steps.filter(step=>step.key!==key);recipeSheet();
  },
  'recipe-cover-upload'() {$('recipe-cover-file').click();},
  'recipe-cover-remove'() {recipeDraft.coverImage='';recipeSheet();},
  random() {randomSheet();},
  'random-lock'(d) {randomLocked=randomLocked.includes(d.id)?randomLocked.filter(id=>id!==d.id):[...randomLocked,d.id];randomSheet(true);},
  reroll() {randomRows=C.sample(savedRecipes(),randomCount,randomLocked);randomSheet(true);},
  'random-add'() {
    const ids=randomRows.map(card=>card.id);
    return after(mutate('meal.select',{recipeIds:ids},()=>{for(const card of randomRows)if(!state.meal.selections.some(row=>row.recipeId===card.id))C.toggleDish(state,card.id);}),
      ()=>{transact(()=>{state.page='meal';},false);closeSheet();});
  },
  ideas() {ideas();},
  // A dish tried for this meal goes into the recipe book.
  'keep-recipe'(d) {
    const {trial,...card}=state.recipes.find(row=>row.id===d.id);
    return after(mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>{state.recipes[state.recipes.findIndex(row=>row.id===card.id)]=card;}),
      ()=>{rememberReal(card);closeSheet();toast('已收进菜谱本');});
  },
};

export const forms={
  recipe(element,values) {
    const original=state.recipes.find(row=>row.id===element.dataset.id);
    if(recipeDraft?.coverBusy)throw Error('图片正在处理，请稍等');
    const ingredients=[...element.querySelectorAll('.recipe-ingredient-row')].map(row=>{
      const name=row.querySelector('[data-ingredient-name]').value.trim(),q=row.querySelector('[name="ingredientQuantity"]').value.trim(),unit=row.querySelector('[name="ingredientUnit"]').value,iconId=row.querySelector('[data-ingredient-icon]').value;
      const quantity=q===''?null:Number(q);
      if(!name || quantity!==null&&(!Number.isFinite(quantity)||quantity<0))throw Error('请填写食材名字和有效用量，不确定时用量可留空');
      // An unchanged row keeps its original fields, including source evidence.
      const old=original?.ingredients[Number(row.dataset.originalIndex)],same=old?.name===name&&old?.quantity===quantity&&displayUnit(old?.unit)===unit;
      return {...(same?old:{}),name,iconId,quantity:unit?quantity:null,unit,pending:quantity===null||!unit,evidence:same?old.evidence || '用户填写':'用户填写'};
    });
    if(!ingredients.length)throw Error('至少添加一种食材');
    const steps=[...element.querySelectorAll('[name="recipeStep"]')].map(input=>input.value.trim()).filter(Boolean);
    // A renamed dish loses its 今天吃什么 tags and is tagged again.
    const {tags,...kept}=original || {};
    const card=store.normalize({...kept,...(tags && original.name===values.name.trim()?{tags}:{}),id:original?.id || C.uid(),name:values.name.trim(),servings:1,ingredients,coverImage:recipeDraft?.coverImage || null,steps,evidenceIds:original?.evidenceIds || [],source:original?.source || '',reviewMode:'用户手动记录'});
    if(!card.name || !card.steps.length)throw Error('请填写菜名和制作步骤');
    return after(mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>{const index=state.recipes.findIndex(row=>row.id===card.id);if(index<0)state.recipes.unshift(card);else state.recipes[index]=card;}),
      ()=>{if(!card.id.startsWith('demo-') && !card.trial)rememberReal(card);closeSheet();});
  },
};

export function installRecipes() {
  document.addEventListener('input',event=>{if(event.target.id==='recipe-search'){recipeSearch=event.target.value;render();}});
  document.addEventListener('change',async event=>{
    if(event.target.id==='recipe-cover-file') {await uploadRecipeCover(event.target.files[0],event.target.closest('form'));event.target.value='';return;}
    if(event.target.id==='random-count') {
      const count=Number(event.target.value);
      try{randomRows=C.sample(savedRecipes(),count,randomLocked);randomCount=count;randomSheet(true);}
      catch(error){event.target.value=randomCount;syncSelect(event.target);toast(error.message);}
    }
  });
}
