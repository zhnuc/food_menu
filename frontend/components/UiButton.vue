<script setup>
// Same Konsta props the HTML converter derives from legacy class names, so
// migrated pages keep the exact Material look of the remaining string pages.
import { kButton } from 'konsta/vue';
const props=defineProps({variant:{type:String,default:'link'},type:{type:String,default:'button'},disabled:Boolean});
const looks={
  primary:{large:true},
  secondary:{tonal:true},
  circle:{tonal:true,inline:true},
  pick:{tonal:true,inline:true},
  tool:{tonal:true,inline:true},
  link:{clear:true,inline:true},
  tile:{clear:true},
};
</script>

<template>
  <k-button component="button" :type="props.type" rounded :disabled="props.disabled" data-konsta="button" v-bind="looks[props.variant]"><slot /></k-button>
</template>
