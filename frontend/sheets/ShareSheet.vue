<script setup>
// Shared menu card: the generated image is kept by the controller for the download action.
import UiButton from '../components/UiButton.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.note }}</p>
  <div v-if="vm.line" class="share-line">
    <label class="field">想说的一句话（可选）<input id="share-line" maxlength="30" :value="vm.line.value" :placeholder="vm.line.placeholder" enterkeyhint="done"></label>
    <UiButton variant="secondary" class="button-secondary" data-action="share-line" :disabled="vm.busy">{{ vm.busy?'正在更新…':'更新图片' }}</UiButton>
  </div>
  <PrivateImage class="share-preview" :url="vm.image" alt="可保存的菜单分享卡" />
  <UiButton variant="primary" class="button-primary" data-action="download-share" :disabled="vm.busy">保存图片</UiButton>
  <div v-if="vm.link" class="share-link">
    <UiButton variant="secondary" class="button-secondary" data-action="share-link" :disabled="vm.link.busy || vm.busy">{{ vm.link.busy?'正在生成…':vm.link.url?'重新生成链接':'生成分享链接' }}</UiButton>
    <output v-if="vm.link.url" id="share-url">{{ vm.link.url }}</output>
    <p class="hint">对方不用装 App，打开链接就能看。只包含菜名和主要食材，30 天后失效。</p>
  </div>
</template>
