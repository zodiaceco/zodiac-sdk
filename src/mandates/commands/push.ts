import type { ApplyMandateResult } from '@zodiaceco/api-types'
import { ApiRequestError, MandateApiClient } from '../../api'
import type { Mandate } from '../mandate'
import { MandateRejectedError } from './MandateRejectedError'
import {
  entriesOf,
  toPayload,
  type MandateOrigin,
  type Mandates,
} from './specify'

export type PushMandatesOpts = MandateOrigin & {
  /** API client instance. Defaults to a client configured from environment
   * variables. */
  api?: MandateApiClient
  /** API key for the default client, instead of `ZODIAC_API_KEY`. It has to
   * be an organization key. */
  apiKey?: string
}

/**
 * Applies each mandate to its workspace under its ref — the `ref` it was
 * declared with, or else the key it is passed under — and answers with what
 * became of each: its id, its latest version, whether this push changed it,
 * and a url to review it.
 *
 * Every version records where it came from, so `source` and `commit` are
 * required. Pushing what the latest version already says creates no version.
 *
 * ```ts
 * await pushMandates({ treasury }, { source, commit })
 * ```
 */
export async function pushMandates(
  mandates: Mandates,
  opts: PushMandatesOpts
): Promise<(ApplyMandateResult & { ref: string })[]> {
  const api = opts.api ?? new MandateApiClient({ apiKey: opts.apiKey })
  const results: (ApplyMandateResult & { ref: string })[] = []

  for (const [ref, mandate] of entriesOf(mandates)) {
    const result = await api
      .applyMandate(workspaceOf(ref, mandate), toPayload(ref, mandate, opts))
      .catch(rejectAs(ref, mandate))

    results.push({ ref, ...result })
  }

  return results
}

/**
 * Has Zodiac check the given mandates the way {@link pushMandates} would,
 * without storing anything. Throws a {@link MandateRejectedError} for the
 * first mandate Zodiac refuses.
 */
export async function checkMandates(
  mandates: Mandates,
  opts: PushMandatesOpts
): Promise<void> {
  const api = opts.api ?? new MandateApiClient({ apiKey: opts.apiKey })

  for (const [ref, mandate] of entriesOf(mandates)) {
    await api
      .checkMandate(workspaceOf(ref, mandate), toPayload(ref, mandate, opts))
      .catch(rejectAs(ref, mandate))
  }
}

const workspaceOf = (ref: string, mandate: Mandate) => {
  const { workspaceId } = mandate._mandate

  if ((workspaceId as string) === '') {
    throw new Error(
      `The workspace of mandate ${ref} ("${mandate.label}") is not known yet. Run \`zodiac pull-org\` first.`
    )
  }

  return workspaceId
}

/**
 * Whatever Zodiac refuses is said in its own words rather than as a failed
 * request.
 */
const rejectAs =
  (ref: string, mandate: Mandate) =>
  (error: unknown): never => {
    if (
      error instanceof ApiRequestError &&
      error.status >= 400 &&
      error.status < 500 &&
      // Refused as it stands, rather than refused access to.
      error.status !== 401 &&
      error.status !== 403
    ) {
      throw new MandateRejectedError(ref, mandate, error)
    }

    throw error
  }
