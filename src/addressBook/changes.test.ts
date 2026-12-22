import { describe, expect, it } from 'bun:test'
import {
  describeChanges,
  describeHint,
  findContradictions,
  type AddressBookEntry,
} from './changes'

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

describe('findContradictions', () => {
  it('refuses an address declared under two names on one chain', () => {
    expect(
      findContradictions([
        { address, name: 'Partner treasury2', chains: [1] },
        { address, name: 'Partner vault2', chains: [1] },
      ])
    ).toEqual([
      `${address} on chain 1 is declared as "Partner treasury2" and "Partner vault2".`,
    ])
  })

  it('refuses one name for two addresses on one chain', () => {
    const other = '0xbbbb00000000000000000000000000000000bbbb'

    expect(
      findContradictions([
        { address, name: 'Treasury', chains: 'all' },
        { address: other, name: 'Treasury', chains: 'all' },
      ])
    ).toEqual([
      `"Treasury" on every chain is declared for ${address} and ${other}.`,
    ])
  })

  it('accepts the same declaration twice', () => {
    expect(
      findContradictions([
        { address, name: 'N', chains: [1] },
        { address, name: 'N', chains: [1] },
      ])
    ).toEqual([])
  })

  it('accepts one name on different chains for different addresses', () => {
    expect(
      findContradictions([
        { address, name: 'Treasury', chains: [1] },
        {
          address: '0xbbbb00000000000000000000000000000000bbbb',
          name: 'Treasury',
          chains: [100],
        },
      ])
    ).toEqual([])
  })

  it('accepts a chain naming an address otherwise than every chain', () => {
    expect(
      findContradictions([
        { address, name: 'Ops', chains: 'all' },
        { address, name: 'Ops (Gnosis)', chains: [100] },
      ])
    ).toEqual([])
  })
})
