export const FIRST_TRAIN_CUTOFF_MIN = 0;
export const FIRST_TRAIN_CUTOFF_MAX = 120;

/** 将首班车显示阈值规范化为 [0, 120] 内的整数，非法值回退为默认值。 */
export function sanitizeCutoff(value, fallback = 20) {
    const n = Math.round(Number(value));
    if (value === "" || value === null || !Number.isFinite(n)) return fallback;
    return Math.min(FIRST_TRAIN_CUTOFF_MAX, Math.max(FIRST_TRAIN_CUTOFF_MIN, n));
}
