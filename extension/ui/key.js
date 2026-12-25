// Card for the user's own Tiingo key, shown on the US tab. The stored key is never read back into the page.
import { t, el, button, send, errorText } from './common.js';

export async function keyCard(node, market, changed) {
  node.hidden = market !== 'us';
  if (node.hidden) return;
  const status = await send({ type: 'keyStatus' });
  const save = async (key) => {
    const reply = await send({ type: 'setKey', key });
    if (reply.ok) return changed();
    node.querySelector('[role=alert]').textContent = errorText(reply.error);
  };
  if (status.ok && status.data.saved) {
    node.className = node.className.replace(' open', '');
    node.replaceChildren(el('span', 'muted', t('keySaved')), button('', t('keyRemove'), () => save('')), el('p', 'alert'));
    node.lastChild.setAttribute('role', 'alert');
    return;
  }
  const input = Object.assign(el('input', ''), { type: 'password', id: 'apiKey', autocomplete: 'off', spellcheck: false });
  const label = Object.assign(el('label', '', t('keyLabel')), { htmlFor: 'apiKey' });
  const link = Object.assign(el('a', '', t('keyGet')), { href: 'https://www.tiingo.com', target: '_blank', rel: 'noreferrer' });
  const form = el('form', '', input, el('button', 'primary', t('keySave')));
  form.addEventListener('submit', (event) => { event.preventDefault(); save(input.value); });
  const alert = el('p', 'alert');
  alert.setAttribute('role', 'alert');
  node.classList.add('open');
  node.replaceChildren(label, el('p', 'muted', t('keyWhy'), ' ', link), form, alert);
}
