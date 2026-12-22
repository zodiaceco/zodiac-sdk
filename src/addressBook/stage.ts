import type { StageAddressBookImportResult } from '@zodiaceco/api-types'
import { AddressBookApiClient } from '../api'
import {
  describeChanges,
  describeHint,
  type AddressBookEntry,
  type AddressDeclaration,
} from './changes'

type StageOptions = {
  apiKey?: string
  /** Where the declarations come from, shown next to the import. */
  source: string
  /** The commit of `source` they are pushed from. */
  commit?: string
  /** The address book as the last pull saw it, to explain renames with. */
  book: readonly AddressBookEntry[]
}

/**
 * Puts the declared names up for review in the address book, after printing
 * what each declaration renames there. Nothing is written to the address book
 * until someone applies the import in Zodiac.
 */
export const stageDeclarations = async (
  declarations: readonly AddressDeclaration[],
  { apiKey, source, commit, book }: StageOptions
): Promise<StageAddressBookImportResult> => {
  for (const declaration of declarations) {
    const hint = describeHint(declaration, describeChanges(book, declaration))

    if (hint != null) {
      console.warn(`warning: ${hint}`)
    }
  }

  return new AddressBookApiClient({ apiKey }).stageImport({
    source,
    commit,
    entries: declarations.map(({ address, name, chains }) => ({
      address,
      name,
      chains: chains === 'all' ? 'all' : [...chains],
    })),
  })
}
