// Service worker: settings defaults + optional tabCapture stream id for offscreen use.
// NOTE: chrome.tabCapture.getMediaStreamId must be invoked from a user gesture
// (popup click). The content script's primary path is video.captureStream(),
// which needs no extra permission. This is the upgrade path for DRM/CORS video.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.set({
    enabled: true, showEN: true, showET: true,
    mode: "auto", sourceLang: "en", fontSize: 22
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "GET_TAB_STREAM_ID") {
    chrome.tabCapture.getMediaStreamId(
      { targetTabId: sender.tab && sender.tab.id },
      (streamId) => sendResponse({ streamId, error: chrome.runtime.lastError?.message })
    );
    return true; // async
  }
  if (msg.type === "SETTINGS_CHANGED") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, msg).catch(() => {});
    });
  }
});
