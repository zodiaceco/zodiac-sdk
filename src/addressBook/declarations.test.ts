import { describe, expect, it } from 'bun:test'
import { address, chainAddresses } from './address'
import { collectDeclarations } from './declarations'

const ops = '0xaaaa00000000000000000000000000000000aaaa'
const router = '0xbbbb00000000000000000000000000000000bbbb'
const checksummedRouter = '0xBBBB00000000000000000000000000000000bbbb'

describe('collectDeclarations', () => {
  it('takes exported declarations out of the nodes to push', () => {
    const node = { type: 'SAFE', label: 'Treasury' }

    expect(
      collectDeclarations({
        node,
        ops: address['Ops']({ address: ops, chains: 'all' }),
      })
    ).toEqual({
      nodes: { node },
      declarations: [{ address: ops, name: 'Ops', chains: 'all' }],
    })
  })

  it('finds what nodes declare where they use an address', () => {
    const eth = chainAddresses({ all: {} }, {}, 1)
    const roles = {
      type: 'ROLES',
      roles: {
        swap: { members: [eth['Router']({ address: checksummedRouter })] },
      },
    }

    expect(collectDeclarations({ roles }).declarations).toEqual([
      { address: router, name: 'Router', chains: [1] },
    ])
  })

  it('declares nothing where code only refers to a name', () => {
    const eth = chainAddresses({ all: { Ops: ops } }, {}, 1)

    expect(
      collectDeclarations({ safe: { owners: [eth['Ops']] } }).declarations
    ).toEqual([])
  })

  it('lists a declaration made in several places once', () => {
    const eth = chainAddresses({ all: {} }, {}, 1)
    const declare = () => eth['Router']({ address: router })

    expect(
      collectDeclarations({
        a: { owners: [declare()] },
        b: { owners: [declare()] },
      }).declarations
    ).toHaveLength(1)
  })
})
