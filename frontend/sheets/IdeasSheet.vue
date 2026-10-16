<script setup>
// 家里的食材，可以想一餐: collected recipes that match food already in the kitchen.
import UiButton from '../components/UiButton.vue';
import RecipeCard from '../components/RecipeCard.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <UiButton variant="secondary" class="button-secondary" data-action="generate-ingredients">让 AI 用这些食材想几道菜</UiButton>
  <p class="sheet-note">这轮先从已收藏菜谱里匹配食材。库存不完整也没关系，选好后再准备。也可以让 AI 用已有食材创作新菜。</p>
  <template v-for="item in vm.candidates" :key="item.card.id">
    <p class="hint">{{ item.matched }} 种食材家里已有记录</p>
    <RecipeCard :card="item.card" :locked="vm.locked" />
  </template>
  <p v-if="!vm.candidates.length" class="hint">还没找到合适的收藏，先添一道菜谱，或补录一些食材。</p>
</template>
