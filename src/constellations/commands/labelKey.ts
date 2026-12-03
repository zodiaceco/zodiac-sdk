import { ConstellationNodeInternal } from '../constellation'
import { constellationKey } from './constellationKey'

export function labelKey(node: ConstellationNodeInternal): string {
  return `${constellationKey(node._constellation)}:${node.type}:${node.label}`
}
