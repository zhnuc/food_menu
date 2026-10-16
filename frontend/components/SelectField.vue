<script>
// Ids for the listbox, so aria-controls points at its own options.
let selectSeq=0;
</script>

<script setup>
// Custom select over a hidden native select. The page controller opens, closes
// and selects it by DOM (select-toggle, select-option, syncSelect, closeSelects),
// so the classes and data attributes below are part of that contract. The
// listbox uses the same Konsta menu components the legacy converter produced,
// which the select-* styles in layout.css are written against.
import { computed } from 'vue';
import { kMenuList, kMenuListItem } from 'konsta/vue';
const props=defineProps({
  label:{type:String,required:true},
  name:{type:String,required:true},
  choices:{type:Array,required:true},
  selected:{type:String,default:''},
});
defineOptions({inheritAttrs:false});
const id='select-'+(++selectSeq);
const current=computed(()=>props.choices.find(([value])=>String(value)===String(props.selected)) || props.choices[0]);
const isSelected=value=>String(value)===String(current.value[0]);
</script>

<template>
  <div class="field select-field">
    <span class="field-label">{{ label }}</span>
    <div class="select-control">
      <select :name="name" hidden aria-hidden="true" tabindex="-1" v-bind="$attrs">
        <option v-for="[value,text] in choices" :key="value" :value="value" :selected="isSelected(value)">{{ text }}</option>
      </select>
      <button type="button" class="select-trigger" role="combobox" :aria-label="label" aria-expanded="false" aria-haspopup="listbox" :aria-controls="id" data-action="select-toggle">
        <span class="select-value">{{ current[1] }}</span><span class="chevron" aria-hidden="true"></span>
      </button>
      <k-menu-list :id="id" class="select-options" role="listbox" :aria-label="label+'选项'" :hidden="true" component="div" :outline="false" :inset="false" :dividers="false" data-konsta="menu-list">
        <k-menu-list-item v-for="[value,text] in choices" :key="value" component="li" :title="text" link-component="button" :link-props="{class:'select-option',type:'button',role:'option','aria-selected':String(isSelected(value)),'data-action':'select-option','data-value':value}" content-class="select-option-content" inner-class="select-option-inner" data-konsta="menu-item">
          <template #after><span class="select-option-check" aria-hidden="true">✓</span></template>
        </k-menu-list-item>
      </k-menu-list>
    </div>
  </div>
</template>
