import { categorize } from '../src/categorize';

describe('categorize', () => {
  it.each([
    ['WHOLE FOODS #123', -54.2, 'Groceries'],
    ['UBER *TRIP HELP.UBER.COM', -18, 'Transport'],
    ['UBER EATS order 42', -25, 'Dining'], // more specific rule must win over "uber"
    ['Netflix.com', -15.49, 'Entertainment'],
    ['Spotify Premium', -10.99, 'Entertainment'],
    ['Costco wholesale', -80, 'Groceries'],
    ['ACME Corp Payroll', 4200, 'Income'],
    ['Monthly rent - landlord', -1500, 'Housing'],
    ['CVS Pharmacy', -12, 'Health'],
    ['Random shop xyz', -9, 'Other'],
    ['Coca-Cola vending', -2, 'Other'], // "ola" must not match inside "Cola"
    ["Olaf's Bakery", -6, 'Other'],
    ['Joe Restaurants Inc', -30, 'Dining'], // plural still matches
    ["McDonald's 0042", -8, 'Dining'],
    ['City Electricity Board', -60, 'Utilities'],
  ])('%s (%d) → %s', (description, amount, expected) => {
    expect(categorize(description, amount)).toBe(expected);
  });

  it('treats any unmatched positive amount as Income', () => {
    expect(categorize('Venmo from Sam', 40)).toBe('Income');
  });

  it('never labels a debit as Income', () => {
    expect(categorize('Refund processing fee', -2)).toBe('Other');
  });
});
