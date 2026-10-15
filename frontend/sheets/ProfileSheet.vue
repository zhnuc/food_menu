<script setup>
// 头像与昵称. The avatar and the file input are re-rendered in place when the
// controller picks a photo. The nickname is a default value, not a bound value:
// Vue re-applies a bound `value` on every render, which would wipe the typing.
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <form data-form="account-profile">
    <div id="account-avatar-preview" class="profile-avatar-editor">
      <div class="avatar">
        <PrivateImage v-if="vm.avatar.image" :url="vm.avatar.image" :alt="vm.avatar.alt" />
        <template v-else>{{ vm.avatar.initial }}</template>
      </div>
    </div>
    <div class="button-row">
      <UiButton variant="secondary" class="button-secondary" data-action="avatar-upload"><UiIcon name="camera" />更换头像</UiButton>
      <UiButton variant="secondary" class="button-secondary" data-action="avatar-remove">使用默认头像</UiButton>
    </div>
    <input id="account-avatar-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
    <label class="field">昵称<input name="nickname" type="text" :defaultValue="vm.nickname" required maxlength="30" autocomplete="nickname"></label>
    <p class="hint">账号：{{ vm.login }}</p>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
</template>
