<script setup>
// 从推荐菜里挑: browse the dish library by form and main ingredient, or search,
// tick a few and keep them in the recipe book with their prepared recipes.
import UiButton from '../components/UiButton.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p v-if="vm.loading" class="sheet-note">正在翻开推荐菜单…</p>
  <p v-else-if="vm.error" class="sheet-note">{{ vm.error }} <button class="text-link" data-action="library-retry">再试一次</button></p>
  <template v-else>
    <p class="sheet-note">做法是 AI 补的家常版本，用量是估计值，收进来以后可以改。</p>
    <input id="library-search" class="library-search" type="search" :value="vm.q" placeholder="搜菜名或食材" aria-label="搜菜名或食材" autocomplete="off">
    <div class="library-filter" role="group" aria-label="按形式">
      <button v-for="row in vm.forms" :key="row.id" data-action="library-filter" data-kind="form" :data-value="row.id" :aria-pressed="row.on">{{ row.label }}</button>
    </div>
    <div class="library-filter" role="group" aria-label="按主料">
      <button v-for="row in vm.mains" :key="row.id" data-action="library-filter" data-kind="main" :data-value="row.id" :aria-pressed="row.on">{{ row.label }}</button>
    </div>
    <p class="library-count">{{ vm.countLabel }}</p>
    <div class="library-list">
      <button v-for="row in vm.rows" :key="row.id" class="library-row" data-action="library-toggle" :data-id="row.id" :aria-pressed="row.chosen" :disabled="row.kept">
        <img :src="row.img" width="44" height="44" alt="" loading="lazy" decoding="async">
        <span><strong>{{ row.name }}</strong><small>{{ row.kept?'已经在菜谱里':row.detail }}</small></span>
        <span class="library-check" aria-hidden="true">{{ row.kept?'':row.chosen?'✓':'' }}</span>
      </button>
    </div>
    <p v-if="vm.more" class="hint">还有 {{ vm.more }} 道没列出来，搜一下或换个分类。</p>
    <div class="library-keep">
      <UiButton variant="primary" class="button-primary" data-action="library-keep" :aria-disabled="String(!vm.chosen)">{{ vm.chosen?`收进菜谱（${vm.chosen} 道）`:'勾选想收的菜' }}</UiButton>
    </div>
  </template>
</template>

<style>
.library-search { width: 100%; box-sizing: border-box; min-height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface-1); font: inherit; font-size: 15px; color: var(--ink); margin: 4px 0 10px; }
.library-filter { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: none; }
.library-filter button { flex: none; min-height: 32px; padding: 0 12px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface-1); color: var(--ink); font: inherit; font-size: 13px; white-space: nowrap; }
.library-filter button[aria-pressed="true"] { border-color: var(--primary); color: var(--primary); background: var(--container); }
.library-count { margin: 6px 0; font-size: 12px; color: var(--muted); }
.library-list { display: grid; }
.library-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 2px; border: 0; border-bottom: 1px solid var(--line); background: none; text-align: left; font: inherit; color: var(--ink); }
.library-row img { width: 44px; height: 44px; border-radius: 50%; object-fit: cover; flex: none; background: var(--surface-2); }
.library-row > span:nth-child(2) { flex: 1; min-width: 0; }
.library-row strong { display: block; font-size: 15px; font-weight: 500; }
.library-row small { display: block; font-size: 12px; color: var(--muted); margin-top: 2px; }
.library-row:disabled { opacity: .55; }
.library-check { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid var(--line); color: #fff; font-size: 15px; flex: none; }
.library-row[aria-pressed="true"] .library-check { background: var(--primary); border-color: var(--primary); }
.library-row:disabled .library-check { border-style: dashed; }
.library-keep { position: sticky; bottom: 0; padding: 12px 0 4px; background: var(--paper); }
</style>
