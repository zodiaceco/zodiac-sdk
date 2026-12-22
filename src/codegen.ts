import type { Address, ChainId } from '@zodiaceco/api-types'
import type { UUID } from 'crypto'
import { createRequire } from 'module'
import type { AddressBookEntry } from './addressBook/changes'
import { resolveZodiacDir } from './paths'

type User = {
  id: UUID
  fullName: string
  personalSafes: Record<
    number,
    { address: Lowercase<Address>; active: boolean }
  >
}

export type Account = {
  id: UUID
  label: string
  address: Lowercase<Address>
  chain: ChainId
  /** True for accounts promoted to a workspace vault. */
  vault: boolean
}

export type AccountsByLabel = Readonly<Record<string, Account>>

/**
 * A workspace's accounts, grouped by node type and then by chain.
 *
 * Both groupings keep bracket-accessor namespaces apart, so that a label is
 * only ever ambiguous between accounts a constellation could actually choose
 * between: a SAFE and a ROLES mod sharing a label don't collide, and neither
 * do two safes of the same name on different chains.
 */
type WorkspaceAccounts = {
  workspaceId: UUID
  workspaceName: string
  safes: AccountsByChain
  rolesMods: AccountsByChain
  delays: AccountsByChain
}

export type AccountsByChain = { readonly [chain in ChainId]?: AccountsByLabel }

/** Shape of the codegen data produced by `zodiac pull-org`. */
export type CodegenData = {
  /** The org pulled from. Missing from what older versions pulled. */
  organization?: { readonly id: UUID; readonly name: string }
  users: Readonly<Record<string, User>>
  accounts: Readonly<Record<string, WorkspaceAccounts>>
  /** The org's address book. Missing from what older versions pulled. */
  addressBook?: PulledAddressBook
}

/** What `renderAddressBook` writes for the address book. */
export type PulledAddressBook = {
  readonly entries: readonly AddressBookEntry[]
  readonly names: {
    readonly all: Readonly<Record<string, Address>>
    readonly [chain: string]: Readonly<Record<string, Address>>
  }
  readonly hidden: { readonly [chain: string]: readonly string[] }
}

// If `pull-org` has been run, the consumer's `.zodiac/index.d.ts` augments
// `ZodiacGeneratedCodegen` with literal `users`/`accounts` shapes. Otherwise
// the interface is empty and we fall back to the wide `CodegenData`.
export type GeneratedCodegen = ZodiacGeneratedCodegen extends CodegenData
  ? ZodiacGeneratedCodegen
  : CodegenData

const EMPTY_CODEGEN: CodegenData = { users: {}, accounts: {} }

/**
 * The codegen `zodiac pull-org` wrote. Until it has run there is none, and
 * only what needs no existing account — a constellation of new nodes, a
 * mandate naming its vaults by address — can be declared.
 */
export function loadCodegen(): CodegenData {
  const require = createRequire(import.meta.url)
  try {
    return require(resolveZodiacDir()) as CodegenData
  } catch (error: any) {
    if (error?.code === 'MODULE_NOT_FOUND') return EMPTY_CODEGEN
    throw error
  }
}

/**
 * The workspace a declaration names. Without codegen nothing is known yet, so
 * there is nothing to check against. With it, a workspace it lacks is a typo
 * or one created since the pull: pushing would send no workspace at all.
 */
export function findWorkspace(
  codegen: CodegenData,
  workspace: string
): WorkspaceAccounts | undefined {
  const ws = codegen.accounts[workspace]
  const workspaces = Object.keys(codegen.accounts)

  if (ws == null && workspaces.length > 0) {
    throw new Error(
      `Unknown workspace "${workspace}". Your org has ${workspaces.map((name) => `"${name}"`).join(', ')}. ` +
        'If you created it since, run `zodiac pull-org`.'
    )
  }

  return ws
}
