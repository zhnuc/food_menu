<script setup>
// Shared menu card: the generated image is kept by the controller for the download action.
import UiButton from '../components/UiButton.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.note }}</p>
  <PrivateImage class="share-preview" :url="vm.image" alt="可保存的菜单分享卡" />
  <UiButton variant="primary" class="button-primary" data-action="download-share">保存菜单图片</UiButton>
</template>
