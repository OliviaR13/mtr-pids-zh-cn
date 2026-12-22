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
            document.querySelector('.header-en').style.visibility = 'none';
        } else {
            currentLanguage = "EN"
            document.querySelector('.header-en').style.visibility = 'visible';
            document.querySelector('.header-zh').style.visibility = 'none';
        }

        setTimeout(processData, langSwitchTick * 1000)
    }

    document.querySelector('.header-zh').textContent = data.zh ?? '';
    document.querySelector('.header-en').textContent = data.en ?? '';
    fitToViewport();
}

/* 文字过长时整体等比缩小，保证不被顶栏/下方到站信息遮挡 */
function fitToViewport() {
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