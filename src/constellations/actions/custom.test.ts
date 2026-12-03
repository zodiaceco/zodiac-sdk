import { describe, expect, it } from 'bun:test'
import { custom } from './custom'

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

describe('custom', () => {
  it('labels a bag of plain permissions', () => {
    const permission = { targetAddress: USDC, selector: '0xa9059cbb' } as const

    expect(custom({ label: 'Bot ops', permissions: [permission] })).toEqual({
      label: 'Bot ops',
      permissions: [permission],
    })
  })
})
