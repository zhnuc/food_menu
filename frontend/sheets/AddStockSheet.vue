<script setup>
// 给厨房添一点: name with icon, how to track it, amount (hidden for staples
// by the controller's trackingMode), and where it goes.
import UiButton from '../components/UiButton.vue';
import SelectField from '../components/SelectField.vue';
import IngredientControl from '../components/IngredientControl.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <form data-form="add-stock">
    <IngredientControl :id="vm.ingredient.id" :value="vm.ingredient.name" :icon-id="vm.ingredient.iconId" :icons="vm.icons" />
    <SelectField label="记录方式" name="tracking" :choices="vm.tracking.choices" :selected="vm.tracking.selected" data-tracking-select />
    <div id="stock-quantity-row" class="field-row">
      <label class="field">增加多少<input name="quantity" type="number" min="0.01" step="any" required inputmode="decimal"></label>
      <SelectField :label="vm.unit.label" :name="vm.unit.name" :choices="vm.unit.choices" :selected="vm.unit.selected" />
    </div>
    <SelectField label="放在哪里" name="location" :choices="vm.location.choices" :selected="vm.location.selected" />
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
</template>
