<script setup>
// 库存详情: counted food shows its amount; staples and seasonings only record whether they are there.
// Buttons keep data-action hooks; the controller re-renders this sheet in place after each change.
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <UiButton v-if="vm.back" class="text-link" data-action="zone-stocks" :data-space="vm.back.space" :data-zone="vm.back.zone">← 返回本层清单</UiButton>
  <div class="stock-location-row"><p class="sheet-note">{{ vm.location }}</p><UiButton class="text-link" data-action="move-stock" :data-id="vm.id">移动位置 <UiIcon name="arrow" /></UiButton></div>

  <template v-if="vm.staple">
    <p class="sheet-note">调料和常备只记有没有，不用数数量。快用完或用完了，会进这一餐的要买清单。</p>
    <div class="staple-status staple-status-large" role="group" :aria-label="vm.name+'还有吗'">
      <button v-for="item in vm.staple.statuses" :key="item.value" data-action="stock-status" :data-id="vm.id" :data-status="item.value" :aria-pressed="item.pressed">{{ item.label }}</button>
    </div>
    <p :class="vm.staple.note.cls">{{ vm.staple.note.text }}</p>
  </template>

  <template v-else>
    <div class="quantity-large">{{ vm.quantity.amount }}<small>{{ vm.quantity.unit }}可用</small></div>
    <p v-if="vm.reserved" class="hint">{{ vm.reserved }}</p>
    <div class="button-row">
      <UiButton variant="secondary" class="button-secondary" data-action="stock-add" :data-id="vm.id">补充一些</UiButton>
      <UiButton variant="secondary" class="button-secondary" data-action="stock-reduce" :data-id="vm.id">日常减少</UiButton>
    </div>
    <UiButton v-if="!vm.reserved" class="text-link stock-mode-link" data-action="stock-status" :data-id="vm.id" data-status="full">这个不用数，改成只记有没有</UiButton>
  </template>
</template>
