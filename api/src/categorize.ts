// Rule-based auto-categorization. Rules are checked in order; the first keyword found in the
// description wins. Order matters: "UBER EATS" must hit Dining before the generic "UBER" → Transport.

export const CATEGORIES = [
  'Income',
  'Groceries',
  'Dining',
  'Transport',
  'Housing',
  'Utilities',
  'Entertainment',
  'Shopping',
  'Health',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];

const RULES: [Category, string[]][] = [
  ['Income', ['salary', 'payroll', 'paycheck', 'refund', 'interest', 'dividend']],
  ['Dining', ['uber eats', 'doordash', 'restaurant', 'cafe', 'coffee', 'starbucks', 'pizza', 'mcdonald', 'swiggy', 'zomato']],
  ['Groceries', ['grocery', 'supermarket', 'walmart', 'costco', 'whole foods', 'trader joe', 'aldi', 'bigbasket']],
  ['Transport', ['uber', 'lyft', 'ola', 'taxi', 'fuel', 'gas station', 'shell', 'metro', 'parking', 'train']],
  ['Housing', ['rent', 'mortgage', 'landlord']],
  ['Utilities', ['electric', 'electricity', 'water bill', 'internet', 'phone bill', 'mobile recharge', 'utility']],
  ['Entertainment', ['netflix', 'spotify', 'cinema', 'movie', 'steam', 'disney']],
  ['Shopping', ['amazon', 'flipkart', 'target', 'ikea', 'mall']],
  ['Health', ['pharmacy', 'doctor', 'hospital', 'clinic', 'gym', 'dental']],
];

// Whole-word match (optional plural "s"), so "ola" (ride app) doesn't match "Coca-Cola" or "Olaf's".
const MATCHERS: [Category, RegExp][] = RULES.map(([category, keywords]) => [
  category,
  new RegExp(`\\b(${keywords.join('|')})s?\\b`, 'i'),
]);

export function categorize(description: string, amount: number): Category {
  for (const [category, pattern] of MATCHERS) {
    // Only positive amounts can be Income; a "refund" debit is just odd data, so skip the rule.
    if (category === 'Income' && amount <= 0) continue;
    if (pattern.test(description)) return category;
  }
  return amount > 0 ? 'Income' : 'Other';
}
