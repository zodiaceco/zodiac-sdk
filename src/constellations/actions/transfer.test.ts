import * as codegen from '@/test/codegen.mock'
import { mockApi } from '@/test/mockApi'
import { describe, expect, it } from 'bun:test'
import { push } from '../commands'
import { constellation } from '../constellation'
import { transfer } from './transfer'

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

describe('transfer', () => {
  it('describes a transfer by the allowance key that caps it', () => {
    // An encoded key here, not a label: `AllowanceSpec` is typed from the
    // published api-types, which still pins `key` to hex. Both forms resolve
    // to the same on-chain key, and the label form types once api-types ships
    // the relaxed schema.
    const allowance = {
      key: '0x757364635f7061796f7574730000000000000000000000000000000000000000',
      refill: 0n,
      maxRefill: 0n,
      period: 0n,
      balance: 0n,
      timestamp: 0n,
    } as const

    expect(
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        to: [WETH],
        allowance,
      })
    ).toEqual({
      label: 'Grant payouts',
      action: {
        type: 'transfer',
        tokens: [USDC],
        to: [WETH],
        allowance:
          '0x757364635f7061796f7574730000000000000000000000000000000000000000',
      },
    })
  })

  it('takes the bridge destination from the recipient nodes', () => {
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )

    expect(
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        bridge: [{ to: [gno.safe['Treasury']], receive: [WETH] }],
      })
    ).toEqual({
      label: 'Grant payouts',
      action: {
        type: 'transfer',
        tokens: [USDC],
        to: [],
        bridge: [
          {
            chain: 100,
            to: ['0x9999000000000000000000000000000000009999'],
            receive: [WETH],
          },
        ],
      },
    })
  })

  it('takes a named chain when the recipients are plain addresses', () => {
    expect(
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        bridge: [{ chain: 42161, to: [WETH], receive: [WETH] }],
      }).action.bridge?.[0].chain
    ).toBe(42161)
  })

  it('refuses a bridge target whose recipient contradicts its chain', () => {
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )

    expect(() =>
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        bridge: [{ chain: 42161, to: [gno.safe['Treasury']], receive: [WETH] }],
      })
    ).toThrow('spans chains "42161" and "100"')
  })

  it('refuses pushing a same-chain recipient that lives on another chain', async () => {
    const { api } = mockApi()
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )
    const eth = constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )
    const safe = eth.safe['GG DAO']

    const roles = eth.roles['New Roles']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: {
        treasury_ops: {
          members: [],
          permissions: [
            transfer({
              label: 'Grant payouts',
              tokens: [USDC],
              to: [gno.safe['Treasury']],
            }),
          ],
        },
      },
    })

    expect(() => push([safe, roles], { api })).toThrow(
      'lives on chain "100", but the role is on chain "1"'
    )
  })

  it('refuses bridging to one chain twice', () => {
    expect(() =>
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        bridge: [
          { chain: 42161, to: [WETH], receive: [WETH] },
          { chain: 42161, to: [USDC], receive: [USDC] },
        ],
      })
    ).toThrow('bridges to chain "42161" twice')
  })

  it('refuses same-chain recipients that span chains', () => {
    const eth = constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )

    expect(() =>
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        to: [eth.safe['GG DAO'], gno.safe['Treasury']],
      })
    ).toThrow('span chains "1" and "100"')
  })

  it("refuses pushing a bridge to the role's own chain", async () => {
    const { api } = mockApi()
    const eth = constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )
    const safe = eth.safe['GG DAO']

    const roles = eth.roles['New Roles']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: {
        treasury_ops: {
          members: [],
          permissions: [
            transfer({
              label: 'Grant payouts',
              tokens: [USDC],
              bridge: [{ to: [safe], receive: [WETH] }],
            }),
          ],
        },
      },
    })

    expect(() => push([safe, roles], { api })).toThrow(
      '"Grant payouts" bridges to chain "1", the role\'s own chain'
    )
  })

  it('refuses a bridge target with no chain to go on', () => {
    expect(() =>
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        bridge: [{ to: [WETH], receive: [WETH] }],
      })
    ).toThrow('needs a `chain`')
  })

  it('takes a node recipient as the address it lives at', () => {
    const eth = constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )

    expect(
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        to: [eth.safe['GG DAO']],
      })
    ).toEqual({
      label: 'Grant payouts',
      action: {
        type: 'transfer',
        tokens: [USDC],
        to: ['0xcccc00000000000000000000000000000000cccc'],
      },
    })
  })

  it('keeps a node recipient that has no address yet', () => {
    const eth = constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )
    const safe = eth.safe['Ops Safe']({ nonce: 0n, threshold: 1, owners: [] })

    expect(
      transfer({ label: 'Rebalance', tokens: [USDC], to: [safe] }).action.to
    ).toEqual([safe])
  })

  it('refuses a bridge recipient that has no address yet', () => {
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )

    expect(() =>
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        bridge: [
          {
            to: [gno.safe['Ops Safe']({ nonce: 0n, threshold: 1, owners: [] })],
            receive: [WETH],
          },
        ],
      })
    ).toThrow('"Ops Safe" has no address yet')
  })

  it('takes an allowance key as a plain label', () => {
    expect(
      transfer({
        label: 'Grant payouts',
        tokens: [USDC],
        to: [WETH],
        allowance: 'usdc_payouts',
      }).action.allowance
    ).toBe('usdc_payouts')
  })
})
