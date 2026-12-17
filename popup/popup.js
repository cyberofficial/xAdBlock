const RULESET_ID = 'xadblock_ads';

const MODE_COPY = {
  active: {
    hint: 'Blocking + hiding',
    desc: 'Hard-blocks ad sidecars and strips promoted posts from timeline responses before they load.'
  },
  passive: {
    hint: 'Hide only',
    desc: 'Lets ads load normally, then hides promoted posts and trends on the page.'
  }
};

const toggle = document.getElementById('enabled');
const statusPill = document.getElementById('statusPill');
const modeActive = document.getElementById('modeActive');
const modePassive = document.getElementById('modePassive');
const modeHint = document.getElementById('modeHint');
const modeDesc = document.getElementById('modeDesc');
const blockedTotal = document.getElementById('blockedTotal');
const blockedPage = document.getElementById('blockedPage');
const pageHint = document.getElementById('pageHint');
const sidecarStatus = document.getElementById('sidecarStatus');
const reset = document.getElementById('reset');

let currentEnabled = true;
let currentMode = 'active';

function normalizeMode(mode) {
  return mode === 'passive' ? 'passive' : 'active';
}

function render(enabled, mode) {
  currentEnabled = enabled !== false;
  currentMode = normalizeMode(mode);

  toggle.checked = currentEnabled;

  const state = currentEnabled ? currentMode : 'off';
  statusPill.textContent = state === 'active' ? 'Active' : state === 'passive' ? 'Passive' : 'Off';
  statusPill.className = 'pill ' + state;

  for (const [name, button] of [['active', modeActive], ['passive', modePassive]]) {
    const selected = currentMode === name;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-checked', String(selected));
  }

  modeHint.textContent = MODE_COPY[currentMode].hint;
  modeDesc.textContent = MODE_COPY[currentMode].desc;

  const sidecarBlocked = currentEnabled && currentMode === 'active';
  sidecarStatus.textContent = sidecarBlocked ? 'Blocked' : 'Allowed';
  sidecarStatus.classList.toggle('blocked', sidecarBlocked);
  sidecarStatus.classList.toggle('allowed', !sidecarBlocked);

  document.body.classList.toggle('disabled', !currentEnabled);
}

function renderTotal(total) {
  const value = Number(total);
  blockedTotal.textContent = (Number.isFinite(value) ? Math.max(0, value) : 0).toLocaleString();
}

async function setRuleset(enabled, mode) {
  const shouldBlock = enabled !== false && normalizeMode(mode) === 'active';
  try {
    if (shouldBlock) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: [RULESET_ID] });
    } else {
      await chrome.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds: [RULESET_ID] });
    }
  } catch {
    // The background worker also retries syncing; the UI stays usable.
  }
}

async function refreshPageCount() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || tab.id == null) throw new Error('no active tab');
    const state = await chrome.tabs.sendMessage(tab.id, { type: 'xadblock:getPageState' });
    if (state && state.ok) {
      blockedPage.textContent = String(state.pageBlocked || 0);
      pageHint.textContent = 'this tab';
      return;
    }
  } catch {
    // Content script is not present (for example chrome:// pages or non-X tabs).
  }
  blockedPage.textContent = '\u2014';
  pageHint.textContent = 'Open x.com';
}

async function load() {
  try {
    const settings = await chrome.storage.local.get({ enabled: true, mode: 'active', blockedCount: 0 });
    render(settings.enabled !== false, settings.mode);
    renderTotal(settings.blockedCount);
  } catch {
    render(true, 'active');
    renderTotal(0);
  }
  refreshPageCount();
}

toggle.addEventListener('change', async () => {
  const enabled = toggle.checked;
  render(enabled, currentMode);
  try {
    await chrome.storage.local.set({ enabled });
  } catch {}
  await setRuleset(enabled, currentMode);
  refreshPageCount();
});

function chooseMode(mode) {
  const next = normalizeMode(mode);
  render(currentEnabled, next);
  try {
    chrome.storage.local.set({ mode: next });
  } catch {}
  setRuleset(currentEnabled, next).then(refreshPageCount);
}

modeActive.addEventListener('click', () => chooseMode('active'));
modePassive.addEventListener('click', () => chooseMode('passive'));

reset.addEventListener('click', async () => {
  try {
    await chrome.storage.local.set({ blockedCount: 0 });
    renderTotal(0);
  } catch {}
  refreshPageCount();
});

if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.enabled) currentEnabled = changes.enabled.newValue !== false;
    if (changes.mode) currentMode = normalizeMode(changes.mode.newValue);
    if (changes.enabled || changes.mode) render(currentEnabled, currentMode);
    if (changes.blockedCount) renderTotal(changes.blockedCount.newValue);
  });
}

setInterval(refreshPageCount, 1000);
load();
