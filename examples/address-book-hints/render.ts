// Writes the address book `zodiac pull` would generate for a sample book, so
// the declarations in `example.ts` show their hints in an editor.
// bun examples/address-book-hints/render.ts
import { writeFileSync } from 'fs'
import { join } from 'path'
import { renderAddressBook } from '../../src/addressBook/codegen'

const { types } = renderAddressBook([
  {
    address: '0xaaaa00000000000000000000000000000000aaaa',
    name: 'Partner treasury',
    chains: [1],
  },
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
  {
    address: '0xcccc00000000000000000000000000000000cccc',
    name: 'Binance deposit',
    chains: 'all',
  },
])

writeFileSync(join(import.meta.dir, 'generated.d.ts'), `${types}\n`)
