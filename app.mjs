import { summarizeLedger } from './model.mjs';

const form = document.querySelector('form');
const output = document.querySelector('#results');
const totals = document.querySelector('#totals');
const groups = document.querySelector('#groups');
const status = document.querySelector('#status');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = cents => currency.format(cents / 100);

function create(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function show(event) {
  event?.preventDefault();
  try {
    const { income, spending, lower, higher } = summarizeLedger(form.elements.input.value);
    totals.replaceChildren(...[['Income', income], ['Spending', spending], ['Balance change', income - spending]].map(([label, amount]) => {
      const metric = create('div');
      metric.append(create('dt', label), create('dd', money(amount)));
      return metric;
    }));
    const maximum = Math.max(1, ...lower.map(item => item.cents), ...higher.map(item => item.cents));
    groups.replaceChildren(...[['Lower expenses', lower], ['Higher expenses', higher]].map(([label, expenses]) => {
      const group = create('section');
      group.className = 'group';
      group.append(create('h3', label));
      if (!expenses.length) {
        group.append(create('p', 'None'));
        return group;
      }
      const items = create('ul');
      items.replaceChildren(...expenses.map(({label: name, cents}) => {
        const row = create('li');
        const track = create('span');
        track.className = 'bar';
        track.setAttribute('aria-hidden', 'true');
        const fill = create('span');
        fill.style.width = (cents / maximum * 100) + '%';
        track.append(fill);
        row.append(create('span', name), create('strong', money(cents)), track);
        return row;
      }));
      group.append(items);
      return group;
    }));
    status.textContent = '';
    output.hidden = false;
  } catch (error) {
    status.textContent = error.message;
    output.hidden = true;
  }
}

document.querySelector('#sample').addEventListener('click', () => { form.reset(); show(); });
form.addEventListener('submit', show);
show();

const ledgerInput=document.querySelector('#input');
ledgerInput.setAttribute('aria-keyshortcuts','Control+Enter Meta+Enter');
ledgerInput.addEventListener('input',()=>{
 output.hidden=true;
 status.textContent='Ledger changed. Summarize again or press Ctrl / ⌘ + Enter.';
});
ledgerInput.addEventListener('keydown',event=>{
 if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();form.requestSubmit();}
});
