let langSwitchTick = 0
let currentLanguage = "EN"

function parseQuery() {
    let params = (new URL(document.location)).searchParams;

    let zh = params.get("zh");
    let en = params.get("en");
    langSwitchTick = params.has("switch") ? parseInt(params.get("switch")) : 0;

    return {
        zh: zh,
        en: en
    }
}

function processData() {
    let data = parseQuery();
    if (langSwitchTick > 0) {
        if (currentLanguage == "EN") {
            currentLanguage = "ZH"
            document.querySelector('.header-zh').style.visibility = 'visible';
            document.querySelector('.header-en').style.visibility = 'hidden';
        } else {
            currentLanguage = "EN"
            document.querySelector('.header-en').style.visibility = 'visible';
            document.querySelector('.header-zh').style.visibility = 'hidden';
        }

        setTimeout(processData, langSwitchTick * 1000)
    }

    const zhEl = document.querySelector('.header-zh');
    const enEl = document.querySelector('.header-en');
    zhEl.textContent = data.zh ?? '';
    enEl.textContent = data.en ?? '';
    enEl.style.display = data.en ? '' : 'none';
    fitToViewport();
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(fitToViewport);
    }
}

/* 文字过长时整体等比缩小，保证不被顶栏/下方到站信息遮挡 */
function fitToViewport() {
    if (window.innerHeight <= 0) return;
    const content = document.querySelector('#content');
    const maxHeight = window.innerHeight * 0.9;
    let scale = 1;
    content.style.fontSize = '';
    document.body.style.setProperty('--fit', 1);
    while (content.offsetHeight > maxHeight && scale > 0.3) {
        scale -= 0.05;
        document.body.style.setProperty('--fit', scale);
    }
}

window.addEventListener('resize', fitToViewport);

window.onload = (e) => processData();