/* 今天吃什么 in the foodie's 点菜 page: the library loads on demand, a session
 * runs through the engine, and the chosen dish enters this meal as a trial card. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const WEB=path.join(__dirname,'../web');
const html=fs.readFileSync(path.join(WEB,'index.html'),'utf8');
const library=fs.readFileSync(path.join(WEB,'library/dish-library.json'),'utf8');
const KEY='together-mobile-prototype-v1';
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));

function setup(initial) {
  const dom=new JSDOM(html,{url:'http://127.0.0.1:8767/',runScripts:'outside-only',pretendToBeVisual:true});
  const {window:w}=dom;w.scrollTo=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
  if(initial)w.localStorage.setItem(KEY,JSON.stringify({state:initial,recipeData:{version:2,recipes:initial.recipes,evidence:{}}}));
  const requests=[];
  w.fetch=async url=>{requests.push(String(url));if(String(url)==='/library/dish-library.json')return {ok:true,json:async()=>JSON.parse(library)};throw TypeError('offline');};
  for(const script of w.document.querySelectorAll('script[src]'))w.eval(fs.readFileSync(path.join(WEB,script.getAttribute('src').split('?')[0]),'utf8'));
  const all=(action,attr,value)=>[...w.document.querySelectorAll(`[data-action="${action}"]`)].filter(element=>!attr || element.dataset[attr]===value);
  const find=(action,attr,value)=>all(action,attr,value)[0];
  const click=(action,attr,value)=>{const element=find(action,attr,value);assert.ok(element,`Missing ${action} ${attr||''} ${value||''}`);element.click();};
  const text=()=>w.document.getElementById('screen').textContent;
  const saved=()=>JSON.parse(w.localStorage.getItem(KEY));
  return {dom,w,all,find,click,text,saved,requests};
}
async function foodie(initial) {
  const ui=setup(initial);await tick();ui.click('role','role','foodie');ui.click('nav','page','recipes');
  assert.match(ui.text(),/正在翻开推荐菜单/);await tick();
  return ui;
}
// Choose the left dish until the engine is ready to settle, then confirm it.
function settle(ui) {
  for(let n=0;n<20 && !ui.find('pick-add');n++) {
    if(ui.find('pick-settle')){ui.click('pick-settle');break;}
    if(ui.find('pick-answer')){ui.click('pick-answer','choice','any');continue;}
    ui.click('pick-choose');
  }
  assert.ok(ui.find('pick-add'),'reaches the confirm step');
}

test('the foodie opens on 今天吃什么, starts with 简单 or 丰盛, and can switch to the recipe list',async()=>{
  const ui=await foodie();
  assert.ok(ui.requests.includes('/library/dish-library.json'));
  assert.match(ui.text(),/简单吃点，还是吃顿好的/);
  ui.click('pick-occasion','occasion','丰盛');
  assert.equal(ui.all('pick-choose').length,2,'two dishes at a time');
  assert.match(ui.text(),/第 1 \/ 6 轮/);
  assert.ok(ui.all('pick-choose').every(card=>/新菜|我们的菜谱/.test(card.textContent)),'each card shows where it comes from');
  ui.click('pick-mode','mode','list');assert.ok(ui.find('random'),'the recipe list is unchanged');
  assert.equal(ui.w.localStorage.getItem('together-pick-mode'),'"list"');
  ui.click('pick-mode','mode','pick');assert.ok(ui.find('pick-choose'),'back to the same session');
  ui.click('role','role','chef');ui.click('nav','page','recipes');assert.ok(!ui.find('pick-choose'),'the chef keeps the recipe book');assert.ok(!ui.find('pick-mode'));
  ui.dom.window.close();
});

test('a chosen library dish enters this meal as a trial card with its prepared recipe',async()=>{
  const ui=await foodie();
  ui.click('pick-occasion','occasion','简单');
  ui.click('pick-choose');ui.click('pick-undo');assert.match(ui.text(),/第 1 \/ 6 轮/,'undo goes back one step');
  settle(ui);
  const name=ui.w.document.querySelector('.pick-confirm h3').textContent;
  ui.click('pick-add');await tick();
  const {state,recipeData}=ui.saved(),dish=JSON.parse(library).dishes.find(row=>row.name===name);
  const card=recipeData.recipes.find(row=>row.name===name);
  assert.ok(card,'the dish is a recipe card now');
  assert.ok(state.meal.selections.some(row=>row.recipeId===card.id),'and part of this meal');
  if(card.id.startsWith('lib-')) {
    assert.equal(card.id,dish.id);assert.equal(card.trial,true);assert.equal(card.art,dish.img);
    assert.deepEqual(card.steps,dish.recipe.steps);assert.equal(card.ingredients.length,dish.recipe.ingredients.length);
    const evidence=recipeData.evidence[card.evidenceIds[0]];assert.match(evidence.locator,/AI生成/);
  }
  assert.match(ui.text(),/已加入 1 道/);
  // Adding the same dish again does not make a second card.
  const cards=recipeData.recipes.length;
  ui.click('pick-next');settle(ui);ui.click('pick-add');await tick();
  assert.equal(ui.saved().recipeData.recipes.filter(row=>row.name===name).length,1);
  assert.ok(ui.saved().recipeData.recipes.length<=cards+1);
  assert.equal(ui.saved().state.meal.selections.length,2,'the next dish is a different one');
  // Trial cards stay out of the recipe book, and the meal shows them with their illustration.
  ui.click('pick-mode','mode','list');assert.ok(!ui.text().includes(card.id.startsWith('lib-')?name:'\u0000'));
  ui.click('nav','page','meal');assert.match(ui.text(),new RegExp(name));
  // The guest's record stays on this device, with the dishes that were added.
  const record=JSON.parse(ui.w.localStorage.getItem('together-picks-guest'));
  assert.equal(record.runs.at(-1).dishes.length,2);assert.equal(record.runs.at(-1).dishes[0].name,name);assert.equal(record.prefs.occasion,'简单');
  ui.dom.window.close();
});

test('a locked menu can still be browsed but nothing is added',async()=>{
  const C=require('../web/kitchen-core.js');const s=C.seed();C.toggleDish(s,'demo-pepper');C.lock(s);
  const ui=await foodie(s);
  assert.match(ui.text(),/本餐菜单已固定/);
  ui.click('pick-occasion','occasion','简单');settle(ui);
  assert.equal(ui.find('pick-add').disabled,true);
  ui.dom.window.close();
});

test('不想吃 asks why, and the reason narrows what comes next',async()=>{
  const ui=await foodie();
  ui.click('pick-occasion','occasion','简单');
  const before=Number(ui.w.document.querySelector('.pick-left b').textContent);
  ui.click('pick-none');assert.match(ui.text(),/哪里不对/);
  ui.click('pick-reason','id','spicy');
  assert.match(ui.text(),/不要辣|最多/,'a heat limit is shown and can be undone');
  assert.ok(Number(ui.w.document.querySelector('.pick-left b').textContent)<before);
  ui.click('pick-untag');
  ui.dom.window.close();
});

const tagsOf=dish=>{const {id,name,region,img,own,recipe,...tags}=dish;return {...tags,v:'v3'};};
test('只用菜谱 waits for enough dishes, then only recommends the family recipes',async()=>{
  const few=await foodie();
  assert.equal(few.find('pick-scope','scope','book').getAttribute('aria-disabled'),'true');few.click('pick-scope','scope','book');
  assert.equal(few.find('pick-scope','scope','all').getAttribute('aria-pressed'),'true');few.dom.window.close();
  const C=require('../web/kitchen-core.js'),s=C.seed(),dishes=JSON.parse(library).dishes.filter(d=>!d.fancy&&!d.avoid.length).slice(0,8);
  const base=s.recipes[0];
  s.recipes=dishes.map((dish,i)=>i%2?{...base,id:'own-'+i,name:'家常'+dish.name}:{...base,id:'own-'+i,name:'我家独门'+i,tags:tagsOf(dish)});
  const ui=await foodie(s);ui.click('pick-meal','meal','不限');ui.click('pick-scope','scope','book');
  assert.equal(ui.find('pick-scope','scope','book').getAttribute('aria-pressed'),'true');
  ui.click('pick-occasion','occasion','简单');
  assert.ok(Number(ui.w.document.querySelector('.pick-left b').textContent)<=8);
  assert.ok(ui.all('pick-choose').every(card=>/我们的菜谱/.test(card.textContent)));
  settle(ui);ui.click('pick-add');await tick();
  assert.match(ui.saved().state.meal.selections[0].recipeId,/^own-/);assert.equal(ui.saved().recipeData.recipes.length,8,'no trial card is made');
  ui.dom.window.close();
});

test('从推荐菜里挑 filters, searches and keeps the ticked dishes with their recipes',async()=>{
  const ui=setup();await tick();ui.click('nav','page','recipes');ui.click('add-recipe');ui.click('library-browse');await tick();
  const rows=()=>ui.all('library-toggle');
  assert.equal(rows().length,60);
  ui.w.document.querySelector('[data-action="library-filter"][data-value="粥"]').click();assert.ok(rows().length>0&&rows().length<60);
  ui.w.document.querySelector('[data-action="library-filter"][data-kind="form"][data-value=""]').click();
  const input=ui.w.document.getElementById('library-search');input.value='宫保鸡丁';input.dispatchEvent(new ui.w.Event('input',{bubbles:true}));
  const row=rows().find(r=>/宫保鸡丁/.test(r.textContent)),id=row.dataset.id;row.click();
  const sheet=ui.w.document.getElementById('sheet');sheet.scrollTop=120;ui.click('library-toggle','id',id);ui.click('library-toggle','id',id);assert.equal(sheet.scrollTop,120,'ticking keeps the place');
  ui.click('library-keep');await tick();
  const card=ui.saved().recipeData.recipes.find(r=>r.id===id);assert.ok(card);assert.ok(!card.trial);assert.ok(card.steps.length);
  ui.click('add-recipe');ui.click('library-browse');assert.ok(rows().every(r=>r.dataset.id!==id || r.disabled),'already kept');
  ui.dom.window.close();
});

test('a signed-in visit tags unmatched recipes once and stores them for the family',async()=>{
  const ui=setup();await tick();
  const dish=JSON.parse(library).dishes[0],asked=[],commands=[],plain=ui.w.fetch;
  ui.w.fetch=async(url,options)=>{
    if(String(url)==='/api/recipes/tags'){const ids=JSON.parse(options.body).ids;asked.push(ids);return {ok:true,json:async()=>({tags:{[ids[0]]:tagsOf(dish)}})};}
    return plain(url,options);
  };
  Object.assign(ui.w.AccountClient,{user:{id:'me',nickname:'我'},offline:false,syncing:true,pending:false,command:async(kind,payload,context)=>{commands.push({kind,payload,role:context.role});}});
  ui.click('role','role','foodie');ui.click('nav','page','recipes');await tick();await tick();
  assert.equal(JSON.stringify(asked),JSON.stringify([['demo-pepper']]),'recipes named like a library dish are not sent');
  assert.equal(commands.length,0,'waits while the family is saving something else');
  ui.w.AccountClient.syncing=false;await new Promise(resolve=>setTimeout(resolve,700));
  assert.equal(commands.length,1);assert.equal(commands[0].kind,'recipe.tags');assert.equal(commands[0].role,'foodie');assert.deepEqual(Object.keys(commands[0].payload.tags),['demo-pepper']);
  ui.click('pick-scope','scope','all');await tick();assert.equal(asked.length,1,'asked once per visit');
  ui.dom.window.close();
});
