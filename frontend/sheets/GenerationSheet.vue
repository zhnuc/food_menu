<script setup>
// Generate a recipe from a photo, from the kitchen's ingredients, or from a
// description. The form goes to the controller's generate handler, which
// creates a job and hands over to the review sheet.
import UiButton from '../components/UiButton.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <p class="sheet-note">{{ vm.note }}</p>
  <form data-form="generate" :data-kind="vm.kind">
    <label v-if="vm.kind==='image'" class="field">菜谱图片<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required></label>
    <label v-else-if="vm.kind==='ingredients'" class="field">已有食材<textarea name="ingredients" rows="3" required :value="vm.ingredients"></textarea></label>
    <label class="field">{{ vm.promptLabel }}<textarea name="prompt" rows="3" :required="vm.promptRequired" placeholder="例如：两个人的家常晚饭，少辣…"></textarea></label>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary">开始生成</UiButton>
  </form>
</template>
