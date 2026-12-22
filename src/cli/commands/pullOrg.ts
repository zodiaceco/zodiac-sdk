import type { ListedAccount } from '@zodiaceco/api-types'
import { getAddress } from 'ethers'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { renderAddressBook } from '../../addressBook/codegen'
import {
  AddressBookApiClient,
  ApiRequestError,
  OrganizationApiClient,
} from '../../api'
import { resolveZodiacDir } from '../../paths'
import type { ResolvedConfig } from '../config'

/**
 * Writes `value` as source: as a JavaScript expression, or as the type
 * TypeScript gives that expression `as const`, which makes every property
 * `readonly`, every array a `readonly` tuple and every value its literal type.
 */
const toSource = (value: unknown, as: 'value' | 'type', indent = 0): string => {
  const pad = '  '.repeat(indent)
  const childPad = '  '.repeat(indent + 1)
  const readonly = as === 'type' ? 'readonly ' : ''

  if (value === null) return 'null'
  if (typeof value === 'bigint') return `${value}n`
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return `${readonly}[]`
    return `${readonly}[\n${value.map((v) => `${childPad}${toSource(v, as, indent + 1)}`).join(',\n')},\n${pad}]`
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (entries.length === 0) return '{}'
    const separator = as === 'type' ? ';' : ','
    const props = entries.map(
      ([k, v]) =>
        `${childPad}${readonly}${isBareKey(k) ? k : JSON.stringify(k)}: ${toSource(v, as, indent + 1)}${separator}`
    )
    return `{\n${props.join('\n')}\n${pad}}`
  }
  return String(value)
}

type NodeType = 'SAFE' | 'ROLES' | 'DELAY'

/**
 * What the codegen carries of a Safe's onchain state, so a node reads as the
 * account it names and completes in an editor. It is for reading only: what
 * a constellation pushes is what it declares, never this.
 *
 * `/accounts` lists it as the Zodiac indexer reads it from chain, and leaves
 * it out for a Safe the indexer does not track.
 */
const safeState = (account: ListedAccount) =>
  account.type === 'SAFE' && account.threshold != null
    ? {
        threshold: account.threshold,
        owners: [...(account.owners ?? [])],
        modules: [...(account.modules ?? [])],
      }
    : {}

/**
 * Whether a key can be written without quotes. Chain ids are grouping keys in
 * the generated data, and an unquoted number keys the `as const` type by chain
 * id — quoted, it would key by a string the callers never hold.
 *
 * Only digits that read back as themselves count: `007` would key `7` (or be
 * a legacy octal syntax error in strict code), and a number beyond 2^53 would
 * be rounded to a different key.
 */
const isBareKey = (key: string): boolean =>
  /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ||
  (/^\d+$/.test(key) && String(Number(key)) === key)

export const pullOrg = async (config: ResolvedConfig) => {
  const orgClient = new OrganizationApiClient({
    apiKey: config.apiKey,
  })

  const [{ id, name }, users, workspaceAccounts, addressBookEntries] =
    await Promise.all([
      orgClient.getOrganization(),
      orgClient.listUsers(),
      orgClient.listAccounts(),
      pullAddressBook(config),
    ])
  // Named by the workflows that push with an OIDC token instead of a key.
  const organization = { id, name }

  // Group accounts by type and then by chain into separate bracket-access
  // namespaces: `safes[chain]`, `rolesMods[chain]`, `delays[chain]`. This way
  // `eth.safe[...]` IntelliSense only suggests SAFE labels deployed on the
  // constellation's own chain, and the label-collision suffix only kicks in
  // where a label is genuinely ambiguous — same type, same chain.
  type AccountsByChain = Record<number, Record<string, unknown>>

  const accountsRecord: Record<string, unknown> = {}
  for (const ws of workspaceAccounts) {
    const safes: AccountsByChain = {}
    const rolesMods: AccountsByChain = {}
    const delays: AccountsByChain = {}

    const bucketsByType = {
      SAFE: safes,
      ROLES: rolesMods,
      DELAY: delays,
    } as const

    const isNodeType = (type: string): type is NodeType =>
      type === 'SAFE' || type === 'ROLES' || type === 'DELAY'

    // Accounts we only know by address — Safe owners, external role
    // members, route targets — carry no label. They can't key a
    // label-addressed namespace, so they stay out of the codegen.
    // Vault entries always carry one.

    // Count labels per namespace so we only suffix collisions a constellation
    // could actually run into. Two safes named `Treasury` on different chains
    // never compete for a key, because a constellation only ever sees one of
    // those chains.
    const namespaceKey = (type: NodeType, chain: number) => `${type}:${chain}`
    const labelCounts = new Map<string, Map<string, number>>()

    for (const account of ws.accounts) {
      const { label } = account
      if (label == null || !isNodeType(account.type)) continue
      const key = namespaceKey(account.type, account.chain)
      let counts = labelCounts.get(key)
      if (!counts) {
        counts = new Map()
        labelCounts.set(key, counts)
      }
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }

    for (const account of ws.accounts) {
      const { label } = account
      if (label == null || !isNodeType(account.type)) continue
      const counts = labelCounts.get(namespaceKey(account.type, account.chain))
      const key =
        (counts?.get(label) ?? 0) > 1
          ? `${label} (${getAddress(account.address)})`
          : label
      const byChain = bucketsByType[account.type]
      const byLabel = (byChain[account.chain] ??= {})
      byLabel[key] = {
        id: account.id,
        label,
        address: account.address,
        chain: account.chain,
        vault: account.vault,
        ...safeState(account),
      }
    }

    accountsRecord[ws.workspaceName] = {
      workspaceId: ws.workspaceId,
      workspaceName: ws.workspaceName,
      safes,
      rolesMods,
      delays,
    }
  }

  const nameCount = new Map<string, number>()
  for (const user of users) {
    nameCount.set(user.fullName, (nameCount.get(user.fullName) ?? 0) + 1)
  }

  const usersRecord: Record<string, unknown> = {}
  for (const user of users) {
    const handle =
      nameCount.get(user.fullName)! > 1
        ? `${user.fullName} (${user.id})`
        : user.fullName
    usersRecord[handle] = {
      id: user.id,
      fullName: user.fullName,
      personalSafes: user.personalSafes,
    }
  }

  const addressBook = renderAddressBook(addressBookEntries)

  const outDir = resolveZodiacDir(config.rootDir)

  mkdirSync(outDir, { recursive: true })

  // Pin CJS so `require()` works regardless of the parent package.json's type
  writeFileSync(
    join(outDir, 'package.json'),
    JSON.stringify(
      {
        type: 'commonjs',
        main: 'index.js',
        types: 'index.d.ts',
      },
      null,
      2
    )
  )

  // What TypeScript emits for `export const users = { … } as const` and the
  // same for `organization` and `accounts`, written out directly so that the CLI needs no
  // compiler.
  writeFileSync(
    join(outDir, 'index.js'),
    `"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.organization = ${toSource(organization, 'value')};
exports.users = ${toSource(usersRecord, 'value')};
exports.accounts = ${toSource(accountsRecord, 'value')};
exports.addressBook = ${addressBook.value};
`
  )

  // Augment the SDK's global `ZodiacGeneratedCodegen` interface so
  // `constellation()`'s default type parameter picks up these literal shapes
  // automatically.
  writeFileSync(
    join(outDir, 'index.d.ts'),
    `export declare const organization: ${toSource(organization, 'type')};
export declare const users: ${toSource(usersRecord, 'type')};
export declare const accounts: ${toSource(accountsRecord, 'type')};
declare global {
  interface ZodiacGeneratedCodegen {
    organization: typeof organization;
    users: typeof users;
    accounts: typeof accounts;
  }
}
${addressBook.types}
`
  )
}

/**
 * The org's address book. A Zodiac that serves none yet has nothing to name,
 * and the rest of the pull goes ahead.
 */
const pullAddressBook = async (config: ResolvedConfig) => {
  try {
    return await new AddressBookApiClient({
      apiKey: config.apiKey,
    }).getAddressBook()
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) {
      return []
    }

    throw error
  }
}
