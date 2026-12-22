import type { Address, ChainId } from '@zodiaceco/api-types'
import type { Chains } from './changes'

/** An address named in the address book, or by code. */
export interface AddressRef {
  readonly type: 'ADDRESS'
  readonly label: string
  readonly address: Address
  /** Set when code says what the address is called. */
  readonly chains?: Chains
}

type GeneratedAddressBook = {
  names: { all: {}; hidden: {} }
  shown: {}
  hints: {}
  docs: {}
}

// `zodiac pull` augments `ZodiacAddressBook` with the organization's address
// book. Until then it is empty and nothing gets a hint.
type Book = ZodiacAddressBook extends GeneratedAddressBook
  ? ZodiacAddressBook
  : GeneratedAddressBook

type Shown = Book['shown']
type Hints = Book['hints']
type Docs = Book['docs']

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
        ? never
        : HintFor<A>
      : HintFor<A>
    : HintFor<A>
  : HintFor<A>

type HintDoc<Names, A> = [Names] extends [never]
  ? {}
  : A extends keyof Docs
    ? Docs[A]
    : {}

type HintFor<A> = A extends keyof Hints
  ? Hints[A] extends string
    ? Hints[A]
    : never
  : never

/**
 * A declaration naming an address the address book names otherwise. The
 * editor prints this type in its deprecation hint, so `Names` says how the
 * book names it.
 */
export interface InAddressBookAs<Names extends string, A, C> {
  address: [Names] extends [never] ? never : [C] extends [never] ? never : A
  chains?: C
}

/**
 * Says what an address is called. Pushing stages it in the address book import
 * for review.
 */
export interface DeclareOnChain<K extends string, Ch extends ChainId> {
  /** @deprecated Pushing renames this address in the address book. Ignore this if that is what you want, or use the address book's name. */
  <const A extends HexAddress, const C extends Chains = readonly [Ch]>(
    props: InAddressBookAs<Hint<K, Lowercase<A>, C>, A, C> &
      HintDoc<Hint<K, Lowercase<A>, C>, Lowercase<A>>
  ): AddressRef
  <const A extends HexAddress>(props: {
    address: A
    /** Defaults to the constellation's chain. */
    chains?: Chains
  }): AddressRef
}

export interface Declare<K extends string> {
  /** @deprecated Pushing renames this address in the address book. Ignore this if that is what you want, or use the address book's name. */
  <const A extends HexAddress, const C extends Chains = never>(
    props: InAddressBookAs<Hint<K, Lowercase<A>, C>, A, C> &
      HintDoc<Hint<K, Lowercase<A>, C>, Lowercase<A>>
  ): AddressRef
  <const A extends HexAddress>(props: {
    address: A
    chains: Chains
  }): AddressRef
}

/**
 * A name the address book has on this chain. Its type names the address, so
 * an editor shows it on hover.
 */
export interface InAddressBook<
  K extends string,
  A extends Address,
  Ch extends ChainId,
>
  extends AddressRef, DeclareOnChain<K, Ch> {
  readonly label: K
  readonly address: A
}

/**
 * A name the address book does not have on this chain. It can only be
 * declared: used as an address, it fails with this type's name.
 */
export interface NotInAddressBook<Ch extends ChainId> extends DeclareOnChain<
  string,
  Ch
> {}

/** A name the address book has on other chains only. */
export interface NotOnThisChain<
  K extends string,
  Ch extends ChainId,
> extends DeclareOnChain<K, Ch> {}

type NamesOn<Ch extends ChainId> = Omit<
  Book['names']['all'],
  Ch extends keyof Book['names']['hidden'] ? Book['names']['hidden'][Ch] : never
> &
  (Ch extends keyof Book['names'] ? Book['names'][Ch] : {})

/** The address book on one chain: names to refer to, and to declare. */
export type ChainAddressAccessor<Ch extends ChainId> = {
  readonly [K in keyof NamesOn<Ch> & string]: InAddressBook<
    K,
    NamesOn<Ch>[K] extends Address ? NamesOn<Ch>[K] : Address,
    Ch
  >
} & {
  readonly [K in Exclude<
    keyof Shown & string,
    keyof NamesOn<Ch>
  >]: NotOnThisChain<K, Ch>
} & { readonly [name: string]: NotInAddressBook<Ch> }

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
          ownName(names[chain], label) ??
          (hidden[chain]?.includes(label)
            ? undefined
            : ownName(names.all, label))

        const declare = declarer(label, [chain])

        if (known == null) {
          unknownNames.set(declare, label)
          return declare
        }

        return Object.assign(declare, {
          type: 'ADDRESS',
          label,
          address: known,
        })
      },
    }
  ) as ChainAddressAccessor<Ch>

/** Whether `value` refers to an address by its name in the address book. */
export const isAddressRef = (value: unknown): value is AddressRef =>
  (typeof value === 'object' || typeof value === 'function') &&
  value != null &&
  'type' in value &&
  value.type === 'ADDRESS'

// A name is free text, and may be one every object inherits, like
// `constructor`.
const ownName = (names: Record<string, Address> | undefined, label: string) =>
  names != null && Object.hasOwn(names, label) ? names[label] : undefined

const unknownNames = new WeakMap<object, string>()

/** The name, if `value` is a name the address book does not have, used bare. */
export const findUnknownName = (value: unknown) =>
  typeof value === 'function' ? unknownNames.get(value) : undefined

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
