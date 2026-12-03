import { ListAccountsResult, ListUsersResult } from '@zodiaceco/api-types'
import { ApiClient } from './client'

export class OrganizationApiClient extends ApiClient {
  /**
   * Every account the workspaces of this org hold, grouped by workspace.
   *
   * Only accounts that exist on chain are listed, so every entry carries an
   * address something was deployed to.
   */
  listAccounts(): Promise<ListAccountsResult> {
    return this.get('accounts')
  }

  /** Every member of this org, with the personal safes they have activated. */
  listUsers(): Promise<ListUsersResult> {
    return this.get('users')
  }
}
