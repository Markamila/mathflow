// Only report percentages emitted by the downloader; file count is not byte count.
export function parseModelProgress(line){
 if(line.includes('MATHFLOW_PHASE:loading'))return {phase:'loading',percent:null,unit:null,message:'Загружаем нейросеть в память…'};
 if(line.includes('MATHFLOW_PHASE:recognizing'))return {phase:'recognizing',percent:null,unit:null,message:'Распознаём формулу…'};
 if(line.includes('MATHFLOW_PHASE:ready'))return {phase:'ready',percent:null,unit:null,message:'Модель готова.'};
 if(/Model files already exist|Using cached files/i.test(line))return {phase:'loading',percent:null,unit:null,message:'Используем скачанную модель…'};
 if(/Using official model/i.test(line))return {phase:'download',percent:null,unit:null,message:'Подготавливаем файлы модели…'};
 const match=line.match(/(Fetching\s+\d+\s+files|Download(?:ing| complete)?|Reconstruction(?: complete)?)[^\r\n%]*?\b(\d{1,3})\s*%/i);
 if(!match||Number(match[2])>100)return null;
 const files=/Fetching/i.test(match[1]);const reconstruct=/Reconstruction/i.test(match[1]);
 return {phase:'download',percent:Number(match[2]),unit:files?'файлы':reconstruct?'восстановление файлов':'скачивание',message:reconstruct?'Подготавливаем скачанные файлы…':'Скачиваем модель…'};
}
export function friendlyError(message){
 const s=String(message||'').replace(/^Python:\s*/, '');
 if(/out of memory|bad_alloc|cannot allocate|not enough memory|MemoryError|WinError 1455/i.test(s))return 'Недостаточно памяти. Закройте лишние программы или выберите более лёгкую модель.';
 if(/No space left|disk full|WinError 112|ENOSPC/i.test(s))return 'Недостаточно места на диске для модели.';
 if(/ModuleNotFoundError|ImportError|DLL load failed/i.test(s))return 'Не удалось загрузить компоненты распознавания. Проверьте установку MathFlow.';
 if(/timeout|timed out|не ответил вовремя/i.test(s))return 'Операция заняла слишком много времени. Повторите попытку.';
 if(/connection|network|https? error|SSL|huggingface|download|скачив/i.test(s))return 'Не удалось получить файлы модели. Проверьте интернет и повторите попытку.';
 if(/Python завершился/i.test(s))return 'Процесс распознавания остановился. Повторите попытку; если сбой повторяется, выберите более лёгкую модель.';
 if(/не найден Python/i.test(s))return 'Не найден Python в составе MathFlow. Проверьте установку.';
 if(/^[\s\p{P}\p{N}\p{Script=Cyrillic}]+$/u.test(s)&&s.trim())return s;
 return 'Не удалось выполнить операцию. Повторите попытку. Подробности сохранены в журнале.';
}
