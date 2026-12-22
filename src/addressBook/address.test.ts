import { describe, expect, it } from 'bun:test'
import { chainAddresses } from './address'
import { renderAddressBook } from './codegen'

const book = renderAddressBook([
  {
    address: '0xbbbb00000000000000000000000000000000bbbb',
    name: 'Ops wallet',
    chains: 'all',
  },
  {
    address: '0xbbbb00000000000000000000000000000000bbbb',
    name: 'Ops wallet (Gnosis)',
    chains: [100],
  },
])

const { names, hidden } = new Function(`return ${book.value}`)()

describe('chainAddresses', () => {
  it('names an address `__proto__` or `constructor` like any other', () => {
    const { names, hidden } = load([
      {
        address: '0xbbbb00000000000000000000000000000000bbbb',
        name: '__proto__',
        chains: 'all',
      },
      {
        address: '0xcccc00000000000000000000000000000000cccc',
        name: 'constructor',
        chains: [1],
      },
    ])
    const eth = chainAddresses(names, hidden, 1)
    const gno = chainAddresses(names, hidden, 100)

    expect(eth['__proto__']).toHaveProperty(
      'address',
      '0xbbbb00000000000000000000000000000000bbbb'
    )
    expect(eth['constructor']).toHaveProperty(
      'address',
      '0xcccc00000000000000000000000000000000cccc'
    )
    expect(gno['constructor']).not.toHaveProperty('address')
  })

  it('refers to a name for every chain', () => {
    expect(chainAddresses(names, hidden, 1)['Ops wallet']).toHaveProperty(
      'address',
      '0xbbbb00000000000000000000000000000000bbbb'
    )
  })

  it('does not offer a name for every chain where the chain has its own', () => {
    expect(chainAddresses(names, hidden, 100)['Ops wallet']).not.toHaveProperty(
      'address'
    )
  })

  it("offers the chain's address where a name for every chain names another", () => {
    const { names, hidden } = load([
      {
        address: '0xbbbb00000000000000000000000000000000bbbb',
        name: 'Treasury',
        chains: 'all',
      },
      {
        address: '0xcccc00000000000000000000000000000000cccc',
        name: 'Treasury',
        chains: [1],
      },
    ])

    expect(chainAddresses(names, hidden, 1)['Treasury']).toHaveProperty(
      'address',
      '0xcccc00000000000000000000000000000000cccc'
    )
  })

  it('does not offer a shared name for every chain where the chain names the address itself', () => {
    const { names, hidden } = load([
      {
        address: '0xbbbb00000000000000000000000000000000bbbb',
        name: 'Dup',
        chains: 'all',
      },
      {
        address: '0xdddd00000000000000000000000000000000dddd',
        name: 'Dup',
        chains: 'all',
      },
      {
        address: '0xdddd00000000000000000000000000000000dddd',
        name: 'Own',
        chains: [1],
      },
    ])

    expect(hidden[1]).toEqual([
      'Dup (0xdddd00000000000000000000000000000000dddd)',
    ])
    expect(
      chainAddresses(names, hidden, 1)[
        'Dup (0xdddd00000000000000000000000000000000dddd)'
      ]
    ).not.toHaveProperty('address')
  })
})

describe('renderAddressBook', () => {
  it('keeps a name from adding tags to or ending its explanation', () => {
    const { types } = renderAddressBook([
      {
        address: '0xbbbb00000000000000000000000000000000bbbb',
        name: 'Ops\n@see evil */ x',
        chains: 'all',
      },
    ])

    expect(types).toContain('“Ops ＠see evil *∕ x” on every chain')
  })
})

function load(entries: Parameters<typeof renderAddressBook>[0]) {
  return new Function(`return ${renderAddressBook(entries).value}`)()
}
