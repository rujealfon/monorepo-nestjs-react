import { z } from 'zod';

// The body of Nest's built-in HTTP exceptions, e.g. a 400 from
// StandardSchemaValidationPipe or a NotFoundException. Used to document error
// responses in the OpenAPI document.
export const errorResponseSchema = z
  .object({
    statusCode: z.number().int(),
    message: z.union([z.string(), z.array(z.string())]),
    error: z.string().optional(),
  })
  .meta({ id: 'Error' });
