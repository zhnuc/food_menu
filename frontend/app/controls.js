/* Custom select and ingredient icon picker. Components render the markup;
 * opening, choosing and keyboard handling happen here, on the DOM. */
import { C } from './context.js';

export function syncSelect(select) {
  const control=select.closest('.select-control');if(!control)return;
  control.querySelector('.select-value').textContent=select.selectedOptions[0]?.textContent || '';
  control.querySelectorAll('[role="option"]').forEach(option=>option.setAttribute('aria-selected',String(option.dataset.value===select.value)));
}
function closeSelects() {
  document.querySelectorAll('.select-options').forEach(options=>{options.hidden=true;options.closest('.select-control').querySelector('.select-trigger').setAttribute('aria-expanded','false');});
}
function closePickers() {
  document.querySelectorAll('.ingredient-options').forEach(row=>{row.hidden=true;row.closest('.ingredient-control').querySelector('[data-action="ingredient-toggle"]').setAttribute('aria-expanded','false');});
}

export const actions={
  'select-toggle'(d,target,event) {
    event.preventDefault();
    const options=target.closest('.select-control').querySelector('.select-options'),opening=options.hidden;
    closeSelects();options.hidden=!opening;target.setAttribute('aria-expanded',String(opening));
    if(opening)options.querySelector('[aria-selected="true"]').focus();
  },
  'select-option'(d,target,event) {
    event.preventDefault();
    const control=target.closest('.select-control'),select=control.querySelector('select'),trigger=control.querySelector('.select-trigger');
    select.value=d.value;closeSelects();syncSelect(select);trigger.focus();select.dispatchEvent(new Event('change',{bubbles:true}));
  },
  'ingredient-toggle'(d,target) {
    const control=target.closest('.ingredient-control'),options=control.querySelector('.ingredient-options'),opening=options.hidden;
    closePickers();options.hidden=!opening;target.setAttribute('aria-expanded',String(opening));
    if(opening){const initial=control.querySelector('[data-ingredient-icon]').value==='category-other';options.querySelector(initial?'[role="option"]':'[aria-selected="true"]').focus();}
  },
  'ingredient-select'(d,target) {
    const item=IngredientIcons.items.find(row=>row.id===d.icon);if(!item)return;
    const control=target.closest('.ingredient-control');
    control.querySelector('[data-ingredient-icon]').value=item.id;control.querySelector('[data-ingredient-name]').value=item.name;
    control.querySelector('.selected-ingredient-icon img').src=IngredientIcons.url('','other',item.id);
    control.querySelectorAll('[role="option"]').forEach(row=>row.setAttribute('aria-selected',String(row===target)));
    control.querySelector('.ingredient-options').hidden=true;control.querySelector('[data-action="ingredient-toggle"]').setAttribute('aria-expanded','false');
    control.querySelector('[data-ingredient-name]').focus();
    // Adding to the kitchen: a seasoning suggests tracking it by status.
    const tracking=target.closest('[data-form="add-stock"]')?.querySelector('[data-tracking-select]');
    if(tracking){tracking.value=C.stapleName(item.name)?'status':'quantity';tracking.dispatchEvent(new Event('change',{bubbles:true}));}
  },
};

export function installControls() {
  // Runs before the action dispatcher: a click elsewhere closes open lists.
  document.addEventListener('click',event=>{
    if(!event.target.closest('.select-control'))closeSelects();
    if(!event.target.closest('.ingredient-control'))closePickers();
  });
  document.addEventListener('change',event=>{if(event.target.matches('.select-control select'))syncSelect(event.target);});
  document.addEventListener('keydown',event=>{
    const options=document.querySelector('.select-options:not([hidden]),.ingredient-options:not([hidden])');if(!options)return;
    const custom=options.classList.contains('select-options'),toggle=options.parentElement.querySelector(custom?'.select-trigger':'[data-action="ingredient-toggle"]');
    if(event.key==='Escape') {event.preventDefault();options.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus();}
    if(event.key==='Tab') {options.hidden=true;toggle.setAttribute('aria-expanded','false');}
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {event.preventDefault();const choices=[...options.querySelectorAll('[role="option"]')],index=choices.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?choices.length-1:(index+(event.key==='ArrowDown'?1:-1)+choices.length)%choices.length;choices[next].focus();}
  });
}
