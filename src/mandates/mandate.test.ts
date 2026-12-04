import * as codegen from '@/test/codegen.mock'
import { describe, expect, it } from 'bun:test'
import { mandate } from './mandate'

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

// Loosely typed, to declare what the types refuse and see it refused at runtime.
const declare = (overrides: Record<string, unknown> = {}) =>
  mandate(
    {
      workspace: 'GG',
      label: 'Treasury',
      chain: 1,
      vaults: ['GG DAO'],
      sleeves: {
        liquidity: {
          label: 'Liquidity',
          classes: { stables: { label: 'Stablecoins', planPercent: 60 } },
        },
        growth: {
          label: 'Growth',
          classes: { majors: { label: 'Majors' } },
        },
      },
      counterparties: { circle: { label: 'Circle' } },
      assets: [
        {
          address: USDC,
          label: 'USDC',
          class: 'stables',
          counterparty: 'circle',
        },
        { address: WETH, label: 'WETH', class: 'majors', ownProduct: false },
      ],
      ...overrides,
    } as any,
    { codegen }
  )

describe('mandate', () => {
  it('flattens classes out of their sleeves, referencing each sleeve', () => {
    const { sleeves, classes } = declare()

    expect(sleeves).toEqual([
      { ref: 'liquidity', label: 'Liquidity' },
      { ref: 'growth', label: 'Growth' },
    ])
    expect(classes).toEqual([
      {
        ref: 'stables',
        label: 'Stablecoins',
        sleeve: '$liquidity',
        planPercent: 60,
      },
      { ref: 'majors', label: 'Majors', sleeve: '$growth' },
    ])
  })

  it('references classes and counterparties from assets, lowercasing addresses', () => {
    const { assets, counterparties } = declare()

    expect(counterparties).toEqual([{ ref: 'circle', label: 'Circle' }])
    expect(assets).toEqual([
      {
        address: USDC.toLowerCase() as any,
        label: 'USDC',
        class: '$stables',
        counterparty: '$circle',
      },
      {
        address: WETH.toLowerCase() as any,
        label: 'WETH',
        class: '$majors',
        ownProduct: false,
      },
    ])
  })

  it('resolves vaults by label on the chain of the mandate', () => {
    const { vaults, _mandate } = declare({ vaults: ['GG DAO', 'Treasury'] })

    expect(vaults).toEqual([
      '0xcccc00000000000000000000000000000000cccc',
      '0xeeee00000000000000000000000000000000eeee',
    ])
    expect(_mandate.workspaceId).toBe(codegen.accounts.GG.workspaceId)
  })

  it('resolves the vault of a label on another chain', () => {
    const { vaults } = declare({ chain: 100, vaults: ['Treasury'] })

    expect(vaults).toEqual(['0x9999000000000000000000000000000000009999'])
  })

  it('takes vaults by address', () => {
    const { vaults } = declare({
      vaults: ['0xABCD00000000000000000000000000000000ABCD'],
    })

    expect(vaults).toEqual(['0xabcd00000000000000000000000000000000abcd'])
  })

  it('refuses a vault label the workspace has no safe for', () => {
    expect(() => declare({ vaults: ['Nope'] as any })).toThrow(
      '"Nope" names no safe of workspace "GG" on chain 1'
    )
  })

  it('refuses a safe that is no vault', () => {
    expect(() =>
      mandate(
        {
          workspace: 'Second Space',
          label: 'Ops',
          chain: 1,
          vaults: ['Ops Fund' as never],
          sleeves: {},
          assets: [],
        },
        { codegen }
      )
    ).toThrow('"Ops Fund" is no vault of workspace "Second Space"')
  })

  it('refuses an unknown workspace', () => {
    expect(() => declare({ workspace: 'Nope' as any })).toThrow(
      'Unknown workspace "Nope"'
    )
  })

  it('refuses a class declared in two sleeves', () => {
    expect(() =>
      declare({
        sleeves: {
          a: { label: 'A', classes: { stables: { label: 'Stables' } } },
          b: { label: 'B', classes: { stables: { label: 'Stables' } } },
        },
        assets: [],
      })
    ).toThrow('the class "stables" is declared in the sleeves "a" and "b"')
  })

  it('refuses an asset of an undeclared class', () => {
    expect(() =>
      declare({
        assets: [{ address: USDC, label: 'USDC', class: 'bonds' as any }],
      })
    ).toThrow('the asset "USDC" belongs to the class "bonds"')
  })

  it('refuses an asset of an undeclared counterparty', () => {
    expect(() =>
      declare({
        assets: [
          {
            address: USDC,
            label: 'USDC',
            class: 'stables' as any,
            counterparty: 'tether' as any,
          },
        ],
      })
    ).toThrow('names the counterparty "tether", which is not declared')
  })

  it('refuses a key that is no valid ref', () => {
    expect(() =>
      declare({
        sleeves: { 'not a ref': { label: 'Nope', classes: {} } },
        assets: [],
      })
    ).toThrow('the sleeve "not a ref" is no valid ref')
  })

  it('checks references between entries as you type', () => {
    const typed = () =>
      mandate(
        {
          workspace: 'GG',
          label: 'Treasury',
          chain: 1,
          vaults: [
            'GG DAO',
            // @ts-expect-error a safe of another workspace
            'Ops Fund',
          ],
          sleeves: {
            liquidity: {
              label: 'Liquidity',
              classes: { stables: { label: 'Stablecoins' } },
            },
          },
          counterparties: { circle: { label: 'Circle' } },
          assets: [
            {
              address: USDC,
              label: 'USDC',
              class: 'stables',
              counterparty: 'circle',
            },
            // @ts-expect-error no class of this mandate
            { address: WETH, label: 'WETH', class: 'majors' },
            {
              address: WETH,
              label: 'WETH',
              class: 'stables',
              // @ts-expect-error no counterparty of this mandate
              counterparty: 'tether',
            },
          ],
        },
        { codegen }
      )

    expect(typed).toThrow()
  })
})
