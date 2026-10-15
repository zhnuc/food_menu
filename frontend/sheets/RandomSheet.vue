<script setup>
// 把选择交给一点运气: random dishes from the collection. Locked dishes stay
// when the rest are rerolled. The count select re-renders the sheet on change.
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';
import SelectField from '../components/SelectField.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">从收藏里挑。喜欢哪道就锁住，再换其余的。</p>
  <SelectField label="这餐选几道" name="randomCount" :choices="vm.countChoices" :selected="vm.count" id="random-count" />
  <div v-for="row in vm.rows" :key="row.id" class="random-choice">
    <span><PrivateImage class="dish-thumbnail" :url="row.cover" width="40" height="40" /></span>
    <div><strong>{{ row.name }}</strong><small>{{ row.locked?'留下这道':'可以再换换' }}</small></div>
    <button :class="{locked:row.locked}" data-action="random-lock" :data-id="row.id" :aria-label="(row.locked?'解锁':'锁住')+row.name" :aria-pressed="String(row.locked)"><UiIcon name="lock" /></button>
  </div>
  <div class="button-row">
    <UiButton variant="secondary" class="button-secondary" data-action="reroll"><UiIcon name="dice" />换其余的</UiButton>
    <UiButton variant="primary" class="button-primary" data-action="random-add">这些加入本餐</UiButton>
  </div>
  <p v-if="vm.short" class="hint">收藏还没有那么多，先把现有的都选上。</p>
</template>
