const updateHistory = [
    {
        version: "v1.09",
        changes: [
            "お皿タワーの表示を差分更新へ変更",
            "お皿の削除とUndoの表示不具合を修正"
        ]
    },
    {
        version: "v1.08",
        changes: [
            "稀に出たちっちゃなバグを対策"
        ]
    },
    {
        version: "v1.07",
        changes: [
            "軽微な不具合の修正"
        ]
    },
    {
        version: "v1.06",
        changes: [
            "履歴モーダルが開けない配置問題を修正"
        ]
    },
    {
        version: "v1.05",
        changes: [
            "更新履歴を専用JSへ分離",
            "アプリ概要から変更点本文を削除"
        ]
    },
    {
        version: "v1.04",
        changes: ["過去の更新履歴画面を追加"]
    },
    {
        version: "v1.03",
        changes: ["軽微な不具合の修正"]
    },
    {
        version: "v1.02",
        changes: ["お皿タワー計算方法の修正"]
    },
    {
        version: "v1.01",
        changes: ["お皿タワーのちらつきを抑制"]
    },
    {
        version: "v1.00",
        changes: ["リリース"]
    },
    {
        version: "v0.91 ～ v0.99",
        changes: [
            "区切りラインの表示位置を調整",
            "プリセット編集、ツールチップ、ズーム制御を改善"
        ]
    },
    {
        version: "v0.90以前",
        changes: [
            "セッション保存機能を追加",
            "オフライン対応を追加",
            "プリセット機能と任意枚数削除を追加"
        ]
    }
];

function escapeHistoryText(value) {
    return String(value).replace(/[&<>'"]/g, match => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        "\"": "&quot;"
    })[match]);
}

function renderUpdateHistory() {
    const container = document.getElementById("update-history-scroll-area");
    if (!container) return;

    container.innerHTML = updateHistory.map(entry => `
        <div class="update-history-entry">
            <strong>${escapeHistoryText(entry.version)}</strong>
            ${entry.changes.map(change =>
                `<p>${escapeHistoryText(change)}</p>`
            ).join("")}
        </div>
    `).join("");
}

function initUpdateHistoryModal() {
    renderUpdateHistory();

    const openButton = document.getElementById("title-history-button");
    const closeButton = document.getElementById("close-update-history");
    const modal = document.getElementById("update-history-modal");

    const openModal = () => {
        if (!modal) return;
        modal.classList.remove("hidden");
        modal.style.setProperty("display", "flex", "important");
        modal.style.setProperty("z-index", "3000", "important");
        modal.setAttribute("aria-hidden", "false");
    };

    const closeModal = () => {
        if (!modal) return;
        modal.classList.add("hidden");
        modal.style.removeProperty("display");
        modal.style.removeProperty("z-index");
        modal.setAttribute("aria-hidden", "true");
    };

    window.openUpdateHistoryModal = openModal;
    window.closeUpdateHistoryModal = closeModal;

    if (openButton) openButton.onclick = openModal;
    if (closeButton) closeButton.onclick = closeModal;
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUpdateHistoryModal);
} else {
    initUpdateHistoryModal();
}
