// «Kaizen ilovasi» (/panel/kaizen) — the words in the four platform languages,
// beside the page (docs/kaizen.md).
import { useLang } from "../../context/LangContext";

const uz = {
  title: "safia-kaizen.uz ga ulanish", address: "Manzil", key: "Kalit (IMS_API_KEY)",
  saveCheck: "Saqlash va o'qish", check: "Hozir o'qish", cleared: "Kalit o'chirildi",
  none: "Kalit kiritilmagan", never: "Hali o'qilmagan", checking: "safia-kaizen.uz o'qilmoqda…",
  ok: "Ulangan — {n} ta loyiha ({at})", failed: "O'qib bo'lmadi ({at}): {why}",
  types: { "kaizen": "Kaizen", "seasonal-production": "Ishlab chiqarish", "seasonal-retail": "Chakana savdo" },
  e: {
    key_unreadable: "saqlangan kalit ochilmadi — qayta kiriting",
    off: "Kaizen serverida IMS_API_KEY kiritilmagan",
    unauthorized: "kalit qabul qilinmadi", forbidden: "kalitga ruxsat yo'q",
    not_found: "Kaizen ilovasida bu manzil hali yo'q", rate_limited: "so'rovlar juda ko'p",
    unavailable: "safia-kaizen.uz javob bermayapti", network: "safia-kaizen.uz ga ulanib bo'lmadi",
    timeout: "javob o'z vaqtida kelmadi", redirect: "boshqa manzilga yo'naltirildi — kalit yuborilmadi",
    shape: "javob kutilgan ko'rinishda emas", busy: "hozir o'qilmoqda", other: "noma'lum xato",
  },
  loadErr: "Sozlamalarni yuklab bo'lmadi",
};

const uz_cyrl = {
  title: "safia-kaizen.uz га уланиш", address: "Манзил", key: "Калит (IMS_API_KEY)",
  saveCheck: "Сақлаш ва ўқиш", check: "Ҳозир ўқиш", cleared: "Калит ўчирилди",
  none: "Калит киритилмаган", never: "Ҳали ўқилмаган", checking: "safia-kaizen.uz ўқилмоқда…",
  ok: "Уланган — {n} та лойиҳа ({at})", failed: "Ўқиб бўлмади ({at}): {why}",
  types: { "kaizen": "Кайзен", "seasonal-production": "Ишлаб чиқариш", "seasonal-retail": "Чакана савдо" },
  e: {
    key_unreadable: "сақланган калит очилмади — қайта киритинг",
    off: "Kaizen серверида IMS_API_KEY киритилмаган",
    unauthorized: "калит қабул қилинмади", forbidden: "калитга рухсат йўқ",
    not_found: "Kaizen иловасида бу манзил ҳали йўқ", rate_limited: "сўровлар жуда кўп",
    unavailable: "safia-kaizen.uz жавоб бермаяпти", network: "safia-kaizen.uz га уланиб бўлмади",
    timeout: "жавоб ўз вақтида келмади", redirect: "бошқа манзилга йўналтирилди — калит юборилмади",
    shape: "жавоб кутилган кўринишда эмас", busy: "ҳозир ўқилмоқда", other: "номаълум хато",
  },
  loadErr: "Созламаларни юклаб бўлмади",
};

const ru = {
  title: "Подключение к safia-kaizen.uz", address: "Адрес", key: "Ключ (IMS_API_KEY)",
  saveCheck: "Сохранить и прочитать", check: "Прочитать сейчас", cleared: "Ключ удалён",
  none: "Ключ не введён", never: "Ещё не читали", checking: "Читаем safia-kaizen.uz…",
  ok: "Подключено — проектов: {n} ({at})", failed: "Не удалось прочитать ({at}): {why}",
  types: { "kaizen": "Кайзен", "seasonal-production": "Производство", "seasonal-retail": "Розница" },
  e: {
    key_unreadable: "сохранённый ключ не открывается — введите заново",
    off: "на сервере Kaizen не задан IMS_API_KEY",
    unauthorized: "ключ не принят", forbidden: "у ключа нет доступа",
    not_found: "в приложении Kaizen этого адреса ещё нет", rate_limited: "слишком много запросов",
    unavailable: "safia-kaizen.uz не отвечает", network: "не удалось соединиться с safia-kaizen.uz",
    timeout: "ответ не пришёл вовремя", redirect: "перенаправление на другой адрес — ключ не отправлен",
    shape: "ответ не того вида", busy: "уже читаем", other: "неизвестная ошибка",
  },
  loadErr: "Не удалось загрузить настройки",
};

const en = {
  title: "Connection to safia-kaizen.uz", address: "Address", key: "Key (IMS_API_KEY)",
  saveCheck: "Save and read", check: "Read now", cleared: "Key removed",
  none: "No key entered", never: "Not read yet", checking: "Reading safia-kaizen.uz…",
  ok: "Connected — {n} projects ({at})", failed: "Could not read ({at}): {why}",
  types: { "kaizen": "Kaizen", "seasonal-production": "Production", "seasonal-retail": "Retail" },
  e: {
    key_unreadable: "the saved key cannot be opened — enter it again",
    off: "IMS_API_KEY is not set on the Kaizen server",
    unauthorized: "the key was not accepted", forbidden: "the key has no access",
    not_found: "the Kaizen app does not have this address yet", rate_limited: "too many requests",
    unavailable: "safia-kaizen.uz is not answering", network: "could not reach safia-kaizen.uz",
    timeout: "the answer did not come in time", redirect: "redirected elsewhere — the key was not sent",
    shape: "the answer does not look as expected", busy: "already reading", other: "unknown error",
  },
  loadErr: "Could not load the settings",
};

const TXT = { uz, uz_cyrl, ru, en };

export function useKaizenAdminText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
