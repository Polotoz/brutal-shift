<script setup lang="ts">
import { MAPS } from '@brutal-shift/shared'
import { settings } from '../settings/settings.ts'
import AccountPanel from './AccountPanel.vue'
import ConsolePanel from './ConsolePanel.vue'
import MainMenu from './MainMenu.vue'
import PauseMenu from './PauseMenu.vue'
import RoomPanel from './RoomPanel.vue'
import SettingsPanel from './SettingsPanel.vue'
import StatisticsPanel from './StatisticsPanel.vue'
import TuningPanel from './TuningPanel.vue'
import { play, ui } from './store.ts'
</script>

<template>
  <div v-if="ui.screen === 'loading'" class="boot" role="status">
    <p class="boot-title">BRUTAL<span>//</span>SHIFT</p>
    <p class="boot-line">POWERING UP {{ MAPS[settings.trainingMap].name }}</p>
  </div>
  <div v-else-if="ui.screen === 'error'" class="boot" role="alert">
    <p class="boot-title">STARTUP FAILURE</p>
    <p class="boot-line">{{ ui.error }}</p>
    <p class="boot-line">A browser with WebGL 2 and hardware acceleration is required.</p>
  </div>
  <MainMenu
    v-else-if="ui.screen === 'menu'"
    :inert="ui.settingsOpen || ui.roomPanelOpen || ui.statisticsOpen || ui.accountOpen"
  />
  <PauseMenu v-else-if="ui.screen === 'paused'" :inert="ui.settingsOpen" />
  <button v-else-if="ui.screen === 'tuning'" class="recapture" type="button" @click="play">
    CLICK TO CAPTURE THE MOUSE
  </button>
  <TuningPanel v-if="ui.tuningOpen && ui.screen !== 'menu'" />
  <ConsolePanel v-if="ui.consoleOpen" />
  <RoomPanel v-if="ui.roomPanelOpen && ui.screen === 'menu'" />
  <StatisticsPanel v-if="ui.statisticsOpen && ui.screen === 'menu'" />
  <AccountPanel v-if="ui.accountOpen && ui.screen === 'menu'" />
  <SettingsPanel v-if="ui.settingsOpen" />
</template>
