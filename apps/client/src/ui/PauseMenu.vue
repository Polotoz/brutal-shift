<script setup lang="ts">
import { WEAPON_IDS } from '@brutal-shift/shared'
import { ref } from 'vue'
import { inviteLink } from '../networking/server.ts'
import { settings } from '../settings/settings.ts'
import { keyLabel } from './keyLabels.ts'
import { play, quitToMenu, toggleFullscreen, toggleTuning, ui } from './store.ts'

const invitation = ref('COPY INVITE LINK')

async function invite(code: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(inviteLink(code))
    invitation.value = 'LINK COPIED'
  } catch (error) {
    // Browsers only allow it on secure pages: the code itself remains visible.
    console.warn('Could not copy the link.', error)
    invitation.value = `GIVE THE CODE ${code}`
  }
}
</script>

<template>
  <main class="pause">
    <h2 class="pause-title">HOLD</h2>
    <p v-if="ui.room" class="pause-room">
      ROOM <strong>{{ ui.room }}</strong>
      {{ ui.watching ? 'YOU ARE WATCHING' : 'THE OTHERS KEEP PLAYING' }}
    </p>
    <p v-if="ui.lockRefused" class="pause-warning" role="status">
      The browser did not capture the mouse. It needs about a second after Escape: press resume once more.
    </p>
    <nav class="menu-nav" aria-label="Pause menu">
      <button class="menu-item primary" type="button" @click="play"><span>RESUME</span></button>
      <button v-if="ui.room" class="menu-item" type="button" @click="invite(ui.room)">
        <span>{{ invitation }}</span>
      </button>
      <button v-else-if="!ui.watching" class="menu-item" type="button" @click="toggleTuning">
        <span>MOVEMENT TUNING</span><small>F2</small>
      </button>
      <button class="menu-item" type="button" @click="ui.settingsOpen = true"><span>SETTINGS</span></button>
      <button class="menu-item" type="button" @click="toggleFullscreen"><span>FULLSCREEN</span></button>
      <button class="menu-item" type="button" @click="quitToMenu">
        <span>{{ ui.room ? 'LEAVE ROOM' : ui.watching ? 'LEAVE REPLAY' : 'MAIN MENU' }}</span>
      </button>
    </nav>
    <dl class="keys">
      <div>
        <dt>
          {{ keyLabel(settings.bindings.forward) }} {{ keyLabel(settings.bindings.left) }}
          {{ keyLabel(settings.bindings.backward) }} {{ keyLabel(settings.bindings.right) }}
        </dt>
        <dd>Move</dd>
      </div>
      <div>
        <dt>{{ keyLabel(settings.bindings.jump) }}</dt>
        <dd>Jump, hold to bunny hop</dd>
      </div>
      <div>
        <dt>{{ keyLabel(settings.bindings.fire) }}</dt>
        <dd>Fire</dd>
      </div>
      <div>
        <dt>{{ WEAPON_IDS.map((id) => keyLabel(settings.bindings[id])).join(' ') }} / WHEEL</dt>
        <dd>Weapons</dd>
      </div>
      <div>
        <dt>{{ keyLabel(settings.bindings.report) }}</dt>
        <dd>{{ ui.room || ui.watching ? 'Scoreboard' : 'Session report' }}</dd>
      </div>
      <template v-if="!ui.room && !ui.watching">
        <div>
          <dt>{{ keyLabel(settings.bindings.respawn) }}</dt>
          <dd>Next spawn point</dd>
        </div>
        <div>
          <dt>{{ keyLabel('Backquote') }}</dt>
          <dd>Developer console</dd>
        </div>
      </template>
      <div>
        <dt>{{ ui.room || ui.watching ? 'F3 / F4' : 'F2 / F3 / F4' }}</dt>
        <dd>
          {{
            ui.room || ui.watching ? 'Diagnostics / movement data' : 'Tuning / diagnostics / training data'
          }}
        </dd>
      </div>
    </dl>
  </main>
</template>
