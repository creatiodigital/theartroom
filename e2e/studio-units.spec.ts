import { expect, test } from '@playwright/test'

import { lengthText, lengthToCm } from '@/lib/units/lengthField'

/**
 * A size typed in the studio in cm or in inches (owner, 2026-12-14: "for American artists, cm will
 * be difficult"). What is kept is always cm, on the 0.1 cm grid every size uses. No browser.
 */

test('inches are kept as cm, however they are written', () => {
  const cases: [string, string][] = [
    ['24', '61'],
    ['23.6', '59.9'],
    ['23,6', '59.9'],
    ['23 5/8', '60'],
    ['23-5/8', '60'],
    ['5/8', '1.6'],
    ['24"', '61'],
    ['24 in', '61'],
    ['', ''],
  ]
  for (const [typed, cm] of cases) expect(lengthToCm(typed, 'in'), typed).toBe(cm)
})

test('what is no length is never read as one', () => {
  // Left as typed, so the save refuses it: never 2358 in, nor 12 cm read as 12 in.
  for (const typed of ['23 5/0', '12 cm', 'abc', '-5', '1/2/3', '1.2.3', '0']) {
    expect(lengthToCm(typed, 'in'), typed).toBe(typed)
  }
})

test('cm is kept as typed', () => {
  for (const typed of ['60', '60,5', '60.', 'abc', '']) expect(lengthToCm(typed, 'cm')).toBe(typed)
})

test('a field shows the stored cm in the unit chosen, and gives the same inches back', () => {
  expect(lengthText('60', 'cm')).toBe('60')
  expect(lengthText('60', 'in')).toBe('23.6')
  expect(lengthText('61', 'in')).toBe('24')
  expect(lengthText('', 'in')).toBe('')
  expect(lengthText('abc', 'in')).toBe('abc')
  for (let tenths = 1; tenths <= 2000; tenths++) {
    const inches = String(tenths / 10)
    expect(lengthText(lengthToCm(inches, 'in'), 'in')).toBe(inches)
  }
})

test('a border is printed in whole cm', () => {
  expect(lengthToCm('1.2', 'in', 1)).toBe('3')
  expect(lengthToCm('2', 'in', 1)).toBe('5')
})
