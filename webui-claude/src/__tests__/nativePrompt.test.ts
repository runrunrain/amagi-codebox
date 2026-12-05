import { expect, it } from 'vitest'
import { nativePromptState, openCodeMenu, openCodeStatus } from '../views/nativeModelMenu'

it('protects existing input when opening the native model picker', () => {
  expect(nativePromptState('codex', ['› unsubmitted'], 0, 2, false)).toBe('occupied')
  expect(nativePromptState('codex', ['› x'], 0, 3, true)).toBe('occupied')
  expect(nativePromptState('codex', ['›', '', 'second line'], 0, 2, true)).toBe('occupied')
  expect(nativePromptState('claudecode', ['❯', '❯ draft', '────────'], 2, 0, true)).toBe('occupied')
  expect(nativePromptState('codex', ['› dim placeholder', '  ? for shortcuts'], 0, 2, true)).toBe('empty')
  expect(nativePromptState('claudecode', ['❯', '────────'], 1, 0, true)).toBe('empty')
})

it('keeps each OpenCode variant bound to its terminal row after sorting effort levels', () => {
  const lines = ['  Select variant                esc', '  Search', '', '  Default', '  high', '  low', '', '', '  ┃ Build · Orchid Fixture · high']
  const background = (y: number) => y > 5 ? -1 : y === 4 ? 200 : 10
  const menu = openCodeMenu(lines, background)
  expect(menu?.rows.map(row => [row.name, row.cell, row.highlighted])).toEqual([
    ['Default', [3, 4], false], ['low', [3, 6], false], ['high', [3, 5], true],
  ])
  expect(openCodeStatus(lines)).toEqual({ model: 'Orchid Fixture', effort: 'high' })
})
