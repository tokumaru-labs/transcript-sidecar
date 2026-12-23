import { openFloating, supportsFloating } from './src/floating-host.js';

// Chrome remembers this setting, including across service worker restarts.
// Existing installs already use the native side-panel action.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.action.onClicked.addListener(tab => {
  // Chrome handles side-panel mode natively. In floating mode, protected
  // pages still have a useful entry point with the original user gesture.
  if (!supportsFloating(tab.url)) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.warn);
    return;
  }
  openFloating(tab).catch(async error => {
    console.warn(error);
    // If the page changed or blocked its frame, make the next click recover
    // even on Chrome versions where the original gesture has already expired.
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    await chrome.sidePanel.open({ windowId: tab.windowId });
  }).catch(console.warn);
});
