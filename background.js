/* xAdBlock: keep the sidecar-blocking ruleset in sync with the mode.
 * Active mode = sidecar rules enabled. Passive and Off = rules disabled. */
const RULESET_ID = 'xadblock_ads';

async function syncRuleset() {
  try {
    const { enabled = true, mode = 'active' } = await chrome.storage.local.get({ enabled: true, mode: 'active' });
    const active = enabled !== false && mode === 'active';
    if (active) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: [RULESET_ID] });
    } else {
      await chrome.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds: [RULESET_ID] });
    }
  } catch {
    // Rule updates can fail transiently during startup; the next event retries.
  }
}

chrome.runtime.onInstalled.addListener(syncRuleset);
chrome.runtime.onStartup.addListener(syncRuleset);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.enabled || changes.mode)) syncRuleset();
});

syncRuleset();
