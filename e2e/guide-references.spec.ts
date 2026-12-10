import { expect, test } from '@playwright/test'

import { guideProblems } from '../scripts/guide/references'

/**
 * docs/artist-guide/README.md "Keeping it current", 1: the guide's references can't break quietly.
 * No browser: reads the articles, shots.ts, the pictures and git (scripts/guide/references.ts).
 * `pnpm guide:check` prints the same list, and which articles may be out of date.
 */
test('the guide: every picture, clip, Help link and covers path is there', () => {
  expect(guideProblems()).toEqual([])
})
