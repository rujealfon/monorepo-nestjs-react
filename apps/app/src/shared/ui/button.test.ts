import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Button } from './button'

describe('Button', () => {
  it('renders with the default variant and size', () => {
    const html = renderToStaticMarkup(createElement(Button, null, 'Add task'))
    expect(html).toContain('bg-primary')
    expect(html).toContain('h-8')
    expect(html).toContain('Add task')
  })
})
