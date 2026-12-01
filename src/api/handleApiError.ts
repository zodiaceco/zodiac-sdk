import type {
  ApplyConstellationPayload,
  ApplyConstellationResult,
  ResolveConstellationPayload,
  ResolveConstellationResult,
  ApiError as ApiErrorResponse,
  ApiErrorIssue,
  ListAccountsResult,
  ListUsersResult,
} from '@zodiaceco/api-types'
import { jsonStringify } from './jsonStringify'

export async function handleApiError(response: Response): Promise<never> {
  const contentType = response.headers.get('content-type')
  if (contentType?.includes('application/json')) {
    const errorData = (await response.json()) as ApiErrorResponse
    let error: ApiRequestError
    try {
      error = new ApiRequestError(errorData.error.message, {
        status: response.status,
        statusText: response.statusText,
        details: errorData.error.details,
      })
    } catch (jsonShapeError) {
      error = new ApiRequestError(
        `Failed parsing error response: ${jsonShapeError}`,
        {
          status: response.status,
          statusText: response.statusText,
          details: errorData,
        }
      )
    }
    throw error
  } else {
    throw new ApiRequestError(
      `${response.status} ${response.statusText}: ${response.url}`,
      {
        status: response.status,
        statusText: response.statusText,
      }
    )
  }
}

export class ApiRequestError extends Error {
  public readonly status: number
  public readonly statusText: string
  public readonly details?: unknown
  /** What the API refused, when it could name each problem. */
  public readonly issues: ApiErrorIssue[]
  /** The API's own summary of the problem. */
  public readonly reason: string

  constructor(
    message: string,
    opts: {
      status: number
      statusText: string
      details?: unknown
      cause?: unknown
    }
  ) {
    const issues = readIssues(opts.details)

    super(
      issues.length > 0
        ? formatIssues(message, issues)
        : ApiRequestError.composeMessage(message, opts.details)
    )
    this.name = 'ApiRequestError'
    this.status = opts.status
    this.statusText = opts.statusText
    this.details = opts.details
    this.issues = issues
    this.reason = message
    if (opts.cause !== undefined) {
      ;(this as any).cause = opts.cause
    }
  }

  private static composeMessage(message: string, details?: unknown) {
    if (details == null) return message
    let detailsString: string
    try {
      detailsString =
        typeof details === 'string' ? details : jsonStringify(details, 2)
    } catch (_err) {
      detailsString = String(details)
    }
    return `${message}\nDetails: ${detailsString}`
  }

  toString() {
    return `${this.name}: ${this.message}`
  }
}

/**
 * The issues of an error response, each naming where in the request it is.
 * Anything that does not look like one is left to the raw details.
 */
const readIssues = (details: unknown): ApiErrorIssue[] => {
  if (
    typeof details !== 'object' ||
    details == null ||
    !('issues' in details)
  ) {
    return []
  }

  const { issues } = details

  if (!Array.isArray(issues)) {
    return []
  }

  return issues.flatMap((issue): ApiErrorIssue[] =>
    typeof issue === 'object' &&
    issue != null &&
    Array.isArray(issue.path) &&
    typeof issue.message === 'string'
      ? [{ path: issue.path, message: issue.message }]
      : []
  )
}

/** A headline and one line per issue, the way a terminal reads best. */
export const formatIssues = (
  headline: string,
  issues: { path: string; message: string }[] | ApiErrorIssue[]
) =>
  [
    `${headline}:`,
    ...issues.map(({ path, message }) => {
      const where = Array.isArray(path) ? path.join(' › ') : path

      return where === '' ? `  • ${message}` : `  • ${where}: ${message}`
    }),
  ].join('\n')

