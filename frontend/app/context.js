/* Shared controller state and persistence. `state` and `store` are live
 * bindings: every module reads them directly, only this module reassigns them
 * (through setState / setStore), so a refreshed household is seen everywhere. */

// Plain scripts loaded before this bundle (see web/index.html).
export const C=window.KitchenCore, A=window.AccountClient;
export const $=id=>document.getElementById(id);
export const KEY='together-mobile-prototype-v1';

export let state=null, store=null;
export function setState(next) {state=next;}
export function setStore(next) {store=next;}

// The page renderer is installed by the controller; features only ask for a render.
let renderer=()=>{};
export function setRenderer(fn) {renderer=fn;}
export function render() {renderer();}

export function snapshot() {const {recipes,...data}=state;return {state:data,recipeData:store.snapshot(recipes)};}
export function persist() {
  // Family photos and recipes stay in the database, avoiding browser-storage limits.
  const data=A.user?{state:{role:state.role,page:state.page,spaceIndex:state.spaceIndex}}:snapshot();
  localStorage.setItem(A.user?'together-account-cache-'+A.user.id:KEY,JSON.stringify(data));
}
// Local change: apply, persist and render, or roll back everything on failure.
export function transact(action,shared=true) {
  if(A.user && shared)throw Error('家庭修改需要通过服务器操作接口');
  const before=C.clone(state);
  try {const result=action();persist();render();return result;}
  catch(error) {state=before;throw error;}
}
// Shared change: the server applies it for a household, KitchenCore for the guest kitchen.
export function mutate(kind,payload,local) {
  if(!A.user)return transact(local);
  return A.command(kind,payload,{role:state.role,mealId:state.meal.id});
}
// Run `next` after a mutation. A guest change is synchronous, so the follow-up
// (closing a sheet, opening the next one) happens in the same click.
export function after(result,next) {return result?.then?result.then(next):next(result);}
