export function summarizeLedger(input) {
  let income = 0;
  let spending = 0;
  const expenses = [];
  const rows = input.trim().split(/\r?\n/);
  if (rows.length > 1000) throw Error('Use up to 1,000 entries.');
  for (const [index, line] of rows.entries()) {
    const match = /^([^,]+),\s*(-?)(\d{1,8})(?:\.(\d{1,2}))?$/.exec(line.trim());
    if (!match || !match[1].trim()) throw Error('Check the label and amount on line ' + (index + 1));
    const cents = Number(match[3]) * 100 + Number((match[4] || '').padEnd(2, '0'));
    if (match[2] && cents) {
      spending += cents;
      expenses.push({ label: match[1].trim(), cents });
    } else income += cents;
  }
  expenses.sort((a, b) => a.cents - b.cents);
  let split = expenses.length;
  let gap = 0;
  for (let i = 1; i < expenses.length; i++) {
    const difference = expenses[i].cents - expenses[i - 1].cents;
    if (difference > gap) { gap = difference; split = i; }
  }
  return { income, spending, lower: expenses.slice(0, split), higher: expenses.slice(split) };
}

export function analyze(input) {
  const { income, spending, lower, higher } = summarizeLedger(input);
  const money = cents => (cents / 100).toFixed(2);
  const list = rows => rows.map(row => row.label + ' $' + money(row.cents)).join(', ') || 'None';
  return [
    ['Income', '$' + money(income)], ['Spending', '$' + money(spending)],
    ['Balance change', '$' + money(income - spending)],
    ['Lower expenses', list(lower)], ['Higher expenses', list(higher)]
  ];
}
