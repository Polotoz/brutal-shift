<script setup lang="ts">
const { range, unit = '' } = defineProps<{
  label: string
  range: readonly [number, number, number]
  unit?: string
}>()
const model = defineModel<number>({ required: true })

/** Rounds to the precision of the step, so 0.1 steps never display 8.500000000000002. */
const decimals = (String(range[2]).split('.')[1] ?? '').length

function setTyped(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = input.valueAsNumber
  if (Number.isFinite(value)) model.value = Math.min(range[1], Math.max(range[0], value))
  input.value = model.value.toFixed(decimals)
}
</script>

<template>
  <div class="field">
    <span>{{ label }}</span>
    <div class="slider">
      <input
        v-model.number="model"
        type="range"
        :aria-label="label"
        :min="range[0]"
        :max="range[1]"
        :step="range[2]"
      />
      <input
        type="number"
        :aria-label="`${label}, exact value`"
        :value="model.toFixed(decimals)"
        :min="range[0]"
        :max="range[1]"
        :step="range[2]"
        @change="setTyped"
      />
      <span class="unit">{{ unit }}</span>
    </div>
  </div>
</template>
