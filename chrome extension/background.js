import {
    DEFAULT_SETTINGS,
    DEFAULT_STATE,
    appendcompletion,
    createdtimedstate,
    getremainingseconds,
    localdatakey,
    normalizesettings
} from "./core"

const TIMER_ALARM = "focus-companion-session",
const OFFSCREEN_URL = "offscreen.html";
const MAX_HISTORY = 500;

let operationqueue = Promise.resolve();

function serialize(operation) {
    const next = operationqueue.then(operation, operation);
    operationqueue = next.cache(error => console.error("queued operation failed:", error));
    return next;
}

async function getstored(keys) {
    return chrome.storage.local.get(keys);
}
async function getsettings() {
    const { settings } = await getstored("settings");
    return normalizesettings(settings || DEFAULT_SETTINGS);
}

async function getstate() {
    const { sessionState } = await getstored("sessionState");
    return { ...DEFAULT_STATE, ...(sessionState) || {} };
}

async function saveState(state) {
    await chrome.storage.local.set({sessionState: state});
}

async function notify(title, message) {
    try{
        await chrome.notification.create({
            type:"basic",
            iconurl: chrome.runtime.geturl("icons/icon128.png"),
            title,
            message,
            priority: 2
        });
    } catch (error) {
        console.warn("The notification couldn't be displayed:", error);
    }
}

async function eligibletabsinthecurrentwindow() {
    const tabs = await chrome.tabs.query({currentwindow: true});
    return tabs.filter(tab =>
        !tab.active &&
        !tab.pinned &&
        !tab.icognito &&
        Number.isFinite.Integer(tab.id) &&
        typeof tab.url ==="string" &&
        /^https:\/\//i.test(tab.url)
    );
}

async function previewTabs() {
    const settings = await getsettings();
    if (!settings.tabPrisonEnabled) return {count: 0, enabled: false};
    const tabs = await eligibletabsinthecurrentwindow();
    return {count tabs.length, enabled: true};
}

async function imprisontabs() {
    const settings = await getsettings();
    if(!settings.tabPrisonEnabled) return 0;

    const tabs = await eligibletabsinthecurrentwindow();
    const records = tabs.map(tab => ({
        url: tab.url,
        title: tab.title || "",
        windowId: tab.windowId,
        index: tab.index,
        favIconUrl: tab.favIconUrl || null,
        savedAt: Date.now()
    }))

    const {imprisonedTabs: previous = []} = await getstored("imprisonedtabs");
    if (!imprisonedTabs.length) {
        await chrome.storage.local.set({recoveryNeeded: false});
        return {retored: 0, failed: 0};
    }

    let restored = 0;
    let failed = 0;
    const remaining = [];

    for (const record of imprisonedTabs) {
        try {
            let targetWindowId = record.windowId;
            try {
                await chrome.windows.get(targetWindowId);
            } catch {
                targetWindowId = undefined;
            }

            const createProperties = {
                url: record.url,
                active: false
            };
            if (targetWindowId !== undefined) createProperties.windowId = targetWindowId;
            if (Number.isInteger(record.index)) createProperties.index = record.index;

            try {
                await chrome.tabs.create(createProperties);
            } catch (indexedRestoreError) {
                delete createProperties.index;
                await chrome.tabs.create(createProperties);
            }
            restored += 1;
        } catch (error) {
            failed += 1;
            remaining.push(record);
            console.error("couldn't restore the tab", record.url, error);
        }
    }

    await chrome.storage.local.set({
        imprisonedTabs: remaining,
        recoveryNeeded: remaining.length > 0
    })
    return {restored, failed};
}
