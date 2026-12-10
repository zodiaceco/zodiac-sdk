import * as codegen from '@/test/codegen.mock'
import { describe, expect, it, mock } from 'bun:test'
import { ApiRequestError } from '../../api'
import type { CodegenData } from '../../codegen'
import { mandate } from '../mandate'
import { MandateRejectedError } from './MandateRejectedError'
import { checkMandates, pushMandates } from './push'
import { specifyMandates } from './specify'

const origin = {
  source: 'https://github.com/gnosisguild/treasury',
  commit: 'abc123',
}

const treasury = (ref?: string) =>
  mandate(
    {
      ref,
      workspace: 'GG',
      label: 'Treasury',
      chain: 1,
      vaults: ['GG DAO'],
      sleeves: {
        liquidity: {
          label: 'Liquidity',
          classes: { stables: { label: 'Stablecoins', planPercent: 60 } },
        },
      },
      assets: [
        {
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          label: 'USDC',
          class: 'stables',
        },
      ],
      caps: {
        stablesCap: {
          label: 'Stablecoins',
          classes: ['stables'],
          measuredAgainst: 'liquidity',
          maxPercent: 80,
          nearLimitPercent: 90,
        },
      },
      floors: {
        buffer: { label: 'Buffer', minUsd: 1_000_000, nearLimitPercent: 110 },
      },
    },
    { codegen }
  )

const refusal = (path: (string | number)[]) =>
  new ApiRequestError('The mandate is not valid', {
    status: 400,
    statusText: 'Bad Request',
    details: { issues: [{ path, message: 'not valid' }] },
  })

const applied = {
  id: 'mandate-id',
  url: 'https://app.zodiac.eco/workspace/x/mandates/list',
  version: 2,
  changed: true,
  verified: false,
}

describe('pushMandates', () => {
  it('applies each mandate to its workspace under the key it is passed as', async () => {
    const applyMandate = mock(() => Promise.resolve(applied))

    const results = await pushMandates(
      { treasury: treasury() },
      { api: { applyMandate } as any, ...origin }
    )

    expect(applyMandate).toHaveBeenCalledWith(codegen.accounts.GG.workspaceId, {
      ref: 'treasury',
      label: 'Treasury',
      chain: 1,
      vaults: ['0xcccc00000000000000000000000000000000cccc'],
      sleeves: [{ ref: 'liquidity', label: 'Liquidity' }],
      classes: [
        {
          ref: 'stables',
          label: 'Stablecoins',
          sleeve: '$liquidity',
          planPercent: 60,
        },
      ],
      counterparties: [],
      assets: [
        {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          label: 'USDC',
          class: '$stables',
        },
      ],
      caps: [
        {
          ref: 'stablesCap',
          label: 'Stablecoins',
          classes: ['$stables'],
          measuredAgainst: '$liquidity',
          maxPercent: 80,
          nearLimitPercent: 90,
        },
      ],
      floors: [
        {
          ref: 'buffer',
          label: 'Buffer',
          minUsd: 1_000_000,
          nearLimitPercent: 110,
        },
      ],
      ...origin,
    })
    expect(results).toEqual([{ ref: 'treasury', ...applied }])
  })

  it('applies a mandate under the ref it declares, whatever it is passed as', async () => {
    const applyMandate = mock(() => Promise.resolve(applied))

    const results = await pushMandates(
      { renamed: treasury('treasury') },
      { api: { applyMandate } as any, ...origin }
    )

    expect(applyMandate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ref: 'treasury' })
    )
    expect(results).toEqual([{ ...applied, ref: 'treasury' }])
  })

  it('takes a list of mandates that each declare their ref', async () => {
    const applyMandate = mock(() => Promise.resolve(applied))

    await pushMandates([treasury('treasury')], {
      api: { applyMandate } as any,
      ...origin,
    })

    expect(applyMandate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ref: 'treasury' })
    )
  })

  it('refuses a mandate in a list without a ref, which would ref it by position', async () => {
    expect(
      pushMandates([treasury()], { api: {} as any, ...origin })
    ).rejects.toThrow('The mandate "Treasury" at index 0 has no ref')
  })

  it('refuses two mandates of a workspace under one ref', async () => {
    expect(
      pushMandates(
        { treasury: treasury(), other: treasury('treasury') },
        { api: {} as any, ...origin }
      )
    ).rejects.toThrow('The ref "treasury" names both "Treasury" and "Treasury"')
  })

  it('refuses a declared ref that is not an identifier', () => {
    expect(() => treasury('not a ref')).toThrow('"not a ref" is no valid ref')
  })

  it('refuses a key that is no valid ref', async () => {
    expect(
      pushMandates({ 'not a ref': treasury() }, { api: {} as any, ...origin })
    ).rejects.toThrow('Invalid ref "not a ref"')
  })

  it('refuses to push a mandate of a workspace nobody pulled', async () => {
    const offline = mandate(
      {
        workspace: 'GG',
        label: 'Treasury',
        chain: 1,
        vaults: ['0xcccc00000000000000000000000000000000cccc'],
        sleeves: {},
        assets: [],
      },
      { codegen: { users: {}, accounts: {} } as CodegenData }
    )

    expect(
      pushMandates({ offline }, { api: {} as any, ...origin })
    ).rejects.toThrow('Run `zodiac pull-org` first')
  })

  it.each([
    [['classes', 0, 'sleeve'], 'classes › stables › sleeve'],
    [['sleeves', 0, 'ref'], 'sleeves › liquidity › ref'],
    [['assets', 0, 'class'], 'assets › "USDC" › class'],
    [['vaults', 0], 'vaults › "GG DAO"'],
    [['caps', 0, 'classes', 0], 'caps › stablesCap › classes › 0'],
    [['floors', 0, 'minUsd'], 'floors › buffer › minUsd'],
    [['classes'], 'classes'],
    [['chain'], 'chain'],
  ])('names the entry at %p the way it is declared', async (path, named) => {
    const api = { applyMandate: mock(() => Promise.reject(refusal(path))) }

    const error = await pushMandates(
      { treasury: treasury() },
      { api: api as any, ...origin }
    ).catch((error: unknown) => error)

    expect(error).toBeInstanceOf(MandateRejectedError)
    expect((error as MandateRejectedError).issues).toEqual([
      { path: named, message: 'not valid' },
    ])
    expect((error as MandateRejectedError).message).toStartWith(
      'Zodiac refused the mandate treasury ("Treasury"). The mandate is not valid'
    )
  })

  it.each([401, 403, 500])(
    'passes on a failure with status %p as it is',
    async (status) => {
      const failure = new ApiRequestError('Nope', {
        status,
        statusText: 'Nope',
      })
      const api = { applyMandate: mock(() => Promise.reject(failure)) }

      expect(
        pushMandates({ treasury: treasury() }, { api: api as any, ...origin })
      ).rejects.toBe(failure)
    }
  )
})

describe('checkMandates', () => {
  it('has Zodiac check what push would apply, without applying it', async () => {
    const applyMandate = mock(() => Promise.resolve(applied))
    await pushMandates(
      { treasury: treasury() },
      { api: { applyMandate } as any, ...origin }
    )

    const checkMandate = mock(() => Promise.resolve({ ok: true }))
    await checkMandates(
      { treasury: treasury() },
      { api: { checkMandate } as any, ...origin }
    )

    expect(checkMandate.mock.calls[0]).toEqual(
      applyMandate.mock.calls[0] as any
    )
  })

  it('reports what Zodiac refuses', async () => {
    const checkMandate = mock(() =>
      Promise.reject(refusal(['classes', 0, 'planPercent']))
    )

    expect(
      checkMandates(
        { treasury: treasury() },
        { api: { checkMandate } as any, ...origin }
      )
    ).rejects.toBeInstanceOf(MandateRejectedError)
  })
})

describe('specifyMandates', () => {
  it('is what push would apply, with the workspace it goes to', async () => {
    const applyMandate = mock(() => Promise.resolve(applied))
    await pushMandates(
      { treasury: treasury() },
      { api: { applyMandate } as any, ...origin }
    )

    const [workspaceId, payload] = applyMandate.mock.calls[0] as any

    expect(specifyMandates({ treasury: treasury() }, origin)).toEqual([
      { workspaceId, ...payload },
    ])
  })
})
