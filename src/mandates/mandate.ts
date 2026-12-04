import type {
  Address,
  ApplyMandatePayload,
  ChainId,
} from '@zodiaceco/api-types'
import type { UUID } from 'crypto'
import {
  findWorkspace,
  loadCodegen,
  type AccountsByLabel,
  type CodegenData,
  type GeneratedCodegen,
} from '../codegen'

/** A class of assets, declared within the sleeve it belongs to. */
export type MandateClassDef = Readonly<{
  label: string
  /** The share of the mandate this class is planned to take, in percent. */
  planPercent?: number
}>

/** A part of a mandate, and the classes of assets it is made of. */
export type MandateSleeveDef = Readonly<{
  label: string
  /** The classes of this sleeve, keyed by ref. A class ref is unique across
   * the whole mandate, not only within its sleeve. */
  classes: Readonly<Record<string, MandateClassDef>>
}>

/** Whoever stands behind an asset, such as its issuer. */
export type MandateCounterpartyDef = Readonly<{ label: string }>

/** A token the mandate covers, on the mandate's chain. */
export type MandateAssetDef<
  ClassRef extends string = string,
  CounterpartyRef extends string = string,
> = Readonly<{
  /** The token's address. Checksummed or lowercase. */
  address: Address
  label: string
  /** The class it belongs to, by the key it is declared under. */
  class: ClassRef
  /** Whoever stands behind it, by the key it is declared under. */
  counterparty?: CounterpartyRef
  /** Whether it is a product of the organization itself. */
  ownProduct?: boolean
}>

type Sleeves = Readonly<Record<string, MandateSleeveDef>>
type Counterparties = Readonly<Record<string, MandateCounterpartyDef>>

type ClassRefs<S extends Sleeves> = {
  [K in keyof S]: keyof S[K]['classes'] & string
}[keyof S]

type SafeEntries<
  C extends CodegenData,
  W extends keyof C['accounts'],
  Ch extends ChainId,
> = Ch extends keyof C['accounts'][W]['safes']
  ? NonNullable<C['accounts'][W]['safes'][Ch]>
  : {}

/**
 * The labels of the workspace's vaults on `Ch`. Until `pull-org` has run, the
 * accounts are not known as literals, and any label is accepted — and checked
 * when the mandate is declared.
 */
type VaultLabel<
  C extends CodegenData,
  W extends keyof C['accounts'],
  Ch extends ChainId,
> = string extends keyof SafeEntries<C, W, Ch>
  ? string
  : {
      [K in keyof SafeEntries<C, W, Ch>]: SafeEntries<C, W, Ch>[K] extends {
        vault: true
      }
        ? K
        : never
    }[keyof SafeEntries<C, W, Ch>] &
      string

type MandateOpts<
  C extends CodegenData,
  W extends keyof C['accounts'] & string,
  Ch extends ChainId,
  S extends Sleeves,
  Cp extends Counterparties,
> = {
  /**
   * What identifies the mandate within its workspace: pushing the same ref
   * again updates it. Defaults to the name it is pushed under — its export
   * name, or its key in the object passed to `pushMandates()`. Set it to keep
   * the mandate's identity when that name changes.
   */
  ref?: string
  /** The workspace whose vaults the mandate governs. */
  workspace: W
  /** Human-readable name of the mandate. It can change between pushes: the
   * mandate is identified by the ref it is pushed under. */
  label: string
  /** The chain its vaults and assets live on. A mandate cannot change it. */
  chain: Ch
  /** The value in USD from which a transaction is screened. */
  screeningThreshold?: number
  /**
   * The vaults of the workspace the mandate governs, on `chain`: by label, as
   * `pull-org` knows them, or by address. A vault is governed by one mandate
   * at most.
   */
  vaults: readonly (VaultLabel<C, W, Ch> | Address)[]
  /** The parts of the mandate, keyed by ref, each with its classes. */
  sleeves: S
  /** Whoever stands behind the assets, keyed by ref. */
  counterparties?: Cp
  /** The tokens the mandate covers. */
  assets: readonly MandateAssetDef<
    NoInfer<ClassRefs<S>>,
    NoInfer<keyof Cp & string>
  >[]
}

type MandateInternalOpts<C extends CodegenData> = {
  /** Injected codegen data (used for testing). */
  codegen?: C
}

/** What a mandate says, as the API takes it, before it is given a ref and a
 * source to push from. */
export type MandateSpecification = Omit<
  ApplyMandatePayload,
  'ref' | 'source' | 'commit'
>

/** A mandate declared with {@link mandate}, ready to be pushed. */
export type Mandate = Readonly<MandateSpecification> & {
  /** @internal */
  readonly _mandate: MandateMeta
}

/** @internal */
export type MandateMeta = {
  workspaceId: UUID
  /** The ref it was declared with, which wins over the name it is pushed
   * under. */
  ref?: string
  /** Each vault as it was declared — by label or address — to name it by. */
  declaredVaults: readonly string[]
}

/**
 * What a ref may be spelled like: a JavaScript identifier, so that sleeves,
 * classes and counterparties keep the keys they are declared under.
 */
const IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_$]*$/

const isAddress = (value: string): value is Address =>
  /^0x[0-9a-fA-F]{40}$/.test(value)

/**
 * Declares a mandate for vaults of one workspace on one chain: the sleeves it
 * is split into, the classes of assets each sleeve holds, and the tokens that
 * belong to each class.
 *
 * Every sleeve, class and counterparty is identified by the key it is declared
 * under, and assets name their class and counterparty by those keys — checked
 * as you type.
 *
 * ```ts
 * export const treasury = mandate({
 *   workspace: 'GG',
 *   label: 'Treasury',
 *   chain: 1,
 *   vaults: ['GG DAO'],
 *   sleeves: {
 *     liquidity: {
 *       label: 'Liquidity',
 *       classes: { stables: { label: 'Stablecoins', planPercent: 60 } },
 *     },
 *   },
 *   counterparties: { circle: { label: 'Circle' } },
 *   assets: [
 *     {
 *       address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
 *       label: 'USDC',
 *       class: 'stables',
 *       counterparty: 'circle',
 *     },
 *   ],
 * })
 * ```
 *
 * Push it with {@link pushMandates}, or `zodiac mandate push`, where the name
 * it is exported under becomes its ref.
 */
export function mandate<
  const C extends CodegenData = GeneratedCodegen,
  const W extends keyof C['accounts'] & string = keyof C['accounts'] & string,
  const Ch extends ChainId = ChainId,
  const S extends Sleeves = Sleeves,
  const Cp extends Counterparties = {},
>(
  opts: MandateOpts<C, W, Ch, S, Cp>,
  internal?: MandateInternalOpts<C>
): Mandate {
  const codegen: CodegenData = internal?.codegen ?? loadCodegen()
  const ws = findWorkspace(codegen, opts.workspace)
  const fail = (message: string): never => {
    throw new Error(`Mandate "${opts.label}": ${message}`)
  }

  if (opts.ref != null && !IDENTIFIER.test(opts.ref)) {
    fail(
      `"${opts.ref}" is no valid ref: a ref is a JavaScript identifier, and cannot start with "$".`
    )
  }

  const vaultsByLabel: AccountsByLabel = ws?.safes[opts.chain] ?? {}
  const vaults = opts.vaults.map((vault: string): Lowercase<Address> => {
    if (isAddress(vault)) {
      return vault.toLowerCase() as Lowercase<Address>
    }

    const account = vaultsByLabel[vault]

    if (account == null) {
      return fail(
        `"${vault}" names no safe of workspace "${opts.workspace}" on chain ${opts.chain}. ` +
          'Name the vault by its address, or run `zodiac pull-org` if it was added since.'
      )
    }

    if (!account.vault) {
      return fail(
        `"${vault}" is no vault of workspace "${opts.workspace}". A mandate only governs vaults.`
      )
    }

    return account.address
  })

  const checkRef = (kind: string, ref: string) => {
    if (!IDENTIFIER.test(ref)) {
      fail(
        `the ${kind} "${ref}" is no valid ref: a ref is a JavaScript identifier, and cannot start with "$".`
      )
    }
  }

  const sleeves: MandateSpecification['sleeves'] = []
  const classes: MandateSpecification['classes'] = []
  const sleeveOfClass = new Map<string, string>()

  for (const [sleeveRef, sleeve] of Object.entries(opts.sleeves)) {
    checkRef('sleeve', sleeveRef)
    sleeves.push({ ref: sleeveRef, label: sleeve.label })

    for (const [classRef, assetClass] of Object.entries(sleeve.classes)) {
      checkRef('class', classRef)

      const other = sleeveOfClass.get(classRef)
      if (other != null) {
        fail(
          `the class "${classRef}" is declared in the sleeves "${other}" and "${sleeveRef}". A class ref is unique across the mandate.`
        )
      }
      sleeveOfClass.set(classRef, sleeveRef)

      classes.push({
        ref: classRef,
        label: assetClass.label,
        sleeve: `$${sleeveRef}`,
        ...(assetClass.planPercent != null && {
          planPercent: assetClass.planPercent,
        }),
      })
    }
  }

  const counterparties = Object.entries(opts.counterparties ?? {}).map(
    ([ref, { label }]) => {
      checkRef('counterparty', ref)
      return { ref, label }
    }
  )

  // Unknown refs are refused by Zodiac as well, but naming them here points
  // at the declaration rather than at an index of the pushed payload.
  const assets = opts.assets.map((asset) => {
    if (!sleeveOfClass.has(asset.class)) {
      fail(
        `the asset "${asset.label}" belongs to the class "${asset.class}", which no sleeve declares.`
      )
    }
    if (
      asset.counterparty != null &&
      !counterparties.some(({ ref }) => ref === asset.counterparty)
    ) {
      fail(
        `the asset "${asset.label}" names the counterparty "${asset.counterparty}", which is not declared.`
      )
    }

    return {
      address: asset.address.toLowerCase() as Address,
      label: asset.label,
      class: `$${asset.class}` as const,
      ...(asset.counterparty != null && {
        counterparty: `$${asset.counterparty}` as const,
      }),
      ...(asset.ownProduct != null && { ownProduct: asset.ownProduct }),
    }
  })

  return Object.freeze({
    label: opts.label,
    chain: opts.chain,
    ...(opts.screeningThreshold != null && {
      screeningThreshold: opts.screeningThreshold,
    }),
    vaults,
    sleeves,
    classes,
    counterparties,
    assets,
    _mandate: {
      workspaceId: (ws?.workspaceId ?? '') as UUID,
      ...(opts.ref != null && { ref: opts.ref }),
      declaredVaults: [...opts.vaults],
    },
  })
}

export function isMandate(value: unknown): value is Mandate {
  return (
    typeof value === 'object' &&
    value != null &&
    typeof (value as any)._mandate === 'object' &&
    typeof (value as any).chain === 'number'
  )
}
