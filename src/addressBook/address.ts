import type { Address, ChainId } from '@zodiaceco/api-types'
import type { Chains } from './changes'

/** An address named in the address book, or by code. */
export type AddressRef = Readonly<{
  type: 'ADDRESS'
  label: string
  address: Address
  /** Set when code says what the address is called. */
  chains?: Chains
}>

type GeneratedAddressBook = {
  names: { all: {}; hidden: {} }
  shown: {}
  hints: {}
}

// `zodiac pull` augments `ZodiacAddressBook` with the organization's address
// book. Until then it is empty and nothing gets a hint.
type Book = ZodiacAddressBook extends GeneratedAddressBook
  ? ZodiacAddressBook
  : GeneratedAddressBook

type Shown = Book['shown']
type Hints = Book['hints']

type HexAddress = `0x${string}`

type ShownOn = { on: ChainId | never; every: boolean; except: ChainId | never }

/** Whether `name` already shows for the address on every chain declared. */
type Repeats<S extends ShownOn, C> = C extends 'all'
  ? S['every']
  : C extends readonly (infer Chain)[]
    ? [
        Exclude<
          Chain,
          | S['on']
          | (S['every'] extends true ? Exclude<ChainId, S['except']> : never)
        >,
      ] extends [never]
      ? true
      : false
    : false

// Every branch is a lookup or `never`: while TypeScript tries the deprecated
// signature for an address the book does not know, `A` falls back to its
// constraint, and anything that spreads over every address then costs
// seconds per call in a large book.
type Hint<K, A, C> = K extends keyof Shown
  ? A extends keyof Shown[K]
    ? Shown[K][A] extends ShownOn
      ? Repeats<Shown[K][A], C> extends true
        ? { address: never }
        : HintFor<A>
      : HintFor<A>
    : HintFor<A>
  : HintFor<A>

type HintFor<A> = A extends keyof Hints ? Hints[A] : { address: never }

/**
 * Says what an address is called. Pushing stages it in the address book import
 * for review.
 */
export interface DeclareOnChain<K extends string, Ch extends ChainId> {
  /** @deprecated The address book names this address otherwise. Hover `address` to see how. */
  <const A extends HexAddress, const C extends Chains = readonly [Ch]>(
    props: { address: A; chains?: C } & Hint<K, A, C>
  ): AddressRef
  <const A extends HexAddress>(props: {
    address: A
    /** Defaults to the constellation's chain. */
    chains?: Chains
  }): AddressRef
}

export interface Declare<K extends string> {
  /** @deprecated The address book names this address otherwise. Hover `address` to see how. */
  <const A extends HexAddress, const C extends Chains>(
    props: { address: A; chains: C } & Hint<K, A, C>
  ): AddressRef
  <const A extends HexAddress>(props: {
    address: A
    chains: Chains
  }): AddressRef
}

type NamesOn<Ch extends ChainId> = Omit<
  Book['names']['all'],
  Ch extends keyof Book['names']['hidden'] ? Book['names']['hidden'][Ch] : never
> &
  (Ch extends keyof Book['names'] ? Book['names'][Ch] : {})

/** The address book on one chain: names to refer to, and to declare. */
export type ChainAddressAccessor<Ch extends ChainId> = {
  readonly [K in keyof NamesOn<Ch> & string]: AddressRef
} & {
  readonly [K in keyof Shown & string]: DeclareOnChain<K, Ch>
} & { readonly [name: string]: DeclareOnChain<string, Ch> }

/** Names addresses outside a constellation, so the chains are always given. */
export type AddressAccessor = {
  readonly [K in keyof Shown & string]: Declare<K>
} & { readonly [name: string]: Declare<string> }

type Props = { address: Address; chains?: Chains }

type Names = {
  all: Record<string, Address>
  [chain: string]: Record<string, Address>
}

/**
 * Declares names for addresses outside any constellation: an exported
 * declaration is pushed like a node.
 *
 * ```ts
 * export const binance = address['Binance deposit']({ address: '0x…', chains: [1, 100] })
 * ```
 */
export const address: AddressAccessor = new Proxy(
  {},
  {
    get: (_, label) =>
      typeof label === 'string' ? declarer(label, null) : undefined,
  }
) as AddressAccessor

/** `eth.address`: the names on one chain, and declarations defaulting to it. */
export const chainAddresses = <Ch extends ChainId>(
  names: Names,
  hidden: Partial<Record<string, readonly string[]>>,
  chain: Ch
): ChainAddressAccessor<Ch> =>
  new Proxy(
    {},
    {
      get: (_, label) => {
        if (typeof label !== 'string') return undefined

        const known =
          names[chain]?.[label] ??
          (hidden[chain]?.includes(label) ? undefined : names.all[label])

        return Object.assign(
          declarer(label, [chain]),
          known == null ? {} : { type: 'ADDRESS', label, address: known }
        )
      },
    }
  ) as ChainAddressAccessor<Ch>

const declarer =
  (label: string, defaultChains: Chains | null) =>
  ({ address, chains = defaultChains ?? undefined }: Props): AddressRef => {
    if (chains == null) {
      throw new Error(
        `Say on which chains "${label}" is ${address}: add \`chains: [...]\` or \`chains: 'all'\`.`
      )
    }

    return Object.freeze({ type: 'ADDRESS', label, address, chains })
  }
