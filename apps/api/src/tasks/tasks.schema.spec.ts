import { insertTaskSchema, patchTaskSchema } from './tasks.schema.js';

describe('insertTaskSchema', () => {
  it('accepts a name and defaults nothing it does not know', () => {
    expect(insertTaskSchema.parse({ name: 'Write docs' })).toEqual({
      name: 'Write docs',
    });
  });

  it('trims the name and rejects an empty one', () => {
    expect(insertTaskSchema.parse({ name: '  Ship  ', done: true })).toEqual({
      name: 'Ship',
      done: true,
    });
    expect(insertTaskSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('rejects a name over 500 characters', () => {
    expect(insertTaskSchema.safeParse({ name: 'x'.repeat(501) }).success).toBe(
      false,
    );
  });

  it('requires a name', () => {
    expect(insertTaskSchema.safeParse({ done: true }).success).toBe(false);
  });

  it('drops the columns the database sets', () => {
    const parsed = insertTaskSchema.parse({
      name: 'A',
      id: 7,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    });
    expect(parsed).toEqual({ name: 'A' });
  });
});

describe('patchTaskSchema', () => {
  it('makes every field optional', () => {
    expect(patchTaskSchema.parse({ name: 'B' })).toEqual({ name: 'B' });
    expect(patchTaskSchema.parse({ done: true })).toEqual({ done: true });
  });

  it('rejects an empty patch', () => {
    expect(patchTaskSchema.safeParse({}).success).toBe(false);
    expect(patchTaskSchema.safeParse({ id: 1 }).success).toBe(false);
  });

  it('keeps the name refinement', () => {
    expect(patchTaskSchema.safeParse({ name: '' }).success).toBe(false);
  });

  it('drops the columns the database sets', () => {
    expect(
      patchTaskSchema.parse({ id: 1, createdAt: new Date(0), done: false }),
    ).toEqual({
      done: false,
    });
  });
});
