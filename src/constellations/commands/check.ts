import { ConstellationApiClient } from '../../api'
import { ConstellationNode } from '../constellation'
import { groupNodes } from './groupNodes'
import { nodeToSpec } from './nodeToSpec'
import { PushOpts } from './push'
import { rejectAs } from './rejectAs'

type CheckOpts = PushOpts

/**
 * Has Zodiac check the given nodes the way {@link push} would, without
 * storing anything: each constellation is sent as `push()` would send it, and
 * is refused exactly when a push would be. Throws a
 * {@link ConstellationRejectedError} for the first constellation Zodiac
 * refuses.
 */
export async function check(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode },
  opts?: CheckOpts
): Promise<void> {
  const api = opts?.api ?? new ConstellationApiClient({ apiKey: opts?.apiKey })
  const { refs, groups } = groupNodes(nodes)

  for (const { meta, nodes: groupNodes } of groups) {
    await api
      .checkConstellation(meta.workspaceId, {
        label: meta.label,
        chain: meta.chain,
        ...(opts?.source != null && { source: opts.source }),
        ...(opts?.commit != null && { commit: opts.commit }),
        specification: groupNodes.map((n) => nodeToSpec(n, refs)),
      })
      .catch(rejectAs(meta, groupNodes, refs))
  }
}
