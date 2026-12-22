'use strict'

import SETTINGS from './static/settings.js';
import { promotionData, DisplayMode } from './static/data.js';

let nextPromoSwap = 0;
let currentPromoScreen = 0;
let shouldShowTtnt = false;
let languageCounter = 0;
let lastDisplayMode = null;
let splitPaxDir = 'UP';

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

/* 关门提示：真机在车门（及幕门/闸门）即将关闭、播放「请勿靠近车门」广播的几秒内，
   才暂停宣传画面并显示该提示。这里利用接口的开出时间（精确到秒）在开出前几秒触发。
   手动选择的特别信息优先。 */
const AUTO_STANDBACK_ID = "STANDBACK_TRAIN";
const AUTO_STANDBACK_LEAD_MS = 6000;   // 开出前多少毫秒开始显示
let autoStandbackUntil = 0;

function getActiveAdhoc(etaData) {
    if (SETTINGS.adhoc != "NONE") return SETTINGS.adhoc;
    if (SETTINGS.displayMode == DisplayMode.NT4 || SETTINGS.displayMode == DisplayMode.NT4_CT) return "NONE";

    const now = Date.now();
    const first = etaData?.[0];
    const depart = first && !first.isLRT && first.absTime instanceof Date ? first.absTime.getTime() : NaN;
    if (!Number.isNaN(depart)) {
        const remaining = depart - now;
        if (remaining <= AUTO_STANDBACK_LEAD_MS && remaining > -500) {
            autoStandbackUntil = depart; // 到开出时刻为止，即使数据随后刷新也不再延长
        }
    }
    return now < autoStandbackUntil ? AUTO_STANDBACK_ID : "NONE";
}

function cycle() {
    const isPaxNt4 = SETTINGS.displayMode == DisplayMode.PAX_NT4;

    if (!shouldShowTtnt) {
        shouldShowTtnt = true;
        nextPromoSwap = Date.now() + 10000;
        if (SETTINGS.direction === "BOTH_SPLIT") {
            splitPaxDir = splitPaxDir === 'UP' ? 'DOWN' : 'UP';
        }
    } else {
        shouldShowTtnt = false;
        if (isPaxNt4) {
            const paxIndex = promotionData.cycle.findIndex(e => e.isPaxLoad);
            currentPromoScreen = paxIndex >= 0 ? paxIndex : 0;
            const paxPromo = getPaxLoadPromo();
            nextPromoSwap = Date.now() + paxPromo.duration;
        } else {
            if (currentPromoScreen + 1 < promotionData.cycle.length) {
                currentPromoScreen++;
            } else {
                currentPromoScreen = 0;
            }
            let nextPromo = promotionData.cycle[currentPromoScreen];
            nextPromoSwap = Date.now() + nextPromo.duration;
        }
    }
}

function draw(etaData, cycleLanguage, onCycle, setArrivalVisibility, setFeaturedEntry) {
    const notifyFeatured = (entry) => {
        if (typeof setFeaturedEntry === 'function') {
            setFeaturedEntry(entry ?? null);
        }
    };

    if (lastDisplayMode !== SETTINGS.displayMode) {
        lastDisplayMode = SETTINGS.displayMode;
        if (SETTINGS.displayMode == DisplayMode.PAX_NT4) {
            const paxIndex = promotionData.cycle.findIndex(e => e.isPaxLoad);
            currentPromoScreen = paxIndex >= 0 ? paxIndex : 0;
            shouldShowTtnt = false;
            nextPromoSwap = Date.now() + getPaxLoadPromo().duration;
            splitPaxDir = 'UP';
        }
    }

    const isPaxNt4 = SETTINGS.displayMode == DisplayMode.PAX_NT4;
    let nextPromoCycle = isPaxNt4 ? getPaxLoadPromo() : promotionData.cycle[currentPromoScreen];
    let needRerender = false;
    if (Date.now() >= nextPromoSwap) {
        languageCounter++;
        cycle();
        onCycle();
        
        if(languageCounter >= 2) {
            cycleLanguage();
            languageCounter = 0;
        }
        
        needRerender = true;
    }

    if ((SETTINGS.displayMode == DisplayMode.NT4 || SETTINGS.displayMode == DisplayMode.NT4_CT) && SETTINGS.adhoc == "NONE") {
        setArrivalVisibility([true, true, true, true]);
        notifyFeatured(null);
        $('#promo').hide();
        return;
    }
    
    $('#promo').show();

    const activeAdhoc = getActiveAdhoc(etaData);
    
    let firstTrainTooLong = SETTINGS.debugMode ? false : etaData.length == 0 || etaData[0].ttnt > 20; // 4 row ttnt not displayed if first train over 20min

    if (shouldShowTtnt && (SETTINGS.displayMode == DisplayMode.AD || SETTINGS.displayMode == DisplayMode.ADNT1 || (!isPaxNt4 && firstTrainTooLong))) {
        // Skip 4 row arrival
        cycle();
        onCycle();
        needRerender = true;
    }

    if (activeAdhoc != "NONE") {
        nextPromoCycle = promotionData.special.filter(e => e.id == activeAdhoc)[0];
    } else if (isPaxNt4) {
        nextPromoCycle = getPaxLoadPromo();
    }

    for (const promo of promotionData.cycle) {
        $(`.promo-${promo.id}`).hide()
    }

    for (const promo of promotionData.special) {
        $(`.promo-${promo.id}`).hide()
    }

    const showingTtnt4 = shouldShowTtnt && activeAdhoc == "NONE";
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

    if (activeAdhoc != "NONE" && !nextPromoCycle.isPaxLoad) {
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
            if (activeAdhoc == "NONE") {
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
                $('#promo').append(`<iframe style="display:none" class="promo-${promo.id} centeredItem" src=${promo.framesrc}></iframe>`);
            }
        }
    }
}

export default {setup, cycle, draw};
