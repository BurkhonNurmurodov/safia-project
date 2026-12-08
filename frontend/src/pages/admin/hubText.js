// «Hub» (/panel/hub) — the words in the four platform languages, beside the
// page (the /panel/sdpanel pattern). The task sync with the food-safety Hub
// (docs/hub-sync.md).
import { useLang } from "../../context/LangContext";

export const fill = (s, vars) =>
  String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const uz = {
  oursTitle: "Bizning tomon",
  ourUrl: "Bizning manzil",
  keyA: "Kalit A (Hub → IMS)",
  keyNext: "Keyingi kalit A",
  copy: "Nusxa olish", copied: "Nusxa olindi", copyFailed: "Nusxa olinmadi",
  rotate: "Kalitni almashtirish", promote: "Yangisiga o'tish", cancel: "Bekor qilish",
  promoteTitle: "Eski kalit A o'chirilsinmi?",
  promoteMsg: "Hub eski kalit bilan endi murojaat qila olmaydi. Hub jamoasi yangi kalitni kiritganiga ishonch hosil qiling.",
  lastIn: "Hubning oxirgi murojaati: {at} · {path}",
  lastInNever: "Hub hali murojaat qilmagan",
  hubTitle: "Hub tomoni",
  base: "Hub manzili",
  keyB: "Kalit B (IMS → Hub)",
  keyBUnreadable: "Saqlangan kalitni ochib bo'lmadi — qayta kiriting",
  save: "Saqlash", saved: "Saqlandi",
  testTitle: "Ulanish testi", test: "Tekshirish",
  testing: "Hubga murojaat qilinmoqda…", saveFirst: "Avval saqlang", never: "Hali tekshirilmagan",
  lastRun: "{at} · {by} · {s} s",
  r: {
    ok: "Ulandi — Hub {people} kishi va {departments} bo'limni qaytardi",
    no_base: "Hub manzili kiritilmagan",
    no_key: "Kalit B kiritilmagan",
    unreadable: "Saqlangan kalit B ochilmadi — qayta kiriting",
    unauthorized: "Hub kalit B ni qabul qilmadi",
    not_found: "Bu manzilda Hub topilmadi",
    rate_limited: "Hub so'rovlarni cheklayapti — keyinroq urinib ko'ring",
    redirect: "Hub boshqa manzilga yo'naltirdi — to'liq manzilni kiriting",
    status: "Hub kutilmagan javob qaytardi",
    shape: "Hub javobi shartnomaga mos emas",
    network: "Hubga ulanib bo'lmadi",
    timeout: "Hub o'z vaqtida javob bermadi",
  },
};

const uz_cyrl = {
  oursTitle: "Бизнинг томон",
  ourUrl: "Бизнинг манзил",
  keyA: "Калит A (Hub → IMS)",
  keyNext: "Кейинги калит A",
  copy: "Нусха олиш", copied: "Нусха олинди", copyFailed: "Нусха олинмади",
  rotate: "Калитни алмаштириш", promote: "Янгисига ўтиш", cancel: "Бекор қилиш",
  promoteTitle: "Эски калит A ўчирилсинми?",
  promoteMsg: "Hub эски калит билан энди мурожаат қила олмайди. Hub жамоаси янги калитни киритганига ишонч ҳосил қилинг.",
  lastIn: "Hubнинг охирги мурожаати: {at} · {path}",
  lastInNever: "Hub ҳали мурожаат қилмаган",
  hubTitle: "Hub томони",
  base: "Hub манзили",
  keyB: "Калит B (IMS → Hub)",
  keyBUnreadable: "Сақланган калитни очиб бўлмади — қайта киритинг",
  save: "Сақлаш", saved: "Сақланди",
  testTitle: "Уланиш тести", test: "Текшириш",
  testing: "Hubга мурожаат қилинмоқда…", saveFirst: "Аввал сақланг", never: "Ҳали текширилмаган",
  lastRun: "{at} · {by} · {s} с",
  r: {
    ok: "Уланди — Hub {people} киши ва {departments} бўлимни қайтарди",
    no_base: "Hub манзили киритилмаган",
    no_key: "Калит B киритилмаган",
    unreadable: "Сақланган калит B очилмади — қайта киритинг",
    unauthorized: "Hub калит B ни қабул қилмади",
    not_found: "Бу манзилда Hub топилмади",
    rate_limited: "Hub сўровларни чекламоқда — кейинроқ уриниб кўринг",
    redirect: "Hub бошқа манзилга йўналтирди — тўлиқ манзилни киритинг",
    status: "Hub кутилмаган жавоб қайтарди",
    shape: "Hub жавоби шартномага мос эмас",
    network: "Hubга уланиб бўлмади",
    timeout: "Hub ўз вақтида жавоб бермади",
  },
};

const ru = {
  oursTitle: "Наша сторона",
  ourUrl: "Наш адрес",
  keyA: "Ключ A (Hub → IMS)",
  keyNext: "Следующий ключ A",
  copy: "Копировать", copied: "Скопировано", copyFailed: "Не скопировано",
  rotate: "Сменить ключ", promote: "Перейти на новый", cancel: "Отменить",
  promoteTitle: "Отключить старый ключ A?",
  promoteMsg: "Hub больше не сможет обращаться со старым ключом. Убедитесь, что команда Hub уже ввела новый.",
  lastIn: "Последнее обращение Hub: {at} · {path}",
  lastInNever: "Hub ещё не обращался",
  hubTitle: "Сторона Hub",
  base: "Адрес Hub",
  keyB: "Ключ B (IMS → Hub)",
  keyBUnreadable: "Сохранённый ключ не открывается — введите заново",
  save: "Сохранить", saved: "Сохранено",
  testTitle: "Проверка связи", test: "Проверить",
  testing: "Обращаемся к Hub…", saveFirst: "Сначала сохраните", never: "Ещё не проверялось",
  lastRun: "{at} · {by} · {s} с",
  r: {
    ok: "Связь есть — Hub вернул {people} чел. и {departments} отд.",
    no_base: "Адрес Hub не указан",
    no_key: "Ключ B не указан",
    unreadable: "Сохранённый ключ B не открывается — введите заново",
    unauthorized: "Hub не принял ключ B",
    not_found: "По этому адресу Hub не найден",
    rate_limited: "Hub ограничивает запросы — попробуйте позже",
    redirect: "Hub перенаправил на другой адрес — укажите полный адрес",
    status: "Hub ответил неожиданно",
    shape: "Ответ Hub не соответствует договору",
    network: "Не удалось связаться с Hub",
    timeout: "Hub не ответил вовремя",
  },
};

const en = {
  oursTitle: "Our side",
  ourUrl: "Our address",
  keyA: "Key A (Hub → IMS)",
  keyNext: "Next key A",
  copy: "Copy", copied: "Copied", copyFailed: "Not copied",
  rotate: "Change the key", promote: "Switch to the new key", cancel: "Cancel",
  promoteTitle: "Turn off the old key A?",
  promoteMsg: "The Hub can no longer call us with the old key. Make sure the Hub team has entered the new one.",
  lastIn: "The Hub's last call: {at} · {path}",
  lastInNever: "The Hub has not called yet",
  hubTitle: "The Hub's side",
  base: "The Hub's address",
  keyB: "Key B (IMS → Hub)",
  keyBUnreadable: "The stored key can't be opened — enter it again",
  save: "Save", saved: "Saved",
  testTitle: "Connection test", test: "Test",
  testing: "Calling the Hub…", saveFirst: "Save first", never: "Not tested yet",
  lastRun: "{at} · {by} · {s} s",
  r: {
    ok: "Connected — the Hub returned {people} people and {departments} departments",
    no_base: "The Hub's address is not set",
    no_key: "Key B is not set",
    unreadable: "The stored key B can't be opened — enter it again",
    unauthorized: "The Hub refused key B",
    not_found: "No Hub at this address",
    rate_limited: "The Hub is limiting requests — try again later",
    redirect: "The Hub redirected elsewhere — enter the full address",
    status: "The Hub gave an unexpected answer",
    shape: "The Hub's answer does not match the contract",
    network: "Could not reach the Hub",
    timeout: "The Hub did not answer in time",
  },
};

const TXT = { uz, uz_cyrl, ru, en };

export function useHubText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
