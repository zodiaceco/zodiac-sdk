import { ConstellationMeta } from '../constellation'

export function constellationKey(meta: ConstellationMeta): string {
  return `${meta.workspaceId}:${meta.chain}:${meta.label}`
}
