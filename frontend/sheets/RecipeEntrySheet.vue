<script setup>
// 收藏一个新味道: the ways to add a recipe. Each row is a plain button the controller handles.
import UiIcon from '../components/UiIcon.vue';
const entries=[
  {action:'import',icon:'link',title:'贴一个分享链接',detail:'把刷到的美食，变成菜谱'},
  {action:'generate-image',icon:'image',title:'发一张菜谱图片',detail:'识别图片中的食材和做法'},
  {action:'library-browse',icon:'sparkle',title:'从推荐菜里挑',detail:'几百道家常菜，做法已经备好'},
  {action:'manual',icon:'pen',title:'自己写一道菜',detail:'记下你的拿手配方'},
  {action:'generate-text',icon:'sparkle',title:'说说你想做什么',detail:'描述你想做的菜'},
];
</script>

<template>
  <div class="entry-list">
    <button v-for="entry in entries" :key="entry.action" :data-action="entry.action"><span class="entry-symbol"><UiIcon :name="entry.icon" /></span><span><strong>{{ entry.title }}</strong><small>{{ entry.detail }}</small></span><UiIcon name="arrow" /></button>
  </div>
</template>
