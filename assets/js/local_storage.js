import SETTINGS from "./static/settings.js";
import { promotionData } from "./static/data.js";

export const FIRST_TRAIN_CUTOFF_MIN = 0;
export const FIRST_TRAIN_CUTOFF_MAX = 120;

/** 将首班车显示阈值规范化为 [0, 120] 内的整数，非法值回退为默认值。 */
export function sanitizeCutoff(value, fallback = 20) {
    const n = Math.round(Number(value));
    if (value === "" || value === null || !Number.isFinite(n)) return fallback;
    return Math.min(FIRST_TRAIN_CUTOFF_MAX, Math.max(FIRST_TRAIN_CUTOFF_MIN, n));
}

export function save() {
    localStorage.setItem("pids_config", JSON.stringify(SETTINGS));
}

function read() {
    let savedSettings;
    try {
        savedSettings = JSON.parse(localStorage.getItem("pids_config"));
    } catch {
        return; // 配置损坏时使用默认值
    }
    if (savedSettings == null || typeof savedSettings !== "object") return;

    // 仅覆盖已保存的字段，避免旧版本配置把默认值写成 undefined
    for (const key of ["showPlatform", "customArrivalData", "rtHeader", "displayMode",
        "dataSource", "adhoc", "direction", "station", "route"]) {
        if (savedSettings[key] !== undefined) SETTINGS[key] = savedSettings[key];
    }
    if (!promotionData.special.some(e => e.id === SETTINGS.adhoc)) {
        SETTINGS.adhoc = "NONE";
    }
    if (typeof savedSettings.keepScreenOn === 'boolean') {
        SETTINGS.keepScreenOn = savedSettings.keepScreenOn;
    }
    if (savedSettings.firstTrainCutoff !== undefined) {
        SETTINGS.firstTrainCutoff = sanitizeCutoff(savedSettings.firstTrainCutoff, SETTINGS.firstTrainCutoff);
    }
}

read();