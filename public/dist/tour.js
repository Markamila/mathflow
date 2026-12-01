import { accountKey } from './account-storage.js';
export const TOUR_KEY = 'mathflow-welcome-tour-v1';
export const tourSteps = [
    { title: 'Добро пожаловать в MathFlow', description: 'MathFlow переводит рукописные математические формулы в редактируемый вид. Он не решает задачи и не упрощает выражения.', tip: 'В настольной версии распознавание выполняется на вашем компьютере. Для первого скачивания модели нужен интернет.', example: 'x² + 5x − 3' },
    { title: '1. Напишите формулу', description: 'Выберите «Рукописный ввод» слева. Напишите одну формулу мышью, стилусом или пальцем. Карандаш, ластик и отмена находятся над холстом.', tip: 'Пишите разборчиво. Если формул несколько, инструментом «Выделить» обведите одну целиком.', example: '✎  x² + 1' },
    { title: '2. Или загрузите фотографию', description: 'Выберите «Фото», загрузите снимок и выделите нужную формулу. Нажмите «Распознать фото».', tip: 'Не обрезайте степени, дроби и индексы. Можно распознать весь снимок, если на нём одна формула.', example: '▧  Фото → Формула' },
    { title: '3. Проверьте результат', description: 'Нажмите «Распознать формулу». Готовая запись появится справа. Проверьте каждый знак. Если есть ошибка, нажмите «Исправить формулу», выберите ошибочный символ и замените его. LaTeX доступен дополнительно.', tip: 'Нейросеть может ошибаться. Проверка особенно важна перед экспортом в Word.', example: 'x² + 1  →  x² + 1' },
    { title: '4. Скопируйте или сохраните', description: 'Нажмите «Скачать в Word», чтобы получить DOCX с редактируемой формулой. Все распознанные формулы находятся в «Мои формулы». Отметьте важные звёздочкой.', tip: 'Обучение можно повторить: Настройки → Как пользоваться MathFlow. Там же можно увеличить текст, включить контраст или упрощённый режим.', example: '☆  Мои формулы    ·    Word' }
];
export function initTour(beforeOpen) {
    const get = (id) => document.getElementById(id);
    const dialog = get('welcome-tour'), title = get('tour-title'), next = get('tour-next'), back = get('tour-back');
    let step = 0, trigger = null;
    function render() { const data = tourSteps[step]; get('tour-progress').textContent = `Шаг ${step + 1} из ${tourSteps.length}`; title.textContent = data.title; get('tour-description').textContent = data.description; get('tour-tip').textContent = data.tip; get('tour-example').textContent = data.example; back.disabled = step === 0; next.textContent = step === tourSteps.length - 1 ? 'Начать работу' : 'Далее'; title.focus({ preventScroll: true }); }
    function open() { if (dialog.open)
        return; trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null; beforeOpen(); step = 0; dialog.showModal(); render(); }
    function close() { if (dialog.open)
        dialog.close(); }
    next.onclick = () => { if (step === tourSteps.length - 1)
        close();
    else {
        step++;
        render();
    } };
    back.onclick = () => { if (step > 0) {
        step--;
        render();
    } };
    get('tour-close').onclick = close;
    get('tour-skip').onclick = close;
    dialog.addEventListener('close', () => { try {
        localStorage.setItem(accountKey(TOUR_KEY), 'seen');
    }
    catch { } if (trigger?.isConnected && trigger.getClientRects().length)
        trigger.focus({ preventScroll: true });
    else
        get('nav-ink').focus({ preventScroll: true }); });
    get('help-tour').onclick = open;
    let seen = false;
    try {
        seen = localStorage.getItem(accountKey(TOUR_KEY)) === 'seen';
    }
    catch { }
    if (!seen) {
        if (document.readyState === 'complete')
            open();
        else
            window.addEventListener('load', () => { if (!dialog.open)
                open(); }, { once: true });
    }
}
//# sourceMappingURL=tour.js.map