import { invariant } from '@epic-web/invariant'
import { ApplyConstellationPayload, ChainId } from '@zodiaceco/api-types'
import { coercePermission } from 'zodiac-roles-sdk'
import { findUnknownName, type AddressRef } from '../../addressBook/address'
import { ConstellationNodeInternal, RoleDef } from '../constellation'
import {
  assertRecipientChains,
  ConstellationPermission,
  isDeFiKitEntry,
  PermissionEntry,
  toAnnotation,
} from '../permissionEntries'
import {
  addressKey,
  constellationKey,
  isConstellationNode,
  labelKey,
  RefsIndex,
} from './groupNodes'

/**
 * What situates a node rather than configures it: which account it is, and how
 * the workspace holds it. Always sent, even for a reference that declares
 * nothing — none of it reaches the onchain diff, and leaving it out would lose
 * the label and the vault the node belongs to.
 *
 * `address` above all. It is what the pull resolved the label to, and the only
 * thing that says which account this is: a node without one is a creation, and
 * its address is derived from whoever deploys. Drop it and a second deployer
 * provisions a duplicate under the same label rather than reconfiguring the
 * account that is already there.
 */
const IDENTITY_FIELDS = new Set(['type', 'chain', 'address', 'label', 'vault'])

export function nodeToSpec(
  node: ConstellationNodeInternal,
  refs: RefsIndex
): ApplyConstellationPayload['specification'][number] {
  assertAccountOrCreation(node)

  const { id, _constellation, _declared, ...rest } = node as Record<string, any>
  // A node built by hand rather than through an accessor says nothing about
  // what it declares, so there is nothing to go on and everything travels.
  const declared = Array.isArray(_declared) ? new Set<string>(_declared) : null
  const spec: Record<string, any> = {}

  for (const [key, value] of Object.entries(rest)) {
    // A referenced node carries the state `pull` read from chain. Sending it
    // back would declare it: an owner added since the pull would be removed
    // again by the deployment, without anyone having written that down. So
    // state travels only when this node actually declares it.
    if (declared != null && !IDENTITY_FIELDS.has(key) && !declared.has(key)) {
      continue
    }

    if (node.type === 'ROLES' && key === 'roles' && value != null) {
      spec.roles = describeRoles(
        value as Record<string, RoleDef | null>,
        node,
        refs
      )
      continue
    }
    spec[key] = resolveRefs(value, node, refs)
  }

  spec.ref = refs.byIdentity.get(node)
  invariant(spec.ref != null, 'ref not found')

  return stringifyBigints(
    spec
  ) as ApplyConstellationPayload['specification'][number]
}

/**
 * Entries travel to the API as they were written — parameters and labels — and
 * are compiled when the constellation is deployed. Two kinds are rendered
 * here. A DeFi Kit entry becomes the annotation uri that names the chain it
 * was written for; the permissions behind it are fetched from that uri at
 * deploy. A hand-written permission is settled into what JSON can carry.
 */
function describeRoles(
  roles: Record<string, RoleDef | null>,
  node: ConstellationNodeInternal,
  refs: RefsIndex
): Record<string, unknown> {
  const { chain } = node

  return Object.fromEntries(
    Object.entries(roles).map(([key, def]) => {
      if (def == null) {
        return [key, null] as const
      }

      return [
        key,
        {
          key,
          members: resolveRefs(def.members, node, refs),
          ...(def.policy != null && { policy: def.policy }),
          ...(def.description != null && { description: def.description }),
          permissions: def.permissions.map((entry) => {
            assertRecipientChains(entry, chain)

            return resolveRefs(describeEntry(entry, key, chain), node, refs)
          }),
        },
      ] as const
    })
  )
}

function describeEntry(entry: PermissionEntry, role: string, chain: ChainId) {
  if (isDeFiKitEntry(entry)) {
    return { label: entry.label, annotation: toAnnotation(entry, chain) }
  }

  if ('permissions' in entry) {
    return {
      ...entry,
      permissions: entry.permissions.map((permission) =>
        settlePermission(permission, role)
      ),
    }
  }

  return 'targetAddress' in entry ? settlePermission(entry, role) : entry
}

const PERMISSION_KEYS = new Set([
  'targetAddress',
  'selector',
  'signature',
  'condition',
  'send',
  'delegatecall',
])

const PLACEHOLDER_TARGET = '0x0000000000000000000000000000000000000000'

/**
 * A permission as JSON can carry it. A condition may still be a function,
 * which only this side can evaluate and which would be dropped on the way,
 * leaving the function it scopes open to any parameters. A signature becomes
 * the selector it names, so one that names nothing fails here rather than at
 * the API.
 *
 * A key no permission has is refused for the same reason a dropped condition
 * is: `conditon` would vanish and take the scoping with it.
 */
function settlePermission(permission: ConstellationPermission, role: string) {
  const unknown = Object.keys(permission).find(
    (key) => !PERMISSION_KEYS.has(key)
  )

  invariant(
    unknown == null,
    `A permission of role "${role}" has an unknown key "${unknown}"`
  )
  invariant(
    !('selector' in permission && 'signature' in permission),
    `A permission of role "${role}" names its function by both \`selector\` and \`signature\``
  )

  // The target may be a node, which is resolved to a reference afterwards and
  // plays no part in what is settled here.
  const { targetAddress, ...rest } = permission

  try {
    return {
      ...coercePermission({ ...rest, targetAddress: PLACEHOLDER_TARGET }),
      targetAddress,
    }
  } catch (error) {
    if ('signature' in permission) {
      throw new Error(
        `A permission of role "${role}" names the function "${permission.signature}", which is not a function signature`,
        { cause: error }
      )
    }

    throw error
  }
}

/**
 * Replaces the nodes `from` refers to. A node pushed in the same
 * constellation is part of it and is referenced by its ref. Any other is an
 * account outside of it and stands for its address, so only a new node, which
 * has none until it is deployed, has to be pushed.
 */
function resolveRefs(
  value: unknown,
  from: ConstellationNodeInternal,
  refs: RefsIndex
): unknown {
  if (isAddressRef(value)) {
    return value.address.toLowerCase()
  }

  const unknownName = findUnknownName(value)

  if (unknownName != null) {
    throw new Error(
      `The address book has no "${unknownName}" on this chain. Name the address where you use it: ["${unknownName}"]({ address: '0x…' }).`
    )
  }

  if (isConstellationNode(value)) {
    return referenceTo(value, from, refs)
  }

  if (Array.isArray(value)) {
    return value.map((v) => resolveRefs(v, from, refs))
  }

  if (typeof value === 'object' && value !== null) {
    const resolved: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      resolved[k] = resolveRefs(v, from, refs)
    }
    return resolved
  }

  // API expects lowercase addresses
  if (typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)) {
    return value.toLowerCase()
  }

  return value
}

function referenceTo(
  node: ConstellationNodeInternal,
  from: ConstellationNodeInternal,
  refs: RefsIndex
): string {
  invariant(
    node.chain === from.chain,
    `Node "${node.label}" is on chain ${node.chain}, but "${from.label}" is on chain ${from.chain}. A node can only refer to accounts on its own chain.`
  )

  const ref =
    constellationKey(node._constellation) ===
    constellationKey(from._constellation)
      ? (refs.byIdentity.get(node) ?? findPushedRef(node, refs))
      : undefined

  if (ref != null) {
    return `$${ref}`
  }

  assertAccountOrCreation(node)
  invariant(
    hasAddress(node),
    `Node "${node.label}" is new, so it has to be pushed together with the nodes that refer to it. You might be missing an export statement.`
  )

  return node.address.toLowerCase()
}

const KINDS = {
  SAFE: {
    name: 'Safe',
    accessor: 'safe',
    required: ['nonce', 'threshold', 'owners'],
    example: ['nonce', 'threshold', 'owners'],
  },
  ROLES: {
    name: 'Roles mod',
    accessor: 'roles',
    required: ['nonce'],
    example: ['nonce', 'target'],
  },
  DELAY: {
    name: 'Delay mod',
    accessor: 'delay',
    required: ['nonce', 'cooldown', 'expiration'],
    example: ['nonce', 'target', 'cooldown', 'expiration'],
  },
} as const

/**
 * A node is an account the workspace has, or one to create. A bare access to a
 * name the last pull didn't know declares nothing, so it is neither: most
 * likely a typo, or an account created since. A node that declares something
 * but has no address is created, and needs what it is created with.
 */
function assertAccountOrCreation(node: ConstellationNodeInternal) {
  if (hasAddress(node)) {
    return
  }

  const kind = KINDS[node.type]
  const fields = node as Record<string, unknown>

  invariant(
    !Array.isArray(node._declared) || node._declared.length > 0,
    `There is no ${kind.name} named "${node.label}" on chain ${node.chain} in this workspace. Check the name, or run \`zodiac pull\` if it was created since. To create a new ${kind.name}, call it with its configuration: \`${kind.accessor}['${node.label}']({ ${kind.example.join(', ')} })\`.`
  )

  const missing = kind.required.filter((field) => fields[field] == null)

  invariant(
    missing.length === 0,
    `"${node.label}" is a new ${kind.name}, so it also needs ${listFields(missing)}. If you meant an existing account, check the name, or run \`zodiac pull\` if it was created since.`
  )
}

function hasAddress(
  node: ConstellationNodeInternal
): node is ConstellationNodeInternal & { address: string } {
  return 'address' in node && typeof node.address === 'string'
}

function listFields(fields: readonly string[]) {
  const quoted = fields.map((field) => `\`${field}\``)

  return quoted.length === 1
    ? quoted[0]
    : `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1)}`
}

/**
 * Accessors hand out a fresh node on every access, so a reference finds the
 * pushed node it stands for by what it names: an account by its address, since
 * accounts may share a name, and a new node, which has no address yet, by its
 * name.
 */
function findPushedRef(
  node: ConstellationNodeInternal,
  refs: RefsIndex
): string | undefined {
  const key = addressKey(node)

  return key == null
    ? refs.byLabel.get(labelKey(node))
    : refs.byAddress.get(key)
}

const isAddressRef = (value: unknown): value is AddressRef =>
  (typeof value === 'object' || typeof value === 'function') &&
  value != null &&
  'type' in value &&
  value.type === 'ADDRESS'

function stringifyBigints(value: unknown): unknown {
  if (typeof value === 'bigint') {
    return value.toString()
  }

  if (Array.isArray(value)) {
    return value.map(stringifyBigints)
  }

  if (typeof value === 'object' && value !== null) {
    const result: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      result[k] = stringifyBigints(v)
    }
    return result
  }

  return value
}
