/** Markup that is already safe to send: built by `html`, never by hand. */
export class Html {
  constructor(private readonly markup: string) {}

  toString() {
    return this.markup
  }
}

type Value = Html | string | number | null | undefined | false | Value[]

/**
 * Builds markup from a template, escaping every interpolated value unless it
 * is itself `Html`, so a fragment can be placed inside a layout. Arrays are
 * joined; `null`, `undefined` and `false` render nothing.
 */
export const html = (strings: TemplateStringsArray, ...values: Value[]) =>
  new Html(
    strings.reduce(
      (markup, string, index) => markup + render(values[index - 1]) + string
    )
  )

const render = (value: Value): string => {
  if (value == null || value === false) return ''
  if (value instanceof Html) return value.toString()
  if (Array.isArray(value)) return value.map(render).join('')
  return escape(String(value))
}

const escape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
