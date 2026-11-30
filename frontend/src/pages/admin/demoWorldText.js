// «Demo brigadir» (/panel/demo) — the words in the four platform languages,
// beside the page (the «Audit paneli» pattern). docs/demo-brigadir.md.
import { useLang } from "../../context/LangContext";

export const fill = (s, vars) =>
  String(s ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const uz = {
  title: "Demo brigadir",
  st: {
    ready: "Tayyor — {at} da yaratilgan",
    stale: "Production jadvallari o'zgargan — keyingi yangilanishda qayta yaratiladi",
    none: "Yaratilmagan",
    working: "Yaratilmoqda…",
  },
  login: "Login", password: "Parol", copy: "Nusxa olish", copied: "Nusxa olindi",
  rebuild: "Qayta yaratish", create: "Yaratish", remove: "O'chirish",
  open: "Shu yerda ochish",
  rebuildQ: "Demo ma'lumotlari qayta yaratilsinmi?",
  rebuildMsg: "Demo brigadirda qilingan barcha o'zgarishlar o'chadi, ma'lumotlar bugungi kundan qayta yaratiladi.",
  removeQ: "Demo brigadir o'chirilsinmi?",
  removeMsg: "Demo login ishlamay qoladi. «Yaratish» bilan istalgan vaqtda qaytariladi.",
  done: "Demo ma'lumotlari yaratildi", removed: "Demo brigadir o'chirildi",
  e: { busy: "Hozir boshqa yaratish ketyapti — birozdan keyin", other: "Bajarib bo'lmadi" },
  loadErr: "Holatni yuklab bo'lmadi",
};

const uz_cyrl = {
  title: "Демо бригадир",
  st: {
    ready: "Тайёр — {at} да яратилган",
    stale: "Production жадваллари ўзгарган — кейинги янгиланишда қайта яратилади",
    none: "Яратилмаган",
    working: "Яратилмоқда…",
  },
  login: "Логин", password: "Парол", copy: "Нусха олиш", copied: "Нусха олинди",
  rebuild: "Қайта яратиш", create: "Яратиш", remove: "Ўчириш",
  open: "Шу ерда очиш",
  rebuildQ: "Демо маълумотлари қайта яратилсинми?",
  rebuildMsg: "Демо бригадирда қилинган барча ўзгаришлар ўчади, маълумотлар бугунги кундан қайта яратилади.",
  removeQ: "Демо бригадир ўчирилсинми?",
  removeMsg: "Демо логин ишламай қолади. «Яратиш» билан исталган вақтда қайтарилади.",
  done: "Демо маълумотлари яратилди", removed: "Демо бригадир ўчирилди",
  e: { busy: "Ҳозир бошқа яратиш кетяпти — бироздан кейин", other: "Бажариб бўлмади" },
  loadErr: "Ҳолатни юклаб бўлмади",
};

const ru = {
  title: "Демо бригадир",
  st: {
    ready: "Готово — создано {at}",
    stale: "Таблицы production изменились — пересоздастся при следующем обновлении",
    none: "Не создано",
    working: "Создаётся…",
  },
  login: "Логин", password: "Пароль", copy: "Копировать", copied: "Скопировано",
  rebuild: "Пересоздать", create: "Создать", remove: "Удалить",
  open: "Открыть здесь",
  rebuildQ: "Пересоздать демо-данные?",
  rebuildMsg: "Всё, что сделано в демо-бригадире, будет стёрто, данные создадутся заново от сегодняшнего дня.",
  removeQ: "Удалить демо-бригадира?",
  removeMsg: "Демо-логин перестанет работать. Вернуть можно в любой момент кнопкой «Создать».",
  done: "Демо-данные созданы", removed: "Демо-бригадир удалён",
  e: { busy: "Уже идёт другое создание — попробуйте чуть позже", other: "Не удалось выполнить" },
  loadErr: "Не удалось загрузить состояние",
};

const en = {
  title: "Demo brigadir",
  st: {
    ready: "Ready — built {at}",
    stale: "Production's tables changed — it is rebuilt on the next update",
    none: "Not built",
    working: "Building…",
  },
  login: "Login", password: "Password", copy: "Copy", copied: "Copied",
  rebuild: "Rebuild", create: "Build", remove: "Remove",
  open: "Open here",
  rebuildQ: "Rebuild the demo data?",
  rebuildMsg: "Everything done in the demo brigadir is erased, and the data is built again from today.",
  removeQ: "Remove the demo brigadir?",
  removeMsg: "The demo login stops working. «Build» brings it back at any time.",
  done: "Demo data built", removed: "Demo brigadir removed",
  e: { busy: "Another build is running — try again shortly", other: "Could not do it" },
  loadErr: "Could not load the status",
};

export const TXT = { uz, uz_cyrl, ru, en };

export function useDemoText() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}
