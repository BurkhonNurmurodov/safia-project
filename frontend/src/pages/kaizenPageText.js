// «Kaizen loyihalari» (/kaizen) — the words in the four platform languages,
// beside the page. Phases, verdicts and roles are worded as the Kaizen app
// words them (its lang/*.json), so one project reads the same on both.
import { useLang } from "../context/LangContext";

export const fill = (s, vars = {}) => String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const uz = {
  title: "Kaizen loyihalari", search: "Loyiha yoki rahbar…", all: "Hammasi",
  refresh: "Yangilash", refreshed: "Yangilandi", fresh: "Yangilangan: {at}", stale: "{at} dan beri yangilanmadi",
  view: { active: "Jarayonda", done: "Yakunlangan", stopped: "To'xtatilgan" },
  phase: ["Rejalashtirish", "Sinov", "Standartlashtirish", "Tirajlash", "Mustahkamlash", "Yakunlash"],
  retailPhase: ["Tayyorlov", "Test", "Joriy etish", "Yakuniy"],
  health: { overdue: "Muddati o'tgan", "needs attention": "Diqqat talab qiladi", "in work": "Ishda", ready: "O'tishga tayyor", "not started": "Boshlanmagan" },
  status: { "on hold": "Pauzada", cancelled: "Bekor qilingan", "no longer relevant": "Dolzarb emas" },
  outcome: { full: "Hammasi qabul qilingan", debt: "Artefaktlari chala yopilgan", none: "Artefakt talab qilinmagan" },
  type: { kaizen: "Kaizen", "seasonal-production": "Ishlab chiqarish", retail: "Chakana savdo" },
  reason: { late: "{n} kun kechikdi", earlier_phase: "Oldingi bosqich chala", rework: "Qayta ishlashga qaytarilgan", behind_plan: "Rejadan {n} kun orqada" },
  f: { type: "Loyiha turi", iteration: "Iteratsiya", shift: "Smena", leader: "Rahbar", tracker: "Kuzatuvchi", owed: "Yetishmayotgan artefakt" },
  shiftN: "{n}-smena", iterationN: "{type} · {n}-iteratsiya",
  col: { project: "Loyiha", type: "Turi", leader: "Rahbar", phases: "Bosqich", state: "Holat", phaseDue: "Bosqich tugashi", deadline: "Muddat", closed: "Yopilgan", stopped: "To'xtatilgan" },
  roadTitle: "Loyihalar qaysi bosqichda", listTitle: "Loyihalar",
  owedTitle: "Qaysi artefaktlar yetishmayapti", leadersTitle: "Muammoli loyihalar kimda",
  projects: "{n} loyiha", ofProjects: "{n} loyihadan", missing: "{n} ta artefakt qabul qilinmagan",
  people: { responsible: "Rahbar", co_leader: "Ikkinchi rahbar", orderer: "Buyurtmachi", shift_manager: "Smena menejeri", supervisor: "Brigadir", trackers: "Kuzatuvchi", members: "Ishtirokchilar" },
  dates: { started: "Boshlangan", last: "Oxirgi faoliyat" },
  tasks: "Vazifalar", task: { done: "Bajarildi", doing: "Jarayonda", todo: "Boshlanmagan", late: "Kechikkan" },
  review: "{n} tekshiruvda", rework: "{n} qaytarilgan",
  open: "Kaizen ilovasida ochish", close: "Yopish",
  noMatch: "Mos loyiha topilmadi", clear: "Filtrlarni tozalash", none: "Loyiha yo'q",
  noRead: "Kaizen ilovasi hali ulanmagan", noReadAsk: "Kalitni administrator kiritadi", noReadAction: "Kalitni kiritish",
  loadFail: "Yuklab bo'lmadi", retry: "Qayta urinish", readFail: "safia-kaizen.uz dan o'qib bo'lmadi",
};

const uz_cyrl = {
  title: "Kaizen лойиҳалари", search: "Лойиҳа ёки раҳбар…", all: "Ҳаммаси",
  refresh: "Янгилаш", refreshed: "Янгиланди", fresh: "Янгиланган: {at}", stale: "{at} дан бери янгиланмади",
  view: { active: "Жараёнда", done: "Якунланган", stopped: "Тўхтатилган" },
  phase: ["Режалаштириш", "Синов", "Стандартлаштириш", "Тиражлаш", "Мустаҳкамлаш", "Якунлаш"],
  retailPhase: ["Тайёрлов", "Тест", "Жорий этиш", "Якуний"],
  health: { overdue: "Муддати ўтган", "needs attention": "Диққат талаб қилади", "in work": "Ишда", ready: "Ўтишга тайёр", "not started": "Бошланмаган" },
  status: { "on hold": "Паузада", cancelled: "Бекор қилинган", "no longer relevant": "Долзарб эмас" },
  outcome: { full: "Ҳаммаси қабул қилинган", debt: "Артефактлари чала ёпилган", none: "Артефакт талаб қилинмаган" },
  type: { kaizen: "Кайзен", "seasonal-production": "Ишлаб чиқариш", retail: "Чакана савдо" },
  reason: { late: "{n} кун кечикди", earlier_phase: "Олдинги босқич чала", rework: "Қайта ишлашга қайтарилган", behind_plan: "Режадан {n} кун орқада" },
  f: { type: "Лойиҳа тури", iteration: "Итерация", shift: "Смена", leader: "Раҳбар", tracker: "Кузатувчи", owed: "Етишмаётган артефакт" },
  shiftN: "{n}-смена", iterationN: "{type} · {n}-итерация",
  col: { project: "Лойиҳа", type: "Тури", leader: "Раҳбар", phases: "Босқич", state: "Ҳолат", phaseDue: "Босқич тугаши", deadline: "Муддат", closed: "Ёпилган", stopped: "Тўхтатилган" },
  roadTitle: "Лойиҳалар қайси босқичда", listTitle: "Лойиҳалар",
  owedTitle: "Қайси артефактлар етишмаяпти", leadersTitle: "Муаммоли лойиҳалар кимда",
  projects: "{n} лойиҳа", ofProjects: "{n} лойиҳадан", missing: "{n} та артефакт қабул қилинмаган",
  people: { responsible: "Раҳбар", co_leader: "Иккинчи раҳбар", orderer: "Буюртмачи", shift_manager: "Смена менежери", supervisor: "Бригадир", trackers: "Кузатувчи", members: "Иштирокчилар" },
  dates: { started: "Бошланган", last: "Охирги фаолият" },
  tasks: "Вазифалар", task: { done: "Бажарилди", doing: "Жараёнда", todo: "Бошланмаган", late: "Кечиккан" },
  review: "{n} текширувда", rework: "{n} қайтарилган",
  open: "Kaizen иловасида очиш", close: "Ёпиш",
  noMatch: "Мос лойиҳа топилмади", clear: "Фильтрларни тозалаш", none: "Лойиҳа йўқ",
  noRead: "Kaizen иловаси ҳали уланмаган", noReadAsk: "Калитни администратор киритади", noReadAction: "Калитни киритиш",
  loadFail: "Юклаб бўлмади", retry: "Қайта уриниш", readFail: "safia-kaizen.uz дан ўқиб бўлмади",
};

const ru = {
  title: "Кайзен-проекты", search: "Проект или руководитель…", all: "Все",
  refresh: "Обновить", refreshed: "Обновлено", fresh: "Обновлено: {at}", stale: "Не обновлялось с {at}",
  view: { active: "В работе", done: "Завершённые", stopped: "Остановленные" },
  phase: ["Планирование", "Тестирование", "Стандартизация", "Тиражирование", "Закрепление", "Закрытие"],
  retailPhase: ["Подготовка", "Тест", "Внедрение", "Завершение"],
  health: { overdue: "Просрочено", "needs attention": "Требует внимания", "in work": "В работе", ready: "Готов к переходу", "not started": "Не начато" },
  status: { "on hold": "На паузе", cancelled: "Отменён", "no longer relevant": "Неактуален" },
  outcome: { full: "Всё принято", debt: "Закрыт с непринятыми артефактами", none: "Артефакты не требуются" },
  type: { kaizen: "Кайзен", "seasonal-production": "Производство", retail: "Розница" },
  reason: { late: "Просрочено на {n} дн.", earlier_phase: "Прошлый этап не закрыт", rework: "Возвращён на доработку", behind_plan: "Отстаёт от плана на {n} дн." },
  f: { type: "Вид проекта", iteration: "Итерация", shift: "Смена", leader: "Руководитель", tracker: "Трекер", owed: "Недостающий артефакт" },
  shiftN: "Смена {n}", iterationN: "{type} · итерация {n}",
  col: { project: "Проект", type: "Вид", leader: "Руководитель", phases: "Этап", state: "Состояние", phaseDue: "Конец этапа", deadline: "Срок", closed: "Закрыт", stopped: "Остановлен" },
  roadTitle: "На каком этапе проекты", listTitle: "Проекты",
  owedTitle: "Каких артефактов не хватает", leadersTitle: "У кого проблемные проекты",
  projects: "проектов: {n}", ofProjects: "из {n}", missing: "Не принято артефактов: {n}",
  people: { responsible: "Руководитель", co_leader: "Второй руководитель", orderer: "Заказчик", shift_manager: "Сменный менеджер", supervisor: "Бригадир", trackers: "Трекер", members: "Участники" },
  dates: { started: "Начат", last: "Последняя активность" },
  tasks: "Задачи", task: { done: "Выполнено", doing: "В работе", todo: "Не начато", late: "Просрочено" },
  review: "{n} на проверке", rework: "{n} на доработке",
  open: "Открыть в приложении Kaizen", close: "Закрыть",
  noMatch: "Подходящих проектов нет", clear: "Сбросить фильтры", none: "Проектов нет",
  noRead: "Приложение Kaizen ещё не подключено", noReadAsk: "Ключ вводит администратор", noReadAction: "Ввести ключ",
  loadFail: "Не удалось загрузить", retry: "Повторить", readFail: "Не удалось прочитать safia-kaizen.uz",
};

const en = {
  title: "Kaizen projects", search: "Project or leader…", all: "All",
  refresh: "Refresh", refreshed: "Refreshed", fresh: "Updated: {at}", stale: "Not updated since {at}",
  view: { active: "In progress", done: "Completed", stopped: "Stopped" },
  phase: ["Planning", "Testing", "Standardisation", "Rollout", "Consolidation", "Closing"],
  retailPhase: ["Preparation", "Test", "Implementation", "Final"],
  health: { overdue: "Overdue", "needs attention": "Needs attention", "in work": "In work", ready: "Ready to move on", "not started": "Not started" },
  status: { "on hold": "On hold", cancelled: "Cancelled", "no longer relevant": "No longer relevant" },
  outcome: { full: "Everything accepted", debt: "Closed with artifacts missing", none: "No artifacts required" },
  type: { kaizen: "Kaizen", "seasonal-production": "Production", retail: "Retail" },
  reason: { late: "{n} days late", earlier_phase: "Earlier phase unfinished", rework: "Sent back for rework", behind_plan: "{n} days behind the plan" },
  f: { type: "Project kind", iteration: "Iteration", shift: "Shift", leader: "Leader", tracker: "Tracker", owed: "Missing artifact" },
  shiftN: "Shift {n}", iterationN: "{type} · iteration {n}",
  col: { project: "Project", type: "Kind", leader: "Leader", phases: "Phase", state: "State", phaseDue: "Phase ends", deadline: "Deadline", closed: "Closed", stopped: "Stopped" },
  roadTitle: "Which phase projects are in", listTitle: "Projects",
  owedTitle: "Which artifacts are missing", leadersTitle: "Who has the projects in trouble",
  projects: "{n} projects", ofProjects: "of {n}", missing: "{n} artifacts not accepted",
  people: { responsible: "Leader", co_leader: "Second leader", orderer: "Customer", shift_manager: "Shift manager", supervisor: "Supervisor", trackers: "Tracker", members: "Members" },
  dates: { started: "Started", last: "Last activity" },
  tasks: "Tasks", task: { done: "Done", doing: "In progress", todo: "Not started", late: "Late" },
  review: "{n} in review", rework: "{n} sent back",
  open: "Open in the Kaizen app", close: "Close",
  noMatch: "No matching projects", clear: "Clear filters", none: "No projects",
  noRead: "The Kaizen app is not connected yet", noReadAsk: "An administrator enters the key", noReadAction: "Enter the key",
  loadFail: "Could not load", retry: "Try again", readFail: "Could not read safia-kaizen.uz",
};

const TXT = { uz, uz_cyrl, ru, en };

export function useKaizenText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
