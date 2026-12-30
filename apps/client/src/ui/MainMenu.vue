<script setup lang="ts">
import { MAP_IDS, MAPS, MODE_IDS, MODES, parseRoomCode, type OperatorId } from '@brutal-shift/shared'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { account, checkAccount } from '../account/account.ts'
import { invitedTo, LAN_ADDRESS, SERVER_URL } from '../networking/server.ts'
import { CHOICES, settings } from '../settings/settings.ts'
import { enterRoom, play, ui, watchRoom } from './store.ts'

const POLL_MILLISECONDS = 15_000

const version = __BUILD_VERSION__
const portraitOf = (id: OperatorId) => `${import.meta.env.BASE_URL}assets/weapons/${id}-portrait.webp`
const server = ref<'checking' | 'online' | 'offline'>('checking')
/** Some servers keep none. */
const hasAccounts = ref(false)
let timer = 0

const typedCode = ref(invitedTo() ?? '')
const code = computed(() => parseRoomCode(typedCode.value))
const busy = computed(() => ui.connecting || ui.mapLoading)
/** An invitation pasted in the address bar does not reload the page. */
const readInvitation = () => (typedCode.value = invitedTo() ?? typedCode.value)

async function checkServer(): Promise<void> {
  try {
    const response = await fetch(`${SERVER_URL}/health`, { signal: AbortSignal.timeout(3000) })
    server.value = response.ok ? 'online' : 'offline'
    const { accounts } = (await response.json()) as { accounts?: boolean }
    hasAccounts.value = accounts === true
    if (hasAccounts.value) await checkAccount()
  } catch {
    // An unreachable server is an expected state, reported in the status bar.
    server.value = 'offline'
  }
}

onMounted(() => {
  void checkServer()
  timer = window.setInterval(() => void checkServer(), POLL_MILLISECONDS)
  window.addEventListener('hashchange', readInvitation)
})
onUnmounted(() => {
  window.clearInterval(timer)
  window.removeEventListener('hashchange', readInvitation)
})
</script>

<template>
  <main class="menu">
    <header class="menu-header">
      <p class="tag">ARENA PROTOCOL / UNIT 09</p>
      <h1 class="logo">BRUTAL<span class="slashes">//</span><br />SHIFT</h1>
    </header>

    <nav class="menu-nav" aria-label="Main menu">
      <div class="menu-row">
        <button
          class="menu-item primary"
          type="button"
          :disabled="busy"
          @click="enterRoom({ mode: settings.mode })"
        >
          <span>PLAY</span><small>{{ MODES[settings.mode].name }} / ANY OPEN MATCH</small>
        </button>
        <div class="choices" role="group" aria-label="Mode">
          <button
            v-for="id in MODE_IDS"
            :key="id"
            type="button"
            :aria-pressed="settings.mode === id"
            @click="settings.mode = id"
          >
            {{ MODES[id].name }}
          </button>
        </div>
      </div>
      <div class="menu-row">
        <button class="menu-item" type="button" :disabled="busy" @click="play">
          <span>TRAINING</span><small>SOLO / {{ MAPS[settings.trainingMap].name }}</small>
        </button>
        <div class="choices" role="group" aria-label="Training map">
          <button
            v-for="id in MAP_IDS"
            :key="id"
            type="button"
            :disabled="busy"
            :aria-pressed="settings.trainingMap === id"
            @click="settings.trainingMap = id"
          >
            {{ MAPS[id].name }}
          </button>
        </div>
      </div>
      <button class="menu-item" type="button" :disabled="busy" @click="ui.roomPanelOpen = true">
        <span>CREATE ROOM</span><small>PRIVATE / YOUR RULES / BOTS</small>
      </button>
      <form class="menu-join" @submit.prevent="code && enterRoom({ code })">
        <button class="menu-item" type="submit" :disabled="!code || busy">
          <span>JOIN ROOM</span>
        </button>
        <input
          v-model="typedCode"
          class="room-code"
          type="text"
          maxlength="5"
          placeholder="CODE"
          aria-label="Room code"
          spellcheck="false"
          autocomplete="off"
        />
        <button class="menu-item" type="button" :disabled="!code || busy" @click="code && watchRoom(code)">
          <span>WATCH</span>
        </button>
      </form>
      <button class="menu-item" type="button" @click="ui.statisticsOpen = true">
        <span>STATISTICS</span><small>YOUR MATCHES / REPLAYS</small>
      </button>
      <button v-if="hasAccounts" class="menu-item" type="button" @click="ui.accountOpen = true">
        <span>RANKINGS</span
        ><small>{{ account.token ? `SIGNED IN / ${account.name}` : 'OPTIONAL ACCOUNT' }}</small>
      </button>
      <button class="menu-item" type="button" @click="ui.settingsOpen = true">
        <span>SETTINGS</span><small>VIDEO / CONTROLS / AUDIO</small>
      </button>
    </nav>

    <p class="menu-problem" role="alert">
      {{ ui.connecting ? 'Connecting…' : ui.mapLoading ? 'Loading the map…' : ui.roomProblem }}
    </p>

    <div class="identity">
      <p v-if="account.token" class="nickname">
        <span>SIGNED IN AS</span>
        <strong>{{ account.name }}</strong>
      </p>
      <label v-else class="nickname">
        <span>OPERATOR NAME</span>
        <input
          v-model.trim="settings.nickname"
          type="text"
          maxlength="16"
          spellcheck="false"
          autocomplete="off"
        />
      </label>
      <div class="operators" role="group" aria-label="Operator">
        <button
          v-for="id in CHOICES.operator"
          :key="id"
          type="button"
          :aria-pressed="settings.operator === id"
          @click="settings.operator = id"
        >
          <span v-if="id === 'any'" class="any" aria-hidden="true">?</span>
          <img v-else :src="portraitOf(id)" alt="" width="64" height="64" />
          {{ id.toUpperCase() }}
        </button>
      </div>
    </div>

    <footer class="menu-footer">
      <span>BUILD {{ version }}</span>
      <span :class="['server', server]">SERVER {{ server.toUpperCase() }}</span>
      <span v-if="LAN_ADDRESS">LAN PARTY / {{ LAN_ADDRESS }}</span>
      <span>LIVE FEED / {{ MAPS[settings.trainingMap].name }}</span>
    </footer>
  </main>
</template>
