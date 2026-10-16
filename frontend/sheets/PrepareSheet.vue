<script setup>
// Prepare one need from the meal: use what the kitchen has on record (left),
// or record food that was never counted or was just bought (right).
import UiButton from '../components/UiButton.vue';
import SelectField from '../components/SelectField.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.name }} · {{ vm.status }}<br>{{ vm.hint }}<template v-if="vm.unknown"><br>不明确的用量不自动扣库存，可以另标记已备好。</template></p>
  <form data-form="prepare" :data-id="vm.id" :data-type="vm.type">
    <div class="field-row">
      <label class="field">{{ vm.quantityLabel }}<input name="quantity" type="number" :value="vm.preset" min="0.01" step="any" required inputmode="decimal"></label>
      <SelectField v-if="vm.unitField" :label="vm.unitField.label" :name="vm.unitField.name" :choices="vm.unitField.choices" :selected="vm.unitField.selected" />
      <label v-else class="field">单位<input :value="vm.unitText" disabled></label>
    </div>
    <SelectField v-if="vm.place" :label="vm.place.label" :name="vm.place.name" :choices="vm.place.choices" :selected="vm.place.selected" />
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">确认</UiButton>
  </form>
</template>
