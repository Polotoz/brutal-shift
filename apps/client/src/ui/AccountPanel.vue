<script setup lang="ts">
import {
  MODE_IDS,
  MODES,
  PASSWORD_LENGTH,
  type ModeId,
  type ModeRecord,
  type Ranking,
} from '@brutal-shift/shared'
import { onMounted, ref, useTemplateRef, watch } from 'vue'
import {
  account,
  AccountProblem,
  loadProfile,
  loadRanking,
  register,
  removeAccount,
  signIn,
  signOut,
} from '../account/account.ts'
import { settings } from '../settings/settings.ts'
import { ui } from './store.ts'

const panel = useTemplateRef<HTMLElement>('panel')
onMounted(() => panel.value?.focus())

const mode = ref<ModeId>(settings.mode)
const ranking = ref<Ranking>([])
const records = ref<ModeRecord[]>([])
const problem = ref('')
const busy = ref(false)
const isLeaving = ref(false)

const name = ref('')
const password = ref('')

/** Shows what goes wrong, and refuses a second click meanwhile. */
async function attempt(action: () => Promise<void>): Promise<void> {
  if (busy.value) return
  busy.value = true
  problem.value = ''
  try {
    await action()
    password.value = ''
    isLeaving.value = false
  } catch (error) {
    if (!(error instanceof AccountProblem)) console.error(error)
    problem.value = error instanceof AccountProblem ? error.message : 'Something went wrong. Try again.'
  } finally {
    busy.value = false
  }
}

watch(
  mode,
  async (asked) => {
    try {
      const answer = await loadRanking(asked)
      // Another one may have been chosen meanwhile.
      if (mode.value === asked) ranking.value = answer
    } catch (error) {
      ranking.value = []
      problem.value = error instanceof AccountProblem ? error.message : 'Something went wrong. Try again.'
    }
  },
  { immediate: true },
)
watch(
  () => account.token,
  async (token) => {
    records.value = []
    if (!token) return
    try {
      records.value = (await loadProfile()).records
    } catch (error) {
      console.warn('The account could not be read.', error)
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="settings-backdrop">
    <section
      ref="panel"
      class="room-panel statistics"
      role="dialog"
      aria-modal="true"
      aria-label="Rankings"
      tabindex="-1"
    >
      <header class="settings-header">
        <h2>RANKINGS</h2>
        <button type="button" class="plain" @click="ui.accountOpen = false">CLOSE</button>
      </header>
      <div class="fields">
        <p v-if="problem" class="statistics-note problem" role="alert">{{ problem }}</p>

        <form
          v-if="!account.token"
          class="account-form"
          @submit.prevent="attempt(() => signIn(name, password))"
        >
          <label>
            <span>NAME</span>
            <input
              v-model.trim="name"
              type="text"
              required
              minlength="3"
              maxlength="16"
              pattern="[A-Za-z0-9_\-]+"
              title="Letters, digits, - and _"
              autocomplete="username"
              spellcheck="false"
            />
          </label>
          <label>
            <span>PASSWORD, {{ PASSWORD_LENGTH.min }} CHARACTERS OR MORE</span>
            <input
              v-model="password"
              type="password"
              required
              :minlength="PASSWORD_LENGTH.min"
              :maxlength="PASSWORD_LENGTH.max"
              autocomplete="current-password"
            />
          </label>
          <button type="submit" class="plain" :disabled="busy">SIGN IN</button>
          <button
            type="button"
            class="plain"
            :disabled="busy"
            @click="
              ($event.currentTarget as HTMLButtonElement).form!.reportValidity() &&
              attempt(() => register(name, password))
            "
          >
            CREATE ACCOUNT
          </button>
        </form>
        <p v-if="!account.token" class="statistics-note">
          Optional: everything can be played without an account. It keeps your name for you and ranks your
          open matches. Nothing else is stored about you. A forgotten password cannot be recovered.
        </p>

        <template v-else>
          <div class="account-form">
            <strong>{{ account.name }}</strong>
            <button type="button" class="plain" :disabled="busy" @click="attempt(signOut)">SIGN OUT</button>
            <button v-if="!isLeaving" type="button" class="plain" @click="isLeaving = true">
              DELETE ACCOUNT
            </button>
          </div>
          <form
            v-if="isLeaving"
            class="account-form"
            @submit.prevent="attempt(() => removeAccount(password))"
          >
            <label>
              <span>PASSWORD, TO DELETE THE ACCOUNT AND ITS RESULTS FOR GOOD</span>
              <input v-model="password" type="password" required autocomplete="current-password" />
            </label>
            <button type="submit" class="plain" :disabled="busy">DELETE</button>
            <button type="button" class="plain" @click="isLeaving = false">KEEP</button>
          </form>
          <table v-if="records.length > 0">
            <thead>
              <tr>
                <th>YOUR OPEN MATCHES</th>
                <th>MATCHES</th>
                <th>WON</th>
                <th>FRAGS</th>
                <th>DEATHS</th>
                <th>FLAGS</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="record in records" :key="record.mode">
                <th>{{ MODES[record.mode].name }}</th>
                <td>{{ record.matches }}</td>
                <td>{{ record.wins }}</td>
                <td>{{ record.frags }}</td>
                <td>{{ record.deaths }}</td>
                <td>{{ record.captures }}</td>
              </tr>
            </tbody>
          </table>
        </template>

        <div class="choices ranking-modes" role="group" aria-label="Ranking">
          <button
            v-for="id in MODE_IDS"
            :key="id"
            type="button"
            :aria-pressed="mode === id"
            @click="mode = id"
          >
            {{ MODES[id].name }}
          </button>
        </div>
        <p v-if="ranking.length === 0" class="statistics-note">Nobody is ranked in this mode yet.</p>
        <table v-else>
          <thead>
            <tr>
              <th>OPERATOR</th>
              <th>WON</th>
              <th>MATCHES</th>
              <th>FRAGS</th>
              <th>DEATHS</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(line, i) in ranking" :key="line.name" :class="{ own: line.name === account.name }">
              <th>{{ i + 1 }}. {{ line.name }}</th>
              <td>{{ line.wins }}</td>
              <td>{{ line.matches }}</td>
              <td>{{ line.frags }}</td>
              <td>{{ line.deaths }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
