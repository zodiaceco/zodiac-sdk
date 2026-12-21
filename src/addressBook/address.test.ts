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
})
