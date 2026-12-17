import type { ApplyConstellationResult } from '@zodiaceco/api-types'
import { ConstellationApiClient } from '../../api'
import type { ConstellationNode } from '../constellation'
import { groupNodes } from './groupNodes'
import { nodeToSpec } from './nodeToSpec'
import { rejectAs } from './rejectAs'

export type PushOpts = {
  /** API client instance. Defaults to a client configured from environment variables. */
  api?: ConstellationApiClient
  /** API key for the default client, instead of `ZODIAC_API_KEY`. */
  apiKey?: string
  /**
   * Where the code defining these constellations lives, e.g. its repository's
   * url. Zodiac links to it. Leaving it out keeps the source Zodiac holds.
   */
  source?: string
  /**
   * The commit of `source` the constellations are pushed from. Pushed with the
   * token a GitHub workflow exchanged its OIDC token for, `source` and
   * `commit` have to be the ones the token proves, and the revision shows as
   * verified.
   */
  commit?: string
}

/**
 * Applies the given nodes as the next revision of the constellations they
 * belong to, and answers with a url per constellation to review and deploy,
 * and whether this push changed its latest revision.
 *
 * Each node travels with what it was actually given, never with the onchain
 * state a `pull` filled it with for reading — so a node passed as a bare
 * reference declares nothing and leaves the account it names alone. Nodes
 * naming each other travel as references and are substituted for addresses
 * once those are derived at deploy.
 *
 * Passing an object names each node by its key; passing an array names them by
 * position. Either way the name is the node's `ref`, which is how the app
 * follows a node from one revision to the next.
 *
 * ```ts
 * const eth = constellation({ workspace: 'GG', label: 'my constellation', chain: 1 })
 * const dao = eth.safe['GG DAO']
 * const roles = eth.roles['New Roles']({ nonce: 0n, target: dao, owner: dao, avatar: dao })
 *
 * await push({ dao, roles })
 * ```
 */
export async function push(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode },
  opts?: PushOpts
): Promise<ApplyConstellationResult[]> {
  const api = opts?.api ?? new ConstellationApiClient({ apiKey: opts?.apiKey })
  const { refs, groups } = groupNodes(nodes)

  const results: ApplyConstellationResult[] = []
  for (const { meta, nodes: groupNodes } of groups) {
    const specification = groupNodes.map((n) => nodeToSpec(n, refs))
    const result = await api
      .applyConstellation(meta.workspaceId, {
        label: meta.label,
        chain: meta.chain,
        ...(opts?.source != null && { source: opts.source }),
        ...(opts?.commit != null && { commit: opts.commit }),
        specification,
      })
      .catch(rejectAs(meta, groupNodes, refs))
    results.push(result)
  }

  return results
}
