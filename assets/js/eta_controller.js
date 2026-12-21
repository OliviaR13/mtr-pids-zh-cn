/* This class is responsible for fetching the ETA Information via the respective API */

import { ArrivalEntry, Route } from './static/data.js';
import SETTINGS from './static/settings.js';

const customRoute = new Route("CST", "自定路綫|Custom Line", "#000", "#000", false, [], [], true);

const customArrivalData = [
    new ArrivalEntry("", 1, null, customRoute, "1", false, false, null, -1, null),
    new ArrivalEntry("", 5, null, customRoute, "1", false, false, null, -1, null),
    new ArrivalEntry("", 10, null, customRoute, "1", false, false, null, -1, null),
    new ArrivalEntry("", 15, null, customRoute, "1", false, false, null, -1, null)
];

let etaCache = {
    expiry: 0,
    data: null,
    lastRequestCombo: null
};

const DEPARTING_HOLD_MS = 25 * 1000;
let lastFeedContext = null;
let prevHeavyRailEntries = [];
let departingHolds = new Map();

function getEntryKey(entry) {
    const t = entry.absTime instanceof Date ? Math.round(entry.absTime.getTime() / 60000) : entry.ttnt;
    return `${entry.plat}|${entry.dest}|${t}`;
}

function hasCloseMatch(list, target) {
    const targetMs = target.absTime instanceof Date ? target.absTime.getTime() : null;
    return list.some((cur) => {
        if (cur.plat !== target.plat || cur.dest !== target.dest) return false;
        if (targetMs != null && cur.absTime instanceof Date) {
            return Math.abs(cur.absTime.getTime() - targetMs) <= 90 * 1000;
        }
        return cur.ttnt <= 1;
    });
}

function applyDepartingTransition(entries, feedContext, isFreshFetch) {
    if (!SETTINGS.showDepartingTransition) {
        departingHolds.clear();
        prevHeavyRailEntries = [];
        lastFeedContext = feedContext;
        return entries;
    }
    if (lastFeedContext !== feedContext) {
        lastFeedContext = feedContext;
        prevHeavyRailEntries = [];
        departingHolds.clear();
    }

    const now = Date.now();
    for (const [k, hold] of departingHolds.entries()) {
        if (now >= hold.expiresAt) {
            departingHolds.delete(k);
        }
    }

    // Only synthesize Departing transitions for Heavy Rail intermediate stations
    if (!entries.some((e) => e.route?.isLRT) && !feedContext.startsWith("LR")) {
        if (isFreshFetch && prevHeavyRailEntries.length > 0) {
            for (const prev of prevHeavyRailEntries) {
                if (prev.ttnt === 1 && !prev.isDeparture && !hasCloseMatch(entries, prev)) {
                    const key = getEntryKey(prev);
                    if (!departingHolds.has(key)) {
                        const held = new ArrivalEntry(
                            prev.dest,
                            0,
                            prev.absTime,
                            prev.route,
                            prev.plat,
                            false,
                            true,
                            prev.paxLoad,
                            prev.firstClassCar,
                            prev.via,
                            {
                                isDelay: prev.isDelay,
                                source: prev.source
                            }
                        );
                        departingHolds.set(key, { entry: held, expiresAt: now + DEPARTING_HOLD_MS });
                    }
                }
            }
        }
        if (isFreshFetch) {
            prevHeavyRailEntries = entries.slice();
        }
    }

    if (departingHolds.size === 0) return entries;

    const heldEntries = Array.from(departingHolds.values())
        .map((h) => h.entry)
        .filter((h) => !entries.some((e) => e.isDeparture && e.plat === h.plat && e.dest === h.dest && e.ttnt <= 1));

    if (heldEntries.length === 0) return entries;

    const merged = heldEntries.concat(entries);
    if (entries.meta) merged.meta = entries.meta;
    return merged;
}

async function getETA(api, route, stn, direction) {
    if(SETTINGS.dataSource == 'OFFLINE') {
        return customArrivalData;
    }

    let requestCombo = `${route}-${stn}`;

    let data = null;
    let isFreshFetch = false;
    if(etaCache.data != null && canUseCache(requestCombo)) {
        data = etaCache.data;
    } else {
        isFreshFetch = true;
        for(let url of api.urls) {
            let transformedURL = transformURL(url, route, stn, null);
            try {
                let requestConfig = api.requestConfig(route, stn);
                const response = await fetch(transformedURL, { cache: "no-cache", ...requestConfig });
                if (!response.ok) {
                    console.warn(`Cannot fetch from URL:\n${transformedURL}\n(${response.status}).`);
                    continue;
                }
                data = await response.json();
                break;
            } catch {
                console.warn(`Cannot fetch from URL:\n${transformedURL}.`);
                continue;
            }
        }

        if(data == null) {
            console.error(`Failed to fetch any ETAs from ${api.name}!.`);
            return [];
        } else {
            etaCache.expiry = Date.now() + (10 * 1000);
            etaCache.data = data;
            etaCache.lastRequestCombo = requestCombo;
        }
    }

    const transformed = api.transformData(data, route, stn, direction);
    return applyDepartingTransition(transformed, `${route}-${stn}-${direction}`, isFreshFetch);
}

function canUseCache(requestCombo) {
    return Date.now() <= etaCache.expiry && etaCache.lastRequestCombo == requestCombo;
}

function transformURL(url, rt, stn, dir) {
    return url.replace("{rt}", rt).replace("{stn}", stn).replace("{dir}", dir);
}

export default { getETA, customRoute, customArrivalData };