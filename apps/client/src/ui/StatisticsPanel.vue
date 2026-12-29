<script setup lang="ts">
import { MAPS, MODES, WEAPON_IDS, WEAPONS } from '@brutal-shift/shared'
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { listReplays, loadReplay } from '../replay/storage.ts'
import { career, refreshCareer, type PlayedMatch } from '../statistics/career.ts'
import { ui, watchReplay } from './store.ts'

const panel = useTemplateRef<HTMLElement>('panel')
onMounted(() => {
  refreshCareer()
  panel.value?.focus()
  void readReplays()
})

/** Times of the matches recorded in this browser. */
const recorded = ref(new Set<number>())
const problem = ref('')

async function readReplays(): Promise<void> {
  try {
    recorded.value = new Set(await listReplays())
  } catch (error) {
    // Some private windows have no storage.
    console.warn('Replays are not available.', error)
    problem.value = 'This browser does not keep replays.'
  }
}

async function saveReplay(at: number): Promise<void> {
  try {
    const address = URL.createObjectURL(await loadReplay(at))
    const name = `brutal-shift-${new Date(at).toISOString().slice(0, 16).replace(/\D/g, '-')}.replay`
    Object.assign(document.createElement('a'), { href: address, download: name }).click()
    // The download reads it a little later.
    setTimeout(() => URL.revokeObjectURL(address), 10_000)
  } catch (error) {
    console.warn('The replay could not be saved.', error)
    problem.value = 'The replay could not be saved.'
  }
}

function openFile({ target }: Event): void {
  const file = target instanceof HTMLInputElement ? target.files?.[0] : undefined
  if (file) void watchReplay(file)
}

const percentage = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-'

function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `${minutes} MIN` : `${Math.floor(minutes / 60)} H ${minutes % 60} MIN`
}

const summary = computed(() => [
  ['MATCHES', career.matches],
  ['WON', `${career.wins} (${percentage(career.wins, career.matches)})`],
  ['FRAGS', career.frags],
  ['DEATHS', career.deaths],
  ['FRAGS PER DEATH', (career.frags / Math.max(1, career.deaths)).toFixed(2)],
  ['ASSISTS', career.assists],
  ['FLAGS', career.captures],
  ['TIME', duration(career.seconds)],
])

const resultOf = ({ won, rank, players, mode }: PlayedMatch): string =>
  MODES[mode].teams || players === 2 ? (won ? 'WON' : 'LOST') : `${rank} / ${players}`
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' })
</script>

<template>
  <div class="settings-backdrop">
    <section
      ref="panel"
      class="room-panel statistics"
      role="dialog"
      aria-modal="true"
      aria-label="Statistics"
      tabindex="-1"
    >
      <header class="settings-header">
        <h2>STATISTICS</h2>
        <button type="button" class="plain" @click="ui.statisticsOpen = false">CLOSE</button>
      </header>
      <div class="fields">
        <p v-if="career.matches === 0" class="statistics-note">
          No match finished yet. Results appear here once a match has ended.
        </p>
        <template v-else>
          <dl class="totals">
            <div v-for="[name, value] in summary" :key="name">
              <dt>{{ name }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
          <table>
            <thead>
              <tr>
                <th>WEAPON</th>
                <th>FRAGS</th>
                <th>DAMAGE</th>
                <th>FIRED</th>
                <th>ACCURACY</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="id in WEAPON_IDS" :key="id">
                <th>{{ WEAPONS[id].name }}</th>
                <td>{{ career.weapons[id].destroyed }}</td>
                <td>{{ career.weapons[id].damage }}</td>
                <td>{{ career.weapons[id].fired }}</td>
                <td>{{ percentage(career.weapons[id].hits, career.weapons[id].fired) }}</td>
              </tr>
            </tbody>
          </table>
          <table>
            <thead>
              <tr>
                <th>LAST MATCHES</th>
                <th>MODE</th>
                <th>MAP</th>
                <th>BOTS</th>
                <th>FRAGS</th>
                <th>DEATHS</th>
                <th>RESULT</th>
                <th>REPLAY</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="match in career.history" :key="match.at">
                <th>{{ dates.format(match.at) }}</th>
                <td>{{ MODES[match.mode].name }}</td>
                <td>{{ MAPS[match.map].name }}</td>
                <td>{{ match.bots }}</td>
                <td>{{ match.frags }}</td>
                <td>{{ match.deaths }}</td>
                <td>{{ resultOf(match) }}</td>
                <td>
                  <template v-if="recorded.has(match.at)">
                    <button type="button" class="plain" @click="watchReplay(loadReplay(match.at))">
                      WATCH
                    </button>
                    <button type="button" class="plain" @click="saveReplay(match.at)">SAVE</button>
                  </template>
                  <template v-else>-</template>
                </td>
              </tr>
            </tbody>
          </table>
        </template>
        <label class="open-replay">
          <span>OPEN A REPLAY FILE</span>
          <input type="file" accept=".replay" @change="openFile" />
        </label>
        <p v-if="problem" class="statistics-note" role="alert">{{ problem }}</p>
        <p class="statistics-note">
          Kept in this browser only, with the replays of the last 10 matches. Matches left before the end do
          not count.
        </p>
      </div>
    </section>
  </div>
</template>
