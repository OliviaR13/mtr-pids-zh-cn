import { Route, RouteList, StationList, ArrivalEntry } from "./data.js"

function parseMtrDateTime(str) {
    if (typeof str !== "string") return null;
    const trimmed = str.trim();
    if (!trimmed || trimmed === "-") return null;
    const date = new Date(`${trimmed.replace(" ", "T")}+08:00`);
    return isNaN(date.getTime()) ? null : date;
}

function getLrtRoute(routeNo) {
    const code = String(routeNo ?? "").trim();
    const existing = RouteList[`LR${code}`];
    if (existing) return existing;
    return new Route(code, `輕鐵 ${code}|Light Rail ${code}`, '#d3a809', '#d3a809', true, [], [], true);
}

function compareScheduleEntries(a, b) {
    const ttntA = parseInt(a?.ttnt, 10);
    const ttntB = parseInt(b?.ttnt, 10);
    const aNum = isNaN(ttntA) ? Number.MAX_SAFE_INTEGER : ttntA;
    const bNum = isNaN(ttntB) ? Number.MAX_SAFE_INTEGER : ttntB;
    if (aNum !== bNum) return aNum - bNum;
    const seqA = parseInt(a?.seq, 10);
    const seqB = parseInt(b?.seq, 10);
    return (isNaN(seqA) ? 0 : seqA) - (isNaN(seqB) ? 0 : seqB);
}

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
        let currentPlatform = String(platform.platform_id ?? "");
        if (platform.end_service_status == 1) {
            hasEndService = true;
            continue;
        }
        hasActivePlatform = true;

        for (const entry of (platform.route_list ?? [])) {
            /* Skip trains that do not stop at this platform / stopped routes */
            if (entry.stop == 1) continue;

            /* Reset per entry so departing status never leaks across trains on the same platform */
            let isDeparture = String(entry.arrival_departure ?? "").trim().toUpperCase() === "D";
            const timeEnRaw = String(entry.time_en ?? "").trim();
            const timeEnLower = timeEnRaw.toLowerCase();
            const timeChRaw = String(entry.time_ch ?? "").trim();

            let isImminentStatus = false;
            let ttntNum;

            if (timeEnRaw === "-" || timeChRaw === "-") {
                ttntNum = 0;
                isImminentStatus = true;
            } else if (timeEnLower === "departing" || timeChRaw === "正在離開") {
                ttntNum = 0;
                isDeparture = true;
                isImminentStatus = true;
            } else if (timeEnLower === "arriving" || timeChRaw === "即將抵達") {
                ttntNum = 0;
                isDeparture = false;
                isImminentStatus = true;
            } else {
                const digits = timeEnRaw.replace(/[^0-9]/g, '');
                ttntNum = parseInt(digits, 10);
                if (isNaN(ttntNum)) continue;
            }

            const remarkCh = (entry.routeRemarkChi2 || entry.additionalInfo1 || "").trim();
            const remarkEn = (entry.routeRemarkEng2 || entry.additionalInfo1 || "").trim();
            const remark = (remarkCh || remarkEn) ? `${remarkCh}|${remarkEn}` : "";
            const destCh = String(entry.dest_ch ?? "").trim();
            const destEn = String(entry.dest_en ?? "").trim();
            if (!destCh && !destEn) continue;

            let arrivalEntry = new ArrivalEntry(
                `${destCh || destEn}|${destEn || destCh}`,
                ttntNum,
                null,
                getLrtRoute(entry.route_no),
                currentPlatform,
                true,
                isDeparture,
                null,
                0,
                "",
                {
                    trainLength: entry.train_length ?? null,
                    isSpecial: entry.special == 1,
                    remark,
                    isImminentStatus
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
    for (let term of RouteList[route].directionInfo ?? []) {
        terminus.push(...term.split(";"));
    }

    const isTermini = terminus.includes(stn);
    const stationData = data.data?.[routeAndStation] ?? null;
    const sysTime = parseMtrDateTime(data.sys_time) ?? parseMtrDateTime(stationData?.sys_time);

    let taggedEntries = [];
    let finalData = [];

    if (stationData) {
        if (direction == 'BOTH' || direction == 'BOTH_SPLIT') {
            let arrUP = Array.isArray(stationData.UP) ? [...stationData.UP].sort(compareScheduleEntries) : [];
            let arrDN = Array.isArray(stationData.DOWN) ? [...stationData.DOWN].sort(compareScheduleEntries) : [];

            if (direction == 'BOTH_SPLIT') {
                arrUP = arrUP.slice(0, 2);
                arrDN = arrDN.slice(0, 2);
            }

            taggedEntries = [
                ...arrUP.map(entry => ({ entry, entryDirection: "UP" })),
                ...arrDN.map(entry => ({ entry, entryDirection: "DOWN" }))
            ];

            if (direction != 'BOTH_SPLIT') {
                taggedEntries.sort((a, b) => compareScheduleEntries(a.entry, b.entry));
            }
        } else if (Array.isArray(stationData[direction])) {
            taggedEntries = [...stationData[direction]]
                .sort(compareScheduleEntries)
                .map(entry => ({ entry, entryDirection: direction }));
        }
    }

    /* Convert data to adapt to a standardized format */
    for (const { entry, entryDirection } of taggedEntries) {
        /* Skip explicitly invalid entries when valid flag is provided */
        if (typeof entry.valid === "string" && entry.valid.trim().toUpperCase() !== "Y") {
            continue;
        }

        let isDeparture = isTermini;
        let hasExplicitArrival = false;
        let routeData = RouteList[route];
        let arrTime = parseMtrDateTime(entry.time);

        /* Prefer official API ttnt directly; fall back to timestamp difference */
        const parsedTtnt = parseInt(entry.ttnt, 10);
        let ttnt;
        if (!isNaN(parsedTtnt) && parsedTtnt >= 0) {
            ttnt = parsedTtnt;
        } else if (arrTime && sysTime) {
            ttnt = Math.max(Math.ceil((arrTime - sysTime) / 60000), 0);
        } else {
            continue;
        }

        const stationObj = StationList.get(entry.dest);
        if (!stationObj) continue;
        let destName = stationObj.name;

        /* Official Open Data spec uses lowercase `timetype`; internal/proxy feed may use `timeType` */
        const rawTimeType = entry.timeType ?? entry.timetype;
        const timeType = typeof rawTimeType === "string" ? rawTimeType.trim().toUpperCase() : "";
        if (timeType == "A") {
            isDeparture = false;
            hasExplicitArrival = true;
        } else if (timeType == "D") {
            isDeparture = true;
        }

        /* EAL only: 9-car R-Train has First Class at Car 4 northbound (UP) / Car 6 southbound (DOWN) */
        const firstClass = route == "EAL" ? (entryDirection == "UP" ? 4 : 6) : entry.firstClass;

        /* EAL only: official Data Dictionary defines route === "RAC" for trains via Racecourse */
        const rawRoute = typeof entry.route === "string" ? entry.route.trim().toUpperCase() : "";
        const via = route == "EAL" && rawRoute === "RAC" ? "RAC" : "";

        let arrivalEntry = new ArrivalEntry(
            destName,
            ttnt,
            arrTime,
            routeData,
            String(entry.plat ?? ""),
            false,
            isDeparture,
            entry.paxLoad ?? null,
            firstClass,
            via,
            {
                isDelay,
                source: entry.source ?? null,
                direction: entryDirection,
                hasExplicitArrival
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