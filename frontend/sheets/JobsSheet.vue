<script setup>
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">关掉弹窗也会继续生成。整理好的菜谱在这里核对后再收藏。</p>
  <template v-for="group in vm.groups" :key="group.title">
    <div class="job-group-title"><h3>{{ group.title }}</h3><span>{{ group.jobs.length }} 项</span></div>
    <div class="job-list">
      <button v-for="job in group.jobs" :key="job.id" class="job-row" data-action="job-detail" :data-id="job.id">
        <span class="job-kind" :class="'kind-'+job.kind" aria-hidden="true"><UiIcon :name="job.icon" /></span>
        <span class="job-copy"><strong>{{ job.title }}</strong><small>{{ job.meta }}</small></span>
        <span class="job-status" :class="'tone-'+job.tone"><i v-if="job.tone==='running'" aria-hidden="true"></i>{{ job.label }}</span>
      </button>
    </div>
  </template>
  <div v-if="!vm.groups.length" class="jobs-empty">
    <span class="job-kind kind-link" aria-hidden="true"><UiIcon name="clock" /></span>
    <h3>还没有生成过菜谱</h3>
    <p>贴一个小红书、B站或抖音链接，就能整理成一张菜谱卡。</p>
    <UiButton variant="secondary" class="button-secondary" data-action="add-recipe">添加一道菜</UiButton>
  </div>
</template>
