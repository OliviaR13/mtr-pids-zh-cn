'use strict'

import ETA_CONTROLLER from './eta_controller.js'
import SETTINGS from './static/settings.js';
import UI from './ui.js'
import { getRoute } from './static/data.js';
import { getSuitableAPI } from './static/eta_api.js';

let etaData = [];
let lastConfigKey = null;
let fetchSeq = 0;
let inFlightKey = null;

function getConfigKey() {
    return `${SETTINGS.dataSource}|${SETTINGS.route}|${SETTINGS.station}|${SETTINGS.direction}`;
}

async function updateETA(force = false) {
    const configKey = getConfigKey();
    const configChanged = lastConfigKey !== null && configKey !== lastConfigKey;

    if (configChanged) {
        lastConfigKey = configKey;
        etaData = [];
        UI.draw(etaData);
    } else if (!force && inFlightKey === configKey) {
        return;
    }

    lastConfigKey = configKey;
    const route = getRoute(SETTINGS.route);
    const api = getSuitableAPI(SETTINGS.route);
    if (api == null) return;

    const mySeq = ++fetchSeq;
    inFlightKey = configKey;
    try {
        const data = await ETA_CONTROLLER.getETA(api, route.initials, SETTINGS.station, SETTINGS.direction);
        if (mySeq !== fetchSeq || getConfigKey() !== configKey) {
            return;
        }
        etaData = data;
        UI.draw(etaData);
    } finally {
        if (mySeq === fetchSeq) {
            inFlightKey = null;
        }
    }
}

function parseQuery() {
    let params = (new URL(document.location)).searchParams;

    if(params.has("debug")) {
        SETTINGS.debugMode = true;
    }
}

$(document).ready(async function() {
    parseQuery();
    UI.setup();
    UI.draw([]);
    await updateETA(true);

    window.addEventListener('pids-config-changed', () => {
        updateETA(true);
    });

    setInterval(() => {
        updateETA();
        // const isPaxUpdating = etaData[0]?.paxLoad?.length == 1;
        UI.draw(etaData);
    }, 1 * 1000);
});
