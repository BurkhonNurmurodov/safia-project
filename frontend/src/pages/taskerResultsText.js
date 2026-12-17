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
  rTitle: "Obxod raundlari", rHint: "Tasker ro'yxatidagi har bir kartochka kuniga kamida bir marta tekshirilishi kerak (4-vazifa)",
  rFull: "To'liq: {n} / {m} kun", rDone: "To'liq", rPart: "Qisman", rMiss: "O'tkazilmagan", rOpen: "Davom etmoqda",
  rRound: "{r}-raund", rWhole: "raund o'tkazilmagan", rNothing: "Hech qanday tekshiruv yo'q",
  rMissed: "O'tkazib yuborilgan raundlar", rAllDone: "Barcha raundlar o'tkazilgan", rMore: "Yana {n} kun", rLess: "Kamroq",
  rTip: "Obxod", rNone: "Taskerda bu bo'limga KRU kartochkasi biriktirilmagan",
  rOld: "Raundlar keyingi o'qishda ko'rinadi", rFail: "Tasker kartochkalar ro'yxati javob bermadi",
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
  rTitle: "Обход раундлари", rHint: "Tasker рўйхатидаги ҳар бир карточка кунига камида бир марта текширилиши керак (4-вазифа)",
  rFull: "Тўлиқ: {n} / {m} кун", rDone: "Тўлиқ", rPart: "Қисман", rMiss: "Ўтказилмаган", rOpen: "Давом этмоқда",
  rRound: "{r}-раунд", rWhole: "раунд ўтказилмаган", rNothing: "Ҳеч қандай текширув йўқ",
  rMissed: "Ўтказиб юборилган раундлар", rAllDone: "Барча раундлар ўтказилган", rMore: "Яна {n} кун", rLess: "Камроқ",
  rTip: "Обход", rNone: "Taskerда бу бўлимга КРУ карточкаси бириктирилмаган",
  rOld: "Раундлар кейинги ўқишда кўринади", rFail: "Tasker карточкалар рўйхати жавоб бермади",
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
  rTitle: "Раунды обхода", rHint: "Каждая карточка из списка Tasker должна быть проверена хотя бы раз в день (задача 4)",
  rFull: "Полных: {n} / {m} дн.", rDone: "Полный", rPart: "Частично", rMiss: "Пропущен", rOpen: "Идёт",
  rRound: "{r}-й раунд", rWhole: "раунд пропущен", rNothing: "Ни одной проверки",
  rMissed: "Пропущенные раунды", rAllDone: "Все раунды проведены", rMore: "Ещё {n} дн.", rLess: "Свернуть",
  rTip: "Обход", rNone: "В Tasker за отделом не закреплено карточек КРУ",
  rOld: "Раунды появятся при следующем чтении", rFail: "Список карточек Tasker не ответил",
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
  rTitle: "Inspection rounds", rHint: "Every card on Tasker's list needs at least one inspection a day (task 4)",
  rFull: "Complete: {n} / {m} days", rDone: "Complete", rPart: "Partial", rMiss: "Missed", rOpen: "In progress",
  rRound: "Round {r}", rWhole: "round missed", rNothing: "No inspection at all",
  rMissed: "Missed rounds", rAllDone: "Every round was done", rMore: "{n} more days", rLess: "Show less",
  rTip: "Rounds", rNone: "Tasker assigns no KRU card to this department",
  rOld: "The rounds appear on the next read", rFail: "Tasker's card list did not answer",
  retry: "Retry",
};

export const TXT = { uz, uz_cyrl, ru, en };
