// ==========================================
// 1. グローバル変数と状態管理
// ==========================================
let plateCounts = {};             // 食べたお皿の記録（例: { 120: 3 } => 120円が3枚）
let totalHistory = [];            // 過去の食事履歴（日付、店名、金額）を保存する配列
let actionHistory = [];           // 「1つ取り消す(Undo)」機能のための操作履歴
let budget = Infinity;            // 設定された予算（初期値は無限大 = 未設定）
let myChart = null;               // Chart.js（円グラフ）の本体を格納する変数
let wakeLock = null;              // スマホ画面の消灯を防ぐためのオブジェクト

let currentTotalAmount = 0;       // アニメーション用の現在金額
let platesAddedInLastAction = 0;  // お皿落下アニメーション用の追加枚数記録

// 初期から用意されているお店のデータ（プリセット）
let presets = [
    { id: "sushiro", name: "スシロー", color: "#d32f2f", prices: [120, 140, 150, 170, 180, 200, 260, 360] },
    { id: "kura", name: "くら寿司", color: "#2e7d32", prices: [110, 115, 130, 140, 145, 150, 155, 160, 170, 190, 210, 230, 240, 250, 260, 280, 390] },
    { id: "hamazushi", name: "はま寿司", color: "#0277bd", prices: [110, 132, 176, 231, 319] },
    { id: "uobei", name: "魚べい", color: "#7e7e7e", prices: [110, 132, 165, 198, 209, 242, 264, 275, 297] }
];
let currentPresetIndex = 0;       // 現在選ばれているお店の番号
let currentSessionPrices = [];    // 現在のお店で有効な金額リスト
let animationFrameId = null;
let undoInProgress = false;

// DOM要素のキャッシュ
const priceSelect = document.getElementById('price-select');
const plateCountInput = document.getElementById('plate-count');
const towerContainer = document.getElementById('sushi-tower');


// ==========================================
// 2. 初期化・ユーティリティ関数
// ==========================================
let refreshing = false; // 重複リロード防止フラグ

window.onload = () => {
    loadData();             
    renderPresetChips();    
    initChart();            

    const isLocalDevelopment =
        location.hostname === 'localhost' ||
        location.hostname === '127.0.0.1';

    if (isLocalDevelopment && 'serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(registrations => {
            registrations.forEach(registration => registration.unregister());
        });
        if ('caches' in window) {
            caches.keys().then(names => {
                names.forEach(name => caches.delete(name));
            });
        }
    }

    // PWA: Service Workerの登録と更新検知
    if ('serviceWorker' in navigator && !isLocalDevelopment) {
        navigator.serviceWorker.register('./sw.js').then(reg => {
            reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                newWorker.addEventListener('statechange', () => {
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        triggerUpdateFlow(newWorker);
                    }
                });
            });
        }).catch(err => console.log('SW登録失敗:', err));

        // ＝＝＝ここから追加＝＝＝
        // 新しいService Workerが主導権を握った瞬間にページをリロードする
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!refreshing) {
                refreshing = true;
                window.location.reload();
            }
        });

        checkTempSession();
    }

    // 全ての数値入力欄で、タップ時に自動で全選択する
    document.querySelectorAll('input[type="number"]').forEach(input => {
        input.addEventListener('focus', function() {
            this.select();
        });
    });

    document.querySelectorAll('.modal').forEach(modal => {
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
    });

    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        const openModal = [...document.querySelectorAll('.modal:not(.hidden)')].pop();
        if (!openModal) return;
        const closeButton = openModal.querySelector('[id^="close-"], #custom-confirm-cancel, #custom-prompt-cancel');
        if (closeButton && closeButton.offsetParent !== null) closeButton.click();
    });
};

// XSS対策（特殊文字のエスケープ）
function escapeHTML(str) {
    return String(str).replace(/[&<>'"]/g, match => {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[match];
    });
}

// スマホのバイブレーション機能
function triggerVibrate(ms) { 
    if (navigator.vibrate) {
        navigator.vibrate(ms);
    }
}

// ローカルストレージからデータを読み込む
function loadData() {
    try {
        const saved = localStorage.getItem('sushi_log_app_data');
        if (saved) {
            const data = JSON.parse(saved);
            presets = data.presets || presets;
            totalHistory = Array.isArray(data.totalHistory) ? data.totalHistory : [];
            presets.forEach((preset, index) => {
                if (!preset.id) preset.id = `custom-${index}-${Date.now()}`;
                preset.name = typeof preset.name === 'string' ? preset.name.trim() : '名称未設定';
                preset.color = /^#[0-9a-f]{6}$/i.test(preset.color) ? preset.color : '#666666';
                preset.prices = sanitizePrices(preset.prices);
            });
            if (presets.length === 0) {
                presets = [
                    { id: "custom-default", name: "新しいお店", color: "#666666", prices: [100, 200] }
                ];
            }
        }
    } catch (e) {
        console.error("データの読み込みに失敗:", e);
        showToast("保存データを読み込めなかったため初期設定を使用します");
    }
}

// ローカルストレージにデータを保存する
function saveData() {
    try {
        localStorage.setItem('sushi_log_app_data', JSON.stringify({ presets, totalHistory }));
        return true;
    } catch (e) {
        console.error("データの保存に失敗:", e);
        showToast("保存容量不足またはブラウザ設定により保存できません");
        return false;
    }
}

function sanitizePrices(prices) {
    if (!Array.isArray(prices)) return [];
    return [...new Set(prices
        .map(value => Number(value))
        .filter(value => Number.isInteger(value) && value > 0 && value <= 100000))]
        .sort((a, b) => a - b);
}

function findPresetIndex(presetId, fallbackIndex) {
    const indexById = presets.findIndex(preset => preset.id === presetId);
    return indexById >= 0 ? indexById : (
        Number.isInteger(fallbackIndex) && presets[fallbackIndex] ? fallbackIndex : 0
    );
}

// 画面の自動消灯をブロックする
async function requestWakeLock() {
    if ('wakeLock' in navigator) {
        try { 
            wakeLock = await navigator.wakeLock.request('screen'); 
        } catch (err) {
            console.error("WakeLockエラー:", err);
        }
    }
}


// ==========================================
// 3. カスタムUI
// ==========================================

// 画面下からフワッと出る通知メッセージ
function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast-msg';
    toast.innerText = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 300);
    }, 2500);
}

// 確認用モーダル
function showConfirm(msg, onOk) {
    document.getElementById('custom-confirm-msg').innerText = msg;
    const modal = document.getElementById('custom-confirm-modal');
    modal.classList.remove('hidden');
    document.getElementById('custom-confirm-ok').focus();
    
    document.getElementById('custom-confirm-cancel').onclick = () => {
        modal.classList.add('hidden');
    };
    
    document.getElementById('custom-confirm-ok').onclick = () => { 
        modal.classList.add('hidden'); 
        onOk(); 
    };
}

// 入力用モーダル
function showPrompt(msg, defaultValue, onOk) {
    document.getElementById('custom-prompt-msg').innerText = msg;
    const input = document.getElementById('custom-prompt-input');
    input.value = defaultValue;
    input.min = '1';
    input.step = '1';
    const modal = document.getElementById('custom-prompt-modal');
    modal.classList.remove('hidden');
    
    // 開いた瞬間にフォーカスを当てる
    setTimeout(() => input.focus(), 100);
    
    document.getElementById('custom-prompt-cancel').onclick = () => {
        modal.classList.add('hidden');
    };
    
    document.getElementById('custom-prompt-ok').onclick = () => { 
        modal.classList.add('hidden'); 
        onOk(input.value); 
    };
}


// ==========================================
// 4. 画面の遷移・描画処理
// ==========================================

function getPresetPricePreview(prices) {
    const fullText = prices.map(price => `${price}円`).join(', ');
    if (fullText.length <= 22) return fullText;

    let preview = '';
    for (const price of prices) {
        const next = preview ? `${preview}, ${price}円` : `${price}円`;
        if (next.length > 22) break;
        preview = next;
    }
    return `${preview}～`;
}

// タイトル画面の「お店を選ぶボタン」を生成
function renderPresetChips() {
    const container = document.getElementById('preset-selector');
    container.innerHTML = '';
    
    presets.forEach((preset, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-chip';
        btn.style.borderLeft = `5px solid ${escapeHTML(preset.color)}`;
        const priceText = getPresetPricePreview(preset.prices);
        btn.innerHTML = `<strong>${escapeHTML(preset.name)}</strong><br><small>${escapeHTML(priceText)}</small>`;
        
        btn.onclick = () => { 
            currentPresetIndex = index; 
            triggerVibrate(30); 
            startSession(); 
        };
        container.appendChild(btn);
    });
}

// 食事記録を開始する
function startSession() {
    // 一時保存を削除
    localStorage.removeItem('sushi_log_temp_session');

    const preset = presets[currentPresetIndex];
    document.getElementById('current-shop-name').innerText = escapeHTML(preset.name);
    document.getElementById('app-bar').style.borderBottom = `4px solid ${escapeHTML(preset.color)}`;
    document.documentElement.style.setProperty('--primary', escapeHTML(preset.color));
    
    currentSessionPrices = [...preset.prices];
    updatePriceSelectAndChips();

    // データの初期化
    plateCounts = {}; 
    actionHistory = []; 
    currentTotalAmount = 0;
    budget = Infinity;
    budget = Infinity;
    
    // お会計モーダルの入力をリセット
    document.getElementById('checkout-discount').value = '0';
    document.getElementById('checkout-split').value = '1';
    document.getElementById('checkout-late-night').checked = false;
    document.getElementById('checkout-tax').checked = false;
    document.getElementById('rate-late-night').value = '7'; 
    document.getElementById('rate-tax').value = '10';

    document.getElementById('output-area').innerHTML = ''; 
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('main-screen').classList.remove('hidden');
    
    requestWakeLock();
    addLog(`${escapeHTML(preset.name)} での記録を開始しました。`);
    updateAll(); 
}

// 単価のプルダウンとクイック追加ボタンの更新
function updatePriceSelectAndChips() {
    // priceSelect.innerHTML = '';
    // currentSessionPrices.forEach(price => {
    //     const opt = document.createElement('option');
    //     opt.value = price; 
    //     opt.innerText = `${price}円`;
    //     priceSelect.appendChild(opt);
    // });
    
    const container = document.getElementById('quick-add-buttons');
    container.innerHTML = '';
    currentSessionPrices.forEach(price => {
        const btn = document.createElement('button');
        btn.className = 'chip'; 
        btn.innerText = `+${price}円`;
        btn.onclick = () => { 
            triggerVibrate(40); 
            applyPlateChange(price, 1); 
        };
        container.appendChild(btn);
    });
}


// ==========================================
// 5. データ更新・計算処理（コアロジック）
// ==========================================

// すべての表示を最新状態に更新する
function updateAll() {
    for (const [price, count] of Object.entries(plateCounts)) {
        const normalizedCount = Number(count);
        if (!Number.isInteger(normalizedCount) || normalizedCount <= 0) {
            delete plateCounts[price];
        } else {
            plateCounts[price] = normalizedCount;
        }
    }

    const total = Object.entries(plateCounts).reduce((acc, [price, count]) => acc + (price * count), 0);
    
    // 合計金額のアニメーション
    animateValue(document.getElementById('total-display'), currentTotalAmount, total, 600);
    currentTotalAmount = total;

    updateTower(); 
    updateChart(); 
    updateTexts(total); 
    updateStatsArea(total); 
    updateHistoryArea();

    //更新されるたびに、一時保存に追加
    saveTempSession();
}

// お皿タワーの描画
function updateTower() {
    const plateEntries = Object.entries(plateCounts)
        .map(([price, count]) => ({ price: Number(price), count: Number(count) }))
        .filter(entry => Number.isInteger(entry.price) && entry.price > 0
            && Number.isInteger(entry.count) && entry.count > 0);
    const totalPlates = plateEntries.reduce((sum, entry) => sum + entry.count, 0);
    const plateHeight = 44;
    const plateStep = 8;
    const dividerGap = 12;
    const bottomPadding = 0;
    const topPadding = 12;
    const completedDividerGaps = Math.floor(Math.max(0, totalPlates - 1) / 10);
    const tallestPlateTop = bottomPadding
        + ((Math.max(0, totalPlates - 1)) * plateStep)
        + (completedDividerGaps * dividerGap)
        + plateHeight;

    let stack = towerContainer.querySelector('.tower-stack');
    if (!stack) {
        stack = document.createElement('div');
        stack.className = 'tower-stack';
        towerContainer.appendChild(stack);
    }

    const previousPlateCount = stack.querySelectorAll('.plate-visual').length;
    stack.style.height = `${Math.max(128, tallestPlateTop + topPadding)}px`;

    let plateNodes = stack.querySelectorAll('.plate-visual');
    while (plateNodes.length > totalPlates) {
        plateNodes[plateNodes.length - 1].remove();
        plateNodes = stack.querySelectorAll('.plate-visual');
    }
    while (plateNodes.length < totalPlates) {
        const plate = document.createElement('img');
        plate.src = 'image/dish.png';
        plate.alt = '';
        plate.draggable = false;
        plate.className = 'plate-visual';
        stack.appendChild(plate);
        plateNodes = stack.querySelectorAll('.plate-visual');
    }

    plateNodes = stack.querySelectorAll('.plate-visual');
    let plateIndex = 0;
    for (const entry of plateEntries) {
        for (let countIndex = 0; countIndex < entry.count; countIndex++) {
            const plate = plateNodes[plateIndex];
            if (!plate) break;
            const plateDividerGaps = Math.floor(plateIndex / 10);
            plate.style.bottom = `${bottomPadding + (plateIndex * plateStep) + (plateDividerGaps * dividerGap)}px`;
            plate.style.zIndex = String(plateIndex + 1);
            plate.style.opacity = Math.min(1.0, 0.4 + (entry.price / 1000));

            if (platesAddedInLastAction > 0
                && previousPlateCount < totalPlates
                && plateIndex >= previousPlateCount) {
                plate.classList.add('drop-in');
            }
            plateIndex++;
        }
    }

    const markerCount = Math.floor(totalPlates / 10);
    let markers = stack.querySelectorAll('.tower-marker');
    while (markers.length > markerCount) {
        markers[markers.length - 1].remove();
        markers = stack.querySelectorAll('.tower-marker');
    }
    while (markers.length < markerCount) {
        const marker = document.createElement('div');
        marker.className = 'tower-marker';
        stack.appendChild(marker);
        markers = stack.querySelectorAll('.tower-marker');
    }

    markers = stack.querySelectorAll('.tower-marker');
    for (let markerIndex = 0; markerIndex < markerCount; markerIndex++) {
        const markerPlateIndex = (markerIndex + 1) * 10 - 1;
        const marker = markers[markerIndex];
        const completedDividerGaps = Math.floor(markerPlateIndex / 10);
        marker.style.bottom = `${bottomPadding + ((markerPlateIndex + 1) * plateStep) + (completedDividerGaps * dividerGap) - (plateStep / 2) + (plateStep * 2)}px`;
        marker.innerHTML = `<span>${markerPlateIndex + 1}</span>`;
    }

    setTimeout(() => {
        if (towerContainer.scrollHeight > towerContainer.clientHeight) {
            towerContainer.scrollTop = 0;
        } else {
            towerContainer.scrollTop = 0;
        }
    }, 50);
    platesAddedInLastAction = 0;
}

function getPriceForPlateIndex(plateIndex) {
    let index = 0;
    for (const [price, count] of Object.entries(plateCounts)) {
        if (plateIndex < index + count) {
            return Number(price);
        }
        index += count;
    }
    return null;
}

// 円グラフの初期化
function initChart() {
    const ctx = document.getElementById('price-chart').getContext('2d');
    myChart = new Chart(ctx, {
        type: 'doughnut', 
        data: { 
            labels: [], 
            datasets: [{ 
                data: [], 
                backgroundColor: ['#ff0000', '#448aff', '#4caf50', '#ffeb3b', '#9c27b0', '#ffac11', '#ff7474', '#a3c4fd', '#99de9b', '#fff7b4', '#ff6cfd', '#ffd993'] 
            }] 
        },
        options: { 
            plugins: {
                legend: { display: false },
                tooltip: {
                    enabled: false,
                    external(context) {
                        const tooltip = document.getElementById('chart-tooltip');
                        if (!tooltip) return;

                        if (context.tooltip.opacity === 0) {
                            tooltip.classList.remove('visible');
                            tooltip.setAttribute('aria-hidden', 'true');
                            return;
                        }

                        const dataPoint = context.tooltip.dataPoints && context.tooltip.dataPoints[0];
                        if (!dataPoint) return;

                        tooltip.textContent = `${context.chart.data.labels[dataPoint.dataIndex]}: ${dataPoint.formattedValue}枚`;
                        tooltip.classList.add('visible');
                        tooltip.setAttribute('aria-hidden', 'false');
                    }
                }
            },
            cutout: '75%',
            animation: { duration: 500 }
        }
    });
}

// 円グラフの更新
function updateChart() {
    myChart.data.labels = Object.keys(plateCounts).map(price => `${price}円`);
    myChart.data.datasets[0].data = Object.values(plateCounts);
    myChart.update();
    
    // 中央のテキスト（合計枚数）を更新
    const totalPlates = Object.values(plateCounts).reduce((a, b) => a + b, 0);
    document.getElementById('chart-center-text').innerText = `${totalPlates}枚`;
}

// 内訳と予算アラートの更新
function updateTexts(total) {
    const summaryArea = document.getElementById('summary-area');
    summaryArea.innerHTML = '';

    Object.entries(plateCounts).forEach(([price, count]) => {
        const row = document.createElement('div');
        row.className = 'plate-summary-row';

        const details = document.createElement('span');
        details.textContent = `${price}円 x ${count}枚 = ${(Number(price) * count).toLocaleString()}円`;

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'plate-summary-remove';
        removeButton.textContent = '枚数削除';
        removeButton.setAttribute('aria-label', `${price}円のお皿を任意の枚数削除`);
        removeButton.addEventListener('click', () => removeArbitraryPlateCount(Number(price), count));

        row.append(details, removeButton);
        summaryArea.appendChild(row);
    });
    
    const budgetDisp = document.getElementById('budget-display');
    const guide = document.getElementById('budget-guide');
    
    if (budget !== Infinity) {
        budgetDisp.innerText = `予算: ${budget.toLocaleString()}円 (残: ${(budget - total).toLocaleString()}円)`;
        guide.style.display = 'block';
        if (total > budget) { 
            guide.innerText = "予算オーバーです！"; 
            guide.style.color = "var(--danger)"; 
        } else if(total == budget){
            guide.innerText = "設定予算です。"; 
            guide.style.color = "var(--danger)"; 
        } else if (total > budget * 0.9) { 
            guide.innerText = "まもなく予算到達です！"; 
            guide.style.color = "orange"; 
        } else { 
            guide.innerText = "予算内です。"; 
            guide.style.color = "green"; 
        }
    } else { 
        budgetDisp.innerText = "予算: 未設定"; 
        guide.style.display = 'none'; 
    }
}

// 統計情報の更新
function updateStatsArea(totalAmount) {
    let totalPlates = 0, maxCount = 0, mostEatenPrice = 0;
    
    for (const [price, count] of Object.entries(plateCounts)) {
        totalPlates += count;
        if (count > maxCount) { 
            maxCount = count; 
            mostEatenPrice = price; 
        }
    }
    
    const statsArea = document.getElementById('stats-area');
    if (totalPlates > 0) {
        statsArea.innerHTML = `
            <div><strong>総枚数:</strong> ${totalPlates} 枚</div>
            <div><strong>平均単価:</strong> ${(totalAmount / totalPlates).toFixed(1)} 円</div>
            <div style="margin-top: 5px;"><strong>一番多く食べたお皿:</strong><br> ${mostEatenPrice}円 (${maxCount}枚)</div>
        `;
    } else { 
        statsArea.innerHTML = "<div>データがありません</div>"; 
    }
}

// 履歴の更新
function updateHistoryArea() {
    const historyArea = document.getElementById('history-area');
    if (totalHistory.length === 0) { 
        historyArea.innerHTML = "<div>過去の記録はありません</div>"; 
        return; 
    }
    
    historyArea.innerHTML = totalHistory.map(item => {
        // 古いバージョンのデータ（数値のみ）への対応
        if (typeof item === 'number') {
            return `<div>[旧データ]: <strong>${item.toLocaleString()} 円</strong></div>`;
        }
        // 新しい形式のデータ（日付や店舗名あり）
        return `
            <div style="font-size:0.85rem; padding: 4px 0; border-bottom:1px solid var(--border);">
                <span style="color:var(--text-sub)">${escapeHTML(item.date)} (${escapeHTML(item.shop)})</span><br>
                <strong style="font-size:1.1rem">${item.total.toLocaleString()} 円</strong>
            </div>`;
    }).join('');
}


// ==========================================
// 6. 各種アクション・ユーザー操作の処理
// ==========================================

// ログの追加
function addLog(message) {
    const outputArea = document.getElementById('output-area');
    const time = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    outputArea.innerHTML = `
        <div style="font-size: 0.9em; margin-bottom: 4px; border-bottom: 1px dashed var(--border); padding-bottom: 2px;">
            [${time}] ${message}
        </div>` + outputArea.innerHTML;
}

// お皿の削除アニメーション
function removePlateWithAnimation(price, count, callback) {
    if (typeof count === "function") {
        callback = count;
        count = 1;
    }

    count = Math.max(1, Number.isInteger(count) ? count : 1);
    const towerStack = document.querySelector('#sushi-tower .tower-stack');
    const visualPlates = towerStack ? towerStack.querySelectorAll('.plate-visual') : [];
    const targets = [];

    for (let i = visualPlates.length - 1; i >= 0 && targets.length < count; i--) {
        if (getPriceForPlateIndex(i) === price) {
            targets.push(visualPlates[i]);
        }
    }

    if (targets.length > 0) {
        targets.forEach(target => target.classList.add('pop-out'));
        triggerVibrate(30);
        setTimeout(callback, 200); 
    } else { 
        callback(); 
    }
}

// お皿の追加・削除のコア処理
function applyPlateChange(price, count) {
    platesAddedInLastAction = count > 0 ? count : 0;
    actionHistory.push({ price: price, count: count });
    
    plateCounts[price] = (plateCounts[price] || 0) + count;
    // 枚数が0以下になったらデータを削除
    if (plateCounts[price] <= 0) {
        delete plateCounts[price]; 
    }
    
    addLog(`${price}円のお皿を ${Math.abs(count)} 枚${count > 0 ? "追加" : "削除"}しました。`);
    updateAll();
    
    // 入力欄を1に戻す
    // 使ってない
    // document.getElementById('plate-count').value = 1; 
}

// 操作の取り消し（Undo）
window.undoLastAction = function() {
    if (undoInProgress || actionHistory.length === 0) return;
    
    undoInProgress = true;
    const last = actionHistory.pop();

    if (last.count > 0) {
        removePlateWithAnimation(last.price, last.count, () => {
            plateCounts[last.price] = (plateCounts[last.price] || 0) - last.count;
            if (plateCounts[last.price] <= 0) {
                delete plateCounts[last.price];
            }
            platesAddedInLastAction = 0;
            addLog(`【取消】${last.price}円の操作を元に戻しました。`);
            updateAll();
            undoInProgress = false;
        });
        return;
    }

    platesAddedInLastAction = Math.abs(last.count);
    plateCounts[last.price] = (plateCounts[last.price] || 0) + Math.abs(last.count);
    addLog(`【取消】${last.price}円の操作を元に戻しました。`);
    updateAll();
    undoInProgress = false;
};

function removeArbitraryPlateCount(price, availableCount) {
    showPrompt(
        `${price}円のお皿を何枚削除しますか？（1〜${availableCount}枚）`,
        "1",
        val => {
            const count = Number(val);
            if (!Number.isInteger(count) || count < 1 || count > availableCount) {
                showToast(`1〜${availableCount}枚の整数で入力してください`);
                return;
            }

            removePlateWithAnimation(price, count, () => {
                applyPlateChange(price, -count);
            });
        }
    );
}

document.getElementById('undo-last-action').addEventListener('click', undoLastAction);

// 金額のカウントアップアニメーション
function animateValue(obj, start, end, duration) {
    if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
    }
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const easeOutQuart = 1 - Math.pow(1 - progress, 4);
        obj.innerHTML = Math.floor(start + easeOutQuart * (end - start)).toLocaleString();
        
        if (progress < 1) {
            animationFrameId = window.requestAnimationFrame(step);
        } else {
            obj.innerHTML = end.toLocaleString();
            animationFrameId = null;
        }
    };
    animationFrameId = window.requestAnimationFrame(step);
}

// 新規金額の追加ボタン
document.getElementById('add-custom-price-btn').onclick = () => {
    const inputField = document.getElementById('custom-price-input');
    const newPrice = parseInt(inputField.value);
    
    if (!Number.isInteger(newPrice) || newPrice <= 0 || newPrice > 100000) {
        showToast("正しい金額を入力してください"); 
        return; 
    }
    
    if (!currentSessionPrices.includes(newPrice)) {
        currentSessionPrices.push(newPrice);
        currentSessionPrices.sort((a, b) => a - b);
        updatePriceSelectAndChips(); 
        addLog(`【新規】${escapeHTML(newPrice)}円を追加しました。`);
    }
    
    // document.getElementById('price-select').value = newPrice; 
    // inputField.value = ''; 
    // triggerVibrate(30);
};

// 枚数の＋－ボタン
// document.getElementById('count-plus').onclick = () => { 
//     document.getElementById('plate-count').value++; 
//     triggerVibrate(20); 
// };
// document.getElementById('count-minus').onclick = () => { 
//     if (document.getElementById('plate-count').value > -99) {
//         document.getElementById('plate-count').value--; 
//     }
//     triggerVibrate(20); 
// };

// お皿を確定ボタン
// document.getElementById('add-plate-button').onclick = () => {
//     const price = document.getElementById('price-select').value;
//     const count = parseInt(document.getElementById('plate-count').value);
    
//     if (isNaN(count) || count === 0) return; 

//     if (count < 0) { 
//         removePlateWithAnimation(price, () => applyPlateChange(price, count)); 
//     } else { 
//         triggerVibrate(50); 
//         applyPlateChange(price, count); 
//     }
// };


// ==========================================
// 7. モーダルと管理設定の制御
// ==========================================

// プリセット（お店）の編集
document.getElementById('open-settings').onclick = () => {
    const list = document.getElementById('settings-list');
    list.innerHTML = '';
    
    presets.forEach((preset, index) => {
        const div = document.createElement('div');
        div.className = 'settings-item card';
        div.innerHTML = `
            <label class="sr-only" for="preset-name-${index}">店舗名</label>
            <input id="preset-name-${index}" type="text" value="${escapeHTML(preset.name)}" maxlength="30">
            <div class="settings-item-row">
                <label class="sr-only" for="preset-color-${index}">店舗カラー</label>
                <input id="preset-color-${index}" type="color" value="${escapeHTML(preset.color)}">
                <button type="button" class="btn-danger-small preset-delete">削除</button>
            </div>
            <div class="preset-prices-editor">
                <div class="preset-price-list" aria-label="登録済みの金額"></div>
                <div class="preset-price-add">
                    <label class="sr-only" for="preset-price-${index}">追加する金額</label>
                    <input id="preset-price-${index}" type="number" min="10" max="100000" step="1" inputmode="numeric" placeholder="金額を追加">
                    <button type="button" class="btn-outline preset-price-add-button">追加</button>
                </div>
            </div>
        `;
        div.querySelector(`#preset-name-${index}`).addEventListener('change', event => {
            presets[index].name = event.target.value.trim().slice(0, 30) || '名称未設定';
            event.target.value = presets[index].name;
        });
        div.querySelector(`#preset-color-${index}`).addEventListener('change', event => {
            presets[index].color = event.target.value;
        });
        const priceList = div.querySelector('.preset-price-list');
        const priceInput = div.querySelector(`#preset-price-${index}`);
        const addPriceButton = div.querySelector('.preset-price-add-button');

        const renderPresetPrices = () => {
            priceList.innerHTML = '';
            presets[index].prices.forEach((price, priceIndex) => {
                const chip = document.createElement('span');
                chip.className = 'preset-price-chip';

                const label = document.createElement('span');
                label.textContent = `${price}円`;

                const removeButton = document.createElement('button');
                removeButton.type = 'button';
                removeButton.className = 'preset-price-remove';
                removeButton.setAttribute('aria-label', `${price}円を削除`);
                removeButton.textContent = '×';
                removeButton.addEventListener('click', () => {
                    if (presets[index].prices.length <= 1) {
                        showToast("プリセットには1つ以上の金額が必要です");
                        return;
                    }
                    presets[index].prices.splice(priceIndex, 1);
                    renderPresetPrices();
                });

                chip.append(label, removeButton);
                priceList.appendChild(chip);
            });
        };

        const addPresetPrice = () => {
            const price = Number(priceInput.value);
            if (!Number.isInteger(price) || price < 10 || price > 100000) {
                showToast("金額は10円以上100000円以下の整数で入力してください");
                priceInput.focus();
                return;
            }
            if (presets[index].prices.includes(price)) {
                showToast("同じ金額がすでに登録されています");
                priceInput.select();
                return;
            }
            presets[index].prices = sanitizePrices([...presets[index].prices, price]);
            priceInput.value = '';
            renderPresetPrices();
            priceInput.focus();
        };

        addPriceButton.addEventListener('click', addPresetPrice);
        priceInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                addPresetPrice();
            }
        });
        renderPresetPrices();
        div.querySelector('.preset-delete').addEventListener('click', () => {
            if (presets.length <= 1) {
                showToast("最後のプリセットは削除できません");
                return;
            }
            presets.splice(index, 1);
            document.getElementById('open-settings').click();
        });
        list.appendChild(div);
    });
    
    document.getElementById('settings-modal').classList.remove('hidden');
};

document.getElementById('add-new-preset').onclick = () => {
    presets.push({
        id: `custom-${Date.now()}`,
        name: "新しいお店",
        color: "#666666",
        prices: [100, 200]
    });
    document.getElementById('open-settings').click();
};

document.getElementById('close-settings').onclick = () => { 
    saveData(); 
    renderPresetChips(); 
    document.getElementById('settings-modal').classList.add('hidden'); 
};

// ヘルプ・アバウト・管理メニューの開閉
const openHelp = () => document.getElementById('help-modal').classList.remove('hidden');
document.getElementById('help-button').onclick = openHelp; 
document.getElementById('title-help-button').onclick = openHelp;
document.getElementById('close-help').onclick = () => document.getElementById('help-modal').classList.add('hidden');

document.getElementById('title-about-button').onclick = () => document.getElementById('about-modal').classList.remove('hidden');
document.getElementById('close-about').onclick = () => document.getElementById('about-modal').classList.add('hidden');

document.getElementById('action-menu-button').onclick = () => document.getElementById('action-menu-modal').classList.remove('hidden');
document.getElementById('close-action-menu').onclick = () => document.getElementById('action-menu-modal').classList.add('hidden');

// タイトル画面に戻る
document.getElementById('back-to-title').onclick = () => {
    document.getElementById('main-screen').classList.add('hidden');
    document.getElementById('title-screen').classList.remove('hidden');
    document.documentElement.style.setProperty('--primary', '#d32f2f'); 
    if (wakeLock !== null) {
        wakeLock.release().then(() => { wakeLock = null; });
    }

    checkTempSession();
};

// 管理メニュー：保存
// 管理メニュー：保存
document.getElementById('save-button').onclick = () => {
    document.getElementById('close-action-menu').click();
    
    if (currentTotalAmount > 0) {
        const now = new Date();
        const dateStr = `${now.getFullYear()}/${now.getMonth()+1}/${now.getDate()} ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
        
        // ★修正：復元用のデータ(plateCountsなど)を一緒に保存する
        totalHistory.unshift({ 
            date: dateStr, 
            shop: presets[currentPresetIndex].name, 
            total: currentTotalAmount,
            presetId: presets[currentPresetIndex].id,
            presetIndex: currentPresetIndex,
            plateCounts: JSON.parse(JSON.stringify(plateCounts)),
            actionHistory: JSON.parse(JSON.stringify(actionHistory)),
            budget: budget
        }); 
        
        // ★追加：保存履歴を最新10件までに制限
        if (totalHistory.length > 10) {
            totalHistory = totalHistory.slice(0, 10);
        }
        
        saveData(); 
        updateAll();
        addLog(`セッションを保存しました。`); 
        showToast("データを保存しました");
    } else { 
        showToast("⚠️ 保存するデータがありません"); 
    }
};

// 管理メニュー：リセット
document.getElementById('reset-button').onclick = () => {
    document.getElementById('close-action-menu').click();
    
    showConfirm("現在のお皿のデータをリセットしますか？", () => {
        plateCounts = {}; 
        actionHistory = []; 
        currentTotalAmount = 0; 
        
        saveData(); 
        updateAll(); 
        addLog("データをリセットしました。"); 
        showToast("データをリセットしました");
    });
};

// 管理メニュー：予算設定
document.getElementById('set-budget-button').onclick = () => {
    document.getElementById('close-action-menu').click();
    
    showPrompt("予算設定（円）", budget === Infinity ? "" : budget, (val) => {
        const parsed = parseInt(val);
        if (val !== "" && (!Number.isInteger(parsed) || parsed <= 0 || parsed > 10000000)) {
            showToast("予算は1円以上1000万円以下で入力してください");
            return;
        }
        budget = val === "" ? Infinity : parsed;
        updateAll(); 
        addLog(`予算を ${budget === Infinity ? "未設定" : budget + "円"} に設定しました。`); 
        showToast("予算を設定しました");
    });
};

// 管理メニュー：CSV出力
document.getElementById('export-csv-button').onclick = () => {
    document.getElementById('close-action-menu').click();
    
    if (Object.keys(plateCounts).length === 0) { 
        showToast("⚠️ 出力するデータがありません"); 
        return; 
    }
    
    let csvContent = "data:text/csv;charset=utf-8,\uFEFF金額(円),枚数,小計(円)\n"; 
    let total = 0;
    
    for (const [price, count] of Object.entries(plateCounts)) {
        const subtotal = price * count; 
        total += subtotal;
        csvContent += `${price},${count},${subtotal}\n`;
    }
    csvContent += `合計,,${total}\n`;
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a"); 
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `sushilog_${new Date().toISOString().slice(0,10).replace(/-/g, "")}.csv`);
    
    document.body.appendChild(link); 
    link.click(); 
    document.body.removeChild(link);
    
    showToast("📄 CSVファイルを出力しました");
};


// ==========================================
// 8. お会計モーダル
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
    const checkoutModal = document.getElementById('checkout-modal');
    
    // 各種UI部品の取得
    const chkPlatesTotal = document.getElementById('checkout-plates-total');
    const chkLateNight = document.getElementById('checkout-late-night');
    const rateLateNight = document.getElementById('rate-late-night'); 
    const chkTax = document.getElementById('checkout-tax');
    const rateTax = document.getElementById('rate-tax'); 
    const chkDiscount = document.getElementById('checkout-discount');
    const chkFinalTotal = document.getElementById('checkout-final-total');
    const chkSplit = document.getElementById('checkout-split');
    const chkPerPerson = document.getElementById('checkout-per-person');
    const chkRemainder = document.getElementById('checkout-remainder');

    // お会計の再計算
    function calculateCheckout() {
        let calcTotal = currentTotalAmount;
        chkPlatesTotal.innerText = calcTotal.toLocaleString();

        // 1. 深夜・サービス料
        if (chkLateNight.checked) {
            const rate = Math.min(100, Math.max(0, parseFloat(rateLateNight.value) || 0));
            calcTotal += Math.floor(calcTotal * (rate / 100));
        }

        // 2. 外税計算
        if (chkTax.checked) {
            const rate = Math.min(100, Math.max(0, parseFloat(rateTax.value) || 0));
            calcTotal += Math.floor(calcTotal * (rate / 100));
        }
        
        // 3. 割引クーポン
        calcTotal -= Math.min(10000000, Math.max(0, parseInt(chkDiscount.value) || 0));
        if (calcTotal < 0) calcTotal = 0; 
        
        chkFinalTotal.innerText = calcTotal.toLocaleString();

        // 4. 割り勘計算
        const splitCount = parseInt(chkSplit.value) || 1;
        if (splitCount > 0) {
            chkPerPerson.innerText = Math.floor(calcTotal / splitCount).toLocaleString();
            chkRemainder.innerText = (calcTotal % splitCount).toLocaleString();
        } else {
            chkPerPerson.innerText = "0";
            chkRemainder.innerText = "0";
        }
    }

    // 計算のリアルタイム反映
    const inputElements = [chkLateNight, rateLateNight, chkTax, rateTax, chkDiscount, chkSplit];
    inputElements.forEach(el => {
        if (el) {
            el.addEventListener('input', calculateCheckout);
            el.addEventListener('change', calculateCheckout);
        }
    });

    // お会計モーダルを開く
    document.getElementById('open-checkout-modal').addEventListener('click', () => {
        calculateCheckout(); 
        checkoutModal.classList.remove('hidden');
    });
    
    // お会計モーダルを閉じる
    document.getElementById('close-checkout-modal').addEventListener('click', () => {
        checkoutModal.classList.add('hidden');
    });

    // 割り勘人数のステッパー（＋）
    document.getElementById('split-plus').addEventListener('click', () => {
        chkSplit.value = Math.min(999, (parseInt(chkSplit.value) || 1) + 1);
        calculateCheckout();
        triggerVibrate(20);
    });
    
    // 割り勘人数のステッパー（－）
    document.getElementById('split-minus').addEventListener('click', () => {
        if (chkSplit.value > 1) {
            chkSplit.value--;
            calculateCheckout();
            triggerVibrate(20);
        }
    });

    // 割引クーポンのクリアボタン
    document.getElementById('clear-discount-btn').addEventListener('click', () => {
        chkDiscount.value = 0;
        calculateCheckout();
        triggerVibrate(20);
    });
});

// ==========================================
// 9. データ更新時のUIフロー制御
// ==========================================

// 強制確認用モーダル
function showForceAlert(msg, onOk) {
    document.getElementById('custom-confirm-msg').innerText = msg;
    
    const modal = document.getElementById('custom-confirm-modal');
    const cancelBtn = document.getElementById('custom-confirm-cancel');
    const okBtn = document.getElementById('custom-confirm-ok');
    
    // キャンセルボタンを非表示、OKボタンの文字を「はい」にする
    cancelBtn.style.display = 'none';
    okBtn.innerText = 'はい';
    
    modal.classList.remove('hidden');
    
    okBtn.onclick = () => { 
        modal.classList.add('hidden'); 
        
        // ボタンの状態を元に戻しておく
        cancelBtn.style.display = ''; 
        okBtn.innerText = 'OK'; 
        
        onOk(); 
    };
}

// データ更新時のUIフロー制御
function triggerUpdateFlow(newWorker) {
    // 強制モーダルを使用
    showForceAlert("最新データが見つかりました。\n更新を実行します。", () => {
        
        // 画面を更新用ローディング画面に切り替え
        document.getElementById('title-screen').classList.add('hidden');
        const updateScreen = document.getElementById('update-screen');
        updateScreen.classList.remove('hidden');

        // 各要素の取得
        const updateText = document.getElementById('update-text');
        const progressBar = document.getElementById('update-progress-bar');
        const tapPrompt = document.getElementById('update-tap-prompt');

        // 初期状態のリセット
        updateText.innerText = "データ更新中...";
        progressBar.style.width = "0%";
        tapPrompt.classList.add('hidden');

        // プログレスバーおわり
        setTimeout(() => {
            progressBar.style.width = "100%";
        }, 50);

        // データ更新おわり
        setTimeout(() => {
            updateText.innerText = "データ更新完了";
            tapPrompt.classList.remove('hidden');
            triggerVibrate(50);

            // 画面タップしてもらうやつ
            const finishUpdate = () => {
                // イベントリスナーのお掃除
                document.removeEventListener('click', finishUpdate);
                document.removeEventListener('keydown', finishUpdate);
                
                // 新しいSWに「待機をスキップせよ」と指示を出す。
                newWorker.postMessage({ type: 'SKIP_WAITING' });
            };

            // アニメーション完了直後の誤タップ防止
            setTimeout(() => {
                document.addEventListener('click', finishUpdate);
                document.addEventListener('keydown', finishUpdate);
            }, 300);

        }, 1200); 
    });
}

// ==========================================
// アップデート：セッションの一時保存と再開ロジック
// ==========================================
function saveTempSession() {
    // 食べたお皿がない場合は一時保存を消去
    if (Object.keys(plateCounts).length === 0) {
        localStorage.removeItem('sushi_log_temp_session');
        return;
    }
    const tempSession = {
        presetId: presets[currentPresetIndex]?.id,
        presetIndex: currentPresetIndex,
        plateCounts: plateCounts,
        actionHistory: actionHistory,
        budget: budget,
        total: currentTotalAmount
    };
    try {
        localStorage.setItem('sushi_log_temp_session', JSON.stringify(tempSession));
    } catch (e) {
        console.error("一時保存に失敗:", e);
    }
}

function checkTempSession() {
    let tempStr = null;
    try {
        tempStr = localStorage.getItem('sushi_log_temp_session');
    } catch (e) {
        console.error("一時保存データの読み込みに失敗:", e);
        return;
    }
    const resumeBtn = document.getElementById('resume-temp-btn');
    if (tempStr) {
        resumeBtn.classList.remove('hidden');
        resumeBtn.onclick = () => {
            try {
                const sessionData = JSON.parse(tempStr);
                triggerVibrate(30);
                resumeSession(sessionData);
            } catch (e) {
                console.error("一時保存データの読み込みエラー", e);
                localStorage.removeItem('sushi_log_temp_session');
                resumeBtn.classList.add('hidden');
                showToast("一時保存データが壊れているため削除しました");
            }
        };
    } else {
        resumeBtn.classList.add('hidden');
    }
}

function resumeSession(sessionData) {
    // データの復元
    currentPresetIndex = findPresetIndex(sessionData.presetId, sessionData.presetIndex);
    plateCounts = {};
    if (sessionData.plateCounts && typeof sessionData.plateCounts === 'object') {
        for (const [price, count] of Object.entries(sessionData.plateCounts)) {
            const safePrice = Number(price);
            const safeCount = Number(count);
            if (Number.isInteger(safePrice) && safePrice > 0 && Number.isInteger(safeCount) && safeCount > 0) {
                plateCounts[safePrice] = safeCount;
            }
        }
    }
    actionHistory = Array.isArray(sessionData.actionHistory) ? sessionData.actionHistory : [];
    
    budget = (sessionData.budget === null || sessionData.budget === undefined) ? Infinity : sessionData.budget;
    
    // UIの準備
    const preset = presets[currentPresetIndex];
    document.getElementById('current-shop-name').innerText = escapeHTML(preset.name);
    document.getElementById('app-bar').style.borderBottom = `4px solid ${escapeHTML(preset.color)}`;
    document.documentElement.style.setProperty('--primary', escapeHTML(preset.color));
    
    currentSessionPrices = [...preset.prices];
    updatePriceSelectAndChips();
    
    // 現在の合計金額再計算のための初期化
    currentTotalAmount = Object.entries(plateCounts).reduce((acc, [price, count]) => acc + (price * count), 0);
    document.getElementById('total-display').innerText = currentTotalAmount.toLocaleString(); // アニメ開始点合わせ

    // お会計モーダルの入力をリセット
    document.getElementById('checkout-discount').value = '0';
    document.getElementById('checkout-split').value = '1';
    document.getElementById('checkout-late-night').checked = false;
    document.getElementById('checkout-tax').checked = false;

    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('main-screen').classList.remove('hidden');
    
    requestWakeLock();
    addLog(`セッションを再開しました。`);
    
    // 全体更新
    updateAll();
}

// ==========================================
// アップデート：保存されたセッション一覧モーダルの制御
// ==========================================
document.getElementById('open-saved-sessions-btn').onclick = () => {
    const listContainer = document.getElementById('saved-sessions-list');
    listContainer.innerHTML = '';
    
    // 今回のアップデート以降に保存され、再開用データ(plateCounts)を持っているものだけを抽出
    const resumableSessions = totalHistory
        .map((item, historyIndex) => ({ item, historyIndex }))
        .filter(entry => entry.item && entry.item.plateCounts);
    
    if (resumableSessions.length === 0) {
        listContainer.innerHTML = '<p class="text-center" style="color:var(--text-sub);">再開できるセッションはありません</p>';
    } else {
        resumableSessions.forEach(({ item: session, historyIndex }) => {
            const div = document.createElement('div');
            div.className = 'card';
            div.style.marginBottom = '10px';
            div.style.padding = '10px 15px';
            div.style.display = 'flex';
            div.style.justifyContent = 'space-between';
            div.style.alignItems = 'center';
            
            div.innerHTML = `
                <div style="font-size: 0.95rem;">
                    <strong style="color: var(--primary);">${escapeHTML(session.shop)}</strong><br>
                    <span style="font-size: 0.8rem; color: var(--text-sub);">${escapeHTML(session.date)}</span><br>
                    <strong>${session.total.toLocaleString()} 円</strong>
                </div>
            `;
            
            const btn = document.createElement('button');
            btn.className = 'btn-outline';
            btn.style.padding = '6px 12px';
            btn.style.width = 'auto';
            btn.innerText = '再開';
            btn.onclick = () => {
                document.getElementById('saved-sessions-modal').classList.add('hidden');
                triggerVibrate(30);
                resumeSession(session);
            };
            
            const deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.className = 'btn-danger-small';
            deleteBtn.style.marginLeft = '6px';
            deleteBtn.innerText = '削除';
            deleteBtn.setAttribute('aria-label', `${session.shop}の保存セッションを削除`);
            deleteBtn.onclick = () => {
                showConfirm("この保存セッションを削除しますか？", () => {
                    totalHistory.splice(historyIndex, 1);
                    saveData();
                    document.getElementById('open-saved-sessions-btn').click();
                });
            };

            const actions = document.createElement('div');
            actions.appendChild(btn);
            actions.appendChild(deleteBtn);
            div.appendChild(actions);
            listContainer.appendChild(div);
        });
    }
    
    document.getElementById('saved-sessions-modal').classList.remove('hidden');
};

document.getElementById('close-saved-sessions').onclick = () => {
    document.getElementById('saved-sessions-modal').classList.add('hidden');
};