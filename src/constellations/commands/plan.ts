import type { PlanConstellationResult } from '@zodiaceco/api-types'
import { ConstellationApiClient } from '../../api'
import type { ConstellationNode } from '../constellation'
import { groupNodes } from './groupNodes'
import { nodeToSpec } from './nodeToSpec'
import { rejectAs } from './rejectAs'

export type PlanOpts = {
  api?: ConstellationApiClient
  /** API key for the default client. Ignored when `api` is provided. */
  apiKey?: string
  /**
   * The account that deploys new nodes. Their addresses can depend on it.
   * Defaults to the personal Safe of the user whose API key is used. An
   * organization has none and has to name it.
   */
  setupSafe?: `0x${string}`
}

/** What deploying one constellation would do. */
export type ConstellationPlan = PlanConstellationResult & { label: string }

/**
 * Has Zodiac plan the transactions that deploying the given nodes would take,
 * without storing or sending anything: the difference between the nodes and the
 * latest state of the live chain. Throws a
 * {@link ConstellationRejectedError} for the first constellation Zodiac
 * refuses.
 */
export async function plan(
  nodes: ConstellationNode[] | { [key: string]: ConstellationNode },
  opts?: PlanOpts
): Promise<ConstellationPlan[]> {
  const api = opts?.api ?? new ConstellationApiClient({ apiKey: opts?.apiKey })
  const { refs, groups } = groupNodes(nodes)

  const plans: ConstellationPlan[] = []
  for (const { meta, nodes: groupNodes } of groups) {
    const result = await api
      .planConstellation(meta.workspaceId, {
        ...(opts?.setupSafe != null && { setupSafe: opts.setupSafe }),
        specification: groupNodes.map((n) => nodeToSpec(n, refs)),
      })
      .catch(rejectAs(meta, groupNodes, refs))
    plans.push({ label: meta.label, ...result })
  }

  return plans
}
