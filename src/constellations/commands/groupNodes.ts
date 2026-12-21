import { invariant } from '@epic-web/invariant'
import {
  ConstellationMeta,
  ConstellationNode,
  ConstellationNodeInternal,
} from '../constellation'

// Nodes by the constellation they belong to: one call can apply several.
export function groupNodes(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode }
) {
  const refs = deriveRefs(nodes)
  const groups = new Map<
    string,
    { meta: ConstellationMeta; nodes: ConstellationNodeInternal[] }
  >()

  for (const node of refs.byIdentity.keys()) {
    const meta = node._constellation
    invariant(
      meta,
      `Node "${node.label}" is not associated with a constellation`
    )
    const key = constellationKey(meta)
    let group = groups.get(key)
    if (!group) {
      group = { meta, nodes: [] }
      groups.set(key, group)
    }
    group.nodes.push(node)
  }

  return { refs, groups: [...groups.values()] }
}

/**
 * What a ref may be spelled like. Refs come from export names and object keys,
 * so any identifier a node can be declared under has to survive the push —
 * except one opening with `$`, which is how a node references another. A list
 * of nodes refs them by position, so a plain index counts too.
 */
const IDENTIFIER = /^(?:[a-zA-Z_][a-zA-Z0-9_$]*|\d+)$/

export type RefsIndex = {
  byIdentity: Map<ConstellationNodeInternal, string>
  byLabel: Map<string, string>
  byAddress: Map<string, string>
}

function deriveRefs(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode }
): RefsIndex {
  const byIdentity = new Map<ConstellationNodeInternal, string>()
  const byLabel = new Map<string, string>()
  const byAddress = new Map<string, string>()

  // Refs per constellation: an explicit `ref` can repeat one that another
  // node is keyed by, which a key alone never could.
  const taken = new Map<string, ConstellationNodeInternal>()

  // A node's own `ref` wins over the name it is passed under.
  const register = (node: ConstellationNodeInternal, name: string) => {
    const ref = node.ref ?? name
    invariant(
      IDENTIFIER.test(ref),
      `Invalid ref "${ref}": a ref is a JavaScript identifier, and cannot start with "$"`
    )

    const scoped = `${constellationKey(node._constellation)}:${ref}`
    const other = taken.get(scoped)
    invariant(
      other == null || other === node,
      `The ref "${ref}" names both "${other?.label}" and "${node.label}" in the constellation "${node._constellation.label}". Give each node a ref of its own.`
    )
    taken.set(scoped, node)

    byIdentity.set(node, ref)

    // An account is told apart by its address, since accounts may share a
    // name; only a new node, which has none yet, goes by its name.
    const key = addressKey(node)
    if (key == null) {
      byLabel.set(labelKey(node), ref)
    } else {
      byAddress.set(key, ref)
    }
  }

  if (Array.isArray(nodes)) {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      invariant(
        isConstellationNode(node),
        `unexpected node input at index: ${i}`
      )
      register(node, `${i}`)
    }
  } else {
    for (const [key, node] of Object.entries(nodes)) {
      invariant(
        isConstellationNode(node),
        `unexpected node input under key: ${key}`
      )
      register(node, key)
    }
  }

  return { byIdentity, byLabel, byAddress }
}

export function constellationKey(meta: ConstellationMeta): string {
  return `${meta.workspaceId}:${meta.chain}:${meta.label}`
}

export function labelKey(node: ConstellationNodeInternal): string {
  return `${constellationKey(node._constellation)}:${node.type}:${node.label}`
}

/** Null for a new node, which has no address until it is deployed. */
export function addressKey(node: ConstellationNodeInternal): string | null {
  return 'address' in node && typeof node.address === 'string'
    ? `${constellationKey(node._constellation)}:${node.type}:${node.address.toLowerCase()}`
    : null
}

export function isConstellationNode(
  value: unknown
): value is ConstellationNodeInternal {
  if (typeof value === 'function' || typeof value === 'object') {
    const obj = value as any
    return (
      obj != null &&
      typeof obj.type === 'string' &&
      typeof obj.chain === 'number' &&
      typeof obj._constellation === 'object'
    )
  }
  return false
}
