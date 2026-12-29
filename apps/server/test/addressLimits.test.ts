import { expect, it } from 'vitest'
import { AddressLimits } from '../src/rooms/addressLimits.ts'

const count = (limits: AddressLimits, address: string, now: number): number => {
  let accepted = 0
  while (accepted < 1000 && limits.allows(address, now)) accepted++
  return accepted
}

it('limits the requests of each address, for a minute', () => {
  const limits = new AddressLimits()
  expect(count(limits, '192.0.2.1', 0)).toBe(40)
  expect(count(limits, '192.0.2.2', 0)).toBe(40)
  expect(limits.allows('192.0.2.1', 59_000)).toBe(false)
  expect(limits.allows('192.0.2.1', 61_000)).toBe(true)
})

it('limits the players behind each address until they leave', () => {
  const limits = new AddressLimits()
  for (let i = 0; i < 24; i++) limits.enter('192.0.2.1')
  expect(limits.allows('192.0.2.1', 0)).toBe(false)
  expect(limits.allows('192.0.2.2', 0)).toBe(true)
  limits.leave('192.0.2.1')
  expect(limits.allows('192.0.2.1', 0)).toBe(true)
})

it('does not limit the computer of the server', () => {
  expect(count(new AddressLimits(), '::1', 0)).toBe(1000)
})
