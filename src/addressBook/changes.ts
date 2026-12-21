import type { Address, ChainId } from '@zodiaceco/api-types'

/** Every chain, or these chains. */
export type Chains = 'all' | readonly ChainId[]

/** An entry of the organization's address book, as `zodiac pull` reads it. */
export type AddressBookEntry = {
  readonly address: Lowercase<Address>
  readonly name: string
  readonly chains: Chains
}

/** What code says an address is called. */
export type AddressDeclaration = {
  readonly address: Address
  readonly name: string
  readonly chains: Chains
}

export type NameChange =
  | { readonly kind: 'add'; readonly chain: ChainId | 'all' }
  | {
      readonly kind: 'rename'
      readonly chain: ChainId | 'all'
      readonly from: string
    }
  /** The address shows a name for every chain there, and gets its own. */
  | {
      readonly kind: 'name-on-chain'
      readonly chain: ChainId
      readonly from: string
    }
  /** A chain keeps its own name next to a new name for every chain. */
  | { readonly kind: 'keep'; readonly chain: ChainId; readonly name: string }

/**
 * What importing a declaration changes in the address book, chain by chain.
 * An address shows its name for a chain there, otherwise its name for every
 * chain, as the app's import does. Nothing is listed where the name already
 * shows.
 */
export const describeChanges = (
  book: readonly AddressBookEntry[],
  declaration: AddressDeclaration
): NameChange[] => {
  const entries = book.filter(
    ({ address }) => address === declaration.address.toLowerCase()
  )
  const everyChain = entries.find(({ chains }) => chains === 'all')
  const onChain = (chain: ChainId) =>
    entries.find(({ chains }) => chains !== 'all' && chains.includes(chain))

  if (declaration.chains === 'all') {
    const kept = entries.flatMap(({ name, chains }) =>
      chains === 'all' || name === declaration.name
        ? []
        : chains.map((chain) => ({ kind: 'keep' as const, chain, name }))
    )

    if (everyChain == null) {
      return [{ kind: 'add', chain: 'all' }, ...kept]
    }

    if (everyChain.name === declaration.name) {
      return []
    }

    return [{ kind: 'rename', chain: 'all', from: everyChain.name }, ...kept]
  }

  return declaration.chains.flatMap((chain): NameChange[] => {
    const own = onChain(chain)

    if (own != null) {
      return own.name === declaration.name
        ? []
        : [{ kind: 'rename', chain, from: own.name }]
    }

    if (everyChain == null) {
      return [{ kind: 'add', chain }]
    }

    return everyChain.name === declaration.name
      ? []
      : [{ kind: 'name-on-chain', chain, from: everyChain.name }]
  })
}

/**
 * The hint `zodiac push` prints for a declaration that renames something, or
 * null when it only adds names or changes nothing.
 */
export const describeHint = (
  declaration: AddressDeclaration,
  changes: readonly NameChange[]
): string | null => {
  const lines = changes.flatMap((change) => {
    switch (change.kind) {
      case 'rename':
        return [
          `${on(change.chain)}: renames "${change.from}" to "${declaration.name}".`,
        ]
      case 'name-on-chain':
        return [
          `${on(change.chain)}: shown as "${change.from}", the name for every chain. Names it "${declaration.name}" ${on(change.chain).toLowerCase()} only; other chains keep "${change.from}".`,
        ]
      case 'keep':
        return [`${on(change.chain)}: keeps its own name "${change.name}".`]
      case 'add':
        return []
    }
  })

  if (
    !changes.some(({ kind }) => kind === 'rename' || kind === 'name-on-chain')
  ) {
    return null
  }

  return [
    `${declaration.address} is named otherwise in the address book.`,
    ...lines.map((line) => `  ${line}`),
    `Ignore this if that is what you want, or use the address book's name.`,
  ].join('\n')
}

const on = (chain: ChainId | 'all') =>
  chain === 'all' ? 'On every chain' : `On chain ${chain}`

/**
 * Declarations the address book could not take together: on one chain, an
 * address under two names, or one name for two addresses. `zodiac push`
 * refuses them before sending anything, since no type sees two declarations
 * at once. A name for every chain next to a chain's own name is no
 * contradiction: the chain shows its own.
 */
export const findContradictions = (
  declarations: readonly AddressDeclaration[]
): string[] => {
  const namesOf = new Map<string, Set<string>>()
  const addressesOf = new Map<string, Set<string>>()

  for (const { address, name, chains } of declarations) {
    for (const chain of chains === 'all' ? ['all' as const] : chains) {
      collect(
        namesOf,
        `${address.toLowerCase()} ${on(chain).toLowerCase()}`,
        `"${name}"`
      )
      collect(
        addressesOf,
        `"${name}" ${on(chain).toLowerCase()}`,
        address.toLowerCase()
      )
    }
  }

  return [
    ...contradicting(namesOf, 'is declared as'),
    ...contradicting(addressesOf, 'is declared for'),
  ]
}

const collect = (index: Map<string, Set<string>>, key: string, value: string) =>
  index.set(key, (index.get(key) ?? new Set()).add(value))

const contradicting = (index: Map<string, Set<string>>, verb: string) =>
  [...index]
    .filter(([, values]) => values.size > 1)
    .map(([key, values]) => `${key} ${verb} ${[...values].join(' and ')}.`)
