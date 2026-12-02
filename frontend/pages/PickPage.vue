<script setup>
// 今天吃什么: two dishes at a time, a question now and then, and the chosen
// dish goes into this meal. All actions route through app/pick.js; the pair
// keeps data-pick-pair for its swipe gestures.
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <div class="page-heading">
    <div><h1>今天吃什么？</h1><p class="subline">两道里挑一道，挑几轮就知道你想吃什么。</p></div>
  </div>

  <div class="recipe-tools pick-tools">
    <UiButton variant="tool" data-action="pick-mode" data-mode="list"><UiIcon name="book" />自己从菜谱里挑</UiButton>
  </div>

  <p v-if="vm.locked" class="lock-note"><UiIcon name="lock" />本餐菜单已固定，可以先挑着看，暂时不能加进这一餐。</p>

  <div v-if="vm.view==='loading'" class="pick-card pick-wait"><p class="hint">正在翻开推荐菜单…</p></div>
  <div v-else-if="vm.view==='error'" class="empty-state">
    <h2>没有打开</h2><p>{{ vm.error }}</p>
    <UiButton variant="secondary" class="button-secondary" data-action="pick-retry">再试一次</UiButton>
  </div>

  <template v-else>
    <div class="pick-meals" role="group" aria-label="这一顿是">
      <button v-for="meal in vm.meals" :key="meal.name" data-action="pick-meal" :data-meal="meal.name" :aria-pressed="String(meal.on)">{{ meal.name }}</button>
    </div>
    <p v-if="vm.memo" class="pick-memo"><span>{{ vm.memo }}</span><button data-action="pick-forget">忘掉我的口味</button></p>
    <div v-if="vm.chips.length || vm.view==='choose'" class="pick-state">
      <button v-for="chip in vm.chips" :key="chip.id" class="pick-pill" data-action="pick-untag" :data-id="chip.id" :aria-label="'撤销：'+chip.text">{{ chip.text }}<span aria-hidden="true"> ×</span></button>
      <span class="pick-left">还剩 <b>{{ vm.left }}</b> 道</span>
    </div>
    <p v-if="vm.picked.length && vm.view!=='added'" class="pick-picked">已加入：{{ vm.picked.join('、') }}</p>

    <!-- 开头：简单还是丰盛 -->
    <div v-if="vm.view==='occasion'" class="pick-card">
      <h2 class="pick-prompt">简单吃点，还是吃顿好的？</h2>
      <div class="pick-occasions">
        <button v-for="row in vm.occasions" :key="row.id" class="pick-occasion" :class="{on:row.on}" data-action="pick-occasion" :data-occasion="row.id">
          <strong>{{ row.label }}</strong><small>{{ row.hint }}</small>
        </button>
      </div>
      <div class="pick-scope" role="group" aria-label="从哪些菜里推荐">
        <span>从哪里挑</span>
        <button v-for="row in vm.scopes" :key="row.id" data-action="pick-scope" :data-scope="row.id" :data-off="String(Boolean(row.off))" :aria-pressed="row.on" :aria-disabled="String(Boolean(row.off))">{{ row.label }}</button>
      </div>
      <p class="pick-scope-note">{{ vm.scopeNote }}</p>
    </div>

    <!-- 两两比较 -->
    <div v-else-if="vm.view==='choose'" class="pick-card">
      <div class="pick-meter"><span>{{ vm.meter }}</span></div>
      <h2 class="pick-prompt">{{ vm.title }}</h2>
      <button class="pick-cue" data-action="pick-both">↑ 两个都想吃</button>
      <div class="pick-pair" data-pick-pair>
        <button v-for="dish in vm.pair" :key="dish.index" class="pick-dish" :class="{champ:dish.champ}" data-action="pick-choose" :data-index="dish.index" data-stamp="">
          <span v-if="dish.champ" class="pick-badge">目前最想吃</span>
          <img :src="dish.img" alt="" draggable="false" decoding="async">
          <strong>{{ dish.name }}</strong>
          <small>{{ dish.tags || '　' }}</small>
          <em :class="{ours:dish.source==='我们的菜谱'}">{{ dish.source }}</em>
        </button>
      </div>
      <button class="pick-cue" data-action="pick-none">↓ 都不想吃</button>
      <p v-if="vm.teach" class="hint pick-teach">← 往想吃的那边滑 →</p>
      <p v-if="vm.also.length" class="hint">也想吃：{{ vm.also.join('、') }}</p>
      <div v-if="vm.settle || vm.undo" class="pick-row">
        <button v-if="vm.settle" class="pick-link" data-action="pick-settle">就吃{{ vm.settle }}</button><span v-else></span>
        <button v-if="vm.undo" class="pick-link" data-action="pick-undo">← 上一步</button>
      </div>
    </div>

    <!-- 问一句 -->
    <div v-else-if="vm.view==='ask'" class="pick-card">
      <div class="pick-meter"><span>确认一下</span></div>
      <h2 class="pick-prompt">{{ vm.ask.text }}</h2>
      <p v-if="vm.ask.why" class="hint">{{ vm.ask.why }}</p>
      <div class="pick-answers">
        <button v-for="(choice,k) in vm.ask.choices" :key="choice.key" :class="{main:k===2}" data-action="pick-answer" :data-choice="choice.key">{{ choice.label }}</button>
      </div>
      <p class="hint">{{ vm.ask.tip }}</p>
      <div v-if="vm.undo" class="pick-row end"><button class="pick-link" data-action="pick-undo">← 上一步</button></div>
    </div>

    <!-- 都不想吃：哪里不对 -->
    <div v-else-if="vm.view==='reason'" class="pick-card">
      <h2 class="pick-prompt">哪里不对？</h2>
      <div class="pick-reasons">
        <button v-for="reason in vm.reasons" :key="reason.id" data-action="pick-reason" :data-id="reason.id">{{ reason.label }}</button>
      </div>
      <div class="pick-row"><button class="pick-link" data-action="pick-back">← 返回</button></div>
    </div>

    <!-- 定下来 -->
    <div v-else-if="vm.view==='confirm'" class="pick-card pick-confirm">
      <h2 class="pick-prompt">就这道了吗？</h2>
      <img :src="vm.dish.img" :alt="vm.dish.name" decoding="async">
      <h3>{{ vm.dish.name }}</h3>
      <p class="pick-facts">
        <em :class="{ours:vm.dish.source==='我们的菜谱'}">{{ vm.dish.source }}</em>
        <span>{{ vm.dish.region }}</span><span v-if="vm.dish.main">{{ vm.dish.main }}</span><span>{{ vm.dish.method }}</span><span v-if="vm.dish.tags">{{ vm.dish.tags }}</span>
      </p>
      <p v-if="vm.dish.source==='新菜'" class="hint">做法已经备好，大约够 {{ vm.dish.people }} 个人吃。加进这一餐后，主厨可以照着做。</p>
      <p v-if="vm.also.length" class="hint">也想吃：{{ vm.also.join('、') }}（会一起加进去）</p>
      <p v-if="vm.backups.length" class="hint">备选：{{ vm.backups.join('、') }}</p>
      <UiButton variant="primary" class="button-primary" data-action="pick-add" :disabled="vm.locked"><UiIcon name="meal" />{{ vm.addLabel }}</UiButton>
      <UiButton v-if="vm.more" variant="secondary" class="button-secondary" data-action="pick-more">再比一轮类似的</UiButton>
      <div class="pick-row center">
        <button class="pick-link" data-action="pick-redo">都不满意，重选这道</button>
        <button v-if="vm.undo" class="pick-link" data-action="pick-undo">← 上一步</button>
      </div>
    </div>

    <!-- 加进去之后 -->
    <div v-else-if="vm.view==='added'" class="pick-card">
      <span class="pick-stamp">已加入 {{ vm.added.length }} 道</span>
      <div class="pick-added">
        <div v-for="(dish,i) in vm.added" :key="i"><img :src="dish.img" alt="" decoding="async"><strong>{{ dish.name }}</strong></div>
      </div>
      <UiButton variant="primary" class="button-primary" data-action="pick-next"><UiIcon name="plus" />再选一道</UiButton>
      <UiButton variant="secondary" class="button-secondary" data-action="nav" data-page="meal">去看这一餐</UiButton>
      <div class="pick-row center"><button class="pick-link" data-action="pick-restart">重新开始</button></div>
    </div>

    <!-- 没有菜了 -->
    <div v-else class="pick-card">
      <template v-if="vm.strict">
        <h2 class="pick-prompt">没有符合条件的菜了</h2>
        <p class="hint">点上面的 × 撤销一个条件，或者重新开始。</p>
      </template>
      <template v-else>
        <h2 class="pick-prompt">这一顿的菜都看完了</h2>
        <p class="hint">换一顿看看，或者重新开始。</p>
      </template>
      <UiButton variant="secondary" class="button-secondary" data-action="pick-restart">重新开始</UiButton>
      <div v-if="vm.undo" class="pick-row end"><button class="pick-link" data-action="pick-undo">← 上一步</button></div>
    </div>
  </template>

  <div v-if="vm.mealLink" class="sticky-meal-link">
    <div><strong>{{ vm.mealLink.title }}</strong><small>{{ vm.mealLink.detail }}</small></div>
    <button data-action="nav" data-page="meal">看看这一餐</button>
  </div>
</template>

<style>
.pick-tools { justify-content: flex-start; }
.pick-card { position: relative; background: var(--card); box-shadow: var(--paper-shadow); border-radius: 6px; padding: 20px 16px 16px; margin: 12px 0 8px; text-align: center; }
.pick-wait { min-height: 220px; display: grid; place-items: center; }
.pick-prompt { font-family: var(--serif); font-size: 21px; margin: 4px 0 14px; }
.pick-meter { position: absolute; top: -11px; left: 16px; }
.pick-meter span { display: inline-block; background: var(--yolk-soft); color: #6b5222; font-size: 12px; padding: 3px 10px; border-radius: 3px; transform: rotate(-1.5deg); box-shadow: 0 1px 0 #ead9bf; }
.pick-meals { display: flex; gap: 6px; overflow-x: auto; margin: 0 0 10px; scrollbar-width: none; }
.pick-meals button { flex: 0 0 auto; border: 1px solid var(--line); background: transparent; color: var(--muted); border-radius: 999px; padding: 6px 14px; font-size: 13px; min-height: 34px; }
.pick-meals button[aria-pressed="true"] { background: var(--tomato); border-color: var(--tomato); color: #fff; }
.pick-memo { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--muted); margin: 0 0 8px; }
.pick-memo button, .pick-link { border: 0; background: none; color: var(--tomato); font-size: 13px; padding: 8px 4px; min-height: 36px; white-space: nowrap; }
.pick-state { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 6px; }
.pick-pill { border: 0; border-radius: 999px; background: var(--tomato-soft); color: #7a2a17; font-size: 12px; padding: 5px 10px; min-height: 30px; }
.pick-left { margin-left: auto; font-size: 12px; color: var(--muted); }
.pick-left b { color: var(--ink); }
.pick-picked { font-size: 13px; color: var(--scallion); margin: 4px 0; }
.pick-occasions { display: grid; gap: 10px; }
.pick-occasion { display: grid; gap: 4px; text-align: left; border: 1px solid var(--line); background: var(--paper); border-radius: 6px; padding: 14px 16px; min-height: 64px; }
.pick-occasion strong { font-family: var(--serif); font-size: 18px; color: var(--ink); }
.pick-occasion small { font-size: 12px; color: var(--muted); }
.pick-scope { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 16px; font-size: 13px; color: var(--muted); }
.pick-scope span { margin-right: 4px; }
.pick-scope button { min-height: 34px; padding: 0 12px; border: 1px solid var(--line); border-radius: 17px; background: var(--paper); color: var(--ink); font: inherit; font-size: 13px; }
.pick-scope button[aria-pressed="true"] { border-color: var(--tomato); color: var(--tomato); }
.pick-scope button[aria-disabled="true"] { opacity: .45; }
.pick-scope-note { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
.pick-occasion.on { border-color: var(--tomato); box-shadow: inset 0 0 0 1px var(--tomato); }
.pick-cue { display: block; width: 100%; border: 0; background: none; color: var(--muted); font-size: 13px; padding: 8px 0; min-height: 40px; }
.pick-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
.pick-dish { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; border: 1px solid var(--line); background: var(--paper); border-radius: 6px; padding: 14px 8px 10px; min-width: 0; transition: transform .15s, opacity .15s; }
.pick-dish img { width: 100%; max-width: 132px; aspect-ratio: 1; object-fit: contain; pointer-events: none; }
.pick-dish strong { font-family: var(--serif); font-size: 16px; color: var(--ink); line-height: 1.3; }
.pick-dish small { font-size: 12px; color: var(--muted); min-height: 1.5em; }
.pick-dish em, .pick-facts em { font-style: normal; font-size: 11px; color: var(--frost-ink); background: var(--frost); padding: 1px 8px; border-radius: 3px; }
.pick-dish em.ours, .pick-facts em.ours { color: var(--scallion); background: var(--scallion-soft); }
.pick-dish.champ { border-color: var(--yolk); box-shadow: inset 0 0 0 1px var(--yolk); }
.pick-badge { position: absolute; top: -10px; left: 50%; transform: translateX(-50%) rotate(-2deg); background: var(--yolk); color: #5a4313; font-size: 11px; padding: 2px 8px; border-radius: 3px; white-space: nowrap; }
.pick-dish::after { content: attr(data-stamp); position: absolute; top: 38%; left: 50%; transform: translate(-50%,-50%) rotate(-12deg); font-family: var(--serif); font-size: 22px; font-weight: 900; color: var(--tomato); border: 2px solid var(--tomato); border-radius: 4px; padding: 0 8px; background: rgba(255,253,248,.85); opacity: 0; pointer-events: none; }
.pick-dish:not([data-stamp=""])::after { opacity: 1; }
.pick-teach { margin: 4px 0; }
.pick-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 8px; }
.pick-row.end { justify-content: flex-end; }
.pick-row.center { justify-content: center; }
.pick-answers { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; margin: 8px 0 4px; }
.pick-answers button, .pick-reasons button { border: 1px solid var(--line); background: var(--paper); color: var(--ink); border-radius: 6px; min-height: 48px; font-size: 15px; padding: 8px; }
.pick-answers button.main { background: var(--tomato); border-color: var(--tomato); color: #fff; }
.pick-reasons { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pick-confirm img { width: 168px; max-width: 60%; aspect-ratio: 1; object-fit: contain; }
.pick-confirm h3 { font-family: var(--serif); font-size: 24px; margin: 4px 0 6px; }
.pick-facts { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 10px; font-size: 13px; color: var(--muted); margin: 0 0 4px; }
.pick-confirm .button-primary, .pick-card > .button-primary, .pick-card > .button-secondary { margin-top: 10px; }
.pick-stamp { display: inline-block; font-family: var(--serif); color: var(--scallion); border: 2px solid var(--scallion); border-radius: 4px; padding: 2px 12px; transform: rotate(-3deg); margin-bottom: 12px; }
.pick-added { display: grid; gap: 8px; margin-bottom: 4px; }
.pick-added > div { display: flex; align-items: center; gap: 12px; text-align: left; background: var(--paper); border-radius: 6px; padding: 6px 10px; }
.pick-added img { width: 44px; height: 44px; object-fit: contain; }
.pick-added strong { font-family: var(--serif); font-size: 16px; }
@media (prefers-reduced-motion: reduce) { .pick-dish { transition: none; } }
</style>
