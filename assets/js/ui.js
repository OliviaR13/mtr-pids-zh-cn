'use strict'

import SETTINGS from './static/settings.js';
import HEADER_BAR from './header_bar.js'
import PROMO from './promo.js'

import { PIDS_OVERRIDE_DATA, UIPreset, DisplayMode, getRoute } from './static/data.js';

const Chinese = /\p{Script=Han}/u;

let arrivalVisibility = [true, true, true, true];
let featuredEntry = null;
let languageCycle = 0;
let pauseUIUpdate = false;

const MARQUEE_SCROLL_TIME = 10 * 1000;

function drawUI(etaData) {
    if(pauseUIUpdate) return;
    
    // Promo is responsive for cycling the language, so let it go first
    PROMO.draw(etaData, cycleLanguage, () => {
        marquee.startScroll = Date.now();
    }, (newVisibility) => arrivalVisibility = newVisibility, (entry) => featuredEntry = entry);
    HEADER_BAR.draw();
    
    $('body').css('--route-color', getRoute(SETTINGS.route).color);
    
    const isShowingFourRows = arrivalVisibility.every(Boolean);
    const hasSplitDirections = etaData.some(e => e?.direction === "UP" || e?.direction === "DOWN");
    const isBothSplit = SETTINGS.direction == "BOTH_SPLIT" && isShowingFourRows && hasSplitDirections;
    if(isBothSplit) {
        $(".divider").show();
    } else {
        $(".divider").hide();
    }

    let splitRows = null;
    if (isBothSplit) {
        const validByDir = (dir) => {
            const list = etaData.filter(e => e?.direction === dir);
            const firstOk = SETTINGS.debugMode ? true : (list[0]?.ttnt <= SETTINGS.firstTrainCutoff);
            if (!firstOk) return [];
            return list.filter(e => SETTINGS.debugMode ? true : isArrivalEntryValid(e)).slice(0, 2);
        };
        const upRows = validByDir("UP");
        const dnRows = validByDir("DOWN");
        splitRows = [upRows[0] ?? null, upRows[1] ?? null, dnRows[0] ?? null, dnRows[1] ?? null];
    }

    const isSingleRowMode = arrivalVisibility.filter(Boolean).length === 1;
    let entryIndex = 0;
    $('#arrivalOverlay > tbody > tr').each(function(i) {
        const thisRowIsVisible = arrivalVisibility[i];
        let entry = null;
        let thisRowHaveETA = false;
        let arrivalEntryValid = false;

        if (isBothSplit) {
            entry = splitRows[i];
            thisRowHaveETA = entry != null;
            arrivalEntryValid = entry != null;
        } else if (isSingleRowMode && thisRowIsVisible && featuredEntry != null) {
            entry = featuredEntry;
            thisRowHaveETA = true;
            arrivalEntryValid = SETTINGS.debugMode ? true : (entry.ttnt <= SETTINGS.firstTrainCutoff && isArrivalEntryValid(entry));
        } else {
            thisRowHaveETA = entryIndex <= etaData.length - 1 && etaData[entryIndex] != null;

            // ETA is not displayed if first train is over 20 min.
            do {
                arrivalEntryValid = SETTINGS.debugMode ? true : (etaData[0]?.ttnt <= SETTINGS.firstTrainCutoff && isArrivalEntryValid(etaData[entryIndex]));
                if(etaData[entryIndex] == null) break;
                if(!arrivalEntryValid) entryIndex++;
            } while(!arrivalEntryValid);
            
            entry = etaData[entryIndex];
        }

        if (!thisRowIsVisible || !thisRowHaveETA || !arrivalEntryValid || entry == null) {
            if (i === 0 && etaData.length === 0 && etaData.meta && (etaData.meta.status == 0 || etaData.meta.endService)) {
                const statusText = etaData.meta.endService
                    ? switchLang("停止服務|Service Ended")
                    : (etaData.meta.message || switchLang("暫停服務|Service Suspended"));
                $(this).replaceWith(`<tr class="service-status-row"><td colspan="3" class="service-status-cell">${statusText}</td></tr>`);
            } else {
                $(this).replaceWith(`<tr><td class="destination">&nbsp;</td><td style="width:10%">&nbsp;</td><td class="eta">&nbsp;</td></tr>`);
            }
            return;
        }
        
        let pidsOverrideData = entry.via === "RAC" ? (PIDS_OVERRIDE_DATA[SETTINGS.route]?.[SETTINGS.station] ?? PIDS_OVERRIDE_DATA[SETTINGS.route]?.default) : null;
        let fullDestinationName = specialCaseDestination(entry.dest);

        let destinationName;
        if(pidsOverrideData) {
            let newDestinationName = switchLang(fullDestinationName);
            destinationName = `${newDestinationName}<span class="${pidsOverrideData?.viaSmall && Chinese.test(newDestinationName) ? "via-zh" : ""}">${switchLang(pidsOverrideData.via)}</span>${switchLang(pidsOverrideData.name)}`;
        } else {
            destinationName = switchLang(fullDestinationName);
        }

        let timetext = "";
        let time = "";

        if (SETTINGS.displayMode == DisplayMode.NT4_CT) {
            time = getETAtime(entry.ttnt, entry.absTime, entry.isDeparture);
        } else {
            const isLrtImminent = entry.route.isLRT && (entry.isImminentStatus || entry.ttnt == 0);
            const isHrImminent = !entry.route.isLRT && (entry.ttnt == 0 || entry.ttnt == 1);

            if (isLrtImminent) {
                time = "";
                timetext = entry.isDeparture ? "正在離開|Departing" : "即將抵達|Arriving";
            } else if (isHrImminent) {
                time = "";
                if (entry.ttnt == 0) {
                    timetext = entry.hasExplicitArrival ? "即將抵達|Arriving" : "正在離開|Departing";
                } else {
                    timetext = entry.isDeparture ? "正在離開|Departing" : "即將抵達|Arriving";
                }
            } else {
                time = getETAmin(entry.ttnt, entry.isDeparture);
                timetext = "分鐘|min";
            }
        }

        let tableRow = "";
        const lrtElement = entry.route.isLRT ? `<span class="lrt-route" style="border-color: ${entry.route.secondaryColor}">${entry.route.initials}</span>` : "";
        const carIcon = entry.route.isLRT && entry.trainLength ? renderLrtCarIcon(entry.trainLength) : "";
        const specialBadge = entry.isSpecial ? `<span class="status-tag status-special">${switchLang("特別|Special")}</span>` : "";
        const remarkText = entry.remark ? `<span class="status-remark">${switchLang(entry.remark)}</span>` : "";
        const delayBadge = entry.isDelay ? `<span class="status-tag status-delay">${switchLang("延誤|Delay")}</span>` : "";
        const platformElement = SETTINGS.showPlatform ? `<td class="plat"><span class="plat-circle" style="background-color: ${entry.route.color}">${entry.plat}</span></td>` : `<td class="plat"></td>`;
        const isWordStatus = timetext.includes("正在離開") || timetext.includes("即將抵達");
        const etaInner = `${carIcon}${delayBadge}${time}${time !== "" ? " " : ""}<span class="etamin${isWordStatus ? " etamin-status" : ""}">${switchLang(timetext)}</span>`;
        const ETAElement = `<td class="eta scalable${carIcon ? " eta-lrt" : ""}${isWordStatus ? " eta-status" : ""}">${isWordStatus ? `<div class="eta-status-inner">${etaInner}</div>` : etaInner}</td>`
        const destElement = `<td class="destination scalable">${lrtElement}<div class="destination-name">${destinationName}${specialBadge}${remarkText}</div></td>`;

        tableRow += destElement;
        tableRow += platformElement;
        tableRow += ETAElement;

        tableRow = `<tr>${tableRow}</tr>`

        $(this).replaceWith(tableRow);
        entryIndex++;
    });

    changeUIPreset();
    adjustLayoutSize();
}

/* Render 1- or 2-car side-profile silhouette matching real HK Light Rail PIDS displays */
function renderLrtCarIcon(count) {
    const cars = Math.min(Math.max(parseInt(count, 10) || 1, 1), 2);
    const singleCar = (x) => `
        <g transform="translate(${x}, 0)">
            <path d="M2 5.5C2 3.8 3.2 2.5 5 2.5H25C26.8 2.5 28 3.8 28 5.5V14.5C28 15.6 27.1 16.5 26 16.5H4C2.9 16.5 2 15.6 2 14.5V5.5Z" fill="currentColor"/>
            <rect x="4.5" y="5.5" width="4.5" height="4.5" rx="0.8" fill="#ffffff"/>
            <rect x="10.5" y="5.5" width="5" height="4.5" rx="0.8" fill="#ffffff"/>
            <rect x="17" y="5.5" width="5" height="4.5" rx="0.8" fill="#ffffff"/>
            <rect x="23.2" y="5.5" width="2.6" height="6.8" rx="0.6" fill="#ffffff"/>
            <circle cx="8" cy="17.8" r="2.1" fill="currentColor"/>
            <circle cx="22" cy="17.8" r="2.1" fill="currentColor"/>
        </g>`;
    const width = cars === 2 ? 62 : 30;
    const coupler = cars === 2 ? `<rect x="28.2" y="11" width="5.6" height="2.4" fill="currentColor"/>` : "";
    const label = cars === 2 ? "2 cars" : "1 car";
    return `<span class="lrt-cars-icon" title="${label}" aria-label="${label}"><svg viewBox="0 0 ${width} 21" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">${singleCar(0)}${coupler}${cars === 2 ? singleCar(32) : ""}</svg></span>`;
}

/* Show "Airport & AsiaWorld-Expo" before Airport Station */
function specialCaseDestination(str) {
    if(str == "博覽館|AsiaWorld–Expo" && SETTINGS.station != "AIR" && SETTINGS.station != "AWE") {
        return "機場及博覽館|Airport & AsiaWorld–Expo";
    }
    return str;
}

let animFrame = null;

/* This function puts the arrival destination text into a hidden element to calculate the width and make changes accordingly */
/* Hacky solution, but if it works then it works. */
function adjustLayoutSize() {
    $('.destination').each(function() {
        let isMarquee = (PIDS_OVERRIDE_DATA?.[SETTINGS.route]?.[SETTINGS.station] ?? PIDS_OVERRIDE_DATA[SETTINGS.route]?.default)?.marquee;

        const ogSize = SETTINGS.uiPreset.fontRatio * parseInt($(this).css("font-size"));
        const PADDING = 120 * (window.innerWidth / 1920);
        const tdWidth = $(this).outerWidth(true) - PADDING;
        let percentW = 1;
        
        $('#check-content').html($(this).html());
        $('#check-content').css("font-size", ogSize);
        $('#check-content').css("font-family", $(this).css("font-family"));
        $("#check-content").css("letter-spacing", $(this).css("letter-spacing"));
        $("#check-content").css("font-weight", $(this).css("font-weight"));
        
        let resultWidth = $('#check-content').outerWidth(true);
        const $destName = $(this).find(".destination-name");

        if (resultWidth > tdWidth && tdWidth > 0) {
            percentW = (tdWidth / resultWidth);

            if(isMarquee) {
                $destName.addClass("marquee");
            } else {
                $destName.removeClass("marquee").css("transform", "");
                $(this).css("font-size", `${ogSize * (percentW)}px`);
            }
        } else {
            $destName.removeClass("marquee").css("transform", "");
            $(this).css("font-size", `${ogSize}px`);   
        }
    });

    if(document.querySelectorAll(".marquee").length > 0) {
        if (marquee.startScroll < 0) {
            marquee.startScroll = Date.now();
        }
        if(animFrame == null) {
            animFrame = requestAnimationFrame(startMarqueeLoop);
        }
    } else {
        if(animFrame != null) {
            cancelAnimationFrame(animFrame);
            animFrame = null;
        };
    }
}

const marquee = {
    progress: 100,
    startScroll: -1
}

function startMarqueeLoop() {
    if (marquee.startScroll < 0) {
        marquee.startScroll = Date.now();
    }
    const elapsed = (Date.now() - marquee.startScroll) % MARQUEE_SCROLL_TIME;
    const scrollProgress = elapsed / MARQUEE_SCROLL_TIME;

    marquee.progress = scrollProgress * 105; // +5 for padding
    let translationPercentage = (-marquee.progress * 2) + 100;

    document.querySelectorAll(".marquee").forEach(e => {
        e.style.transform = `translateX(${translationPercentage}%)`
    });
    animFrame = requestAnimationFrame(startMarqueeLoop);
}

function getETAmin(eta, departure) {
    // MTR PIDS clamp eta at 99
    if(eta > 99) return "99";
    return String(eta);
}

function getETAtime(ttnt, absTime, departure) {
    let arrivalDate = (absTime instanceof Date && !isNaN(absTime.getTime()))
        ? absTime
        : new Date(Date.now() + (ttnt * 1000 * 60));
    return arrivalDate.toLocaleTimeString('en-GB', { 
        hour: '2-digit', 
        minute: '2-digit', 
        hourCycle: 'h23',
        timeZone: 'Asia/Hong_Kong'
    });
}

function isArrivalEntryValid(arrivalEntry) {
    return arrivalEntry == null || String(arrivalEntry.plat ?? "").length > 0 && String(arrivalEntry.dest ?? "").length > 0 && !isNaN(parseInt(arrivalEntry.ttnt, 10))
    && (arrivalEntry.dest != "不載客列車|Not in Service" || parseInt(arrivalEntry.ttnt, 10) <= 1);
}

function switchLang(str) {
    let targetLang = languageCycle;
    
    let name = str.split("|");
    return name[targetLang % name.length];
}

function cycleLanguage() {
    languageCycle++;
}

function changeUIPreset() {
    let preset = UIPreset[SETTINGS.route] ?? UIPreset["default"];

    $("body").css("--font-weight", preset.fontWeight);
    $("body").css("--platcircle-family", preset.platformCircle);

    $(".destination").each(function() {
        let isChinese = Chinese.test($(this).text());
        if (isChinese) {
            $(this).css("letter-spacing", preset.chinFontSpacing);
        } else {
            $(this).css("letter-spacing", `normal`);
        }
    });

    SETTINGS.uiPreset = preset;
}

function setupDebugKeybind() {
    $(window).on('keydown', function(e) {
        /* G key */
        if (e.which == 71 && SETTINGS.debugMode) {
            PROMO.cycle();
            cycleLanguage();
            drawUI([]);
        }

        if(e.which == 70 && SETTINGS.debugMode) {
            pauseUIUpdate = !pauseUIUpdate;
        }
    });
}

async function setup() {
    await HEADER_BAR.setup();
    PROMO.setup()
    setupDebugKeybind();
}

export default {setup, draw: drawUI, switchLang: switchLang, cycleLanguage };