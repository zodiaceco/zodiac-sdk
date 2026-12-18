import {
  ApplyConstellationPayload,
  ApplyConstellationResult,
  PlanConstellationPayload,
  PlanConstellationResult,
} from '@zodiaceco/api-types'
import { type UUID } from 'crypto'
import { ApiClient } from './client'

export class ConstellationApiClient extends ApiClient {
  /**
   * Stores a specification as the constellation's next revision, and answers
   * with a url to review and deploy it. Applying does not deploy anything, and
   * re-applying an undeployed revision replaces it rather than stacking.
   */
  applyConstellation(
    workspaceId: UUID,
    payload: ApplyConstellationPayload
  ): Promise<ApplyConstellationResult> {
    return this.postJson(
      `workspace/${workspaceId}/constellation/apply`,
      payload
    )
  }

  /**
   * Checks a specification the way applying it would, without storing
   * anything: what applying it would refuse is refused in the same words.
   */
  checkConstellation(
    workspaceId: UUID,
    payload: ApplyConstellationPayload
  ): Promise<{ ok: true }> {
    return this.postJson(
      `workspace/${workspaceId}/constellation/check`,
      payload
    )
  }

  /**
   * Plans the transactions deploying a specification would take, without
   * storing or sending anything.
   */
  planConstellation(
    workspaceId: UUID,
    payload: PlanConstellationPayload
  ): Promise<PlanConstellationResult> {
    return this.postJson(`workspace/${workspaceId}/constellation/plan`, payload)
  }
}
