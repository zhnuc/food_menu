/* Account and household: sign in, profile, family members, invite, sign out. */
import { C, A, $, snapshot } from './context.js';
import { toast, sheetView, noteSheet, openScene, closeSheet, sheetOpen } from './sheets.js';
import { safeCover } from './helpers.js';

// Avatar content for the views: a safe image URL, alt text and the initial.
export function avatarModel(user) {return {image:safeCover(user?.avatar),alt:`${user?.nickname ?? ''}的头像`,initial:(user?.nickname || '食').slice(0,1)};}

export function authSheet(register=false) {
  if(!A.available){noteSheet('账号服务尚未连接','请在完整后端页面打开应用，或刷新后再试。');return;}
  sheetView(register?'开启我们的小厨房':'欢迎回来','auth',{vm:{register,form:register?'account-register':'account-login',note:register?'各自的账号，同一个厨房。注册后可以邀请家人一起使用。':'登录后继续查看你们的厨房和做饭记录。',switchAction:register?'account-login':'account-register',switchLabel:register?'已有账号，去登录':'还没有账号？创建一个'}},openScene(register?'register':'login'));
}

let profileDraft=null;
export function forgetProfile() {profileDraft=null;}
function editProfile() {
  if(!A.user)return authSheet();
  profileDraft={nickname:A.user.nickname,avatar:A.user.avatar,busy:false,scene:openScene('profile')};profileSheet();
}
// Same scene on every render: the avatar and file input patch in place and the typed nickname stays.
function profileSheet() {sheetView('头像与昵称','profile',{vm:{avatar:avatarModel(profileDraft),nickname:profileDraft.nickname,login:A.user.login}},profileDraft.scene);}
// A picked photo only lands while this profile is still the sheet on screen.
function profileShown(draft) {return profileDraft===draft && sheetOpen() && Boolean($('sheet-body').querySelector('#account-avatar-file'));}

export function settings() {sheetView('设置','settings',{vm:{signedIn:Boolean(A.user),profileAction:A.user?'edit-profile':'account-login',profileLabel:A.user?'头像与昵称':'登录或注册账号'}},'settings');}
function family() {
  if(!A.user)return authSheet();
  sheetView('我们在同一个家庭','family',{vm:{household:A.household.name,count:A.members.length,invite:A.household.invite,members:A.members.map(member=>({id:member.id,label:(member.nickname ?? '')+(member.id===A.user.id?' · 我':''),avatar:avatarModel(member)}))}},'family');
}

export const actions={
  'account-login'() {authSheet();},
  'account-register'() {authSheet(true);},
  'retry-sync'() {return A.retryPending();},
  reconnect() {return A.refresh();},
  'edit-profile'() {editProfile();},
  'avatar-upload'() {$('account-avatar-file').click();},
  'avatar-remove'() {profileDraft.avatar='';profileSheet();},
  'account-logout'() {noteSheet('退出当前账号？','家庭记录会保留，重新登录后可以继续使用。',[{tone:'keep',label:'继续使用',action:'settings'},{tone:'danger',label:'确认退出',action:'confirm-logout'}]);},
  'confirm-logout'() {void (A.offline && window.NativeBridge?.native()?A.disconnectLocal():A.logout()).then(()=>authSheet()).catch(error=>toast(error.message));},
  'copy-invite'() {void navigator.clipboard.writeText(A.household.invite).then(()=>toast('邀请码已复制')).catch(()=>toast('邀请码：'+A.household.invite));},
  family() {family();},
  'reset-invite'() {noteSheet('换一个新的邀请码？','旧邀请码会立即失效，已经加入的家人不受影响。',[{tone:'primary',label:'换新邀请码',action:'confirm-reset-invite'}]);},
  async 'confirm-reset-invite'() {await A.resetInvite();family();toast('邀请码已更新');},
  'join-family'() {if(!A.user){authSheet();return;}sheetView('加入他们的小厨房','join',{},openScene('join'));},
  settings() {settings();},
};

// Account forms ('account-*') run even while the household is syncing.
export async function accountSubmit(element,values) {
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
    closeSheet();
  } catch(error){element.querySelector('.form-error').textContent=error.message;}
  finally{submit.disabled=false;}
}

export function installAccount() {
  document.addEventListener('change',async event=>{
    if(event.target.id!=='account-avatar-file')return;
    const file=event.target.files[0];if(!file)return;let url;const draft=profileDraft;draft.busy=true;
    try {
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10000000)throw Error('请选择10MB以内的图片');
      url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d'),size=Math.min(image.width,image.height);
      ctx.fillStyle='#e8f0e3';ctx.fillRect(0,0,256,256);ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,256,256);draft.avatar=canvas.toDataURL('image/jpeg',.85);
      if(profileShown(draft))profileSheet();
    }catch(error){toast(error.message || '头像读取失败，请换一张图片');}finally{draft.busy=false;if(url)URL.revokeObjectURL(url);event.target.value='';}
  });
}
