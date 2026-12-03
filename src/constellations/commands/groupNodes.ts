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
}

function deriveRefs(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode }
): RefsIndex {
  const byIdentity = new Map<ConstellationNodeInternal, string>()
  const byLabel = new Map<string, string>()

  const register = (node: ConstellationNodeInternal, ref: string) => {
    invariant(
      IDENTIFIER.test(ref),
      `Invalid ref "${ref}": a ref is a JavaScript identifier, and cannot start with "$"`
    )
    byIdentity.set(node, ref)
    byLabel.set(labelKey(node), ref)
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

  return { byIdentity, byLabel }
}

export function constellationKey(meta: ConstellationMeta): string {
  return `${meta.workspaceId}:${meta.chain}:${meta.label}`
}

export function labelKey(node: ConstellationNodeInternal): string {
  return `${constellationKey(node._constellation)}:${node.type}:${node.label}`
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
