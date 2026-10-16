<script setup>
// Storage spaces scroll natively with snap points. The browser decides between
// a tap and a pan, so dragging across a food tile moves to the next space
// instead of opening the tile. The controller still owns the chosen index.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';

const props=defineProps({vm:{type:Object,required:true},onSpace:{type:Function,required:true}});
const track=ref(null),tabs=ref(null),shown=ref(props.vm.activeIndex);
let settle=0,drag=null,dragged=false;

const panels=()=>[...(track.value?.children || [])];
function step() {
  const [first,second]=panels();
  return first?(second?second.offsetLeft-first.offsetLeft:first.offsetWidth):0;
}
function nearest() {
  const size=step();if(!size)return shown.value;
  return Math.max(0,Math.min(props.vm.spaces.length-1,Math.round(track.value.scrollLeft/size)));
}
function revealTab(index) {
  const bar=tabs.value,tab=bar?.children[index];if(!tab)return;
  const left=tab.offsetLeft-bar.offsetLeft,right=left+tab.offsetWidth;
  if(left<bar.scrollLeft)bar.scrollLeft=left-8;else if(right>bar.scrollLeft+bar.clientWidth)bar.scrollLeft=right-bar.clientWidth+8;
}
function scrollTo(index,smooth) {
  const element=track.value;if(!element || typeof element.scrollTo!=='function')return;
  element.scrollTo({left:index*step(),behavior:smooth?'smooth':'instant'});
}
function commit() {
  clearTimeout(settle);settle=0;
  if(drag)return;
  const index=nearest();shown.value=index;
  if(index!==props.vm.activeIndex)props.onSpace(index);
}
function onScroll() {
  const index=nearest();
  if(index!==shown.value){shown.value=index;revealTab(index);}
  clearTimeout(settle);settle=setTimeout(commit,160);
}

// Mouse users (desktop testing) get the same drag; touch and pen use native scrolling.
function onPointerDown(event) {
  if(event.pointerType!=='mouse' || event.button!==0)return;
  drag={x:event.clientX,left:track.value.scrollLeft,id:event.pointerId};dragged=false;
}
function onPointerMove(event) {
  if(!drag || event.pointerId!==drag.id)return;
  const dx=event.clientX-drag.x;
  if(!dragged && Math.abs(dx)<6)return;
  if(!dragged){dragged=true;track.value.classList.add('is-dragging');track.value.setPointerCapture?.(drag.id);}
  track.value.scrollLeft=drag.left-dx;
}
function onPointerUp(event) {
  if(!drag || event.pointerId!==drag.id)return;
  const moved=dragged,dx=event.clientX-drag.x;drag=null;
  track.value.classList.remove('is-dragging');
  if(!moved)return;
  // The click that follows this mouseup is swallowed; never a later one.
  setTimeout(()=>{dragged=false;},0);
  // A short flick still advances one space, like a touch swipe would.
  const base=shown.value,target=Math.abs(dx)>40?Math.max(0,Math.min(props.vm.spaces.length-1,base+(dx<0?1:-1))):nearest();
  shown.value=target;scrollTo(target,true);clearTimeout(settle);settle=setTimeout(commit,360);
}
function swallowDragClick(event) {
  if(!dragged)return;
  dragged=false;event.preventDefault();event.stopPropagation();
}

onMounted(()=>{
  scrollTo(props.vm.activeIndex,false);revealTab(props.vm.activeIndex);
  track.value?.addEventListener('scrollend',commit);
});
onBeforeUnmount(()=>{clearTimeout(settle);track.value?.removeEventListener('scrollend',commit);});
watch(()=>props.vm.activeIndex,index=>{
  if(index===shown.value)return;
  shown.value=index;scrollTo(index,true);revealTab(index);
},{flush:'post'});
</script>

<template>
  <div class="page-heading">
    <div><h1>我的厨房</h1><p class="subline">食材放在哪，打开就知道。</p></div>
    <UiButton variant="circle" class="circle-button" data-action="add-stock" aria-label="添加食材"><UiIcon name="plus" /></UiButton>
  </div>
  <label class="search-box"><UiIcon name="search" /><input id="stock-search" type="search" enterkeyhint="search" aria-label="查找食材位置" placeholder="找找食材放在哪里…" autocomplete="off" :value="vm.search"></label>
  <div id="stock-results">
    <template v-if="vm.results">
      <p class="search-results-heading">找到 {{ vm.results.length }} 处记录</p>
      <div class="stock-search-list">
        <button v-for="stock in vm.results" :key="stock.id" data-action="stock" :data-id="stock.id">
          <span class="food-emoji"><img class="ingredient-image" :src="stock.icon" width="32" height="32" alt="" decoding="async"></span>
          <div><strong>{{ stock.name }} · {{ stock.amount }}</strong><small>{{ stock.location }}</small></div>
          <UiIcon name="arrow" />
        </button>
        <p v-if="!vm.results.length" class="hint">暂时没记录，可以先添加，也可以准备一餐时补录。</p>
      </div>
    </template>
  </div>

  <template v-if="vm.spaces.length">
    <div ref="tabs" class="space-tabs">
      <button v-for="(space,i) in vm.spaces" :key="space.id" data-action="space" :data-index="i" :class="{active:i===shown}" :aria-current="i===shown?'true':null">{{ space.name }}</button>
      <button class="space-add" data-action="add-space" aria-label="添加储物空间"><UiIcon name="plus" /></button>
    </div>
    <div ref="track" class="space-carousel" @scroll.passive="onScroll" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="onPointerUp" @click.capture="swallowDragClick">
      <div v-for="(space,i) in vm.spaces" :key="space.id" class="space-panel" :class="{active:i===shown}">
        <section class="fridge" :class="{cupboard:space.type==='cupboard'}" :aria-label="space.name+'分区'">
          <div class="fridge-top">
            <strong>{{ space.name }}</strong>
            <button class="space-edit" data-action="layout" :data-id="space.id" :aria-label="'设置'+space.name+'储物空间'">空间设置 <UiIcon name="arrow" /></button>
          </div>
          <div class="compartments" :class="space.layout">
            <div v-for="zone in space.zones" :key="zone.index" class="compartment" :class="{frozen:zone.name.includes('冷冻')}">
              <div class="compartment-label">
                <span>{{ zone.name }}</span>
                <button data-action="add-stock" :data-space="space.id" :data-zone="zone.index" :aria-label="'向'+zone.name+'添加食材'"><UiIcon name="plus" /></button>
              </div>
              <UiButton v-for="stock in zone.stocks" :key="stock.id" variant="tile" class="food-tile" :class="[{zero:stock.zero},stock.status?'is-'+stock.status:'']" data-action="stock" :data-id="stock.id">
                <span class="food-emoji" aria-hidden="true"><img class="ingredient-image" :src="stock.icon" width="32" height="32" alt="" decoding="async"></span>
                <span><strong>{{ stock.name }}</strong><small>{{ stock.status?stock.amount:'可用 '+stock.amount }}</small></span>
              </UiButton>
              <p v-if="!zone.stocks.length" class="zone-empty">留给下一份新鲜</p>
              <button v-if="zone.total>zone.stocks.length" class="compartment-more" data-action="zone-stocks" :data-space="space.id" :data-zone="zone.index" :aria-label="'查看'+zone.name+'全部'+zone.total+'项食材'">查看全部 · {{ zone.total }}项 <UiIcon name="arrow" /></button>
            </div>
          </div>
        </section>
        <div class="fridge-feet"><i></i><i></i></div>
      </div>
    </div>
    <div class="space-caption">
      <span>{{ vm.spaces.length>1?'左右滑动，看看另一个空间':'还可以再添一个冰箱或橱柜' }}</span>
      <div v-if="vm.spaces.length>1" class="space-dots"><i v-for="(space,i) in vm.spaces" :key="space.id" :class="{active:i===shown}"></i></div>
    </div>
  </template>
  <div v-else class="empty-state">
    <img class="empty-art" :src="'/assets/empty/v1/256/kitchen.png'" width="112" height="112" alt="" decoding="async"><h2>还没有储物空间</h2><p>添一个冰箱或橱柜，把食材安顿好。</p>
    <UiButton variant="secondary" class="button-secondary" data-action="add-space">添加储物空间</UiButton>
  </div>

  <!-- Same flow as the meal page: matched recipes first, then an AI idea. -->
  <button class="idea-banner kitchen-idea" data-action="ideas">
    <span class="idea-mark"><UiIcon name="meal" /></span>
    <span><strong>用家里的食材想一餐</strong><small>先看能做的菜，也可以让 AI 出主意</small></span>
    <UiIcon name="arrow" />
  </button>

  <template v-if="vm.unplaced.length">
    <div class="section-label"><h2>还没安顿的食材</h2><span>{{ vm.unplaced.length }} 项</span></div>
    <div class="stock-search-list">
      <button v-for="stock in vm.unplaced" :key="stock.id" data-action="stock" :data-id="stock.id">
        <span class="food-emoji"><img class="ingredient-image" :src="stock.icon" width="32" height="32" alt="" decoding="async"></span>
        <div><strong>{{ stock.name }} · {{ stock.amount }}</strong><small>{{ stock.location }}</small></div>
        <UiIcon name="arrow" />
      </button>
    </div>
  </template>
  <p class="hint">不必一次盘点整个厨房。准备食材时补录，慢慢就齐了。</p>
</template>
