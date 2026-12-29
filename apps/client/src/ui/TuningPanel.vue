<script setup lang="ts">
import { DEFAULT_MOVEMENT, MOVEMENT_TUNING_RANGES, type TunableMovementKey } from '@brutal-shift/shared'
import { ref } from 'vue'
import SettingSlider from './SettingSlider.vue'
import { exportTuning, resetTuning, toggleTuning, tuning, TUNING_KEYS } from './store.ts'

const status = ref('')

const label = (key: TunableMovementKey): string => {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase()
  const changed = tuning[key] !== DEFAULT_MOVEMENT[key]
  return `${words[0]!.toUpperCase()}${words.slice(1)}${changed ? ' *' : ''}`
}

async function copyJson(): Promise<void> {
  try {
    await navigator.clipboard.writeText(exportTuning())
    status.value = 'Copied to the clipboard.'
  } catch (error) {
    console.error(error)
    status.value = 'The browser refused clipboard access.'
  }
}

function downloadJson(): void {
  const url = URL.createObjectURL(new Blob([exportTuning()], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: 'movement-tuning.json' }).click()
  URL.revokeObjectURL(url)
  status.value = 'Saved as movement-tuning.json.'
}
</script>

<template>
  <aside class="tuning" aria-label="Movement tuning">
    <header class="settings-header">
      <h2>TUNING</h2>
      <button type="button" class="plain" @click="toggleTuning">CLOSE F2</button>
    </header>
    <SettingSlider
      v-for="key in TUNING_KEYS"
      :key="key"
      v-model="tuning[key]"
      :label="label(key)"
      :range="MOVEMENT_TUNING_RANGES[key]"
    />
    <footer class="tuning-actions">
      <button type="button" class="plain" @click="resetTuning">DEFAULTS</button>
      <button type="button" class="plain" @click="copyJson">COPY JSON</button>
      <button type="button" class="plain" @click="downloadJson">DOWNLOAD</button>
    </footer>
    <p class="hint" role="status">{{ status || 'Applied live. * differs from the default.' }}</p>
  </aside>
</template>
