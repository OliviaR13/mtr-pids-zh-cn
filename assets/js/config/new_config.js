import LANG_EN from './lang/en.js';
import LANG_ZH from './lang/zh.js';
import SETTINGS from '../static/settings.js';
import { RouteList, DisplayMode, promotionData, getRoute, getStation } from '../static/data.js';
import API from '../eta_controller.js';
import { save, sanitizeCutoff } from '../local_storage.js';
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
        let noSleepVideo = null;
        const isIOSStandalone = window.navigator.standalone === true;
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

            // Prevent direction from defaulting to the same station we're in (including branched termini like POA;LHP)
            const upTermini = (route.directionInfo[0] ?? "").split(";");
            const downTermini = (route.directionInfo[1] ?? "").split(";");
            if (upTermini.includes(newlySelectedStation.initials) && directionReference.value == 'UP') directionReference.value = "DOWN";
            if (downTermini.includes(newlySelectedStation.initials) && directionReference.value == 'DOWN') directionReference.value = "UP";
            notifyConfigChanged();
        });

        function notifyConfigChanged() {
            window.dispatchEvent(new CustomEvent('pids-config-changed'));
        }

        watchEffect(() => {
            SETTINGS.station = toRaw(stationReference.value);
            notifyConfigChanged();
        });
        watchEffect(() => {
            SETTINGS.dataSource = toRaw(dataSourceReference.value);
            notifyConfigChanged();
        });
        watchEffect(() => {
            SETTINGS.direction = toRaw(directionReference.value);
            notifyConfigChanged();
        });
        watchEffect(() => SETTINGS.showPlatform = toRaw(showPlatformReference.value));
        watchEffect(() => SETTINGS.rtHeader = toRaw(rtHeaderReference.value));
        watchEffect(() => SETTINGS.keepScreenOn = toRaw(keepScreenOnReference.value));
        watchEffect(() => API.customRoute.color = toRaw(customRouteColorReference.value));
        watchEffect(() => SETTINGS.firstTrainCutoff = sanitizeCutoff(toRaw(firstTrainCutoffReference.value), 20));

        function handleFullscreenChange() {
            isFullscreen.value = document.fullscreenElement != null;
        }

        function ensureNoSleepVideo() {
            if (noSleepVideo) return noSleepVideo;
            const v = document.createElement('video');
            v.src = './assets/media/nosleep.mp4';
            v.muted = true;
            v.loop = true;
            v.playsInline = true;
            v.setAttribute('playsinline', '');
            v.setAttribute('webkit-playsinline', '');
            v.setAttribute('muted', '');
            v.setAttribute('aria-hidden', 'true');
            v.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:-1;';
            document.body.appendChild(v);
            noSleepVideo = v;
            return v;
        }

        function startNoSleepFallback() {
            const v = ensureNoSleepVideo();
            if (v.paused) {
                v.play().catch(() => {});
            }
        }

        function stopNoSleepFallback() {
            if (noSleepVideo && !noSleepVideo.paused) {
                noSleepVideo.pause();
            }
        }

        async function requestWakeLock() {
            if (!keepScreenOnReference.value || document.visibilityState !== 'visible') return;
            let nativeOk = false;
            if ('wakeLock' in navigator) {
                if (wakeLockSentinel && !wakeLockSentinel.released) {
                    nativeOk = true;
                } else {
                    try {
                        wakeLockSentinel = await navigator.wakeLock.request('screen');
                        nativeOk = true;
                        wakeLockSentinel.addEventListener('release', () => {
                            wakeLockSentinel = null;
                        });
                    } catch {
                        wakeLockSentinel = null;
                    }
                }
            }
            // iOS Home Screen PWAs can ignore/drop native Wake Lock; keep silent video active as fallback.
            if (!nativeOk || isIOSStandalone) {
                startNoSleepFallback();
            } else {
                stopNoSleepFallback();
            }
        }

        async function releaseWakeLock() {
            stopNoSleepFallback();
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

        function handleUserGesture() {
            if (keepScreenOnReference.value) {
                requestWakeLock();
            }
        }

        watchEffect(() => {
            if (keepScreenOnReference.value) {
                requestWakeLock();
            } else {
                releaseWakeLock();
            }
            save();
        });

        onMounted(() => {
            document.addEventListener('fullscreenchange', handleFullscreenChange);
            document.addEventListener('visibilitychange', handleVisibilityChange);
            document.addEventListener('touchend', handleUserGesture, { passive: true });
            document.addEventListener('click', handleUserGesture, { passive: true });
            if (keepScreenOnReference.value) {
                requestWakeLock();
            }
        });

        onUnmounted(() => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            document.removeEventListener('touchend', handleUserGesture);
            document.removeEventListener('click', handleUserGesture);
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
            if (keepScreenOnReference.value) {
                requestWakeLock();
            }
            firstTrainCutoffReference.value = sanitizeCutoff(firstTrainCutoffReference.value, 20);
            document.querySelector("#overlay").classList.add('hidden');
            save();
            localStorage.setItem("ui_language", locale.value);
            notifyConfigChanged();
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