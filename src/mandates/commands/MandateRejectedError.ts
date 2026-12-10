import { ApiRequestError, formatIssues } from '../../api'
import type { Mandate } from '../mandate'

/**
 * Zodiac refused a mandate as it was pushed. Each issue names the entry it
 * concerns the way the mandate declares it — a class by its key, a vault by
 * the label or address it was given — rather than by its position in the
 * pushed payload.
 */
export class MandateRejectedError extends Error {
  readonly ref: string
  readonly issues: { path: string; message: string }[]

  constructor(ref: string, mandate: Mandate, error: ApiRequestError) {
    const issues = error.issues.map(({ path, message }) => ({
      path: namePath(mandate, path).join(' › '),
      message,
    }))

    const headline = `Zodiac refused the mandate ${ref} ("${mandate.label}"). ${error.reason}`

    super(issues.length > 0 ? formatIssues(headline, issues) : headline)

    this.name = 'MandateRejectedError'
    this.ref = ref
    this.issues = issues
  }
}

const namePath = (
  mandate: Mandate,
  [root, index, ...rest]: (string | number)[]
): (string | number)[] => {
  const name =
    typeof index === 'number' ? nameEntry(mandate, root, index) : null

  if (name == null) {
    return [root, index, ...rest].filter((part) => part !== undefined)
  }

  return [root, name, ...rest]
}

const nameEntry = (
  mandate: Mandate,
  root: string | number,
  index: number
): string | null => {
  switch (root) {
    case 'sleeves':
      return mandate.sleeves[index]?.ref ?? null
    case 'classes':
      return mandate.classes[index]?.ref ?? null
    case 'counterparties':
      return mandate.counterparties[index]?.ref ?? null
    case 'caps':
      return mandate.caps?.[index]?.ref ?? null
    case 'floors':
      return mandate.floors?.[index]?.ref ?? null
    case 'assets': {
      const asset = mandate.assets[index]
      return asset == null ? null : `"${asset.label}"`
    }
    case 'vaults': {
      const vault = mandate._mandate.declaredVaults[index]
      return vault == null ? null : `"${vault}"`
    }
    default:
      return null
  }
}
