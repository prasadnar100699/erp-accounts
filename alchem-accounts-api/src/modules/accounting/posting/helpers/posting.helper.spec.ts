import { PostingHelper } from './posting.helper';

describe('PostingHelper.round', () => {
  it.each([
    [125.49, 125],
    [125.5, 126],
    [125.99, 126],
    [0.49, 0],
    [0.5, 1],
    [-125.49, -125],
    [-125.5, -126],
  ])('rounds %s to %s using the Posting Centre rule', (input, expected) => {
    expect(PostingHelper.round(input)).toBe(expected);
  });

  it('returns zero for non-finite values', () => {
    expect(PostingHelper.round(Number.NaN)).toBe(0);
    expect(PostingHelper.round(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
