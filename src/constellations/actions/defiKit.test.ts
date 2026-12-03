import { describe, expect, it } from 'bun:test'
import { defikit } from './defiKit'

describe('defiKit', () => {
  it('records a DeFi Kit call without fetching anything', () => {
    expect(
      defikit.aave_v3.deposit({
        label: 'Aave deposits',
        market: 'Core',
        targets: ['WETH'],
      })
    ).toEqual({
      label: 'Aave deposits',
      defiKit: {
        protocol: 'aave_v3',
        verb: 'deposit',
        params: { market: 'Core', targets: ['WETH'] },
      },
    })
  })
})
