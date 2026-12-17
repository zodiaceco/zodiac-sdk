import type { Provenance } from './config'

/** Where pushed code comes from: its repository's page and commit. */
export type Origin = { source?: string; commit?: string }

/**
 * A workflow's OIDC token proves the repository and commit it runs for, and
 * Zodiac refuses a push that names others. One asked for that differs is
 * refused here already, rather than after loading everything.
 *
 * `what` names what is pushed, such as "the mandates".
 */
export const provenOrigin = (
  provenance: Provenance,
  { source, commit }: Origin,
  what: string
): Provenance => {
  if (source != null && source !== provenance.source) {
    throw new Error(
      `The source ${source} is not ${provenance.source}, which the workflow's OIDC token proves ${what} come from. Leave out --source (and ZODIAC_SOURCE) when pushing from a workflow.`
    )
  }

  if (commit != null && commit !== provenance.commit) {
    throw new Error(
      `The commit ${commit} is not ${provenance.commit}, which the workflow's OIDC token proves ${what} come from. Leave out --commit (and ZODIAC_COMMIT) when pushing from a workflow.`
    )
  }

  return provenance
}
