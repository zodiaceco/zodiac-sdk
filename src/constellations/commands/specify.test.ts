import * as codegen from '@/test/codegen.mock'
import { mockApi } from '@/test/mockApi'
import { describe, expect, it } from 'bun:test'
import { constellation } from '../constellation'
import { push } from './push'
import { specify } from './specify'

describe('specify', () => {
  it('answers what push would apply, per constellation', async () => {
    const eth = constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )
    const nodes = { dao: eth.safe['GG DAO'] }

    const { api, lastPayload } = mockApi()
    await push(nodes, { api })

    expect(specify(nodes)).toEqual([
      { workspaceId: expect.any(String), ...lastPayload() },
    ])
  })
})
