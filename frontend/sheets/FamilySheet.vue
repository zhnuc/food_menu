<script setup>
// 家庭: members, the invite code and the actions to share it or join another household.
import UiButton from '../components/UiButton.vue';
import PrivateImage from '../components/PrivateImage.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.household }} · {{ vm.count }}位成员<br>各自登录账号，一起管理同一个厨房。</p>
  <div v-for="member in vm.members" :key="member.id" class="member-row">
    <div class="avatar">
      <PrivateImage v-if="member.avatar.image" :url="member.avatar.image" :alt="member.avatar.alt" />
      <template v-else>{{ member.avatar.initial }}</template>
    </div>
    <span>{{ member.label }}</span>
    <small>家庭成员</small>
  </div>
  <p class="section-label">家庭邀请码</p>
  <div class="invite-code">{{ vm.invite }}</div>
  <UiButton variant="secondary" class="button-secondary" data-action="copy-invite">复制邀请码</UiButton>
  <p class="hint">把邀请码发给家人，让对方注册自己的账号后加入。邀请码一直有效，不想再让别人加入时可以换一个。</p>
  <button class="text-link" data-action="reset-invite">换一个邀请码</button>
  <UiButton variant="secondary" class="button-secondary" data-action="join-family">加入另一个家庭</UiButton>
</template>
