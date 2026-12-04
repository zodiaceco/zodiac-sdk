import type {
  ApplyMandatePayload,
  ApplyMandateResult,
  ListMandatesResult,
} from '@zodiaceco/api-types'
import { type UUID } from 'crypto'
import { ApiClient } from './client'

/**
 * Talks to the mandate endpoints, which only accept an organization API key.
 */
export class MandateApiClient extends ApiClient {
  /**
   * Makes the workspace's mandate with the payload's `ref` say what the
   * payload says, and records a new version, with its `source` and `commit`,
   * when that changed anything.
   */
  applyMandate(
    workspaceId: UUID,
    payload: ApplyMandatePayload
  ): Promise<ApplyMandateResult> {
    return this.postJson(`workspace/${workspaceId}/mandate/apply`, payload)
  }

  /**
   * Checks a mandate the way applying it would, without storing anything:
   * what applying it would refuse is refused in the same words.
   */
  checkMandate(
    workspaceId: UUID,
    payload: ApplyMandatePayload
  ): Promise<{ ok: true }> {
    return this.postJson(`workspace/${workspaceId}/mandate/check`, payload)
  }

  /** The workspace's mandates, as their latest versions left them. */
  listMandates(workspaceId: UUID): Promise<ListMandatesResult> {
    return this.get(`workspace/${workspaceId}/mandate`)
  }
}
