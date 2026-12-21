import { describe, expect, it } from 'bun:test'
import { describeChanges, describeHint, type AddressBookEntry } from './changes'

const address = '0xaaaa00000000000000000000000000000000aaaa'

const book = (...entries: Omit<AddressBookEntry, 'address'>[]) =>
  entries.map((entry) => ({ address, ...entry }) as const)

describe('describeChanges', () => {
  it('names an address the book does not know', () => {
    expect(describeChanges([], { address, name: 'N', chains: [1] })).toEqual([
      { kind: 'add', chain: 1 },
    ])
  })

  it('changes nothing where the name already shows', () => {
    expect(
      describeChanges(book({ name: 'N', chains: 'all' }), {
        address,
        name: 'N',
        chains: [1, 100],
      })
    ).toEqual([])
  })

  it('gives a chain its own name next to the name for every chain', () => {
    expect(
      describeChanges(book({ name: 'M', chains: 'all' }), {
        address,
        name: 'N',
        chains: [1],
      })
    ).toEqual([{ kind: 'name-on-chain', chain: 1, from: 'M' }])
  })

  it('renames the name for every chain and keeps the names of single chains', () => {
    expect(
      describeChanges(
        book({ name: 'M', chains: 'all' }, { name: 'G', chains: [100] }),
        { address, name: 'N', chains: 'all' }
      )
    ).toEqual([
      { kind: 'rename', chain: 'all', from: 'M' },
      { kind: 'keep', chain: 100, name: 'G' },
    ])
  })

  it('renames on one chain and adds on another', () => {
    expect(
      describeChanges(book({ name: 'M', chains: [1] }), {
        address,
        name: 'N',
        chains: [1, 100],
      })
    ).toEqual([
      { kind: 'rename', chain: 1, from: 'M' },
      { kind: 'add', chain: 100 },
    ])
  })
})

describe('describeHint', () => {
  it('says nothing about names it only adds', () => {
    const declaration = { address, name: 'N', chains: [1] } as const

    expect(
      describeHint(declaration, describeChanges([], declaration))
    ).toBeNull()
  })

  it('lists what a rename changes per chain', () => {
    const declaration = { address, name: 'N', chains: 'all' } as const

    expect(
      describeHint(
        declaration,
        describeChanges(
          book({ name: 'M', chains: 'all' }, { name: 'G', chains: [100] }),
          declaration
        )
      )
    ).toBe(`${address} is named otherwise in the address book.
  On every chain: renames "M" to "N".
  On chain 100: keeps its own name "G".
Ignore this if that is what you want, or use the address book's name.`)
  })
})
