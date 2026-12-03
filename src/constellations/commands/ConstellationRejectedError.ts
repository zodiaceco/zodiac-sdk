import { ApiRequestError, formatIssues } from '../../api'

/**
 * Zodiac refused a constellation as it was pushed. Each issue names the node
 * it concerns by the name it was pushed under, followed by the path within it.
 */
export class ConstellationRejectedError extends Error {
  readonly issues: { path: string; message: string }[]

  constructor(
    label: string,
    error: ApiRequestError,
    nameNode: (index: number) => string
  ) {
    const issues = error.issues.map(({ path, message }) => {
      const [root, index, ...rest] = path

      return {
        path:
          root === 'specification' && typeof index === 'number'
            ? [nameNode(index), ...rest].join(' › ')
            : path.join(' › '),
        message,
      }
    })

    const headline = `Zodiac refused the constellation "${label}". ${error.reason}`

    super(issues.length > 0 ? formatIssues(headline, issues) : headline)

    this.name = 'ConstellationRejectedError'
    this.issues = issues
  }
}
