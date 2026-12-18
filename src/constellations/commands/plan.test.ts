import * as codegen from '@/test/codegen.mock'
import { mockApi } from '@/test/mockApi'
import { describe, expect, it, mock } from 'bun:test'
import { ApiRequestError } from '../../api'
import { constellation } from '../constellation'
import { ConstellationRejectedError } from './ConstellationRejectedError'
import { plan } from './plan'
import { push } from './push'

describe('plan', () => {
  const setupSafe = '0x12beef35025841efccb77d6ee40df86400fdb4bb'

  const setup = () =>
    constellation({ workspace: 'GG', label: 'test', chain: 1 }, { codegen })

  it('plans what push would apply, without applying it', async () => {
    const nodes = { dao: setup().safe['GG DAO'] }

    const { api: pushApi, lastPayload } = mockApi()
    await push(nodes, { api: pushApi })

    const result = { accounts: [], transactions: [] }
    const planConstellation = mock(() => Promise.resolve(result))
    const applyConstellation = mock()
    const plans = await plan(nodes, {
      api: { planConstellation, applyConstellation } as any,
      setupSafe,
    })

    expect(plans).toEqual([{ label: 'test', ...result }])
    expect(applyConstellation).not.toHaveBeenCalled()
    expect(planConstellation).toHaveBeenCalledWith(expect.any(String), {
      specification: lastPayload().specification,
      setupSafe,
    })
  })

  it('reports what Zodiac refuses, naming each node by its ref', async () => {
    const planConstellation = mock(() =>
      Promise.reject(
        new ApiRequestError('Some roles cannot be deployed as declared', {
          status: 400,
          statusText: 'Bad Request',
          details: {
            issues: [{ path: ['specification', 0, 'roles'], message: 'no' }],
          },
        })
      )
    )

    const error = await plan(
      { dao: setup().safe['GG DAO'] },
      { api: { planConstellation } as any }
    ).catch((error: unknown) => error)

    expect(error).toBeInstanceOf(ConstellationRejectedError)
    expect((error as ConstellationRejectedError).issues).toEqual([
      { path: 'dao ("GG DAO") › roles', message: 'no' },
    ])
  })
})
