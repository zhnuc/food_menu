<script setup>
// 设置: account, family and backup entries. Each row is a plain button that the controller handles.
import UiIcon from '../components/UiIcon.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <div class="settings-list">
    <button :data-action="vm.profileAction"><span>{{ vm.profileLabel }}</span><UiIcon name="arrow" /></button>
    <button data-action="family"><span>家庭成员与邀请</span><UiIcon name="arrow" /></button>
    <button data-action="export"><span>导出菜谱备份</span><UiIcon name="arrow" /></button>
  </div>
  <button v-if="vm.signedIn" class="delete-space-button" data-action="account-logout">退出账号</button>
</template>
