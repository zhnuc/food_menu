<script setup>
// One meal from menu to table. Buttons keep data-action hooks for the page
// controller; preparation rows keep data-swipe for its left/right gesture.
import { kCard, kChip } from 'konsta/vue';
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';

defineProps({vm:{type:Object,required:true}});
const steps=['选菜','备菜','烹饪','完成'];
</script>

<template>
  <div class="page-heading">
    <div><h1>今天这一餐</h1><p class="subline">想吃的，慢慢变成桌上的。</p></div>
    <span class="meal-state"><UiIcon :name="vm.status==='draft'?'meal':'lock'" />{{ vm.label }}</span>
  </div>
  <ol v-if="vm.step>=0" class="meal-steps" aria-label="这一餐的进度">
    <li v-for="(name,i) in steps" :key="name" :class="{done:i<vm.step,current:i===vm.step}" :aria-current="i===vm.step?'step':null">{{ name }}</li>
  </ol>

  <template v-if="vm.empty">
    <div class="empty-state">
      <img class="empty-art" :src="'/assets/empty/v1/256/meal.png'" width="112" height="112" alt="" decoding="async"><h2>今晚的菜单，还空着</h2><p>去菜谱点几道喜欢的，再一起准备。</p>
      <UiButton variant="primary" class="button-primary" data-action="nav" data-page="recipes">去选菜</UiButton>
    </div>
    <button class="idea-banner" data-action="ideas">
      <span class="idea-mark"><UiIcon name="kitchen" /></span>
      <span><strong>先看看家里能做什么</strong><small>用已有食材，找点灵感</small></span>
      <UiIcon name="arrow" />
    </button>
  </template>

  <template v-else>
    <div v-if="vm.dishes.length" class="meal-summary">
      <div v-for="dish in vm.dishes" :key="dish.id" class="menu-row">
        <span class="menu-dish"><PrivateImage :url="dish.cover" :class="{'dish-illustration':dish.illustration}" width="44" height="44" /></span>
        <div>
          <strong>{{ dish.name }}</strong>
          <span v-if="vm.status==='draft' && vm.chef" class="buy-toggle" role="group" :aria-label="dish.name+'自己做还是外面买'">
            <button data-action="buy" :data-id="dish.id" data-buy="false" :aria-pressed="!dish.buy">自己做</button>
            <button data-action="buy" :data-id="dish.id" data-buy="true" :aria-pressed="dish.buy">外面买</button>
          </span>
          <small v-else-if="vm.status==='draft'">{{ dish.buy?'外面买 · ':'' }}本餐份数可以调整</small>
          <small v-else>{{ dish.buy?'外面买 · ':'' }}{{ dish.servings }} 份 · 菜单已固定</small>
        </div>
        <template v-if="vm.status==='draft'">
          <div class="quantity-stepper">
            <button data-action="servings" :data-id="dish.id" data-delta="-1" :aria-label="'减少'+dish.name+'份数'">−</button>
            <span>{{ dish.servings }}</span>
            <button data-action="servings" :data-id="dish.id" data-delta="1" :aria-label="'增加'+dish.name+'份数'">＋</button>
          </div>
          <button class="remove" data-action="pick" :data-id="dish.id" :aria-label="'移除'+dish.name">×</button>
        </template>
        <UiButton v-else class="text-link" data-action="meal-recipe" :data-id="dish.id">做法</UiButton>
      </div>
    </div>
    <button v-if="vm.dishes.length && ['draft','locked','cooking'].includes(vm.status)" class="meal-share-link" data-action="share-menu">分享本餐菜单 ↗</button>

    <!-- Choosing: what the menu will need, then fix the menu. -->
    <template v-if="vm.status==='draft'">
      <div class="section-label"><h2>这一餐会用到</h2><span>{{ vm.needs.length }} 项食材</span></div>
      <div class="chips"><k-chip v-for="need in vm.needs" :key="need.id" component="span" :outline="false" data-konsta="chip" :class="{'staple-chip':need.staple}">{{ need.label }}</k-chip></div>
      <p class="hint">确认后菜单固定，美食家不再改菜；食材可以慢慢准备。</p>
      <UiButton v-if="vm.chef" variant="primary" class="button-primary" data-action="lock"><UiIcon name="lock" />就做这些，确定菜单</UiButton>
      <k-card v-else component="div" class="storage-note" :content-wrap="false" :raised="false" data-konsta="card">点单已经记下，等主厨确定菜单。</k-card>
    </template>

    <!-- Preparing: shopping gaps, food to prepare, pantry staples, ready food. -->
    <template v-else-if="vm.status==='locked'">
      <div class="section-label"><h2>准备食材</h2><span>已备 {{ vm.prep.done }} / {{ vm.prep.total }}</span></div>
      <div class="progress-track"><span :style="{width:vm.prep.percent+'%'}"></span></div>

      <section v-if="vm.prep.shopping.length" class="shopping-card" aria-label="要买的东西">
        <div class="shopping-heading"><h3><UiIcon name="basket" />要买 · {{ vm.prep.shopping.filter(item=>!item.bought).length }} 项</h3><button class="shopping-copy" data-action="copy-shopping">复制清单</button></div>
        <ul>
          <li v-for="item in vm.prep.shopping" :key="item.name" :class="['tone-'+item.tone,{bought:item.bought}]">
            <button type="button" data-action="shop" :data-name="item.name" :data-bought="String(item.bought)" :aria-pressed="String(item.bought)" :aria-label="(item.bought?'取消勾选 ':'买到了 ')+item.name">
              <span class="shop-box" aria-hidden="true"><UiIcon v-if="item.bought" name="check" /></span><span class="shop-name">{{ item.name }}</span><small>{{ item.detail }}</small>
            </button>
          </li>
        </ul>
        <p v-if="vm.prep.shopping.some(item=>item.bought)" class="shopping-note">勾掉只记一下买到了，回家后右滑补录进厨房。</p>
      </section>

      <template v-if="vm.prep.rows.length">
        <div v-if="vm.chef" class="prepare-guide" aria-label="食材准备方式">
          <div class="prepare-guide-option"><span class="prepare-guide-arrow" aria-hidden="true">←</span><strong>用家里库存</strong><small>已录食材，直接抵扣</small></div>
          <div class="prepare-guide-option"><strong>补录食材</strong><span class="prepare-guide-arrow" aria-hidden="true">→</span><small>家里未录／刚买到</small></div>
        </div>
        <div v-for="row in vm.prep.rows" :key="row.id" class="swipe-shell">
          <div class="swipe-under" aria-hidden="true"><span>补录食材 →</span><span>{{ row.canUse?'← 用家里的':'' }}</span></div>
          <k-card component="article" class="prepare-row" :content-wrap="false" :raised="false" data-konsta="card" :data-need="row.id" :data-swipe="vm.chef?'true':null" :data-can-use="row.canUse?'true':null">
            <div class="prepare-top">
              <span class="food-emoji"><img class="ingredient-image" :src="row.icon" width="32" height="32" alt="" decoding="async"></span>
              <div><strong>{{ row.name }}</strong><small>{{ row.recipes }}</small></div>
              <span class="requirement">{{ row.requirement }}</span>
            </div>
            <p class="stock-hint">
              <template v-if="row.used">这餐已备 <em>{{ row.used }}</em> · </template>
              <template v-if="row.have">家里已记录 <em>{{ row.have }}</em> 可用</template><template v-else>家里还没记录，不代表没有</template>
              <template v-if="row.unknown"> · 有用量未明确</template>
            </p>
            <template v-if="vm.chef">
              <div class="row-actions">
                <UiButton v-if="row.canUse" variant="secondary" data-action="prepare" :data-id="row.id" data-type="left">← 用家里的</UiButton>
                <UiButton :variant="row.canUse?'secondary':'primary'" class="prepare-right" data-action="prepare" :data-id="row.id" data-type="right">{{ row.canUse?'补录一份 →':'刚买到 / 家里有，补录 →' }}</UiButton>
              </div>
              <UiButton v-if="row.unknown" class="text-link" data-action="declare" :data-id="row.id">这项已备好，不记精确用量</UiButton>
            </template>
          </k-card>
        </div>
      </template>

      <template v-if="vm.prep.staples.length">
        <div class="section-label"><h2>调料和常备</h2><span>只记有没有</span></div>
        <div class="staple-list">
          <div v-for="item in vm.prep.staples" :key="item.id" class="staple-row" :class="'is-'+item.status">
            <span class="food-emoji"><img class="ingredient-image" :src="item.icon" width="32" height="32" alt="" decoding="async"></span>
            <div class="staple-copy"><strong>{{ item.name }}<em v-if="item.estimated" class="staple-guess">估计快用完</em></strong><small>{{ item.usage }}</small></div>
            <div v-if="vm.chef" class="staple-status" role="group" :aria-label="item.name+'还有吗'">
              <button v-for="[value,label] in [['full','有'],['low','快没了'],['out','没了']]" :key="value" data-action="staple-status" :data-name="item.name" :data-icon="item.iconId" :data-stock-id="item.stockId || null" :data-status="value" :aria-pressed="String(item.status===value)">{{ label }}</button>
            </div>
            <span v-else class="staple-badge">{{ item.label }}</span>
          </div>
        </div>
      </template>

      <template v-if="vm.prep.ready.length">
        <div class="section-label"><h2>已经备好了</h2><span>{{ vm.prep.ready.length }} 项</span></div>
        <div v-for="row in vm.prep.ready" :key="row.id" class="ready-row" :class="{'is-fresh':row.fresh}"><UiIcon name="check" /><span>{{ row.name }}{{ row.declared?' · 用量未记账':'' }}</span>{{ row.quantity }}</div>
      </template>
      <UiButton v-if="vm.prep.undoId" class="text-link" data-action="undo" :data-id="vm.prep.undoId">撤销最近一次准备操作</UiButton>
      <p class="hint">没准备完也可以开始做饭；未处理的食材不会自动增减库存。</p>
      <template v-if="vm.chef">
        <UiButton variant="primary" class="button-primary" data-action="begin"><UiIcon name="meal" />开始烹饪</UiButton>
        <button class="edit-menu-button" data-action="unlock-meal">改一下菜单</button>
        <button class="cancel-meal-button" data-action="cancel-meal">这餐先不做了</button>
      </template>
    </template>

    <template v-else-if="vm.status==='cooking'">
      <k-card component="div" class="cooking-card" :content-wrap="false" :raised="false" data-konsta="card"><UiIcon name="meal" /><h2>厨房里，正在发生好事</h2><p>慢慢做，热乎乎地端上桌。<br>食材消耗会在完成时记下。</p></k-card>
      <template v-if="vm.chef">
        <UiButton variant="primary" class="button-primary" data-action="finish">做好了，记下这一餐</UiButton>
        <button class="cancel-meal-button" data-action="cancel-meal">这餐先不做了</button>
      </template>
      <p v-else class="hint">等主厨端菜，今天一定很好吃。</p>
    </template>

    <template v-else-if="vm.status==='done'">
      <k-card component="div" class="cooking-card" :content-wrap="false" :raised="false" data-konsta="card"><UiIcon name="heart" /><h2>又一起好好吃了一餐</h2><p>已记进做饭日历。照片可以现在拍，也可以之后补。</p></k-card>
      <PrivateImage v-if="vm.record?.photo" class="photo-preview" :url="vm.record.photo" alt="这餐的成品照片" />
      <div class="button-row">
        <UiButton variant="secondary" class="button-secondary" data-action="photo" :data-id="vm.record?.id"><UiIcon name="camera" />拍照留念</UiButton>
        <UiButton variant="secondary" class="button-secondary" data-action="share-record" :data-id="vm.record?.id">分享这一餐</UiButton>
      </div>
      <UiButton v-if="vm.chef" variant="primary" class="button-primary" data-action="new-meal">安排下一餐</UiButton>
    </template>

    <template v-else>
      <k-card component="div" class="storage-note" :content-wrap="false" :raised="false" data-konsta="card">这餐先放下了。为本餐留出的食材已恢复可用，补录的食材留在厨房。</k-card>
      <UiButton v-if="vm.chef" variant="primary" class="button-primary" data-action="new-meal">重新安排一餐</UiButton>
    </template>
  </template>
</template>
