// «Texnologlar API» (/panel/techcalls) — the words in the four platform
// languages, beside the page (the /panel/attest pattern). The Technologists
// module's calls API «Texnolog chaqirish» sends through (docs/technologists.md).
import { useLang } from "../../context/LangContext";

export { fill } from "./attestText";

const uz = {
  title: "Texnologlar moduliga ulanish",
  server: "Server", test: "Test", prod: "Ishchi",
  key: "API kalit (X-Api-Key)", secret: "Callback siri (X-Callback-Secret)",
  callback: "Callback manzili", perms: "Ochilishi kerak bo'lgan funksiyalar",
  copy: "Nusxa olish", copied: "Nusxa olindi",
  saveCheck: "Saqlash va tekshirish", check: "Tekshirish", saved: "Saqlandi",
  st: {
    ok: "Ulangan — {server} ({at})",
    closed: "Ulangan — {server} ({at}), lekin kalitga ochilmagan: {what}",
    none: "Kalit kiritilmagan — modul egasi bergan tk_… kalitni shu yerga qo'ying",
    never: "Kalit saqlangan, lekin hali tekshirilmagan",
    failed: "Tekshiruv o'tmadi ({at}): {why}",
    checking: "Texnologlar moduli so'ralmoqda…",
  },
  e: {
    no_key: "kalit yo'q yoki noto'g'ri (401)",
    forbidden: "kalit rad etildi yoki calls:create ochilmagan (403)",
    timeout: "server javob bermadi", network: "serverga ulanib bo'lmadi",
    unavailable: "server ishlamayapti (5xx)", http: "kutilmagan javob", bad_json: "javob JSON emas",
    other: "noma'lum xato",
  },
  resultTitle: "Yacheykalar", resultSub: "Liderli Uchtepa yacheykalari Texnologlar modulida",
  directions: "Yo'nalishlar", ours: "Bizning yacheykalar", found: "Modulda bor", missing: "Modulda yo'q",
  missingList: "Modulda yo'q — bu yacheykalardan chaqirib bo'lmaydi",
  renamed: "Modul boshqacha yozadi", loadErr: "Sozlamalarni yuklab bo'lmadi",
};

const uz_cyrl = {
  title: "Технологлар модулига уланиш",
  server: "Сервер", test: "Тест", prod: "Ишчи",
  key: "API калит (X-Api-Key)", secret: "Callback сири (X-Callback-Secret)",
  callback: "Callback манзили", perms: "Очилиши керак бўлган функциялар",
  copy: "Нусха олиш", copied: "Нусха олинди",
  saveCheck: "Сақлаш ва текшириш", check: "Текшириш", saved: "Сақланди",
  st: {
    ok: "Уланган — {server} ({at})",
    closed: "Уланган — {server} ({at}), лекин калитга очилмаган: {what}",
    none: "Калит киритилмаган — модул эгаси берган tk_… калитни шу ерга қўйинг",
    never: "Калит сақланган, лекин ҳали текширилмаган",
    failed: "Текширув ўтмади ({at}): {why}",
    checking: "Технологлар модули сўралмоқда…",
  },
  e: {
    no_key: "калит йўқ ёки нотўғри (401)",
    forbidden: "калит рад этилди ёки calls:create очилмаган (403)",
    timeout: "сервер жавоб бермади", network: "серверга уланиб бўлмади",
    unavailable: "сервер ишламаяпти (5xx)", http: "кутилмаган жавоб", bad_json: "жавоб JSON эмас",
    other: "номаълум хато",
  },
  resultTitle: "Ячейкалар", resultSub: "Лидерли Учтепа ячейкалари Технологлар модулида",
  directions: "Йўналишлар", ours: "Бизнинг ячейкалар", found: "Модулда бор", missing: "Модулда йўқ",
  missingList: "Модулда йўқ — бу ячейкалардан чақириб бўлмайди",
  renamed: "Модул бошқача ёзади", loadErr: "Созламаларни юклаб бўлмади",
};

const ru = {
  title: "Подключение к модулю технологов",
  server: "Сервер", test: "Тест", prod: "Рабочий",
  key: "API-ключ (X-Api-Key)", secret: "Секрет callback (X-Callback-Secret)",
  callback: "Адрес callback", perms: "Функции, которые нужно открыть",
  copy: "Копировать", copied: "Скопировано",
  saveCheck: "Сохранить и проверить", check: "Проверить", saved: "Сохранено",
  st: {
    ok: "Подключено — {server} ({at})",
    closed: "Подключено — {server} ({at}), но ключу не открыто: {what}",
    none: "Ключ не введён — вставьте ключ tk_…, выданный владельцем модуля",
    never: "Ключ сохранён, но ещё не проверен",
    failed: "Проверка не прошла ({at}): {why}",
    checking: "Запрос к модулю технологов…",
  },
  e: {
    no_key: "ключа нет или он неверный (401)",
    forbidden: "ключ отклонён или calls:create не открыт (403)",
    timeout: "сервер не ответил", network: "не удалось подключиться к серверу",
    unavailable: "сервер недоступен (5xx)", http: "неожиданный ответ", bad_json: "ответ не JSON",
    other: "неизвестная ошибка",
  },
  resultTitle: "Ячейки", resultSub: "Ячейки Учтепы с лидером в модуле технологов",
  directions: "Направления", ours: "Наши ячейки", found: "Есть в модуле", missing: "Нет в модуле",
  missingList: "Нет в модуле — из этих ячеек вызвать нельзя",
  renamed: "Модуль пишет иначе", loadErr: "Не удалось загрузить настройки",
};

const en = {
  title: "Connection to the Technologists module",
  server: "Server", test: "Test", prod: "Production",
  key: "API key (X-Api-Key)", secret: "Callback secret (X-Callback-Secret)",
  callback: "Callback address", perms: "Functions to open",
  copy: "Copy", copied: "Copied",
  saveCheck: "Save and check", check: "Check", saved: "Saved",
  st: {
    ok: "Connected — {server} ({at})",
    closed: "Connected — {server} ({at}), but not open to the key: {what}",
    none: "No key yet — paste the tk_… key the module's owner issued",
    never: "Key saved, not checked yet",
    failed: "Check failed ({at}): {why}",
    checking: "Asking the Technologists module…",
  },
  e: {
    no_key: "no key or a wrong one (401)",
    forbidden: "key refused or calls:create not open (403)",
    timeout: "the server did not answer", network: "could not reach the server",
    unavailable: "the server is down (5xx)", http: "an unexpected answer", bad_json: "the answer is not JSON",
    other: "an unknown error",
  },
  resultTitle: "Cells", resultSub: "Uchtepa cells with a leader, in the Technologists module",
  directions: "Directions", ours: "Our cells", found: "In the module", missing: "Not in the module",
  missingList: "Not in the module — these cells cannot call",
  renamed: "The module spells it differently", loadErr: "Could not load the settings",
};

export const TXT = { uz, uz_cyrl, ru, en };
export function useTechCallsText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
