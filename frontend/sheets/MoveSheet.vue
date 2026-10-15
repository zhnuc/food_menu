<script setup>
// 移动位置: where the food sits now, and a custom select for its new place.
import UiButton from '../components/UiButton.vue';
import SelectField from '../components/SelectField.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <form data-form="move-stock" :data-id="vm.id">
    <p class="sheet-note">{{ vm.note }}</p>
    <SelectField :label="vm.location.label" :name="vm.location.name" :choices="vm.location.choices" :selected="vm.location.selected" />
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
</template>
