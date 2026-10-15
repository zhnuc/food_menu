<script setup>
// One recorded meal: its dishes, the finished-dish photo when there is one, and the sharing actions.
import { kChip } from 'konsta/vue';
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.when }}</p>
  <div class="chips">
    <k-chip v-for="(dish,i) in vm.dishes" :key="i" component="span" :outline="false" data-konsta="chip">{{ dish }}</k-chip>
  </div>
  <PrivateImage v-if="vm.photo" class="photo-preview" :url="vm.photo" alt="这一餐成品照片" />
  <p v-else class="sheet-note">没拍照片也没关系，这一餐已经记下了。</p>
  <p v-if="vm.unrecorded" class="hint">这餐有部分用量未记录，相关库存未自动扣减。</p>
  <div class="button-row">
    <UiButton variant="secondary" class="button-secondary" data-action="photo" :data-id="vm.id"><UiIcon name="camera" />拍照留念</UiButton>
    <UiButton variant="secondary" class="button-secondary" data-action="share-record" :data-id="vm.id">生成分享卡</UiButton>
  </div>
</template>
