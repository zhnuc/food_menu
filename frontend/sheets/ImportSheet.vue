<script setup>
// 把链接变成一道菜: paste a share link or text; the form is submitted to the stream parser.
import UiButton from '../components/UiButton.vue';
</script>

<template>
  <p class="sheet-note">粘贴分享文本或链接，生成后在这里核对并确认收藏。</p>
  <form data-form="parse">
    <label class="field">链接或分享文本<textarea name="share" rows="4" required placeholder="粘贴想做的那道菜…"></textarea></label>
    <details><summary class="hint">也可以补充原帖正文</summary><label class="field">补充正文<textarea name="article" rows="3"></textarea></label></details>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">生成菜谱卡</UiButton>
  </form>
</template>
