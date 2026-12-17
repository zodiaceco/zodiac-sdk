import * as codegen from '@/test/codegen.mock'
import { mockApi } from '@/test/mockApi'
import { describe, expect, it, mock } from 'bun:test'
import { ApiRequestError } from '../../api'
import { constellation } from '../constellation'
import { check } from './check'
import { ConstellationRejectedError } from './ConstellationRejectedError'
import { push } from './push'

describe('check', () => {
  const setup = () =>
    constellation({ workspace: 'GG', label: 'test', chain: 1 }, { codegen })

  it('has Zodiac check what push would apply, without applying it', async () => {
    const eth = setup()
    const nodes = { dao: eth.safe['GG DAO'] }
    const source = 'https://github.com/gnosisguild/treasury'
    const commit = 'abc123'

    const { api: pushApi, lastPayload } = mockApi()
    await push(nodes, { api: pushApi, source, commit })

    const checkConstellation = mock(() => Promise.resolve({ ok: true }))
    const applyConstellation = mock()
    await check(nodes, {
      api: { checkConstellation, applyConstellation } as any,
      source,
      commit,
    })

    expect(applyConstellation).not.toHaveBeenCalled()
    expect(checkConstellation).toHaveBeenCalledWith(
      expect.any(String),
      lastPayload()
    )
  })

  it('reports what Zodiac refuses, naming each node by its ref', async () => {
    const eth = setup()
    const api = {
      checkConstellation: mock(() =>
        Promise.reject(
          new ApiRequestError(
            'Some roles of this constellation have permissions that cannot be deployed',
            {
              status: 400,
              statusText: 'Bad Request',
              details: {
                issues: [
                  {
                    path: ['specification', 0, 'roles', 'ops'],
                    message: 'not valid',
                  },
                ],
              },
            }
          )
        )
      ),
    } as any

    const error = await check({ dao: eth.safe['GG DAO'] }, { api }).catch(
      (error: unknown) => error
    )

    expect(error).toBeInstanceOf(ConstellationRejectedError)
    expect((error as ConstellationRejectedError).issues).toEqual([
      { path: 'dao ("GG DAO") › roles › ops', message: 'not valid' },
    ])
  })

  it('passes on failures that are not refusals', async () => {
    const eth = setup()
    const api = {
      checkConstellation: mock(() =>
        Promise.reject(
          new ApiRequestError('Internal Server Error', {
            status: 500,
            statusText: 'Internal Server Error',
          })
        )
      ),
    } as any

    await expect(
      check({ dao: eth.safe['GG DAO'] }, { api })
    ).rejects.toBeInstanceOf(ApiRequestError)
  })
})
