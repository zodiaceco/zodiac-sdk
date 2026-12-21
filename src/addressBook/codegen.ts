import type { ChainId } from '@zodiaceco/api-types'
import type { AddressBookEntry } from './changes'

/**
 * What `zodiac pull` writes for the address book: the entries themselves, for
 * the hints `zodiac push` prints, and three types for the editor.
 *
 * - `names` holds what `eth.address[...]` offers on each chain. `all` holds the
 *   names for every chain; `hidden` lists those a chain shows its own name for
 *   instead.
 * - `shown` says, per name and address, where that name shows, so a
 *   declaration that only repeats it stays quiet.
 * - `hints` carries, per address, the message an editor shows on a
 *   declaration that names it otherwise. JSDoc cannot be computed by a type,
 *   so every message is written out here.
 */
export const renderAddressBook = (entries: readonly AddressBookEntry[]) => {
  const names = {
    all: byName(entries.filter(({ chains }) => chains === 'all')),
    ...Object.fromEntries(
      chainsOf(entries).map((chain) => [
        chain,
        byName(
          entries.filter(
            ({ chains }) => chains !== 'all' && chains.includes(chain)
          )
        ),
      ])
    ),
  }

  return {
    value: `{ entries: ${JSON.stringify(entries)}, names: ${JSON.stringify(names)} }`,
    types: [
      'export declare const addressBook: {',
      '  readonly entries: readonly { readonly address: `0x${string}`; readonly name: string; readonly chains: "all" | readonly number[] }[]',
      '  readonly names: ZodiacAddressBook["names"]',
      '}',
      'declare global {',
      '  interface ZodiacAddressBook {',
      `    names: ${namesType(entries, names)}`,
      `    shown: ${shownType(entries)}`,
      `    hints: ${hintsType(entries)}`,
      '  }',
      '}',
    ].join('\n'),
  }
}

const byName = (entries: readonly AddressBookEntry[]) => {
  const result: Record<string, string> = {}
  const taken = Map.groupBy(entries, ({ name }) => name)

  for (const { name, address } of entries) {
    result[(taken.get(name)?.length ?? 0) > 1 ? `${name} (${address})` : name] =
      address
  }

  return result
}

const chainsOf = (entries: readonly AddressBookEntry[]) =>
  [
    ...new Set(
      entries.flatMap(({ chains }) => (chains === 'all' ? [] : chains))
    ),
  ].toSorted((a, b) => a - b)

const namesType = (
  entries: readonly AddressBookEntry[],
  names: Record<string, Record<string, string>>
) => {
  const chains = chainsOf(entries)
  const hidden = (chain: ChainId) =>
    union(
      entries
        .filter(
          ({ chains, address }) =>
            chains === 'all' &&
            entries.some(
              (other) =>
                other.address === address &&
                other.chains !== 'all' &&
                other.chains.includes(chain)
            )
        )
        .map(({ name }) => JSON.stringify(name))
    )

  return object([
    [
      'all',
      object(
        Object.entries(names.all).map(([name, address]) => [
          name,
          JSON.stringify(address),
        ])
      ),
    ],
    ...chains.map((chain): [string, string] => [
      String(chain),
      object(
        Object.entries(names[chain]).map(([name, address]) => [
          name,
          JSON.stringify(address),
        ])
      ),
    ]),
    ['hidden', object(chains.map((chain) => [String(chain), hidden(chain)]))],
  ])
}

const shownType = (entries: readonly AddressBookEntry[]) =>
  object(
    [...Map.groupBy(entries, ({ name }) => name)].map(([name, named]) => [
      name,
      object(
        [...Map.groupBy(named, ({ address }) => address)].map(
          ([address, own]) => {
            const others = entries.filter(
              (entry) => entry.address === address && entry.name !== name
            )

            return [
              address,
              object([
                [
                  'on',
                  union(
                    own.flatMap(({ chains }) =>
                      chains === 'all' ? [] : chains.map(String)
                    )
                  ),
                ],
                ['every', String(own.some(({ chains }) => chains === 'all'))],
                [
                  'except',
                  union(
                    others.flatMap(({ chains }) =>
                      chains === 'all' ? [] : chains.map(String)
                    )
                  ),
                ],
              ]),
            ]
          }
        )
      ),
    ])
  )

const hintsType = (entries: readonly AddressBookEntry[]) =>
  object(
    [...Map.groupBy(entries, ({ address }) => address)].map(
      ([address, named]) => [
        address,
        `{\n      /** @deprecated ${describeNames(named)} A declaration with another name renames it when pushed. Ignore this if that is what you want, or use the address book's name. */\n      readonly address: ${JSON.stringify(address)}\n    }`,
      ]
    )
  )

const describeNames = (named: readonly AddressBookEntry[]) =>
  `In the address book as ${named
    .toSorted((a, b) => (a.chains === 'all' ? -1 : b.chains === 'all' ? 1 : 0))
    .map(
      ({ name, chains }) =>
        `"${name}" ${chains === 'all' ? 'on every chain' : `on chain ${chains.join(', ')}`}`
    )
    .join(' and ')}.`

const union = (members: readonly string[]) =>
  members.length === 0 ? 'never' : [...new Set(members)].join(' | ')

const object = (props: readonly (readonly [string, string])[]) =>
  props.length === 0
    ? '{}'
    : `{ ${props.map(([key, type]) => `readonly ${JSON.stringify(key)}: ${type}`).join('; ')} }`
