<script setup>
// 加入另一个家庭: the household invite code, submitted through the account form handler.
import UiButton from '../components/UiButton.vue';
</script>

<template>
  <p class="sheet-note">加入后会显示对方家庭的厨房和菜谱。你当前家庭的数据会保留在服务端，不会合并或删除。</p>
  <form data-form="account-join">
    <label class="field">家庭邀请码<input name="code" type="text" required maxlength="20" placeholder="输入家人发来的邀请码"></label>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
</template>
