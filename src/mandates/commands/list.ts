import type { ListMandatesResult } from '@zodiaceco/api-types'
import type { UUID } from 'crypto'
import { MandateApiClient } from '../../api'

type ListMandatesOpts = {
  api?: MandateApiClient
  /** API key for the default client, instead of `ZODIAC_API_KEY`. It has to
   * be an organization key. */
  apiKey?: string
}

/** The mandates of a workspace, as their latest versions left them. */
export function listMandates(
  workspaceId: UUID,
  opts: ListMandatesOpts = {}
): Promise<ListMandatesResult> {
  const api = opts.api ?? new MandateApiClient({ apiKey: opts.apiKey })

  return api.listMandates(workspaceId)
}
