"""The external read API's manual, in the platform's four languages.

ONE document: `manual(lang)` hands `assistant_documents` its blocks, which
lays them out as the PDF or the Markdown file the «API» page offers
(routers/api_tokens.py). The structure (endpoints, field names, types, the
example) is written once here; only the words are per language. A field
added to /cells · /teams · /production · /attendance gets a row in `_FIELDS` and a line
in each `_S` in the SAME change (tests/test_ext_api.py fails otherwise); the
equipment register's rows follow its columns by themselves (`_rows`).
"""
from __future__ import annotations

BASE_URL = "https://production.safiacorporate.uz/api/ext/v1"
EXAMPLE = f'curl -H "Authorization: Bearer sfx_..."\n  "{BASE_URL}/production?date=2026-11-09&cell=9422"'
EXAMPLE_EQUIPMENT = f'curl -H "Authorization: Bearer sfx_..."\n  "{BASE_URL}/equipment"'
# The «API» page's tabs, one manual each: /cells · /teams · /production · /attendance, and /equipment.
from app.routers import ext_api
from app.services.api_tokens import APIS

PARTS = tuple(APIS)   # one manual per tab of the «API» page

# section → [(field, type, key of its meaning in _S)]
_FIELDS = {
    "cells": [("code", "string", "f_code"), ("sap_code", "string", "f_sap"),
              ("group", "string | null", "f_group"), ("leader", "string | null", "f_leader"),
              ("brigadir", "string | null", "f_brigadir"), ("shift", "1 | 2 | null", "f_shift")],
    "teams": [("code", "string", "f_code"), ("verifix_name", "string | null", "f_team_vfx"),
              ("ims_name", "string | null", "f_team_ims"), ("brigadir", "string | null", "f_team_brig"),
              ("shift", "1 | 2 | null", "f_shift"), ("working", "boolean", "f_team_work"),
              ("closed", "boolean", "f_team_closed")],
    "production": [("code, sap_code, group", "", "f_same"),
                   ("plan_minutes", "number | null", "f_plan_min"),
                   ("fact_minutes", "number | null", "f_fact_min"),
                   ("skus", "array", "f_skus")],
    "sku": [("sap_code", "string | null", "f_sku_sap"), ("name", "string", "f_sku_name"),
            ("unit", "string | null", "f_sku_unit"), ("plan", "number", "f_sku_plan"),
            ("fact", "number", "f_sku_fact"), ("plan_minutes", "number", "f_sku_min"),
            ("shared", "boolean", "f_sku_shared"), ("containers", "object", "f_sku_cont")],
    "attendance": [("code", "string", "f_code"), ("workers", "array", "f_workers"),
                   ("employee_id", "string | null", "f_emp"), ("name", "string", "f_name"),
                   ("job", "string | null", "f_job"), ("clock_in", "string | null", "f_in"),
                   ("clock_out", "string | null", "f_out")],
}

# The equipment register's rows are READ off the door's own columns
# (`ext_api.EQUIPMENT_FIELDS` = the register's form), so a column added, renamed
# or removed on «Uskunalar» is documented the moment it is served: in words of
# its own where `_EQ_WORDS` names them, else `f_eq_any`. Every register column
# is text (models.Equipment), blank = null.
_EQ_TYPE = {"id": "integer", "status": "a | b | c | null"}
_EQ_WORDS = {"id": "f_eq_id", "name_real": "f_eq_real", "name_doc": "f_eq_doc", "serial": "f_eq_serial",
             "status": "f_eq_status", "inv_code": "f_eq_inv", "department": "f_eq_dept",
             "brigadir": "f_eq_brigadir", "leader": "f_eq_leader", "cell_code": "f_eq_cell",
             "responsible": "f_eq_resp", "responsible_id": "f_eq_resp_id",
             "responsible2": "f_eq_resp2", "responsible2_id": "f_eq_resp2_id",
             "times1": "f_eq_times1", "times2": "f_eq_times2",
             "cell_brigadir": "f_eq_cell_brig", "cell_leader": "f_eq_cell_lead",
             "cell_department": "f_eq_cell_dept"}


def _rows(key: str) -> list[tuple[str, str, str]]:
    """A section's [(field, type, key of its meaning in _S)]."""
    if key != "equipment":
        return _FIELDS[key]
    return [(c, _EQ_TYPE.get(c, "string | null"), _EQ_WORDS.get(c, "f_eq_any"))
            for c in ext_api.EQUIPMENT_FIELDS]

_S = {
    "en": {
        "title": "Safia IMS — external API manual",
        "subtitle": "Read-only access to cells, teams, plans, SKUs, attendance and equipment",
        "h_what": "What it is",
        "what": "Five read-only requests return the production cells, every team with its names and "
                "whether it works today, each cell's plan and SKUs for a date, the workers' clock-in and clock-out times for a date, and the "
                "equipment register. Nothing can "
                "be changed through this API. Answers are JSON.",
        "h_token": "Getting a token",
        "token": ["Open the «API» page in Safia IMS. It opens once an admin gives your profile an API.",
                  "Press «Create token», name it after the system that will use it, pick the endpoints it opens and how long it lives.",
                  "Copy the token. You can copy it again later on the same page.",
                  "Keep it like a password. If it leaks, revoke it on the same page and make a new one."],
        "h_call": "Making a request",
        "base": f"Base address: {BASE_URL}",
        "header": "Send the token with every request in the header «Authorization: Bearer <token>». Example:",
        "h_params": "Parameters",
        "cols_p": ["Parameter", "Value", "Meaning"],
        "p_date": "The day. Not accepted by /teams. Left out = today (Tashkent time). A night shift belongs to the day it started.",
        "p_cell": "One cell's Verifix code. Left out = every cell. Not accepted by /cells and /teams.",
        "cols_f": ["Field", "Type", "Meaning"],
        "cells": "The cells standing on that day that carry a SAP code.",
        "teams": "Every team (cell) of the platform today, the closed ones too, with its name in Verifix and in the IMS and whether it works. It takes no parameters. Today runs from 08:00 to 08:00.",
        "production": "Each cell's plan for the day and its SKUs. Only SKUs with a plan or a fact that day are listed.",
        "sku_cap": "Each entry of «skus»",
        "attendance": "Each cell's workers and their clock times. Times look like 2026-11-09T07:53+05:00.",
        "f_code": "The cell's Verifix code — the key of a cell everywhere.",
        "f_sap": "The SAP work centre. Not unique: several cells may share one.",
        "f_group": "The letter that tells apart cells sharing one SAP code; null when the cell has none.",
        "f_leader": "The cell's leader on that day.",
        "f_brigadir": "The brigadir whose unit the cell stands in on that day.",
        "f_shift": "The unit's shift.",
        "f_team_vfx": "The team's name exactly as Verifix writes it, usually with the code in front. null = not linked to a Verifix subdivision.",
        "f_team_ims": "The team's name in the IMS, in Russian (another language when there is no Russian one). The IMS takes it from Verifix without the code, so the two are usually alike. null = no name.",
        "f_team_brig": "The brigadir whose unit the team stands in; null = none.",
        "f_team_work": "true = at least one of the team's products has a plan above 0 today, as «Ishlayapti» on the «Yacheykalar» page. false = no plan today: people may still be at work, for example in a washing team with no SAP code.",
        "f_team_closed": "true = the team is archived in the IMS; it is never working.",
        "f_same": "As in /cells.",
        "f_plan_min": "The cell's planned work for the day, in minutes. null = no plan reaches the cell (not zero).",
        "f_fact_min": "The work done, in minutes.",
        "f_skus": "The cell's SKUs for the day (see the next table).",
        "f_sku_sap": "The SKU's SAP code.",
        "f_sku_name": "The SKU's name.",
        "f_sku_unit": "What the quantities are counted in (dona, kg ...).",
        "f_sku_plan": "Planned quantity.",
        "f_sku_fact": "Produced quantity.",
        "f_sku_min": "Planned minutes for this SKU.",
        "f_sku_shared": "true = the line belongs to every cell of the work centre and is listed under each "
                        "with its whole quantity. Do not add such lines up across cells.",
        "f_sku_cont": "The containers the day's plan needs, by type: yellow (rectangular yellow container), "
                      "round (round yellow container), grey (grey container), bucket, box (yellow box). Each is "
                      "{capacity, count}: capacity = how many fit, in the SKU's unit; count = plan ÷ capacity, "
                      "rounded up (null without a plan). A type with no capacity entered is left out; {} = none entered.",
        "f_workers": "The cell's workers (the fields below).",
        "f_emp": "The worker's Verifix id. null on a day already closed.",
        "f_name": "Full name.",
        "f_job": "Job title.",
        "f_in": "Clock-in. null = did not come (yet).",
        "f_out": "Clock-out. null = still inside, or no check-out recorded.",
        "equipment": "The «Uskunalar» equipment register, every row, as kept on that page. "
                     "It takes no parameters.",
        "f_eq_id": "The row's number in the register — the stable key (serial and INV code are often blank).",
        "f_eq_real": "The name the floor uses. At least one of the two names is present.",
        "f_eq_doc": "The name on the documents.",
        "f_eq_serial": "Serial number, as written on the machine.",
        "f_eq_status": "Condition grade letter, as on the «Uskunalar» page.",
        "f_eq_inv": "Inventory (INV) code.",
        "f_eq_dept": "Department where it stands.",
        "f_eq_brigadir": "Responsible brigadir.",
        "f_eq_leader": "Responsible leader.",
        "f_eq_cell": "Responsible cell's Verifix code — or two, shift 1 then shift 2 («9412, 9423»).",
        "f_eq_cell_brig": "Brigadir of the linked cell(s) today, as the platform names them (follows Verifix); null when cell_code names no platform cell.",
        "f_eq_cell_lead": "Leader of the linked cell(s) today, as the platform names them (follows Verifix); null when not linked or the cell has no leader.",
        "f_eq_cell_dept": "Department (bo'lim) of the linked cell(s) on the platform — the room, its number, block and floor, in Uzbek («Keks bo'limi · A blok · 2-qavat»); null when not linked or the cell has no bo'lim.",
        "f_eq_resp": "Responsible person's full name.",
        "f_eq_resp_id": "That person's Verifix id; null when the name was typed by hand or nobody is set.",
        "f_eq_resp2": "Responsible person of shift 2 (night), full name; «responsible» is shift 1's.",
        "f_eq_resp2_id": "That person's Verifix id; null when nobody is set.",
        "f_eq_times1": "Shift 1's three cleanliness-photo rounds as time windows, «08:00-10:00, 12:00-14:00, 16:00-18:00»; null when the machine has none of its own and follows the default windows.",
        "f_eq_times2": "The same for shift 2.",
        "f_eq_any": "A column of the «Uskunalar» register, as the page shows it; blank = null.",
        "subtitle_production": "Read-only access to cells, teams, plans, SKUs and attendance",
        "subtitle_equipment": "Read-only access to the «Uskunalar» equipment register",
        "what_production": "Four read-only requests return the production cells, every team with its names and "
                           "whether it works today, each cell's plan and SKUs for a date, and the workers' clock-in and clock-out times for a date. Nothing can "
                           "be changed through this API. Answers are JSON.",
        "what_equipment": "One read-only request returns the «Uskunalar» equipment register as it is kept on "
                          "that page. Nothing can be changed through this API. Answers are JSON.",
        "rule_equipment": "The equipment register changes whenever it is edited on its page: ask again for fresh data.",
        "h_errors": "Errors",
        "cols_e": ["Status", "Code", "What to do"],
        "e_400": "Write the date as YYYY-MM-DD.",
        "e_401": "The token is missing, wrong, expired or revoked. Make a new one on the «API» page.",
        "e_403": "The token does not open this endpoint: it was not chosen when the token was made, or the owner's profile no longer has this API. Ask an admin.",
        "e_429": "Too many wrong tokens from your address. Wait ten minutes.",
        "h_rules": "Rules",
        "rules": ["A token lives 30, 90 or 365 days, or never expires if made so; an expired one is replaced by a new one.",
                  "A token opens only the endpoints chosen when it was made, and only while its owner's profile has their API on the «API» page.",
                  "Today's data changes during the day: plans are typed in, people clock in and out. Ask again for fresh figures.",
                  "A closed day answers from the brigadir's closed record; an open day answers live from Verifix.",
                  "Passport and personal identification numbers are never returned."],
    },
    "ru": {
        "title": "Safia IMS — руководство по внешнему API",
        "subtitle": "Доступ только для чтения: ячейки, команды, планы, SKU, посещаемость и оборудование",
        "h_what": "Что это",
        "what": "Пять запросов только для чтения возвращают производственные ячейки, все команды с их "
                "названиями и тем, работают ли они сегодня, план и SKU каждой ячейки на дату, время прихода и ухода сотрудников на дату и реестр оборудования. "
                "Через этот API ничего "
                "нельзя изменить. Ответы приходят в формате JSON.",
        "h_token": "Как получить токен",
        "token": ["Откройте страницу «API» в Safia IMS. Она открывается, когда администратор даёт вашему профилю API.",
                  "Нажмите «Создать токен», назовите его по системе, которая будет им пользоваться, выберите эндпоинты, которые он открывает, и срок действия.",
                  "Скопируйте токен. Позже его можно скопировать снова на той же странице.",
                  "Храните его как пароль. Если он утёк, отзовите его на той же странице и создайте новый."],
        "h_call": "Как отправить запрос",
        "base": f"Базовый адрес: {BASE_URL}",
        "header": "Передавайте токен в каждом запросе в заголовке «Authorization: Bearer <токен>». Пример:",
        "h_params": "Параметры",
        "cols_p": ["Параметр", "Значение", "Смысл"],
        "p_date": "День. В /teams не принимается. Не указан = сегодня (время Ташкента). Ночная смена относится ко дню, в который она началась.",
        "p_cell": "Код Verifix одной ячейки. Не указан = все ячейки. В /cells и /teams не принимается.",
        "cols_f": ["Поле", "Тип", "Смысл"],
        "cells": "Ячейки, действующие в этот день и имеющие код SAP.",
        "teams": "Все команды (ячейки) платформы на сегодня, включая закрытые: название в Verifix, название в IMS и работает ли команда. Параметров не принимает. Сегодня — это с 08:00 до 08:00.",
        "production": "План каждой ячейки на день и её SKU. В списке только SKU, у которых в этот день есть план или факт.",
        "sku_cap": "Каждый элемент «skus»",
        "attendance": "Сотрудники каждой ячейки и время их отметок. Время выглядит так: 2026-11-09T07:53+05:00.",
        "f_code": "Код Verifix ячейки — ключ ячейки везде.",
        "f_sap": "Рабочий центр SAP. Не уникален: один код может быть у нескольких ячеек.",
        "f_group": "Буква, различающая ячейки с одним кодом SAP; null, если у ячейки её нет.",
        "f_leader": "Лидер ячейки в этот день.",
        "f_brigadir": "Бригадир, в чьём подразделении ячейка стоит в этот день.",
        "f_shift": "Смена подразделения.",
        "f_team_vfx": "Название команды точно как в Verifix, обычно с кодом впереди. null = не связана с подразделением Verifix.",
        "f_team_ims": "Название команды в IMS, на русском (на другом языке, если русского нет). IMS берёт его из Verifix без кода, поэтому обычно они похожи. null = названия нет.",
        "f_team_brig": "Бригадир, в чьём подразделении стоит команда; null = нет.",
        "f_team_work": "true = хотя бы у одного продукта команды сегодня есть план больше 0, как «Ishlayapti» на странице «Yacheykalar». false = плана на сегодня нет: люди при этом могут работать, например в моечной команде без кода SAP.",
        "f_team_closed": "true = команда в архиве IMS; она никогда не работает.",
        "f_same": "Как в /cells.",
        "f_plan_min": "Плановая работа ячейки на день, в минутах. null = план до ячейки не доходит (это не ноль).",
        "f_fact_min": "Выполненная работа, в минутах.",
        "f_skus": "SKU ячейки на день (см. следующую таблицу).",
        "f_sku_sap": "Код SAP продукта.",
        "f_sku_name": "Название продукта.",
        "f_sku_unit": "Единица измерения (dona, kg ...).",
        "f_sku_plan": "Плановое количество.",
        "f_sku_fact": "Произведённое количество.",
        "f_sku_min": "Плановые минуты по этому SKU.",
        "f_sku_shared": "true = строка относится ко всем ячейкам рабочего центра и указана у каждой с полным "
                        "количеством. Не складывайте такие строки между ячейками.",
        "f_sku_cont": "Контейнеры, нужные под план дня, по типам: yellow (жёлтый прямоугольный контейнер), "
                      "round (жёлтый круглый контейнер), grey (серый контейнер), bucket (ведро), box (жёлтый ящик). "
                      "Каждый — {capacity, count}: capacity — сколько помещается, в единице SKU; count — план ÷ "
                      "вместимость с округлением вверх (null без плана). Тип без вместимости не выводится; {} = не указана.",
        "f_workers": "Сотрудники ячейки (поля ниже).",
        "f_emp": "ID сотрудника в Verifix. null для уже закрытого дня.",
        "f_name": "ФИО.",
        "f_job": "Должность.",
        "f_in": "Приход. null = не пришёл (пока).",
        "f_out": "Уход. null = ещё на месте или уход не отмечен.",
        "equipment": "Реестр оборудования «Uskunalar», все строки, как они ведутся на той странице. "
                     "Параметров не принимает.",
        "f_eq_id": "Номер строки в реестре — постоянный ключ (серийный номер и код INV часто пусты).",
        "f_eq_real": "Название, которым пользуются в цеху. Хотя бы одно из двух названий есть всегда.",
        "f_eq_doc": "Название по документам.",
        "f_eq_serial": "Серийный номер, как он написан на оборудовании.",
        "f_eq_status": "Буква категории состояния, как на странице «Uskunalar».",
        "f_eq_inv": "Инвентарный код (INV).",
        "f_eq_dept": "Отдел, где оно стоит.",
        "f_eq_brigadir": "Ответственный бригадир.",
        "f_eq_leader": "Ответственный лидер.",
        "f_eq_cell": "Код Verifix ответственной ячейки — или два: 1-я смена, затем 2-я («9412, 9423»).",
        "f_eq_cell_brig": "Бригадир связанной ячейки (ячеек) сегодня, как его называет платформа (следует за Verifix); null, если cell_code не называет ячейку платформы.",
        "f_eq_cell_lead": "Лидер связанной ячейки (ячеек) сегодня, как его называет платформа (следует за Verifix); null, если связи нет или у ячейки нет лидера.",
        "f_eq_cell_dept": "Отдел (bo'lim) связанной ячейки (ячеек) на платформе — помещение, его номер, блок и этаж, на узбекском («Keks bo'limi · A blok · 2-qavat»); null, если связи нет или у ячейки нет bo'lim.",
        "f_eq_resp": "ФИО ответственного лица.",
        "f_eq_resp_id": "ID этого человека в Verifix; null, если имя введено вручную или никто не указан.",
        "f_eq_resp2": "ФИО ответственного лица 2-й (ночной) смены; «responsible» — 1-й смены.",
        "f_eq_resp2_id": "ID этого человека в Verifix; null, если никто не указан.",
        "f_eq_times1": "Три раунда фото чистоты 1-й смены — окна времени, «08:00-10:00, 12:00-14:00, 16:00-18:00»; null, если своих нет и действуют стандартные окна.",
        "f_eq_times2": "То же для 2-й смены.",
        "f_eq_any": "Колонка реестра «Uskunalar», как на странице; пусто = null.",
        "subtitle_production": "Доступ только для чтения: ячейки, команды, планы, SKU и посещаемость",
        "subtitle_equipment": "Доступ только для чтения: реестр оборудования «Uskunalar»",
        "what_production": "Четыре запроса только для чтения возвращают производственные ячейки, все команды с их "
                           "названиями и тем, работают ли они сегодня, план и SKU каждой ячейки на дату и время прихода и ухода сотрудников на дату. Через этот API ничего "
                           "нельзя изменить. Ответы приходят в формате JSON.",
        "what_equipment": "Один запрос только для чтения возвращает реестр оборудования «Uskunalar» в том виде, "
                          "в каком он ведётся на этой странице. Через этот API ничего нельзя изменить. Ответы "
                          "приходят в формате JSON.",
        "rule_equipment": "Реестр оборудования меняется при каждой правке на его странице: запрашивайте снова, чтобы получить свежие данные.",
        "h_errors": "Ошибки",
        "cols_e": ["Статус", "Код", "Что делать"],
        "e_400": "Пишите дату в виде ГГГГ-ММ-ДД.",
        "e_401": "Токен не указан, неверен, истёк или отозван. Создайте новый на странице «API».",
        "e_403": "Токен не открывает этот эндпоинт: он не был выбран при создании токена, или у профиля владельца больше нет этого API. Обратитесь к администратору.",
        "e_429": "Слишком много неверных токенов с вашего адреса. Подождите десять минут.",
        "h_rules": "Правила",
        "rules": ["Токен действует 30, 90 или 365 дней либо бессрочно, если так выбрано при создании; вместо истёкшего создайте новый.",
                  "Токен открывает только эндпоинты, выбранные при его создании, и только пока у профиля владельца есть их API на странице «API».",
                  "Данные за сегодня меняются в течение дня: планы вносятся, люди приходят и уходят. Запрашивайте снова, чтобы получить свежие цифры.",
                  "Закрытый день отвечает из закрытой записи бригадира; открытый день — вживую из Verifix.",
                  "Паспортные данные и ПИНФЛ не возвращаются никогда."],
    },
    "uz": {
        "title": "Safia IMS — tashqi API qo'llanmasi",
        "subtitle": "Faqat o'qish uchun: yacheykalar, jamoalar, rejalar, SKU, davomat va uskunalar",
        "h_what": "Bu nima",
        "what": "Faqat o'qish uchun beshta so'rov ishlab chiqarish yacheykalarini, barcha jamoalarni "
                "nomlari va bugun ishlayotgani bilan, har bir yacheykaning "
                "sana bo'yicha rejasi va SKU ro'yxatini, xodimlarning sana bo'yicha kelish va "
                "ketish vaqtlarini hamda uskunalar reyestrini qaytaradi. Bu API orqali hech narsani o'zgartirib bo'lmaydi. "
                "Javoblar JSON formatida keladi.",
        "h_token": "Tokenni qanday olish",
        "token": ["Safia IMS'da «API» sahifasini oching. U administrator profilingizga API bergandan keyin ochiladi.",
                  "«Token yaratish» tugmasini bosing, uni ishlatadigan tizim nomi bilan nomlang, u ochadigan endpointlarni va amal qilish muddatini tanlang.",
                  "Tokenni nusxalab oling. Keyinroq uni shu sahifada yana nusxalash mumkin.",
                  "Uni parol kabi saqlang. Agar u oshkor bo'lsa, shu sahifada bekor qiling va yangisini yarating."],
        "h_call": "So'rovni qanday yuborish",
        "base": f"Asosiy manzil: {BASE_URL}",
        "header": "Tokenni har bir so'rovda «Authorization: Bearer <token>» sarlavhasida yuboring. Misol:",
        "h_params": "Parametrlar",
        "cols_p": ["Parametr", "Qiymat", "Ma'nosi"],
        "p_date": "Kun. /teams uni qabul qilmaydi. Ko'rsatilmasa = bugun (Toshkent vaqti). Tungi smena o'zi boshlangan kunga tegishli.",
        "p_cell": "Bitta yacheykaning Verifix kodi. Ko'rsatilmasa = barcha yacheykalar. /cells va /teams uni qabul qilmaydi.",
        "cols_f": ["Maydon", "Turi", "Ma'nosi"],
        "cells": "Shu kuni amalda bo'lgan va SAP kodi bor yacheykalar.",
        "teams": "Platformadagi barcha jamoalar (yacheykalar) bugungi holatda, yopilganlari ham: Verifixdagi nomi, IMSdagi nomi va ishlayotgani. Parametr qabul qilmaydi. Bugun — 08:00 dan 08:00 gacha.",
        "production": "Har bir yacheykaning shu kungi rejasi va SKU ro'yxati. Ro'yxatda faqat shu kuni rejasi yoki fakti bor SKU bo'ladi.",
        "sku_cap": "«skus» ning har bir elementi",
        "attendance": "Har bir yacheykaning xodimlari va ularning vaqtlari. Vaqt shunday ko'rinadi: 2026-11-09T07:53+05:00.",
        "f_code": "Yacheykaning Verifix kodi — yacheykaning hamma joydagi kaliti.",
        "f_sap": "SAP ish markazi. Yagona emas: bitta kod bir nechta yacheykada bo'lishi mumkin.",
        "f_group": "Bitta SAP kodidagi yacheykalarni ajratuvchi harf; yacheykada bo'lmasa null.",
        "f_leader": "Yacheykaning shu kungi lideri.",
        "f_brigadir": "Yacheyka shu kuni kimning bo'linmasida turgan bo'lsa, o'sha brigadir.",
        "f_shift": "Bo'linmaning smenasi.",
        "f_team_vfx": "Jamoaning nomi, Verifixda qanday yozilgan bo'lsa shunday, odatda oldida kodi bilan. null = Verifix bo'linmasiga bog'lanmagan.",
        "f_team_ims": "Jamoaning IMSdagi nomi, rus tilida (ruschasi bo'lmasa boshqa tilda). IMS uni Verifixdan kodsiz oladi, shuning uchun ikkalasi odatda o'xshash. null = nomi yo'q.",
        "f_team_brig": "Jamoa kimning bo'linmasida tursa, o'sha brigadir; null = yo'q.",
        "f_team_work": "true = jamoaning kamida bitta mahsulotida bugun 0 dan katta reja bor, «Yacheykalar» sahifasidagi «Ishlayapti» kabi. false = bugun reja yo'q: odamlar baribir ishda bo'lishi mumkin, masalan SAP kodi yo'q yuvish jamoasida.",
        "f_team_closed": "true = jamoa IMSda arxivlangan; u hech qachon ishlayotgan bo'lmaydi.",
        "f_same": "/cells dagi kabi.",
        "f_plan_min": "Yacheykaning shu kungi rejadagi ishi, daqiqalarda. null = yacheykaga reja yetib kelmagan (bu nol emas).",
        "f_fact_min": "Bajarilgan ish, daqiqalarda.",
        "f_skus": "Yacheykaning shu kungi SKU ro'yxati (keyingi jadvalga qarang).",
        "f_sku_sap": "Mahsulotning SAP kodi.",
        "f_sku_name": "Mahsulot nomi.",
        "f_sku_unit": "O'lchov birligi (dona, kg ...).",
        "f_sku_plan": "Rejadagi miqdor.",
        "f_sku_fact": "Ishlab chiqarilgan miqdor.",
        "f_sku_min": "Shu SKU bo'yicha rejadagi daqiqalar.",
        "f_sku_shared": "true = qator ish markazining barcha yacheykalariga tegishli va har birida to'liq miqdori "
                        "bilan ko'rsatilgan. Bunday qatorlarni yacheykalar bo'yicha qo'shmang.",
        "f_sku_cont": "Kunlik rejaga kerakli konteynerlar, turi bo'yicha: yellow (sariq to'rtburchak konteyner), "
                      "round (sariq dumaloq konteyner), grey (kulrang konteyner), bucket (chelak), box (sariq yashik). "
                      "Har biri {capacity, count}: capacity — nechta sig'adi, SKU birligida; count — reja ÷ sig'im, "
                      "yuqoriga yaxlitlangan (reja bo'lmasa null). Sig'imi kiritilmagan tur chiqmaydi; {} = kiritilmagan.",
        "f_workers": "Yacheyka xodimlari (maydonlari quyida).",
        "f_emp": "Xodimning Verifix ID raqami. Yopilgan kun uchun null.",
        "f_name": "To'liq ismi.",
        "f_job": "Lavozimi.",
        "f_in": "Kelgan vaqti. null = (hali) kelmagan.",
        "f_out": "Ketgan vaqti. null = hali ichkarida yoki ketishi qayd etilmagan.",
        "equipment": "«Uskunalar» uskunalar reyestri, o'sha sahifada qanday yuritilsa, barcha qatorlari. "
                     "Parametr qabul qilmaydi.",
        "f_eq_id": "Reyestrdagi qator raqami — o'zgarmas kalit (seriya raqami va INV kodi ko'pincha bo'sh).",
        "f_eq_real": "Sexda ishlatiladigan nomi. Ikki nomdan kamida bittasi doim bor.",
        "f_eq_doc": "Hujjatlardagi nomi.",
        "f_eq_serial": "Seriya raqami, uskunada qanday yozilgan bo'lsa.",
        "f_eq_status": "Holat toifasining harfi, «Uskunalar» sahifasidagi kabi.",
        "f_eq_inv": "Inventar (INV) kodi.",
        "f_eq_dept": "Turgan bo'limi (otdel).",
        "f_eq_brigadir": "Mas'ul brigadir.",
        "f_eq_leader": "Mas'ul lider.",
        "f_eq_cell": "Mas'ul yacheykaning Verifix kodi — yoki ikkitasi: 1-smena, keyin 2-smena («9412, 9423»).",
        "f_eq_cell_brig": "Bog'langan yacheyka(lar)ning bugungi brigadiri, platformadagi nomi bilan (Verifixga ergashadi); cell_code platforma yacheykasini nomlamasa null.",
        "f_eq_cell_lead": "Bog'langan yacheyka(lar)ning bugungi lideri, platformadagi nomi bilan (Verifixga ergashadi); bog'lanmagan yoki yacheykada lider bo'lmasa null.",
        "f_eq_cell_dept": "Bog'langan yacheyka(lar)ning platformadagi bo'limi — xona, uning raqami, bloki va qavati («Keks bo'limi · A blok · 2-qavat»); bog'lanmagan yoki yacheykaning bo'limi bo'lmasa null.",
        "f_eq_resp": "Mas'ul shaxsning to'liq ismi.",
        "f_eq_resp_id": "O'sha odamning Verifix ID raqami; ism qo'lda yozilgan yoki hech kim belgilanmagan bo'lsa null.",
        "f_eq_resp2": "2-smena (tungi) mas'ul shaxsining to'liq ismi; «responsible» — 1-smenaniki.",
        "f_eq_resp2_id": "O'sha odamning Verifix ID raqami; hech kim belgilanmagan bo'lsa null.",
        "f_eq_times1": "1-smenaning tozalik rasmlari uchun uchta raundi — vaqt oraliqlari, «08:00-10:00, 12:00-14:00, 16:00-18:00»; uskunaning o'z vaqti bo'lmasa null — standart vaqt amal qiladi.",
        "f_eq_times2": "2-smena uchun xuddi shunday.",
        "f_eq_any": "«Uskunalar» reyestridagi ustun, sahifadagidek; bo'sh bo'lsa null.",
        "subtitle_production": "Faqat o'qish uchun: yacheykalar, jamoalar, rejalar, SKU va davomat",
        "subtitle_equipment": "Faqat o'qish uchun: «Uskunalar» uskunalar reyestri",
        "what_production": "Faqat o'qish uchun to'rtta so'rov ishlab chiqarish yacheykalarini, barcha jamoalarni "
                           "nomlari va bugun ishlayotgani bilan, har bir yacheykaning "
                           "sana bo'yicha rejasi va SKU ro'yxatini hamda xodimlarning sana bo'yicha kelish va "
                           "ketish vaqtlarini qaytaradi. Bu API orqali hech narsani o'zgartirib bo'lmaydi. "
                           "Javoblar JSON formatida keladi.",
        "what_equipment": "Faqat o'qish uchun bitta so'rov «Uskunalar» uskunalar reyestrini o'sha sahifada qanday "
                          "yuritilsa, shunday qaytaradi. Bu API orqali hech narsani o'zgartirib bo'lmaydi. "
                          "Javoblar JSON formatida keladi.",
        "rule_equipment": "Uskunalar reyestri o'z sahifasida har tahrirlanganda o'zgaradi: yangi ma'lumot uchun qayta so'rang.",
        "h_errors": "Xatolar",
        "cols_e": ["Holat", "Kod", "Nima qilish kerak"],
        "e_400": "Sanani YYYY-MM-DD ko'rinishida yozing.",
        "e_401": "Token ko'rsatilmagan, noto'g'ri, muddati o'tgan yoki bekor qilingan. «API» sahifasida yangisini yarating.",
        "e_403": "Token bu endpointni ochmaydi: u token yaratilganda tanlanmagan yoki egasining profilida endi bu API yo'q. Administratorga murojaat qiling.",
        "e_429": "Manzilingizdan juda ko'p noto'g'ri token yuborildi. O'n daqiqa kuting.",
        "h_rules": "Qoidalar",
        "rules": ["Token 30, 90 yoki 365 kun amal qiladi yoki yaratishda shunday tanlansa muddatsiz bo'ladi; muddati o'tganining o'rniga yangisini yarating.",
                  "Token faqat yaratilganda tanlangan endpointlarni ochadi va faqat egasining profilida «API» sahifasida ularning API'si bor ekan.",
                  "Bugungi ma'lumotlar kun davomida o'zgaradi: rejalar kiritiladi, odamlar kelib-ketadi. Yangi raqamlar uchun qayta so'rang.",
                  "Yopilgan kun brigadirning yopilgan yozuvidan javob beradi; ochiq kun Verifix'dan jonli javob beradi.",
                  "Pasport ma'lumotlari va JShShIR hech qachon qaytarilmaydi."],
    },
    "uz_cyrl": {
        "title": "Safia IMS — ташқи API қўлланмаси",
        "subtitle": "Фақат ўқиш учун: ячейкалар, жамоалар, режалар, SKU, давомат ва ускуналар",
        "h_what": "Бу нима",
        "what": "Фақат ўқиш учун бешта сўров ишлаб чиқариш ячейкаларини, барча жамоаларни номлари "
                "ва бугун ишлаётгани билан, ҳар бир ячейканинг сана "
                "бўйича режаси ва SKU рўйхатини, ходимларнинг сана бўйича келиш ва кетиш "
                "вақтларини ҳамда ускуналар реестрини қайтаради. Бу API орқали ҳеч нарсани ўзгартириб бўлмайди. "
                "Жавоблар JSON форматида келади.",
        "h_token": "Токенни қандай олиш",
        "token": ["Safia IMS'да «API» саҳифасини очинг. У администратор профилингизга API бергандан кейин очилади.",
                  "«Токен яратиш» тугмасини босинг, уни ишлатадиган тизим номи билан номланг, у очадиган эндпоинтларни ва амал қилиш муддатини танланг.",
                  "Токенни нусхалаб олинг. Кейинроқ уни шу саҳифада яна нусхалаш мумкин.",
                  "Уни парол каби сақланг. Агар у ошкор бўлса, шу саҳифада бекор қилинг ва янгисини яратинг."],
        "h_call": "Сўровни қандай юбориш",
        "base": f"Асосий манзил: {BASE_URL}",
        "header": "Токенни ҳар бир сўровда «Authorization: Bearer <токен>» сарлавҳасида юборинг. Мисол:",
        "h_params": "Параметрлар",
        "cols_p": ["Параметр", "Қиймат", "Маъноси"],
        "p_date": "Кун. /teams уни қабул қилмайди. Кўрсатилмаса = бугун (Тошкент вақти). Тунги смена ўзи бошланган кунга тегишли.",
        "p_cell": "Битта ячейканинг Verifix коди. Кўрсатилмаса = барча ячейкалар. /cells ва /teams уни қабул қилмайди.",
        "cols_f": ["Майдон", "Тури", "Маъноси"],
        "cells": "Шу куни амалда бўлган ва SAP коди бор ячейкалар.",
        "teams": "Платформадаги барча жамоалар (ячейкалар) бугунги ҳолатда, ёпилганлари ҳам: Verifixдаги номи, IMSдаги номи ва ишлаётгани. Параметр қабул қилмайди. Бугун — 08:00 дан 08:00 гача.",
        "production": "Ҳар бир ячейканинг шу кунги режаси ва SKU рўйхати. Рўйхатда фақат шу куни режаси ёки факти бор SKU бўлади.",
        "sku_cap": "«skus» нинг ҳар бир элементи",
        "attendance": "Ҳар бир ячейканинг ходимлари ва уларнинг вақтлари. Вақт шундай кўринади: 2026-11-09T07:53+05:00.",
        "f_code": "Ячейканинг Verifix коди — ячейканинг ҳамма жойдаги калити.",
        "f_sap": "SAP иш маркази. Ягона эмас: битта код бир нечта ячейкада бўлиши мумкин.",
        "f_group": "Битта SAP кодидаги ячейкаларни ажратувчи ҳарф; ячейкада бўлмаса null.",
        "f_leader": "Ячейканинг шу кунги лидери.",
        "f_brigadir": "Ячейка шу куни кимнинг бўлинмасида турган бўлса, ўша бригадир.",
        "f_shift": "Бўлинманинг сменаси.",
        "f_team_vfx": "Жамоанинг номи, Verifixда қандай ёзилган бўлса шундай, одатда олдида коди билан. null = Verifix бўлинмасига боғланмаган.",
        "f_team_ims": "Жамоанинг IMSдаги номи, рус тилида (русчаси бўлмаса бошқа тилда). IMS уни Verifixдан кодсиз олади, шунинг учун иккаласи одатда ўхшаш. null = номи йўқ.",
        "f_team_brig": "Жамоа кимнинг бўлинмасида турса, ўша бригадир; null = йўқ.",
        "f_team_work": "true = жамоанинг камида битта маҳсулотида бугун 0 дан катта режа бор, «Yacheykalar» саҳифасидаги «Ishlayapti» каби. false = бугун режа йўқ: одамлар барибир ишда бўлиши мумкин, масалан SAP коди йўқ ювиш жамоасида.",
        "f_team_closed": "true = жамоа IMSда архивланган; у ҳеч қачон ишлаётган бўлмайди.",
        "f_same": "/cells даги каби.",
        "f_plan_min": "Ячейканинг шу кунги режадаги иши, дақиқаларда. null = ячейкага режа етиб келмаган (бу ноль эмас).",
        "f_fact_min": "Бажарилган иш, дақиқаларда.",
        "f_skus": "Ячейканинг шу кунги SKU рўйхати (кейинги жадвалга қаранг).",
        "f_sku_sap": "Маҳсулотнинг SAP коди.",
        "f_sku_name": "Маҳсулот номи.",
        "f_sku_unit": "Ўлчов бирлиги (dona, kg ...).",
        "f_sku_plan": "Режадаги миқдор.",
        "f_sku_fact": "Ишлаб чиқарилган миқдор.",
        "f_sku_min": "Шу SKU бўйича режадаги дақиқалар.",
        "f_sku_shared": "true = қатор иш марказининг барча ячейкаларига тегишли ва ҳар бирида тўлиқ миқдори "
                        "билан кўрсатилган. Бундай қаторларни ячейкалар бўйича қўшманг.",
        "f_sku_cont": "Кунлик режага керакли контейнерлар, тури бўйича: yellow (сариқ тўртбурчак контейнер), "
                      "round (сариқ думалоқ контейнер), grey (кулранг контейнер), bucket (челак), box (сариқ яшик). "
                      "Ҳар бири {capacity, count}: capacity — нечта сиғади, SKU бирлигида; count — режа ÷ сиғим, "
                      "юқорига яхлитланган (режа бўлмаса null). Сиғими киритилмаган тур чиқмайди; {} = киритилмаган.",
        "f_workers": "Ячейка ходимлари (майдонлари қуйида).",
        "f_emp": "Ходимнинг Verifix ID рақами. Ёпилган кун учун null.",
        "f_name": "Тўлиқ исми.",
        "f_job": "Лавозими.",
        "f_in": "Келган вақти. null = (ҳали) келмаган.",
        "f_out": "Кетган вақти. null = ҳали ичкарида ёки кетиши қайд этилмаган.",
        "equipment": "«Uskunalar» ускуналар реестри, ўша саҳифада қандай юритилса, барча қаторлари. "
                     "Параметр қабул қилмайди.",
        "f_eq_id": "Реестрдаги қатор рақами — ўзгармас калит (серия рақами ва INV коди кўпинча бўш).",
        "f_eq_real": "Цехда ишлатиладиган номи. Икки номдан камида биттаси доим бор.",
        "f_eq_doc": "Ҳужжатлардаги номи.",
        "f_eq_serial": "Серия рақами, ускунада қандай ёзилган бўлса.",
        "f_eq_status": "Ҳолат тоифасининг ҳарфи, «Uskunalar» саҳифасидаги каби.",
        "f_eq_inv": "Инвентар (INV) коди.",
        "f_eq_dept": "Турган бўлими (отдел).",
        "f_eq_brigadir": "Масъул бригадир.",
        "f_eq_leader": "Масъул лидер.",
        "f_eq_cell": "Масъул ячейканинг Verifix коди — ёки иккитаси: 1-смена, кейин 2-смена («9412, 9423»).",
        "f_eq_cell_brig": "Боғланган ячейка(лар)нинг бугунги бригадири, платформадаги номи билан (Verifixга эргашади); cell_code платформа ячейкасини номламаса null.",
        "f_eq_cell_lead": "Боғланган ячейка(лар)нинг бугунги лидери, платформадаги номи билан (Verifixга эргашади); боғланмаган ёки ячейкада лидер бўлмаса null.",
        "f_eq_cell_dept": "Боғланган ячейка(лар)нинг платформадаги бўлими — хона, унинг рақами, блоки ва қавати, ўзбекча лотинда («Keks bo'limi · A blok · 2-qavat»); боғланмаган ёки ячейканинг бўлими бўлмаса null.",
        "f_eq_resp": "Масъул шахснинг тўлиқ исми.",
        "f_eq_resp_id": "Ўша одамнинг Verifix ID рақами; исм қўлда ёзилган ёки ҳеч ким белгиланмаган бўлса null.",
        "f_eq_resp2": "2-смена (тунги) масъул шахсининг тўлиқ исми; «responsible» — 1-сменаники.",
        "f_eq_resp2_id": "Ўша одамнинг Verifix ID рақами; ҳеч ким белгиланмаган бўлса null.",
        "f_eq_times1": "1-сменанинг тозалик расмлари учун учта раунди — вақт оралиқлари, «08:00-10:00, 12:00-14:00, 16:00-18:00»; ускунанинг ўз вақти бўлмаса null — стандарт вақт амал қилади.",
        "f_eq_times2": "2-смена учун худди шундай.",
        "f_eq_any": "«Uskunalar» реестридаги устун, саҳифадагидек; бўш бўлса null.",
        "subtitle_production": "Фақат ўқиш учун: ячейкалар, жамоалар, режалар, SKU ва давомат",
        "subtitle_equipment": "Фақат ўқиш учун: «Uskunalar» ускуналар реестри",
        "what_production": "Фақат ўқиш учун тўртта сўров ишлаб чиқариш ячейкаларини, барча жамоаларни номлари "
                           "ва бугун ишлаётгани билан, ҳар бир ячейканинг сана "
                           "бўйича режаси ва SKU рўйхатини ҳамда ходимларнинг сана бўйича келиш ва кетиш "
                           "вақтларини қайтаради. Бу API орқали ҳеч нарсани ўзгартириб бўлмайди. "
                           "Жавоблар JSON форматида келади.",
        "what_equipment": "Фақат ўқиш учун битта сўров «Uskunalar» ускуналар реестрини ўша саҳифада қандай "
                          "юритилса, шундай қайтаради. Бу API орқали ҳеч нарсани ўзгартириб бўлмайди. "
                          "Жавоблар JSON форматида келади.",
        "rule_equipment": "Ускуналар реестри ўз саҳифасида ҳар таҳрирланганда ўзгаради: янги маълумот учун қайта сўранг.",
        "h_errors": "Хатолар",
        "cols_e": ["Ҳолат", "Код", "Нима қилиш керак"],
        "e_400": "Санани YYYY-MM-DD кўринишида ёзинг.",
        "e_401": "Токен кўрсатилмаган, нотўғри, муддати ўтган ёки бекор қилинган. «API» саҳифасида янгисини яратинг.",
        "e_403": "Токен бу эндпоинтни очмайди: у токен яратилганда танланмаган ёки эгасининг профилида энди бу API йўқ. Администраторга мурожаат қилинг.",
        "e_429": "Манзилингиздан жуда кўп нотўғри токен юборилди. Ўн дақиқа кутинг.",
        "h_rules": "Қоидалар",
        "rules": ["Токен 30, 90 ёки 365 кун амал қилади ёки яратишда шундай танланса муддатсиз бўлади; муддати ўтганининг ўрнига янгисини яратинг.",
                  "Токен фақат яратилганда танланган эндпоинтларни очади ва фақат эгасининг профилида «API» саҳифасида уларнинг API'си бор экан.",
                  "Бугунги маълумотлар кун давомида ўзгаради: режалар киритилади, одамлар келиб-кетади. Янги рақамлар учун қайта сўранг.",
                  "Ёпилган кун бригадирнинг ёпилган ёзувидан жавоб беради; очиқ кун Verifix'дан жонли жавоб беради.",
                  "Паспорт маълумотлари ва ЖШШИР ҳеч қачон қайтарилмайди."],
    },
}

LANGS = tuple(_S)


def manual(lang: str, part: str | None = None) -> dict:
    """{lang, part, title, subtitle, blocks} — an unknown language reads
    Russian, the platform's fallback. `part` cuts it to ONE API, as the «API»
    page's tabs offer it (`PARTS`); None = every endpoint in one document (a
    tab from before the split asks for that)."""
    lang = lang if lang in _S else "ru"
    part = part if part in PARTS else None
    s = _S[lang]
    prod, eq = part != "equipment", part != "production"
    sfx = f"_{part}" if part else ""

    def fields(key: str, caption: str = "") -> dict:
        return {"type": "table", "columns": s["cols_f"], "caption": caption,
                "rows": [[name, typ, s[k]] for name, typ, k in _rows(key)]}

    def h(text: str) -> dict:
        return {"type": "heading", "level": 1, "text": text}

    blocks = [
        h(s["h_what"]), {"type": "paragraph", "text": s["what" + sfx]},
        h(s["h_token"]), {"type": "numbered", "items": s["token"]},
        h(s["h_call"]), {"type": "paragraph", "text": s["base"]},
        {"type": "paragraph", "text": s["header"]},
        {"type": "quote", "text": EXAMPLE if prod else EXAMPLE_EQUIPMENT},
    ]
    if prod:
        blocks += [
            h(s["h_params"]),
            {"type": "table", "columns": s["cols_p"], "rows": [[n, ex, s[k]] for n, ex, k in _PARAMS]},
            h("GET /cells"), {"type": "paragraph", "text": s["cells"]}, fields("cells"),
            h("GET /teams"), {"type": "paragraph", "text": s["teams"]}, fields("teams"),
            h("GET /production"), {"type": "paragraph", "text": s["production"]},
            fields("production"), fields("sku", s["sku_cap"]),
            h("GET /attendance"), {"type": "paragraph", "text": s["attendance"]}, fields("attendance"),
        ]
    if eq:
        blocks += [h("GET /equipment"), {"type": "paragraph", "text": s["equipment"]}, fields("equipment")]
    errors = [[st, code, s[k]] for st, code, k in _errors(prod)]
    # the first two rules are the token's; the rest speak of dated cell data
    rules = (s["rules"] if prod else s["rules"][:2]) + ([s["rule_equipment"]] if eq else [])
    blocks += [
        h(s["h_errors"]), {"type": "table", "columns": s["cols_e"], "rows": errors},
        h(s["h_rules"]), {"type": "bullets", "items": rules},
    ]
    return {"lang": lang, "part": part, "title": s["title"], "subtitle": s["subtitle" + sfx], "blocks": blocks}


# Shared by the manual and the page's reference.
_PARAMS = [("date", "YYYY-MM-DD", "p_date"), ("cell", "9422", "p_cell")]
# endpoint → [(caption key or "", _FIELDS section)]: what each endpoint returns
_GROUPS = {"cells": [("", "cells")], "teams": [("", "teams")], "production": [("", "production"), ("sku_cap", "sku")],
           "attendance": [("", "attendance")], "equipment": [("", "equipment")]}


def _errors(prod: bool) -> list[tuple[str, str, str]]:
    return ([("400", "bad_date", "e_400")] if prod else []) + [
        ("401", "bad_token", "e_401"), ("403", "no_endpoint", "e_403"), ("429", "throttled", "e_429")]


def _takes(endpoint: str) -> list[str]:
    """The query parameters the route itself declares, read off its signature —
    the page shows an endpoint only its own (`/cells` takes no `cell`)."""
    return [q.name for r in ext_api.router.routes if r.path.rsplit("/", 1)[-1] == endpoint
            for q in r.dependant.query_params]


def reference(lang: str, part: str) -> dict:
    """One API as the «API» page's tab shows it (2026-11-30): its endpoints,
    what each returns, its parameters and errors — the manual's own words, so
    the page and the PDF never disagree. `part` is a key of APIS."""
    lang = lang if lang in _S else "ru"
    s = _S[lang]
    prod = part == "production"

    def fields(key: str) -> list[dict]:
        return [{"name": n, "type": t, "text": s[k]} for n, t, k in _rows(key)]

    return {
        "lang": lang, "base_url": BASE_URL, "subtitle": s["subtitle_" + part],
        "h_params": s["h_params"], "h_errors": s["h_errors"],
        "endpoints": [{"path": e, "params": _takes(e),
                       "groups": [{"caption": s[c] if c else "", "fields": fields(f)}
                                  for c, f in _GROUPS[e]]} for e in APIS[part]],
        "params": [{"name": n, "example": ex, "text": s[k]} for n, ex, k in _PARAMS] if prod else [],
        "errors": [{"status": st, "code": code, "text": s[k]} for st, code, k in _errors(prod)],
    }
