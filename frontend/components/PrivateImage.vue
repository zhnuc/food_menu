<script setup>
// Household photos load through PrivateAssets, which swaps the placeholder for
// a cached blob. Keying on the URL gives each asset a fresh element, so a
// patched list never keeps another dish's hydrated photo.
import { computed } from 'vue';
const props=defineProps({url:{type:String,default:''}});
const attributes=computed(()=>window.PrivateAssets?.valid(props.url)
  ? {src:'/assets/dishes/v1/256/default-dish.png','data-private-asset':props.url}
  : {src:props.url});
</script>

<template>
  <img :key="props.url" v-bind="attributes" alt="" decoding="async">
</template>
