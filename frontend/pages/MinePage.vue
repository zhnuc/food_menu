<script setup>
// 我的: profile, stats, cooking calendar and settings. Calendar month and day
// are controller state; buttons keep data-action hooks for the page controller.
import { kCard } from 'konsta/vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';

defineProps({vm:{type:Object,required:true}});
const weekdays=['一','二','三','四','五','六','日'];
</script>

<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">LITTLE THINGS</p>
      <h1>我的</h1>
      <p class="subline">把每一顿普通的饭，过成日子。</p>
    </div>
  </div>

  <k-card component="div" class="profile-card" :content-wrap="false" :raised="false" data-konsta="card">
    <div class="avatar">
      <PrivateImage v-if="vm.avatar.image" :url="vm.avatar.image" :alt="vm.avatar.alt" />
      <template v-else>{{ vm.avatar.initial }}</template>
    </div>
    <div class="profile-copy">
      <h2>{{ vm.profile.name }}</h2>
      <p>{{ vm.profile.place }} · 当前是{{ vm.profile.role }}</p>
    </div>
    <button class="profile-edit" :data-action="vm.profile.editAction">{{ vm.profile.editLabel }} <UiIcon name="arrow" /></button>
  </k-card>
  <p v-if="vm.sync" class="account-sync-note" role="status">{{ vm.sync }}</p>

  <div class="profile-stats">
    <div><strong>{{ vm.stats.recipes }}</strong><small>喜欢的菜</small></div>
    <div><strong>{{ vm.stats.meals }}</strong><small>一起吃的餐</small></div>
    <div><strong>{{ vm.stats.days }}</strong><small>做饭的日子</small></div>
  </div>

  <section class="cooking-calendar" aria-label="做饭日历">
    <div class="section-label"><h2>做饭日历</h2><span>{{ vm.calendar.count }} 餐</span></div>
    <div class="calendar-month">
      <button data-action="calendar-month" data-delta="-1" aria-label="上个月">‹</button>
      <h3>{{ vm.calendar.title }}</h3>
      <button data-action="calendar-month" data-delta="1" aria-label="下个月">›</button>
    </div>
    <div class="calendar-grid">
      <div class="calendar-weekdays">
        <span v-for="day in weekdays" :key="day">{{ day }}</span>
      </div>
      <div class="calendar-days">
        <span v-for="gap in vm.calendar.leading" :key="'gap-'+gap" class="calendar-gap" aria-hidden="true"></span>
        <button v-for="day in vm.calendar.days" :key="day.date" class="calendar-day" :class="{marked:day.marked,today:day.today}" data-action="calendar-day" :data-date="day.date" :aria-label="day.label" :aria-pressed="String(day.pressed)"><span>{{ day.day }}</span><i aria-hidden="true"></i></button>
      </div>
    </div>
    <div class="calendar-record-heading">
      <h3>{{ vm.calendar.heading }}</h3>
      <button v-if="vm.calendar.selected" data-action="calendar-clear">看整月</button>
      <small v-else>有圆点的日子，记下了一餐</small>
    </div>
    <div class="calendar-records">
      <button v-for="record in vm.calendar.records" :key="record.id" class="record-card" data-action="record" :data-id="record.id">
        <div class="record-date"><strong>{{ record.day }}</strong><small>{{ record.month }} 月</small></div>
        <div><h3>{{ record.title }}</h3><p>{{ record.detail }}</p></div>
        <PrivateImage v-if="record.photo" :url="record.photo" alt="本餐照片" />
        <UiIcon v-else name="arrow" />
      </button>
      <div v-if="!vm.calendar.records.length" class="calendar-empty"><img class="empty-art" :src="'/assets/empty/v1/256/calendar.png'" width="112" height="112" alt="" decoding="async"><p>{{ vm.calendar.emptyText }}</p></div>
    </div>
  </section>

  <div class="settings-list"><button data-action="settings"><span>设置</span><UiIcon name="arrow" /></button></div>
</template>
