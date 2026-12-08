import type { ExchangeOidcTokenResult } from '@zodiaceco/api-types'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { exchangeGitHubOidcToken } from './oidc'

const REQUEST_URL = 'https://pipelines.example.test/token?api-version=2.0'

const exchanged: ExchangeOidcTokenResult = {
  token: 'zodiac_oidc_00000000-0000-4000-8000-000000000000',
  expiresAt: '2026-12-08T12:00:00.000Z',
  source: 'https://github.com/gnosisguild/treasury',
  commit: 'def456',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('exchangeGitHubOidcToken', () => {
  const env = { ...process.env }

  beforeEach(() => {
    process.env.ACTIONS_ID_TOKEN_REQUEST_URL = REQUEST_URL
    process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'request-token'
  })

  afterEach(() => {
    process.env = { ...env }
  })

  it("requests GitHub's token for Zodiac's origin and exchanges it with the organization", async () => {
    const fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith('https://pipelines.')
        ? json({ value: 'github-jwt' })
        : json(exchanged)
    )

    await expect(
      exchangeGitHubOidcToken({
        organizationId: 'org-1',
        apiUrl: 'https://app.example.test/api/v1/',
        fetch: fetch as unknown as typeof globalThis.fetch,
      })
    ).resolves.toEqual(exchanged)

    const [[tokenUrl, tokenInit], [exchangeUrl, exchangeInit]] = fetch.mock
      .calls as unknown as [URL, RequestInit][]

    expect(tokenUrl.searchParams.get('audience')).toBe(
      'https://app.example.test'
    )
    expect(tokenUrl.searchParams.get('api-version')).toBe('2.0')
    expect(tokenInit.headers).toEqual({
      authorization: 'Bearer request-token',
    })

    expect(String(exchangeUrl)).toBe(
      'https://app.example.test/api/v1/organization/org-1/oidc/token'
    )
    expect(exchangeInit.method).toBe('POST')
    expect(JSON.parse(exchangeInit.body as string)).toEqual({
      provider: 'github',
      token: 'github-jwt',
    })
  })

  it('asks for the id-token permission in a job that may not request a token', async () => {
    delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL
    delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
    process.env.GITHUB_ACTIONS = 'true'

    await expect(
      exchangeGitHubOidcToken({ organizationId: 'org-1' })
    ).rejects.toThrow('permissions: id-token: write')
  })

  it('says it only works in GitHub Actions elsewhere', async () => {
    delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL
    delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
    delete process.env.GITHUB_ACTIONS

    await expect(
      exchangeGitHubOidcToken({ organizationId: 'org-1' })
    ).rejects.toThrow('only works in a GitHub Actions job')
  })

  it('passes on why Zodiac refused the token', async () => {
    const fetch = mock(async (input: RequestInfo | URL) =>
      String(input).startsWith('https://pipelines.')
        ? json({ value: 'github-jwt' })
        : json(
            {
              error: {
                message:
                  'The organization "org-1" does not trust gnosisguild/treasury to push to it.',
              },
            },
            404
          )
    )

    await expect(
      exchangeGitHubOidcToken({
        organizationId: 'org-1',
        apiUrl: 'https://app.example.test/api/v1',
        fetch: fetch as unknown as typeof globalThis.fetch,
      })
    ).rejects.toThrow('does not trust gnosisguild/treasury')
  })
})
