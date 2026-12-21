// «Tibbiy ko'rik» as an app — the words of «Bugun», «Klinika rejasi» and
// «Tahlil» in the four platform languages (docs/med-check.md «The app»).
// The page's own words stay in ../medCheckText.js; `fill`, `day`, `dayShort`
// come from there.
import { useLang } from "../../context/LangContext";

const uz = {
  tToday: "Bugun", tPlan: "Klinika rejasi", tWorkers: "Xodimlar", tTrend: "Tahlil",
  liveAt: "Verifix {at}", liveNone: "Bugungi kelish hali o'qilmagan",
  floorTitle: "Hozir ishda, ko'rigi yaroqsiz",

  send: "Liniyadan chiqarib, klinikaga", sendDone: "{name} bugungi klinika ro'yxatiga qo'shildi",
  floorCalm: "Ishdagilarning hammasi ko'rikdan o'tgan",
  floorUnknown: "Bugun kim kelgani hali ma'lum emas",
  floorUnknownSub: "Verifix'dan kelish o'qilgach, shu yerda ko'rinadi",
  nodateIn: "Yana {n} kishi keldi — Verifix'da ko'rik sanasi yo'q", nodateLink: "Ro'yxat",
  tripTitle: "Bugun klinikaga", tripEmpty: "Bugun klinikaga hech kim rejalashtirilmagan",
  tripFloor: "Liniyadan chiqarildi",
  went: "Bordi", wentDone: "Bordi · natija kutilmoqda", wentToast: "Belgilandi: {name} klinikaga bordi",
  unplan: "Rejadan olib tashlash", unplanToast: "Rejadan olib tashlandi",
  nextTitle: "Kelgusi kunlar", nextNone: "hech kim", openPlan: "Klinika rejasi",
  dueLine: "{who} {d} kun ichida borishi kerak, lekin hali rejada yo'q.",
  dueNone: "{d} kun ichida borishi kerak bo'lganlarning hammasining kuni bor",
  people: "kishi",
  queueTitle: "Rejada yo'q", queueEmpty: "Hammasi rejada",
  queueEmptySub: "{until} gacha borishi kerak bo'lganlarning hammasining kuni bor",
  auto: "Avto reja", autoDone: "{n} xodim joylashtirildi", autoLeft: "{n} kishiga bo'sh kun topilmadi",
  autoNone: "Joylashtiradigan xodim yo'q",
  lateBy: "{n} kun kechikdi", missed: "{date} rejada edi",
  pick: "{name} — kunni tanlang", pickHint: "Bo'sh kunlar yorqin. Bekor qilish — Esc",
  excel: "Klinika ro'yxati", excelSent: "Ro'yxat Telegram'ga yuborildi", excelDone: "Ro'yxat yuklab olindi",
  holiday: "Bayram",
  cancel: "Bekor qilish", save: "Saqlash", saved: "Reja saqlandi",

  moveHint: "Boshqa kunga o'tkazish uchun kunni bosing", afterGo: "muddatdan keyin",

  close: "Yopish",
  validTitle: "Ko'rigi yaroqli", nodateNote: "yana {n} kishining sanasi yo'q",
  daysTitle: "Ko'riksiz ishlangan kunlar", daysUnit: "kishi-kun", daysSince: "{since} dan beri hisoblanmoqda",




  tipWeek: "{a} – {b}: {n} kishi",
  rankUnit: "Brigadirlar", rankLeader: "Liderlar", rankCell: "Yacheykalar",
  colValid: "Ko'rigi yaroqli", colDays: "Ko'riksiz kunlar",
  noLeader: "Lidersiz", rankEmpty: "Bu tanlovda xodim yo'q", drill: "Ichiga kirish: {name}",
  inPlan: "{date} rejada",
  heroUnit: "xodim liniyada", heroSub: "Bugun kirganlar: {n} · {c} yacheyka",
  whyExp: "Ko'rigi {date} tugagan", inAt: "kirgan {at}", inNight: "kechagi smenadan",
  floorIsIn: "{name} ishda", tripCount: "{done} / {n} bordi",
  lastToday: "Bugun — borishning oxirgi kuni", lastDay: "Oxirgi kun: {date}",
  calmPhone: "Ishdagilar ko'rikdan o'tgan", calmPhoneSub: "{n} kishi · {live}",
  allWorkers: "Hamma xodimlar ro'yxati", lastShort: "oxirgi kun: {date}",
  pickTip: "Bitta xodimni bosib, kunini o'zingiz tanlashingiz ham mumkin.",
  pickTipOn: "{name} — kalendarda yorqin kunni bosing.",
  draftLine: "kunlarga qo'yildi — tilla halqa bilan. Saqlansa, «Ish grafigi»da ham ko'rinadi.",
  draftWho: "{n} xodim", today: "Bugun",
  waveHead: "Kelgusi 26 hafta: kimning ko'rigi qaysi haftada tugaydi",
  waveAvg: "Har ustun — bir hafta, o'rtacha {n} kishi",
  lateTitle: "Oxirgi kunidan keyin borgan", lateSub: "Borganlarning {p} % i", lateNone: "Bu davrda hech kim borgani belgilanmagan",
  unitPeople: "xodim", daysSub: "Verifix'da kirgan, ko'rigi yaroqsiz", validOf: "{n} dan {v}",
  cellsN: "{n} yacheyka", weekFirst: "shu hafta, kechikkanlar bilan",
  dayCount: "{n} kishi", wavePeak: "Eng ko'p — {week} haftasida: {m} kishi. O'rtacha hafta — {avg} kishi.", waveEmpty: "Bu tanlovda kelgusi 26 haftada borishi kerak bo'lgan xodim yo'q.",
};

const uz_cyrl = {
  tToday: "Бугун", tPlan: "Клиника режаси", tWorkers: "Ходимлар", tTrend: "Таҳлил",
  liveAt: "Verifix {at}", liveNone: "Бугунги келиш ҳали ўқилмаган",
  floorTitle: "Ҳозир ишда, кўриги яроқсиз",

  send: "Линиядан чиқариб, клиникага", sendDone: "{name} бугунги клиника рўйхатига қўшилди",
  floorCalm: "Ишдагиларнинг ҳаммаси кўрикдан ўтган",
  floorUnknown: "Бугун ким келгани ҳали маълум эмас",
  floorUnknownSub: "Verifix'дан келиш ўқилгач, шу ерда кўринади",
  nodateIn: "Яна {n} киши келди — Verifix'да кўрик санаси йўқ", nodateLink: "Рўйхат",
  tripTitle: "Бугун клиникага", tripEmpty: "Бугун клиникага ҳеч ким режалаштирилмаган",
  tripFloor: "Линиядан чиқарилди",
  went: "Борди", wentDone: "Борди · натижа кутилмоқда", wentToast: "Белгиланди: {name} клиникага борди",
  unplan: "Режадан олиб ташлаш", unplanToast: "Режадан олиб ташланди",
  nextTitle: "Келгуси кунлар", nextNone: "ҳеч ким", openPlan: "Клиника режаси",
  dueLine: "{who} {d} кун ичида бориши керак, лекин ҳали режада йўқ.",
  dueNone: "{d} кун ичида бориши керак бўлганларнинг ҳаммасининг куни бор",
  people: "киши",
  queueTitle: "Режада йўқ", queueEmpty: "Ҳаммаси режада",
  queueEmptySub: "{until} гача бориши керак бўлганларнинг ҳаммасининг куни бор",
  auto: "Авто режа", autoDone: "{n} ходим жойлаштирилди", autoLeft: "{n} кишига бўш кун топилмади",
  autoNone: "Жойлаштирадиган ходим йўқ",
  lateBy: "{n} кун кечикди", missed: "{date} режада эди",
  pick: "{name} — кунни танланг", pickHint: "Бўш кунлар ёрқин. Бекор қилиш — Esc",
  excel: "Клиника рўйхати", excelSent: "Рўйхат Telegram'га юборилди", excelDone: "Рўйхат юклаб олинди",
  holiday: "Байрам",
  cancel: "Бекор қилиш", save: "Сақлаш", saved: "Режа сақланди",

  moveHint: "Бошқа кунга ўтказиш учун кунни босинг", afterGo: "муддатдан кейин",

  close: "Ёпиш",
  validTitle: "Кўриги яроқли", nodateNote: "яна {n} кишининг санаси йўқ",
  daysTitle: "Кўриксиз ишланган кунлар", daysUnit: "киши-кун", daysSince: "{since} дан бери ҳисобланмоқда",




  tipWeek: "{a} – {b}: {n} киши",
  rankUnit: "Бригадирлар", rankLeader: "Лидерлар", rankCell: "Ячейкалар",
  colValid: "Кўриги яроқли", colDays: "Кўриксиз кунлар",
  noLeader: "Лидерсиз", rankEmpty: "Бу танловда ходим йўқ", drill: "Ичига кириш: {name}",
  inPlan: "{date} режада",
  heroUnit: "ходим линияда", heroSub: "Бугун кирганлар: {n} · {c} ячейка",
  whyExp: "Кўриги {date} тугаган", inAt: "кирган {at}", inNight: "кечаги сменадан",
  floorIsIn: "{name} ишда", tripCount: "{done} / {n} борди",
  lastToday: "Бугун — боришнинг охирги куни", lastDay: "Охирги кун: {date}",
  calmPhone: "Ишдагилар кўрикдан ўтган", calmPhoneSub: "{n} киши · {live}",
  allWorkers: "Ҳамма ходимлар рўйхати", lastShort: "охирги кун: {date}",
  pickTip: "Битта ходимни босиб, кунини ўзингиз танлашингиз ҳам мумкин.",
  pickTipOn: "{name} — календарда ёрқин кунни босинг.",
  draftLine: "кунларга қўйилди — тилла ҳалқа билан. Сақланса, «Иш графиги»да ҳам кўринади.",
  draftWho: "{n} ходим", today: "Бугун",
  waveHead: "Келгуси 26 ҳафта: кимнинг кўриги қайси ҳафтада тугайди",
  waveAvg: "Ҳар устун — бир ҳафта, ўртача {n} киши",
  lateTitle: "Охирги кунидан кейин борган", lateSub: "Борганларнинг {p} % и", lateNone: "Бу даврда ҳеч ким боргани белгиланмаган",
  unitPeople: "ходим", daysSub: "Verifix'да кирган, кўриги яроқсиз", validOf: "{n} дан {v}",
  cellsN: "{n} ячейка", weekFirst: "шу ҳафта, кечикканлар билан",
  dayCount: "{n} киши", wavePeak: "Энг кўп — {week} ҳафтасида: {m} киши. Ўртача ҳафта — {avg} киши.", waveEmpty: "Бу танловда келгуси 26 ҳафтада бориши керак бўлган ходим йўқ.",
};

const ru = {
  tToday: "Сегодня", tPlan: "План клиники", tWorkers: "Сотрудники", tTrend: "Анализ",
  liveAt: "Verifix {at}", liveNone: "Сегодняшний приход ещё не прочитан",
  floorTitle: "На работе без действующего медосмотра",

  send: "Снять с линии — в клинику", sendDone: "{name} — в списке клиники на сегодня",
  floorCalm: "У всех на работе медосмотр действует",
  floorUnknown: "Кто пришёл сегодня, ещё неизвестно",
  floorUnknownSub: "Появится здесь, как только Verifix прочитает приход",
  nodateIn: "Пришли ещё {n} чел. без даты медосмотра в Verifix", nodateLink: "Список",
  tripTitle: "Сегодня в клинику", tripEmpty: "На сегодня в клинику никто не запланирован",
  tripFloor: "Снят с линии",
  went: "Сходил", wentDone: "Сходил · ждём результат", wentToast: "Отмечено: {name} сходил в клинику",
  unplan: "Убрать из плана", unplanToast: "Убрано из плана",
  nextTitle: "Ближайшие дни", nextNone: "никого", openPlan: "План клиники",
  dueLine: "{who} должны пройти в ближайшие {d} дн., но ещё не в плане.",
  dueNone: "У всех, кому идти в ближайшие {d} дн., день назначен",
  people: "чел.",
  queueTitle: "Не в плане", queueEmpty: "Все в плане",
  queueEmptySub: "У всех, кому пройти до {until}, день назначен",
  auto: "Автоплан", autoDone: "Размещено: {n} сотр.", autoLeft: "Для {n} чел. не нашлось свободного дня",
  autoNone: "Некого размещать",
  lateBy: "опоздание {n} дн.", missed: "был в плане на {date}",
  pick: "{name} — выберите день", pickHint: "Свободные дни подсвечены. Отмена — Esc",
  excel: "Список в клинику", excelSent: "Список отправлен в Telegram", excelDone: "Список скачан",
  holiday: "Праздник",
  cancel: "Отмена", save: "Сохранить", saved: "План сохранён",

  moveHint: "Нажмите на день, чтобы перенести", afterGo: "после срока",

  close: "Закрыть",
  validTitle: "Медосмотр действует", nodateNote: "ещё у {n} чел. нет даты",
  daysTitle: "Дни работы без осмотра", daysUnit: "чел.-дней", daysSince: "считается с {since}",




  tipWeek: "{a} – {b}: {n} чел.",
  rankUnit: "Бригадиры", rankLeader: "Лидеры", rankCell: "Ячейки",
  colValid: "Осмотр действует", colDays: "Дни без осмотра",
  noLeader: "Без лидера", rankEmpty: "В этой выборке нет сотрудников", drill: "Открыть: {name}",
  inPlan: "в плане на {date}",
  heroUnit: "чел. на линии", heroSub: "Пришли сегодня: {n} · ячеек: {c}",
  whyExp: "Осмотр истёк {date}", inAt: "пришёл {at}", inNight: "со вчерашней смены",
  floorIsIn: "{name} на работе", tripCount: "{done} / {n} сходили",
  lastToday: "Сегодня — последний день", lastDay: "Последний день: {date}",
  calmPhone: "У всех на работе осмотр действует", calmPhoneSub: "{n} чел. · {live}",
  allWorkers: "Все сотрудники", lastShort: "последний день: {date}",
  pickTip: "Можно нажать на сотрудника и выбрать день самому.",
  pickTipOn: "{name} — нажмите на подсвеченный день.",
  draftLine: "поставлены на дни — с золотым кольцом. После сохранения видны и в «Графике».",
  draftWho: "{n} сотр.", today: "Сегодня",
  waveHead: "Следующие 26 недель: у кого осмотр истекает на какой неделе",
  waveAvg: "Каждый столбец — неделя, в среднем {n} чел.",
  lateTitle: "Сходили после последнего дня", lateSub: "{p} % сходивших", lateNone: "За период никто не отмечен",
  unitPeople: "чел.", daysSub: "Пришли по Verifix без действующего осмотра", validOf: "{v} из {n}",
  cellsN: "ячеек: {n}", weekFirst: "эта неделя, с опоздавшими",
  dayCount: "{n} чел.", wavePeak: "Больше всего — неделя {week}: {m} чел. Средняя неделя — {avg} чел.", waveEmpty: "В этой выборке в ближайшие 26 недель никому не нужно идти.",
};

const en = {
  tToday: "Today", tPlan: "Clinic plan", tWorkers: "Workers", tTrend: "Analysis",
  liveAt: "Verifix {at}", liveNone: "Today's arrivals are not read yet",
  floorTitle: "At work without a valid check",

  send: "Off the line, to the clinic", sendDone: "{name} is on today's clinic list",
  floorCalm: "Everyone at work has a valid check",
  floorUnknown: "Today's arrivals are not known yet",
  floorUnknownSub: "They show here once Verifix's arrivals are read",
  nodateIn: "{n} more came with no check date in Verifix", nodateLink: "List",
  tripTitle: "To the clinic today", tripEmpty: "Nobody is planned for the clinic today",
  tripFloor: "Taken off the line",
  went: "Went", wentDone: "Went · awaiting result", wentToast: "Marked: {name} went to the clinic",
  unplan: "Remove from the plan", unplanToast: "Removed from the plan",
  nextTitle: "Coming days", nextNone: "nobody", openPlan: "Clinic plan",
  dueLine: "{who} must go within {d} days but are not planned yet.",
  dueNone: "Everyone due within {d} days has a day",
  people: "people",
  queueTitle: "Not planned", queueEmpty: "Everyone is planned",
  queueEmptySub: "Everyone who must go by {until} has a day",
  auto: "Auto plan", autoDone: "{n} workers placed", autoLeft: "No free day found for {n}",
  autoNone: "Nobody to place",
  lateBy: "{n} days late", missed: "was planned for {date}",
  pick: "{name} — pick a day", pickHint: "Free days are lit. Esc cancels",
  excel: "Clinic list", excelSent: "The list was sent to Telegram", excelDone: "The list was downloaded",
  holiday: "Holiday",
  cancel: "Cancel", save: "Save", saved: "Plan saved",

  moveHint: "Tap a day to move it", afterGo: "after the last day",

  close: "Close",
  validTitle: "Valid check", nodateNote: "{n} more have no date",
  daysTitle: "Days worked without a check", daysUnit: "person-days", daysSince: "counted since {since}",




  tipWeek: "{a} – {b}: {n} people",
  rankUnit: "Brigadirs", rankLeader: "Leaders", rankCell: "Cells",
  colValid: "Valid check", colDays: "Days without a check",
  noLeader: "No leader", rankEmpty: "No workers in this selection", drill: "Open: {name}",
  inPlan: "planned {date}",
  heroUnit: "on the line", heroSub: "In today: {n} · {c} cells",
  whyExp: "Check ended {date}", inAt: "in at {at}", inNight: "since last night's shift",
  floorIsIn: "{name} is at work", tripCount: "{done} / {n} went",
  lastToday: "Today is the last day to go", lastDay: "Last day: {date}",
  calmPhone: "Everyone at work has a valid check", calmPhoneSub: "{n} people · {live}",
  allWorkers: "All workers", lastShort: "last day: {date}",
  pickTip: "You can also tap a worker and pick their day yourself.",
  pickTipOn: "{name} — tap a highlighted day.",
  draftLine: "placed on days — with a gold ring. Once saved, they show on «Ish grafigi» too.",
  draftWho: "{n} workers", today: "Today",
  waveHead: "Next 26 weeks: whose check ends in which week",
  waveAvg: "Each bar is a week, {n} people on average",
  lateTitle: "Went after their last day", lateSub: "{p} % of those who went", lateNone: "Nobody marked as gone in this period",
  unitPeople: "workers", daysSub: "In by Verifix without a valid check", validOf: "{v} of {n}",
  cellsN: "{n} cells", weekFirst: "this week, with the late ones",
  dayCount: "{n} people", wavePeak: "The busiest week is {week}: {m} people. An average week has {avg}.", waveEmpty: "Nobody in this selection has to go in the next 26 weeks.",
};

const TEXT = { uz, uz_cyrl, ru, en };

export function useMedAppT() {
  const { lang } = useLang();
  return TEXT[lang] || uz;
}
