export const pages = {
  overview: 'Overview', faucet: 'Auto Faucet', playground: 'AI Playground',
  miners: 'Miner Explorer', vouchers: 'Voucher Tracker', settings: 'Settings'
};

export function formatRaw(raw) {
  const digits = raw.padStart(19, '0');
  const fractional = digits.slice(-18).replace(/0+$/, '');
  return digits.slice(0, -18) + (fractional ? '.' + fractional : '');
}

async function checkOfferFromPanel(offer, max, status) {
  const params = new URLSearchParams({
    miner: offer.miner, model: offer.modelHash, precision: offer.precision, max
  });
  status.textContent = 'Checking signed offers at finalized Testnet state...';
  try {
    const response = await fetch('./verify-offer.json?' + params, { cache: 'no-store' });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    const messages = {
      'no-matching-offers': 'No current signed offer matches this budget.',
      'invalid-input': 'Enter a positive FLOP amount using up to 18 decimal places.',
      busy: 'Another offer is being checked.',
      stopped: 'Local operations are stopped.'
    };
    if (result.status === 'signed-offers-verified' && Array.isArray(result.offers) && result.offers.length) {
      status.textContent = result.offers.length + ' matching signed offers at block ' +
        result.finalizedBlock + '. Endpoint readiness and fees still need verification.';
    } else {
      status.textContent = messages[result.status] ?? 'Verification is temporarily unavailable.';
    }
  } catch {
    status.textContent = 'Verification is temporarily unavailable.';
  }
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
  const wallet = snapshot?.localWallet;
  const walletBalance = /^\d{1,40}$/.test(wallet?.free ?? '') ? formatRaw(wallet.free) + ' FLOP' :
    wallet?.status === 'unavailable' ? 'Unavailable' : 'Unconnected';
  const queue = limits?.queue && limits.queue.waiting + ' / ' + limits.queue.capacity;
  const claim = snapshot?.localClaim;
  const lastClaim = claim?.status === 'reported-transfer-verified'
    ? 'Transfer at block ' + claim.block : 'No verified transfer';
  if (page === 'overview') {
    content.append(metrics([
      ['Faucet at last check', faucet?.status], ['Requests in global queue', queue],
      ['Wallet balance', walletBalance], ['Next wallet claim', 'Unknown'],
      ['Current automation', 'Read-only'], ['Last verified claim transfer', lastClaim]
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
      if (typeof location !== 'undefined' && location.hostname === '127.0.0.1') {
        const form = element('form');
        const label = element('label', 'Maximum escrow (FLOP) ');
        const budget = element('input');
        budget.name = 'budget';
        budget.inputMode = 'decimal';
        budget.maxLength = 39;
        budget.value = formatRaw(offer.minEscrow);
        label.append(budget);
        const button = element('button', 'Verify signed offer');
        const status = element('p');
        status.setAttribute('role', 'status');
        form.append(label, button, status);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          button.disabled = true;
          try {
            await checkOfferFromPanel(offer, budget.value.trim(), status);
          } finally {
            button.disabled = false;
          }
        });
        card.append(form);
      }
      content.append(card);
    }
  } else if (page === 'playground') {
    content.append(panel('Paid inference', 'A funded Testnet wallet, verified miner endpoint and spending controls are required.', 'Send prompt'));
  } else if (page === 'vouchers') {
    content.append(metrics([
      ['Available Testnet balance', walletBalance],
      ['Latest verified incoming transfer', claim?.amount ? formatRaw(claim.amount) + ' FLOP' : lastClaim],
      ['Agent voucher balance', 'Unavailable'],
      ['Verified inference spend', 'Unavailable']
    ]));
    const activity = claim?.status === 'reported-transfer-verified'
      ? 'Recorded transfer verified at block ' + claim.block + ' on ' + claim.checkedAt + '.'
      : 'No locally verified transfer has been recorded.';
    content.append(panel('Local transfer evidence', activity),
      panel('Voucher data', 'A verified voucher source is required. Wallet balances and transfers do not establish voucher eligibility.'));
  } else {
    content.append(panel('Automation', 'Set MONITOR_ENABLED=true in GitHub Actions to start scheduled monitoring. Set FLOP_STOP=true and cancel any active run to stop. Run npm run monitor -- --dry-run locally for a check that leaves the snapshot unchanged.'));
  }
}

export async function listSubWalletAccounts(providers) {
  const wallet = await providers?.['subwallet-js']?.enable('FLOP Agent Station');
  if (!wallet) throw new Error('extension unavailable');
  const accounts = await wallet.accounts.get();
  if (!Array.isArray(accounts)) throw new Error('invalid extension accounts');
  return [...new Set(accounts.map(account => account?.address)
    .filter(address => typeof address === 'string' && /^[1-9A-HJ-NP-Za-km-z]{47,50}$/.test(address)))];
}

if (typeof document !== 'undefined') {
  let snapshot;
  let loadId = 0;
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
    if (page === 'faucet' && snapshot?.walletExtension === 'subwallet') {
      const item = panel('SubWallet', 'Connect to view the accounts shared by your browser extension.');
      const connect = element('button', 'Connect SubWallet');
      const result = element('p');
      result.setAttribute('role', 'status');
      connect.addEventListener('click', async () => {
        connect.disabled = true;
        try {
          const accounts = await listSubWalletAccounts(window.injectedWeb3);
          result.textContent = accounts.length ? accounts.join(' / ') : 'No Substrate accounts shared.';
        } catch {
          result.textContent = 'SubWallet connection unavailable. Open this local page in a browser with the extension enabled.';
        } finally {
          connect.disabled = false;
        }
      });
      item.append(connect, result);
      content.append(item);
    }
  }

  async function load() {
    refresh.disabled = true;
    const id = ++loadId;
    const local = ['127.0.0.1', 'localhost'].includes(location.hostname)
      ? fetch('./local-wallet.json', { cache: 'no-store' })
        .then(response => response.ok ? response.json() : undefined)
        .catch(() => undefined)
      : Promise.resolve(undefined);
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
    const wallet = await local;
    if (wallet && id === loadId) {
      snapshot = { ...snapshot, ...wallet };
      show();
    }
  }
  addEventListener('hashchange', show);
  refresh.addEventListener('click', load);
  void load();
}
