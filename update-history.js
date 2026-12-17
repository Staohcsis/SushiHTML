const updateHistory = [
    {
        version: "v1.05",
        changes: [
            "更新履歴を専用JSへ分離",
            "更新履歴を配列データから繰り返し表示",
            "アプリ概要から変更点本文を削除"
        ]
    },
    {
        version: "v1.04",
        changes: ["過去の更新履歴画面を追加"]
    },
    {
        version: "v1.03",
        changes: ["内訳の枚数を正本としてタワーを再構築"]
    },
    {
        version: "v1.02",
        changes: ["削除後の皿枚数とタワー表示を同期"]
    },
    {
        version: "v1.01",
        changes: ["多枚時のお皿タワーの高さ計算と表示を修正"]
    },
    {
        version: "v1.00",
        changes: ["お皿タワーのちらつきを抑制"]
    },
    {
        version: "v0.99 ～ v0.91",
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

    const openButton = document.getElementByById("title-history-button");
    const closeButton = document.getElementById("close-update-history");
    const modal = document.getElementById("update-history-modal");

    if (openButton && modal) {
        openButton.addEventListener("click", () => {
            modal.classList.remove("hidden");
        });
    }

    if (closeButton && modal) {
        closeButton.addEventListener("click", () => {
            modal.classList.add("hidden");
        });
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUpdateHistoryModal);
} else {
    initUpdateHistoryModal();
}
