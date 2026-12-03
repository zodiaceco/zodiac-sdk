import { describe, expect, it } from 'bun:test'
import { html } from './html'

describe('html', () => {
  it('escapes interpolated strings', () => {
    const value = `<script>alert("x")</script> & 'y'`

    expect(html`<p>${value}</p>`.toString()).toBe(
      '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p>'
    )
  })

  it('escapes values in attributes', () => {
    const href = `https://example.test/?a=1&b="2"`

    expect(html`<a href="${href}">x</a>`.toString()).toBe(
      '<a href="https://example.test/?a=1&amp;b=&quot;2&quot;">x</a>'
    )
  })

  it('places html fragments as they are', () => {
    const body = html`<p>${'<b>'}</p>`

    expect(html`<main>${body}</main>`.toString()).toBe(
      '<main><p>&lt;b&gt;</p></main>'
    )
  })

  it('leaves the template itself alone', () => {
    expect(html`<p>didn't & won't</p>`.toString()).toBe("<p>didn't & won't</p>")
  })

  it('joins arrays and renders nothing for empty values', () => {
    const items = ['a', '<b>'].map((item) => html`<li>${item}</li>`)

    // Exact whitespace matters here, which prettier would reflow.
    // prettier-ignore
    expect(html`<ul>${items}</ul>${null}${undefined}${false}${0}`.toString()).toBe(
      '<ul><li>a</li><li>&lt;b&gt;</li></ul>0'
    )
  })
})
