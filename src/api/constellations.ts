import {
  ApplyConstellationPayload,
  ApplyConstellationResult,
  ResolveConstellationPayload,
  ResolveConstellationResult,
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
   * Reports what the accounts a specification names look like on chain.
   *
   * Declarations are merged over what is read, and a node with no address is
   * resolved against the setup safe of whoever's API key asks — describing the
   * account *that* caller would deploy. Name accounts by address and declare
   * nothing to be told only what is there, the same for every key.
   */
  resolveConstellation(
    workspaceId: UUID,
    payload: ResolveConstellationPayload
  ): Promise<ResolveConstellationResult> {
    return this.postJson(
      `workspace/${workspaceId}/constellation/resolve`,
      payload
    )
  }
}
