// «Tasker natijalari» (/tasker-results) — the page's words in the four
// platform languages, beside the page (the defects page's pattern).
import { fill } from "./turnoverText";

export { fill };

const uz = {
  title: "Tasker natijalari",
  fShift: "Smena", shiftN: "{n}-smena", allShifts: "Barcha smenalar",
  fBrig: "Brigadir",
  fDept: "Bo'lim", narrowedBy: "«{x}» bo'yicha · {n}", widen: "Filtrni tozalash",
  avg: "Oy o'rtachasi", days: "Tekshiruv bo'lgan kunlar", daysLeft: "{n} kun tekshiruvsiz",
  score: "Ball", noScores: "Bu oyda tekshiruv yo'q",
  noDepts: "Bo'limlar yo'q", noneInScope: "Bu filtrlarda bo'lim yo'q",
  loadFail: "Yuklab bo'lmadi", taskerFail: "Tasker javob bermadi", noToken: "Tasker ulanmagan",
  tAvg: "Tasker o'rtachasi", kAvg: "KRU o'rtachasi", gap: "Farq", pp: "f.p.",
  gapUp: "Tasker KRUdan yuqori", gapDown: "KRU Taskerdan yuqori", gapEven: "Teng", kName: "KRU",
  kAudits: "{n} ta audit", kNone: "Bu oyda KRU auditi yo'q",
  kReading: "KRU paneldan o'qilmoqda", kNoLogin: "Audit paneli ulanmagan", kFail: "KRU o'qilmadi",
  retry: "Qayta urinish",
};

const uz_cyrl = {
  title: "Tasker натижалари",
  fShift: "Смена", shiftN: "{n}-смена", allShifts: "Барча сменалар",
  fBrig: "Бригадир",
  fDept: "Бўлим", narrowedBy: "«{x}» бўйича · {n}", widen: "Филтрни тозалаш",
  avg: "Ой ўртачаси", days: "Текширув бўлган кунлар", daysLeft: "{n} кун текширувсиз",
  score: "Балл", noScores: "Бу ойда текширув йўқ",
  noDepts: "Бўлимлар йўқ", noneInScope: "Бу филтрларда бўлим йўқ",
  loadFail: "Юклаб бўлмади", taskerFail: "Tasker жавоб бермади", noToken: "Tasker уланмаган",
  tAvg: "Tasker ўртачаси", kAvg: "КРУ ўртачаси", gap: "Фарқ", pp: "ф.п.",
  gapUp: "Tasker КРУдан юқори", gapDown: "КРУ Taskerдан юқори", gapEven: "Тенг", kName: "КРУ",
  kAudits: "{n} та аудит", kNone: "Бу ойда КРУ аудити йўқ",
  kReading: "КРУ панелдан ўқилмоқда", kNoLogin: "Аудит панели уланмаган", kFail: "КРУ ўқилмади",
  retry: "Қайта уриниш",
};

const ru = {
  title: "Результаты Tasker",
  fShift: "Смена", shiftN: "{n}-смена", allShifts: "Все смены",
  fBrig: "Бригадир",
  fDept: "Отдел", narrowedBy: "по «{x}» · {n}", widen: "Сбросить фильтр",
  avg: "Среднее за месяц", days: "Дни с проверкой", daysLeft: "{n} дн. без проверки",
  score: "Балл", noScores: "В этом месяце проверок нет",
  noDepts: "Отделов нет", noneInScope: "В этих фильтрах отделов нет",
  loadFail: "Не удалось загрузить", taskerFail: "Tasker не ответил", noToken: "Tasker не подключён",
  tAvg: "Среднее Tasker", kAvg: "Среднее КРУ", gap: "Разница", pp: "п.п.",
  gapUp: "Tasker выше КРУ", gapDown: "КРУ выше Tasker", gapEven: "Равны", kName: "КРУ",
  kAudits: "аудитов: {n}", kNone: "В этом месяце аудитов КРУ нет",
  kReading: "КРУ читается с панели", kNoLogin: "Панель аудита не подключена", kFail: "КРУ не прочитан",
  retry: "Повторить",
};

const en = {
  title: "Tasker results",
  fShift: "Shift", shiftN: "Shift {n}", allShifts: "All shifts",
  fBrig: "Brigadir",
  fDept: "Department", narrowedBy: "by «{x}» · {n}", widen: "Clear the filter",
  avg: "Month average", days: "Days inspected", daysLeft: "{n} days without an inspection",
  score: "Score", noScores: "No inspections this month",
  noDepts: "No departments", noneInScope: "No department in these filters",
  loadFail: "Could not load", taskerFail: "Tasker did not answer", noToken: "Tasker is not connected",
  tAvg: "Tasker average", kAvg: "KRU average", gap: "Difference", pp: "pp",
  gapUp: "Tasker above KRU", gapDown: "KRU above Tasker", gapEven: "Equal", kName: "KRU",
  kAudits: "{n} audits", kNone: "No KRU audit this month",
  kReading: "Reading KRU from the panel", kNoLogin: "The audit panel is not connected", kFail: "KRU could not be read",
  retry: "Retry",
};

export const TXT = { uz, uz_cyrl, ru, en };
