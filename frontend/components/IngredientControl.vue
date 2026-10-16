<script setup>
// Ingredient name with an icon picker. The page controller opens the picker
// and applies a choice by DOM (ingredient-toggle, ingredient-select); inputs
// carry only their initial value, so re-rendering a sheet keeps what was typed.
defineProps({
  id:{type:String,required:true},
  name:{type:String,default:'name'},
  iconName:{type:String,default:'iconId'},
  value:{type:String,default:''},
  iconId:{type:String,required:true},
  icons:{type:Array,required:true},
});
const url=id=>window.IngredientIcons.url('','other',id);
</script>

<template>
  <div class="ingredient-control">
    <label class="field-label" :for="id">食材名称</label>
    <div class="ingredient-name-control">
      <span class="selected-ingredient-icon" aria-hidden="true"><img class="ingredient-image" :src="url(iconId)" width="32" height="32" alt="" decoding="async"></span>
      <input :id="id" data-ingredient-name :name="name" :defaultValue="value" required maxlength="50" placeholder="选择食材，或自己填写">
      <input type="hidden" data-ingredient-icon :name="iconName" :defaultValue="iconId">
      <button type="button" data-action="ingredient-toggle" aria-label="选择食材图标" aria-expanded="false" :aria-controls="id+'-options'"><span class="chevron" aria-hidden="true"></span></button>
    </div>
    <div :id="id+'-options'" class="ingredient-options" role="listbox" aria-label="食材图标" hidden>
      <button v-for="item in icons" :key="item.id" type="button" role="option" :aria-selected="String(item.id===iconId)" data-action="ingredient-select" :data-icon="item.id"><img class="ingredient-image" :src="url(item.id)" width="32" height="32" alt="" decoding="async"><span>{{ item.name }}</span></button>
    </div>
  </div>
</template>
