import { RouteList, StationList, ArrivalEntry } from "./data.js"

function processLightRailData(data, route, stn, direction) {
    if (data.status == 0) {
        console.error(`No ETA Available: ${data.message}`);
        const empty = [];
        empty.meta = { status: 0, isDelay: false, endService: false, message: data.message ?? "" };
        return empty;
    }

    let finalData = [];
    let hasEndService = false;
    let hasActivePlatform = false;

    for (const platform of (data.platform_list ?? [])) {
        let currentPlatform = platform.platform_id.toString();
        if (platform.end_service_status == 1) {
            hasEndService = true;
            continue;
        }
        hasActivePlatform = true;

        for (const entry of (platform.route_list ?? [])) {
            /* Skip trains that do not stop at this platform */
            if (entry.stop == 1) continue;

            /* Reset per entry so departing status never leaks across trains on the same platform */
            let isDeparture = entry.arrival_departure === "D";
            /* Replace to only numbers, e.g. 2 min -> 2 */
            const ttnt = (entry.time_en ?? "").replace(/[^0-9.]/g, '');
            let ttntNum = parseInt(ttnt);
            if (isNaN(ttntNum)) {
                if (entry.time_en == "-") ttntNum = 0;
                if (entry.time_en == "Arriving" || entry.time_en == "Departing") ttntNum = 1;
                if (entry.time_en == "Departing" || entry.time_ch == "正在離開") {
                    isDeparture = true;
                } else if (entry.time_en == "Arriving") {
                    isDeparture = false;
                }
            }

            const remarkCh = (entry.routeRemarkChi2 || entry.additionalInfo1 || "").trim();
            const remarkEn = (entry.routeRemarkEng2 || entry.additionalInfo1 || "").trim();
            const remark = (remarkCh || remarkEn) ? `${remarkCh}|${remarkEn}` : "";

            let arrivalEntry = new ArrivalEntry(
                `${entry.dest_ch}|${entry.dest_en}`,
                ttntNum,
                null,
                RouteList[`LR${entry.route_no}`],
                currentPlatform,
                true,
                isDeparture,
                null,
                0,
                "",
                {
                    trainLength: entry.train_length ?? null,
                    isSpecial: entry.special == 1,
                    remark
                }
            );
            finalData.push(arrivalEntry);
        }
    }

    finalData.sort((a, b) => a.ttnt - b.ttnt);
    finalData.meta = {
        status: 1,
        isDelay: false,
        endService: !hasActivePlatform && hasEndService,
        message: ""
    };
    return finalData;
}

function processHeavyRailData(data, route, stn, direction) {
    if (data.status == 0) {
        console.error(`No ETA Available: ${data.message}`);
        const empty = [];
        empty.meta = { status: 0, isDelay: data.isdelay === "Y", endService: false, message: data.message ?? "" };
        return empty;
    }

    const isDelay = data.isdelay === "Y";

    const routeAndStation = `${route}-${stn}`;
    let terminus = [];
    for(let term of RouteList[route].directionInfo ?? []) {
        terminus.push(...term.split(";"));
    }

    const isTermini = terminus.includes(stn);

    let tempArray = [];
    let finalData = [];
    let arrUP = [];
    let arrDN = [];
    
    if (direction == 'BOTH' || direction == 'BOTH_SPLIT') {
        if (data.data[routeAndStation].hasOwnProperty('UP')) {
            arrUP = data.data[routeAndStation]['UP'];
        }
        if (data.data[routeAndStation].hasOwnProperty('DOWN')) {
            arrDN = data.data[routeAndStation]['DOWN'];
        }
        
        arrUP.sort((a, b) => a.ttnt - b.ttnt);
        arrDN.sort((a, b) => a.ttnt - b.ttnt);
        
        if(direction == 'BOTH_SPLIT') {
            arrUP = arrUP.slice(0, 2);
            arrDN = arrDN.slice(0, 2);
        }
        
        /* Merge array from both directions */
        tempArray = arrUP.concat(arrDN);
        
        if(direction != 'BOTH_SPLIT') {
            /* Sort all by ETA */
            tempArray.sort((a, b) => a.ttnt - b.ttnt);
        }
    } else if (routeAndStation in data.data) {
        if (direction in data.data[routeAndStation]) {
            tempArray = data.data[routeAndStation][direction]
        } else {
            tempArray = [];
        }
        
        /* Sort by ETA */
        tempArray.sort((a, b) => a.ttnt - b.ttnt);
    }

    /* Convert data to adapt to a standardized format */
    for (const entry of tempArray) {
        /* Skip explicitly invalid entries when valid flag is provided */
        if (typeof entry.valid === "string" && entry.valid.trim().toUpperCase() !== "Y") {
            continue;
        }

        let isDeparture = isTermini;
        let routeData = RouteList[route];
        let arrTime = new Date(`${entry.time.replace(" ", "T")}+08:00`);
        let sysTime = new Date(`${data.sys_time.replace(" ", "T")}+08:00`);

        /* Prefer official API ttnt directly; fall back to timestamp difference */
        const parsedTtnt = parseInt(entry.ttnt, 10);
        let ttnt = !isNaN(parsedTtnt) && parsedTtnt >= 0
            ? parsedTtnt
            : Math.max(Math.ceil((arrTime - sysTime) / 60000), 0);

        const stationObj = StationList.get(entry.dest);
        if (!stationObj) continue;
        let destName = stationObj.name;

        const timeType = typeof entry.timeType === "string" ? entry.timeType.trim().toUpperCase() : "";
        if (timeType == "A") {
            isDeparture = false;
        } else if (timeType == "D") {
            isDeparture = true;
        }

        /* EAL only */
        if (route == "EAL") {
            if (direction == "BOTH") {
                /* If this entry is for the UP Direction */
                if (arrUP.includes(entry)) {
                    entry.firstClass = 4;
                } else {
                    entry.firstClass = 6;
                }
            } else {
                entry.firstClass = direction == "UP" ? 4 : 6
            }
        }

        let arrivalEntry = new ArrivalEntry(
            destName,
            ttnt,
            arrTime,
            routeData,
            entry.plat,
            false,
            isDeparture,
            entry.paxLoad ?? null,
            entry.firstClass,
            entry.route,
            {
                isDelay,
                source: entry.source ?? null
            }
        );
        finalData.push(arrivalEntry);
    }

    finalData.meta = {
        status: data.status ?? 1,
        isDelay,
        endService: false,
        message: data.message ?? ""
    };
    return finalData;
}

const ETA_API = [
    {
        name: "MTR Open Data",
        urls: [
            "https://mtr-paxload-proxy.oliviar.workers.dev?line={rt}&sta={stn}&lang=zh",
            "https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line={rt}&sta={stn}",
            "https://rp.lx86.workers.dev/mtr?line={rt}&sta={stn}" // Fallback cf worker reverse proxy in-case of CORS misconfiguration. Consider spinning up your own instance if you chose to fork.
        ],
        // Primary Worker proxy (GetHRSchedule) omits isdelay; fetch it from Open Data to keep delay badges working.
        delayStatusUrl: "https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line={rt}&sta={stn}",
        priority: 0,
        isSuitable: (lineName) => ["KTL", "TWL", "ISL", "TKL", "TML", "EAL", "TCL", "AEL", "SIL", "DRL"].includes(lineName),
        transformData: processHeavyRailData,
        requestConfig: (rt, stn) => {}
    },
    {
        name: "MTR Light Rail Data",
        urls: [
            "https://rt.data.gov.hk/v1/transport/mtr/lrt/getSchedule?station_id={stn}"
        ],
        priority: 1,
        isSuitable: (lineName) => lineName.startsWith("LR"),
        transformData: processLightRailData,
        requestConfig: (rt, stn) => {}
    }
]

function getSuitableAPI(lineName) {
    let sortedApis = ETA_API.sort((e, f) => e.priority - f.priority);
    for(let api of sortedApis) {
        if(api.isSuitable(lineName)) return api;
    }
    console.warn(`Unknown API for: ${lineName}`);
    return null;
}

export { getSuitableAPI };