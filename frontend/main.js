/* Vue/Konsta presentation for the page controller (web/mobile-app.js).
 * The controller owns state and actions; this module owns presentation only. */
import { h, render } from 'vue';
import { kApp, kProvider as kKonstaProvider, kNavbar, kButton,
  kTabbar, kTabbarLink, kToolbarPane } from 'konsta/vue';
import './theme.css';
import KitchenPage from './pages/KitchenPage.vue';
import PrivateImage from './components/PrivateImage.vue';
import RecipesPage from './pages/RecipesPage.vue';
import PickPage from './pages/PickPage.vue';
import MealPage from './pages/MealPage.vue';
import MinePage from './pages/MinePage.vue';
import JobsSheet from './sheets/JobsSheet.vue';
import JobReview from './sheets/JobReview.vue';
import StockSheet from './sheets/StockSheet.vue';
import ZoneStocksSheet from './sheets/ZoneStocksSheet.vue';
import RecipeSheet from './sheets/RecipeSheet.vue';
import RecordSheet from './sheets/RecordSheet.vue';
import ShareSheet from './sheets/ShareSheet.vue';
import SettingsSheet from './sheets/SettingsSheet.vue';
import FamilySheet from './sheets/FamilySheet.vue';
import NoteSheet from './sheets/NoteSheet.vue';
import AuthSheet from './sheets/AuthSheet.vue';
import ProfileSheet from './sheets/ProfileSheet.vue';
import JoinSheet from './sheets/JoinSheet.vue';
import MoveSheet from './sheets/MoveSheet.vue';
import ReduceSheet from './sheets/ReduceSheet.vue';
import PrepareSheet from './sheets/PrepareSheet.vue';
import RandomSheet from './sheets/RandomSheet.vue';
import IdeasSheet from './sheets/IdeasSheet.vue';
import RecipeEntrySheet from './sheets/RecipeEntrySheet.vue';
import LibrarySheet from './sheets/LibrarySheet.vue';
import ImportSheet from './sheets/ImportSheet.vue';
import GenerationSheet from './sheets/GenerationSheet.vue';
import { start } from './app/controller.js';
import AddStockSheet from './sheets/AddStockSheet.vue';
import SpaceEditorSheet from './sheets/SpaceEditorSheet.vue';
import RecipeEditorSheet from './sheets/RecipeEditorSheet.vue';

// Pages and sheets. Each receives a plain view model from the page controller;
// buttons keep their data-action attributes, so actions still route through it.
const views={kitchen:KitchenPage,recipes:RecipesPage,pick:PickPage,meal:MealPage,mine:MinePage,jobs:JobsSheet,'job-review':JobReview,
  stock:StockSheet,'zone-stocks':ZoneStocksSheet,recipe:RecipeSheet,record:RecordSheet,share:ShareSheet,settings:SettingsSheet,family:FamilySheet,
  note:NoteSheet,auth:AuthSheet,profile:ProfileSheet,join:JoinSheet,move:MoveSheet,reduce:ReduceSheet,prepare:PrepareSheet,random:RandomSheet,
  ideas:IdeasSheet,'recipe-entry':RecipeEntrySheet,library:LibrarySheet,import:ImportSheet,generation:GenerationSheet,
  'add-stock':AddStockSheet,'space-editor':SpaceEditorSheet,'recipe-editor':RecipeEditorSheet};
const provider=children=>h(kKonstaProvider,{theme:'material',dark:false,autoThemeDetection:false},{default:()=>children});
const propsOf=node=>Object.fromEntries([...node.attributes].map(attr=>[attr.name,attr.name==='disabled'?true:attr.value]));
const listOf=node=>[...node.childNodes].map(convert).filter(value=>value!==null);
// Static shell markup (header, tab bar items) to vnodes; brand buttons become Konsta buttons.
function convert(node) {
  if(node.nodeType===3)return node.textContent;
  if(node.nodeType!==1)return null;
  const tag=node.tagName.toLowerCase(),props=propsOf(node),children=()=>listOf(node);
  if(tag==='button') {
    const classes=node.classList;
    // Structural controls keep their own layout. Konsta's default button is
    // full-width; applying it to steppers and inline actions collapses the page.
    const primitive=['button-primary','button-secondary','circle-button','pick-button','text-link','household','food-tile'].some(name=>classes.contains(name)) || node.closest('.row-actions,.recipe-tools');
    if(!primitive)return h('button',{...props,type:props.type || (node.closest('form')?'submit':'button')},children());
    const tonal=classes.contains('button-secondary')||classes.contains('circle-button')||classes.contains('pick-button')||node.closest('.row-actions,.recipe-tools');
    const full=classes.contains('button-primary')||classes.contains('button-secondary')||classes.contains('food-tile')||node.closest('.row-actions');
    return h(kButton,{...props,component:'button',type:props.type || (node.closest('form')?'submit':'button'),inline:!full,rounded:true,clear:!tonal&&!classes.contains('button-primary'),tonal:!!tonal,large:classes.contains('button-primary'),disabled:node.hasAttribute('disabled'),'data-konsta':'button'},{default:children});
  }
  return h(tag,props,children());
}
// Hosts that already hold a view; the first render clears any static markup.
const mounted=new WeakSet();
const shell=document.querySelector('.app-shell');
const host=document.createElement('div');host.id='konsta-root';shell.replaceWith(host);
const shellNodes=[...shell.childNodes].map(node=>{
  if(node.nodeType===1 && node.classList.contains('app-header')) {
    const brand=node.querySelector('.household');
    return h(kNavbar,{component:'header',class:'app-header',innerClass:'navbar-content',leftClass:'navbar-brand',rightClass:'navbar-roles',bgClass:'navbar-background',title:'',outline:false,'data-konsta':'navbar'},
      {left:()=>convert(brand),right:()=>h('div',{id:'role-control',class:'role-control'})});
  }
  return convert(node);
});
render(h(kApp,{theme:'material',dark:false,safeAreas:false,class:'kitchen-app','data-ui-theme':'material-green','data-konsta':'app'},
  {default:()=>h('div',{class:'app-shell'},shellNodes)}),host);

window.KonstaUI={
  // A view patches the existing DOM: focus, scroll position, native scrolling
  // and typed input survive data refreshes. A new scene (another page, another
  // job, a sheet opened again) mounts fresh and plays its entry animation.
  view(id,name,props,scene=name,sync=null) {
    const target=document.getElementById(id),component=views[name];if(!target || !component)return;
    if(!mounted.has(target)){target.replaceChildren();mounted.add(target);}
    const content=h(component,{key:scene,...props});
    const status=sync && h('p',{class:'hint sync-status',role:'status'},[sync.text,sync.action?h('button',{class:'sync-action','data-action':sync.action},sync.label):null]);
    render(provider(h('div',{class:id==='sheet-body'?'sheet-content':'ui-region'},[id==='screen'?h('div',{key:scene,class:'page-enter'},[status,content]):content])),target);
  },
  // A small pill: your own avatar, then the two roles. The role also tints the
  // page (tomato for the chef, caramel for the foodie) through <html data-role>.
  roles(role,me={initial:'我',image:''}) {
    document.documentElement.dataset.role=role;
    const target=document.getElementById('role-control');
    render(provider(h('div',{class:'role-pill',role:'group','aria-label':'切换身份','data-konsta':'role-pill'},[
      h('span',{class:'role-avatar','aria-hidden':'true'},me.image?[h(PrivateImage,{url:me.image})]:[me.initial]),
      ...[['chef','主厨'],['foodie','美食家']].map(([value,label])=>h('button',
        {type:'button',class:role===value?'on':'','aria-pressed':String(role===value),'data-action':'role','data-role':value},label))])),target);
  },
  navigation(html) {
    const template=document.createElement('template');template.innerHTML=html;
    const buttons=[...template.content.querySelectorAll('button')];
    const links=buttons.map(button=>h(kTabbarLink,{component:'button',active:button.classList.contains('active'),
      linkProps:{...propsOf(button),type:'button'},label:button.querySelector('span').textContent,'data-konsta':'tabbar-link'},
      {icon:()=>{const graphic=convert(button.querySelector('img,svg')),count=button.querySelector('b');return [graphic,count?convert(count):null];}}));
    render(provider(h(kTabbar,{icons:true,labels:true,outline:false,class:'kitchen-tabbar','data-konsta':'tabbar'},
      {default:()=>h(kToolbarPane,{class:'kitchen-tabbar-pane'},{default:()=>links})})),document.getElementById('navigation'));
  },
};
window.KonstaUI.roles('chef');
// Native dialog retains focus trapping, Escape and accessible naming. Its
// contents and actions are Konsta components, with matching Material surfaces.
document.documentElement.classList.add('k-material');
document.addEventListener('click',event=>{
  const dialog=document.getElementById('sheet');if(event.target!==dialog || !dialog.open)return;
  const rect=dialog.getBoundingClientRect();
  if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
});
// The controller (./app) owns state and actions; it starts once the shell exists.
start();
