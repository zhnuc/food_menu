/* Sheet flows beyond tests/test_mobile_ui.cjs: forms keep their legacy names and
 * attributes, submit through the controller, and editors keep typed input. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const C=require('../web/kitchen-core.js');
const WEB=path.join(__dirname,'../web');
const html=fs.readFileSync(path.join(WEB,'index.html'),'utf8');
const KEY='together-mobile-prototype-v1';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function setup(initial,legacy,account) {
  const dom=new JSDOM(html,{url:'http://127.0.0.1:8767/',runScripts:'outside-only',pretendToBeVisual:true});
  const {window:w}=dom;w.scrollTo=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
  if(initial)w.localStorage.setItem(KEY,JSON.stringify({state:initial,recipeData:{version:2,recipes:initial.recipes,evidence:{}}}));
  if(legacy)w.localStorage.setItem('together-recipes',JSON.stringify(legacy));
  if(account)w.fetch=async()=>({ok:true,json:async()=>account});
  w.TextDecoder=TextDecoder;w.ReadableStream=ReadableStream;
  for(const script of w.document.querySelectorAll('script[src]'))w.eval(fs.readFileSync(path.join(WEB,script.getAttribute('src').split('?')[0]),'utf8'));
  const find=(action,attr,value)=>[...w.document.querySelectorAll(`[data-action="${action}"]`)].find(element=>!attr || element.dataset[attr]===value);
  const click=(action,attr,value)=>{const element=find(action,attr,value);assert.ok(element,`Missing ${action} ${attr||''} ${value||''}`);element.click();};
  const form=()=>{const f=w.document.querySelector('#sheet-body form');assert.ok(f,'no form in sheet');return f;};
  const submit=values=>{const f=form();for(const [key,value] of Object.entries(values))f.elements.namedItem(key).value=String(value);f.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));};
  const saved=()=>JSON.parse(w.localStorage.getItem(KEY));
  const title=()=>w.document.querySelector('#sheet-title').textContent;
  const body=()=>w.document.querySelector('#sheet-body').textContent;
  const sheetOpen=()=>w.document.getElementById('sheet').open;
  return {dom,w,find,click,submit,saved,form,title,body,sheetOpen};
}
const accountFor=(id,extra={})=>{const shared=C.seed();return {user:{id,nickname:'禾',avatar:'',login:'he',...extra.user},household:{id:id+'-home',name:'家',invite:'CODE'},members:[],revision:1,snapshot:{state:shared,recipeData:{version:2,recipes:shared.recipes,evidence:{}}}};};

test('auth: login and register forms carry the legacy attributes and submit through the account handler',async()=>{
  const ui=setup();ui.w.AccountClient.available=true;const calls=[];ui.click('nav','page','mine');ui.w.AccountClient.authenticate=async(type,payload)=>{calls.push([type,payload]);};
  ui.click('account-login');assert.equal(ui.title(),'欢迎回来');assert.match(ui.body(),/登录后继续查看你们的厨房和做饭记录/);
  const f=ui.form();assert.equal(f.dataset.form,'account-login');
  const login=f.elements.namedItem('login'),password=f.elements.namedItem('password');
  assert.equal(login.type,'text');assert.equal(login.required,true);assert.equal(login.minLength,3);assert.equal(login.maxLength,40);assert.equal(login.getAttribute('autocomplete'),'username');assert.equal(login.getAttribute('placeholder'),'字母、数字或下划线');
  assert.equal(password.type,'password');assert.equal(password.getAttribute('autocomplete'),'current-password');assert.equal(password.minLength,8);
  assert.equal(f.querySelector('button[type="submit"]').textContent,'登录');assert.ok(f.querySelector('button[type="submit"]').classList.contains('button-primary'));
  assert.ok(f.querySelector('.form-error[role="alert"]'));
  ui.submit({login:'hehe',password:'password1'});
  assert.equal(JSON.stringify(calls[0]),JSON.stringify(['login',{login:'hehe',password:'password1'}]));await tick();assert.equal(ui.sheetOpen(),false);
  ui.click('account-login');ui.click('account-register');assert.equal(ui.title(),'开启我们的小厨房');assert.match(ui.body(),/注册后可以邀请家人一起使用/);
  const r=ui.form();assert.equal(r.dataset.form,'account-register');assert.equal(r.elements.namedItem('nickname').getAttribute('maxlength'),'30');assert.equal(r.elements.namedItem('nickname').getAttribute('placeholder'),'怎么称呼你');
  assert.equal(r.elements.namedItem('confirmPassword').getAttribute('autocomplete'),'new-password');assert.equal(r.elements.namedItem('password').getAttribute('autocomplete'),'new-password');
  assert.equal(r.elements.namedItem('importLocal').checked,true);assert.match(r.textContent,/保留当前本机的厨房和菜谱记录/);
  assert.equal(r.querySelector('button[type="submit"]').textContent,'注册并进入厨房');
  ui.submit({login:'newuser',password:'password1',confirmPassword:'password2',nickname:'新人'});assert.equal(r.querySelector('.form-error').textContent,'两次密码不一致');assert.equal(calls.length,1);
  ui.submit({login:'newuser',password:'password1',confirmPassword:'password1',nickname:'新人'});await tick();
  assert.equal(calls[1][0],'register');assert.equal(calls[1][1].nickname,'新人');assert.ok(JSON.parse(JSON.stringify(calls[1][1])).snapshot.recipeData);assert.equal(ui.sheetOpen(),false);
  ui.dom.window.close();
});

test('auth: unavailable account service shows only the note',()=>{
  const ui=setup();ui.click('nav','page','mine');ui.click('account-login');
  assert.equal(ui.title(),'账号服务尚未连接');assert.match(ui.body(),/请在完整后端页面打开应用，或刷新后再试。/);
  assert.equal(ui.w.document.querySelector('#sheet-body form'),null);ui.dom.window.close();
});

test('profile: typed nickname survives avatar removal and upload; closed sheet does not reopen',async()=>{
  const ui=setup(null,null,accountFor('profile-user'));await tick();
  ui.click('nav','page','mine');ui.click('edit-profile');assert.equal(ui.title(),'头像与昵称');
  const nick=ui.form().elements.namedItem('nickname');assert.equal(nick.value,'禾');assert.equal(nick.getAttribute('autocomplete'),'nickname');
  assert.match(ui.body(),/账号：he/);
  nick.value='新昵称';
  const file=ui.w.document.getElementById('account-avatar-file');assert.ok(file);assert.equal(file.type,'file');
  ui.click('avatar-remove');assert.equal(ui.w.document.getElementById('account-avatar-file'),file,'file input patched, not remounted');
  assert.equal(ui.form().elements.namedItem('nickname').value,'新昵称');assert.equal(ui.w.document.querySelector('#account-avatar-preview .avatar').textContent.trim(),'禾');
  ui.w.URL.createObjectURL=()=> 'blob:test';ui.w.URL.revokeObjectURL=()=>{};
  ui.w.Image=class {naturalWidth=800;naturalHeight=600;width=800;height=600;decode(){return Promise.resolve();}};
  ui.w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});ui.w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/jpeg;base64,dGVzdA==';
  Object.defineProperty(file,'files',{value:[new ui.w.File(['image'],'a.png',{type:'image/png'})],configurable:true});
  file.dispatchEvent(new ui.w.Event('change',{bubbles:true}));await tick();await tick();
  const img=ui.w.document.querySelector('#account-avatar-preview img');assert.ok(img,'avatar image shown');assert.equal(img.getAttribute('src'),'data:image/jpeg;base64,dGVzdA==');
  assert.equal(ui.form().elements.namedItem('nickname').value,'新昵称');assert.equal(ui.title(),'头像与昵称');
  ui.w.document.getElementById('sheet').close();
  Object.defineProperty(file,'files',{value:[new ui.w.File(['image'],'b.png',{type:'image/png'})],configurable:true});
  file.dispatchEvent(new ui.w.Event('change',{bubbles:true}));await tick();await tick();
  assert.equal(ui.sheetOpen(),false,'closed profile must not reopen');
  ui.dom.window.close();
});

test('profile: sign-in page submit sends the nickname and avatar through the profile handler',async()=>{
  const ui=setup(null,null,accountFor('profile-submit'));await tick();const calls=[];
  ui.w.AccountClient.profile=async payload=>{calls.push(payload);};
  ui.click('nav','page','mine');ui.click('edit-profile');ui.submit({nickname:'改名'});await tick();
  assert.equal(JSON.stringify(calls[0]),JSON.stringify({nickname:'改名',avatar:''}));assert.equal(ui.sheetOpen(),false);ui.dom.window.close();
});

test('join family: the invite code form submits to the join handler',async()=>{
  const ui=setup(null,null,accountFor('join-user'));await tick();const calls=[];
  ui.w.AccountClient.join=async code=>{calls.push(code);};
  ui.click('nav','page','mine');ui.click('settings');ui.click('family');assert.equal(ui.title(),'我们在同一个家庭');ui.click('join-family');
  assert.equal(ui.title(),'加入他们的小厨房');assert.match(ui.body(),/你当前家庭的数据会保留在服务端/);
  const code=ui.form().elements.namedItem('code');assert.equal(code.required,true);assert.equal(code.getAttribute('maxlength'),'20');assert.equal(code.getAttribute('placeholder'),'输入家人发来的邀请码');
  ui.submit({code:'ABC123'});await tick();assert.deepEqual(calls,['ABC123']);assert.equal(ui.sheetOpen(),false);ui.dom.window.close();
});

test('logout confirmation: keep button goes back to settings, confirm signs out',async()=>{
  const ui=setup(null,null,accountFor('logout-user'));await tick();let loggedOut=false;
  ui.w.AccountClient.logout=async()=>{loggedOut=true;};
  ui.click('nav','page','mine');ui.click('settings');ui.click('account-logout');
  assert.equal(ui.title(),'退出当前账号？');assert.match(ui.body(),/家庭记录会保留，重新登录后可以继续使用。/);
  const confirm=ui.find('confirm-logout');assert.equal(confirm.className,'delete-space-button');assert.equal(confirm.tagName,'BUTTON');
  ui.click('settings');assert.equal(ui.title(),'设置');
  ui.click('account-logout');ui.click('confirm-logout');await tick();assert.equal(loggedOut,true);assert.equal(ui.title(),'欢迎回来');ui.dom.window.close();
});

test('cancel meal confirmation keeps the orange secondary action and releases the meal',()=>{
  const ui=setup();ui.click('nav','page','recipes');ui.click('pick','id','demo-pepper');ui.click('nav','page','meal');ui.click('lock');
  ui.click('cancel-meal');assert.equal(ui.title(),'这餐先不做了？');assert.match(ui.body(),/已经补录的食材仍留在厨房/);
  const action=ui.find('confirm-cancel');assert.ok(action.classList.contains('button-secondary'));assert.ok(action.classList.contains('orange'));
  ui.click('confirm-cancel');assert.equal(ui.saved().state.meal.status,'cancelled');ui.dom.window.close();
});

test('stock reduce takes a quantity off counted food with the legacy note',()=>{
  const ui=setup(C.seed());ui.click('stock','id','pork');ui.click('stock-reduce','id','pork');
  assert.equal(ui.title(),'记下日常用掉的');assert.match(ui.body(),/猪肉 · 可用 500克/);assert.match(ui.body(),/请在“这一餐”里左滑，避免重复扣除/);
  const q=ui.form().elements.namedItem('quantity');assert.equal(q.getAttribute('min'),'0.01');assert.equal(q.getAttribute('step'),'any');assert.equal(q.required,true);assert.equal(q.type,'number');
  assert.match(ui.w.document.querySelector('#sheet-body label').textContent,/减少多少（克）/);
  ui.submit({quantity:120});assert.equal(ui.saved().state.stocks.find(row=>row.id==='pork').quantity,380);ui.dom.window.close();
});

test('move stock opens on the current place and saves the chosen one',()=>{
  const ui=setup(C.seed());ui.click('stock','id','egg');const egg=ui.saved().state.stocks.find(row=>row.id==='egg');
  ui.click('move-stock');assert.equal(ui.w.document.querySelector('[name="location"]').value,`${egg.space}:${egg.zone}`);
  assert.match(ui.body(),/现在放在：/);assert.ok(ui.w.document.querySelector('.select-value'));
  ui.click('select-toggle');ui.click('select-option','value','unplaced');ui.submit({});
  assert.equal(ui.saved().state.stocks.find(row=>row.id==='egg').space,null);ui.dom.window.close();
});

test('prepare: undeclared amount offers a declare button; right form keeps its unit selected on first render',async()=>{
  const initial=C.seed();initial.recipes.find(row=>row.id==='demo-pepper').ingredients.push({name:'洋葱',quantity:null,unit:'个',pending:true,iconId:'category-other'},{name:'豆腐',quantity:1,unit:'包',iconId:'category-other'});
  const ui=setup(initial);ui.click('nav','page','recipes');ui.click('pick','id','demo-pepper');ui.click('nav','page','meal');ui.click('lock');
  const rows=[...ui.w.document.querySelectorAll('[data-action="prepare"]')];assert.ok(rows.some(row=>row.dataset.id.includes('洋葱')),'洋葱 need present');
  const swipeRow=[...ui.w.document.querySelectorAll('[data-swipe]')].find(el=>el.dataset.need===JSON.stringify(['洋葱','个']));assert.ok(swipeRow,'swipe row');
  const pointer=(type,x)=>{const event=new ui.w.Event(type,{bubbles:true});Object.assign(event,{clientX:x,clientY:100,pointerId:1});swipeRow.dispatchEvent(event);};
  pointer('pointerdown',170);pointer('pointerup',100);assert.equal(ui.title(),'这项用量没有写明');assert.match(ui.body(),/系统不会猜数量扣库存/);
  await new Promise(resolve=>setTimeout(resolve,300));const declare=ui.w.document.querySelector('#sheet-body [data-action="declare"]');assert.ok(declare.classList.contains('button-primary'));declare.click();assert.equal(ui.sheetOpen(),false);
  assert.ok(ui.saved().state.meal.needs.find(row=>row.name==='洋葱').declared,'declared');
  const tofu=[...ui.w.document.querySelectorAll('[data-action="prepare"]')].find(row=>row.dataset.id.includes('豆腐') && row.dataset.type==='right');assert.ok(tofu);
  tofu.click();assert.equal(ui.title(),'补录这一份食材');assert.equal(ui.w.document.querySelector('[name="unit"]').value,'包');
  assert.ok([...ui.w.document.querySelectorAll('[name="unit"] option')].some(option=>option.value==='包'));
  assert.ok(ui.w.document.querySelector('[name="quantity"]').value!=='','right form prefilled with the remaining amount');
  ui.dom.window.close();
});

test('prepare left shows a disabled unit input; right uses the unit select with the usual units',()=>{
  const ui=setup();ui.click('nav','page','recipes');ui.click('pick','id','demo-pepper');ui.click('nav','page','meal');ui.click('lock');
  const need=JSON.stringify(['猪肉','克']);ui.click('prepare','id',need);
  assert.equal(ui.title(),'用家里已经记录的');const unit=[...ui.w.document.querySelectorAll('#sheet-body label')].find(label=>label.textContent.startsWith('单位')).querySelector('input');
  assert.equal(unit.disabled,true);assert.equal(unit.value,'克');
  assert.equal(ui.w.document.querySelector('[name="quantity"]').value,String(Math.min(C.remaining(ui.saved().state,ui.saved().state.meal.needs.find(row=>row.id===need)),C.totalAvailable(ui.saved().state,ui.saved().state.meal.needs.find(row=>row.id===need)))));
  ui.dom.window.close();
});

test('random sheet: count select re-renders rows, locks survive a reroll, and the chosen dishes join the meal',()=>{
  const ui=setup(C.seed());ui.click('nav','page','recipes');ui.click('random');
  assert.equal(ui.title(),'把选择交给一点运气');assert.equal(ui.w.document.querySelectorAll('.random-choice').length,2);
  const count=ui.w.document.querySelector('[name="randomCount"]');assert.equal(count.value,'2');assert.equal(ui.w.document.querySelector('#random-count'),count);
  assert.equal(ui.w.document.querySelector('.select-value').textContent,'2 道');
  ui.click('select-toggle');ui.click('select-option','value','3');
  assert.equal(ui.w.document.querySelectorAll('.random-choice').length,3);assert.equal(ui.w.document.querySelector('[name="randomCount"]').value,'3');assert.equal(ui.w.document.querySelector('.select-value').textContent,'3 道');
  const first=ui.w.document.querySelector('.random-choice strong').textContent;const lock=ui.w.document.querySelector('.random-choice [data-action="random-lock"]');
  lock.click();assert.equal(ui.w.document.querySelector('.random-choice small').textContent,'留下这道');assert.equal(ui.w.document.querySelector('.random-choice button').getAttribute('aria-pressed'),'true');
  ui.click('reroll');assert.ok([...ui.w.document.querySelectorAll('.random-choice')].some(row=>row.querySelector('strong').textContent===first && row.querySelector('small').textContent==='留下这道'),'locked dish kept');
  assert.equal(ui.w.document.querySelectorAll('.random-choice').length,3);
  ui.click('random-add');assert.equal(ui.sheetOpen(),false);assert.equal(ui.saved().state.meal.selections.length,3);assert.equal(ui.saved().state.page,'meal');
  ui.dom.window.close();
});

test('ideas sheet: matched recipes are plain cards, and the AI button opens the ingredient generator',async()=>{
  const ui=setup(null,null,accountFor('ideas-user'));await tick();ui.click('nav','page','meal');ui.click('ideas');
  assert.equal(ui.title(),'家里的食材，可以想一餐');assert.match(ui.body(),/种食材家里已有记录/);
  const card=ui.w.document.querySelector('#sheet-body .recipe-card');assert.ok(card,'card rendered');assert.equal(card.getAttribute('data-action'),null,'ideas card does not open on tap');
  assert.equal(card.classList.contains('picked'),false);
  assert.ok(card.querySelector('[data-action="recipe"].text-link'));assert.ok(card.querySelector('.pick-button[data-action="pick"]'));
  assert.equal(card.querySelector('.pick-button').getAttribute('aria-disabled'),'false');
  ui.click('generate-ingredients');assert.equal(ui.title(),'用家里的食材想几道菜');
  const textarea=ui.w.document.querySelector('[name="ingredients"]');assert.ok(textarea.value.includes('猪肉'));assert.equal(textarea.required,true);
  assert.equal(ui.w.document.querySelector('[name="prompt"]').required,false);assert.match(ui.body(),/补充要求（可选）/);
  ui.dom.window.close();
});

test('ideas sheet: a picked card shows the pick state without the list ring',()=>{
  const initial=C.seed();initial.meal.selections=[{recipeId:'demo-pepper',servings:1}];const ui=setup(initial);
  const trigger=ui.w.document.createElement('button');trigger.dataset.action='ideas';ui.w.document.body.append(trigger);trigger.click();const pick=ui.w.document.querySelector('#sheet-body .pick-button[data-id="demo-pepper"]');assert.ok(pick,'picked card in ideas');const card=pick.closest('.recipe-card');
  assert.equal(card.classList.contains('picked'),false);assert.equal(pick.getAttribute('aria-pressed'),'true');assert.ok(pick.classList.contains('picked'));
  ui.dom.window.close();
});

test('recipe list cards open on tap and show the picked ring; the pick button keeps its own action',()=>{
  const initial=C.seed();initial.meal.selections=[{recipeId:'demo-pepper',servings:1}];const ui=setup(initial);
  ui.click('nav','page','recipes');const card=ui.w.document.querySelector('#recipe-results .recipe-card');
  assert.equal(card.getAttribute('data-action'),'recipe');assert.equal(card.dataset.id,'demo-pepper');assert.ok(card.classList.contains('picked'));
  ui.dom.window.close();
});

test('add recipe entries route to the import, photo, manual and text flows',async()=>{
  const ui=setup(null,null,accountFor('entry-user'));await tick();const created=[];
  ui.w.JobsClient.create=async(kind,input)=>{created.push([kind,input]);return {id:'entry-job',status:'queued',result:{},events:[]};};
  ui.click('nav','page','recipes');ui.click('add-recipe');assert.equal(ui.title(),'收藏一个新味道');
  const entries=[...ui.w.document.querySelectorAll('.entry-list button')];assert.equal(entries.length,5);
  assert.deepEqual(entries.map(b=>b.dataset.action),['import','generate-image','library-browse','manual','generate-text']);
  assert.match(entries[0].textContent,/贴一个分享链接.*把刷到的美食，变成菜谱/);assert.match(entries[2].textContent,/从推荐菜里挑/);assert.match(entries[3].textContent,/自己写一道菜.*记下你的拿手配方/);
  assert.equal(entries[0].querySelector('svg use').getAttribute('href'),'#i-link');
  ui.click('generate-image');assert.equal(ui.title(),'识别菜谱图片');const image=ui.w.document.querySelector('[name="image"]');assert.equal(image.type,'file');assert.equal(image.required,true);assert.equal(image.getAttribute('accept'),'image/jpeg,image/png,image/webp');
  ui.click('add-recipe');ui.click('generate-text');assert.equal(ui.title(),'说说你想做什么');assert.equal(ui.w.document.querySelector('[name="prompt"]').required,true);
  ui.submit({prompt:'两个人的晚饭'});await tick();assert.equal(JSON.stringify(created[0]),JSON.stringify(['text',{prompt:'两个人的晚饭'}]));
  assert.equal(ui.title(),'正在整理菜谱');
  ui.dom.window.close();
});

test('generation form disables its submit while it runs and keeps the legacy classes',async()=>{
  const ui=setup(null,null,accountFor('gen-user'));await tick();
  let release;ui.w.JobsClient.create=()=>new Promise(resolve=>{release=resolve;});
  ui.click('nav','page','recipes');ui.click('add-recipe');ui.click('generate-text');const submit=ui.w.document.querySelector('[data-form="generate"] .button-primary');
  assert.equal(submit.textContent,'开始生成');assert.equal(submit.getAttribute('type'),'submit');
  ui.submit({prompt:'鸡蛋'});assert.equal(submit.disabled,true);release({id:'g',status:'queued',result:{},events:[]});await tick();
  ui.dom.window.close();
});

test('the static-preview import note offers manual entry',()=>{
  const ui=setup();ui.w.STATIC_PREVIEW=true;ui.click('nav','page','recipes');ui.click('add-recipe');ui.click('import');
  assert.equal(ui.title(),'手机流程预览');assert.equal(ui.find('manual').textContent,'自己写一道菜');assert.ok(ui.find('manual').classList.contains('button-secondary'));ui.dom.window.close();
});

test('import form keeps required textarea, optional article and a submit primary button',()=>{
  const ui=setup(null,null,accountFor('import-user'));
  return tick().then(()=>{
    ui.click('nav','page','recipes');ui.click('add-recipe');ui.click('import');
    const share=ui.w.document.querySelector('[name="share"]');assert.equal(share.required,true);assert.equal(share.getAttribute('rows'),'4');assert.equal(share.getAttribute('placeholder'),'粘贴想做的那道菜…');
    assert.equal(ui.w.document.querySelector('[name="article"]').required,false);
    const btn=ui.w.document.querySelector('[data-form="parse"] .button-primary');assert.equal(btn.textContent,'生成菜谱卡');assert.equal(btn.getAttribute('type'),'submit');
    assert.match(ui.w.document.querySelector('details summary').textContent,/也可以补充原帖正文/);ui.dom.window.close();
  });
});

test('delete space confirmation keeps the keep button and the danger button',()=>{
  const ui=setup(C.seed());ui.click('layout');ui.click('delete-space');
  const keep=ui.w.document.querySelector('#sheet-body [data-action="layout"]');assert.equal(keep.textContent,'保留这个空间');assert.ok(keep.classList.contains('button-secondary'));
  const del=ui.find('confirm-delete-space');assert.equal(del.textContent,'确认删除');assert.equal(del.tagName,'BUTTON');assert.equal(del.className,'delete-space-button');
  assert.match(ui.body(),/将删除「厨房冰箱」/);ui.dom.window.close();
});

test('recipe editor: adding and removing rows keeps typed values, steps renumber and the last step only clears',()=>{
  const ui=setup();ui.click('nav','page','recipes');ui.click('recipe','id','demo-tomato');ui.click('edit-recipe','id','demo-tomato');
  const rows=()=>[...ui.w.document.querySelectorAll('.recipe-ingredient-row')],steps=()=>[...ui.w.document.querySelectorAll('.recipe-step-row')];
  rows()[0].querySelector('[data-ingredient-name]').value='大番茄';rows()[2].querySelector('[name="ingredientQuantity"]').value='2';
  ui.click('ingredient-add');assert.equal(rows().length,4);assert.equal(ui.w.document.activeElement,rows()[3].querySelector('[data-ingredient-name]'));
  rows()[1].querySelector('[data-action="ingredient-remove"]').click();
  assert.deepEqual(rows().map(row=>[row.querySelector('[data-ingredient-name]').value,row.dataset.originalIndex]),[['大番茄','0'],['盐','2'],['','-1']]);
  assert.equal(rows()[1].querySelector('[name="ingredientQuantity"]').value,'2');
  ui.click('step-add');steps()[3].querySelector('textarea').value='装盘';steps()[0].querySelector('[data-action="step-remove"]').click();
  assert.deepEqual(steps().map(row=>[row.querySelector('.step-number').textContent,row.querySelector('textarea').id]),[['第 1 步','step-0'],['第 2 步','step-1'],['第 3 步','step-2']]);
  assert.equal(steps()[2].querySelector('textarea').value,'装盘');
  while(steps().length>1)steps()[0].querySelector('[data-action="step-remove"]').click();
  steps()[0].querySelector('[data-action="step-remove"]').click();assert.equal(steps().length,1);assert.equal(steps()[0].querySelector('textarea').value,'');
  ui.dom.window.close();
});
test('space editor: switching layouts keeps typed space and zone names',()=>{
  const ui=setup();ui.click('layout','id','fridge');const form=ui.form();
  form.elements.namedItem('name').value='大冰箱';form.elements.namedItem('zone-0').value='水果层';
  const select=form.querySelector('[data-layout-select]');
  select.value='two';select.dispatchEvent(new ui.w.Event('change',{bubbles:true}));
  assert.deepEqual([...ui.w.document.querySelectorAll('[name^="zone-"]')].map(input=>input.value),['水果层','冷藏下层']);
  assert.equal(ui.form().elements.namedItem('name').value,'大冰箱');assert.ok(ui.w.document.querySelector('.zone-name-grid.two'));
  select.value='four';select.dispatchEvent(new ui.w.Event('change',{bubbles:true}));
  assert.deepEqual([...ui.w.document.querySelectorAll('[name^="zone-"]')].map(input=>input.value),['水果层','冷藏下层','冷冻左格','冷冻右格']);
  ui.submit({});assert.equal(ui.saved().state.spaces[0].name,'大冰箱');assert.equal(ui.saved().state.spaces[0].zones[0],'水果层');ui.dom.window.close();
});
test('add stock: picking a seasoning icon switches to status tracking and saves it as a staple',()=>{
  const ui=setup();ui.click('add-stock');ui.click('ingredient-toggle');assert.equal(ui.w.document.querySelector('.ingredient-options').hidden,false);
  ui.click('ingredient-select','icon','cooking-oil');
  assert.equal(ui.w.document.querySelector('[data-ingredient-name]').value,'食用油');assert.match(ui.w.document.querySelector('.selected-ingredient-icon img').src,/cooking-oil\.png$/);
  assert.equal(ui.w.document.querySelector('[data-tracking-select]').value,'status');assert.equal(ui.w.document.querySelector('#stock-quantity-row').hidden,true);
  ui.submit({location:'cupboard:0'});const oil=ui.saved().state.stocks.find(row=>row.name==='食用油');
  assert.deepEqual([oil.tracking,oil.status,oil.iconId,oil.space],['status','full','cooking-oil','cupboard']);ui.dom.window.close();
});

// v0.4 PRD gaps: storage place on left swipe, per-dish keep / try in this meal,
// another batch, a failed link keeping its input, and the family menu.
const lockedPepper=()=>{const s=C.seed();C.toggleDish(s,'demo-pepper');C.lock(s);s.stocks.push({id:'pork2',name:'猪肉',quantity:100,unit:'克',space:'fridge',zone:0});return s;};
test('prepare left lists every place the food is kept and uses the one chosen',()=>{
  const ui=setup(lockedPepper());ui.click('nav','page','meal');
  const need='["猪肉","克"]';ui.click('prepare','id',need);
  const select=ui.form().elements.namedItem('stock');assert.ok(select,'place select shown');
  assert.deepEqual([...select.options].map(o=>o.value),['','pork','pork2']);assert.match(ui.body(),/冷藏上层 · 可用 100克/);
  ui.submit({quantity:80,stock:'pork2'});
  const op=ui.saved().state.operations.at(-1);assert.deepEqual(op.allocations,[{stockId:'pork2',quantity:80}]);ui.dom.window.close();
});
test('core prepare honours an ordered list of places and rejects a foreign one',()=>{
  const s=lockedPepper(),need='["猪肉","克"]';
  assert.throws(()=>C.prepare(s,need,'left',50,null,['nope']),/库存位置/);
  const op=C.prepare(s,need,'left',150,null,['pork2','pork']);assert.deepEqual(op.allocations,[{stockId:'pork2',quantity:100},{stockId:'pork',quantity:50}]);
});
test('a dish from an unfinished idea job can be saved or tried in this meal, and another batch avoids it',async()=>{
  const ui=setup(null,null,accountFor('idea-job'));await tick();const commands=[],created=[];
  const card={id:'idea-1',name:'番茄炒蛋',servings:1,ingredients:[{name:'番茄',quantity:100,unit:'克'}],steps:['炒熟'],evidenceIds:['ev-idea']};
  const job={id:'idea-job',kind:'ingredients',status:'running',input:{ingredients:'番茄、鸡蛋',prompt:''},result:{evidence:[{id:'ev-idea',kind:'article',text:'番茄 100克'}]},events:[{type:'recipes',recipes:[card]}]};
  ui.w.setTimeout=()=>0;ui.w.JobsClient.get=async()=>job;
  ui.w.JobsClient.create=async(kind,input)=>{created.push([kind,input]);return {id:'idea-job-2',kind,status:'queued',result:{},events:[]};};
  ui.w.AccountClient.command=async(kind,payload)=>{commands.push({kind,payload});};
  ui.w.JobsClient.list=async()=>({jobs:[{...job,createdAt:1}]});ui.click('nav','page','recipes');ui.click('jobs');await tick();ui.click('job-detail','id','idea-job');await tick();
  assert.equal(ui.title(),'正在整理菜谱');assert.ok(ui.find('job-keep','index','0'),'keep while running');
  ui.click('job-meal','index','0');await tick();await tick();
  assert.deepEqual(commands.map(c=>c.kind),['recipe.upsert','meal.pick']);assert.equal(commands[0].payload.recipe.trial,true);assert.equal(commands[1].payload.recipeId,'idea-1');
  job.status='succeeded';ui.click('job-detail','id','idea-job');await tick();
  ui.click('job-again');await tick();await tick();
  assert.equal(created[0][0],'ingredients');assert.equal(created[0][1].ingredients,'番茄、鸡蛋');assert.match(created[0][1].prompt,/换一批，不要再推荐：番茄炒蛋/);ui.dom.window.close();
});
test('a failed link keeps what was pasted for editing',async()=>{
  const ui=setup(null,null,accountFor('link-fail'));await tick();
  ui.w.JobsClient.get=async()=>({id:'bad-link',kind:'link',status:'failed',error:'读取失败',input:{share:'https://xhslink.cn/o/x',article:'原帖'},result:{},events:[]});
  ui.w.JobsClient.list=async()=>({jobs:[{id:'bad-link',kind:'link',status:'failed',createdAt:1}]});ui.click('nav','page','recipes');ui.click('jobs');await tick();ui.click('job-detail','id','bad-link');await tick();
  ui.click('job-edit');await tick();
  assert.equal(ui.title(),'换个方式再试');assert.equal(ui.form().elements.namedItem('share').value,'https://xhslink.cn/o/x');assert.equal(ui.form().elements.namedItem('article').value,'原帖');
  assert.ok(ui.find('manual'));ui.dom.window.close();
});
test('trial dishes stay out of the recipe book until kept',()=>{
  const s=C.seed();s.recipes[0]={...s.recipes[0],trial:true};const ui=setup(s);ui.click('nav','page','recipes');
  const name=s.recipes[0].name;assert.ok(![...ui.w.document.querySelectorAll('#recipe-results .recipe-card')].some(c=>c.textContent.includes(name)));
  assert.match(ui.w.document.querySelector('.list-heading').textContent,new RegExp((s.recipes.length-1)+' 道收藏'));
  ui.click('nav','page','mine');assert.ok(ui.w.document.querySelector('#screen').textContent.includes(String(s.recipes.length-1)));ui.dom.window.close();
});
const stubCanvas=w=>{w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:(t,k)=>k in t?t[k]:k==='measureText'?(text=>({width:String(text).length*30})):()=>{},set:(t,k,v)=>{t[k]=v;return true;}});w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/png;base64,AAAA';};
test('family menu share and a one-line note on the meal card',async()=>{
  const s=C.seed();C.toggleDish(s,'demo-pepper');const ui=setup(s);stubCanvas(ui.w);
  ui.click('nav','page','recipes');ui.click('share-book');await tick();
  assert.equal(ui.title(),'分享家庭菜单');assert.equal(ui.w.document.getElementById('share-line'),null);assert.match(ui.body(),/不包含库存/);
  ui.click('close');ui.click('nav','page','meal');ui.click('share-menu');await tick();
  assert.equal(ui.title(),'分享本餐菜单');const line=ui.w.document.getElementById('share-line');assert.ok(line);
  line.value='今天辛苦啦';ui.click('share-line');await tick();assert.equal(ui.w.document.getElementById('share-line').value,'今天辛苦啦');ui.dom.window.close();
});

// PRD section 12 follow-ups: re-edit a locked menu, daily use vs this meal,
// invite reset and a read-only share link.
test('a locked menu can go back to choosing, releasing reservations but keeping recorded food',()=>{
  const s=lockedPepper();C.prepare(s,'["猪肉","克"]','left',100,null,['pork2']);
  const ui=setup(s);ui.click('nav','page','meal');ui.click('unlock-meal');assert.equal(ui.title(),'回到选菜，改一下菜单？');ui.click('confirm-unlock');
  const state=ui.saved().state;assert.equal(state.meal.status,'draft');assert.deepEqual(state.meal.selections.map(r=>r.recipeId),['demo-pepper']);
  assert.ok(state.operations.every(op=>op.status==='released'));assert.equal(C.available(state,state.stocks.find(r=>r.id==='pork2')),100);ui.dom.window.close();
});
test('reducing food the locked meal still needs offers daily use or this meal',()=>{
  const ui=setup(lockedPepper());ui.click('nav','page','kitchen');ui.click('stock','id','pork2');ui.click('stock-reduce','id','pork2');
  assert.equal(ui.title(),'减少这份食材');const f=ui.form();assert.ok(f.elements.namedItem('purpose'));
  ui.submit({purpose:'meal',quantity:60});
  let state=ui.saved().state;assert.deepEqual(state.operations.at(-1).allocations,[{stockId:'pork2',quantity:60}]);assert.equal(state.stocks.find(r=>r.id==='pork2').quantity,100);
  ui.click('stock','id','pork2');ui.click('stock-reduce','id','pork2');ui.submit({purpose:'daily',quantity:10});
  state=ui.saved().state;assert.equal(state.stocks.find(r=>r.id==='pork2').quantity,90);ui.dom.window.close();
});
test('the household can change its invite code',async()=>{
  const ui=setup(null,null,accountFor('invite-user'));await tick();let calls=0;
  ui.w.AccountClient.resetInvite=async()=>{calls++;ui.w.AccountClient.household={...ui.w.AccountClient.household,invite:'NEWCODE'};};
  ui.click('nav','page','mine');ui.click('family');ui.click('reset-invite');ui.click('confirm-reset-invite');await tick();
  assert.equal(calls,1);assert.match(ui.body(),/NEWCODE/);ui.dom.window.close();
});
test('share link sends only names, ingredients, date and line',async()=>{
  const ui=setup(null,null,accountFor('share-user'));await tick();stubCanvas(ui.w);const sent=[];
  ui.w.AccountClient.share=async payload=>{sent.push(payload);return {path:'/s/abcdefgh12'};};
  ui.click('nav','page','recipes');ui.click('share-book');await tick();ui.click('share-link');await tick();await tick();
  assert.equal(sent[0].kind,'book');assert.deepEqual(Object.keys(sent[0]).sort(),['date','dishes','kind','line','title']);
  assert.deepEqual(Object.keys(sent[0].dishes[0]).sort(),['ingredients','name']);
  assert.match(ui.w.document.getElementById('share-url').textContent,/\/s\/abcdefgh12$/);ui.dom.window.close();
});
test('food that becomes ready is crossed off with a fresh mark that then settles',async()=>{
  const ui=setup(lockedPepper());ui.click('nav','page','meal');
  const need='["猪肉","克"]';ui.click('prepare','id',need);ui.submit({quantity:300});
  const fresh=ui.w.document.querySelector('.ready-row.is-fresh');assert.ok(fresh,'fresh row');assert.match(fresh.textContent,/猪肉/);
  await new Promise(resolve=>setTimeout(resolve,1700));assert.equal(ui.w.document.querySelector('.ready-row.is-fresh'),null);ui.dom.window.close();
});
test('the shopping list is ticked off in the shop without touching the kitchen',()=>{
  const ui=setup(lockedPepper());ui.click('nav','page','meal');
  const stocks=JSON.stringify(ui.saved().state.stocks);
  ui.click('shop','name','青椒');
  let state=ui.saved().state;assert.deepEqual(state.meal.bought,['青椒']);assert.equal(JSON.stringify(state.stocks),stocks);
  const items=[...ui.w.document.querySelectorAll('.shopping-card li')];assert.ok(items.at(-1).classList.contains('bought'),'bought sinks to the bottom');
  assert.match(ui.w.document.querySelector('.shopping-note').textContent,/右滑补录/);
  ui.click('role','role','foodie');ui.click('nav','page','meal');ui.click('shop','name','青椒');
  state=ui.saved().state;assert.deepEqual(state.meal.bought,[]);ui.dom.window.close();
});
test('switching role tints the page without a toast',()=>{
  const ui=setup();ui.click('role','role','foodie');
  assert.equal(ui.w.document.documentElement.dataset.role,'foodie');assert.equal(ui.w.document.getElementById('toast').hidden,true,'no toast on switching');
  assert.equal(ui.find('role','role','foodie').getAttribute('aria-pressed'),'true');ui.dom.window.close();
});
test('core shop validates and keeps one entry per item',()=>{
  const s=lockedPepper();C.shop(s,'盐',true);C.shop(s,'盐',true);assert.deepEqual(s.meal.bought,['盐']);
  assert.throws(()=>C.shop(s,'',true),/清单/);const d=C.seed();assert.throws(()=>C.shop(d,'盐',true),/餐次/);
});
