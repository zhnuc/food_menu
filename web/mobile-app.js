/* Mobile interaction prototype. Real link parsing reuses RecipeStream/RecipeData. */
(() => {
  const C=KitchenCore, A=AccountClient, $=id=>document.getElementById(id), KEY='together-mobile-prototype-v1';
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>`<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const fmt=value=>Number(Number(value).toFixed(2)).toLocaleString('zh-CN');
  const displayUnit=value=>({g:'克',kg:'千克',ml:'毫升',颗:'个',枚:'个'})[String(value || '').trim().toLowerCase()] || String(value || '').trim();
  const oneRecipe=card=>({...card,servings:1,...(Number.isFinite(card.targetServings)?{targetServings:card.targetServings/card.servings}:{})});
  const foodImage=(name,iconId)=>`<img class="ingredient-image" src="${IngredientIcons.url(name,'other',iconId)}" width="32" height="32" alt="" decoding="async">`;
  const fixedIcon=row=>IngredientIcons.valid(row?.iconId)?row.iconId:IngredientIcons.id(row?.name);
  const safeCover=value=>typeof value==='string' && (window.PrivateAssets?.valid(value) || value.length<=2000000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value))?value:'';
  const imageAttrs=url=>window.PrivateAssets?window.PrivateAssets.attributes(url):`src="${esc(url)}"`;
  const coverUrl=card=>safeCover(card.coverImage) || store.resolve(card).map(row=>safeAsset(row.asset)).find(Boolean) || `/assets/dishes/v1/256/${({'demo-pepper':'pepper-pork','demo-tomato':'tomato-egg','demo-broccoli':'garlic-broccoli'})[card.id] || 'default-dish'}.png`;
  const safeAsset=value=>/^\/media\/[a-f0-9]{24}\/(?:frame-\d+\.jpg|image-\d+\.(?:jpg|png|webp))$/.test(value || '') ? value : '';
  const safeLink=value=>/^https?:\/\//i.test(value || '') ? value : '';
  let state,store,viewAccountId=null,bootError='',search='',recipeSearch='',randomRows=[],randomLocked=[],randomCount=2,photoRecord=null,toastTimer,parseBusy=false,parseMessage='',parseResume=null,swipe=null,lastSwipe=0,recipeDraft=null,profileDraft=null,calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),calendarDay='';
  let sheetVersion=0,reviewTimer=null,activeReview=null,latestJob=null,localJob=null;
  const savingJobs=new Set();
  // Every form sheet opens with a fresh scene, so a reopened form starts empty like the old string sheets.
  let sceneSeq=0;const openScene=name=>name+'-'+(++sceneSeq);
  try {
    const saved=JSON.parse(localStorage.getItem(KEY) || 'null');
    const original=RecipeData.createStore(JSON.parse(localStorage.getItem('together-recipes') || '[]'));
    store=RecipeData.createStore(saved?.recipeData || original.snapshot(original.recipes));
    state=saved?.state?.version===1 ? {...saved.state,recipes:store.recipes} : C.seed();
    for(const card of original.recipes) if(!state.recipes.some(row=>row.id===card.id)) state.recipes.push(store.normalize({...card,evidence:original.resolve(card)}));
    state.stocks=state.stocks.map(stock=>({...stock,iconId:fixedIcon(stock)}));
    state.recipes=state.recipes.map(card=>{
      if(card.servings!==1 && state.meal.status==='draft')for(const selection of state.meal.selections)if(selection.recipeId===card.id)selection.servings/=card.servings;
      return store.normalize(oneRecipe({...card,ingredients:card.ingredients.map(row=>({...row,iconId:fixedIcon(row)}))}));
    });
  } catch(error) {state=C.seed();store=RecipeData.createStore();bootError='本机记录读取失败，本次先显示演示数据。原记录未删除。';}

  function snapshot() {const {recipes,...data}=state;return {state:data,recipeData:store.snapshot(recipes)};}
  function persist() {
    // Family photos and recipes stay in the database, avoiding browser-storage limits.
    const data=A.user?{state:{role:state.role,page:state.page,spaceIndex:state.spaceIndex}}:snapshot();
    localStorage.setItem(A.user?'together-account-cache-'+A.user.id:KEY,JSON.stringify(data));
  }
  function transact(action,shared=true) {
    if(A.user && shared)throw Error('家庭修改需要通过服务器操作接口');
    const before=C.clone(state);
    try {const result=action();persist();render();return result;}
    catch(error) {state=before;throw error;}
  }
  function mutate(kind,payload,local) {
    if(!A.user)return transact(local);
    return A.command(kind,payload,{role:state.role,mealId:state.meal.id});
  }
  function rememberReal(card) {
    if(A.user)return;
    try {
      const original=RecipeData.createStore(JSON.parse(localStorage.getItem('together-recipes') || '[]'));
      const normalized=original.normalize({...card,evidence:store.resolve(card)});
      const index=original.recipes.findIndex(row=>row.id===card.id);
      if(index<0) original.recipes.push(normalized);else original.recipes[index]=normalized;
      localStorage.setItem('together-recipes',JSON.stringify(original.snapshot(original.recipes)));
    } catch(error) {toast('当前页面已保存，旧菜谱备份写入失败，请及时导出备份。');}
  }
  function raiseToast() {
    const target=$('toast');
    if(target.hidePopover && target.matches(':popover-open'))target.hidePopover();
    // A popover outside a modal is still inert, even in the browser top layer.
    const parent=$('sheet').open?$('sheet'):document.body;if(target.parentNode!==parent)parent.append(target);
    if(target.showPopover)target.showPopover();
  }
  function hideToast() {const target=$('toast');if(target.hidePopover && target.matches(':popover-open'))target.hidePopover();target.hidden=true;}
  function toast(message,undoId,duration=3500) {
    clearTimeout(toastTimer);$('toast').hidden=false;
    $('toast').innerHTML=`<span>${esc(message)}</span>${undoId?`<button data-action="undo" data-id="${esc(undoId)}">撤销</button>`:A.pending?'<button data-action="retry-sync">重试同步</button>':''}`;
    raiseToast();toastTimer=setTimeout(hideToast,undoId?9000:duration);
  }
  function region(id,html){if(window.KonstaUI)window.KonstaUI.region(id,html);else $(id).innerHTML=html;}
  function stopReview(){clearTimeout(reviewTimer);reviewTimer=null;activeReview=null;delete $('sheet').dataset.jobId;}
  function sheet(title,body,jobId='') {
    const same=jobId && $('sheet').open && $('sheet').dataset.jobId===jobId,scroll=same?$('sheet').scrollTop:0;
    if(!same){sheetVersion++;stopReview();}
    $('sheet-title').textContent=title;if(window.KonstaUI)window.KonstaUI.sheet(body);else $('sheet-body').innerHTML=body;
    if(jobId)$('sheet').dataset.jobId=jobId;openSheet();$('sheet').scrollTop=scroll;
    if(!$('toast').hidden)raiseToast();
  }
  // An open sheet owns one history entry, so the Android back gesture (and the
  // native app's back button) closes the sheet instead of leaving the app.
  let sheetEntry=false,ownBack=false;
  if(history.state?.sheet)history.replaceState(null,''); // reloaded with a sheet open
  function openSheet() {
    if($('sheet').open)return;
    $('sheet').showModal();sheetEntry=true;
    if(!ownBack)history.pushState({sheet:true},'');
  }
  window.addEventListener('popstate',()=>{
    // Our own back() from closing a sheet; a sheet opened meanwhile gets its entry now.
    if(ownBack){ownBack=false;if(sheetEntry && $('sheet').open)history.pushState({sheet:true},'');return;}
    if(sheetEntry){sheetEntry=false;if($('sheet').open)close();}
  });
  function releaseSheetEntry() {
    if(!sheetEntry)return;sheetEntry=false;
    if(history.state?.sheet && !ownBack){ownBack=true;history.back();}
  }
  // Component sheets patch on refresh (job polling), keeping scroll and open details.
  function sheetView(title,name,props,scene,jobId='') {
    const same=jobId && $('sheet').open && $('sheet').dataset.jobId===jobId;
    if(!same){sheetVersion++;stopReview();}
    $('sheet-title').textContent=title;window.KonstaUI.view('sheet-body',name,props,scene);
    if(jobId)$('sheet').dataset.jobId=jobId;openSheet();if(!same)$('sheet').scrollTop=0;
    if(!$('toast').hidden)raiseToast();
  }
  // Notes and their actions share one component; each open gets a fresh scene.
  function noteSheet(title,note,actions=[]) {sheetView(title,'note',{vm:{note,actions}},openScene('note'));}
  function close() {sheetVersion++;stopReview();hideToast();$('sheet').close();releaseSheetEntry();}
  $('sheet').addEventListener('close',()=>{sheetVersion++;stopReview();hideToast();document.body.append($('toast'));releaseSheetEntry();});
  // The handle invites a downward drag: past 90px the sheet closes, otherwise it springs back.
  let sheetDrag=null;
  $('sheet').addEventListener('pointerdown',event=>{
    if(!event.target.closest('.sheet-handle,.sheet-header') || event.target.closest('button'))return;
    sheetDrag={y:event.clientY,id:event.pointerId,dy:0};$('sheet').classList.add('is-dragging');
    $('sheet').setPointerCapture?.(event.pointerId);
  });
  $('sheet').addEventListener('pointermove',event=>{
    if(!sheetDrag || event.pointerId!==sheetDrag.id)return;
    sheetDrag.dy=Math.max(0,event.clientY-sheetDrag.y);$('sheet').style.transform=sheetDrag.dy?`translateY(${sheetDrag.dy}px)`:'';
  });
  const endSheetDrag=event=>{
    if(!sheetDrag || event.pointerId!==sheetDrag.id)return;
    const {dy}=sheetDrag;sheetDrag=null;$('sheet').classList.remove('is-dragging');$('sheet').style.transform='';
    if(dy>90 && event.type==='pointerup')close();
  };
  $('sheet').addEventListener('pointerup',endSheetDrag);$('sheet').addEventListener('pointercancel',endSheetDrag);
  const button=(label,action,extra='',style='button-primary')=>`<button class="${style}" data-action="${action}" ${extra}>${label}</button>`;
  function location(stock) {const space=state.spaces.find(row=>row.id===stock.space);return space ? `${space.name} · ${space.zones[stock.zone] || '未分区'}` : '未分配位置';}
  function quantityLabel(need) {return `${need.required===null?'':fmt(need.required)+need.unit}${'+'.repeat(Math.min(3,need.unknown))}` || '+';}
  let shownPage='';
  function syncNote() {
    if(!A.user || !(A.offline || A.syncing || A.pending))return null;
    return A.offline?{text:'当前离线 · 正在查看本机留档。',action:'reconnect',label:'重新连接'}:A.syncing?{text:'正在保存到家庭…'}:{text:'上次修改尚未确认。',action:'retry-sync',label:'重试同步'};
  }
  function render() {
    if(state.role==='foodie' && state.page==='kitchen') state.page='recipes';
    if(window.KonstaUI)window.KonstaUI.roles(state.role);else document.querySelectorAll('[data-action="role"]').forEach(element=>element.setAttribute('aria-pressed',String(element.dataset.role===state.role)));
    const tabs=[...(state.role==='chef'?[['kitchen','厨房','kitchen']]:[]),['recipes',state.role==='chef'?'菜谱':'点菜',state.role==='chef'?'recipes':'order'],['meal','这一餐','meal'],['mine','我的','mine']];
    const navigation=tabs.map(([page,label,graphic])=>`<button data-action="nav" data-page="${page}" class="${state.page===page?'active':''}" ${state.page===page?'aria-current="page"':''}><img class="navigation-image" src="/assets/navigation/v1/128/${graphic}.png" width="32" height="32" alt=""><span>${label}</span>${page==='meal'&&state.meal.selections.length?`<b class="nav-count">${state.meal.selections.length}</b>`:''}</button>`).join('');
    if(window.KonstaUI)window.KonstaUI.navigation(navigation);else $('navigation').innerHTML=navigation;
    const components={kitchen:kitchenModel,recipes:recipesModel,meal:mealModel,mine:mineModel},legacy={};
    const page=(components[state.page] || legacy[state.page])?state.page:'kitchen',entering=page!==shownPage,sync=syncNote();shownPage=page;
    if(components[page]){window.KonstaUI.view('screen',page,components[page](),page,sync);return;}
    // String pages remount on every render; only animate when the page changes.
    const syncStatus=sync?`<p class="hint sync-status" role="status">${esc(sync.text)}${sync.action?` <button class="sync-action" data-action="${sync.action}">${sync.label}</button>`:''}</p>`:'';
    region('screen',`<div class="${entering?'page-enter':''}">${syncStatus}${legacy[page]()}</div>`);
  }
  const stapleLabels={full:'家里有',low:'快用完',out:'用完了',missing:'家里没记录'};
  // A full staple estimated low (from past bottles) reads as "可能快用完".
  const shownStatus=stock=>C.estimate(stock).low?'low':stock.status;
  const stockAmount=stock=>C.isStatus(stock)?(C.estimate(stock).low?'可能快用完':stapleLabels[stock.status]):fmt(C.available(state,stock))+stock.unit;
  // Food that is there: counted food with some left, or a staple not marked as used up.
  const inKitchen=stock=>C.isStatus(stock)?stock.status!=='out':C.available(state,stock)>0;
  function stockRow(stock) {
    return {id:stock.id,name:stock.name,icon:IngredientIcons.url(stock.name,'other',stock.iconId),amount:stockAmount(stock),status:C.isStatus(stock)?shownStatus(stock):'',location:location(stock),zero:!inKitchen(stock)};
  }
  function setSpace(index) {if(index!==state.spaceIndex && state.spaces[index])transact(()=>{state.spaceIndex=index;},false);}
  function kitchenModel() {
    const index=Math.max(0,Math.min(state.spaceIndex,state.spaces.length-1)),query=search.trim();state.spaceIndex=index;
    const spaces=state.spaces.map(space=>({id:space.id,name:space.name,type:space.type,layout:space.layout,zones:space.zones.map((name,zone)=>{
      const stocks=state.stocks.filter(row=>row.space===space.id&&row.zone===zone);
      return {index:zone,name,total:stocks.length,stocks:stocks.slice(0,3).map(stockRow)};
    })}));
    return {vm:{search,activeIndex:index,spaces,results:query?state.stocks.filter(row=>row.name.includes(query)).map(stockRow):null,unplaced:state.stocks.filter(row=>!row.space && (row.quantity>0 || C.isStatus(row))).map(stockRow)},onSpace:setSpace};
  }
  function jobNotice(job) {
    if(job.status==='succeeded')return {id:job.id,tone:'ready',title:'菜谱整理好了',detail:'点开核对一下，再收进菜谱'};
    if(job.status==='failed')return {id:job.id,tone:'failed',title:'这次生成没成功',detail:'点开看看原因，可以重新生成'};
    if(job.status==='cancelled')return {id:job.id,tone:'muted',title:'生成已取消',detail:'需要的话可以重新添加'};
    return {id:job.id,tone:'running',title:'菜谱正在生成',detail:'关掉页面也会继续，好了会在这里提醒'};
  }
  // One card's view model, shared by the recipe list and the ideas sheet.
  function recipeCardModel(card) {
    const cover=coverUrl(card);
    return {id:card.id,name:card.name,tag:card.id.startsWith('demo-')?card.tag || '演示菜谱':'我的收藏',summary:card.ingredients.slice(0,3).map(row=>row.name).join(' · '),cover,illustration:cover.startsWith('/assets/dishes/'),tone:['red','green','orange'].includes(card.tone)?card.tone:'green',picked:state.meal.selections.some(row=>row.recipeId===card.id)};
  }
  function recipesModel() {
    const locked=state.meal.status!=='draft',query=recipeSearch.trim(),count=state.meal.selections.length;
    const cards=state.recipes.filter(card=>!query || `${card.name} ${card.ingredients.map(row=>row.name).join(' ')}`.includes(query)).map(recipeCardModel);
    return {vm:{chef:state.role==='chef',locked,search:recipeSearch,count:state.recipes.length,cards,
      history:A.user?{dot:Boolean(latestJob)}:null,notice:latestJob?jobNotice(latestJob):null,
      parsing:parseBusy?parseMessage || '正在整理新菜谱…':'',
      meal:count || locked?{title:count?`已经选了 ${count} 道菜`:'这一餐正在进行',detail:locked?'本餐菜单与准备进度都在这里。':'选好后，去安排这一餐。'}:null}};
  }
  function openZoneStocks(spaceId,zone) {
    const space=state.spaces.find(row=>row.id===spaceId);
    if(!space || !Number.isInteger(zone) || zone<0 || zone>=space.zones.length)throw Error('找不到这个分区');
    const stocks=state.stocks.filter(row=>row.space===space.id&&row.zone===zone);
    sheetView(space.zones[zone],'zone-stocks',{vm:{spaceId:space.id,spaceName:space.name,zone,rows:stocks.map(stockRow)}},'zone-'+space.id+'-'+zone);
  }
  function mealModel() {
    const status=state.meal.status,draft=status==='draft',chef=state.role==='chef';
    const dishes=(draft?C.draftDishes(state):state.meal.dishes).map(dish=>{const cover=coverUrl(dish);return {id:dish.id,name:dish.name,cover,illustration:cover.startsWith('/assets/dishes/'),servings:fmt(dish.targetServings)};});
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
          gap:left===null?(have?'':'适量'):left>have?fmt(C.amount(left-have,need.unit).quantity)+need.unit:''};
      });
      // Shortfall against what the kitchen has on record; unrecorded food counts until it is added.
      const pantry=staples.map(need=>{
        const info=C.stapleInfo(state,need),amount=`${need.required===null?'适量':fmt(need.required)+need.unit} · ${need.recipes.join('、')}`;
        return {id:need.id,name:need.name,icon:icon(need),iconId:need.iconId || IngredientIcons.id(need.name),status:info.status,estimated:info.estimated,
          label:info.estimated?'可能快用完':info.counted?'家里有（记了数量）':stapleLabels[info.status],stockId:info.counted?.id || '',
          usage:info.estimated?`这瓶已做 ${info.uses} 顿，前几瓶平均 ${info.expected} 顿`:info.counted?`家里记了 ${fmt(C.available(state,info.counted))}${info.counted.unit} · ${amount}`:amount};
      });
      const shopping=[...pantry.filter(row=>row.status!=='full').map(row=>({name:row.name,detail:row.estimated?'估计快用完了':{low:'快用完了',out:'用完了',missing:'家里没记录'}[row.status],tone:row.status})),
        ...rows.filter(row=>row.gap).map(row=>({name:row.name,detail:row.gap,tone:'need'}))];
      const recent=state.operations.filter(op=>op.mealId===state.meal.id&&op.status==='active').at(-1);
      vm.prep={done:done.length,total:needs.length,percent:needs.length?done.length/needs.length*100:0,rows,staples:pantry,shopping,
        ready:counted.filter(need=>C.ready(state,need)).map(need=>({id:need.id,name:need.name,declared:need.declared,quantity:quantityLabel(need)})),undoId:chef?recent?.id || '':''};
    }
    if(status==='done')vm.record=state.records.find(row=>row.mealId===state.meal.id) || null;
    return {vm};
  }
  function shoppingText() {
    const prep=mealModel().vm.prep;if(!prep?.shopping.length)throw Error('这一餐暂时不用买东西');
    return '要买：'+prep.shopping.map(item=>`${item.name}（${item.detail}）`).join('、');
  }
  const dayKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  function mineModel() {
    const user=A.user,year=calendarMonth.getFullYear(),month=calendarMonth.getMonth(),prefix=dayKey(calendarMonth).slice(0,7);
    const records=state.records.filter(record=>dayKey(new Date(record.at)).startsWith(prefix));
    const counts=new Map();for(const record of records){const key=dayKey(new Date(record.at));counts.set(key,(counts.get(key)||0)+1);}
    const today=dayKey(new Date()),offset=(calendarMonth.getDay()+6)%7,total=new Date(year,month+1,0).getDate();
    const visible=calendarDay?records.filter(record=>dayKey(new Date(record.at))===calendarDay):records;
    const days=new Set(state.records.map(record=>dayKey(new Date(record.at)))).size;
    return {vm:{
      avatar:avatarModel(user),
      profile:{name:user?.nickname || '本机体验',place:user?A.household.name:'尚未登录 · 记录保存在本机',role:state.role==='chef'?'主厨':'美食家',editAction:user?'edit-profile':'account-login',editLabel:user?'编辑':'登录'},
      sync:user?(A.offline?'离线留档 · 家庭修改需联网':A.syncing?'正在保存到家庭…':'家庭记录已同步'):'',
      stats:{recipes:state.recipes.length,meals:state.records.length,days},
      calendar:{title:`${year} 年 ${month+1} 月`,count:records.length,heading:calendarDay?`${month+1} 月 ${Number(calendarDay.slice(-2))} 日`:'本月记录',selected:Boolean(calendarDay),
        leading:Array.from({length:offset},(_,i)=>i),
        days:Array.from({length:total},(_,i)=>{const date=dayKey(new Date(year,month,i+1)),count=counts.get(date)||0;return {date,day:i+1,label:`${month+1}月${i+1}日，${count}餐`,marked:count>0,today:date===today,pressed:calendarDay===date};}),
        records:visible.map(record=>{const at=new Date(record.at);return {id:record.id,day:at.getDate(),month:at.getMonth()+1,title:record.dishes[0]?.name || '一起吃饭',detail:`${record.dishes.length} 道菜 · ${record.photo?'留下了一张照片':'等一张照片，也可以只记下'}`,photo:record.photo || ''};}),
        emptyText:calendarDay?'这天还没有做饭记录。':'这个月还没有记录，做好一餐后就会留在这里。'}}};
  }
  function settings() {sheetView('设置','settings',{vm:{signedIn:Boolean(A.user),profileAction:A.user?'edit-profile':'account-login',profileLabel:A.user?'头像与昵称':'登录或注册账号'}},'settings');}
  // Avatar content for the Vue sheets: a safe image URL, alt text and the initial.
  function avatarModel(user) {return {image:safeCover(user?.avatar),alt:`${user?.nickname ?? ''}的头像`,initial:(user?.nickname || '食').slice(0,1)};}
  function authSheet(register=false) {
    if(!A.available){noteSheet('账号服务尚未连接','请在完整后端页面打开应用，或刷新后再试。');return;}
    sheetView(register?'开启我们的小厨房':'欢迎回来','auth',{vm:{register,form:register?'account-register':'account-login',note:register?'各自的账号，同一个厨房。注册后可以邀请家人一起使用。':'登录后继续查看你们的厨房和做饭记录。',switchAction:register?'account-login':'account-register',switchLabel:register?'已有账号，去登录':'还没有账号？创建一个'}},openScene(register?'register':'login'));
  }
  function editProfile() {
    if(!A.user)return authSheet();
    profileDraft={nickname:A.user.nickname,avatar:A.user.avatar,busy:false,scene:openScene('profile')};profileSheet();
  }
  // Same scene on every render: the avatar and file input patch in place and the typed nickname stays.
  function profileSheet() {sheetView('头像与昵称','profile',{vm:{avatar:avatarModel(profileDraft),nickname:profileDraft.nickname,login:A.user.login}},profileDraft.scene);}
  // A picked photo only lands while this profile is still the sheet on screen.
  function profileShown(draft) {return profileDraft===draft && $('sheet').open && Boolean($('sheet-body').querySelector('#account-avatar-file'));}
  async function accountSubmit(element,values) {
    const submit=element.querySelector('[type="submit"]');submit.disabled=true;
    try {
      const type=element.dataset.form;
      if(type==='account-register') {
        if(values.password!==values.confirmPassword)throw Error('两次密码不一致');
        const initial=values.importLocal?snapshot():(()=>{const guest=C.seed();guest.stocks=[];guest.recipes=[];guest.records=[];const {recipes,...data}=guest;return {state:data,recipeData:{version:2,recipes,evidence:{}}};})();
        await A.authenticate('register',{login:values.login,password:values.password,nickname:values.nickname,snapshot:initial});
      } else if(type==='account-login')await A.authenticate('login',{login:values.login,password:values.password});
      else if(type==='account-profile'){if(profileDraft.busy)throw Error('头像正在处理，请稍等');await A.profile({nickname:values.nickname,avatar:profileDraft.avatar});}
      else if(type==='account-join')await A.join(values.code);
      close();
    } catch(error){element.querySelector('.form-error').textContent=error.message;}
    finally{submit.disabled=false;}
  }
  function openRecipe(card,fromMeal=false) {
    const evidence=store.resolve(card);
    const cover=coverUrl(card),picked=state.meal.selections.some(row=>row.recipeId===card.id);
    sheetView(card.name,'recipe',{vm:{
      id:card.id,fromMeal,mealNote:`本餐 ${fmt(card.targetServings)} 份`,
      art:{tone:['red','green','orange'].includes(card.tone)?card.tone:'green',cover,illustration:cover.startsWith('/assets/dishes/')},
      ingredients:card.ingredients.map(row=>(row.name ?? '')+(row.quantity!==null&&!row.pending?' '+fmt(row.quantity)+displayUnit(row.unit):'')),
      steps:card.steps,demo:card.id.startsWith('demo-'),source:safeLink(card.source),
      evidence:evidence.map(row=>({title:row.locator || row.kind,text:row.text,image:safeAsset(row.asset)})),
      pick:!fromMeal && state.meal.status==='draft'?(picked?'从本餐移除':'我想吃这道'):''
    }},'recipe-'+card.id+(fromMeal?'-meal':''));
  }
  function form(body,type,extra='') {return `<form data-form="${type}" ${extra}>${body}<p class="form-error" role="alert"></p><button type="submit" class="button-primary">确认</button></form>`;}
  function field(label,name,value='',type='text',extra='') {return `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;}
  function selectField(label,name,choices,selected,extra='') {
    const id='select-'+C.uid(),current=choices.find(([value])=>String(value)===String(selected)) || choices[0];
    return `<div class="field select-field"><span class="field-label">${esc(label)}</span><div class="select-control"><select name="${name}" hidden aria-hidden="true" tabindex="-1" ${extra}>${choices.map(([value,text])=>`<option value="${esc(value)}" ${String(value)===String(current[0])?'selected':''}>${esc(text)}</option>`).join('')}</select><button type="button" class="select-trigger" role="combobox" aria-label="${esc(label)}" aria-expanded="false" aria-haspopup="listbox" aria-controls="${id}" data-action="select-toggle"><span class="select-value">${esc(current[1])}</span><span aria-hidden="true">⌄</span></button><div id="${id}" class="select-options" role="listbox" aria-label="${esc(label)}选项" hidden>${choices.map(([value,text])=>`<li class="select-entry"><button type="button" class="select-option" role="option" aria-selected="${String(value)===String(current[0])}" data-action="select-option" data-value="${esc(value)}"><span class="select-option-label">${esc(text)}</span><span class="select-option-check" aria-hidden="true">✓</span></button></li>`).join('')}</div></div></div>`;
  }
  function syncSelect(select) {
    const control=select.closest('.select-control');if(!control)return;
    control.querySelector('.select-value').textContent=select.selectedOptions[0]?.textContent || '';
    control.querySelectorAll('[role="option"]').forEach(option=>option.setAttribute('aria-selected',String(option.dataset.value===select.value)));
  }
  function closeSelects(except) {
    document.querySelectorAll('.select-options').forEach(options=>{if(options===except)return;options.hidden=true;options.closest('.select-control').querySelector('.select-trigger').setAttribute('aria-expanded','false');});
  }
  function locationChoices() {return [...state.spaces.flatMap(space=>space.zones.map((zone,i)=>[space.id+':'+i,space.name+' · '+zone])),['unplaced','暂不分配位置']];}
  // Unit choices; a unit outside the usual list stays selectable so a recipe's own unit is kept.
  function unitField(selected='克',name='unit',optional=false) {
    selected=displayUnit(selected);const values=['克','千克','个','袋','勺','毫升'];if(selected && !values.includes(selected))values.push(selected);
    return {label:'单位',name,choices:[...(optional?[['','未指定']]:[]),...values.map(value=>[value,value])],selected};
  }
  function units(selected='克',name='unit',optional=false) {const spec=unitField(selected,name,optional);return selectField(spec.label,spec.name,spec.choices,spec.selected);}
  function ingredientControl(row={},recipe=false) {
    const id=IngredientIcons.valid(row.iconId)?row.iconId:'category-other',controlId='ingredient-'+C.uid();
    return `<div class="ingredient-control"><label class="field-label" for="${controlId}">食材名称</label><div class="ingredient-name-control"><span class="selected-ingredient-icon" aria-hidden="true">${foodImage('',id)}</span><input id="${controlId}" data-ingredient-name name="${recipe?'ingredientName':'name'}" value="${esc(row.name || '')}" required maxlength="50" placeholder="选择食材，或自己填写"><input type="hidden" data-ingredient-icon name="${recipe?'ingredientIcon':'iconId'}" value="${id}"><button type="button" data-action="ingredient-toggle" aria-label="选择食材图标" aria-expanded="false" aria-controls="${controlId}-options">⌄</button></div><div class="ingredient-options" id="${controlId}-options" role="listbox" aria-label="食材图标" hidden>${IngredientIcons.items.map(item=>`<button type="button" role="option" aria-selected="${item.id===id}" data-action="ingredient-select" data-icon="${item.id}">${foodImage('',item.id)}<span>${esc(item.name)}</span></button>`).join('')}</div></div>`;
  }
  function zoneFields(layout,names=[]) {
    return `<div class="zone-name-grid ${layout}">${C.layoutZones(layout).map((position,i)=>`<label class="zone-name-cell"><span>${position}</span><input name="zone-${i}" value="${esc(names[i] || '')}" placeholder="${position}" aria-label="${position}分区名字" maxlength="30"></label>`).join('')}</div>`;
  }
  function openSpaceEditor(space) {
    const layout=space?.layout || 'four';
    sheet(space?'空间设置':'再添一个储物空间',form(field('空间名字','name',space?.name || '','text','required maxlength="30"')+(space?'':selectField('类型','type',[['fridge','冰箱'],['cupboard','橱柜']],'fridge'))+selectField('布局','layout',[['four','四格'],['two','上下两层'],['horizontal','左右两侧']],layout,'data-layout-select')+`<p class="field-label">给每个位置起个名字</p><div id="zone-name-editor">${zoneFields(layout,space?.zones)}</div>${space?'<p class="hint">减少分区时，多出的食材会移到最后一个分区。</p>':''}`,space?'layout':'add-space',space?`data-id="${esc(space.id)}"`:'')+(space?button('删除这个储物空间','delete-space',`data-id="${esc(space.id)}"`,'delete-space-button'):''));
  }
  function confirmDeleteSpace(id) {
    const space=state.spaces.find(row=>row.id===id);if(!space)throw Error('找不到这个储物空间');
    const count=state.stocks.filter(row=>row.space===id).length;
    noteSheet('删除这个储物空间？',`将删除「${space.name}」。${count?`里面的${count}项食材会移到“还没安顿的食材”，数量和本餐预留都会保留。`:'这个空间里没有食材。'}`,[{tone:'keep',label:'保留这个空间',action:'layout',id},{tone:'danger',label:'确认删除',action:'confirm-delete-space',id}]);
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
  function trackingMode(formElement,mode) {
    const row=formElement?.querySelector('#stock-quantity-row');if(!row)return;
    row.hidden=mode==='status';row.querySelector('[name="quantity"]').required=mode!=='status';
  }
  function openAddStock(spaceId,zone=0,stock) {
    const space=state.spaces.find(row=>row.id===spaceId) || state.spaces[state.spaceIndex];
    sheet('给厨房添一点',form(ingredientControl(stock)+selectField('记录方式','tracking',[['quantity','记数量'],['status','只记有没有（调料、常备）']],'quantity','data-tracking-select')+`<div class="field-row" id="stock-quantity-row">${field('增加多少','quantity','','number','min="0.01" step="any" required inputmode="decimal"')}${units(stock?.unit || '克')}</div>`+selectField('放在哪里','location',locationChoices(),!space || stock && !stock.space?'unplaced':space.id+':'+zone),'add-stock'));
  }
  function openPrepare(id,type) {
    const need=state.meal.needs.find(row=>row.id===id);if(!need) throw Error('找不到食材');
    if(type==='left' && need.required!==null && !C.totalAvailable(state,need)){toast(`家里还没记录${need.name}，往右滑补录一份`);return;}
    if(type==='left' && need.required===null){noteSheet('这项用量没有写明','可以标记已备好，系统不会猜数量扣库存。实际用了多少，也可以在厨房里手动记下。',[{tone:'primary',label:'已经备好',action:'declare',id}]);return;}
    const left=C.remaining(state,need),have=C.totalAvailable(state,need),right=type==='right',unit=need.unit ?? '';
    const preset=type==='left'?Math.min(left,have):left;
    sheetView(right?'补录这一份食材':'用家里已经记录的','prepare',{vm:{id,type,name:need.name,status:left===null?'本餐用量未明确':'本餐还差 '+fmt(left)+unit,hint:right?'家里已有但没录过，或刚买到，都可以在这里录入。多出的部分会留在厨房。':'厨房已记录 '+fmt(have)+unit+'可用。',unknown:Boolean(need.unknown),quantityLabel:right?'本次补录总量':'本餐使用量',preset:preset || '',unitField:right?unitField(need.unit || '克'):null,unitText:unit}},openScene('prepare'));
  }
  function editRecipe(card) {
    recipeDraft={card,coverImage:safeCover(card?.coverImage),coverBusy:false};
    sheet(card?'编辑这道菜':'手写一道喜欢的菜',form(`<div id="recipe-cover-preview">${coverEditor()}</div><input id="recipe-cover-file" type="file" accept="image/*" hidden>`+field('菜名','name',card?.name || '','text','required maxlength="100"')+`<div class="ingredient-section-heading"><h3>食材</h3><span>用量不确定可留空</span></div><div id="recipe-ingredient-rows">${(card?.ingredients || [{}]).map((row,i)=>ingredientRow(row,card?i:-1)).join('')}</div><button type="button" class="add-ingredient-button" data-action="ingredient-add">${icon('plus')}添加一种食材</button><div class="ingredient-section-heading"><h3>制作步骤</h3></div><div id="recipe-step-rows">${(card?.steps.length?card.steps:['']).map(stepRow).join('')}</div><button type="button" class="add-ingredient-button" data-action="step-add">${icon('plus')}添加一步</button>`,'recipe',card?`data-id="${esc(card.id)}"`:''));
  }
  function stepRow(text,index) {return `<section class="recipe-step-row"><div class="ingredient-row-heading"><label class="step-number" for="step-${index}">第 ${index+1} 步</label><button type="button" data-action="step-remove" aria-label="删除第${index+1}步">×</button></div><textarea id="step-${index}" name="recipeStep" rows="3" aria-label="第${index+1}步" placeholder="这一步要怎么做…">${esc(text)}</textarea></section>`;}
  function numberSteps() {$('recipe-step-rows').querySelectorAll('.recipe-step-row').forEach((row,i)=>{const label=row.querySelector('.step-number'),input=row.querySelector('textarea');label.textContent=`第 ${i+1} 步`;label.htmlFor=input.id='step-'+i;input.setAttribute('aria-label',`第${i+1}步`);row.querySelector('button').setAttribute('aria-label',`删除第${i+1}步`);});}
  function ingredientRow(row={},originalIndex=-1) {
    return `<section class="recipe-ingredient-row" data-original-index="${originalIndex}"><div class="ingredient-row-heading"><span>一种食材</span><button type="button" data-action="ingredient-remove" aria-label="删除这项食材">×</button></div>${ingredientControl(row,true)}<div class="field-row">${field('用量','ingredientQuantity',row.quantity??'','number','min="0" step="any" inputmode="decimal" placeholder="可留空"')}${units(row.unit || '','ingredientUnit',true)}</div></section>`;
  }
  function coverEditor() {
    const photo=recipeDraft.coverImage,src=photo || (recipeDraft.card?coverUrl({...recipeDraft.card,coverImage:null}):'/assets/dishes/v1/256/default-dish.png');
    return `<div class="recipe-cover-editor"><img class="${photo || !src.startsWith('/assets/dishes/')?'':'dish-illustration'}" ${imageAttrs(src)} alt="菜谱封面预览"><div><strong>成品菜封面</strong><p>${recipeDraft.coverBusy?'正在处理图片…':photo?'使用你上传的照片':'没有照片时显示成品菜插画或来源图片'}</p><button type="button" data-action="recipe-cover-upload">${icon('camera')}${photo?'更换照片':'上传照片'}</button>${photo?'<button type="button" class="cover-remove" data-action="recipe-cover-remove">移除照片</button>':''}</div></div>`;
  }
  async function uploadRecipeCover(file,formElement) {
    const draft=recipeDraft;if(!file || !draft)return;let url;
    draft.coverBusy=true;
    const refresh=()=>{if(recipeDraft===draft && formElement.isConnected){$('recipe-cover-preview').innerHTML=coverEditor();formElement.querySelector('[type="submit"]').disabled=draft.coverBusy;}};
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
    if(!reroll) {randomLocked=[];randomRows=C.sample(state.recipes,randomCount);}
    sheetView('把选择交给一点运气','random',{vm:{count:String(randomCount),countChoices:[1,2,3,4,5,6].map(count=>[String(count),count+' 道']),short:randomCount>state.recipes.length,rows:randomRows.map(card=>({id:card.id,name:card.name,cover:coverUrl(card),locked:randomLocked.includes(card.id)}))}},'random');
  }
  function ideas() {
    const names=new Set(state.stocks.filter(inKitchen).map(stock=>C.foodName(stock.name)));
    const candidates=state.recipes.map(card=>({card,matched:card.ingredients.filter(row=>names.has(C.foodName(row.name))).length})).filter(row=>row.matched>0).sort((a,b)=>b.matched-a.matched).slice(0,4);
    sheetView('家里的食材，可以想一餐','ideas',{vm:{locked:state.meal.status!=='draft',candidates:candidates.map(({card,matched})=>({matched,card:recipeCardModel(card)}))}},'ideas');
  }
  function family() {
    if(!A.user)return authSheet();
    sheetView('我们在同一个家庭','family',{vm:{household:A.household.name,count:A.members.length,invite:A.household.invite,members:A.members.map(member=>({id:member.id,label:(member.nickname ?? '')+(member.id===A.user.id?' · 我':''),avatar:avatarModel(member)}))}},'family');
  }
  function showRecord(record) {sheetView('这一餐，值得留念','record',{vm:{id:record.id,when:`${new Date(record.at).toLocaleString('zh-CN')} · ${record.dishes.length} 道菜`,dishes:record.dishes.map(dish=>dish.name),photo:record.photo || '',unrecorded:record.unrecorded.length>0}},'record-'+record.id);}
  async function makeMenuCard(dishes,record) {
    let photo=null;
    if(record?.photo) {photo=new Image();photo.src=window.PrivateAssets?.valid(record.photo)?await PrivateAssets.load(record.photo):record.photo;if(!photo.src)throw Error('照片尚未下载，请联网打开后再试');await photo.decode();}
    const offset=photo?405:0;
    const canvas=document.createElement('canvas');canvas.width=750;canvas.height=390+dishes.length*86+offset;const ctx=canvas.getContext('2d');
    ctx.fillStyle='#f8f6ef';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.strokeStyle='#bac7ad';ctx.lineWidth=2;ctx.strokeRect(25,25,700,canvas.height-50);
    ctx.fillStyle='#365b46';ctx.font='34px serif';ctx.fillText('一起吃饭',65,100);ctx.font='58px serif';ctx.fillText(record?'这一餐的烟火':'今天这一餐',65,190);
    ctx.font='19px sans-serif';ctx.fillStyle='#8d9581';ctx.fillText(record?new Date(record.at).toLocaleDateString('zh-CN'):new Date().toLocaleDateString('zh-CN'),65,240);
    if(photo){const scale=Math.min(620/photo.naturalWidth,350/photo.naturalHeight),width=photo.naturalWidth*scale,height=photo.naturalHeight*scale;ctx.drawImage(photo,65+(620-width)/2,275+(350-height)/2,width,height);}
    dishes.forEach((dish,index)=>{const y=315+offset+index*86;ctx.fillStyle='#c86d45';ctx.font='20px serif';ctx.fillText(String(index+1).padStart(2,'0'),65,y);ctx.fillStyle='#273e34';ctx.font='31px serif';ctx.fillText(dish.name,112,y,550);ctx.strokeStyle='#e1e4d6';ctx.beginPath();ctx.moveTo(65,y+29);ctx.lineTo(685,y+29);ctx.stroke();});
    ctx.font='20px serif';ctx.fillStyle='#89967e';ctx.fillText('好好吃饭，也好好在一起。',65,canvas.height-65);return canvas.toDataURL('image/png');
  }
  let shareImage='';
  function shareMenu(record) {
    const dishes=record?.dishes || (state.meal.status==='draft'?C.draftDishes(state):state.meal.dishes);if(!dishes.length) throw Error('先选好这一餐的菜');
    makeMenuCard(dishes,record).then(image=>{shareImage=image;sheetView(record?'分享这一餐':'分享本餐菜单','share',{vm:{note:`${record?.photo?'成品照片、':''}菜单与日期，保存后可以发给喜欢的人。`,image}},record?'share-'+record.id:'share-menu');}).catch(error=>toast('分享卡生成失败，请重试或更换照片。'));
  }
  function importSheet() {if(A.available && !A.user)return authSheet();sheetView('把链接变成一道菜','import',{},openScene('import'));}
  function generationSheet(kind) {
    if(!A.user)return authSheet();
    if(A.offline)throw Error('生成菜谱需要联网');
    const title=kind==='image'?'识别菜谱图片':kind==='ingredients'?'用家里的食材想一道菜':'说说你想做什么';
    sheetView(title,'generation',{vm:{kind,note:kind==='image'?'识别图片中的食材和做法文字，完成后在这里核对并收藏。':'生成建议后，在这里核对食材和做法，再确认收藏。',ingredients:kind==='ingredients'?state.stocks.filter(inKitchen).map(row=>row.name).join('、'):'',promptLabel:kind==='text'?'想做什么':'补充要求（可选）',promptRequired:kind==='text'}},openScene('generate'));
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
    const {cards,evidence}=jobOutput(job),busy=['queued','running'].includes(job.status),saved=cards.length && cards.every(card=>state.recipes.some(row=>row.id===card.id));
    const progress=(job.events || []).filter(row=>row.type==='progress' && row.message).at(-1)?.message || jobStatus(job.status);
    latestJob=saved?null:{id:job.id,status:job.status};
    const local=job.id===localJob?.id,actions=[];
    if(cards.length && !busy && !saved)actions.push({action:'job-save',label:`确认收藏 · ${cards.length}道菜`,style:'primary'});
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
        return {key:card.id || 'card-'+index,name:card.name,cover,illustration:cover.startsWith('/assets/'),steps:card.steps || [],
          ingredients:(card.ingredients || []).map(row=>row.name+(row.quantity==null?'':` ${fmt(row.quantity)}${displayUnit(row.unit)}`))};
      })};
    sheetView(busy?'正在整理菜谱':cards.length?'确认菜谱':'添加菜谱','job-review',{vm},job.id,job.id);
    render();
  }
  function watchJob(job) {
    const review={id:job.id,job,account:A.user?.id,family:A.household?.id,signature:JSON.stringify(job)};activeReview=review;
    if(job.id===localJob?.id || !['queued','running'].includes(job.status))return;
    const poll=async()=>{
      if(activeReview!==review || !$('sheet').open)return;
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
    if(sheetVersion===version && $('sheet').open){presentJob(job);watchJob(job);}
  }
  async function saveJob(id) {
    if(savingJobs.has(id))return;savingJobs.add(id);
    const account=A.user?.id,family=A.household?.id;
    const submit=$('sheet-body').querySelector('[data-action="job-save"]');if(submit)submit.disabled=true;
    try {
    const job=id===localJob?.id?localJob:await JobsClient.get(id),{evidence:source,cards}=jobOutput(job);
    if(['queued','running'].includes(job.status))throw Error('菜谱还在整理，请完成后确认收藏');
    let count=0;
    for(const raw of cards) {
      if(A.user?.id!==account || A.household?.id!==family)throw Error('账号或家庭已切换，请重新打开任务');
      if(state.recipes.some(row=>row.id===raw.id))continue;
      store.register(source);const card=oneRecipe(store.normalize(raw));
      await mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>state.recipes.unshift(card));count++;
      rememberReal(card);
    }
    latestJob=null;close();transact(()=>{state.page='recipes';},false);
    } finally {savingJobs.delete(id);if(submit)submit.disabled=false;}
  }
  async function parseRecipes(body) {
    if(parseBusy) return;
    const account=A.user?.id,family=A.household?.id,version=sheetVersion;
    parseBusy=true;
    try {
      if(A.user){await beginJob('link',body,version);return;}
      const job={id:'local-'+C.uid(),kind:'link',status:'running',result:{},events:[]};localJob=job;presentJob(job);watchJob(job);
      const consume=async event=>{
        if(A.user?.id!==account || A.household?.id!==family)throw Error('账号或家庭已切换，任务仍保留在原家庭');
        job.events.push(event);
        if(event.type==='done'){job.status='succeeded';job.result.warnings=event.warnings || [];}
        latestJob={id:job.id,status:job.status};
        if(activeReview?.id===job.id && $('sheet').open)presentJob(job);else render();
      };
      try{await RecipeStream.generate(body,consume);}catch(error){job.status='failed';job.error=error.message;if(activeReview?.id===job.id && A.user?.id===account)presentJob(job);}
    } finally {parseBusy=false;const submit=$('sheet-body').querySelector('[data-form="parse"] .button-primary');if(submit)submit.disabled=false;render();}
  }
  document.addEventListener('click',async event=>{
    if(!event.target.closest('.select-control'))closeSelects();
    if(!event.target.closest('.ingredient-control'))document.querySelectorAll('.ingredient-options').forEach(row=>{row.hidden=true;row.closest('.ingredient-control').querySelector('[data-action="ingredient-toggle"]').setAttribute('aria-expanded','false');});
    const target=event.target.closest('[data-action]');if(!target || target.disabled || Date.now()-lastSwipe<250) return;
    const d=target.dataset;
    if(!A.ready){toast('正在检查登录状态，请稍等');return;}
    if(A.syncing && !['nav','role','space','close','recipe','stock','zone-stocks','settings','family','copy-invite'].includes(d.action)){toast('正在保存到家庭，请稍等');return;}
    if(state.meal.status!=='draft' && ['pick','random'].includes(d.action)) {
      toast('本餐菜单已固定，暂无法点菜',null,2400);return;
    }
    try {
      let pending;
      switch(d.action) {
        case 'close':close();break;
        case 'jobs':await showJobs();break;
        case 'job-detail':await showJob(d.id);break;
        case 'job-save':await saveJob(d.id);break;
        case 'job-retry':await JobsClient.action(d.id,'retry');await showJob(d.id);break;
        case 'job-cancel':await JobsClient.action(d.id,'cancel');await showJob(d.id);break;
        case 'generate-image':generationSheet('image');break;
        case 'generate-text':generationSheet('text');break;
        case 'generate-ingredients':generationSheet('ingredients');break;
        case 'nav':transact(()=>{state.page=d.page;},false);window.scrollTo({top:0,behavior:'instant'});break;
        case 'role':transact(()=>{state.role=d.role;if(state.page==='kitchen'&&d.role==='foodie')state.page='recipes';},false);break;
        case 'space':transact(()=>{state.spaceIndex=Number(d.index);},false);break;
        case 'account-login':authSheet();break;
        case 'retry-sync':await A.retryPending();break;
        case 'account-register':authSheet(true);break;
        case 'edit-profile':editProfile();break;
        case 'avatar-upload':$('account-avatar-file').click();break;
        case 'avatar-remove':profileDraft.avatar='';profileSheet();break;
        case 'account-logout':noteSheet('退出当前账号？','家庭记录会保留，重新登录后可以继续使用。',[{tone:'keep',label:'继续使用',action:'settings'},{tone:'danger',label:'确认退出',action:'confirm-logout'}]);break;
        case 'confirm-logout':void (A.offline && window.NativeBridge?.native()?A.disconnectLocal():A.logout()).then(()=>authSheet()).catch(error=>toast(error.message));break;
        case 'copy-invite':void navigator.clipboard.writeText(A.household.invite).then(()=>toast('邀请码已复制')).catch(()=>toast('邀请码：'+A.household.invite));break;
        case 'stock':openStock(state.stocks.find(row=>row.id===d.id),d.originSpace?{space:d.originSpace,zone:Number(d.originZone)}:null);break;
        case 'zone-stocks':openZoneStocks(d.space,Number(d.zone));break;
        case 'add-stock':openAddStock(d.space,Number(d.zone || 0));break;
        case 'stock-add':{const stock=state.stocks.find(row=>row.id===d.id);openAddStock(stock.space,stock.zone,stock);break;}
        case 'stock-status':{const input={stockId:d.id,status:d.status};pending=mutate('stock.status',input,()=>C.setStapleStatus(state,input));if(pending?.then)await pending;const stock=state.stocks.find(row=>row.id===d.id);if(stock && $('sheet').open)openStock(stock);break;}
        case 'staple-status':{const input=d.stockId?{stockId:d.stockId,status:d.status}:{name:d.name,...(d.icon?{iconId:d.icon}:{}),status:d.status};pending=mutate('stock.status',input,()=>C.setStapleStatus(state,input));if(pending?.then)await pending;break;}
        case 'stock-reduce':{const stock=state.stocks.find(row=>row.id===d.id);sheetView('记下日常用掉的','reduce',{vm:{id:stock.id,name:stock.name,available:fmt(C.available(state,stock)),unit:stock.unit}},openScene('reduce'));break;}
        case 'move-stock':{const stock=state.stocks.find(row=>row.id===d.id);sheetView('移动'+stock.name,'move',{vm:{id:stock.id,note:'现在放在：'+location(stock),location:{label:'储物位置',name:'location',choices:locationChoices(),selected:stock.space?stock.space+':'+stock.zone:'unplaced'}}},openScene('move'));break;}
        case 'add-space':openSpaceEditor();break;
        case 'layout':openSpaceEditor(d.id?state.spaces.find(row=>row.id===d.id):state.spaces[state.spaceIndex]);break;
        case 'delete-space':confirmDeleteSpace(d.id);break;
        case 'confirm-delete-space':pending=mutate('space.delete',{spaceId:d.id},()=>C.deleteSpace(state,d.id));if(pending?.then)await pending;close();break;
        case 'select-toggle':{event.preventDefault();const control=target.closest('.select-control'),options=control.querySelector('.select-options'),opening=options.hidden;closeSelects();options.hidden=!opening;target.setAttribute('aria-expanded',String(opening));if(opening)options.querySelector('[aria-selected="true"]').focus();break;}
        case 'select-option':{event.preventDefault();const control=target.closest('.select-control'),select=control.querySelector('select'),trigger=control.querySelector('.select-trigger');select.value=d.value;closeSelects();syncSelect(select);trigger.focus();select.dispatchEvent(new Event('change',{bubbles:true}));break;}
        case 'ingredient-toggle':{const control=target.closest('.ingredient-control'),options=control.querySelector('.ingredient-options'),opening=options.hidden;document.querySelectorAll('.ingredient-options').forEach(row=>{row.hidden=true;row.closest('.ingredient-control').querySelector('[data-action="ingredient-toggle"]').setAttribute('aria-expanded','false');});options.hidden=!opening;target.setAttribute('aria-expanded',String(opening));if(opening){const initial=control.querySelector('[data-ingredient-icon]').value==='category-other';options.querySelector(initial?'[role="option"]':'[aria-selected="true"]').focus();}break;}
        case 'ingredient-select':{const item=IngredientIcons.items.find(row=>row.id===d.icon);if(!item)break;const control=target.closest('.ingredient-control');control.querySelector('[data-ingredient-icon]').value=item.id;control.querySelector('[data-ingredient-name]').value=item.name;control.querySelector('.selected-ingredient-icon').innerHTML=foodImage('',item.id);control.querySelectorAll('[role="option"]').forEach(row=>row.setAttribute('aria-selected',String(row===target)));control.querySelector('.ingredient-options').hidden=true;control.querySelector('[data-action="ingredient-toggle"]').setAttribute('aria-expanded','false');control.querySelector('[data-ingredient-name]').focus();
          const tracking=target.closest('[data-form="add-stock"]')?.querySelector('[data-tracking-select]');
          if(tracking){tracking.value=C.stapleName(item.name)?'status':'quantity';syncSelect(tracking);trackingMode(tracking.closest('form'),tracking.value);}
          break;}
        case 'ingredient-add':$('recipe-ingredient-rows').insertAdjacentHTML('beforeend',ingredientRow());$('recipe-ingredient-rows').lastElementChild.querySelector('[data-ingredient-name]').focus();break;
        case 'ingredient-remove':target.closest('.recipe-ingredient-row').remove();break;
        case 'step-add':$('recipe-step-rows').insertAdjacentHTML('beforeend',stepRow('',$('recipe-step-rows').children.length));$('recipe-step-rows').lastElementChild.querySelector('textarea').focus();break;
        case 'step-remove':{const rows=$('recipe-step-rows');if(rows.children.length===1){rows.querySelector('textarea').value='';rows.querySelector('textarea').focus();}else{target.closest('.recipe-step-row').remove();numberSteps();}break;}
        case 'recipe-cover-upload':$('recipe-cover-file').click();break;
        case 'recipe-cover-remove':recipeDraft.coverImage='';$('recipe-cover-preview').innerHTML=coverEditor();break;
        case 'recipe':openRecipe(state.recipes.find(row=>row.id===d.id));break;
        case 'meal-recipe':openRecipe(state.meal.dishes.find(row=>row.id===d.id),true);break;
        case 'pick':pending=mutate('meal.pick',{recipeId:d.id,selected:!state.meal.selections.some(row=>row.recipeId===d.id)},()=>C.toggleDish(state,d.id));if(pending?.then)await pending;if($('sheet').open)close();break;
        case 'servings':{const row=state.meal.selections.find(row=>row.recipeId===d.id),servings=Math.max(0.5,row.servings+Number(d.delta));pending=mutate('meal.servings',{recipeId:d.id,servings},()=>C.setServings(state,d.id,servings));if(pending?.then)await pending;break;}
        case 'lock':pending=mutate('meal.lock',{},()=>C.lock(state));if(pending?.then)await pending;break;
        case 'prepare':openPrepare(d.id,d.type);break;
        case 'declare':pending=mutate('meal.declare',{needId:d.id},()=>C.declare(state,d.id));if(pending?.then)await pending;close();break;
        case 'undo':pending=mutate('meal.undo',{operationId:d.id},()=>C.undo(state,d.id));if(pending?.then)await pending;break;
        case 'begin':pending=mutate('meal.begin',{},()=>C.begin(state));if(pending?.then)await pending;break;
        case 'finish':pending=mutate('meal.finish',{},()=>C.finish(state));if(pending?.then)await pending;break;
        case 'new-meal':pending=mutate('meal.new',{},()=>C.newMeal(state));if(pending?.then)await pending;break;
        case 'cancel-meal':noteSheet('这餐先不做了？','留给这餐的食材会恢复可用，已经补录的食材仍留在厨房。',[{tone:'warm',label:'确认取消这一餐',action:'confirm-cancel'}]);break;
        case 'confirm-cancel':pending=mutate('meal.cancel',{},()=>C.cancel(state));if(pending?.then)await pending;close();break;
        case 'random':randomSheet();break;
        case 'random-lock':randomLocked=randomLocked.includes(d.id)?randomLocked.filter(id=>id!==d.id):[...randomLocked,d.id];randomSheet(true);break;
        case 'reroll':randomRows=C.sample(state.recipes,randomCount,randomLocked);randomSheet(true);break;
        case 'random-add':{const ids=randomRows.map(card=>card.id);pending=mutate('meal.select',{recipeIds:ids},()=>{for(const card of randomRows)if(!state.meal.selections.some(row=>row.recipeId===card.id))C.toggleDish(state,card.id);});if(pending?.then)await pending;transact(()=>{state.page='meal';},false);close();break;}
        case 'ideas':ideas();break;
        case 'add-recipe':sheetView('收藏一个新味道','recipe-entry',{},openScene('recipe-entry'));break;
        case 'future':noteSheet(d.feature,'这个生成入口将在后续迭代接入。这轮先体验厨房、点菜、准备食材和记录一餐。',[{tone:'keep',label:'先手写一道菜',action:'manual'}]);break;
        case 'import':if(window.STATIC_PREVIEW)noteSheet('手机流程预览','这个入口先体验厨房、点菜和准备一餐。分享链接识别请在电脑页面使用；你也可以先手写一道菜，继续体验。',[{tone:'keep',label:'自己写一道菜',action:'manual'}]);else importSheet();break;
        case 'manual':editRecipe();break;
        case 'reconnect':await A.refresh();break;
        case 'edit-recipe':editRecipe(state.recipes.find(row=>row.id===d.id));break;
        case 'family':family();break;
        case 'join-family':if(!A.user){authSheet();break;}sheetView('加入他们的小厨房','join',{},openScene('join'));break;
        case 'settings':settings();break;
        case 'calendar-month':calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+Number(d.delta),1);calendarDay='';render();break;
        case 'calendar-day':calendarDay=calendarDay===d.date?'':d.date;render();break;
        case 'calendar-clear':calendarDay='';render();break;
        case 'record':showRecord(state.records.find(row=>row.id===d.id));break;
        case 'photo':photoRecord=d.id;$('photo-file').click();break;
        case 'share-record':shareMenu(state.records.find(row=>row.id===d.id));break;
        case 'share-menu':shareMenu();break;
        case 'copy-shopping':{const text=shoppingText();void navigator.clipboard.writeText(text).then(()=>toast('要买的清单已复制，可以发给对方')).catch(()=>toast(text,null,8000));break;}
        case 'download-share':{const a=document.createElement('a');a.href=shareImage;a.download='一起吃饭-菜单.png';a.click();break;}
        case 'export':{const blob=new Blob([JSON.stringify(store.snapshot(state.recipes.filter(card=>!card.id.startsWith('demo-'))),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='一起吃饭-食谱备份.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}
      }
    } catch(error) {toast(error.message);}
  });
  document.addEventListener('submit',async event=>{
    const element=event.target.closest('[data-form]');if(!element) return;event.preventDefault();
    const values=Object.fromEntries(new FormData(element)),type=element.dataset.form;
    if(type.startsWith('account-')){await accountSubmit(element,values);return;}
    if(!A.ready || A.syncing){element.querySelector('.form-error').textContent='正在同步，请稍后再保存';return;}
    try {
      let pending;
      if(type==='generate') {
        const submit=element.querySelector('.button-primary'),version=sheetVersion;submit.disabled=true;
        try{const input={prompt:values.prompt || ''};if(element.dataset.kind==='image')input.image=await JobsClient.upload(values.image);if(element.dataset.kind==='ingredients')input.ingredients=values.ingredients;await beginJob(element.dataset.kind,input,version);}finally{submit.disabled=false;}
        return;
      }
      if(type==='parse') {element.querySelector('.button-primary').disabled=true;await parseRecipes(values);return;}
      if(type==='join') {toast('这是邀请流程预览，真实账号与入组下一轮接入。');return;}
      if(type==='prepare') {let op=mutate('meal.prepare',{needId:element.dataset.id,direction:element.dataset.type,quantity:values.quantity,unit:values.unit},()=>C.prepare(state,element.dataset.id,element.dataset.type,values.quantity,values.unit));if(op?.then)op=await op;close();return;}
      if(type==='add-stock' && values.tracking==='status') {const [space,zone]=values.location.split(':'),input={name:values.name.trim(),iconId:values.iconId,status:'full',space:space==='unplaced'?null:space,zone:Number(zone || 0)};pending=mutate('stock.status',input,()=>C.setStapleStatus(state,input));if(pending?.then)await pending;}
      else if(type==='add-stock') {const [space,zone]=values.location.split(':'),{tracking,...rest}=values,input={...rest,space:space==='unplaced'?null:space,zone:Number(zone || 0)};pending=mutate('stock.add',input,()=>C.addStock(state,input));if(pending?.then)await pending;}
      if(type==='reduce-stock') {pending=mutate('stock.reduce',{stockId:element.dataset.id,quantity:values.quantity},()=>C.reduceStock(state,element.dataset.id,values.quantity));if(pending?.then)await pending;}
      if(type==='move-stock') {const [space,zone]=values.location.split(':'),input={stockId:element.dataset.id,space:space==='unplaced'?null:space,zone:Number(zone || 0)};pending=mutate('stock.move',input,()=>C.moveStock(state,input.stockId,input.space,input.zone));if(pending?.then)await pending;}
      if(type==='add-space') {const zones=C.layoutZones(values.layout).map((label,i)=>values[`zone-${i}`]?.trim() || label);pending=mutate('space.create',{name:values.name,type:values.type,layout:values.layout,zones},()=>{if(state.role!=='chef')throw Error('请切换到主厨来操作');const name=values.name.trim();if(!name)throw Error('请填写空间名字');state.spaces.push({id:C.uid(),name,type:values.type,layout:values.layout,zones});});if(pending?.then)await pending;transact(()=>{state.spaceIndex=state.spaces.length-1;},false);}
      if(type==='layout') {const zones=C.layoutZones(values.layout).map((label,i)=>values[`zone-${i}`]?.trim() || label);pending=mutate('space.update',{spaceId:element.dataset.id,name:values.name,layout:values.layout,zones},()=>C.updateSpace(state,element.dataset.id,values.name,values.layout,zones));if(pending?.then)await pending;}
      if(type==='recipe') {
        const original=state.recipes.find(row=>row.id===element.dataset.id);
        if(recipeDraft?.coverBusy)throw Error('图片正在处理，请稍等');
        const ingredients=[...element.querySelectorAll('.recipe-ingredient-row')].map(row=>{const name=row.querySelector('[data-ingredient-name]').value.trim(),q=row.querySelector('[name="ingredientQuantity"]').value.trim(),unit=row.querySelector('[name="ingredientUnit"]').value,iconId=row.querySelector('[data-ingredient-icon]').value;const quantity=q===''?null:Number(q);if(!name || quantity!==null&&(!Number.isFinite(quantity)||quantity<0))throw Error('请填写食材名字和有效用量，不确定时用量可留空');const old=original?.ingredients[Number(row.dataset.originalIndex)],same=old?.name===name&&old?.quantity===quantity&&displayUnit(old?.unit)===unit;return {...(same?old:{}),name,iconId,quantity:unit?quantity:null,unit,pending:quantity===null||!unit,evidence:same?old.evidence || '用户填写':'用户填写'};});
        if(!ingredients.length)throw Error('至少添加一种食材');
        const steps=[...element.querySelectorAll('[name="recipeStep"]')].map(input=>input.value.trim()).filter(Boolean);
        const card=store.normalize({...original,id:original?.id || C.uid(),name:values.name.trim(),servings:1,ingredients,coverImage:recipeDraft?.coverImage || null,steps,evidenceIds:original?.evidenceIds || [],source:original?.source || '',reviewMode:'用户手动记录'});
        if(!card.name || !card.steps.length)throw Error('请填写菜名和制作步骤');
        pending=mutate('recipe.upsert',{recipe:card,evidence:Object.fromEntries(store.resolve(card).map(row=>[row.id,row]))},()=>{const index=state.recipes.findIndex(row=>row.id===card.id);if(index<0)state.recipes.unshift(card);else state.recipes[index]=card;});if(pending?.then)await pending;if(!card.id.startsWith('demo-'))rememberReal(card);
      }
      close();
    } catch(error) {element.querySelector('.form-error').textContent=error.message;}
  });
  document.addEventListener('input',event=>{
    // Component pages patch in place, so the field keeps focus and IME state.
    if(event.target.id==='stock-search'){search=event.target.value;render();}
    if(event.target.id==='recipe-search'){recipeSearch=event.target.value;render();}
  });
  document.addEventListener('change',async event=>{
    if(event.target.id==='account-avatar-file') {
      const file=event.target.files[0];if(!file)return;let url;const draft=profileDraft;draft.busy=true;
      try {
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10000000)throw Error('请选择10MB以内的图片');
        url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();
        const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d'),size=Math.min(image.width,image.height);
        ctx.fillStyle='#e8f0e3';ctx.fillRect(0,0,256,256);ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,256,256);draft.avatar=canvas.toDataURL('image/jpeg',.85);
        if(profileShown(draft))profileSheet();
      }catch(error){toast(error.message || '头像读取失败，请换一张图片');}finally{draft.busy=false;if(url)URL.revokeObjectURL(url);event.target.value='';}return;
    }
    if(event.target.matches('.select-control select'))syncSelect(event.target);
    if(event.target.id==='recipe-cover-file') {await uploadRecipeCover(event.target.files[0],event.target.closest('form'));event.target.value='';return;}
    if(event.target.matches('[data-tracking-select]'))trackingMode(event.target.closest('form'),event.target.value);
    if(event.target.matches('[data-layout-select]')) {const parent=event.target.closest('form'),names=parent._zoneNames || [];parent.querySelectorAll('[name^="zone-"]').forEach(input=>{names[Number(input.name.slice(5))]=input.value;});parent._zoneNames=names;$('zone-name-editor').innerHTML=zoneFields(event.target.value,names);}
    if(event.target.id==='random-count') {const count=Number(event.target.value);try{randomRows=C.sample(state.recipes,count,randomLocked);randomCount=count;randomSheet(true);}catch(error){event.target.value=randomCount;syncSelect(event.target);toast(error.message);}}
  });
  document.addEventListener('keydown',event=>{
    const options=document.querySelector('.select-options:not([hidden]),.ingredient-options:not([hidden])');if(!options)return;
    const custom=options.classList.contains('select-options'),toggle=options.parentElement.querySelector(custom?'.select-trigger':'[data-action="ingredient-toggle"]');
    if(event.key==='Escape') {event.preventDefault();options.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus();}
    if(event.key==='Tab') {options.hidden=true;toggle.setAttribute('aria-expanded','false');}
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {event.preventDefault();const choices=[...options.querySelectorAll('[role="option"]')],index=choices.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?choices.length-1:(index+(event.key==='ArrowDown'?1:-1)+choices.length)%choices.length;choices[next].focus();}
  });
  $('photo-file').addEventListener('change',async event=>{
    const file=event.target.files[0],recordId=photoRecord;if(!file)return;
    let url;
    try {
      if(!file.type.startsWith('image/'))throw Error('请选择图片');
      url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();
      const scale=Math.min(1,900/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      const photo=canvas.toDataURL('image/jpeg',.72);await mutate('record.photo',{recordId,photo},()=>{const record=state.records.find(row=>row.id===recordId);if(!record)throw Error('本餐记录不存在');record.photo=photo;});showRecord(state.records.find(row=>row.id===recordId));
    } catch(error){toast(error.message || '这张图片暂时无法读取，请换一张');}
    finally{if(url)URL.revokeObjectURL(url);event.target.value='';}
  });
  // Preparation rows only; storage spaces scroll natively in the kitchen view.
  document.addEventListener('pointerdown',event=>{
    if(event.target.closest('button,input,select,textarea,a') || state.role!=='chef' || $('sheet').open)return;
    const row=event.target.closest('[data-swipe]');
    if(row)swipe={x:event.clientX,y:event.clientY,element:row,need:row.dataset.need,pointerId:event.pointerId};
  });
  document.addEventListener('pointermove',event=>{
    if(!swipe || event.pointerId!==swipe.pointerId)return;
    const dx=event.clientX-swipe.x,dy=event.clientY-swipe.y;
    if(Math.abs(dy)>30&&Math.abs(dy)>Math.abs(dx)){swipe.element.style.transform='';swipe=null;return;}
    if(swipe.need&&Math.abs(dx)>12){swipe.element.style.transition='none';swipe.element.style.transform=`translateX(${Math.max(-95,Math.min(95,dx))}px)`;}
  });
  document.addEventListener('pointerup',event=>{
    if(!swipe || event.pointerId!==swipe.pointerId)return;
    const item=swipe;swipe=null;item.element.style.transform='';item.element.style.transition='';
    const dx=event.clientX-item.x,dy=event.clientY-item.y;
    if(Math.abs(dx)<55 || Math.abs(dy)>35)return;
    lastSwipe=Date.now();try{openPrepare(item.need,dx<0?'left':'right');}catch(error){toast(error.message);}
  });
  document.addEventListener('pointercancel',()=>{if(swipe){swipe.element.style.transform='';swipe.element.style.transition='';}swipe=null;});
  window.addEventListener('storage',event=>{if(A.user || event.key!==KEY || !event.newValue)return;try{const saved=JSON.parse(event.newValue);store=RecipeData.createStore(saved.recipeData);state={...saved.state,recipes:store.recipes};render();}catch{toast('本机页面同步失败，请刷新后核对');}});
  void A.start({
    apply(data) {
      let view={role:state.role,page:state.page,spaceIndex:state.spaceIndex};
      if(viewAccountId!==A.user.id){latestJob=null;localJob=null;try{const cached=JSON.parse(localStorage.getItem('together-account-cache-'+A.user.id));if(cached?.state)view={role:cached.state.role==='foodie'?'foodie':'chef',page:['kitchen','recipes','meal','mine'].includes(cached.state.page)?cached.state.page:'kitchen',spaceIndex:Number.isInteger(cached.state.spaceIndex)?cached.state.spaceIndex:0};}catch(_){}viewAccountId=A.user.id;}
      store=RecipeData.createStore(data.recipeData);
      state={...data.state,...view,recipes:store.recipes.map(card=>store.normalize(oneRecipe(card)))};
      state.stocks=state.stocks.map(stock=>({...stock,iconId:fixedIcon(stock)}));
      persist();
    },
    guest() {
      close();viewAccountId=null;search='';recipeSearch='';randomRows=[];randomLocked=[];parseResume=null;profileDraft=null;latestJob=null;localJob=null;
      let saved;try{saved=JSON.parse(localStorage.getItem(KEY) || 'null');}catch(_){}
      const initial=saved?.state || C.seed();store=RecipeData.createStore(saved?.recipeData || initial.recipes);
      state={...initial,recipes:store.recipes,page:'mine'};
    },render,notify:toast
  });
  render();if(bootError)toast(bootError);
  if(navigator.serviceWorker && !window.Capacitor?.isNativePlatform?.())navigator.serviceWorker.register('/offline-worker.js').catch(()=>{});
})();
