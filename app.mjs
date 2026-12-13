import { analyze } from './model.mjs';
const form = document.querySelector('form');
const output = document.querySelector('#results');
function show(event) {
  event?.preventDefault();
  output.replaceChildren();
  try {
    for (const [label, value] of analyze(form.elements.input.value)) {
      const heading = document.createElement('dt');
      const detail = document.createElement('dd');
      heading.textContent = label;
      detail.textContent = value;
      output.append(heading, detail);
    }
  } catch (error) {
    output.textContent = error.message;
  }
}
form.addEventListener('submit', show);

show();
