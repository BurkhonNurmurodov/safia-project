// «Tibbiy ko'rik» (/med-check) — the words in the four platform languages,
// beside the page (the «Attestatsiya» pattern). `fill(s, {n: 3})` puts the
// values in; `day(iso, T)` prints «Sh, 12 dek».
import { useLang } from "../context/LangContext";

export const fill = (s, vars = {}) =>
  String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const uz = {
  title: "Tibbiy ko'rik",
  wd: ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"],
  wdLong: ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"],
  mon: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
  fresh: "Verifix {at}",
  search: "Xodim ismi…", how: "Qanday hisoblanadi?",
  grpWhere: "Kim va qayerda",
  fShift: "Smena", shiftN: "{n}-smena", fUnit: "Brigadir", fCell: "Yacheyka", all: "Hammasi",
  fWhere: "Joyi", inCells: "Yacheykalarda", noCell: "Yacheykasiz",
  tNone: "Yaroqli ko'rik yo'q", tNoneSub: "Muddati o'tgan yoki sana yo'q — ishga kira olmaydi",
  tLate: "Kechikdi", tLateSub: "Natija ko'rik tugagach chiqadi",
  tSoon: "{n} kun ichida borishi kerak", tSoonNext: "Eng yaqin muddat — {when}", tSoonNone: "Hech kim",
  today: "bugun", tomorrow: "ertaga",
  people: "xodim", tileAria: "{label}: {n} xodim — jadvalni shu xodimlarga toraytirish",
  calm: "Hozircha hech kimni yuborish shart emas",
  calmNext: "Eng yaqin muddat — {name}: borish muddati {date} ({n} kun qoldi).",
  calmNone: "Hech kimning ko'rik muddati yaqin emas.",
  listTitle: "Xodimlar", count: "{n} xodim",
  col: { person: "Xodim", cell: "Yacheyka", go: "Borish muddati", state: "Holat", exp: "Ko'rik tugaydi" },
  st: {
    expired: "Muddati o'tgan", none: "Verifix'da sana yo'q", noneShort: "Sana yo'q",
    late: "{n} kun kechikdi", last: "Bugun — oxirgi kun", left: "{n} kun qoldi",
    waiting: "Natija kutilmoqda · {date} bordi", noresult: "Natija kelmadi · {date} bordi",
    waitingShort: "Natija kutilmoqda", noresultShort: "Natija kelmadi",
  },
  ended: "tugagan", expLeft: "{n} kun qoldi",
  mGo: "Borish: {go} · Tugaydi: {exp}", mEnded: "Ko'rik tugagan: {exp}",
  mNone: "Verifix'da ko'rik sanasi kiritilmagan",
  mWait: "Bordi: {visit} · natija muddati {by}", mNoResult: "Bordi: {visit} · natija {n} kunda kelmadi",
  rowMenu: "Amallar: {name}",
  mark: "Klinikaga bordi", reMark: "Borgan kunni o'zgartirish", unmark: "Belgini olib tashlash",
  markTitle: "Klinikaga bordi", visitDay: "Klinikaga borgan kuni",
  markHint: "Natija {n} kun ichida Verifix'ga tushadi. Shu vaqtgacha qator kulrang «Natija kutilmoqda» bo'lib turadi.",
  markBy: "Belgilagan: {name}",
  cancel: "Bekor qilish", save: "Saqlash",
  unmarkTitle: "Belgini olib tashlash?",
  unmarkMsg: "{name} qatori yana ko'rik muddatiga qarab bo'yaladi.",
  unmarkOk: "Olib tashlash",
  marked: "Belgi qo'yildi", unmarked: "Belgi olib tashlandi",
  err: {
    future: "Kelajakdagi kun tanlab bo'lmaydi",
    too_old: "60 kundan eski kunni tanlab bo'lmaydi",
    not_yours: "Bu xodimni faqat uning lideri, brigadiri yoki administrator belgilaydi",
    not_found: "Xodim topilmadi — sahifani yangilang",
    other: "Saqlab bo'lmadi",
  },
  noMatch: "Bu filtr bo'yicha xodim yo'q.", clearAll: "Filtrlarni tozalash",
  nobody: "Sizning hududingizda xodim yo'q",
  nobodyMsg: "Sahifa sizga biriktirilgan yacheykalarning xodimlarini ko'rsatadi.",
  notReady: "Ko'rik sanalari o'qilmoqda",
  notReadyMsg: "Verifix har 10 daqiqada o'qiladi — sanalar bir necha daqiqada chiqadi.",
  loadFail: "Yuklab bo'lmadi", retry: "Qayta urinish", close: "Yopish",
  howTitle: "Qanday hisoblanadi?",
  howLead: "Natija 14 kun ichida chiqadi, shuning uchun xodim ko'rik tugashidan 13 kun oldin borishi kerak. Bu kun yakshanba yoki bayram bo'lsa — undan oldingi ish kuni.",
  howExample: "Misol",
  howSteps: [
    ["7 dek", "Sariq: borishga 5 kun qoldi", "warn"],
    ["12 dek", "Borishning oxirgi kuni (13-si yakshanba)", "brand"],
    ["", "natija 14 kun ichida chiqadi", "gap"],
    ["26 dek", "Ko'rik tugaydi", "bad"],
    ["27 dek", "Yangi natija bilan ishga kiradi", "ok"],
  ],
  howRows: [
    ["Qizil", "Borishning oxirgi kuni o'tgan, ko'rik muddati o'tgan yoki Verifix'da sana yo'q."],
    ["Sariq", "Borishning oxirgi kunigacha 5 kun yoki kamroq qoldi."],
    ["Klinikaga bordi", "⋮ → «Klinikaga bordi»: natija Verifix'ga tushguncha qator kulrang «Natija kutilmoqda» bo'lib turadi. 14 kun ichida natija kelmasa — yana qizil. Verifix'da yangi sana paydo bo'lsa, belgi o'zi yo'qoladi."],
    ["Sanalar", "Ko'rikning keyingi sanasi Verifix'dan har 10 daqiqada o'qiladi. «Ko'rik tugaydi» — shu sanadan oldingi kun. Bayramlar: 1 yanvar, 8 mart, 21 mart, 9 may, 1 sentabr, 1 oktabr, 8 dekabr, Ramazon va Qurbon hayitlari."],
  ],
};

const uz_cyrl = {
  title: "Тиббий кўрик",
  wd: ["Як", "Ду", "Се", "Чо", "Па", "Жу", "Ша"],
  wdLong: ["Якшанба", "Душанба", "Сешанба", "Чоршанба", "Пайшанба", "Жума", "Шанба"],
  mon: ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  fresh: "Verifix {at}",
  search: "Ходим исми…", how: "Қандай ҳисобланади?",
  grpWhere: "Ким ва қаерда",
  fShift: "Смена", shiftN: "{n}-смена", fUnit: "Бригадир", fCell: "Ячейка", all: "Ҳаммаси",
  fWhere: "Жойи", inCells: "Ячейкаларда", noCell: "Ячейкасиз",
  tNone: "Яроқли кўрик йўқ", tNoneSub: "Муддати ўтган ёки сана йўқ — ишга кира олмайди",
  tLate: "Кечикди", tLateSub: "Натижа кўрик тугагач чиқади",
  tSoon: "{n} кун ичида бориши керак", tSoonNext: "Энг яқин муддат — {when}", tSoonNone: "Ҳеч ким",
  today: "бугун", tomorrow: "эртага",
  people: "ходим", tileAria: "{label}: {n} ходим — жадвални шу ходимларга торайтириш",
  calm: "Ҳозирча ҳеч кимни юбориш шарт эмас",
  calmNext: "Энг яқин муддат — {name}: бориш муддати {date} ({n} кун қолди).",
  calmNone: "Ҳеч кимнинг кўрик муддати яқин эмас.",
  listTitle: "Ходимлар", count: "{n} ходим",
  col: { person: "Ходим", cell: "Ячейка", go: "Бориш муддати", state: "Ҳолат", exp: "Кўрик тугайди" },
  st: {
    expired: "Муддати ўтган", none: "Verifix'да сана йўқ", noneShort: "Сана йўқ",
    late: "{n} кун кечикди", last: "Бугун — охирги кун", left: "{n} кун қолди",
    waiting: "Натижа кутилмоқда · {date} борди", noresult: "Натижа келмади · {date} борди",
    waitingShort: "Натижа кутилмоқда", noresultShort: "Натижа келмади",
  },
  ended: "тугаган", expLeft: "{n} кун қолди",
  mGo: "Бориш: {go} · Тугайди: {exp}", mEnded: "Кўрик тугаган: {exp}",
  mNone: "Verifix'да кўрик санаси киритилмаган",
  mWait: "Борди: {visit} · натижа муддати {by}", mNoResult: "Борди: {visit} · натижа {n} кунда келмади",
  rowMenu: "Амаллар: {name}",
  mark: "Клиникага борди", reMark: "Борган кунни ўзгартириш", unmark: "Белгини олиб ташлаш",
  markTitle: "Клиникага борди", visitDay: "Клиникага борган куни",
  markHint: "Натижа {n} кун ичида Verifix'га тушади. Шу вақтгача қатор кулранг «Натижа кутилмоқда» бўлиб туради.",
  markBy: "Белгилаган: {name}",
  cancel: "Бекор қилиш", save: "Сақлаш",
  unmarkTitle: "Белгини олиб ташлаш?",
  unmarkMsg: "{name} қатори яна кўрик муддатига қараб бўялади.",
  unmarkOk: "Олиб ташлаш",
  marked: "Белги қўйилди", unmarked: "Белги олиб ташланди",
  err: {
    future: "Келажакдаги кун танлаб бўлмайди",
    too_old: "60 кундан эски кунни танлаб бўлмайди",
    not_yours: "Бу ходимни фақат унинг лидери, бригадири ёки администратор белгилайди",
    not_found: "Ходим топилмади — саҳифани янгиланг",
    other: "Сақлаб бўлмади",
  },
  noMatch: "Бу фильтр бўйича ходим йўқ.", clearAll: "Фильтрларни тозалаш",
  nobody: "Сизнинг ҳудудингизда ходим йўқ",
  nobodyMsg: "Саҳифа сизга бириктирилган ячейкаларнинг ходимларини кўрсатади.",
  notReady: "Кўрик саналари ўқилмоқда",
  notReadyMsg: "Verifix ҳар 10 дақиқада ўқилади — саналар бир неча дақиқада чиқади.",
  loadFail: "Юклаб бўлмади", retry: "Қайта уриниш", close: "Ёпиш",
  howTitle: "Қандай ҳисобланади?",
  howLead: "Натижа 14 кун ичида чиқади, шунинг учун ходим кўрик тугашидан 13 кун олдин бориши керак. Бу кун якшанба ёки байрам бўлса — ундан олдинги иш куни.",
  howExample: "Мисол",
  howSteps: [
    ["7 дек", "Сариқ: боришга 5 кун қолди", "warn"],
    ["12 дек", "Боришнинг охирги куни (13-си якшанба)", "brand"],
    ["", "натижа 14 кун ичида чиқади", "gap"],
    ["26 дек", "Кўрик тугайди", "bad"],
    ["27 дек", "Янги натижа билан ишга киради", "ok"],
  ],
  howRows: [
    ["Қизил", "Боришнинг охирги куни ўтган, кўрик муддати ўтган ёки Verifix'да сана йўқ."],
    ["Сариқ", "Боришнинг охирги кунигача 5 кун ёки камроқ қолди."],
    ["Клиникага борди", "⋮ → «Клиникага борди»: натижа Verifix'га тушгунча қатор кулранг «Натижа кутилмоқда» бўлиб туради. 14 кун ичида натижа келмаса — яна қизил. Verifix'да янги сана пайдо бўлса, белги ўзи йўқолади."],
    ["Саналар", "Кўрикнинг кейинги санаси Verifix'дан ҳар 10 дақиқада ўқилади. «Кўрик тугайди» — шу санадан олдинги кун. Байрамлар: 1 январь, 8 март, 21 март, 9 май, 1 сентябрь, 1 октябрь, 8 декабрь, Рамазон ва Қурбон ҳайитлари."],
  ],
};

const ru = {
  title: "Медосмотр",
  wd: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"],
  wdLong: ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"],
  mon: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  fresh: "Verifix {at}",
  search: "Имя сотрудника…", how: "Как считается?",
  grpWhere: "Кто и где",
  fShift: "Смена", shiftN: "{n}-я смена", fUnit: "Бригадир", fCell: "Ячейка", all: "Все",
  fWhere: "Где", inCells: "В ячейках", noCell: "Без ячейки",
  tNone: "Нет действующего осмотра", tNoneSub: "Срок истёк или даты нет — к работе не допускается",
  tLate: "Опаздывают", tLateSub: "Результат придёт после окончания осмотра",
  tSoon: "Пройти в ближайшие {n} дней", tSoonNext: "Ближайший срок — {when}", tSoonNone: "Никого",
  today: "сегодня", tomorrow: "завтра",
  people: "чел.", tileAria: "{label}: {n} чел. — показать в таблице только их",
  calm: "Пока никого не нужно отправлять",
  calmNext: "Ближайший срок — {name}, пройти до {date} ({n} дн.).",
  calmNone: "Ни у кого срок осмотра не близок.",
  listTitle: "Сотрудники", count: "{n} чел.",
  col: { person: "Сотрудник", cell: "Ячейка", go: "Пройти до", state: "Статус", exp: "Осмотр до" },
  st: {
    expired: "Срок истёк", none: "В Verifix нет даты", noneShort: "Нет даты",
    late: "Опоздание {n} дн.", last: "Сегодня — последний день", left: "Осталось {n} дн.",
    waiting: "Ждём результат · был {date}", noresult: "Результата нет · был {date}",
    waitingShort: "Ждём результат", noresultShort: "Результата нет",
  },
  ended: "истёк", expLeft: "осталось {n} дн.",
  mGo: "Пройти до: {go} · Осмотр до: {exp}", mEnded: "Осмотр истёк: {exp}",
  mNone: "В Verifix не указана дата осмотра",
  mWait: "Был: {visit} · Результат до {by}", mNoResult: "Был: {visit} · за {n} дн. результата нет",
  rowMenu: "Действия: {name}",
  mark: "Был в клинике", reMark: "Изменить день визита", unmark: "Снять отметку",
  markTitle: "Был в клинике", visitDay: "День визита в клинику",
  markHint: "Результат появится в Verifix в течение {n} дней. До этого строка серая — «Ждём результат».",
  markBy: "Отметил(а): {name}",
  cancel: "Отмена", save: "Сохранить",
  unmarkTitle: "Снять отметку?",
  unmarkMsg: "Строка «{name}» снова окрасится по сроку осмотра.",
  unmarkOk: "Снять",
  marked: "Отметка поставлена", unmarked: "Отметка снята",
  err: {
    future: "Нельзя выбрать день в будущем",
    too_old: "Нельзя выбрать день старше 60 дней",
    not_yours: "Отметить сотрудника может только его лидер, бригадир или администратор",
    not_found: "Сотрудник не найден — обновите страницу",
    other: "Не удалось сохранить",
  },
  noMatch: "По этому фильтру сотрудников нет.", clearAll: "Сбросить фильтры",
  nobody: "В вашей зоне нет сотрудников",
  nobodyMsg: "Страница показывает сотрудников закреплённых за вами ячеек.",
  notReady: "Даты осмотров загружаются",
  notReadyMsg: "Verifix читается каждые 10 минут — даты появятся через несколько минут.",
  loadFail: "Не удалось загрузить", retry: "Повторить", close: "Закрыть",
  howTitle: "Как считается?",
  howLead: "Результат приходит в течение 14 дней, поэтому сотрудник должен пройти осмотр за 13 дней до его окончания. Если этот день — воскресенье или праздник, то в предыдущий рабочий день.",
  howExample: "Пример",
  howSteps: [
    ["7 дек", "Жёлтый: до визита 5 дней", "warn"],
    ["12 дек", "Последний день визита (13-е — воскресенье)", "brand"],
    ["", "результат приходит в течение 14 дней", "gap"],
    ["26 дек", "Осмотр истекает", "bad"],
    ["27 дек", "Выходит на работу с новым результатом", "ok"],
  ],
  howRows: [
    ["Красный", "Последний день визита прошёл, осмотр истёк или в Verifix нет даты."],
    ["Жёлтый", "До последнего дня визита 5 дней или меньше."],
    ["Был в клинике", "⋮ → «Был в клинике»: пока результат не появится в Verifix, строка серая — «Ждём результат». Если за 14 дней результата нет — снова красная. Когда в Verifix появляется новая дата, отметка снимается сама."],
    ["Даты", "Дата следующего осмотра читается из Verifix каждые 10 минут. «Осмотр до» — день перед ней. Праздники: 1 января, 8 марта, 21 марта, 9 мая, 1 сентября, 1 октября, 8 декабря, Рамазан и Курбан хайит."],
  ],
};

const en = {
  title: "Medical check",
  wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  wdLong: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  mon: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fresh: "Verifix {at}",
  search: "Worker's name…", how: "How is it counted?",
  grpWhere: "Who and where",
  fShift: "Shift", shiftN: "Shift {n}", fUnit: "Brigadir", fCell: "Cell", all: "All",
  fWhere: "Where", inCells: "In cells", noCell: "No cell",
  tNone: "No valid check", tNoneSub: "Expired or no date — may not work",
  tLate: "Late", tLateSub: "The result comes after the check ends",
  tSoon: "Must go within {n} days", tSoonNext: "Nearest — {when}", tSoonNone: "Nobody",
  today: "today", tomorrow: "tomorrow",
  people: "people", tileAria: "{label}: {n} people — show only them in the table",
  calm: "Nobody needs to go yet",
  calmNext: "Nearest — {name}, must go by {date} ({n} days).",
  calmNone: "Nobody's check ends soon.",
  listTitle: "Workers", count: "{n} people",
  col: { person: "Worker", cell: "Cell", go: "Go by", state: "Status", exp: "Check ends" },
  st: {
    expired: "Expired", none: "No date in Verifix", noneShort: "No date",
    late: "{n} days late", last: "Today is the last day", left: "{n} days left",
    waiting: "Awaiting result · went {date}", noresult: "No result · went {date}",
    waitingShort: "Awaiting result", noresultShort: "No result",
  },
  ended: "ended", expLeft: "{n} days left",
  mGo: "Go by: {go} · Ends: {exp}", mEnded: "Check ended: {exp}",
  mNone: "No check date in Verifix",
  mWait: "Went: {visit} · Result by {by}", mNoResult: "Went: {visit} · no result in {n} days",
  rowMenu: "Actions: {name}",
  mark: "Went to the clinic", reMark: "Change the visit day", unmark: "Remove the mark",
  markTitle: "Went to the clinic", visitDay: "Day of the clinic visit",
  markHint: "The result reaches Verifix within {n} days. Until then the row stays grey — «Awaiting result».",
  markBy: "Marked by: {name}",
  cancel: "Cancel", save: "Save",
  unmarkTitle: "Remove the mark?",
  unmarkMsg: "{name}'s row is coloured by the check's dates again.",
  unmarkOk: "Remove",
  marked: "Marked", unmarked: "Mark removed",
  err: {
    future: "A day in the future cannot be picked",
    too_old: "A day older than 60 days cannot be picked",
    not_yours: "Only the worker's leader, brigadir or an administrator can mark them",
    not_found: "Worker not found — reload the page",
    other: "Could not save",
  },
  noMatch: "No worker matches this filter.", clearAll: "Clear filters",
  nobody: "No workers in your scope",
  nobodyMsg: "The page shows the workers of the cells assigned to you.",
  notReady: "Reading the check dates",
  notReadyMsg: "Verifix is read every 10 minutes — the dates appear in a few minutes.",
  loadFail: "Could not load", retry: "Try again", close: "Close",
  howTitle: "How is it counted?",
  howLead: "The result comes within 14 days, so a worker must go 13 days before the check ends. If that day is a Sunday or a public holiday — the working day before it.",
  howExample: "Example",
  howSteps: [
    ["7 Dec", "Yellow: 5 days left to go", "warn"],
    ["12 Dec", "Last day to go (the 13th is a Sunday)", "brand"],
    ["", "the result comes within 14 days", "gap"],
    ["26 Dec", "The check ends", "bad"],
    ["27 Dec", "Works on with the new result", "ok"],
  ],
  howRows: [
    ["Red", "The last day to go has passed, the check has expired, or Verifix has no date."],
    ["Yellow", "5 days or fewer left until the last day to go."],
    ["Went to the clinic", "⋮ → «Went to the clinic»: until the result reaches Verifix the row stays grey — «Awaiting result». No result within 14 days — red again. Once Verifix shows a new date, the mark goes by itself."],
    ["Dates", "The next check date is read from Verifix every 10 minutes. «Check ends» is the day before it. Holidays: 1 Jan, 8 Mar, 21 Mar, 9 May, 1 Sep, 1 Oct, 8 Dec, both Eids."],
  ],
};

const TEXT = { uz, uz_cyrl, ru, en };

export function useMedCheckT() {
  const { lang } = useLang();
  return TEXT[lang] || uz;
}

const at = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** «Sh, 12 dek» — a calendar day with its weekday. */
export function day(iso, T) {
  if (!iso) return "—";
  const d = at(iso);
  return `${T.wd[d.getUTCDay()]}, ${d.getUTCDate()} ${T.mon[d.getUTCMonth()]}`;
}

/** «12 dek» — a calendar day alone. */
export function dayShort(iso, T) {
  if (!iso) return "—";
  const d = at(iso);
  return `${d.getUTCDate()} ${T.mon[d.getUTCMonth()]}`;
}

/** «Dushanba, 21 dek» — the page's today. */
export function dayLong(iso, T) {
  if (!iso) return "";
  const d = at(iso);
  return `${T.wdLong[d.getUTCDay()]}, ${d.getUTCDate()} ${T.mon[d.getUTCMonth()]}`;
}
