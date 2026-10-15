<script setup>
// 登录 or 注册. Each mode is its own scene, so switching modes mounts a fresh form.
import UiButton from '../components/UiButton.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.note }}</p>
  <form :data-form="vm.form">
    <label v-if="vm.register" class="field">昵称<input name="nickname" type="text" required maxlength="30" autocomplete="nickname" placeholder="怎么称呼你"></label>
    <label class="field">账号<input name="login" type="text" required minlength="3" maxlength="40" autocomplete="username" placeholder="字母、数字或下划线"></label>
    <label class="field">密码<input name="password" type="password" required minlength="8" maxlength="128" :autocomplete="vm.register?'new-password':'current-password'"></label>
    <template v-if="vm.register">
      <label class="field">确认密码<input name="confirmPassword" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></label>
      <label class="account-import"><input type="checkbox" name="importLocal" checked>保留当前本机的厨房和菜谱记录</label>
    </template>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">{{ vm.register?'注册并进入厨房':'登录' }}</UiButton>
  </form>
  <button class="account-switch" :data-action="vm.switchAction">{{ vm.switchLabel }}</button>
</template>
