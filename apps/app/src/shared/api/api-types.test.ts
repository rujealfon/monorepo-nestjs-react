import { describe, expect, it } from 'vitest'

// The API's committed OpenAPI document, as text: its ProblemDetails `type`
// description names the validation URI the API sends.
import openApiDocument from '../../../../api/openapi.json?raw'
import { VALIDATION_PROBLEM_TYPE, zProblemDetails } from './api-types'

describe('zProblemDetails', () => {
  it('keeps only the known fields of a problem details body', () => {
    expect(
      zProblemDetails.parse({
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: 'Task not found',
        extra: 'dropped',
      }),
    ).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Task not found',
    })
  })

  it('still parses an errors entry located by a member it does not know', () => {
    expect(
      zProblemDetails.parse({
        type: VALIDATION_PROBLEM_TYPE,
        title: 'Validation failed',
        status: 400,
        errors: [
          { detail: 'Name is required', pointer: '#/name' },
          { detail: 'Stale version', header: 'If-Match' },
        ],
      }).errors,
    ).toEqual([
      { detail: 'Name is required', pointer: '#/name' },
      { detail: 'Stale version' },
    ])
  })
})

describe('VALIDATION_PROBLEM_TYPE', () => {
  it('is the validation type the API documents for ProblemDetails', () => {
    const document = JSON.parse(openApiDocument) as {
      components: {
        schemas: {
          ProblemDetails: { properties: { type: { description: string } } }
        }
      }
    }
    expect(
      document.components.schemas.ProblemDetails.properties.type.description,
    ).toContain(`"${VALIDATION_PROBLEM_TYPE}"`)
  })
})
