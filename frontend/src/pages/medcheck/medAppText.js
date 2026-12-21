// «Tibbiy ko'rik» as an app — the words of «Bugun», «Xodimlar» and
// «Tahlil» in the four platform languages (docs/med-check.md «The app»).
// The page's own words stay in ../medCheckText.js; `fill`, `day`, `dayShort`
// come from there.
import { useLang } from "../../context/LangContext";

const uz = {
  tToday: "Bugun", tWorkers: "Xodimlar", tTrend: "Tahlil",
  liveAt: "Verifix {at}", liveNone: "Bugungi kelish hali o'qilmagan",
  floorTitle: "Hozir ishda, ko'rigi yaroqsiz",

  send: "Liniyadan chiqarib, klinikaga", sendDone: "{name} bugungi klinika ro'yxatiga qo'shildi",
  floorCalm: "Ishdagilarning hammasi ko'rikdan o'tgan",
  floorUnknown: "Bugun kim kelgani hali ma'lum emas",
  floorUnknownSub: "Verifix'dan kelish o'qilgach, shu yerda ko'rinadi",
  nodateIn: "Yana {n} kishi keldi — Verifix'da ko'rik sanasi yo'q", nodateLink: "Ro'yxat",
  tripTitle: "Bugun klinikaga", tripEmpty: "Bugun klinikaga hech kim yuborilmagan",
  tripFloor: "Liniyadan chiqarildi",
  went: "Bordi", wentDone: "Bordi · natija kutilmoqda", wentToast: "Belgilandi: {name} klinikaga bordi",
  unplan: "Bugungi ro'yxatdan olib tashlash", unplanToast: "Bugungi ro'yxatdan olib tashlandi",
  dueLine: "{who} {d} kun ichida klinikaga borishi kerak.",
  dueNone: "{d} kun ichida klinikaga borishi kerak bo'lgan xodim yo'q",
  people: "kishi",
  cancel: "Bekor qilish", save: "Saqlash",

  close: "Yopish",
  validTitle: "Ko'rigi yaroqli", nodateNote: "yana {n} kishining sanasi yo'q",
  daysTitle: "Ko'riksiz ishlangan kunlar", daysUnit: "kishi-kun", daysSince: "{since} dan beri hisoblanmoqda",

  tipWeek: "{a} – {b}: {n} kishi",
  rankUnit: "Brigadirlar", rankLeader: "Liderlar", rankCell: "Yacheykalar",
  colValid: "Ko'rigi yaroqli", colDays: "Ko'riksiz kunlar",
  noLeader: "Lidersiz", rankEmpty: "Bu tanlovda xodim yo'q", drill: "Ichiga kirish: {name}",
  inPlan: "bugun klinikaga",
  heroUnit: "xodim liniyada", heroSub: "Bugun kirganlar: {n} · {c} yacheyka",
  whyExp: "Ko'rigi {date} tugagan", inAt: "kirgan {at}", inNight: "kechagi smenadan",
  floorIsIn: "{name} ishda", tripCount: "{done} / {n} bordi",
  calmPhone: "Ishdagilar ko'rikdan o'tgan", calmPhoneSub: "{n} kishi · {live}",
  allWorkers: "Hamma xodimlar ro'yxati",
  draftWho: "{n} xodim", today: "Bugun",
  waveHead: "Kelgusi 26 hafta: kimning ko'rigi qaysi haftada tugaydi",
  waveAvg: "Har ustun — bir hafta, o'rtacha {n} kishi",
  lateTitle: "Oxirgi kunidan keyin borgan", lateSub: "Borganlarning {p} % i", lateNone: "Bu davrda hech kim borgani belgilanmagan",
  unitPeople: "xodim", daysSub: "Verifix'da kirgan, ko'rigi yaroqsiz", validOf: "{n} dan {v}",
  cellsN: "{n} yacheyka", weekFirst: "shu hafta, kechikkanlar bilan",
  wavePeak: "Eng ko'p — {week} haftasida: {m} kishi. O'rtacha hafta — {avg} kishi.", waveEmpty: "Bu tanlovda kelgusi 26 haftada borishi kerak bo'lgan xodim yo'q.",
};

const uz_cyrl = {
  tToday: "Бугун", tWorkers: "Ходимлар", tTrend: "Таҳлил",
  liveAt: "Verifix {at}", liveNone: "Бугунги келиш ҳали ўқилмаган",
  floorTitle: "Ҳозир ишда, кўриги яроқсиз",

  send: "Линиядан чиқариб, клиникага", sendDone: "{name} бугунги клиника рўйхатига қўшилди",
  floorCalm: "Ишдагиларнинг ҳаммаси кўрикдан ўтган",
  floorUnknown: "Бугун ким келгани ҳали маълум эмас",
  floorUnknownSub: "Verifix'дан келиш ўқилгач, шу ерда кўринади",
  nodateIn: "Яна {n} киши келди — Verifix'да кўрик санаси йўқ", nodateLink: "Рўйхат",
  tripTitle: "Бугун клиникага", tripEmpty: "Бугун клиникага ҳеч ким юборилмаган",
  tripFloor: "Линиядан чиқарилди",
  went: "Борди", wentDone: "Борди · натижа кутилмоқда", wentToast: "Белгиланди: {name} клиникага борди",
  unplan: "Бугунги рўйхатдан олиб ташлаш", unplanToast: "Бугунги рўйхатдан олиб ташланди",
  dueLine: "{who} {d} кун ичида клиникага бориши керак.",
  dueNone: "{d} кун ичида клиникага бориши керак бўлган ходим йўқ",
  people: "киши",
  cancel: "Бекор қилиш", save: "Сақлаш",

  close: "Ёпиш",
  validTitle: "Кўриги яроқли", nodateNote: "яна {n} кишининг санаси йўқ",
  daysTitle: "Кўриксиз ишланган кунлар", daysUnit: "киши-кун", daysSince: "{since} дан бери ҳисобланмоқда",

  tipWeek: "{a} – {b}: {n} киши",
  rankUnit: "Бригадирлар", rankLeader: "Лидерлар", rankCell: "Ячейкалар",
  colValid: "Кўриги яроқли", colDays: "Кўриксиз кунлар",
  noLeader: "Лидерсиз", rankEmpty: "Бу танловда ходим йўқ", drill: "Ичига кириш: {name}",
  inPlan: "бугун клиникага",
  heroUnit: "ходим линияда", heroSub: "Бугун кирганлар: {n} · {c} ячейка",
  whyExp: "Кўриги {date} тугаган", inAt: "кирган {at}", inNight: "кечаги сменадан",
  floorIsIn: "{name} ишда", tripCount: "{done} / {n} борди",
  calmPhone: "Ишдагилар кўрикдан ўтган", calmPhoneSub: "{n} киши · {live}",
  allWorkers: "Ҳамма ходимлар рўйхати",
  draftWho: "{n} ходим", today: "Бугун",
  waveHead: "Келгуси 26 ҳафта: кимнинг кўриги қайси ҳафтада тугайди",
  waveAvg: "Ҳар устун — бир ҳафта, ўртача {n} киши",
  lateTitle: "Охирги кунидан кейин борган", lateSub: "Борганларнинг {p} % и", lateNone: "Бу даврда ҳеч ким боргани белгиланмаган",
  unitPeople: "ходим", daysSub: "Verifix'да кирган, кўриги яроқсиз", validOf: "{n} дан {v}",
  cellsN: "{n} ячейка", weekFirst: "шу ҳафта, кечикканлар билан",
  wavePeak: "Энг кўп — {week} ҳафтасида: {m} киши. Ўртача ҳафта — {avg} киши.", waveEmpty: "Бу танловда келгуси 26 ҳафтада бориши керак бўлган ходим йўқ.",
};

const ru = {
  tToday: "Сегодня", tWorkers: "Сотрудники", tTrend: "Анализ",
  liveAt: "Verifix {at}", liveNone: "Сегодняшний приход ещё не прочитан",
  floorTitle: "На работе без действующего медосмотра",

  send: "Снять с линии — в клинику", sendDone: "{name} — в списке клиники на сегодня",
  floorCalm: "У всех на работе медосмотр действует",
  floorUnknown: "Кто пришёл сегодня, ещё неизвестно",
  floorUnknownSub: "Появится здесь, как только Verifix прочитает приход",
  nodateIn: "Пришли ещё {n} чел. без даты медосмотра в Verifix", nodateLink: "Список",
  tripTitle: "Сегодня в клинику", tripEmpty: "Сегодня в клинику никого не отправили",
  tripFloor: "Снят с линии",
  went: "Сходил", wentDone: "Сходил · ждём результат", wentToast: "Отмечено: {name} сходил в клинику",
  unplan: "Убрать из списка на сегодня", unplanToast: "Убрано из списка на сегодня",
  dueLine: "{who} должны пройти осмотр в ближайшие {d} дн.",
  dueNone: "В ближайшие {d} дн. никому не нужно в клинику",
  people: "чел.",
  cancel: "Отмена", save: "Сохранить",

  close: "Закрыть",
  validTitle: "Медосмотр действует", nodateNote: "ещё у {n} чел. нет даты",
  daysTitle: "Дни работы без осмотра", daysUnit: "чел.-дней", daysSince: "считается с {since}",

  tipWeek: "{a} – {b}: {n} чел.",
  rankUnit: "Бригадиры", rankLeader: "Лидеры", rankCell: "Ячейки",
  colValid: "Осмотр действует", colDays: "Дни без осмотра",
  noLeader: "Без лидера", rankEmpty: "В этой выборке нет сотрудников", drill: "Открыть: {name}",
  inPlan: "сегодня в клинику",
  heroUnit: "чел. на линии", heroSub: "Пришли сегодня: {n} · ячеек: {c}",
  whyExp: "Осмотр истёк {date}", inAt: "пришёл {at}", inNight: "со вчерашней смены",
  floorIsIn: "{name} на работе", tripCount: "{done} / {n} сходили",
  calmPhone: "У всех на работе осмотр действует", calmPhoneSub: "{n} чел. · {live}",
  allWorkers: "Все сотрудники",
  draftWho: "{n} сотр.", today: "Сегодня",
  waveHead: "Следующие 26 недель: у кого осмотр истекает на какой неделе",
  waveAvg: "Каждый столбец — неделя, в среднем {n} чел.",
  lateTitle: "Сходили после последнего дня", lateSub: "{p} % сходивших", lateNone: "За период никто не отмечен",
  unitPeople: "чел.", daysSub: "Пришли по Verifix без действующего осмотра", validOf: "{v} из {n}",
  cellsN: "ячеек: {n}", weekFirst: "эта неделя, с опоздавшими",
  wavePeak: "Больше всего — неделя {week}: {m} чел. Средняя неделя — {avg} чел.", waveEmpty: "В этой выборке в ближайшие 26 недель никому не нужно идти.",
};

const en = {
  tToday: "Today", tWorkers: "Workers", tTrend: "Analysis",
  liveAt: "Verifix {at}", liveNone: "Today's arrivals are not read yet",
  floorTitle: "At work without a valid check",

  send: "Off the line, to the clinic", sendDone: "{name} is on today's clinic list",
  floorCalm: "Everyone at work has a valid check",
  floorUnknown: "Today's arrivals are not known yet",
  floorUnknownSub: "They show here once Verifix's arrivals are read",
  nodateIn: "{n} more came with no check date in Verifix", nodateLink: "List",
  tripTitle: "To the clinic today", tripEmpty: "Nobody has been sent to the clinic today",
  tripFloor: "Taken off the line",
  went: "Went", wentDone: "Went · awaiting result", wentToast: "Marked: {name} went to the clinic",
  unplan: "Remove from today's trip", unplanToast: "Removed from today's trip",
  dueLine: "{who} must go to the clinic within {d} days.",
  dueNone: "Nobody must go to the clinic within {d} days",
  people: "people",
  cancel: "Cancel", save: "Save",

  close: "Close",
  validTitle: "Valid check", nodateNote: "{n} more have no date",
  daysTitle: "Days worked without a check", daysUnit: "person-days", daysSince: "counted since {since}",

  tipWeek: "{a} – {b}: {n} people",
  rankUnit: "Brigadirs", rankLeader: "Leaders", rankCell: "Cells",
  colValid: "Valid check", colDays: "Days without a check",
  noLeader: "No leader", rankEmpty: "No workers in this selection", drill: "Open: {name}",
  inPlan: "to the clinic today",
  heroUnit: "on the line", heroSub: "In today: {n} · {c} cells",
  whyExp: "Check ended {date}", inAt: "in at {at}", inNight: "since last night's shift",
  floorIsIn: "{name} is at work", tripCount: "{done} / {n} went",
  calmPhone: "Everyone at work has a valid check", calmPhoneSub: "{n} people · {live}",
  allWorkers: "All workers",
  draftWho: "{n} workers", today: "Today",
  waveHead: "Next 26 weeks: whose check ends in which week",
  waveAvg: "Each bar is a week, {n} people on average",
  lateTitle: "Went after their last day", lateSub: "{p} % of those who went", lateNone: "Nobody marked as gone in this period",
  unitPeople: "workers", daysSub: "In by Verifix without a valid check", validOf: "{v} of {n}",
  cellsN: "{n} cells", weekFirst: "this week, with the late ones",
  wavePeak: "The busiest week is {week}: {m} people. An average week has {avg}.", waveEmpty: "Nobody in this selection has to go in the next 26 weeks.",
};

const TEXT = { uz, uz_cyrl, ru, en };

export function useMedAppT() {
  const { lang } = useLang();
  return TEXT[lang] || uz;
}
