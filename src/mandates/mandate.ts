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

/**
 * The most the assets of some classes may make up of the mandate or of one of
 * its sleeves. Caps are monitored and alerted, never enforced.
 */
export type MandateCapDef<
  ClassRef extends string = string,
  SleeveRef extends string = string,
> = Readonly<{
  label: string
  /** The classes it covers, by the keys they are declared under. Leave it out
   * to cover every asset that has a class. */
  classes?: readonly ClassRef[]
  /**
   * Leave it out to cap what the classes hold together. `asset` caps each
   * asset, `counterparty` everything that stands behind the same
   * counterparty, each summed across the mandate's vaults; assets without a
   * counterparty then count toward no group.
   */
  groupBy?: 'asset' | 'counterparty'
  /** `'vault'` for the value of the whole mandate, or a sleeve by the key it
   * is declared under. */
  measuredAgainst: 'vault' | SleeveRef
  /** The share of what it is measured against, in percent. */
  maxPercent: number
  /** Whether the organization's own products are left out of what the cap
   * measures. They still count toward what it is measured against. */
  exemptOwnProducts?: boolean
  /**
   * From which share of `maxPercent` on the cap counts as near its limit, in
   * percent: with 90, a cap of 15% is near its limit from 13.5% on. Leave it
   * out to use the mandate's `nearCapLimitPercent`.
   */
  nearLimitPercent?: number
}>

/** The least the assets of some classes must be worth. */
export type MandateFloorDef<ClassRef extends string = string> = Readonly<{
  label: string
  /** The classes it covers, by the keys they are declared under. Leave it out
   * to cover every asset that has a class. */
  classes?: readonly ClassRef[]
  /** The least they must be worth together, in USD. */
  minUsd: number
  /**
   * Up to which share of `minUsd` the floor counts as near its limit, in
   * percent: with 110, a floor of US$1,000,000 is near its limit up to
   * US$1,100,000. Leave it out to use the mandate's `nearFloorLimitPercent`.
   */
  nearLimitPercent?: number
}>

/** A vault the mandate governs, together with how the mandate treats it. */
export type MandateVaultDef<VaultRef extends string = string> = Readonly<{
  /** The vault, by label or address. */
  vault: VaultRef | Address
  /**
   * Whether its holdings count toward caps and floors, both toward what they
   * measure and toward what that is measured against. It is part of the
   * mandate's value either way. Defaults to `true`.
   */
  countsTowardCaps?: boolean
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
   * From which share of its `maxPercent` on a cap counts as near its limit, in
   * percent, for every cap that does not set its own `nearLimitPercent`.
   */
  nearCapLimitPercent?: number
  /**
   * Up to which share of its `minUsd` a floor counts as near its limit, in
   * percent, for every floor that does not set its own `nearLimitPercent`.
   */
  nearFloorLimitPercent?: number
  /**
   * The vaults of the workspace the mandate governs, on `chain`: by label, as
   * `pull-org` knows them, or by address — or as `{ vault, countsTowardCaps }`
   * to keep a vault's holdings out of caps and floors. A vault is governed by
   * one mandate at most.
   */
  vaults: readonly (
    | VaultLabel<C, W, Ch>
    | Address
    | MandateVaultDef<VaultLabel<C, W, Ch>>
  )[]
  /** The parts of the mandate, keyed by ref, each with its classes. */
  sleeves: S
  /** Whoever stands behind the assets, keyed by ref. */
  counterparties?: Cp
  /** The tokens the mandate covers. */
  assets: readonly MandateAssetDef<
    NoInfer<ClassRefs<S>>,
    NoInfer<keyof Cp & string>
  >[]
  /**
   * The most the assets of some classes may make up, keyed by ref. Caps and
   * floors share their refs: no cap and floor have the same key.
   */
  caps?: Readonly<
    Record<
      string,
      MandateCapDef<NoInfer<ClassRefs<S>>, NoInfer<keyof S & string>>
    >
  >
  /**
   * The least the assets of some classes must be worth, keyed by ref. Caps and
   * floors share their refs: no cap and floor have the same key.
   */
  floors?: Readonly<Record<string, MandateFloorDef<NoInfer<ClassRefs<S>>>>>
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
  const resolveVault = (vault: string): Lowercase<Address> => {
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
  }

  const declaredVaults = opts.vaults.map((vault) =>
    typeof vault === 'string' ? vault : vault.vault
  )
  const vaults: MandateSpecification['vaults'] = opts.vaults.map((vault) =>
    typeof vault === 'string'
      ? resolveVault(vault)
      : vault.countsTowardCaps == null
        ? resolveVault(vault.vault)
        : {
            address: resolveVault(vault.vault),
            countsTowardCaps: vault.countsTowardCaps,
          }
  )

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

  // Like unknown refs, these are refused by Zodiac as well; checking them here
  // names the cap or floor by the key it is declared under.
  const limitRefs = new Set<string>()
  const checkLimit = (
    kind: 'cap' | 'floor',
    ref: string,
    { classes, nearLimitPercent }: MandateCapDef | MandateFloorDef,
    nearLimitDefault: number | undefined
  ): `$${string}`[] | undefined => {
    checkRef(kind, ref)

    if (limitRefs.has(ref)) {
      fail(
        `the ${kind} "${ref}" shares its ref with a cap or floor. Caps and floors share their refs, so each needs a key of its own.`
      )
    }
    limitRefs.add(ref)

    if (nearLimitPercent == null && nearLimitDefault == null) {
      fail(
        `the ${kind} "${ref}" does not say when it is near its limit. Set its \`nearLimitPercent\`, or the mandate's \`near${kind === 'cap' ? 'Cap' : 'Floor'}LimitPercent\`.`
      )
    }

    if (classes == null) {
      return undefined
    }

    if (classes.length === 0) {
      fail(
        `the ${kind} "${ref}" covers no class. Leave out \`classes\` to cover every class.`
      )
    }

    const seen = new Set<string>()
    for (const classRef of classes) {
      if (!sleeveOfClass.has(classRef)) {
        fail(
          `the ${kind} "${ref}" covers the class "${classRef}", which no sleeve declares.`
        )
      }
      if (seen.has(classRef)) {
        fail(`the ${kind} "${ref}" lists the class "${classRef}" twice.`)
      }
      seen.add(classRef)
    }

    return classes.map((classRef) => `$${classRef}` as const)
  }

  const caps: MandateSpecification['caps'] = Object.entries(
    opts.caps ?? {}
  ).map(([ref, cap]) => {
    const classes = checkLimit('cap', ref, cap, opts.nearCapLimitPercent)

    if (
      cap.measuredAgainst !== 'vault' &&
      !Object.hasOwn(opts.sleeves, cap.measuredAgainst)
    ) {
      fail(
        `the cap "${ref}" is measured against "${cap.measuredAgainst}", which is neither "vault" nor a sleeve.`
      )
    }
    if (
      cap.measuredAgainst === 'vault' &&
      Object.hasOwn(opts.sleeves, 'vault')
    ) {
      fail(
        `the cap "${ref}" is measured against "vault", which names both the whole mandate and a sleeve. Give the sleeve another key.`
      )
    }

    return {
      ref,
      label: cap.label,
      ...(classes != null && { classes }),
      ...(cap.groupBy != null && { groupBy: cap.groupBy }),
      measuredAgainst:
        cap.measuredAgainst === 'vault'
          ? 'vault'
          : (`$${cap.measuredAgainst}` as const),
      maxPercent: cap.maxPercent,
      ...(cap.exemptOwnProducts != null && {
        exemptOwnProducts: cap.exemptOwnProducts,
      }),
      ...(cap.nearLimitPercent != null && {
        nearLimitPercent: cap.nearLimitPercent,
      }),
    }
  })

  const floors: MandateSpecification['floors'] = Object.entries(
    opts.floors ?? {}
  ).map(([ref, floor]) => {
    const classes = checkLimit('floor', ref, floor, opts.nearFloorLimitPercent)

    return {
      ref,
      label: floor.label,
      ...(classes != null && { classes }),
      minUsd: floor.minUsd,
      ...(floor.nearLimitPercent != null && {
        nearLimitPercent: floor.nearLimitPercent,
      }),
    }
  })

  return Object.freeze({
    label: opts.label,
    chain: opts.chain,
    ...(opts.screeningThreshold != null && {
      screeningThreshold: opts.screeningThreshold,
    }),
    ...(opts.nearCapLimitPercent != null && {
      nearCapLimitPercent: opts.nearCapLimitPercent,
    }),
    ...(opts.nearFloorLimitPercent != null && {
      nearFloorLimitPercent: opts.nearFloorLimitPercent,
    }),
    vaults,
    sleeves,
    classes,
    counterparties,
    assets,
    caps,
    floors,
    _mandate: {
      workspaceId: (ws?.workspaceId ?? '') as UUID,
      ...(opts.ref != null && { ref: opts.ref }),
      declaredVaults,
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
