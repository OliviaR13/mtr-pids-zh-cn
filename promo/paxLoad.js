let paxData = "";
let firstClassCar = null

const PaxLoad = {
    Low: "L",
    Medium: "M",
    High: "H"
}

function parseQuery() {
    let params = (new URL(document.location)).searchParams;
    let errorMsg = [];
    if (!params.has("data")) errorMsg.push("- Missing Pax Data");
    if (errorMsg.length > 0) return errorMsg;

    paxData = params.get("data");
    if (params.has("firstClass")) {
        let firstClass = params.get("firstClass")
        firstClassCar = isNaN(firstClass) ? null : parseInt(firstClass);
    }

    return [];
}

function updateData() {
    if (paxData.length == 0) return;
    let paxLoadEntry = paxData.split(",");

    // $("#pax").empty();

    let car = 1;
    for (paxLoad of paxLoadEntry) {
        let elem = document.createElement("div");
        elem.classList.add("pax-child");

        if (car == 1) {
            elem.classList.add("head");
            elem.innerHTML += `<img class="scalable" src="./Pax${paxLoad}H.png">`;
        } else {
            elem.innerHTML += `<img class="scalable" src="./Pax${paxLoad}.png">`;
        }
        let carElement = car == firstClassCar
            ? `<div class="car-label firstclass-label"><p class="firstclass-zh">頭等</p><p class="firstclass-en">First Class</p></div>`
            : `<div class="car-label"><p class="car-num">${car}</p></div>`;
        elem.innerHTML += carElement;
        document.querySelector('#pax').appendChild(elem);
        car++;
    }
}

function showEmptyState() {
    const content = document.querySelector('#content');
    if (!content) return;
    content.innerHTML = `
        <div>
            <h1 class="header-zh">暫無車廂載客資料</h1>
            <h1 class="header-en">Car loading data currently unavailable</h1>
        </div>
    `;
}

window.onload = () => {
    let errorMsg = parseQuery();
    if (errorMsg.length > 0 || !paxData.trim()) {
        showEmptyState();
        return;
    }

    updateData();
}

/* You know, let's not over complicate things. */
// function adjustFontSize() {
//     $('.scalable').each(function() {
//         const PADDING = 10;
//         let curWidth = $(this).width();
//         let tdWidth = $(this).parent().width() - PADDING;
//         let percentW = 1

//         percentW = (tdWidth / curWidth)
//         $(this).css("width", `${curWidth * percentW}px`)
//     });
// }