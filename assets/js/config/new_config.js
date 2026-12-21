import LANG_EN from './lang/en.js';
import LANG_ZH from './lang/zh.js';
import SETTINGS from '../static/settings.js';
import { RouteList, DisplayMode, promotionData, getRoute, getStation } from '../static/data.js';
import API from '../eta_controller.js';
import { save } from '../local_storage.js';
import LiquidToggle from './liquid_toggle.js';
import GlassTabs from './glass_tabs.js';

const { createApp, ref, computed, watchEffect, watch, toRaw, onMounted, onUnmounted } = Vue;

const i18n = VueI18n.createI18n({
    legacy: false,
    locale: localStorage.getItem("ui_language") ?? 'zh',
    fallbackLocale: 'en',
    messages: {
        en: LANG_EN,
        zh: LANG_ZH
    }
});

const app = createApp({
    setup() {
        const dataSource = ref('ONLINE');
        const routeReference = ref(SETTINGS.route);
        const stationReference = ref(SETTINGS.station);
        const dataSourceReference = ref(SETTINGS.dataSource);
        const directionReference = ref(SETTINGS.direction);
        const showPlatformReference = ref(SETTINGS.showPlatform);
        const rtHeaderReference = ref(SETTINGS.rtHeader);
        const keepScreenOnReference = ref(SETTINGS.keepScreenOn);
        let wakeLockSentinel = null;
        const customRouteColorReference = ref(API.customRoute.color);
        const firstTrainCutoffReference = ref(SETTINGS.firstTrainCutoff);
        const isFullscreen = ref(document.fullscreenElement != null);
        const { locale, t } = VueI18n.useI18n();

        const activeRoute = computed(() => getRoute(routeReference.value));

        const dataSourceOptions = computed(() => [
            { value: 'ONLINE', label: t('settings.sections.data.source.online') },
            { value: 'OFFLINE', label: t('settings.sections.data.source.offline') }
        ]);

        const activeAccentColor = computed(() => {
            if (dataSourceReference.value === 'OFFLINE') {
                return customRouteColorReference.value || '#002b54';
            }
            return activeRoute.value?.color || '#002b54';
        });

        const activeBadgeCode = computed(() => {
            if (dataSourceReference.value === 'OFFLINE') {
                return 'CUS';
            }
            return routeReference.value || 'MTR';
        });

        const activeRouteLabel = computed(() => {
            if (dataSourceReference.value === 'OFFLINE') {
                return t('settings.sections.data.source.offline');
            }
            return t(`data.routes.${routeReference.value}`);
        });

        const activeStationSummary = computed(() => {
            if (dataSourceReference.value === 'OFFLINE') {
                const count = API.customArrivalData?.length ?? 0;
                return `${t('settings.sections.data.custom.name')} (${count})`;
            }
            const stationName = t(`data.stations.${stationReference.value}`);
            if (activeRoute.value?.isLRT) {
                return stationName;
            }
            const dirInfo = activeRoute.value?.directionInfo;
            if (!dirInfo) return stationName;

            let dirLabel = '';
            if (directionReference.value === 'UP') {
                dirLabel = t('settings.sections.data.direction.to', {
                    dir: dirInfo[0].split(';').map(e => t(`data.stations.${e}`)).join('/')
                });
            } else if (directionReference.value === 'DOWN') {
                dirLabel = t('settings.sections.data.direction.to', {
                    dir: dirInfo[1].split(';').map(e => t(`data.stations.${e}`)).join('/')
                });
            } else if (directionReference.value === 'BOTH') {
                dirLabel = t('settings.sections.data.direction.both');
            } else if (directionReference.value === 'BOTH_SPLIT') {
                dirLabel = t('settings.sections.data.direction.both_split');
            }
            return dirLabel ? `${stationName} · ${dirLabel}` : stationName;
        });

        // On route change
        watch(routeReference, (newValue) => {
            SETTINGS.route = newValue;
            const route = getRoute(newValue);
            stationReference.value = route.stations[0]; // Select first station in our route

            const newlySelectedStation = getStation(stationReference.value);

            // Prevent direction from defaulting to the same station we're in
            if (route.directionInfo[0] == newlySelectedStation.initials && directionReference.value == 'UP') directionReference.value = "DOWN";
            if (route.directionInfo[1] == newlySelectedStation.initials && directionReference.value == 'DOWN') directionReference.value = "UP";
        });

        watchEffect(() => SETTINGS.station = toRaw(stationReference.value));
        watchEffect(() => SETTINGS.dataSource = toRaw(dataSourceReference.value));
        watchEffect(() => SETTINGS.direction = toRaw(directionReference.value));
        watchEffect(() => SETTINGS.showPlatform = toRaw(showPlatformReference.value));
        watchEffect(() => SETTINGS.rtHeader = toRaw(rtHeaderReference.value));
        watchEffect(() => SETTINGS.keepScreenOn = toRaw(keepScreenOnReference.value));
        watchEffect(() => API.customRoute.color = toRaw(customRouteColorReference.value));
        watchEffect(() => SETTINGS.firstTrainCutoff = toRaw(firstTrainCutoffReference.value));

        function handleFullscreenChange() {
            isFullscreen.value = document.fullscreenElement != null;
        }

        async function requestWakeLock() {
            if (!('wakeLock' in navigator) || !keepScreenOnReference.value || document.visibilityState !== 'visible') return;
            if (wakeLockSentinel && !wakeLockSentinel.released) return;
            try {
                wakeLockSentinel = await navigator.wakeLock.request('screen');
                wakeLockSentinel.addEventListener('release', () => {
                    wakeLockSentinel = null;
                });
            } catch {
                wakeLockSentinel = null;
            }
        }

        async function releaseWakeLock() {
            if (!wakeLockSentinel) return;
            try {
                await wakeLockSentinel.release();
            } catch {}
            wakeLockSentinel = null;
        }

        function handleVisibilityChange() {
            if (document.visibilityState === 'visible' && keepScreenOnReference.value) {
                requestWakeLock();
            }
        }

        watchEffect(() => {
            if (keepScreenOnReference.value) {
                requestWakeLock();
            } else {
                releaseWakeLock();
            }
        });

        onMounted(() => {
            document.addEventListener('fullscreenchange', handleFullscreenChange);
            document.addEventListener('visibilitychange', handleVisibilityChange);
            if (keepScreenOnReference.value) {
                requestWakeLock();
            }
        });

        onUnmounted(() => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            releaseWakeLock();
        });

        function toggleFullscreen(e) {
            e.preventDefault();
            if (document.fullscreenElement != null) {
                document.exitFullscreen().catch(() => {});
            } else {
                document.documentElement.requestFullscreen().catch(() => {});
            }
        }

        function close(e) {
            e.preventDefault();
            document.querySelector("#overlay").classList.add('hidden');
            save();
            localStorage.setItem("ui_language", locale.value);
        }

        return {
            isFullscreen,
            SETTINGS,
            promotionData,
            DisplayMode,
            RouteList,
            routeReference,
            stationReference,
            directionReference,
            showPlatformReference,
            rtHeaderReference,
            keepScreenOnReference,
            customRouteColorReference,
            firstTrainCutoffReference,
            API,
            dataSourceReference,
            dataSourceOptions,
            activeAccentColor,
            activeBadgeCode,
            activeRouteLabel,
            activeStationSummary,
            getRoute,
            toggleFullscreen,
            close,
            dataSource
        }
    },
    mounted() {
        document.querySelector("#overlay").classList.remove("hidden");
    }
});

app.component('liquid-toggle', LiquidToggle);
app.component('glass-tabs', GlassTabs);
app.use(i18n);
app.mount('#overlay');