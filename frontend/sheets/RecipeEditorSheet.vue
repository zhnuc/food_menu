<script setup>
// 手写 / 编辑一道菜. Rows and steps are keyed draft entries in the controller:
// adding or removing one re-renders in place, so every other row keeps what
// was typed (inputs carry only their initial value).
import UiButton from '../components/UiButton.vue';
import UiIcon from '../components/UiIcon.vue';
import PrivateImage from '../components/PrivateImage.vue';
import SelectField from '../components/SelectField.vue';
import IngredientControl from '../components/IngredientControl.vue';
defineProps({vm:{type:Object,required:true}});
</script>

<template>
  <form data-form="recipe" :data-id="vm.id || null">
    <div id="recipe-cover-preview">
      <div class="recipe-cover-editor">
        <PrivateImage :url="vm.cover.src" :class="{'dish-illustration':vm.cover.illustration}" alt="菜谱封面预览" />
        <div>
          <strong>成品菜封面</strong>
          <p>{{ vm.cover.note }}</p>
          <button type="button" data-action="recipe-cover-upload"><UiIcon name="camera" />{{ vm.cover.photo?'更换照片':'上传照片' }}</button>
          <button v-if="vm.cover.photo" type="button" class="cover-remove" data-action="recipe-cover-remove">移除照片</button>
        </div>
      </div>
    </div>
    <input id="recipe-cover-file" type="file" accept="image/*" hidden>
    <label class="field">菜名<input name="name" type="text" :defaultValue="vm.name" required maxlength="100"></label>

    <div class="ingredient-section-heading"><h3>食材</h3><span>用量不确定可留空</span></div>
    <div id="recipe-ingredient-rows">
      <section v-for="row in vm.ingredients" :key="row.key" class="recipe-ingredient-row" :data-key="row.key" :data-original-index="row.originalIndex">
        <div class="ingredient-row-heading"><span>一种食材</span><button type="button" data-action="ingredient-remove" aria-label="删除这项食材">×</button></div>
        <IngredientControl :id="'ingredient-'+row.key" name="ingredientName" icon-name="ingredientIcon" :value="row.name" :icon-id="row.iconId" :icons="vm.icons" />
        <div class="field-row">
          <label class="field">用量<input name="ingredientQuantity" type="number" :defaultValue="row.quantity" min="0" step="any" inputmode="decimal" placeholder="可留空"></label>
          <SelectField :label="row.unit.label" :name="row.unit.name" :choices="row.unit.choices" :selected="row.unit.selected" />
        </div>
      </section>
    </div>
    <button type="button" class="add-ingredient-button" data-action="ingredient-add"><UiIcon name="plus" />添加一种食材</button>

    <div class="ingredient-section-heading"><h3>制作步骤</h3></div>
    <div id="recipe-step-rows">
      <section v-for="(step,i) in vm.steps" :key="step.key" class="recipe-step-row" :data-key="step.key">
        <div class="ingredient-row-heading"><label class="step-number" :for="'step-'+i">第 {{ i+1 }} 步</label><button type="button" data-action="step-remove" :aria-label="'删除第'+(i+1)+'步'">×</button></div>
        <textarea :id="'step-'+i" name="recipeStep" rows="3" :aria-label="'第'+(i+1)+'步'" placeholder="这一步要怎么做…" :defaultValue="step.text"></textarea>
      </section>
    </div>
    <button type="button" class="add-ingredient-button" data-action="step-add"><UiIcon name="plus" />添加一步</button>
    <p class="form-error" role="alert"></p>
    <UiButton type="submit" variant="primary" class="button-primary" :disabled="vm.cover.busy">确认</UiButton>
  </form>
</template>
