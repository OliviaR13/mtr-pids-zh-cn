'use strict'

import SETTINGS from './static/settings.js';
import { promotionData, DisplayMode } from './static/data.js';

let nextPromoSwap = 0;
let currentPromoScreen = 0;
let shouldShowTtnt = false;
let languageCounter = 0;
let lastDisplayMode = null;
let splitPaxDir = 'UP';
// 载客资料+下四班车 模式的四相位：0 载客资料 → 1 下四班车 → 2 本班列车终点站 → 3 下四班车
let paxPhase = 0;

function getPaxLoadPromo() {
    return promotionData.cycle.find(e => e.isPaxLoad) ?? promotionData.cycle[0];
}

function selectPaxEntry(etaData) {
    const validPaxEntries = etaData.filter(e => e?.paxLoad?.length > 1);
    if (validPaxEntries.length === 0) return null;

    if (SETTINGS.direction === "BOTH_SPLIT") {
        const preferred = validPaxEntries.find(e => e.direction === splitPaxDir);
        if (preferred) return preferred;
        const fallbackDir = splitPaxDir === 'UP' ? 'DOWN' : 'UP';
        return validPaxEntries.find(e => e.direction === fallbackDir) ?? validPaxEntries[0];
    }

    return validPaxEntries[0];
}

function findValidDestEntry(etaData) {
    return etaData?.find(e => e?.dest && !String(e.dest).includes('不載客')) ?? null;
}

/* 带 dynamic 的提示按首班车资料生成文字（终点站提示、下一班开出分钟数） */
function resolveDynamicPromo(promo, etaData) {
    if (promo?.dynamic === 'nextDepart') {
        const first = etaData?.[0];
        if (!first) return promo;
        const m = Math.max(1, parseInt(first.ttnt, 10) || 1);
        return { ...promo, queryString: `?${new URLSearchParams({ zh: `下一班列車將於${m}分鐘後開出`, en: '' }).toString()}` };
    }
    if (promo?.dynamic !== 'terminating') return promo;
    const valid = findValidDestEntry(etaData);
    const [zh, en] = String(valid?.dest ?? '').split('|');
    if (!zh) return promo;
    const q = new URLSearchParams({
        zh: `本班列車將以${zh}為終點站`,
        en: `This train will stop service at ${en ?? zh}`
    });
    return { ...promo, queryString: `?${q.toString()}` };
}

function getTerminatingPromo(etaData) {
    const base = promotionData.cycle.find(e => e.dynamic === 'terminating');
    return resolveDynamicPromo(base, etaData);
}

function cycle() {
    const isPaxNt4 = SETTINGS.displayMode == DisplayMode.PAX_NT4;

    if (isPaxNt4) {
        paxPhase = (paxPhase + 1) % 4;
        shouldShowTtnt = paxPhase % 2 === 1;
        if (paxPhase === 1 && SETTINGS.direction === "BOTH_SPLIT") {
            splitPaxDir = splitPaxDir === 'UP' ? 'DOWN' : 'UP';
        }
        nextPromoSwap = Date.now() + (paxPhase === 0 ? getPaxLoadPromo().duration : (paxPhase === 2 ? 8000 : 10000));
        const paxIndex = promotionData.cycle.findIndex(e => e.isPaxLoad);
        currentPromoScreen = paxIndex >= 0 ? paxIndex : 0;
        return;
    }

    if (SETTINGS.displayMode == DisplayMode.NT4 || SETTINGS.displayMode == DisplayMode.NT4_CT) {
        shouldShowTtnt = true;
        nextPromoSwap = Date.now() + 10000;
        return;
    }

    if (!shouldShowTtnt) {
        shouldShowTtnt = true;
        nextPromoSwap = Date.now() + 10000;
        if (SETTINGS.direction === "BOTH_SPLIT") {
            splitPaxDir = splitPaxDir === 'UP' ? 'DOWN' : 'UP';
        }
    } else {
        shouldShowTtnt = false;
        if (currentPromoScreen + 1 < promotionData.cycle.length) {
            currentPromoScreen++;
        } else {
            currentPromoScreen = 0;
        }
        let nextPromo = promotionData.cycle[currentPromoScreen];
        nextPromoSwap = Date.now() + nextPromo.duration;
    }
}

function draw(etaData, cycleLanguage, onCycle, setArrivalVisibility, setFeaturedEntry) {
    const notifyFeatured = (entry) => {
        if (typeof setFeaturedEntry === 'function') {
            setFeaturedEntry(entry ?? null);
        }
    };

    const isNt4Mode = SETTINGS.displayMode == DisplayMode.NT4 || SETTINGS.displayMode == DisplayMode.NT4_CT;

    if (lastDisplayMode !== SETTINGS.displayMode) {
        lastDisplayMode = SETTINGS.displayMode;
        if (SETTINGS.displayMode == DisplayMode.PAX_NT4) {
            const paxIndex = promotionData.cycle.findIndex(e => e.isPaxLoad);
            currentPromoScreen = paxIndex >= 0 ? paxIndex : 0;
            shouldShowTtnt = false;
            paxPhase = 0;
            nextPromoSwap = Date.now() + getPaxLoadPromo().duration;
            splitPaxDir = 'UP';
        } else if (isNt4Mode) {
            shouldShowTtnt = true;
            nextPromoSwap = Date.now() + 10000;
            languageCounter = 0;
        }
    }

    const isPaxNt4 = SETTINGS.displayMode == DisplayMode.PAX_NT4;
    // 载客资料模式第 2 相位：本班列车终点站（无有效首班车目的地时跳过）
    if (isPaxNt4 && paxPhase === 2 && SETTINGS.adhoc == "NONE" && !findValidDestEntry(etaData)) {
        cycle();
        onCycle();
    }
    let nextPromoCycle = (isPaxNt4 && paxPhase === 2)
        ? getTerminatingPromo(etaData)
        : isPaxNt4
            ? getPaxLoadPromo()
            : resolveDynamicPromo(promotionData.cycle[currentPromoScreen], etaData);
    let needRerender = false;
    if (Date.now() >= nextPromoSwap) {
        languageCounter++;
        cycle();
        onCycle();

        const langThreshold = isNt4Mode ? 1 : 2;
        if (languageCounter >= langThreshold) {
            cycleLanguage();
            languageCounter = 0;
        }

        needRerender = true;
    }

    const hasServiceAlert = etaData.length === 0 && etaData.meta && (etaData.meta.status == 0 || etaData.meta.endService);

    if ((isNt4Mode || (hasServiceAlert && SETTINGS.displayMode != DisplayMode.AD)) && SETTINGS.adhoc == "NONE") {
        setArrivalVisibility([true, true, true, true]);
        notifyFeatured(null);
        $('#promo').hide();
        return;
    }

    $('#promo').show();

    let firstTrainTooLong = SETTINGS.debugMode ? false : etaData.length == 0 || etaData[0].ttnt > SETTINGS.firstTrainCutoff;

    if (shouldShowTtnt && (SETTINGS.displayMode == DisplayMode.AD || SETTINGS.displayMode == DisplayMode.ADNT1 || (!isPaxNt4 && firstTrainTooLong))) {
        // Skip 4 row arrival
        cycle();
        onCycle();
        needRerender = true;
    }

    if (SETTINGS.adhoc != "NONE") {
        const adhocPromo = promotionData.special.find(e => e.id == SETTINGS.adhoc);
        if (adhocPromo) {
            nextPromoCycle = resolveDynamicPromo(adhocPromo, etaData);
        } else {
            SETTINGS.adhoc = "NONE";
        }
    }
    if (SETTINGS.adhoc == "NONE" && isPaxNt4) {
        nextPromoCycle = paxPhase === 2 ? getTerminatingPromo(etaData) : getPaxLoadPromo();
    }

    for (const promo of promotionData.cycle) {
        $(`.promo-${promo.id}`).hide()
    }

    for (const promo of promotionData.special) {
        $(`.promo-${promo.id}`).hide()
    }

    const showingTtnt4 = shouldShowTtnt && SETTINGS.adhoc == "NONE";
    // 仅在首班车即将到站时轮播的提示，其余时间跳过（加有界步数防止无限循环）
    if (!showingTtnt4 && SETTINGS.adhoc == "NONE" && !isPaxNt4 && nextPromoCycle.onlyWhenImminent) {
        let guard = 0;
        while (!shouldShowTtnt && nextPromoCycle.onlyWhenImminent && guard < promotionData.cycle.length) {
            const first = etaData[0];
            const imminent = SETTINGS.debugMode || (first && first.ttnt <= 1 && (nextPromoCycle.dynamic !== 'terminating' || Boolean(findValidDestEntry(etaData))));
            if (imminent) break;
            currentPromoScreen = (currentPromoScreen + 1) % promotionData.cycle.length;
            nextPromoCycle = resolveDynamicPromo(promotionData.cycle[currentPromoScreen], etaData);
            nextPromoSwap = Date.now() + nextPromoCycle.duration;
            onCycle();
            guard++;
        }
    }
    if (showingTtnt4) {
        setArrivalVisibility([true, true, true, true]);
        notifyFeatured(null);
        $('#promo').hide();
    } else {
        $('#promo').show();
        $(`.promo-${nextPromoCycle.id}`).show();
        setArrivalVisibility([false, false, false, true]);
        notifyFeatured(null);
    }
    
    if (SETTINGS.displayMode == DisplayMode.AD) {
        $('#promo').addClass("promo-full");
        setArrivalVisibility([false, false, false, false]);
    } else {
        $('#promo').removeClass("promo-full");
    }
    
    document.querySelector("#promo").classList.remove("fullscreen");

    if ((SETTINGS.adhoc != "NONE" || nextPromoCycle.queryString !== undefined) && !nextPromoCycle.isPaxLoad && !showingTtnt4) {
        let fullURL = nextPromoCycle.framesrc + nextPromoCycle.queryString;
        let needRefreshPromoSrc = false;
        $('#promo').show();
        if ($(`.promo-${nextPromoCycle.id}`).length > 0) {
            if (fullURL != $(`.promo-${nextPromoCycle.id}`).attr("src")) {
                needRefreshPromoSrc = true;
            }
        }

        if (needRefreshPromoSrc) {
            $(`.promo-${nextPromoCycle.id}`).attr("src", fullURL);
            $(`.promo-${nextPromoCycle.id}`).show();
        }
        
        if(nextPromoCycle.isFullScreen) {
            document.querySelector("#promo").classList.add("fullscreen");
        }
    }

    if (!showingTtnt4 && nextPromoCycle.isPaxLoad) {
        const paxEntry = selectPaxEntry(etaData);
        const $frame = $(`.promo-${nextPromoCycle.id}`);
        const curURL = $frame.attr("src");
        if (paxEntry) {
            notifyFeatured(paxEntry);
            const paxArray = paxEntry.paxLoad.map(pax => pax.availability);
            const firstClassCar = paxEntry.firstClassCar ? paxEntry.firstClassCar : 0;
            const fullURL = `${nextPromoCycle.framesrc}?data=${paxArray.join(",")}&firstClass=${firstClassCar}`;
            if (curURL != fullURL) {
                $frame.attr("src", fullURL);
            }
        } else {
            notifyFeatured(null);
            if (curURL != nextPromoCycle.framesrc) {
                $frame.attr("src", nextPromoCycle.framesrc);
            }
            if (SETTINGS.adhoc == "NONE") {
                cycle();
                onCycle();
                needRerender = true;
            }
        }
    }

    if(needRerender) {
        draw(etaData, cycleLanguage, onCycle, setArrivalVisibility, setFeaturedEntry);
        return;
    }
}

function setup() {
    $('#promo').empty();

    for (const cate in promotionData) {
        for (const promo of promotionData[cate]) {
            if (promo.framesrc != null) {
                $('#promo').append(`<iframe style="display:none" class="promo-${promo.id} centeredItem" src="${promo.framesrc}${promo.queryString ?? ''}"></iframe>`);
            }
        }
    }
}

export default {setup, cycle, draw};
