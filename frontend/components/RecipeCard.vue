<script setup>
// One recipe card, shared by the recipe list and the ideas sheet. Only list
// cards open the recipe on tap and show the picked ring; the ideas card keeps
// the explicit link and the pick button, as the legacy sheet did.
import { kCard } from 'konsta/vue';
import UiButton from './UiButton.vue';
import UiIcon from './UiIcon.vue';
import PrivateImage from './PrivateImage.vue';
defineProps({
  card:{type:Object,required:true},
  locked:{type:Boolean,default:false},
  list:{type:Boolean,default:false},
});
</script>

<template>
  <k-card component="article" class="recipe-card" :class="{picked:list && card.picked}" :content-wrap="false" :raised="false" data-konsta="card" :data-action="list?'recipe':null" :data-id="list?card.id:null">
    <div class="recipe-art" :class="card.tone" aria-hidden="true">
      <PrivateImage :url="card.cover" :class="{'dish-illustration':card.illustration}" loading="lazy" />
    </div>
    <div class="recipe-info">
      <span class="tag">{{ card.tag }}</span>
      <h3>{{ card.name }}</h3>
      <p>{{ card.summary }}</p>
      <UiButton class="text-link" data-action="recipe" :data-id="card.id">看看做法 ↗</UiButton>
    </div>
    <UiButton variant="pick" class="pick-button" :class="{picked:card.picked}" data-action="pick" :data-id="card.id" :aria-label="(card.picked?'取消选择':'选择')+card.name" :aria-pressed="String(card.picked)" :aria-disabled="String(locked)"><UiIcon :name="card.picked?'check':'plus'" /></UiButton>
  </k-card>
</template>
