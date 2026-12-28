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
  people: {
    title: "Odamlar: Verifix va profil", total: "{n} kishi",
    sub: "Kaizen ilovasi shaxsni faqat ismi bilan yuboradi. Ism Verifix'dagi bitta xodimga to'g'ri kelsa, shaxs unga va u orqali o'z profiliga bog'lanadi.",
    full: "Verifix va profil", vfx: "Faqat Verifix", none: "Bog'lanmagan",
    listTitle: "To'liq bog'lanmaganlar", allTied: "Hamma Verifix'ga va o'z profiliga bog'langan", empty: "Loyihalarda hali hech kimning nomi yo'q",
    col: { name: "Kaizen ilovasidagi ism", where: "Loyihalarda", state: "Holat", vfx: "Verifix'dagi xodim" },
    field: { responsible: "Rahbar", co_leader: "Ikkinchi rahbar", orderer: "Buyurtmachi", shift_manager: "Smena menejeri", supervisor: "Brigadir", trackers: "Kuzatuvchi" },
    how: { unknown: "Verifix'da topilmadi", namesakes: "Bir nechta adash bor", hand: "Qo'lda bog'langan", noProfile: "IMS profili yo'q" },
    pick: "Verifix'dan tanlash", search: "Ism bo'yicha qidirish…", type: "Kamida 2 ta harf yozing", searching: "Qidirilmoqda…", notFound: "Topilmadi",
    left: "ishdan bo'shagan", untie: "Uzish", tied: "Verifix'ga bog'landi", untied: "Bog'lanish olib tashlandi", failed: "Saqlab bo'lmadi", loadErr: "Ro'yxatni yuklab bo'lmadi",
  },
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
  people: {
    title: "Одамлар: Verifix ва профил", total: "{n} киши",
    sub: "Kaizen иловаси шахсни фақат исми билан юборади. Исм Verifix'даги битта ходимга тўғри келса, шахс унга ва у орқали ўз профилига боғланади.",
    full: "Verifix ва профил", vfx: "Фақат Verifix", none: "Боғланмаган",
    listTitle: "Тўлиқ боғланмаганлар", allTied: "Ҳамма Verifix'га ва ўз профилига боғланган", empty: "Лойиҳаларда ҳали ҳеч кимнинг номи йўқ",
    col: { name: "Kaizen иловасидаги исм", where: "Лойиҳаларда", state: "Ҳолат", vfx: "Verifix'даги ходим" },
    field: { responsible: "Раҳбар", co_leader: "Иккинчи раҳбар", orderer: "Буюртмачи", shift_manager: "Смена менежери", supervisor: "Бригадир", trackers: "Кузатувчи" },
    how: { unknown: "Verifix'да топилмади", namesakes: "Бир нечта адаш бор", hand: "Қўлда боғланган", noProfile: "IMS профили йўқ" },
    pick: "Verifix'дан танлаш", search: "Исм бўйича қидириш…", type: "Камида 2 та ҳарф ёзинг", searching: "Қидирилмоқда…", notFound: "Топилмади",
    left: "ишдан бўшаган", untie: "Узиш", tied: "Verifix'га боғланди", untied: "Боғланиш олиб ташланди", failed: "Сақлаб бўлмади", loadErr: "Рўйхатни юклаб бўлмади",
  },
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
  people: {
    title: "Люди: Verifix и профиль", total: "{n} чел.",
    sub: "Приложение Kaizen присылает человека только по имени. Если имя совпадает с одним сотрудником в Verifix, человек привязывается к нему и через него — к своему профилю.",
    full: "Verifix и профиль", vfx: "Только Verifix", none: "Не привязаны",
    listTitle: "Привязаны не полностью", allTied: "Все привязаны к Verifix и к своему профилю", empty: "В проектах пока никто не назван",
    col: { name: "Имя в приложении Kaizen", where: "В проектах", state: "Состояние", vfx: "Сотрудник в Verifix" },
    field: { responsible: "Руководитель", co_leader: "Второй руководитель", orderer: "Заказчик", shift_manager: "Сменный менеджер", supervisor: "Бригадир", trackers: "Трекер" },
    how: { unknown: "Не найден в Verifix", namesakes: "Несколько тёзок", hand: "Привязан вручную", noProfile: "Нет профиля IMS" },
    pick: "Выбрать из Verifix", search: "Поиск по имени…", type: "Введите хотя бы 2 буквы", searching: "Ищем…", notFound: "Не найдено",
    left: "уволен", untie: "Отвязать", tied: "Привязан к Verifix", untied: "Привязка снята", failed: "Не удалось сохранить", loadErr: "Не удалось загрузить список",
  },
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
  people: {
    title: "People: Verifix and profile", total: "{n} people",
    sub: "The Kaizen app sends a person by name alone. When the name is exactly one employee in Verifix, the person is tied to them and, through them, to their own profile.",
    full: "Verifix and profile", vfx: "Verifix only", none: "Not tied",
    listTitle: "Not fully tied", allTied: "Everybody is tied to Verifix and to their own profile", empty: "The projects name nobody yet",
    col: { name: "Name in the Kaizen app", where: "In projects", state: "State", vfx: "Employee in Verifix" },
    field: { responsible: "Leader", co_leader: "Second leader", orderer: "Customer", shift_manager: "Shift manager", supervisor: "Supervisor", trackers: "Tracker" },
    how: { unknown: "Not found in Verifix", namesakes: "Several namesakes", hand: "Tied by hand", noProfile: "No IMS profile" },
    pick: "Pick from Verifix", search: "Search by name…", type: "Type at least 2 letters", searching: "Searching…", notFound: "Not found",
    left: "no longer employed", untie: "Untie", tied: "Tied to Verifix", untied: "Tie removed", failed: "Could not save", loadErr: "Could not load the list",
  },
};

const TXT = { uz, uz_cyrl, ru, en };

export function useKaizenAdminText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
