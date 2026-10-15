/* The bottom sheet and the toast: one dialog whose content is a component view. */
import { A, $ } from './context.js';

export const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

let toastTimer;
function raiseToast() {
  const target=$('toast');
  if(target.hidePopover && target.matches(':popover-open'))target.hidePopover();
  // A popover outside a modal is still inert, even in the browser top layer.
  const parent=$('sheet').open?$('sheet'):document.body;if(target.parentNode!==parent)parent.append(target);
  if(target.showPopover)target.showPopover();
}
function hideToast() {const target=$('toast');if(target.hidePopover && target.matches(':popover-open'))target.hidePopover();target.hidden=true;}
export function toast(message,undoId,duration=3500) {
  clearTimeout(toastTimer);$('toast').hidden=false;
  $('toast').innerHTML=`<span>${esc(message)}</span>${undoId?`<button data-action="undo" data-id="${esc(undoId)}">撤销</button>`:A.pending?'<button data-action="retry-sync">重试同步</button>':''}`;
  raiseToast();toastTimer=setTimeout(hideToast,undoId?9000:duration);
}

// Bumped whenever the sheet changes; async work checks it before showing a result.
export let sheetVersion=0;
// Called when the sheet shows something else or closes (generation stops polling).
const leaveHooks=[];
export function onSheetLeave(fn) {leaveHooks.push(fn);}
function leave() {sheetVersion++;for(const fn of leaveHooks)fn();delete $('sheet').dataset.jobId;}

// Every form sheet opens with a fresh scene, so a reopened form starts empty.
let sceneSeq=0;
export const openScene=name=>name+'-'+(++sceneSeq);

// An open sheet owns one history entry, so the Android back gesture (and the
// native app's back button) closes the sheet instead of leaving the app.
let sheetEntry=false,ownBack=false;
function openSheet() {
  if($('sheet').open)return;
  $('sheet').showModal();sheetEntry=true;
  if(!ownBack)history.pushState({sheet:true},'');
}
function releaseSheetEntry() {
  if(!sheetEntry)return;sheetEntry=false;
  if(history.state?.sheet && !ownBack){ownBack=true;history.back();}
}

// Component sheets patch on refresh (job polling), keeping scroll and open details.
export function sheetView(title,name,props,scene,jobId='') {
  const same=jobId && $('sheet').open && $('sheet').dataset.jobId===jobId;
  if(!same)leave();
  $('sheet-title').textContent=title;window.KonstaUI.view('sheet-body',name,props,scene);
  if(jobId)$('sheet').dataset.jobId=jobId;openSheet();if(!same)$('sheet').scrollTop=0;
  if(!$('toast').hidden)raiseToast();
}
export const sheetOpen=()=>$('sheet').open;
// Notes and their actions share one component; each open gets a fresh scene.
export function noteSheet(title,note,actions=[]) {sheetView(title,'note',{vm:{note,actions}},openScene('note'));}
export function closeSheet() {leave();hideToast();$('sheet').close();releaseSheetEntry();}

export function installSheet() {
  if(history.state?.sheet)history.replaceState(null,''); // reloaded with a sheet open
  window.addEventListener('popstate',()=>{
    // Our own back() from closing a sheet; a sheet opened meanwhile gets its entry now.
    if(ownBack){ownBack=false;if(sheetEntry && $('sheet').open)history.pushState({sheet:true},'');return;}
    if(sheetEntry){sheetEntry=false;if($('sheet').open)closeSheet();}
  });
  $('sheet').addEventListener('close',()=>{leave();hideToast();document.body.append($('toast'));releaseSheetEntry();});
  // The handle invites a downward drag: past 90px the sheet closes, otherwise it springs back.
  let drag=null;
  $('sheet').addEventListener('pointerdown',event=>{
    if(!event.target.closest('.sheet-handle,.sheet-header') || event.target.closest('button'))return;
    drag={y:event.clientY,id:event.pointerId,dy:0};$('sheet').classList.add('is-dragging');
    $('sheet').setPointerCapture?.(event.pointerId);
  });
  $('sheet').addEventListener('pointermove',event=>{
    if(!drag || event.pointerId!==drag.id)return;
    drag.dy=Math.max(0,event.clientY-drag.y);$('sheet').style.transform=drag.dy?`translateY(${drag.dy}px)`:'';
  });
  const end=event=>{
    if(!drag || event.pointerId!==drag.id)return;
    const {dy}=drag;drag=null;$('sheet').classList.remove('is-dragging');$('sheet').style.transform='';
    if(dy>90 && event.type==='pointerup')closeSheet();
  };
  $('sheet').addEventListener('pointerup',end);$('sheet').addEventListener('pointercancel',end);
}
