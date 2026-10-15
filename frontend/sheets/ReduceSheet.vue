<script setup>
// 记下日常用掉的: a quantity taken off counted food, outside any meal reservation.
import UiButton from '../components/UiButton.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.name }} · 可用 {{ vm.available }}{{ vm.unit }}<br>用于本餐的食材，请在“这一餐”里左滑，避免重复扣除。</p>
  <form data-form="reduce-stock" :data-id="vm.id">
    <label class="field">减少多少（{{ vm.unit }}）<input name="quantity" type="number" min="0.01" step="any" required></label>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
</template>
