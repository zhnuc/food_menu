<script setup>
// Re-rendered on every poll; patching keeps the reader's scroll position and
// any step lists they opened while the job is still running.
import { kChip } from 'konsta/vue';
import UiButton from '../components/UiButton.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <div class="generation-progress" :class="['is-'+vm.tone,{'is-running':vm.busy}]" role="status">
    <span class="generation-dot" aria-hidden="true"></span>
    <div><strong>{{ vm.headline }}</strong><p v-if="vm.detail">{{ vm.detail }}</p></div>
  </div>
  <div v-if="vm.busy" class="generation-bar" aria-hidden="true"><span></span></div>
  <p v-if="vm.error" class="form-error" role="alert">{{ vm.error }}</p>
  <p v-for="(warning,i) in vm.warnings" :key="i" class="generation-warning">{{ warning }}</p>

  <div class="generated-recipes">
    <article v-for="card in vm.cards" :key="card.key" class="generated-recipe">
      <div class="generated-recipe-heading">
        <span class="generated-cover"><PrivateImage :url="card.cover" :class="{'dish-illustration':card.illustration}" width="56" height="56" /></span>
        <div><h3>{{ card.name }}</h3><small>{{ card.ingredients.length }} 种食材 · {{ card.steps.length }} 步</small></div>
      </div>
      <div class="chips">
        <k-chip v-for="(item,i) in card.ingredients" :key="i" component="span" :outline="false" data-konsta="chip">{{ item }}</k-chip>
      </div>
      <details v-if="card.steps.length" class="generated-steps" :open="vm.cards.length<=2">
        <summary>做法 · {{ card.steps.length }} 步</summary>
        <ol><li v-for="(step,i) in card.steps" :key="i">{{ step }}</li></ol>
      </details>
      <div class="generated-recipe-actions">
        <span v-if="card.saved" class="generated-recipe-state">已收藏</span>
        <button v-else type="button" class="generation-chip" data-action="job-keep" :data-id="vm.id" :data-index="card.index">收藏这道</button>
        <span v-if="card.picked" class="generated-recipe-state">已在本餐</span>
        <button v-else-if="card.meal" type="button" class="generation-chip is-meal" data-action="job-meal" :data-id="vm.id" :data-index="card.index">加入本餐</button>
      </div>
    </article>
  </div>
  <p v-if="vm.emptyHint" class="hint">可以重新添加链接、补充正文，或换一张有做法文字的图片。</p>

  <div v-if="vm.actions.length" class="generation-actions">
    <template v-for="action in vm.actions" :key="action.action">
      <UiButton v-if="action.style==='primary'" variant="primary" class="button-primary" :data-action="action.action" :data-id="vm.id">{{ action.label }}</UiButton>
      <UiButton v-else-if="action.style==='secondary'" variant="secondary" class="button-secondary" :data-action="action.action" :data-id="vm.id">{{ action.label }}</UiButton>
      <button v-else class="generation-link" :data-action="action.action" :data-id="vm.id">{{ action.label }}</button>
    </template>
  </div>
</template>
