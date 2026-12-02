<script setup>
// Recipe detail: the same content as the cooking card, with evidence kept behind a disclosure.
import { kChip } from 'konsta/vue';
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <div class="detail-title-row">
    <UiButton v-if="!vm.fromMeal" variant="secondary" class="button-secondary recipe-edit-top" data-action="edit-recipe" :data-id="vm.id">编辑这道菜 <UiIcon name="arrow" /></UiButton>
    <p v-else class="sheet-note">{{ vm.mealNote }}</p>
    <div class="recipe-art" :class="vm.art.tone" aria-hidden="true">
      <PrivateImage :url="vm.art.cover" :class="{'dish-illustration':vm.art.illustration}" loading="lazy" />
    </div>
  </div>
  <div class="chips">
    <k-chip v-for="(item,i) in vm.ingredients" :key="i" component="span" :outline="false" data-konsta="chip">{{ item }}</k-chip>
  </div>
  <ol class="detail-steps"><li v-for="(step,i) in vm.steps" :key="i">{{ step }}</li></ol>
  <p v-if="vm.library!==null" class="hint">推荐菜库里的家常做法，由 AI 生成，用量是估计值，做之前核对一下。{{ vm.library?vm.library+'。':'' }}</p>
  <p v-if="vm.demo" class="hint">演示配方，用于体验选菜和库存流程。</p>
  <a v-if="vm.source" :href="vm.source" target="_blank" rel="noopener noreferrer">查看原内容 ↗</a>
  <details v-if="vm.evidence.length" class="source-detail">
    <summary>看看原始依据（{{ vm.evidence.length }} 项）</summary>
    <template v-for="(row,i) in vm.evidence" :key="i">
      <strong>{{ row.title }}</strong>
      <p>{{ row.text }}</p>
      <PrivateImage v-if="row.image" :url="row.image" loading="lazy" alt="来源画面" />
    </template>
  </details>
  <p v-if="vm.trial" class="sheet-note">这道菜是为这一餐试做的，还没收进菜谱本。</p>
  <UiButton v-if="vm.trial" variant="secondary" class="button-secondary" data-action="keep-recipe" :data-id="vm.id">收进菜谱本</UiButton>
  <UiButton v-if="vm.pick" variant="primary" class="button-primary" data-action="pick" :data-id="vm.id">{{ vm.pick }}</UiButton>
</template>
