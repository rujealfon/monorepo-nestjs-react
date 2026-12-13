import { shouldServeOpenApi } from './openapi.js';

describe('shouldServeOpenApi', () => {
  it('serves the docs outside production by default', () => {
    expect(shouldServeOpenApi({ NODE_ENV: 'development' })).toBe(true);
    expect(shouldServeOpenApi({ NODE_ENV: 'test' })).toBe(true);
    expect(shouldServeOpenApi({})).toBe(true);
  });

  it('hides them in production by default', () => {
    expect(shouldServeOpenApi({ NODE_ENV: 'production' })).toBe(false);
  });

  it('follows OPENAPI_ENABLED when it is set', () => {
    expect(
      shouldServeOpenApi({ NODE_ENV: 'production', OPENAPI_ENABLED: true }),
    ).toBe(true);
    expect(
      shouldServeOpenApi({ NODE_ENV: 'development', OPENAPI_ENABLED: false }),
    ).toBe(false);
  });
});
