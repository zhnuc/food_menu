<script setup>
// One storage zone's food list. Rows open the stock sheet and remember this zone for the way back.
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <div class="zone-stock-heading">
    <p class="sheet-note">{{ vm.spaceName }} · {{ vm.rows.length }}项食材</p>
    <UiButton variant="secondary" class="button-secondary" data-action="add-stock" :data-space="vm.spaceId" :data-zone="vm.zone"><UiIcon name="plus" />添加食材</UiButton>
  </div>
  <div class="stock-search-list zone-stock-list">
    <button v-for="row in vm.rows" :key="row.id" data-action="stock" :data-id="row.id" :data-origin-space="vm.spaceId" :data-origin-zone="vm.zone">
      <span class="food-emoji"><PrivateImage :url="row.icon" class="ingredient-image" width="32" height="32" /></span>
      <div><strong>{{ row.name }} · {{ row.amount }}</strong><small>{{ row.location }}</small></div>
      <UiIcon name="arrow" />
    </button>
    <p v-if="!vm.rows.length" class="hint">这一层还没有食材。</p>
  </div>
</template>
