<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import {
  ACTION_LABELS,
  ACTIONS,
  applyPreset,
  CHOICES,
  resetSettings,
  SETTING_RANGES,
  settings,
  type Action,
  type GraphicsPreset,
  type Settings,
} from '../settings/settings.ts'
import SettingSlider from './SettingSlider.vue'
import { keyLabel } from './keyLabels.ts'
import { ui } from './store.ts'

const CATEGORIES = ['VIDEO', 'CONTROLS', 'GAMEPLAY', 'INTERFACE', 'ACCESSIBILITY', 'AUDIO'] as const
const PRESETS: GraphicsPreset[] = ['low', 'medium', 'high', 'custom']
const QUALITIES = {
  antialiasing: 'Antialiasing',
  shadows: 'Shadows of moving things',
  textureQuality: 'Texture quality',
  particles: 'Particles',
} as const
const EFFECTS = {
  ambientOcclusion: 'Ambient occlusion',
  bloom: 'Bloom',
  surfaceDetail: 'Surface relief',
} as const

function customize(change: Partial<Settings>): void {
  Object.assign(settings, change, { preset: 'custom' })
}

const category = ref<(typeof CATEGORIES)[number]>('VIDEO')
const rebinding = ref<Action | null>(null)
const panel = useTemplateRef<HTMLElement>('panel')

function capture(event: KeyboardEvent | MouseEvent): void {
  const action = rebinding.value
  if (!action) return
  event.preventDefault()
  event.stopPropagation()
  rebinding.value = null
  const code = event instanceof KeyboardEvent ? event.code : `Mouse${event.button}`
  if (code === 'Escape') return
  // A key drives one action only: the previous owner takes the old key.
  const owner = ACTIONS.find((other) => settings.bindings[other] === code)
  if (owner) settings.bindings[owner] = settings.bindings[action]
  settings.bindings[action] = code
}

onMounted(() => {
  window.addEventListener('keydown', capture, true)
  window.addEventListener('mousedown', capture, true)
  panel.value?.focus()
})
onUnmounted(() => {
  window.removeEventListener('keydown', capture, true)
  window.removeEventListener('mousedown', capture, true)
})
</script>

<template>
  <div class="settings-backdrop">
    <section ref="panel" class="settings" role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1">
      <header class="settings-header">
        <h2>SETTINGS</h2>
        <button type="button" class="plain" @click="resetSettings">RESET TO DEFAULTS</button>
        <button type="button" class="plain" @click="ui.settingsOpen = false">CLOSE</button>
      </header>
      <nav class="tabs" aria-label="Settings categories">
        <button
          v-for="name in CATEGORIES"
          :key="name"
          type="button"
          :aria-current="category === name"
          @click="category = name"
        >
          {{ name }}
        </button>
      </nav>

      <div v-if="category === 'VIDEO'" class="fields">
        <div class="field">
          <span>Preset</span>
          <div class="choices">
            <button
              v-for="preset in PRESETS"
              :key="preset"
              type="button"
              :aria-pressed="settings.preset === preset"
              @click="applyPreset(preset)"
            >
              {{ preset.toUpperCase() }}
            </button>
          </div>
        </div>
        <SettingSlider
          v-model="settings.fov"
          label="Vertical field of view"
          :range="SETTING_RANGES.fov"
          unit="°"
        />
        <SettingSlider
          v-model="settings.renderScale"
          label="Render resolution"
          :range="SETTING_RANGES.renderScale"
          unit="×"
          @update:model-value="settings.preset = 'custom'"
        />
        <label class="field">
          <span>Lower the resolution to keep 60 FPS</span>
          <input v-model="settings.adaptiveResolution" type="checkbox" />
        </label>
        <label class="field"
          ><span>Show the weapon in hand</span><input v-model="settings.showWeapon" type="checkbox"
        /></label>
        <SettingSlider
          v-model="settings.weaponFov"
          label="Weapon field of view"
          :range="SETTING_RANGES.weaponFov"
          unit="°"
        />
        <div v-for="(label, key) in QUALITIES" :key="key" class="field">
          <span>{{ label }}</span>
          <div class="choices">
            <button
              v-for="choice in CHOICES[key]"
              :key="choice"
              type="button"
              :aria-pressed="settings[key] === choice"
              @click="customize({ [key]: choice })"
            >
              {{ choice.toUpperCase() }}
            </button>
          </div>
        </div>
        <label v-for="(label, key) in EFFECTS" :key="key" class="field">
          <span>{{ label }}</span>
          <input v-model="settings[key]" type="checkbox" @change="settings.preset = 'custom'" />
        </label>
        <label class="field">
          <span>Fog, steam and light beams</span>
          <input v-model="settings.fog" type="checkbox" />
        </label>
        <label class="field">
          <span>Color grading</span>
          <input v-model="settings.colorGrading" type="checkbox" />
        </label>
        <SettingSlider
          v-model="settings.brightness"
          label="Brightness"
          :range="SETTING_RANGES.brightness"
          unit="×"
        />
      </div>

      <div v-else-if="category === 'CONTROLS'" class="fields">
        <SettingSlider
          v-model="settings.sensitivity"
          label="Mouse sensitivity"
          :range="SETTING_RANGES.sensitivity"
        />
        <label class="field"
          ><span>Invert vertical axis</span><input v-model="settings.invertY" type="checkbox"
        /></label>
        <div v-for="action in ACTIONS" :key="action" class="field">
          <span>{{ ACTION_LABELS[action] }}</span>
          <button
            type="button"
            class="binding"
            :class="{ waiting: rebinding === action }"
            @click="rebinding = action"
          >
            {{ rebinding === action ? 'PRESS A KEY' : keyLabel(settings.bindings[action]) }}
          </button>
        </div>
      </div>

      <div v-else-if="category === 'GAMEPLAY'" class="fields">
        <label class="field">
          <span>Automatic bunny hopping while jump is held</span>
          <input v-model="settings.autoBunnyHop" type="checkbox" />
        </label>
        <label class="field">
          <span>Training: every weapon, unlimited ammunition</span>
          <input v-model="settings.fullArsenal" type="checkbox" />
        </label>
        <label class="field">
          <span>Training: no damage taken</span>
          <input v-model="settings.invulnerable" type="checkbox" />
        </label>
        <p class="hint">
          The mouse wheel also changes weapon. Movement values are edited in game from the tuning panel (F2).
        </p>
      </div>

      <div v-else-if="category === 'INTERFACE'" class="fields">
        <label class="field"
          ><span>Speedometer</span><input v-model="settings.showSpeedometer" type="checkbox"
        /></label>
        <label class="field"
          ><span>FPS counter</span><input v-model="settings.showFps" type="checkbox"
        /></label>
        <label class="field"
          ><span>Damage numbers</span><input v-model="settings.showDamageNumbers" type="checkbox"
        /></label>
        <label class="field"
          ><span>Crosshair color</span><input v-model="settings.crosshairColor" type="color"
        /></label>
        <SettingSlider
          v-model="settings.crosshairSize"
          label="Crosshair size"
          :range="SETTING_RANGES.crosshairSize"
          unit="px"
        />
        <SettingSlider
          v-model="settings.crosshairGap"
          label="Crosshair gap"
          :range="SETTING_RANGES.crosshairGap"
          unit="px"
        />
        <SettingSlider
          v-model="settings.crosshairThickness"
          label="Crosshair thickness"
          :range="SETTING_RANGES.crosshairThickness"
          unit="px"
        />
        <SettingSlider
          v-model="settings.crosshairOpacity"
          label="Crosshair opacity"
          :range="SETTING_RANGES.crosshairOpacity"
        />
        <label class="field"
          ><span>Crosshair dot</span><input v-model="settings.crosshairDot" type="checkbox"
        /></label>
      </div>

      <div v-else-if="category === 'ACCESSIBILITY'" class="fields">
        <label class="field"
          ><span>Landing dip</span><input v-model="settings.landingDip" type="checkbox"
        /></label>
        <label class="field"><span>View bob</span><input v-model="settings.viewBob" type="checkbox" /></label>
        <label class="field"
          ><span>Camera roll when strafing</span><input v-model="settings.strafeRoll" type="checkbox"
        /></label>
        <label class="field"
          ><span>Camera falls on death</span><input v-model="settings.deathFall" type="checkbox"
        /></label>
        <label class="field"
          ><span>Weapon bob</span><input v-model="settings.weaponBob" type="checkbox"
        /></label>
        <label class="field"
          ><span>Weapon sway</span><input v-model="settings.weaponSway" type="checkbox"
        /></label>
        <label class="field"
          ><span>Red flash when hurt</span><input v-model="settings.damageFlash" type="checkbox"
        /></label>
        <label class="field">
          <span>Steady lights (no flicker or pulse)</span>
          <input v-model="settings.steadyLights" type="checkbox" />
        </label>
      </div>

      <div v-else class="fields">
        <SettingSlider
          v-model="settings.masterVolume"
          label="Master volume"
          :range="SETTING_RANGES.masterVolume"
        />
        <SettingSlider
          v-model="settings.effectsVolume"
          label="Effects volume"
          :range="SETTING_RANGES.effectsVolume"
        />
        <SettingSlider
          v-model="settings.ambienceVolume"
          label="Ambience volume"
          :range="SETTING_RANGES.ambienceVolume"
        />
        <SettingSlider
          v-model="settings.announcerVolume"
          label="Announcer volume"
          :range="SETTING_RANGES.announcerVolume"
        />
      </div>
    </section>
  </div>
</template>
