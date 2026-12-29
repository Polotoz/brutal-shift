<script setup lang="ts">
import {
  BOT_SKILL_IDS,
  BOT_SKILLS,
  defaultRules,
  MAPS,
  mapsFor,
  MODE_IDS,
  MODES,
  MUTATOR_IDS,
  MUTATORS,
  RESPAWN_DELAYS,
  type ModeId,
  type MutatorId,
} from '@brutal-shift/shared'
import { computed, onMounted, reactive, useTemplateRef, watch } from 'vue'
import { settings } from '../settings/settings.ts'
import { enterRoom, ui } from './store.ts'

const PLAYER_COUNTS = [2, 4, 6, 8, 10, 12]
const BOT_COUNTS = [0, 1, 3, 5, 7, 9, 11]

const rulesOf = (mode: ModeId) => defaultRules(mode, MODES[mode].maps[0]!)
const rules = reactive(rulesOf(settings.mode))
const mode = computed(() => MODES[rules.mode])
const panel = useTemplateRef<HTMLElement>('panel')

/** Whoever opens the room keeps a seat. */
watch(
  () => rules.maxPlayers,
  (most) => (rules.bots = Math.min(rules.bots, most - 1)),
)

function chooseMode(id: ModeId): void {
  const { bots, botSkill, mutators } = rules
  const chosen = rulesOf(id)
  Object.assign(rules, chosen, { bots: Math.min(bots, chosen.maxPlayers - 1), botSkill, mutators })
}

function toggle(id: MutatorId): void {
  const { mutators } = rules
  rules.mutators = mutators.includes(id) ? mutators.filter((other) => other !== id) : [...mutators, id]
}

onMounted(() => panel.value?.focus())
</script>

<template>
  <div class="settings-backdrop">
    <form
      ref="panel"
      class="room-panel"
      role="dialog"
      aria-modal="true"
      aria-label="New room"
      tabindex="-1"
      @submit.prevent="enterRoom({ rules: { ...rules } })"
    >
      <header class="settings-header">
        <h2>NEW ROOM</h2>
        <button type="button" class="plain" @click="ui.roomPanelOpen = false">CLOSE</button>
      </header>
      <div class="fields">
        <div class="field" role="group" aria-label="Mode">
          <span>Mode</span>
          <div class="choices">
            <button
              v-for="id in MODE_IDS"
              :key="id"
              type="button"
              :aria-pressed="rules.mode === id"
              @click="chooseMode(id)"
            >
              {{ MODES[id].name }}
            </button>
          </div>
        </div>
        <div class="field" role="group" aria-label="Map">
          <span>Map</span>
          <div class="choices">
            <button
              v-for="id in mapsFor(rules.mode)"
              :key="id"
              type="button"
              :aria-pressed="rules.map === id"
              @click="rules.map = id"
            >
              {{ MAPS[id].name }}
            </button>
          </div>
        </div>
        <div v-if="mode.maxPlayers > 2" class="field" role="group" aria-label="Players">
          <span>{{ mode.teams ? 'Team size' : 'Players, at most' }}</span>
          <div class="choices">
            <button
              v-for="count in PLAYER_COUNTS"
              :key="count"
              type="button"
              :aria-pressed="rules.maxPlayers === count"
              @click="rules.maxPlayers = count"
            >
              {{ mode.teams ? `${count / 2} V ${count / 2}` : count }}
            </button>
          </div>
        </div>
        <div class="field" role="group" aria-label="Bots">
          <span>Bots, until people join</span>
          <div class="choices">
            <button
              v-for="count in BOT_COUNTS.filter((n) => n < rules.maxPlayers)"
              :key="count"
              type="button"
              :aria-pressed="rules.bots === count"
              @click="rules.bots = count"
            >
              {{ count }}
            </button>
          </div>
        </div>
        <div v-if="rules.bots > 0" class="field" role="group" aria-label="Bot skill">
          <span>Bot skill</span>
          <div class="choices">
            <button
              v-for="id in BOT_SKILL_IDS"
              :key="id"
              type="button"
              :aria-pressed="rules.botSkill === id"
              @click="rules.botSkill = id"
            >
              {{ BOT_SKILLS[id].name }}
            </button>
          </div>
        </div>
        <label v-if="mode.teams" class="field">
          <span>Friendly fire</span>
          <input v-model="rules.friendlyFire" type="checkbox" />
        </label>
        <div class="field" role="group" aria-label="Mutators">
          <span>Mutators</span>
          <div class="choices">
            <button
              v-for="id in MUTATOR_IDS"
              :key="id"
              type="button"
              :aria-pressed="rules.mutators.includes(id)"
              @click="toggle(id)"
            >
              {{ MUTATORS[id].name }}
            </button>
          </div>
        </div>
        <div class="field" role="group" aria-label="Respawn delay">
          <span>Respawn after, seconds</span>
          <div class="choices">
            <button
              v-for="delay in RESPAWN_DELAYS"
              :key="delay"
              type="button"
              :aria-pressed="rules.respawnDelay === delay"
              @click="rules.respawnDelay = delay"
            >
              {{ delay }}
            </button>
          </div>
        </div>
      </div>
      <button class="menu-item primary" type="submit"><span>OPEN THE ROOM</span></button>
    </form>
  </div>
</template>
