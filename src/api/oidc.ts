import type {
  ExchangeOidcTokenPayload,
  ExchangeOidcTokenResult,
} from '@zodiaceco/api-types'
import { handleApiError } from './handleApiError'

const DEFAULT_API_URL = 'https://app.zodiac.eco/api/v1'

export type GitHubOidcOptions = {
  /** The organization that trusts the workflow's repository as a publisher. */
  organizationId: string
  /** @default `ZODIAC_API_URL`, or the API of app.zodiac.eco */
  apiUrl?: string
  fetch?: typeof globalThis.fetch
}

/**
 * Trades the OIDC token GitHub Actions issues to the running workflow for a
 * short-lived Zodiac token of `organizationId`. It works only once the
 * organization has added the workflow's repository as a trusted publisher.
 *
 * The token stands in for an organization API key. `source` and `commit` are
 * what it proves about the run: a mandate or constellation pushed with it has
 * to name them.
 */
export const exchangeGitHubOidcToken = async ({
  organizationId,
  apiUrl = process.env.ZODIAC_API_URL ?? DEFAULT_API_URL,
  fetch: customFetch = fetch,
}: GitHubOidcOptions): Promise<ExchangeOidcTokenResult> => {
  const baseUrl = apiUrl.replace(/\/$/, '')
  // Zodiac only accepts tokens GitHub issued for its own origin.
  const audience = new URL(baseUrl).origin

  const token = await requestGitHubIdToken(audience, customFetch)

  const response = await customFetch(
    `${baseUrl}/organization/${encodeURIComponent(organizationId)}/oidc/token`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'github',
        token,
      } satisfies ExchangeOidcTokenPayload),
    }
  )

  if (!response.ok) {
    await handleApiError(response)
  }

  return response.json() as Promise<ExchangeOidcTokenResult>
}

/**
 * Whether this runs in a GitHub Actions job that may request an OIDC token,
 * which takes `permissions: id-token: write`.
 */
export const canRequestGitHubIdToken = () =>
  Boolean(
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL &&
    process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
  )

const requestGitHubIdToken = async (
  audience: string,
  customFetch: typeof globalThis.fetch
): Promise<string> => {
  const { ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN } =
    process.env

  if (!ACTIONS_ID_TOKEN_REQUEST_URL || !ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
    throw new Error(
      process.env.GITHUB_ACTIONS === 'true'
        ? 'This job may not request an OIDC token from GitHub. Give it `permissions: id-token: write`.'
        : 'Exchanging an OIDC token for a Zodiac token only works in a GitHub Actions job.'
    )
  }

  const url = new URL(ACTIONS_ID_TOKEN_REQUEST_URL)
  url.searchParams.set('audience', audience)

  const response = await customFetch(url, {
    headers: { authorization: `Bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
  })

  if (!response.ok) {
    throw new Error(
      `GitHub did not issue an OIDC token (${response.status} ${response.statusText}).`
    )
  }

  const { value } = (await response.json()) as { value?: unknown }

  if (typeof value !== 'string' || value === '') {
    throw new Error('GitHub answered the OIDC token request without a token.')
  }

  return value
}
