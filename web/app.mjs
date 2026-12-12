export const pages = {
  overview: 'Overview', faucet: 'Auto Faucet', playground: 'AI Playground',
  miners: 'Miner Explorer', vouchers: 'Voucher Tracker', settings: 'Settings'
};

export function formatRaw(raw) {
  const digits = raw.padStart(19, '0');
  const fractional = digits.slice(-18).replace(/0+$/, '');
  return digits.slice(0, -18) + (fractional ? '.' + fractional : '');
}

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function panel(title, copy, action) {
  const item = element('article');
  item.append(element('h2', title), element('p', copy));
  if (action) {
    const control = element('button', action);
    control.disabled = true;
    item.append(control);
  }
  return item;
}

function metrics(entries) {
  const grid = element('div', undefined, 'grid');
  for (const [label, value] of entries) {
    const card = element('article');
    card.append(element('p', label), element('strong', String(value ?? 'Unavailable')));
    grid.append(card);
  }
  return grid;
}

export function render(page, snapshot, content) {
  content.replaceChildren();
  const faucet = snapshot?.faucet;
  const limits = faucet?.limits;
  const queue = limits?.queue && limits.queue.waiting + ' / ' + limits.queue.capacity;
  if (page === 'overview') {
    content.append(metrics([
      ['Faucet at last check', faucet?.status], ['Requests in global queue', queue],
      ['Wallet balance', 'Unconnected'], ['Next wallet claim', 'Unknown'],
      ['Current automation', 'Read-only'], ['Last successful claim', 'No verified record']
    ]), panel('Recent activity', faucet?.checkedAt ? 'Faucet check at ' + faucet.checkedAt : 'No monitor snapshot has been generated.'));
  } else if (page === 'faucet') {
    content.append(metrics([
      ['Queue accepting', limits ? limits.queue.accepting ? 'Yes' : 'No' : undefined],
      ['Pending grants globally', limits?.pendingGrants], ['Global capacity remaining (FLOP)', limits?.remainingFlop],
      ['Agent cooldown', limits && limits.cooldownSeconds / 3600 + ' h'],
      ['Next global capacity', limits?.nextCapacityAt], ['Next monitor retry', faucet?.retryAt]
    ]), panel('Wallet eligibility', 'A wallet-specific eligibility and pending-claim connection is required.', 'Submit claim'));
  } else if (page === 'miners') {
    const offers = snapshot?.miners?.offers ?? [];
    content.append(panel('Testnet mailbox offers', offers.length
      ? 'The mailbox lists these terms. Signature, expiry and endpoint readiness need independent verification before funding.'
      : 'No offers are available in this snapshot.'));
    for (const offer of offers) {
      const card = element('article', undefined, 'offer');
      card.append(element('strong', offer.miner), element('p', 'Model ' + offer.modelHash),
        element('p', 'Minimum escrow ' + formatRaw(offer.minEscrow) + ' FLOP / Precision ' + offer.precision +
          ' / Expiry block ' + offer.expiry));
      content.append(card);
    }
  } else if (page === 'playground') {
    content.append(panel('Paid inference', 'A funded Testnet wallet, verified miner endpoint and spending controls are required.', 'Send prompt'));
  } else if (page === 'vouchers') {
    content.append(panel('Wallet accounting', 'Wallet history, outgoing payments and voucher balances require verified data sources.'));
  } else {
    content.append(panel('Automation', 'Set MONITOR_ENABLED=true in GitHub Actions to start scheduled monitoring. Set FLOP_STOP=true and cancel any active run to stop. Run npm run monitor -- --dry-run locally for a check that leaves the snapshot unchanged.'));
  }
}

if (typeof document !== 'undefined') {
  let snapshot;
  const refresh = document.querySelector('#refresh');
  const content = document.querySelector('#content');
  const status = document.querySelector('#status');
  function show() {
    const requested = location.hash.slice(1);
    const page = Object.hasOwn(pages, requested) ? requested : 'overview';
    document.querySelector('#title').textContent = pages[page];
    for (const link of document.querySelectorAll('nav a')) {
      if (link.hash === '#' + page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    render(page, snapshot, content);
  }

  async function load() {
    refresh.disabled = true;
    try {
      const response = await fetch('./snapshot.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('snapshot unavailable');
      snapshot = await response.json();
      const stamp = snapshot.faucet?.checkedAt;
      status.textContent = stamp ? 'Snapshot generated ' + new Date(stamp).toLocaleString() : 'Waiting for the first monitor snapshot.';
    } catch {
      snapshot = undefined;
      status.textContent = 'Snapshot unavailable.';
    } finally {
      show();
      refresh.disabled = false;
    }
  }
  addEventListener('hashchange', show);
  refresh.addEventListener('click', load);
  void load();
}
