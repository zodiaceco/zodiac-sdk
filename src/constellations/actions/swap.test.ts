import { describe, expect, it } from 'bun:test'
import { swap } from './swap'

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

describe('swap', () => {
  it('describes a swap by its parameters', () => {
    expect(
      swap({ label: 'Rebalance stables', sell: [USDC], buy: [WETH] })
    ).toEqual({
      label: 'Rebalance stables',
      action: { type: 'swap', sell: [USDC], buy: [WETH] },
    })
  })

  it('describes a swap by the allowance keys that cap each side', () => {
    expect(
      swap({
        label: 'Rebalance stables',
        sell: [USDC],
        buy: [WETH],
        sellAllowance: 'usdc_sell',
        buyAllowance: 'weth_buy',
      })
    ).toEqual({
      label: 'Rebalance stables',
      action: {
        type: 'swap',
        sell: [USDC],
        buy: [WETH],
        sellAllowance: 'usdc_sell',
        buyAllowance: 'weth_buy',
      },
    })
  })

  it('takes the key of an allowance passed to a swap', () => {
    const allowance = {
      key: '0x757364635f73656c6c0000000000000000000000000000000000000000000000',
      refill: 0n,
      maxRefill: 0n,
      period: 0n,
      balance: 0n,
      timestamp: 0n,
    } as const

    expect(
      swap({
        label: 'Rebalance stables',
        sell: [USDC],
        buy: [WETH],
        sellAllowance: allowance,
      }).action
    ).toEqual({
      type: 'swap',
      sell: [USDC],
      buy: [WETH],
      sellAllowance: allowance.key,
    })
  })
})
