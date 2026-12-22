const WEATHER_API = {
    HKO_RHRREAD: {
        name: "HKO RHRREAD",
        url: "https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=en"
    },
    HKO_WARNING_INFO: {
        name: "HKO Warning Info",
        url: "https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warningInfo&lang=en"
    }
}

export async function fetchWeatherData() {
    try {
        let rhrread = await fetch(WEATHER_API.HKO_RHRREAD.url);
        let warning = await fetch(WEATHER_API.HKO_WARNING_INFO.url);

        let rhrreadData = await rhrread.json();
        let warningData = await warning.json();

        const tempList = Array.isArray(rhrreadData?.temperature?.data) ? rhrreadData.temperature.data : [];
        const hkoStation = tempList.find(place => place?.place === "Hong Kong Observatory" && Number.isFinite(Number(place.value)));
        let refTemp = null;
        if (hkoStation) {
            refTemp = Number(hkoStation.value);
        } else {
            const validTemps = tempList.map(p => Number(p?.value)).filter(Number.isFinite);
            if (validTemps.length > 0) {
                refTemp = validTemps.reduce((sum, v) => sum + v, 0) / validTemps.length;
            }
        }

        return {
            rhrread: rhrreadData,
            warning: warningData,
            avgTemp: refTemp
        }
    } catch (err) {
        return null;
    }
}