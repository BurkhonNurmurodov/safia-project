// «Uskunalar» (/equipment) — the words in the four platform languages, beside
// the page (the /audit pattern). `fill(s, {n: 3})` puts the values in. Names,
// serials and codes are printed as the register holds them.
import { useLang } from "../context/LangContext";

export const fill = (s, vars) =>
  String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const uz = {
  title: "Uskunalar", sub: "Zavod uskunalari ro'yxati — qo'shish, tahrirlash, o'chirish",
  rowsN: "{n} ta uskuna", search: "Nomi, seriya, INV, otdel, mas'ul bo'yicha qidirish…", clear: "Tozalash",
  add: "Uskuna qo'shish", edit: "Tahrirlash", del: "O'chirish", actions: "Amallar: {name}",
  colReal: "Uskuna nomi (Real)", colDoc: "Uskuna nomi (Doc)", colSerial: "Seriya raqami", colStatus: "Holati",
  colInv: "INV-kodi", colDept: "Otdel", colBrig: "Mas'ul brigadir", colLeader: "Mas'ul lider", colCell: "Mas'ul yacheyka", colResp: "Mas'ul shaxs", colNo: "№",
  colResp1: "Mas'ul shaxs · 1-smena", colResp2: "Mas'ul shaxs · 2-smena", colTimes: "Raund vaqtlari", timesErr: "{s}-smena: {e}",
  fDept: "Otdel", fStatus: "Holati", grade: "{g} toifa",
  none: "Hech narsa topilmadi", clearAll: "Filtrlarni tozalash", empty: "Ro'yxat bo'sh",
  newTitle: "Yangi uskuna", editTitle: "Uskunani tahrirlash",
  nameReq: "Kamida bitta nom kerak (Real yoki Doc)", cancel: "Bekor qilish", save: "Saqlash",
  saved: "Saqlandi", created: "Uskuna qo'shildi", deleted: "Uskuna o'chirildi", failed: "Saqlab bo'lmadi — qayta urinib ko'ring",
  delTitle: "Uskuna o'chirilsinmi?", delMsg: "«{name}» ro'yxatdan o'chiriladi. Buni qaytarib bo'lmaydi.",
  respPick: "Xodimni tanlang", respSearch: "Ism bo'yicha qidirish (Verifix)…", respTypeMore: "Kamida 2 ta harf yozing",
  respSearching: "Qidirilmoqda…", respNotFound: "Hech kim topilmadi", respMore: "Yana bor — ismni aniqroq yozing",
  respDirEmpty: "Verifix ro'yxati hali o'qilmagan", respNone: "Mas'ul shaxsni olib tashlash",
  respTyped: "Qo'lda yozilgan", respTypedHint: "Qo'lda yozilgan — Verifixdan xodimni tanlang", fromCell: "{code} yacheykasidan",
  errTitle: "Ma'lumotlarni yuklab bo'lmadi", errMsg: "Server javob bermadi.", retry: "Qayta urinish",
  fGap: "Kamchilik", gapNoInv: "INV-kodi yo'q", gapNoSerial: "Seriya raqami yo'q", noGrade: "Baholanmagan",
  kpiTotal: "Jami uskunalar", kpiDepts: "Otdellar: {n}", kpiNoDepts: "Otdel ko'rsatilmagan",
  kpiGrade: "Holati", kpiGradeTip: "Harfni bosing — jadvalda faqat o'sha toifadagi uskunalar qoladi", kpiGradedUnit: "baholangan",
  kpiNoOwner: "Mas'ul biriktirilmagan", kpiNoOwnerTip: "Brigadir, lider, yacheyka va mas'ul shaxs — hech biri ko'rsatilmagan uskunalar",
  kpiNoId: "INV-kodi yoki seriyasi yo'q", kpiNoIdTip: "INV-kodisiz uskunani buxgalteriya bilan solishtirib bo'lmaydi, seriyasizini sexda topish qiyin",
  kpiNoIdSub: "INV yo'q: {inv} · seriya yo'q: {ser}", kpiShare: "Hammasining {p}%", kpiPicked: "mas'ul shaxsi tanlangan: {n}",
  allSet: "Hammasida bor", showOnly: "Faqat: {x}",
};

const uz_cyrl = {
  title: "Ускуналар", sub: "Завод ускуналари рўйхати — қўшиш, таҳрирлаш, ўчириш",
  rowsN: "{n} та ускуна", search: "Номи, серия, INV, отдел, масъул бўйича қидириш…", clear: "Тозалаш",
  add: "Ускуна қўшиш", edit: "Таҳрирлаш", del: "Ўчириш", actions: "Амаллар: {name}",
  colReal: "Ускуна номи (Real)", colDoc: "Ускуна номи (Doc)", colSerial: "Серия рақами", colStatus: "Ҳолати",
  colInv: "INV-коди", colDept: "Отдел", colBrig: "Масъул бригадир", colLeader: "Масъул лидер", colCell: "Масъул ячейка", colResp: "Масъул шахс", colNo: "№",
  colResp1: "Масъул шахс · 1-смена", colResp2: "Масъул шахс · 2-смена", colTimes: "Раунд вақтлари", timesErr: "{s}-смена: {e}",
  fDept: "Отдел", fStatus: "Ҳолати", grade: "{g} тоифа",
  none: "Ҳеч нарса топилмади", clearAll: "Фильтрларни тозалаш", empty: "Рўйхат бўш",
  newTitle: "Янги ускуна", editTitle: "Ускунани таҳрирлаш",
  nameReq: "Камида битта ном керак (Real ёки Doc)", cancel: "Бекор қилиш", save: "Сақлаш",
  saved: "Сақланди", created: "Ускуна қўшилди", deleted: "Ускуна ўчирилди", failed: "Сақлаб бўлмади — қайта уриниб кўринг",
  delTitle: "Ускуна ўчирилсинми?", delMsg: "«{name}» рўйхатдан ўчирилади. Буни қайтариб бўлмайди.",
  respPick: "Ходимни танланг", respSearch: "Исм бўйича қидириш (Verifix)…", respTypeMore: "Камида 2 та ҳарф ёзинг",
  respSearching: "Қидирилмоқда…", respNotFound: "Ҳеч ким топилмади", respMore: "Яна бор — исмни аниқроқ ёзинг",
  respDirEmpty: "Verifix рўйхати ҳали ўқилмаган", respNone: "Масъул шахсни олиб ташлаш",
  respTyped: "Қўлда ёзилган", respTypedHint: "Қўлда ёзилган — Verifixдан ходимни танланг", fromCell: "{code} ячейкасидан",
  errTitle: "Маълумотларни юклаб бўлмади", errMsg: "Сервер жавоб бермади.", retry: "Қайта уриниш",
  fGap: "Камчилик", gapNoInv: "INV-коди йўқ", gapNoSerial: "Серия рақами йўқ", noGrade: "Баҳоланмаган",
  kpiTotal: "Жами ускуналар", kpiDepts: "Отделлар: {n}", kpiNoDepts: "Отдел кўрсатилмаган",
  kpiGrade: "Ҳолати", kpiGradeTip: "Ҳарфни босинг — жадвалда фақат ўша тоифадаги ускуналар қолади", kpiGradedUnit: "баҳоланган",
  kpiNoOwner: "Масъул бириктирилмаган", kpiNoOwnerTip: "Бригадир, лидер, ячейка ва масъул шахс — ҳеч бири кўрсатилмаган ускуналар",
  kpiNoId: "INV-коди ёки серияси йўқ", kpiNoIdTip: "INV-кодисиз ускунани бухгалтерия билан солиштириб бўлмайди, сериясизини сехда топиш қийин",
  kpiNoIdSub: "INV йўқ: {inv} · серия йўқ: {ser}", kpiShare: "Ҳаммасининг {p}%", kpiPicked: "масъул шахси танланган: {n}",
  allSet: "Ҳаммасида бор", showOnly: "Фақат: {x}",
};

const ru = {
  title: "Оборудование", sub: "Список оборудования завода — добавление, правка, удаление",
  rowsN: "{n} ед. оборудования", search: "Поиск по названию, серии, INV, отделу, ответственному…", clear: "Очистить",
  add: "Добавить оборудование", edit: "Изменить", del: "Удалить", actions: "Действия: {name}",
  colReal: "Название (Real)", colDoc: "Название (Doc)", colSerial: "Серийный номер", colStatus: "Состояние",
  colInv: "INV-код", colDept: "Отдел", colBrig: "Отв. бригадир", colLeader: "Отв. лидер", colCell: "Отв. ячейка", colResp: "Ответственное лицо", colNo: "№",
  colResp1: "Ответственный · 1-я смена", colResp2: "Ответственный · 2-я смена", colTimes: "Время раундов", timesErr: "{s}-я смена: {e}",
  fDept: "Отдел", fStatus: "Состояние", grade: "Категория {g}",
  none: "Ничего не найдено", clearAll: "Сбросить фильтры", empty: "Список пуст",
  newTitle: "Новое оборудование", editTitle: "Изменить оборудование",
  nameReq: "Нужно хотя бы одно название (Real или Doc)", cancel: "Отмена", save: "Сохранить",
  saved: "Сохранено", created: "Оборудование добавлено", deleted: "Оборудование удалено", failed: "Не удалось сохранить — попробуйте ещё раз",
  delTitle: "Удалить оборудование?", delMsg: "«{name}» будет удалено из списка. Это нельзя отменить.",
  respPick: "Выберите сотрудника", respSearch: "Поиск по имени (Verifix)…", respTypeMore: "Введите хотя бы 2 буквы",
  respSearching: "Поиск…", respNotFound: "Никого не найдено", respMore: "Есть ещё — уточните имя",
  respDirEmpty: "Справочник Verifix ещё не прочитан", respNone: "Убрать ответственное лицо",
  respTyped: "Введено вручную", respTypedHint: "Введено вручную — выберите сотрудника из Verifix", fromCell: "Из ячейки {code}",
  errTitle: "Не удалось загрузить данные", errMsg: "Сервер не ответил.", retry: "Повторить",
  fGap: "Пробелы", gapNoInv: "Нет INV-кода", gapNoSerial: "Нет серийного номера", noGrade: "Без оценки",
  kpiTotal: "Всего оборудования", kpiDepts: "Отделов: {n}", kpiNoDepts: "Отдел не указан",
  kpiGrade: "Состояние", kpiGradeTip: "Нажмите на букву — в таблице останется оборудование только этой категории", kpiGradedUnit: "с оценкой",
  kpiNoOwner: "Без ответственного", kpiNoOwnerTip: "Оборудование, у которого не указаны ни бригадир, ни лидер, ни ячейка, ни ответственное лицо",
  kpiNoId: "Нет INV-кода или серии", kpiNoIdTip: "Без INV-кода оборудование не сверить с бухгалтерией, без серийного номера его трудно найти в цеху",
  kpiNoIdSub: "без INV: {inv} · без серии: {ser}", kpiShare: "{p}% от всех", kpiPicked: "выбрано отв. лицо: {n}",
  allSet: "У всех есть", showOnly: "Только: {x}",
};

const en = {
  title: "Equipment", sub: "The plant's equipment list — add, edit, delete",
  rowsN: "{n} items", search: "Search by name, serial, INV, department, owner…", clear: "Clear",
  add: "Add equipment", edit: "Edit", del: "Delete", actions: "Actions: {name}",
  colReal: "Name (Real)", colDoc: "Name (Doc)", colSerial: "Serial number", colStatus: "Condition",
  colInv: "INV code", colDept: "Department", colBrig: "Brigadir in charge", colLeader: "Leader in charge", colCell: "Cell in charge", colResp: "Responsible person", colNo: "No.",
  colResp1: "Responsible · shift 1", colResp2: "Responsible · shift 2", colTimes: "Round times", timesErr: "Shift {s}: {e}",
  fDept: "Department", fStatus: "Condition", grade: "Grade {g}",
  none: "Nothing found", clearAll: "Clear filters", empty: "The list is empty",
  newTitle: "New equipment", editTitle: "Edit equipment",
  nameReq: "At least one name is needed (Real or Doc)", cancel: "Cancel", save: "Save",
  saved: "Saved", created: "Equipment added", deleted: "Equipment deleted", failed: "Could not save — try again",
  delTitle: "Delete this equipment?", delMsg: "«{name}» will be removed from the list. This cannot be undone.",
  respPick: "Pick a worker", respSearch: "Search by name (Verifix)…", respTypeMore: "Type at least 2 letters",
  respSearching: "Searching…", respNotFound: "Nobody found", respMore: "There are more — type more of the name",
  respDirEmpty: "The Verifix directory has not been read yet", respNone: "Remove the responsible person",
  respTyped: "Typed by hand", respTypedHint: "Typed by hand — pick the worker from Verifix", fromCell: "From cell {code}",
  errTitle: "Could not load the data", errMsg: "The server did not answer.", retry: "Try again",
  fGap: "Gaps", gapNoInv: "No INV code", gapNoSerial: "No serial number", noGrade: "Not graded",
  kpiTotal: "Total equipment", kpiDepts: "Departments: {n}", kpiNoDepts: "No department set",
  kpiGrade: "Condition", kpiGradeTip: "Press a letter — the table keeps only that grade's equipment", kpiGradedUnit: "graded",
  kpiNoOwner: "No one responsible", kpiNoOwnerTip: "Equipment with no brigadir, leader, cell or responsible person set",
  kpiNoId: "No INV code or serial", kpiNoIdTip: "Without an INV code a machine can't be matched to the books; without a serial number it is hard to find on the floor",
  kpiNoIdSub: "no INV: {inv} · no serial: {ser}", kpiShare: "{p}% of all", kpiPicked: "with a person picked: {n}",
  allSet: "All set", showOnly: "Only: {x}",
};

export const TXT = { uz, uz_cyrl, ru, en };

export function useET() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
