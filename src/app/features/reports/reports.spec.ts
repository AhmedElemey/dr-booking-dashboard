import { REFERRAL_NOT_ANSWERED, referralItems } from './reports';

describe('referralItems', () => {
  const label = (source: string) => `label:${source}`;

  it('lists the chosen answers in the order sent and puts "not answered" last', () => {
    const items = referralItems(
      [
        { source: REFERRAL_NOT_ANSWERED, count: 4 },
        { source: 'google', count: 5 },
        { source: 'friend', count: 2 },
      ],
      label,
    );
    expect(items).toEqual([
      { name: 'label:google', values: [5] },
      { name: 'label:friend', values: [2] },
      { name: `label:${REFERRAL_NOT_ANSWERED}`, values: [4] },
    ]);
  });

  it('is empty when the API sent nothing, as it does for everyone but the clinic admin', () => {
    expect(referralItems(undefined, label)).toEqual([]);
    expect(referralItems(null, label)).toEqual([]);
  });
});
