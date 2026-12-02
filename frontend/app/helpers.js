/* Formatting, safe URLs and small view helpers shared by the features. */
import { C, A, state, store } from './context.js';
import { toast } from './sheets.js';

export const fmt=value=>Number(Number(value).toFixed(2)).toLocaleString('zh-CN');
export const displayUnit=value=>({g:'克',kg:'千克',ml:'毫升',颗:'个',枚:'个'})[String(value || '').trim().toLowerCase()] || String(value || '').trim();
export const dayKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const oneRecipe=card=>({...card,servings:1,...(Number.isFinite(card.targetServings)?{targetServings:card.targetServings/card.servings}:{})});
export const fixedIcon=row=>IngredientIcons.valid(row?.iconId)?row.iconId:IngredientIcons.id(row?.name);
export const iconOf=row=>IngredientIcons.valid(row?.iconId)?row.iconId:'category-other';

export const safeCover=value=>typeof value==='string' && (window.PrivateAssets?.valid(value) || value.length<=2000000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value))?value:'';
export const safeAsset=value=>/^\/media\/[a-f0-9]{24}\/(?:frame-\d+\.jpg|image-\d+\.(?:jpg|png|webp))$/.test(value || '') ? value : '';
export const safeLink=value=>/^https?:\/\//i.test(value || '') ? value : '';
// Library dishes carry their own illustration (a fixed app asset path).
export const safeArt=value=>/^\/assets\/dishes\/(?:guess\/[a-z0-9-]+\.webp|v1\/256\/[a-z-]+\.png)$/.test(value || '') ? value : '';
export const coverUrl=card=>safeCover(card.coverImage) || store.resolve(card).map(row=>safeAsset(row.asset)).find(Boolean) || safeArt(card.art) || `/assets/dishes/v1/256/${({'demo-pepper':'pepper-pork','demo-tomato':'tomato-egg','demo-broccoli':'garlic-broccoli'})[card.id] || 'default-dish'}.png`;

export function location(stock) {const space=state.spaces.find(row=>row.id===stock.space);return space ? `${space.name} · ${space.zones[stock.zone] || '未分区'}` : '未分配位置';}
export function locationChoices() {return [...state.spaces.flatMap(space=>space.zones.map((zone,i)=>[space.id+':'+i,space.name+' · '+zone])),['unplaced','暂不分配位置']];}
export function quantityLabel(need) {return `${need.required===null?'':fmt(need.required)+need.unit}${'+'.repeat(Math.min(3,need.unknown))}` || '+';}
// Unit choices; a unit outside the usual list stays selectable so a recipe's own unit is kept.
export function unitField(selected='克',name='unit',optional=false) {
  selected=displayUnit(selected);const values=['克','千克','个','袋','勺','毫升'];if(selected && !values.includes(selected))values.push(selected);
  return {label:'单位',name,choices:[...(optional?[['','未指定']]:[]),...values.map(value=>[value,value])],selected};
}

// Recipe-book cards; a dish tried for one meal without saving stays out of the book.
export const savedRecipes=()=>state.recipes.filter(card=>!card.trial);

export const stapleLabels={full:'家里有',low:'快用完',out:'用完了',missing:'家里没记录'};
// A full staple estimated low (from past bottles) reads as "可能快用完".
export const shownStatus=stock=>C.estimate(stock).low?'low':stock.status;
export const stockAmount=stock=>C.isStatus(stock)?(C.estimate(stock).low?'可能快用完':stapleLabels[stock.status]):fmt(C.available(state,stock))+stock.unit;
// Food that is there: counted food with some left, or a staple not marked as used up.
export const inKitchen=stock=>C.isStatus(stock)?stock.status!=='out':C.available(state,stock)>0;

// Guest recipes are also mirrored to the older 'together-recipes' backup.
export function rememberReal(card) {
  if(A.user)return;
  try {
    const original=RecipeData.createStore(JSON.parse(localStorage.getItem('together-recipes') || '[]'));
    const normalized=original.normalize({...card,evidence:store.resolve(card)});
    const index=original.recipes.findIndex(row=>row.id===card.id);
    if(index<0) original.recipes.push(normalized);else original.recipes[index]=normalized;
    localStorage.setItem('together-recipes',JSON.stringify(original.snapshot(original.recipes)));
  } catch(error) {toast('当前页面已保存，旧菜谱备份写入失败，请及时导出备份。');}
}
