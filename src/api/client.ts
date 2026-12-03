import assert from 'assert'
import { handleApiError } from './handleApiError'
import { jsonStringify } from './jsonStringify'

const DEFAULT_API_URL = 'https://app.zodiac.eco/api/v1'

export type Options = {
  workspace?: string
  apiKey?: string
  baseUrl?: string
  fetch?: typeof globalThis.fetch
  headers?: Record<string, string>
}

export class ApiClient {
  private apiKey: string
  private baseUrl: string
  private _fetch: typeof fetch
  private headers: Record<string, string>

  constructor({
    // Read `ZODIAC_API_URL`/`ZODIAC_API_KEY` lazily at construction time
    // rather than at module load: the CLI loads `.env` (and `init` writes a
    // fresh one) before the first client is created, so capturing them at
    // import time would bake in the default and ignore the user's config.
    baseUrl = process.env.ZODIAC_API_URL ?? DEFAULT_API_URL,
    fetch: customFetch = fetch,
    headers = {},
    apiKey = process.env.ZODIAC_API_KEY,
  }: Options = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, '')
    this._fetch = customFetch
    this.headers = headers

    assert(
      apiKey,
      'No API key provided to the API client. Either pass it as the "apiKey" option or set the ZODIAC_API_KEY environment variable.'
    )

    this.apiKey = apiKey
  }

  protected async postJson(endpoint: string, payload: unknown) {
    const res = await this._fetch(`${this.baseUrl}/${endpoint}`, {
      method: 'POST',
      headers: {
        ...this.headers,
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: jsonStringify(payload),
    })
    if (!res.ok) {
      await handleApiError(res)
    }

    return res.json()
  }

  protected async get(endpoint: string) {
    const res = await this._fetch(`${this.baseUrl}/${endpoint}`, {
      headers: { ...this.headers, authorization: `Bearer ${this.apiKey}` },
    })

    if (!res.ok) {
      await handleApiError(res)
    }

    return res.json()
  }
}
