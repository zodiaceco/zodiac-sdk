import { ApplyConstellationPayload } from '@zodiaceco/api-types'
import { ConstellationNode } from '../constellation'
import { groupNodes } from './groupNodes'
import { nodeToSpec } from './nodeToSpec'

/** A constellation as `push()` applies it, for {@link specify}. */
export type ConstellationSpecification = {
  workspaceId: string
} & ApplyConstellationPayload

/**
 * What {@link push} would apply, one specification per constellation, without
 * sending anything — so it needs no API key.
 */
export function specify(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode }
): ConstellationSpecification[] {
  const { refs, groups } = groupNodes(nodes)

  return groups.map(({ meta, nodes }) => ({
    workspaceId: meta.workspaceId,
    label: meta.label,
    chain: meta.chain,
    specification: nodes.map((node) => nodeToSpec(node, refs)),
  }))
}
