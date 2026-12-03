import { routeURL } from "./route-base.mjs";

export function installReportDialog(getSelected) {
    const $ = s => document.querySelector(s), dialog = $("#report-dialog"), form = $("#report-form"), status = $("#report-status");
    let target = null, lastPayload = "", requestId = "", generation = 0;
    const newId = () => crypto.randomUUID();
    $("#report-taxon").addEventListener("click", () => {
        const taxon = getSelected();
        if (!taxon) return;
        generation++;
        target = {
            id: taxon.id,
            name: taxon.name || taxon.scientific || ""
        };
        lastPayload = "";
        requestId = "";
        form.reset();
        form.hidden = false;
        $("#report-submit").disabled = false;
        status.textContent = "";
        $("#report-subject").textContent = target.name + (taxon.scientific && taxon.scientific !== target.name ? " · " + taxon.scientific : "");
        dialog.showModal();
    });
    dialog.addEventListener("close", () => {
        generation++;
        target = null;
    });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!target || !form.reportValidity()) return;
        const value = {
            taxonId: target.id,
            category: $("#report-category").value,
            message: $("#report-message").value.trim()
        };
        const payload = JSON.stringify(value);
        if (payload !== lastPayload) {
            requestId = newId();
            lastPayload = payload;
        }
        const button = $("#report-submit"), current = generation;
        button.disabled = true;
        status.textContent = "Отправляем…";
        try {
            const response = await fetch(routeURL("/api/report"), {
                method: "POST",
                credentials: "omit",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    requestId: requestId,
                    ...value
                }),
                signal: AbortSignal.timeout(15e3)
            });
            if (current !== generation) return;
            if (response.ok) {
                form.hidden = true;
                status.textContent = "Спасибо! Сообщение отправлено на проверку.";
                return;
            }
            if (response.status === 429) status.textContent = "Слишком много сообщений. Попробуйте позже."; else if (response.status === 404) status.textContent = "Не удалось найти эту запись. Обновите страницу и попробуйте снова."; else if (response.status === 400 || response.status === 413) status.textContent = "Проверьте текст и его длину."; else status.textContent = "Не удалось отправить сообщение. Попробуйте ещё раз позже.";
        } catch {
            if (current === generation) status.textContent = "Не удалось подтвердить отправку. Можно повторить попытку.";
        } finally {
            if (current === generation) button.disabled = false;
        }
    });
}