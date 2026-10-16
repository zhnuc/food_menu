<script setup>
// 把链接变成一道菜: paste a share link or text; the form is submitted to the stream parser.
// After a failed read the earlier input comes back, so it can be edited or completed.
import UiButton from '../components/UiButton.vue';
defineProps({vm:{type:Object,default:()=>({})}});
</script>

<template>
  <p class="sheet-note">{{ vm.share?'上次没读出菜谱。可以改一下链接，补充原帖正文后再试；也可以手写这道菜。':'粘贴分享文本或链接，生成后在这里核对并确认收藏。' }}</p>
  <form data-form="parse">
    <label class="field">链接或分享文本<textarea name="share" rows="4" required placeholder="粘贴想做的那道菜…" :value="vm.share || ''"></textarea></label>
    <details :open="Boolean(vm.share)"><summary class="hint">也可以补充原帖正文</summary><label class="field">补充正文<textarea name="article" rows="3" :value="vm.article || ''"></textarea></label></details>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">生成菜谱卡</UiButton>
    <UiButton v-if="vm.share" type="button" variant="secondary" class="button-secondary" data-action="manual">自己手写这道菜</UiButton>
  </form>
</template>
