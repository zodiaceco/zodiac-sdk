import type {
  GetAddressBookResult,
  StageAddressBookImportPayload,
  StageAddressBookImportResult,
} from '@zodiaceco/api-types'
import { ApiClient } from './client'

export class AddressBookApiClient extends ApiClient {
  /** Every entry of the organization's address book. */
  getAddressBook(): Promise<GetAddressBookResult> {
    return this.get('address-book')
  }

  /**
   * Puts names up for review in the organization's address book, in place of
   * the import that waited for review. Nothing changes in the address book
   * until someone applies the import in Zodiac.
   */
  stageImport(
    payload: StageAddressBookImportPayload
  ): Promise<StageAddressBookImportResult> {
    return this.postJson('address-book/imports', payload)
  }
}
