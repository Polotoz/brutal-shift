<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { COMMAND_NAMES, runCommand } from '../debug/commands.ts'
import { commandHost, consoleHistory, consoleLines, ui } from './store.ts'

const line = ref('')
const input = useTemplateRef<HTMLInputElement>('input')
const log = useTemplateRef<HTMLElement>('log')
let recalled = consoleHistory.length

async function submit(): Promise<void> {
  const text = line.value.trim()
  line.value = ''
  if (!text) return
  if (consoleHistory.at(-1) !== text) consoleHistory.push(text)
  recalled = consoleHistory.length
  consoleLines.push(`> ${text}`, runCommand(text, commandHost()))
  consoleLines.splice(0, consoleLines.length - 200)
  await nextTick()
  log.value?.scrollTo(0, log.value.scrollHeight)
}

function recall(step: number): void {
  recalled = Math.max(0, Math.min(consoleHistory.length, recalled + step))
  line.value = consoleHistory[recalled] ?? ''
}

function complete(): void {
  const matches = COMMAND_NAMES.filter((name) => name.startsWith(line.value.toLowerCase()))
  if (matches.length === 1) line.value = `${matches[0]} `
}

/** While the mouse is captured, a click would take the keyboard away from the console. */
const keepFocus = (event: MouseEvent): void => {
  if (document.pointerLockElement) event.preventDefault()
}

onMounted(() => {
  input.value?.focus()
  window.addEventListener('mousedown', keepFocus)
})
onUnmounted(() => window.removeEventListener('mousedown', keepFocus))
</script>

<template>
  <section class="console" aria-label="Developer console">
    <pre ref="log" class="console-log" role="log">{{ consoleLines.join('\n') }}</pre>
    <form class="console-form" @submit.prevent="submit">
      <span aria-hidden="true">&gt;</span>
      <input
        ref="input"
        v-model="line"
        type="text"
        aria-label="Command"
        autocomplete="off"
        spellcheck="false"
        @keydown.up.prevent="recall(-1)"
        @keydown.down.prevent="recall(1)"
        @keydown.tab.prevent="complete"
        @keydown.esc="ui.consoleOpen = false"
      />
    </form>
  </section>
</template>
