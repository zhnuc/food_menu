<script setup>
// 空间设置 / 再添一个储物空间. Changing the layout re-renders the zone grid in
// place; the controller carries names typed so far into the new layout.
import UiButton from '../components/UiButton.vue';
import SelectField from '../components/SelectField.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <form :data-form="vm.id?'layout':'add-space'" :data-id="vm.id || null">
    <label class="field">空间名字<input name="name" type="text" :defaultValue="vm.name" required maxlength="30"></label>
    <SelectField v-if="!vm.id" label="类型" name="type" :choices="[['fridge','冰箱'],['cupboard','橱柜']]" selected="fridge" />
    <SelectField label="布局" name="layout" :choices="[['four','四格'],['two','上下两层'],['horizontal','左右两侧']]" :selected="vm.layout" data-layout-select />
    <p class="field-label">给每个位置起个名字</p>
    <div id="zone-name-editor">
      <div class="zone-name-grid" :class="vm.layout">
        <label v-for="(zone,i) in vm.zones" :key="i" class="zone-name-cell"><span>{{ zone.position }}</span><input :name="'zone-'+i" :value="zone.value" :placeholder="zone.position" :aria-label="zone.position+'分区名字'" maxlength="30"></label>
      </div>
    </div>
    <p v-if="vm.id" class="hint">减少分区时，多出的食材会移到最后一个分区。</p>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
  <button v-if="vm.id" class="delete-space-button" data-action="delete-space" :data-id="vm.id">删除这个储物空间</button>
</template>
