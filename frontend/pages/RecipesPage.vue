<script setup>
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import RecipeCard from '../components/RecipeCard.vue';

defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <div class="page-heading">
    <div>
      <h1>{{ vm.chef?'我们的菜谱':'今天想吃什么？' }}</h1>
      <p class="subline">{{ vm.chef?'把喜欢的味道，留在这一本。':'点几道喜欢的，交给今天的主厨。' }}</p>
    </div>
    <UiButton variant="circle" class="circle-button" data-action="add-recipe" aria-label="新增菜谱"><UiIcon name="plus" /></UiButton>
  </div>

  <div class="recipe-tools">
    <UiButton v-if="!vm.chef" variant="tool" data-action="pick-mode" data-mode="pick"><UiIcon name="sparkle" />今天吃什么</UiButton>
    <UiButton variant="tool" data-action="random" :aria-disabled="String(vm.locked)"><UiIcon name="dice" />随机一下</UiButton>
    <UiButton variant="tool" data-action="share-book" :aria-disabled="String(!vm.count)"><UiIcon name="heart" />分享菜单</UiButton>
    <UiButton v-if="vm.history" variant="tool" class="history-button" data-action="jobs" :aria-label="vm.history.dot?'生成记录，有待处理的菜谱':null">
      <UiIcon name="clock" />生成记录
      <i v-if="vm.history.dot" class="history-dot" aria-hidden="true"></i>
    </UiButton>
  </div>

  <button v-if="vm.notice" class="generation-notice" :class="'is-'+vm.notice.tone" data-action="job-detail" :data-id="vm.notice.id">
    <span class="generation-dot" aria-hidden="true"></span>
    <span><strong>{{ vm.notice.title }}</strong><small>{{ vm.notice.detail }}</small></span>
    <UiIcon name="arrow" />
  </button>
  <p v-if="vm.locked" class="lock-note"><UiIcon name="lock" />本餐菜单已固定，可以看做法，暂时不能继续点菜。</p>

  <label class="search-box"><UiIcon name="search" /><input id="recipe-search" type="search" enterkeyhint="search" aria-label="搜索菜谱" autocomplete="off" placeholder="搜菜名或食材…" :value="vm.search"></label>
  <p v-if="vm.parsing" class="import-status">{{ vm.parsing }}</p>

  <div class="list-heading"><span>{{ vm.search?`找到 ${vm.cards.length} 道`:'全部菜谱' }}</span><span>{{ vm.count }} 道收藏</span></div>
  <div id="recipe-results" class="recipe-list">
    <RecipeCard v-for="card in vm.cards" :key="card.id" :card="card" :locked="vm.locked" list />
    <div v-if="!vm.cards.length" class="empty-state">
      <template v-if="vm.search"><h2>还没找到这道菜</h2><p>试试另一个名字，或者自己记一道。</p></template>
      <template v-else><img class="empty-art" :src="'/assets/empty/v1/256/recipes.png'" width="112" height="112" alt="" decoding="async"><h2>菜谱还空着</h2><p>贴一个分享链接，或者写下你的拿手菜。</p><UiButton variant="secondary" class="button-secondary" data-action="add-recipe">添加第一道菜</UiButton></template>
    </div>
  </div>

  <div v-if="vm.meal" class="sticky-meal-link">
    <div><strong>{{ vm.meal.title }}</strong><small>{{ vm.meal.detail }}</small></div>
    <button data-action="nav" data-page="meal">看看这一餐</button>
  </div>
</template>
