import { ApiRequestError } from '../../api'
import { ConstellationMeta, ConstellationNodeInternal } from '../constellation'
import { ConstellationRejectedError } from './ConstellationRejectedError'
import { RefsIndex } from './groupNodes'

/**
 * Whatever Zodiac refuses — a node, a reference, the workspace — is said in
 * its own words rather than as a failed request.
 */
export const rejectAs =
  (
    meta: ConstellationMeta,
    groupNodes: ConstellationNodeInternal[],
    refs: RefsIndex
  ) =>
  (error: unknown): never => {
    if (
      error instanceof ApiRequestError &&
      error.status >= 400 &&
      error.status < 500
    ) {
      throw new ConstellationRejectedError(meta.label, error, (index) => {
        const node = groupNodes[index]

        return node == null
          ? `node ${index}`
          : `${refs.byIdentity.get(node)} ("${node.label}")`
      })
    }

    throw error
  }
