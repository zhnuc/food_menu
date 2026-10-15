<script setup>
// A note with its actions: confirmations, explanations and single-choice prompts.
// Tones keep the legacy button classes: primary, keep (secondary), warm (orange
// secondary) and danger (the plain delete-style button).
import UiButton from '../components/UiButton.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.note }}</p>
  <template v-for="(item,i) in vm.actions" :key="i">
    <UiButton v-if="item.tone==='primary'" variant="primary" class="button-primary" :data-action="item.action" :data-id="item.id">{{ item.label }}</UiButton>
    <UiButton v-else-if="item.tone==='keep'" variant="secondary" class="button-secondary" :data-action="item.action" :data-id="item.id">{{ item.label }}</UiButton>
    <UiButton v-else-if="item.tone==='warm'" variant="secondary" class="button-secondary orange" :data-action="item.action" :data-id="item.id">{{ item.label }}</UiButton>
    <button v-else class="delete-space-button" :data-action="item.action" :data-id="item.id">{{ item.label }}</button>
  </template>
</template>
