import { address, chainAddresses } from '../../src/addressBook/address'
import type { Members } from '../../src/constellations'

const eth = { address: chainAddresses({ all: {} }, {}, 1) }

// Refers to an entry by its current name.
export const binance = eth.address['Binance deposit']

// Refers to an entry the address book has on this chain only.
export const partner: Members = [eth.address['Partner treasury']]

// A name the address book does not have, used without naming an address:
// error.
export const members: Members = [eth.address['Binance deposit 2']]

// Repeats the address book's name: no hint.
export const same = eth.address['Partner treasury']({
  address: '0xaaaa00000000000000000000000000000000aaaa',
})

// Renames "Partner treasury" on chain 1: struck through, hover `address`.
export const renamed = eth.address['Partner vault']({
  address: '0xaaaa00000000000000000000000000000000aaaa',
})

// The same, with the address checksummed: hint.
export const renamedChecksummed = eth.address['Partner vault']({
  address: '0xAAAA00000000000000000000000000000000aaaa',
})

// Names an address the book does not know: no hint.
export const added = eth.address['New counterparty']({
  address: '0xdddd00000000000000000000000000000000dddd',
})

// "Ops wallet" shows on chain 1 through the name for every chain: no hint.
export const opsOnEth = eth.address['Ops wallet']({
  address: '0xbbbb00000000000000000000000000000000bbbb',
})

// Repeats the name for every chain. Gnosis keeps its own name: no hint.
export const opsEverywhere = address['Ops wallet']({
  address: '0xbbbb00000000000000000000000000000000bbbb',
  chains: 'all',
})

// Renames "Ops wallet" for every chain: hint.
export const operations = address['Operations']({
  address: '0xbbbb00000000000000000000000000000000bbbb',
  chains: 'all',
})

// Gnosis shows its own name, so this gives Gnosis another one: hint.
export const opsOnBoth = address['Ops wallet']({
  address: '0xbbbb00000000000000000000000000000000bbbb',
  chains: [1, 100],
})

// Outside a constellation the chains are always given.
export const opsOnGnosis = address['Ops wallet (Gnosis)']({
  address: '0xbbbb00000000000000000000000000000000bbbb',
  chains: [100],
})
