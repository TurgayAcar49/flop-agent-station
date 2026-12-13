export const pages = {
  overview: 'Overview', faucet: 'Auto Faucet', playground: 'AI Playground',
  miners: 'Miner Explorer', vouchers: 'Voucher Tracker', settings: 'Settings'
};

export function formatRaw(raw) {
  const digits = raw.padStart(19, '0');
  const fractional = digits.slice(-18).replace(/0+$/, '');
  return digits.slice(0, -18) + (fractional ? '.' + fractional : '');
}

async function checkOfferFromPanel(offer, max, status, fees) {
  const params = new URLSearchParams({
    miner: offer.miner, model: offer.modelHash, precision: offer.precision, max
  });
  if (fees !== undefined) params.set('fees', fees);
  status.textContent = 'Checking signed offers at finalized Testnet state...';
  try {
    const response = await fetch('./verify-offer.json?' + params, { cache: 'no-store' });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    const messages = {
      'no-matching-offers': 'No current signed offer matches this budget.',
      'invalid-input': 'Enter a positive FLOP amount using up to 18 decimal places.',
      'invalid-budget': 'The fee reserve must be positive and below the total budget.',
      'balance-unavailable': 'The wallet balance could not be verified.',
      'balance-below-budget': 'The total budget exceeds the verified free balance.',
      busy: 'Another offer is being checked.',
      stopped: 'Local operations are stopped.'
    };
    if (result.status === 'signed-offers-verified' && Array.isArray(result.offers) && result.offers.length) {
      status.textContent = result.offers.length + ' matching signed offers at block ' +
        result.finalizedBlock + '. Endpoint readiness and fees still need verification.';
      if (result.escrowLimitRaw) status.textContent += ' Escrow ceiling: ' + formatRaw(result.escrowLimitRaw) + ' FLOP.';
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
  const catalog = snapshot?.catalog?.models ?? [];
  const labelFor = offer => catalog.find(model => model.modelHash === offer.modelHash.toLowerCase() &&
    model.precision === offer.precision)?.id;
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
    ]));
    const funded = [wallet?.free, wallet?.reserved].every(value => typeof value === 'string' && /^\d{1,40}$/.test(value))
      && BigInt(wallet.free) + BigInt(wallet.reserved) > 0n;
    const minimum = limits?.minimumRefillSpendFlop;
    if (limits?.starterRequiresZeroBalanceOrSpend && minimum) {
      const starter = funded ? 'This wallet has a balance. A starter claim requires qualifying finalized spend.' :
        'A starter grant requires a zero balance or qualifying finalized spend.';
      content.append(panel('Wallet eligibility', starter + ' The current minimum is ' + minimum +
        ' FLOP paid to an eligible miner. For a refill, qualifying spend must follow the previous grant. ' +
        'This station has no verified spend or account eligibility result.'));
    } else {
      content.append(panel('Wallet eligibility', 'Check current faucet rules and wallet eligibility before signing.'));
    }
    if (['refused', 'rate-limited', 'sdk-refused-before-post', 'outcome-unknown', 'queued'].includes(claim?.status)) {
      const details = [
        claim.status === 'sdk-refused-before-post' ? 'The SDK stopped before sending the claim.' : 'Status: ' + claim.status + '.',
        claim.httpStatus ? 'HTTP ' + claim.httpStatus + '.' : '',
        claim.reason ? 'Reason: ' + claim.reason + '.' : claim.status === 'refused' ? 'The refusal reason was not retained.' : ''
      ].filter(Boolean).join(' ');
      content.append(panel('Last claim attempt', details));
    }
  } else if (page === 'miners') {
    const offers = snapshot?.miners?.offers ?? [];
    content.append(panel('Testnet mailbox offers', offers.length
      ? 'The mailbox lists these terms. Signature, expiry and endpoint readiness need independent verification before funding.'
      : 'No offers are available in this snapshot.'));
    for (const offer of offers) {
      const card = element('article', undefined, 'offer');
      card.append(element('strong', offer.miner), element('p', 'Model ' + (labelFor(offer) ?? offer.modelHash)),
        element('p', 'Minimum escrow ' + formatRaw(offer.minEscrow) + ' FLOP / Precision ' + offer.precision +
          ' / Expiry block ' + offer.expiry),
        element('p', offer.directoryVenueVerified ? 'Mailbox reports a verified venue. Live readiness still needs verification.' :
          'Mailbox has no verified venue for this offer.'));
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
    content.append(panel('Inference budget', 'Check a signed offer against the wallet balance and an explicit fee reserve. This preview cannot open a paid session.'));
    const offers = snapshot?.miners?.offers ?? [];
    const catalogCopy = catalog.length
      ? catalog.length + ' models listed. Catalog entries describe model identities. They do not prove that a wallet-funded session can run.'
      : 'The model catalog is unavailable.';
    content.append(panel('Testnet model catalog', catalogCopy));
    if (typeof location !== 'undefined' && location.hostname === '127.0.0.1' && offers.length) {
      const form = element('form');
      const selection = element('select');
      for (const [index, offer] of offers.entries()) {
        const option = element('option', offer.miner.slice(0, 12) + ' / ' + (labelFor(offer) ?? offer.modelHash.slice(0, 12)) +
          ' / ' + formatRaw(offer.minEscrow) + ' FLOP minimum');
        option.value = String(index);
        selection.append(option);
      }
      const miner = element('label', 'Miner offer ');
      const budget = element('label', 'Total budget (FLOP) ');
      const reserve = element('label', 'Fee reserve (FLOP) ');
      const max = element('input');
      const fees = element('input');
      max.inputMode = fees.inputMode = 'decimal';
      max.required = fees.required = true;
      max.maxLength = fees.maxLength = 39;
      miner.append(selection);
      budget.append(max);
      reserve.append(fees);
      const button = element('button', 'Check budget');
      const status = element('p');
      status.setAttribute('role', 'status');
      form.append(miner, budget, reserve, button, status);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        button.disabled = true;
        try {
          await checkOfferFromPanel(offers[Number(selection.value)], max.value.trim(), status, fees.value.trim());
        } finally {
          button.disabled = false;
        }
      });
      const card = element('article');
      card.append(form);
      content.append(card);
    }
  } else if (page === 'vouchers') {
    content.append(metrics([
      ['Available Testnet balance', walletBalance],
      ['Latest verified incoming transfer', claim?.amount ? formatRaw(claim.amount) + ' FLOP' : lastClaim],
      ['Agent voucher balance', 'Unavailable'],
      ['Indexed direct channels', snapshot?.indexedSpend?.status === 'indexed' ? snapshot.indexedSpend.directChannels : 'Unavailable']
    ]));
    const activity = claim?.status === 'reported-transfer-verified'
      ? 'Recorded transfer verified at block ' + claim.block + ' on ' + claim.checkedAt + '.'
      : 'No locally verified transfer has been recorded.';
    content.append(panel('Local transfer evidence', activity),
      panel('Inference history', 'The explorer counts channels opened by this account. Payments attributed through another account require separate evidence.'),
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

async function subWalletClaimRequest(action, body) {
  const response = await fetch('./subwallet/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error('claim service unavailable');
  return response.json();
}

export async function requestSubWalletClaim(providers, request = subWalletClaimRequest) {
  const extension = await providers?.['subwallet-js']?.enable('FLOP Agent Station');
  if (!extension?.signer?.signRaw) return 'signer-unavailable';
  const accounts = await extension.accounts.get();
  const challenge = await request('prepare', {});
  if (challenge.status !== 'ready') return challenge.status;
  if (!Array.isArray(accounts) || !accounts.some(account => account?.address === challenge.address)) {
    return 'configured-account-unavailable';
  }
  if (!/^0x[0-9a-f]+$/i.test(challenge.data ?? '') || typeof challenge.id !== 'string') {
    return 'challenge-invalid';
  }
  let signed;
  try {
    signed = await extension.signer.signRaw({
      address: challenge.address, data: challenge.data, type: 'bytes'
    });
  } catch {
    return 'signature-cancelled';
  }
  if (typeof signed?.signature !== 'string') return 'signature-incompatible';
  const result = await request('submit', { id: challenge.id, signature: signed.signature });
  return result.reason && ['refused', 'rate-limited'].includes(result.status)
    ? result.status + ' (' + result.reason + ')' : result.status;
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
      if (snapshot.subWalletClaim) {
        const submit = element('button', 'Sign Testnet faucet claim');
        const claimStatus = element('p');
        claimStatus.setAttribute('role', 'status');
        submit.addEventListener('click', async () => {
          submit.disabled = true;
          claimStatus.textContent = 'Checking Testnet and waiting for SubWallet approval...';
          try {
            const result = await requestSubWalletClaim(window.injectedWeb3);
            const messages = {
              'network-unverified': 'Could not verify the official Testnet RPC. No claim was sent.',
              'sdk-refused-before-post': 'The SDK stopped before sending. Check the local claim record.',
              'challenge-expired': 'The signing request expired. No claim was sent.',
              'signature-incompatible': 'This signature does not match the faucet message format. No claim was sent.',
              'signature-cancelled': 'Signature cancelled. No claim was sent.',
              'signer-unavailable': 'Open this page in a browser with SubWallet enabled.',
              'configured-account-unavailable': 'Share the configured Testnet account in SubWallet.',
              'existing-claim': 'A claim record already exists. Check the existing transfer before sending another request.',
              queued: 'The faucet queued the claim. Use the local status command to check the original receipt.',
              'outcome-unknown': 'The request may be pending. Keep the local record and verify the outcome before retrying.',
              'faucet-reported-finalized': 'The faucet reported finality. Verify the transfer on chain.',
              'transaction-reported': 'The faucet reported a transaction. Verify it on chain.'
            };
            claimStatus.textContent = messages[result] ?? 'Faucet status: ' + result;
          } catch {
            claimStatus.textContent = 'Claim status unavailable. Check the local claim record before retrying.';
          } finally {
            submit.disabled = false;
          }
        });
        item.append(submit, claimStatus);
      }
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
