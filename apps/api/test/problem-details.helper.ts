import { PROBLEM_DETAILS_MEDIA_TYPE } from './../src/common/problem-details.js';

export interface ProblemResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: any;
}

export function problem(status: number, body: Record<string, unknown> = {}) {
  return (response: ProblemResponse) => {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toBe(PROBLEM_DETAILS_MEDIA_TYPE);
    expect(response.body).toMatchObject({
      type: expect.any(String),
      title: expect.any(String),
      status,
      ...body,
    });
  };
}
