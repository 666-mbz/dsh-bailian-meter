import assert from 'node:assert/strict'
import test from 'node:test'
import { isOffPeak, priceFor } from '../lib/meter.js'

test('deepseek-v4.1-flash 命中百炼北京刊例价', () => {
  const price = priceFor('deepseek-v4.1-flash-1017')
  assert.equal(price.exact, true)
  assert.deepEqual(price.hit, [0.02, 0.04])
  assert.deepEqual(price.miss, [1, 2])
  assert.deepEqual(price.out, [4, 8])
})

test('deepseek-v4-pro 使用 Pro 价格档', () => {
  const price = priceFor('deepseek-v4-pro')
  assert.equal(price.exact, true)
  assert.deepEqual(price.hit, [0.45, 0.9])
  assert.deepEqual(price.out, [13.5, 27])
})

test('未知模型回退到 V4.1 Flash 估算并标记', () => {
  const price = priceFor('some-future-model')
  assert.equal(price.exact, false)
  assert.deepEqual(price.miss, [1, 2])
})

test('闲时为北京时间 22:00–08:00', () => {
  // 2026-01-01 14:00 UTC = 22:00 北京时间
  assert.equal(isOffPeak(Date.UTC(2026, 0, 1, 14, 0)), true)
  // 2026-01-01 06:00 UTC = 14:00 北京时间
  assert.equal(isOffPeak(Date.UTC(2026, 0, 1, 6, 0)), false)
  // 2026-01-01 16:00 UTC = 次日 00:00 北京时间
  assert.equal(isOffPeak(Date.UTC(2026, 0, 1, 16, 0)), true)
})