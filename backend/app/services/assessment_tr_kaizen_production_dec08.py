"""TEMPORARY one-shot (2026-12-08) for the «Nomzodlarni baholash» bank: the
Kaizen and Production questions — written in Uzbek only (Latin, and Cyrillic
for the SAP ones) — translated into the other three UI languages (the
operator: «Kaizen and Production questions are only in uzbek language,
translate them into other 3 languages»).

The 64 ACTIVE questions of the two departments as production held them on
2026-12-08 (read through the report door): Kaizen 16 theory + 10 cases,
Production 8 theory + 30 practical. Each entry is keyed by the question's id
and carries the FINGERPRINT (sha256, first 16 hex) of the text — and of the
answer — it was translated from, so `startup.seed_assessment_translations`
writes nothing onto a question edited since. The original's own language is
not in a map: its reader reads the original as written. The 19 archived
ones (fragments of a multi-line add) are not here.

Delete this module, the startup function and both calls once the flag reads
«done».
"""

FLAG = "assessment_tr_kaizen_production_2026_12_08_v1"
LANGS = ("uz", "uz_cyrl", "ru", "en")

# id: (fingerprint of the text, {lang: text}, fingerprint of the answer | None,
#      {lang: answer} | None)
TRANSLATIONS = {
    # kaizen · theory
    76: (
        "55d628e83e2a0f7e",
        {
            "uz_cyrl": "PQ (Product & Quality) таҳлилида P ва Q Кайдзен фалсафасида нимани англатади?\n\nA) P — жараён, Q — сифат\nB) P — маҳсулот тури, Q — танланган талаб/миқдор/вақт мезони\nC) P — ходим, Q — малака\nD) P — режа, Q — харажат",
            "ru": "Что означают P и Q в PQ-анализе (Product & Quality) в философии Кайдзен?\n\nA) P — процесс, Q — качество\nB) P — вид продукции, Q — выбранный критерий спроса/количества/времени\nC) P — сотрудник, Q — квалификация\nD) P — план, Q — затраты",
            "en": "In PQ (Product & Quality) analysis, what do P and Q mean in the Kaizen philosophy?\n\nA) P — process, Q — quality\nB) P — product type, Q — the chosen demand/quantity/time criterion\nC) P — employee, Q — qualification\nD) P — plan, Q — cost",
        },
        "47467ec2b152532f",
        {
            "uz_cyrl": "Тўғри жавоб: B) P — маҳсулот тури, Q — танланган талаб/миқдор/вақт мезони",
            "ru": "Правильный ответ: B) P — вид продукции, Q — выбранный критерий спроса/количества/времени",
            "en": "Correct answer: B) P — product type, Q — the chosen demand/quantity/time criterion",
        },
    ),
    # kaizen · theory
    77: (
        "c518d55b411e4a09",
        {
            "uz_cyrl": "ABC таҳлили ячейка лойиҳасида нима учун керак?\n\nA) Маҳсулотларни иш жараёнига таъсири бўйича гуруҳлаш ва устуворликни аниқлаш\nB) Ошхона давоматини текшириш\nC) Нуқсонни бевосита тузатиш\nD) Ходимларни лавозимга тайинлаш",
            "ru": "Зачем нужен ABC-анализ в проекте ячейки?\n\nA) Сгруппировать продукцию по влиянию на рабочий процесс и определить приоритеты\nB) Проверить посещаемость столовой\nC) Напрямую исправить дефект\nD) Назначить сотрудников на должности",
            "en": "Why is ABC analysis needed in a cell project?\n\nA) To group products by their impact on the work process and set priorities\nB) To check canteen attendance\nC) To fix a defect directly\nD) To appoint employees to positions",
        },
        "9b96b2e50d190b96",
        {
            "uz_cyrl": "Тўғри жавоб: A) Маҳсулотларни иш жараёнига таъсири бўйича гуруҳлаш ва устуворликни аниқлаш",
            "ru": "Правильный ответ: A) Сгруппировать продукцию по влиянию на рабочий процесс и определить приоритеты",
            "en": "Correct answer: A) To group products by their impact on the work process and set priorities",
        },
    ),
    # kaizen · theory
    79: (
        "6d046351d6887cc6",
        {
            "uz_cyrl": "Ямадзуми диаграммасининг асосий вазифаси қайси?\n\nA) Операторлар иш юкини таққослаб тор жойни аниқлаш\nB) Каскадли учрашув вақтини белгилаш\nC) Нуқсонларни маҳсулот турига қараб санаш\nD) A3 ҳисоботини тасдиқлаш",
            "ru": "Какова основная задача диаграммы Ямадзуми?\n\nA) Сравнить загрузку операторов и найти узкое место\nB) Назначить время каскадной встречи\nC) Подсчитать дефекты по видам продукции\nD) Утвердить отчёт A3",
            "en": "What is the main purpose of a Yamazumi chart?\n\nA) To compare operators' workloads and find the bottleneck\nB) To set the time of the cascade meeting\nC) To count defects by product type\nD) To approve the A3 report",
        },
        "7b7cc46265f38cf2",
        {
            "uz_cyrl": "Тўғри жавоб: A) Операторлар иш юкини таққослаб тор жойни аниқлаш",
            "ru": "Правильный ответ: A) Сравнить загрузку операторов и найти узкое место",
            "en": "Correct answer: A) To compare operators' workloads and find the bottleneck",
        },
    ),
    # kaizen · theory
    80: (
        "93f9f9aafb1adfee",
        {
            "uz_cyrl": "Lead time нима?\n\nA) Бир операцияда қиймат қўшадиган вақтлар йиғиндиси\nB) Ячейкада маҳсулот ишлаб чиқарилиши учун кетган вақт\nC) Маҳсулот алмашувидаги созлаш вақти\nD) Икки маҳсулот чиқиши орасидаги такт",
            "ru": "Что такое Lead time?\n\nA) Сумма времени, добавляющего ценность, в одной операции\nB) Время, затраченное на производство продукта в ячейке\nC) Время наладки при смене продукта\nD) Такт между выходом двух изделий",
            "en": "What is Lead time?\n\nA) The sum of value-adding times in one operation\nB) The time it takes to produce a product in the cell\nC) The setup time at a product changeover\nD) The takt between the output of two products",
        },
        "1bf8ff7f108689da",
        {
            "uz_cyrl": "Тўғри жавоб: B) Ячейкада маҳсулот ишлаб чиқарилиши учун кетган вақт",
            "ru": "Правильный ответ: B) Время, затраченное на производство продукта в ячейке",
            "en": "Correct answer: B) The time it takes to produce a product in the cell",
        },
    ),
    # kaizen · theory
    81: (
        "ec2538fd8f26d8af",
        {
            "uz_cyrl": "Трудоёмкост нимани англатади?\n\nA) Графпроцессдаги қиймат қўшадиган операциялар вақтларининг йиғиндиси\nB) Омборда сақлаш муддати\nC) Умумий смена узунлиги\nD) Фақат кутиш вақти",
            "ru": "Что означает трудоёмкость?\n\nA) Сумма времени операций графпроцесса, добавляющих ценность\nB) Срок хранения на складе\nC) Общая продолжительность смены\nD) Только время ожидания",
            "en": "What does trudoyomkost (labour content) mean?\n\nA) The sum of the times of value-adding operations in the process chart (grafprotsess)\nB) The storage period in the warehouse\nC) The total length of the shift\nD) Only waiting time",
        },
        "a5fff81da4dfc14a",
        {
            "uz_cyrl": "Тўғри жавоб: A) Графпроцессдаги қиймат қўшадиган операциялар вақтларининг йиғиндиси",
            "ru": "Правильный ответ: A) Сумма времени операций графпроцесса, добавляющих ценность",
            "en": "Correct answer: A) The sum of the times of value-adding operations in the process chart (grafprotsess)",
        },
    ),
    # kaizen · theory
    82: (
        "26f5ac3ddebcdb6c",
        {
            "uz_cyrl": "Маҳсулот такти қандай ҳисобланади?\n\nA) Ишлаб чиқариш вақтини ишлаб чиқарилган миқдорга бўлиш\nB) Маҳсулотни тозалаш вақти\nC) Бир сменадаги операторлар сони\nD) Ҳар қандай переналадка вақти",
            "ru": "Как рассчитывается такт продукта?\n\nA) Время производства делится на произведённое количество\nB) Время очистки продукта\nC) Количество операторов в одной смене\nD) Время любой переналадки",
            "en": "How is product takt calculated?\n\nA) Production time divided by the quantity produced\nB) The time to clean the product\nC) The number of operators in one shift\nD) The time of any changeover",
        },
        "5917228f5c7ca271",
        {
            "uz_cyrl": "Тўғри жавоб: A) Ишлаб чиқариш вақтини ишлаб чиқарилган миқдорга бўлиш",
            "ru": "Правильный ответ: A) Время производства делится на произведённое количество",
            "en": "Correct answer: A) Production time divided by the quantity produced",
        },
    ),
    # kaizen · theory
    83: (
        "bcec230ea05e43fb",
        {
            "uz_cyrl": "Ишлаб чиқаришда, ячейканинг қандай жойлашуви (компоновка) маҳсулотга узлуксиз оқим (поточность) ва донабай ишлов (штучный) беришга имкон яратади?\n\nA) Функционал\nB) Линейный\nC) Поточный\nD) Омборли",
            "ru": "Какое расположение ячейки (компоновка) в производстве позволяет обеспечить непрерывный поток продукта (поточность) и поштучную обработку?\n\nA) Функциональная\nB) Линейная\nC) Поточная\nD) Складская",
            "en": "In production, which cell arrangement (layout) allows continuous flow of the product (potochnost) and one-piece processing (shtuchniy)?\n\nA) Functional\nB) Linear\nC) Flow-line\nD) Warehouse-based",
        },
        "dc228b0d2d0762c5",
        {
            "uz_cyrl": "Тўғри жавоб: C) Поточный",
            "ru": "Правильный ответ: C) Поточная",
            "en": "Correct answer: C) Flow-line",
        },
    ),
    # kaizen · theory
    86: (
        "d450bff362aac3b3",
        {
            "uz_cyrl": "Ишлаб чиқаришда, матрица переналадки нима кўрсатади?\n\nA) Маҳсулотлар ўртасидаги алмашувда керак бўладиган созлаш даражаси\nB) Ходим малакасининг даражаси\nC) Операторларнинг кунлик давоматини\nD) Маҳсулотларнинг брак фоизини",
            "ru": "Что показывает матрица переналадки в производстве?\n\nA) Уровень наладки, необходимый при смене одного продукта другим\nB) Уровень квалификации сотрудника\nC) Ежедневную посещаемость операторов\nD) Процент брака продукции",
            "en": "In production, what does the changeover matrix show?\n\nA) The level of setup needed when switching between products\nB) An employee's skill level\nC) Operators' daily attendance\nD) The defect (brak) rate of products",
        },
        "46c2fe9a32450e48",
        {
            "uz_cyrl": "Тўғри жавоб: A) Маҳсулотлар ўртасидаги алмашувда керак бўладиган созлаш даражаси",
            "ru": "Правильный ответ: A) Уровень наладки, необходимый при смене одного продукта другим",
            "en": "Correct answer: A) The level of setup needed when switching between products",
        },
    ),
    # kaizen · theory
    87: (
        "5aa539d0af649e8c",
        {
            "uz_cyrl": "Қўлланмага кўра, графпроцессни тузишда операциялар вақтини неча марта ўлчаш тавсия қилинган?\n\nA) Бир марта тахминан\nB) Камида 10 марта, сўнг ўртачасини олиш\nC) Фақат смена охирида\nD) Ходимдан сўраб ёзиш",
            "ru": "Сколько раз, согласно методичке, рекомендуется замерять время операций при составлении графпроцесса?\n\nA) Один раз, приблизительно\nB) Не менее 10 раз, затем взять среднее\nC) Только в конце смены\nD) Записать со слов сотрудника",
            "en": "According to the manual, how many times should operation times be measured when drawing up the process chart (grafprotsess)?\n\nA) Once, roughly\nB) At least 10 times, then take the average\nC) Only at the end of the shift\nD) Ask the employee and write it down",
        },
        "e2ca73ca6f358a05",
        {
            "uz_cyrl": "Тўғри жавоб: B) Камида 10 марта, сўнг ўртачасини олиш",
            "ru": "Правильный ответ: B) Не менее 10 раз, затем взять среднее",
            "en": "Correct answer: B) At least 10 times, then take the average",
        },
    ),
    # kaizen · theory
    89: (
        "af7c3aad60153067",
        {
            "uz_cyrl": "Лойиҳа доирасида тақдим этилган ечимлар синов даврида аввалги (бошланғич) кўрсаткичларга нисбатан ижобий бўлмаса, қандай йўл тутилади?\n\nA) Натижани яшириш\nB) Қўшимча чора ишлаб чиқиш ёки ечимни қайта кўриб синаш\nC) Синовни муваффақиятли деб ёпиш\nD) Дарҳол кўпайтириб жорий қилиш",
            "ru": "Как поступают, если решения, предложенные в рамках проекта, в период испытаний оказались не лучше прежних (исходных) показателей?\n\nA) Скрыть результат\nB) Разработать дополнительную меру или пересмотреть решение и испытать снова\nC) Закрыть испытание как успешное\nD) Сразу тиражировать и внедрить",
            "en": "If, during the trial period, the solutions proposed within the project are not positive compared with the previous (baseline) indicators, what is done?\n\nA) Hide the result\nB) Develop an additional measure or revise the solution and test it again\nC) Close the trial as successful\nD) Immediately replicate and roll it out",
        },
        "e4d6a81f872d0a66",
        {
            "uz_cyrl": "Тўғри жавоб: B) Қўшимча чора ишлаб чиқиш ёки ечимни қайта кўриб синаш",
            "ru": "Правильный ответ: B) Разработать дополнительную меру или пересмотреть решение и испытать снова",
            "en": "Correct answer: B) Develop an additional measure or revise the solution and test it again",
        },
    ),
    # kaizen · theory
    90: (
        "891601e76aba1646",
        {
            "uz_cyrl": "Янги ташкил этилаётган ячейка компоновкаси чизмасида қандай маълумотлар бўлиши керак?\n\nA) Фақат ускуналар номи\nB) Масштаб, ўлчамлар, оқим, граница, логистика йўлаги ва иш жойлари\nC) Фақат олдин/кейин фотоси\nD) Фақат операторлар фамилияси",
            "ru": "Какие данные должны быть на чертеже компоновки создаваемой ячейки?\n\nA) Только названия оборудования\nB) Масштаб, размеры, поток, граница, логистический проход и рабочие места\nC) Только фото «до/после»\nD) Только фамилии операторов",
            "en": "What information must the layout drawing of a newly organised cell contain?\n\nA) Only the names of the equipment\nB) Scale, dimensions, flow, boundary, logistics aisle and workstations\nC) Only before/after photos\nD) Only the operators' surnames",
        },
        "abcd33585c49f89b",
        {
            "uz_cyrl": "Тўғри жавоб: B) Масштаб, ўлчамлар, оқим, граница, логистика йўлаги ва иш жойлари",
            "ru": "Правильный ответ: B) Масштаб, размеры, поток, граница, логистический проход и рабочие места",
            "en": "Correct answer: B) Scale, dimensions, flow, boundary, logistics aisle and workstations",
        },
    ),
    # kaizen · theory
    91: (
        "d6b26fdf97e52989",
        {
            "uz_cyrl": "Янги лойиҳада бошланғич A3 учун лойиҳа буюртмачиси билан лойиҳа лидери ўртасида нималар келишилади?\n\nA) Ҳозирги ҳолат, янги ҳолат, мақсадли кўрсаткичлар ва чекловлар\nB) Фақат лойиҳа номи ва раҳбар\nC) Фақат харажат\nD) Фақат якуний натижа",
            "ru": "Что в новом проекте согласовывают заказчик проекта и лидер проекта для стартового A3?\n\nA) Текущее состояние, новое состояние, целевые показатели и ограничения\nB) Только название проекта и руководителя\nC) Только затраты\nD) Только итоговый результат",
            "en": "In a new project, what do the project customer and the project leader agree on for the initial A3?\n\nA) The current state, the new state, target indicators and constraints\nB) Only the project name and the manager\nC) Only the cost\nD) Only the final result",
        },
        "411697629e2297a6",
        {
            "uz_cyrl": "Тўғри жавоб: A) Ҳозирги ҳолат, янги ҳолат, мақсадли кўрсаткичлар ва чекловлар",
            "ru": "Правильный ответ: A) Текущее состояние, новое состояние, целевые показатели и ограничения",
            "en": "Correct answer: A) The current state, the new state, target indicators and constraints",
        },
    ),
    # kaizen · theory
    92: (
        "a889448c44cd2e40",
        {
            "uz_cyrl": "Лойиҳа жараёнида жамоада нечта киши бўлиши тавсия этилади?\n\nA) 1–2\nB) 2–3\nC) 4–10\nD) 15–20",
            "ru": "Сколько человек рекомендуется иметь в команде в ходе проекта?\n\nA) 1–2\nB) 2–3\nC) 4–10\nD) 15–20",
            "en": "How many people are recommended in the team during a project?\n\nA) 1–2\nB) 2–3\nC) 4–10\nD) 15–20",
        },
        "179b887818cbbe5c",
        {
            "uz_cyrl": "Тўғри жавоб: C) 4–10",
            "ru": "Правильный ответ: C) 4–10",
            "en": "Correct answer: C) 4–10",
        },
    ),
    # kaizen · theory
    93: (
        "b0feda2f08eb422f",
        {
            "uz_cyrl": "Лойиҳа доирасида ёритилган муаммоларга ечим кўрсатишда қандай маълумотлар бўлиши талаб этилади?\n\nA) Ечим, рози бўлган масъул, ҳаракатлар, ижрочи ва келишилган муддатлар\nB) Фақат масъулнинг исми\nC) Фақат якун санаси\nD) Фақат харажатлар",
            "ru": "Какие данные требуются при предложении решения проблем, выявленных в рамках проекта?\n\nA) Решение, согласившийся ответственный, действия, исполнитель и согласованные сроки\nB) Только имя ответственного\nC) Только дата завершения\nD) Только затраты",
            "en": "What information is required when proposing a solution to the problems raised within the project?\n\nA) The solution, the responsible person who agreed, the actions, the executor and the agreed deadlines\nB) Only the name of the responsible person\nC) Only the completion date\nD) Only the costs",
        },
        "4aca368127a1e70d",
        {
            "uz_cyrl": "Тўғри жавоб: A) Ечим, рози бўлган масъул, ҳаракатлар, ижрочи ва келишилган муддатлар",
            "ru": "Правильный ответ: A) Решение, согласившийся ответственный, действия, исполнитель и согласованные сроки",
            "en": "Correct answer: A) The solution, the responsible person who agreed, the actions, the executor and the agreed deadlines",
        },
    ),
    # kaizen · theory
    94: (
        "a6fcdce7eb683733",
        {
            "uz_cyrl": "Янги киритилган ўзгаришни мустаҳкамлаш (закрепление) даври қанча?\n\nA) 3 кун\nB) 1 ҳафта\nC) 3 ҳафта\nD) 3 ой",
            "ru": "Сколько длится период закрепления нового внедрённого изменения?\n\nA) 3 дня\nB) 1 неделя\nC) 3 недели\nD) 3 месяца",
            "en": "How long is the sustainment period (zakreplenie) of a newly introduced change?\n\nA) 3 days\nB) 1 week\nC) 3 weeks\nD) 3 months",
        },
        "cd3db5d496f12e8d",
        {
            "uz_cyrl": "Тўғри жавоб: C) 3 ҳафта",
            "ru": "Правильный ответ: C) 3 недели",
            "en": "Correct answer: C) 3 weeks",
        },
    ),
    # kaizen · theory
    95: (
        "0a30d1e0ed6dc7b5",
        {
            "uz_cyrl": "Якуний A3 ҳисобот (закрывающий A3) тузилиши қандай\nбўлиши керак?\n\nA) Фақат ижобий натижалар\nB) Олдинги ҳолат, ўзгариш/синов жараёни, кейинги ҳолат ва аниқ сонли натижалар, шу жумладан салбий синовлар\nC) Фақат жамоа аъзолари\nD) Фақат янги компоновка чизмаси",
            "ru": "Какой должна быть структура итогового отчёта A3\n(закрывающего A3)?\n\nA) Только положительные результаты\nB) Прежнее состояние, процесс изменения/испытания, последующее состояние и точные числовые результаты, включая отрицательные испытания\nC) Только члены команды\nD) Только чертёж новой компоновки",
            "en": "What should the structure of the final A3 report\n(closing A3) be?\n\nA) Only positive results\nB) The previous state, the change/trial process, the subsequent state and precise numerical results, including negative trials\nC) Only the team members\nD) Only the new layout drawing",
        },
        "0d10a16f8e99bb91",
        {
            "uz_cyrl": "Тўғри жавоб: B) Олдинги ҳолат, ўзгариш/синов жараёни, кейинги ҳолат ва аниқ сонли натижалар, шу жумладан салбий синовлар",
            "ru": "Правильный ответ: B) Прежнее состояние, процесс изменения/испытания, последующее состояние и точные числовые результаты, включая отрицательные испытания",
            "en": "Correct answer: B) The previous state, the change/trial process, the subsequent state and precise numerical results, including negative trials",
        },
    ),
    # kaizen · practical
    96: (
        "783d12298e25e908",
        {
            "uz_cyrl": "Бир хил материал етишмовчилиги уч ячейкани тўхтатяпти\n\nВазият. Учта ячейкада бир хил турдаги крем қадоқлари кечикмоқда. Ҳар бир лидер алоҳида хавотир юборган, лекин муаммо бригадир каскадига чиқмаган. Тўхташлар ҳафтада тўрт марта такрорланган.\n\nТопшириқ. Муаммони бригадир даражасида бирлаштириб бошқаринг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Нехватка одного и того же материала останавливает три ячейки\n\nСитуация. В трёх ячейках задерживается упаковка для крема одного и того же типа. Каждый лидер отправил отдельную обеспокоенность, но проблема не дошла до каскада бригадира. Остановки повторялись четыре раза в неделю.\n\nЗадание. Объедините проблему на уровне бригадира и управляйте ею.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "A shortage of the same material is stopping three cells\n\nSituation. In three cells, the same type of cream packaging is arriving late. Each leader has sent a separate concern, but the problem has not reached the supervisor's cascade. The stoppages have recurred four times a week.\n\nTask. Consolidate the problem at the supervisor level and manage it.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "9e9d9d9c5fb7609a",
        {
            "uz_cyrl": "Ҳар бир хавотирнинг маҳсулот, вақт, ячейка ва йўқотилган дақиқаларини текширинг (5W1H). Лидерлар билан 2-даражали каскадли учрашув ўтказиб умумий сабабни аниқланг. Бригадир ваколатидаги таъминот режасини тузинг; юқори ваколат талаб қилса ишлаб чиқариш раҳбари ўринбосарига эскалация қилинг. Ҳаракатлар режаси: масъул, муддат, кутилган натижа. Тўхташ дақиқаларини ҳафталик KPI билан кузатинг ва лидерларга статусни қайтаринг.",
            "ru": "Проверьте по каждой обеспокоенности продукт, время, ячейку и потерянные минуты (5W1H). Проведите с лидерами каскадную встречу 2-го уровня и определите общую причину. Составьте план обеспечения в пределах полномочий бригадира; если требуются более высокие полномочия, эскалируйте заместителю руководителя производства. План действий: ответственный, срок, ожидаемый результат. Отслеживайте минуты остановок по еженедельному KPI и возвращайте лидерам статус.",
            "en": "For each concern, check the product, time, cell and minutes lost (5W1H). Hold a level-2 cascade meeting with the leaders and identify the common cause. Draw up a supply plan within the supervisor's authority; if higher authority is required, escalate to the deputy head of production. Action plan: owner, deadline, expected result. Track the minutes of stoppage with a weekly KPI and report the status back to the leaders.",
        },
    ),
    # kaizen · practical
    97: (
        "95bc78b3e216282b",
        {
            "uz_cyrl": "Участкада ортиқча юриш ва материал ташиш\n\nВазият. Операторлар хомашё ва қадоқ олиш учун ҳужайрадан чиқиб, тор йўлакдан айланиб юради. Паллетлар логистика ҳудудини тўсиб қўяди. Ҳаракатлар ва масофа бўйича маълумот йўқ.\n\nТопшириқ. Жамоа билан оқим ва эргономикани қайта лойиҳалаш учун таҳлил қилинг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Лишние перемещения и перенос материалов на участке\n\nСитуация. Операторы выходят из ячейки за сырьём и упаковкой и ходят в обход по узкому проходу. Паллеты загораживают логистическую зону. Данных о перемещениях и расстояниях нет.\n\nЗадание. Вместе с командой проведите анализ для перепроектирования потока и эргономики.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Excess walking and material handling in the area\n\nSituation. Operators leave the cell to fetch raw materials and packaging and walk the long way round through a narrow aisle. Pallets block the logistics area. There is no data on movements and distances.\n\nTask. Together with the team, analyse the area in order to redesign the flow and ergonomics.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "905871ae1783c677",
        {
            "uz_cyrl": "Гембада аралашмасдан кузатинг; Spaghetti билан ҳаракатни, хронометраж билан олиш/қатнов вақтини ўлчанг. Ҳозирги ҳужайрани масштабли top-view компоновкада белгиланг. Қиймат қўшадиган ва логистика зоналарини граница линияси билан ажратинг; кичик контейнер, фронтал подача, қўл етадиган жой ва оқим йўналишини кўриб чиқинг. Хавфсизлик ва сифатни текшириб, макетда симуляция қилинг, кейин иш жойида синанг. Масофа, кутиш, майдон ва lead time ни таққосланг.",
            "ru": "Наблюдайте на Гембе, не вмешиваясь; измерьте перемещения с помощью Spaghetti, время взятия/хождения — хронометражем. Отметьте текущую ячейку на масштабной компоновке top-view. Разделите зоны, добавляющие ценность, и логистические зоны линией границы; рассмотрите малые контейнеры, фронтальную подачу, зону досягаемости руки и направление потока. Проверив безопасность и качество, проведите симуляцию на макете, затем испытайте на рабочем месте. Сравните расстояние, ожидание, площадь и lead time.",
            "en": "Observe at the Gemba without interfering; measure movement with a Spaghetti diagram and pick-up/travel time with a time study. Mark the current cell on a to-scale top-view layout. Separate the value-adding and logistics zones with a boundary line; consider small containers, front-feed supply, the reach zone and the flow direction. After checking safety and quality, simulate on a mock-up, then test at the workplace. Compare distance, waiting, floor space and lead time.",
        },
    ),
    # kaizen · practical
    98: (
        "cfe34f761dead67c",
        {
            "uz_cyrl": "Кўп хил маҳсулот сабаб иш оқими беқарор\n\nВазият. Ячейкада 18 хил маҳсулот ишлаб чиқарилади. Уч тур маҳсулот ҳажмнинг 75 фоизини ташкил қилади, қолганлари камдан-кам ишлаб чиқарилади. Раҳбар ҳар бир маҳсулот учун алоҳида линия таклиф қилди.\n\nТопшириқ. Маҳсулотларни таҳлил қилиб мос ячейка ва навбатни танланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Поток работ нестабилен из-за большого ассортимента\n\nСитуация. В ячейке производится 18 видов продукции. Три вида дают 75 % объёма, остальные производятся редко. Руководитель предложил отдельную линию для каждого продукта.\n\nЗадание. Проанализируйте продукцию и выберите подходящую ячейку и очерёдность.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "The work flow is unstable because of a wide product range\n\nSituation. The cell makes 18 different products. Three of them account for 75% of the volume; the rest are produced rarely. The manager has proposed a separate line for each product.\n\nTask. Analyse the products and choose a suitable cell and sequence.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "2967b4aa685fe388",
        {
            "uz_cyrl": "PQ таҳлилида P=SKU, Q=миқдор ёки ячейкада банд бўлган вақтни белгиланг; ABC билан таъсирга кўра гуруҳланг. Маҳсулот-процесс матрицасида қайси маҳсулотларда операциялар ўхшашлигини кўринг. Топ маҳсулотларга мос оқимни танланг; кам ҳажмли турлар учун ресурсни ортиқча ажратманг. Қарорни талаб, операциялар, вақт ва чекловлар билан тасдиқлаб, синов режаси тузинг.",
            "ru": "В PQ-анализе задайте P=SKU, Q=количество или время занятости ячейки; сгруппируйте по влиянию с помощью ABC. В матрице «продукт-процесс» посмотрите, у каких продуктов операции схожи. Выберите поток, подходящий для топ-продуктов; не выделяйте избыточных ресурсов на малообъёмные виды. Подтвердите решение спросом, операциями, временем и ограничениями и составьте план испытаний.",
            "en": "In the PQ analysis, set P = SKU and Q = quantity or the time the cell is occupied; group by impact with ABC. In the product–process matrix, see which products have similar operations. Choose a flow that suits the top products; do not allocate excess resources to low-volume types. Confirm the decision against demand, operations, time and constraints, and draw up a trial plan.",
        },
    ),
    # kaizen · practical
    99: (
        "c6fe528bc2ce8217",
        {
            "uz_cyrl": "Битта операция бутун линияни секинлаштиряпти\n\nВазият. Торт безаш линиясида иккинчи операторнинг цикли 92 сония, қолган икки операторники 55 ва 61 сония. Олдида навбат йиғилади, соатлик режа 15 фоизга ортда. Янги одам қўшиш таклифи бор.\n\nТопшириқ. Тор жойни аниқланг ва иш юкини тизимли қайта тақсимланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Одна операция замедляет всю линию\n\nСитуация. На линии украшения тортов цикл второго оператора — 92 секунды, у двух других — 55 и 61 секунда. Перед ним скапливается очередь, почасовой план отстаёт на 15 %. Есть предложение добавить нового человека.\n\nЗадание. Найдите узкое место и системно перераспределите нагрузку.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "One operation is slowing down the whole line\n\nSituation. On the cake-decorating line, the second operator's cycle is 92 seconds, the other two operators' 55 and 61 seconds. A queue builds up in front of that operator, and the hourly plan is 15% behind. There is a proposal to add a new person.\n\nTask. Identify the bottleneck and redistribute the workload systematically.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "29617e8db0a1957b",
        {
            "uz_cyrl": "Графпроцессдаги қиймат қўшадиган қадамларни ва тактни камида 10 ўлчов билан тасдиқланг. Ямадзумида оператор юкларини таққосланг; навбат ва бўш вақтни Гембада кузатинг. Қадамларни қайта тақсимлаб қўлда балансировка қилинг; ҳар операторга янги ишни тушунтиринг ва синанг. Такт, lead time, бир соатлик чиқим ва сифатни қайта ўлчанг. Фақат хавфсиз, сифатли ва кўрсаткичлар билан тасдиқланган стандартни жорий этинг.",
            "ru": "Подтвердите шаги графпроцесса, добавляющие ценность, и такт минимум 10 замерами. Сравните нагрузку операторов на диаграмме Ямадзуми; наблюдайте очередь и простой на Гембе. Перераспределите шаги и выполните ручную балансировку; объясните каждому оператору новую работу и проведите испытание. Повторно измерьте такт, lead time, часовой выпуск и качество. Внедряйте только безопасный, качественный и подтверждённый показателями стандарт.",
            "en": "Confirm the value-adding steps in the process chart and the takt with at least 10 measurements. Compare operator loads on a Yamazumi chart; observe the queue and idle time at the Gemba. Redistribute the steps and balance the line by hand; explain the new work to each operator and run a trial. Re-measure takt, lead time, hourly output and quality. Introduce only a standard that is safe, delivers quality and is confirmed by the metrics.",
        },
    ),
    # kaizen · practical
    100: (
        "350a860709d94a6e",
        {
            "uz_cyrl": "Маҳсулот алмашинувида узоқ созлаш\n\nВазият. Бир ячейкада маҳсулот тури алмашганда созлаш 28 дақиқагача кетади. Баъзи кетма-кетликларда 8 дақиқа, бошқаларида 28 дақиқа. Режалаштириш бўлими маҳсулот тартибини алмаштира олади, аммо аниқ маълумот йўқ.\n\nТопшириқ. Алмашувни қисқартириш учун маълумот тўпланг ва ишни келиштиринг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Долгая наладка при смене продукта\n\nСитуация. В одной ячейке при смене вида продукта наладка занимает до 28 минут. При одних последовательностях — 8 минут, при других — 28 минут. Отдел планирования может изменить порядок продукции, но точных данных нет.\n\nЗадание. Соберите данные для сокращения переналадки и согласуйте работу.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Long setup when switching products\n\nSituation. In one cell, setup takes up to 28 minutes when the product type changes. In some sequences it is 8 minutes, in others 28 minutes. The planning department can change the product order, but there is no precise data.\n\nTask. Gather data to shorten the changeover and coordinate the work.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "025804386d97d6b6",
        {
            "uz_cyrl": "Матрица переналадки тузинг: SKUларни икки ўқда бир хил кетма-кетликда жойланг ва ҳар алмашувни баҳоланг/ўлчанг. Узоқ алмашувларда Гемба ва хронометраж билан қайси қадам вақт олаётганини аниқланг. Маҳсулот кетма-кетлигини алмаштириш вариантини режалаштириш билан кўриб чиқинг; ички қадамларни ажратиш ва тайёрлашни олдиндан қилиш каби синовларни хавфсизлик/сифатга зид бўлмаган ҳолда текширинг. Setup вақти ҳамда режа бажарилишини таққосланг.",
            "ru": "Составьте матрицу переналадки: расположите SKU по двум осям в одинаковой последовательности и оцените/измерьте каждый переход. Для долгих переходов определите с помощью Гембы и хронометража, какой шаг отнимает время. Рассмотрите с планированием вариант изменения последовательности продукции; проверьте испытания, такие как выделение внутренних шагов и подготовка заранее, без ущерба для безопасности/качества. Сравните время setup и выполнение плана.",
            "en": "Build a changeover matrix: place the SKUs on both axes in the same order and rate/measure every changeover. For long changeovers, use the Gemba and a time study to find which step takes the time. Review with the planning department the option of changing the product sequence; test trials such as separating internal steps and preparing in advance, without compromising safety/quality. Compare setup time and plan completion.",
        },
    ),
    # kaizen · practical
    101: (
        "d23b2c4524094b38",
        {
            "uz_cyrl": "Кайдзен таклифи кутилган натижани бермади\n\nВазият. Янги оқим синовида lead time 42 дақиқадан 39 дақиқага тушди, лекин брак 3 фоиздан 6 фоизга чиқди. Жамоа ишни давом эттиришга шошиляпти, A3да фақат ижобий кўрсаткич ёзилган.\n\nТопшириқ. Қарор ва лойиҳа бошқарувини далилга асосланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Кайдзен-предложение не дало ожидаемого результата\n\nСитуация. При испытании нового потока lead time снизился с 42 до 39 минут, но брак вырос с 3 до 6 процентов. Команда спешит продолжить работу, в A3 записан только положительный показатель.\n\nЗадание. Основывайте решение и управление проектом на фактах.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "A Kaizen proposal did not deliver the expected result\n\nSituation. In a trial of the new flow, lead time dropped from 42 to 39 minutes, but defects rose from 3 to 6 percent. The team is in a hurry to carry on, and only the positive indicator is written in the A3.\n\nTask. Base the decision and the project management on evidence.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "308e5abba6d985a2",
        {
            "uz_cyrl": "Синовни вақтинча тўхтатиб, сифатни ҳимояланг. Бошланғич A3 мақсадлари, чекловлари ва KPI ларини текширинг; барча синов натижаларини, жумладан салбийсини ёзинг. 5W1H/дифференциал диагностика билан брак қаерда ва қачон кўтарилганини топинг; сабабларни Ишикава/5 Why билан текширинг. Қарорларни фойда/амалга ошириш қийинлигига кўра устуворланг, қайта тест қилинг. KPI лар бирга яхшиланмагунча кўламни кенгайтирманг.",
            "ru": "Временно остановите испытание и защитите качество. Проверьте цели, ограничения и KPI стартового A3; запишите все результаты испытаний, включая отрицательные. С помощью 5W1H/дифференциальной диагностики найдите, где и когда вырос брак; проверьте причины с помощью Исикавы/5 Why. Расставьте приоритеты решений по пользе/сложности внедрения, проведите повторный тест. Не расширяйте масштаб, пока все KPI не улучшатся вместе.",
            "en": "Pause the trial for now and protect quality. Check the goals, constraints and KPIs of the initial A3; record all trial results, including the negative ones. Use 5W1H/differential diagnosis to find where and when defects rose; check the causes with Ishikawa/5 Why. Prioritise the decisions by benefit/difficulty of implementation and test again. Do not widen the scope until the KPIs improve together.",
        },
    ),
    # kaizen · practical
    102: (
        "ec01eab13bd8842a",
        {
            "uz_cyrl": "Лидерлар ўқитиш натижасини назорат қилмаяпти\n\nВазият. Бир нечта лидерлар ходимларни янги операцияга ўргатган, лекин таълим режасида натижа йўқ, матрица ўзгармаган. Бир хил хатолар такрорланмоқда.\n\nТопшириқ. Бригадир сифатида ўқитиш тизимини тикланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Лидеры не контролируют результат обучения\n\nСитуация. Несколько лидеров обучили сотрудников новой операции, но в плане обучения нет результата, матрица не изменилась. Повторяются одни и те же ошибки.\n\nЗадание. Как бригадир, восстановите систему обучения.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Leaders are not checking the results of training\n\nSituation. Several leaders have trained workers in a new operation, but the training plan shows no result and the matrix has not changed. The same mistakes keep recurring.\n\nTask. As the supervisor, restore the training system.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "63af27633bd7181a",
        {
            "uz_cyrl": "Лидерлар билан Гембада ишни кузатинг. Маҳоратлар рўйхати ва матрицани текширинг; ўқитувчи эксперт ёки юқори даражадами, тасдиқланг. Лист разбивки работда 7 гача муҳим қадам, диққат жиҳатлари ва сабаблар борлигини кўринг. I DO/WE DO/YOU DO бўйича лидерларга амалий coaching беринг. WE DO/YOU DO натижасини текшириб, ўрганди/ўрганмади, имзо ва матрицани янгиланг; хатоларни қайта кузатинг.",
            "ru": "Понаблюдайте за работой на Гембе вместе с лидерами. Проверьте перечень навыков и матрицу; подтвердите, что обучающий — эксперт или имеет высокий уровень. Посмотрите, есть ли в листе разбивки работы до 7 важных шагов, ключевые моменты и причины. Дайте лидерам практический coaching по схеме I DO/WE DO/YOU DO. Проверив результат WE DO/YOU DO, обновите отметку «обучен/не обучен», подпись и матрицу; повторно понаблюдайте за ошибками.",
            "en": "Observe the work at the Gemba together with the leaders. Check the skills list and the matrix; confirm that the trainer is an expert or at a high level. See whether the job breakdown sheet has up to 7 important steps, key points and reasons. Give the leaders hands-on coaching following I DO/WE DO/YOU DO. After checking the WE DO/YOU DO result, update trained/not trained, the signature and the matrix; observe the mistakes again.",
        },
    ),
    # kaizen · practical
    103: (
        "2d0c9fe510e12e8d",
        {
            "uz_cyrl": "Такрорий хавотирлар каскадда жавобсиз қоляпти\n\nВазият. Лидерлар учрашувига бир хил хавотирлар келмоқда: тайёр маҳсулотни кейинги бўлимга топшириш вақти номаълум. Аввалги учрашувларда масъул тайинланмаган, хавотир муаллифлари жавоб олмаяпти.\n\nТопшириқ. Каскадли учрашувни натижага йўналтиринг ва муаммоларни ёпиш тартибини айтинг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Повторяющиеся обеспокоенности остаются без ответа на каскаде\n\nСитуация. На встречу лидеров поступают одни и те же обеспокоенности: неизвестно время передачи готовой продукции в следующий отдел. На прошлых встречах ответственный не был назначен, авторы обеспокоенностей не получают ответа.\n\nЗадание. Направьте каскадную встречу на результат и назовите порядок закрытия проблем.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Recurring concerns go unanswered in the cascade\n\nSituation. The same concerns keep coming to the leaders' meeting: the time for handing finished products over to the next department is unknown. No owner was assigned at earlier meetings, and the authors of the concerns get no answer.\n\nTask. Make the cascade meeting result-oriented and state the procedure for closing problems.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "908d15cd41ccbb39",
        {
            "uz_cyrl": "Олдинги хавотирлар статусини кўриб чиқинг, эгаларини тингланг, ҳолатни 5W1H билан аниқлаштиринг. Ҳар бир масала учун ечим/вақтинчалик чора, масъул, келишилган муддат ва KPI белгиланг; масъул ролини масъул бу вазифани қабул қилганини тасдиқланг. Бригадир ҳал қилолмайдиган муаммони кейинги даражага муддатни кутмасдан эскалация қилинг. Муаллифга статус қайтсин, ечим тасдиқлангач ютуқлар қисмига кўчирсин. Такрорланиш сони ва топшириш вақти билан текширинг.",
            "ru": "Рассмотрите статус прежних обеспокоенностей, выслушайте тех, кто их поднял, уточните ситуацию по 5W1H. Для каждого вопроса определите решение/временную меру, ответственного, согласованный срок и KPI; подтвердите роль ответственного — что ответственный принял эту задачу. Проблему, которую бригадир решить не может, эскалируйте на следующий уровень, не дожидаясь срока. Статус должен вернуться к автору, а после подтверждения решения — перейти в раздел достижений. Проверяйте по числу повторений и времени передачи.",
            "en": "Review the status of earlier concerns, listen to the people who raised them, and clarify the situation with 5W1H. For each issue set a solution/temporary measure, an owner, an agreed deadline and a KPI; confirm the owner role — that the owner has accepted this task. Escalate a problem the supervisor cannot solve to the next level without waiting for the deadline. The status should go back to the author, and once the solution is confirmed it moves to the achievements section. Check by the number of recurrences and the handover time.",
        },
    ),
    # kaizen · practical
    104: (
        "30da337e7ce8bba4",
        {
            "uz_cyrl": "Янги компоновка жорий қилинди, аммо стандарт йўқ\n\nВазият. Ускуналар жойи ўзгартирилган. Дастлаб иш тезлашди, аммо икки ҳафтада операторлар материалларни турлича жойлаштира бошлади, йўлак яна тўсилди. Чизма эскирган.\n\nТопшириқ. Янги ҳолатни барқарорлаштириш механизмини тузинг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Новая компоновка внедрена, но стандарта нет\n\nСитуация. Расположение оборудования изменено. Сначала работа ускорилась, но за две недели операторы начали раскладывать материалы по-разному, проход снова загромождён. Чертёж устарел.\n\nЗадание. Создайте механизм стабилизации нового состояния.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "A new layout was introduced, but there is no standard\n\nSituation. The equipment has been moved. At first the work sped up, but within two weeks the operators began placing materials in different ways and the aisle was blocked again. The drawing is out of date.\n\nTask. Build a mechanism to stabilise the new state.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "0a43ac9a9d082b10",
        {
            "uz_cyrl": "Масштабли top-view чизмани янгиланг: ускуналар ўлчами/жойи, операторлар, оқим, кириш-чиқиш, логистика йўлаги ва граница линияси. Хавфсизлик, эргономика ва кичик контейнер/подача қоидаларини текширинг. Янги стандартни иш жойида кўрсатинг; лидерларни ўқитинг. 3 ҳафталик мустаҳкамлаш режасини белгиланг, назорат учун масъул тайинланг ва стенд/аудит/очилиш-ёпилишда камчиликларни кузатинг. A3да олдин-жараён-кейин, KPI ва салбий синовларни ҳужжатлаштиринг.",
            "ru": "Обновите масштабный чертёж top-view: размер/расположение оборудования, операторы, поток, вход-выход, логистический проход и линия границы. Проверьте правила безопасности, эргономики и малых контейнеров/подачи. Покажите новый стандарт на рабочем месте; обучите лидеров. Установите 3-недельный план закрепления, назначьте ответственного за контроль и отслеживайте недочёты на стенде/аудите/открытии-закрытии смены. Задокументируйте в A3 «до — процесс — после», KPI и отрицательные испытания.",
            "en": "Update the scaled top-view drawing: equipment size/position, operators, flow, entry-exit, logistics aisle and boundary line. Check the safety, ergonomics and small container/supply rules. Show the new standard at the workplace; train the leaders. Set a 3-week sustainment plan, assign an owner for monitoring, and track shortcomings on the board/in audits/at shift opening and closing. Document before-process-after, KPIs and negative trials in the A3.",
        },
    ),
    # kaizen · practical
    105: (
        "ea1f1012f6e2c067",
        {
            "uz_cyrl": "A3 лойиҳа режасида жамоа ва муддатлар ноаниқ\n\nВазият. Буюртмачи ячейкани яхшилашни сўради, аммо ҳозирги ҳолат, мақсадли кўрсаткич ва чекловлар ёзилмаган. Жамоа таркиби икки киши, якун санаси белгиланмаган.\n\nТопшириқ. Ишни тўғри бошлаш учун биринчи навбатдаги ишларни тартибланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "В плане проекта A3 неясны команда и сроки\n\nСитуация. Заказчик попросил улучшить ячейку, но текущее состояние, целевой показатель и ограничения не записаны. Команда состоит из двух человек, дата завершения не установлена.\n\nЗадание. Расставьте по порядку первоочередные действия, чтобы правильно начать работу.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "The team and deadlines are unclear in the A3 project plan\n\nSituation. The sponsor asked for the cell to be improved, but the current state, the target indicator and the constraints have not been written down. The team has two people and no end date has been set.\n\nTask. Put the first-priority actions in order to start the work correctly.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "ed1c88bf853b46dc",
        {
            "uz_cyrl": "Буюртмачи билан интервью: ҳозирги ҳолат, янги ҳолат, мақсадли ўлчовлар ва чекловларни аниқланг. Бошланғич A3да аниқ сонли мақсадлар ва амалий натижаларни, 4–10 кишилик жамоа таркиби ва вазифаларни, босқичлар муддатини ёзинг. Жамоа йиғилишларининг доимий вақти ва жойини белгиланг, бошланғич KPI маълумотлари билан лойиҳа стендини яратинг. A3 ни буюртмачига тасдиқлатинг, сўнг Гембада таҳлилни бошланг.",
            "ru": "Интервью с заказчиком: определите текущее состояние, новое состояние, целевые измерения и ограничения. В стартовом A3 запишите конкретные числовые цели и практические результаты, состав команды из 4–10 человек и задачи, сроки этапов. Установите постоянное время и место встреч команды, создайте стенд проекта с исходными данными KPI. Утвердите A3 у заказчика, затем начните анализ на Гембе.",
            "en": "Interview the sponsor: define the current state, the new state, the target measures and the constraints. In the initial A3 write specific numeric goals and practical results, a team of 4–10 people with their tasks, and the deadlines of the stages. Set a regular time and place for team meetings and create a project board with the baseline KPI data. Have the sponsor approve the A3, then start the analysis at the Gemba.",
        },
    ),
    # production · theory
    126: (
        "e68bdd8a54cdbcdb",
        {
            "uz": "Mahsulotning texnik kartasini tekshirish uchun qaysi tranzaksiyadan foydalaniladi?",
            "ru": "Какая транзакция используется для проверки технической карты продукта?",
            "en": "Which transaction is used to check a product's technical card?",
        },
        "113d3d8701606293",
        {
            "uz": "C203 tranzaksiyasidan (Display Master Recipe — master-retseptni/texnologik kartani ko‘rish).",
            "ru": "Транзакция C203 (Display Master Recipe — просмотр мастер-рецепта/технологической карты).",
            "en": "Transaction C203 (Display Master Recipe — viewing the master recipe/technological card).",
        },
    ),
    # production · theory
    127: (
        "f00e2780bd0553ec",
        {
            "uz": "C203 tranzaksiyasi nima maqsadda foydalaniladi?",
            "ru": "Для чего используется транзакция C203?",
            "en": "What is transaction C203 used for?",
        },
        "720a266e8e27e6f5",
        {
            "uz": "Mahsulotning texnik (texnologik) kartasini — master-retseptni faqat ko‘rish rejimida ochib, undagi ma’lumotlarni (Lead Time, operatsiya fazalari, xomashyo tarkibi) tekshirish uchun.",
            "ru": "Чтобы открыть техническую (технологическую) карту продукта — мастер-рецепт — только в режиме просмотра и проверить её данные (Lead Time, фазы операций, состав сырья).",
            "en": "To open a product's technical (technological) card — the master recipe — in view-only mode and check its data (Lead Time, operation phases, raw material composition).",
        },
    ),
    # production · theory
    132: (
        "df548f084d9ee0ec",
        {
            "uz": "COGI tranzaksiyasidan nima maqsadda foydalaniladi?",
            "ru": "Для чего используется транзакция COGI?",
            "en": "What is transaction COGI used for?",
        },
        "7f76b2dea8dda8fb",
        {
            "uz": "Ishlab chiqarish buyurtmalari bo‘yicha xato bilan o‘tgan tovar harakatlarini (masalan, xomashyo qoldig‘i yetishmaganligi sababli o‘tmagan spisaniye yoki qabul qilishni) ko‘rib chiqish va to‘g‘rilash uchun.",
            "ru": "Для просмотра и исправления товарных движений по производственным заказам, прошедших с ошибкой (например, списания или приёмки, не прошедших из-за нехватки остатка сырья).",
            "en": "To review and correct goods movements on production orders that failed with an error (for example, a write-off or receipt that did not post because the raw material stock was insufficient).",
        },
    ),
    # production · theory
    133: (
        "343c0db88e67febd",
        {
            "uz": "Yacheykadagi qoldiq (ostatka) nima maqsadda o‘chiriladi?",
            "ru": "Для чего удаляется остаток в ячейке?",
            "en": "Why is the leftover stock (ostatka) in a cell cleared?",
        },
        "9f7debd774d0cc42",
        {
            "uz": "Tizimdagi qoldiq amaldagi qoldiqqa mos kelmaganda yoki ortiqcha/noto‘g‘ri qoldiq qolganda, u to‘g‘rilanishi va keyingi ishlab chiqarish operatsiyalari xatosiz o‘tishi uchun.",
            "ru": "Когда остаток в системе не совпадает с фактическим или остался лишний/неверный остаток — чтобы он был исправлен и следующие производственные операции проходили без ошибок.",
            "en": "When the stock in the system does not match the actual stock, or an excess/incorrect balance remains — so that it is corrected and the next production operations post without errors.",
        },
    ),
    # production · theory
    134: (
        "16451fdd1f780664",
        {
            "uz": "MIGO tranzaksiyasidan nima maqsadda foydalaniladi?",
            "ru": "Для чего используется транзакция MIGO?",
            "en": "What is transaction MIGO used for?",
        },
        "c7df66c53f778371",
        {
            "uz": "Tovar harakatlarini rasmiylashtirish uchun: omborga qabul qilish, ombordan chiqarish (spisaniye), omborlararo ko‘chirish va boshqa material harakatlari.",
            "ru": "Для оформления товарных движений: приёмка на склад, отпуск со склада (списание), перемещение между складами и другие движения материалов.",
            "en": "To post goods movements: receipt into the warehouse, issue from the warehouse (write-off), transfer between warehouses and other material movements.",
        },
    ),
    # production · theory
    135: (
        "f3695ea3a31ae8cd",
        {
            "uz": "CORS tranzaksiyasidan nima maqsadda foydalaniladi?",
            "ru": "Для чего используется транзакция CORS?",
            "en": "What is transaction CORS used for?",
        },
        "de0da84c7749f56e",
        {
            "uz": "Ishlab chiqarish buyurtmasidagi noto‘g‘ri tasdiqlashni (confirmation) bekor qilish uchun.",
            "ru": "Для отмены ошибочного подтверждения (confirmation) в производственном заказе.",
            "en": "To cancel an incorrect confirmation on a production order.",
        },
    ),
    # production · theory
    136: (
        "d0b5fd3e95e55e3f",
        {
            "uz_cyrl": "Эффективность формуласига таъсир қиладиган омилларни санаб беринг",
            "ru": "Перечислите факторы, влияющие на формулу эффективности",
            "en": "List the factors that affect the Efficiency formula",
        },
        "9bb713cd9aea29a6",
        {
            "uz_cyrl": "1. Трудоёмкост\n2. Verifixдаги ишланган вақт\n3. Ожидания (кутишлар). Бир кишига тўғри келадиган кутиш дақиқалари.\n4. Ишга эрта келиш\n5. Кайдзен вақти",
            "ru": "1. Трудоёмкость\n2. Отработанное время по Verifix\n3. Ожидания (простои). Минуты ожидания на одного человека.\n4. Ранний приход на работу\n5. Время на Кайдзен",
            "en": "1. Trudoyomkost (labour content)\n2. Time worked per Verifix\n3. Waiting (ojidaniya). Waiting minutes per person.\n4. Early arrival at work\n5. Kaizen time",
        },
    ),
    # production · theory
    151: (
        "f1e075837a0ec1ff",
        {
            "uz_cyrl": "Ожидания, эрта келиш ва 10 дақиқа Кайдзен каби майда тузатишларни ҳисобга олманг. Одам сони икки баравар кўпайди, лекин ҳар бир киши Verifixда икки баравар кам ишлади. Трудоёмкост ўзгармади. Самарадорлик фоизи ўзгарадими? Асосланг.",
            "ru": "Не учитывайте мелкие поправки — ожидания, ранний приход и 10 минут Кайдзен. Число людей выросло вдвое, но каждый отработал в Verifix вдвое меньше. Трудоёмкость не изменилась. Изменится ли процент эффективности? Обоснуйте.",
            "en": "Ignore small adjustments such as waiting (ojidaniya), early arrival and the 10 minutes of Kaizen. The headcount doubled, but each person worked half as much in Verifix. Trudoyomkost (labour content) did not change. Does the Efficiency percentage change? Justify your answer.",
        },
        "bc0d8d506f44a204",
        {
            "uz_cyrl": "Йўқ. Имконият жами Verifix вақтидан ҳисобланади (одам × вақт), у ўзгармади. Мезон: «йўқ» ва сабаби «жами Verifix вақти».",
            "ru": "Нет. Возможное время считается от суммарного времени Verifix (люди × время), а оно не изменилось. Критерий: «нет» и причина «суммарное время Verifix».",
            "en": "No. Capacity is calculated from total Verifix time (people × time), and it did not change. Criterion: «no» and the reason «total Verifix time».",
        },
    ),
    # production · practical
    128: (
        "f8aeb147f5a0b6e8",
        {
            "uz": "C203 tranzaksiyasiga qanday kiriladi?",
            "ru": "Как войти в транзакцию C203?",
            "en": "How do you open transaction C203?",
        },
        "4040f508692ee5f6",
        {
            "uz": "SAP bosh oynasidagi buyruqlar qatoriga C203 yozilib, Enter bosiladi. Ochilgan oynada Plant (zavod), Material (mahsulot kodi) va Profile/Recipe guruhi kiritilib, Enter bosiladi.",
            "ru": "В командной строке главного окна SAP вводится C203 и нажимается Enter. В открывшемся окне вводятся Plant (завод), Material (код продукта) и группа Profile/Recipe, затем нажимается Enter.",
            "en": "Type C203 in the command field of the SAP main window and press Enter. In the window that opens, enter the Plant, the Material (product code) and the Profile/Recipe group, then press Enter.",
        },
    ),
    # production · practical
    129: (
        "ac4cc801694b1f44",
        {
            "uz": "C203 da mahsulotning Lead Time (ishlab chiqarish muddati) qanday tekshiriladi?",
            "ru": "Как в C203 проверить Lead Time (срок производства) продукта?",
            "en": "How do you check a product's Lead Time (production lead time) in C203?",
        },
        "bc345306ece53a5d",
        {
            "uz": "Master-retsept ochilgandan so‘ng Header (sarlavha) qismiga o‘tib, Lead Time / Scheduling (muddatlar) ma’lumotlari ko‘riladi.",
            "ru": "После открытия мастер-рецепта перейти в раздел Header (заголовок) и посмотреть данные Lead Time / Scheduling (сроки).",
            "en": "Once the master recipe is open, go to the Header section and view the Lead Time / Scheduling data.",
        },
    ),
    # production · practical
    130: (
        "71066a3322acae4d",
        {
            "uz": "C203 da operatsiya fazalari qayerdan tekshiriladi?",
            "ru": "Где в C203 проверяются фазы операций?",
            "en": "Where in C203 do you check the operation phases?",
        },
        "6128931da74093b3",
        {
            "uz": "Master-retseptning Operation Overview (Operatsiyalar ro‘yxati) qismidan — undagi operatsiyalar va ularning fazalari ko‘riladi.",
            "ru": "В разделе Operation Overview (список операций) мастер-рецепта — там видны операции и их фазы.",
            "en": "In the master recipe's Operation Overview (list of operations) section — it shows the operations and their phases.",
        },
    ),
    # production · practical
    131: (
        "81b3f6b76427dd05",
        {
            "uz": "C203 da mahsulot ishlab chiqarish uchun sarflanadigan xomashyo (syryo) qanday tekshiriladi?",
            "ru": "Как в C203 проверить сырьё, расходуемое на производство продукта?",
            "en": "How do you check in C203 the raw materials used to make a product?",
        },
        "560a943cd9f03cf1",
        {
            "uz": "Material Assignment / Component Overview (Materiallar tarkibi) qismiga o‘tiladi — u yerda ishlab chiqarishga sarflanadigan xomashyo va ularning miqdori ko‘rsatiladi.",
            "ru": "Перейти в раздел Material Assignment / Component Overview (состав материалов) — там указаны сырьё, расходуемое на производство, и его количество.",
            "en": "Go to the Material Assignment / Component Overview (material composition) section — it shows the raw materials consumed in production and their quantities.",
        },
    ),
    # production · practical
    152: (
        "e372e36c5ac8d5a0",
        {
            "uz_cyrl": "Бригаданинг бир кунлик маълумоти:\n\nИшлаб чиқариш плани: 7 200 одам-дақиқа\nТрудоёмкост (факт): 6 318 одам-дақиқа\nҲисоботдаги ходимлар: 19 киши\nVerifix бўйича жами ишланган вақт: 150 соат\n\nОжидания, эрта келиш ва Кайдзен каби майда тузатишларни ҳисобга олманг.\nШу кун учун Самарадорлик фоизини ҳисобланг. Формулани ёзинг, ҳар бир қадамни кўрсатинг ва берилган сонлардан қайсиларини олмаганингизни сабаби билан айтинг.",
            "ru": "Данные бригады за один день:\n\nПлан производства: 7 200 человеко-минут\nТрудоёмкость (факт): 6 318 человеко-минут\nСотрудников в отчёте: 19 человек\nВсего отработано по Verifix: 150 часов\n\nНе учитывайте мелкие поправки — ожидания, ранний приход и Кайдзен.\nРассчитайте процент эффективности за этот день. Напишите формулу, покажите каждый шаг и скажите, какие из данных чисел вы не использовали и почему.",
            "en": "The team's data for one day:\n\nProduction plan: 7,200 person-minutes\nTrudoyomkost (actual): 6,318 person-minutes\nEmployees in the report: 19 people\nTotal time worked per Verifix: 150 hours\n\nIgnore small adjustments such as waiting (ojidaniya), early arrival and Kaizen.\nCalculate the Efficiency percentage for this day. Write the formula, show every step and say which of the given numbers you did not use, and why.",
        },
        "2d00e628e03e6adb",
        {
            "uz_cyrl": "Намунавий ечим\nФормула: Самарадорлик = трудоёмкост ÷ Ишлаш мумкин бўлган вақт; Ишлаш мумкин бўлган вақт = Verifix вақт × 0,9.\nСоатни дақиқага ўтказиш: 150 × 60 = 9 000 дақиқа.\nИшлаш мумкин бўлган вақт: 9 000 × 0,9 = 8 100.\nНатижа: 6 318 ÷ 8 100 = 0,78 = 78%.\nОлинмаган сонлар: ишлаб чиқариш плани (у «Режа бажарилиши»да керак, Самарадорликда эмас). Ҳисоботдаги ходимлар сони ҳам олинмайди, у фақат майда тузатишларда ишлатилади, улар эса шартга кўра ҳисобга олинмайди.",
            "ru": "Образец решения\nФормула: Эффективность = трудоёмкость ÷ возможное рабочее время; возможное рабочее время = время Verifix × 0,9.\nПеревод часов в минуты: 150 × 60 = 9 000 минут.\nВозможное рабочее время: 9 000 × 0,9 = 8 100.\nРезультат: 6 318 ÷ 8 100 = 0,78 = 78%.\nНе использованные числа: план производства (он нужен для «Выполнения плана», а не для эффективности). Число сотрудников в отчёте тоже не используется — оно нужно только для мелких поправок, а их по условию не учитывают.",
            "en": "Model solution\nFormula: Efficiency = trudoyomkost ÷ available working time; available working time = Verifix time × 0.9.\nConverting hours to minutes: 150 × 60 = 9,000 minutes.\nAvailable working time: 9,000 × 0.9 = 8,100.\nResult: 6,318 ÷ 8,100 = 0.78 = 78%.\nNumbers not used: the production plan (it is needed for «Plan completion», not for Efficiency). The number of employees in the report is not used either — it is only used in the small adjustments, which the task says to ignore.",
        },
    ),
    # production · practical
    153: (
        "77c0482d13d8668f",
        {
            "uz": "Bugun sizning liniyangizda (yacheykangizda) qilingan bitta mahsulotni SAP'dan toping. Bugunga unga necha dona yoki kg plan chiqqanini ayting.",
            "ru": "Найдите в SAP один продукт, сделанный сегодня на вашей линии (в вашей ячейке). Скажите, какой план в штуках или кг на него выпущен на сегодня.",
            "en": "Find in SAP one product made today on your line (in your cell). Say how many pieces or kg are planned for it today.",
        },
        None,
        None,
    ),
    # production · practical
    154: (
        "1c5d1270ac7ff44a",
        {
            "uz": "Bugun sizning smenangizga nechta turli mahsulotga plan chiqqanini sanab bering.",
            "ru": "Посчитайте, на сколько разных продуктов сегодня выпущен план на вашу смену.",
            "en": "Count how many different products have a plan for your shift today.",
        },
        None,
        None,
    ),
    # production · practical
    155: (
        "d71611ee6d7681f8",
        {
            "uz": "Kechagi smenada shu mahsulotga qancha plan bo‘lganini va qanchasi tasdiqlanganini ko‘rsating.",
            "ru": "Покажите, какой был план на этот продукт во вчерашней смене и сколько из него подтверждено.",
            "en": "Show what the plan for this product was on yesterday's shift and how much of it was confirmed.",
        },
        None,
        None,
    ),
    # production · practical
    156: (
        "f3ab43eab4705f69",
        {
            "uz": "Planning bir qismini tasdiqlab bering: oldin 200 tasini, keyin qolganini. Har ikkala tasdiq SAP'da qayerda ko‘rinishini ko‘rsating.",
            "ru": "Подтвердите план частями: сначала 200 штук, затем остальное. Покажите, где в SAP видны оба подтверждения.",
            "en": "Confirm the plan in parts: first 200, then the rest. Show where both confirmations appear in SAP.",
        },
        None,
        None,
    ),
    # production · practical
    157: (
        "149ded7c128aaa4a",
        {
            "uz": "Noto‘g‘ri miqdor bilan tasdiqlab qo‘ydingiz, masalan 430 o‘rniga 480. Buni qanday to‘g‘rilaysiz (bekor qilish yoki storno)? Ko‘rsating",
            "ru": "Вы подтвердили неверное количество, например 480 вместо 430. Как вы это исправите (отмена или сторно)? Покажите",
            "en": "You confirmed the wrong quantity, for example 480 instead of 430. How do you correct it (cancellation or a storno reversal)? Show it",
        },
        None,
        None,
    ),
    # production · practical
    158: (
        "d803a81f8a743931",
        {
            "uz": "Brak yoki chiqindi miqdorini tasdiqlashda qayerga kiritasiz? Ko‘rsating.",
            "ru": "Куда при подтверждении вы вносите количество брака или отходов? Покажите.",
            "en": "When confirming, where do you enter the quantity of defects or waste? Show it.",
        },
        None,
        None,
    ),
    # production · practical
    159: (
        "5dfdb2ffec2ee841",
        {
            "uz": "Tasdiqlaganingizdan keyin morozilka yoki otpravka uni ko‘rayotganini qanday tekshirasiz?",
            "ru": "Как после подтверждения вы проверяете, что морозилка или отправка его видит?",
            "en": "After confirming, how do you check that the freezer or dispatch can see it?",
        },
        None,
        None,
    ),
    # production · practical
    160: (
        "68819caea0bce358",
        {
            "uz": "Smena tugashiga 10 daqiqa qoldi, plan 80% bajarilgan. Yordamchingiz «to‘liq tasdiqlab qo‘yaylik, ertaga to‘ldiramiz» deyapti. Nima qilasiz va SAP'da nima kiritasiz?",
            "ru": "До конца смены 10 минут, план выполнен на 80%. Ваш помощник говорит: «давайте подтвердим полностью, завтра доделаем». Что вы сделаете и что внесёте в SAP?",
            "en": "10 minutes are left until the end of the shift and the plan is 80% done. Your assistant says «let's confirm it in full, we'll make up the rest tomorrow». What do you do and what do you enter in SAP?",
        },
        None,
        None,
    ),
    # production · practical
    161: (
        "ac78dbf59a22cdcb",
        {
            "uz": "Siz tasdiqlamasdan ketib qoldingiz, keyingi smena sizning planingizni ko‘ryapti. Bu nimaga olib keladi?",
            "ru": "Вы ушли, не подтвердив, и следующая смена видит ваш план. К чему это приведёт?",
            "en": "You left without confirming, and the next shift sees your plan. What does this lead to?",
        },
        None,
        None,
    ),
    # production · practical
    162: (
        "33cb190abe8e1c36",
        {
            "uz": "Bugungi mahsulotlardan birini tanlang. Uning retsepturasi yoki tarkibi bo‘yicha qancha xomashyo kerakligini SAP'dan ko‘rsating.",
            "ru": "Выберите один из сегодняшних продуктов. Покажите в SAP, сколько сырья нужно по его рецептуре или составу.",
            "en": "Pick one of today's products. Show in SAP how much raw material its recipe or composition requires.",
        },
        None,
        None,
    ),
    # production · practical
    163: (
        "468298f28e5bd4e9",
        {
            "uz": "Shu planga kerakli xomashyo sizning bo‘limga berilganmi? Tekshiring.",
            "ru": "Выдано ли вашему отделу сырьё, нужное под этот план? Проверьте.",
            "en": "Have the raw materials needed for this plan been issued to your department? Check.",
        },
        None,
        None,
    ),
    # production · practical
    164: (
        "cba041dfb7010c71",
        {
            "uz": "Smena o‘rtasida xomashyo yetmay qoldi, masalan 15 kg qaymoq. Dop zayavkani SAP'da yaratib ko‘rsating yoki qayerda yaratilishini ko‘rsating.",
            "ru": "В середине смены не хватило сырья, например 15 кг сливок. Создайте доп. заявку в SAP или покажите, где она создаётся.",
            "en": "Mid-shift you ran short of a raw material, for example 15 kg of cream. Create an additional request (dop zayavka) in SAP, or show where it is created.",
        },
        None,
        None,
    ),
    # production · practical
    165: (
        "8dd7b6943a2f141d",
        {
            "uz": "Oxirgi 7 kunda sizning liniyangizdan nechta dop zayavka berilganini toping. Ularning asosiy sababi nima bo‘lgan?",
            "ru": "Найдите, сколько доп. заявок подала ваша линия за последние 7 дней. Какова была их основная причина?",
            "en": "Find how many additional requests (dop zayavka) your line has made in the last 7 days. What was their main reason?",
        },
        None,
        None,
    ),
    # production · practical
    166: (
        "6cc2b914ef222922",
        {
            "uz": "Planni ikki marta qisman tasdiqlang: avval 300, keyin 240. Ikkala yozuv SAP'da qayerda ko‘rinishini ko‘rsating.",
            "ru": "Подтвердите план частично дважды: сначала 300, затем 240. Покажите, где в SAP видны обе записи.",
            "en": "Partially confirm the plan twice: first 300, then 240. Show where both entries appear in SAP.",
        },
        None,
        None,
    ),
    # production · practical
    167: (
        "58e82bf146bc760b",
        {
            "uz": "Bugungi mahsulotingiz bo‘yicha sizning tasdig‘ingizni morozilka yoki otpravka qabul qilgan miqdor bilan solishtiring.\nFarq bor: siz 540 tasdiqlagansiz, morozilka 510 qabul qilgan. 30 tani SAP'da qayerdan qidirasiz (brak, vozvrat, hali qabul qilinmagan)?",
            "ru": "Сравните ваше подтверждение по сегодняшнему продукту с количеством, принятым морозилкой или отправкой.\nЕсть разница: вы подтвердили 540, морозилка приняла 510. Где в SAP вы будете искать 30 штук (брак, возврат, ещё не принято)?",
            "en": "Compare your confirmation for today's product with the quantity the freezer or dispatch accepted.\nThere is a difference: you confirmed 540, the freezer accepted 510. Where in SAP do you look for the 30 (defects, return, not yet accepted)?",
        },
        None,
        None,
    ),
    # production · practical
    169: (
        "dcce124201678cc6",
        {
            "uz": "Oxirgi 3 kunda tasdiqlangan va qabul qilingan miqdori farq qilgan planlarni toping.",
            "ru": "Найдите планы за последние 3 дня, у которых подтверждённое и принятое количество различались.",
            "en": "Find the plans from the last 3 days whose confirmed and accepted quantities differed.",
        },
        None,
        None,
    ),
    # production · practical
    170: (
        "4b8d538e89295f29",
        {
            "uz": "Smenani topshirishdan oldin SAP'da nimalarni tekshirasiz? Ro‘yxatini ayting va har birini ekranda ko‘rsating.",
            "ru": "Что вы проверяете в SAP перед сдачей смены? Назовите список и покажите каждый пункт на экране.",
            "en": "What do you check in SAP before handing over the shift? Name the list and show each item on screen.",
        },
        None,
        None,
    ),
    # production · practical
    171: (
        "43ac02ce9428f631",
        {
            "uz": "6 kg qoldiqni vozvrat qiling",
            "ru": "Оформите возврат остатка 6 кг",
            "en": "Return the 6 kg of leftover stock",
        },
        None,
        None,
    ),
    # production · practical
    172: (
        "ade370a29dea53c2",
        {
            "uz": "Bajarilmagan 60 dona sababini izohga yozing",
            "ru": "Запишите в комментарий причину невыполнения 60 штук",
            "en": "Write the reason for the 60 pieces not produced in the comment",
        },
        None,
        None,
    ),
    # production · practical
    173: (
        "a8c4326512c7dbbf",
        {
            "uz": "Bugungi mahsulotingiz partiya (batch) bo‘yicha yuritiladimi? Partiya nomerini va ishlab chiqarilgan hamda yaroqlilik sanalarini toping.",
            "ru": "Ведётся ли ваш сегодняшний продукт по партиям (batch)? Найдите номер партии, дату производства и срок годности.",
            "en": "Is today's product managed in batches? Find the batch number and its production and expiry dates.",
        },
        None,
        None,
    ),
    # production · practical
    174: (
        "31b9d22df87c1f37",
        {
            "uz": "Siz to‘g‘ri tasdiqlagansiz, lekin morozilka qabul qilmagan. Mahsulot 2 kundan beri SAP'da «yo‘lda». Bu kim uchun xavf? Siz nima qilasiz?",
            "ru": "Вы подтвердили правильно, но морозилка не приняла. Продукт уже 2 дня «в пути» в SAP. Для кого это риск? Что вы сделаете?",
            "en": "You confirmed correctly, but the freezer has not accepted it. The product has been «in transit» in SAP for 2 days. Who is this a risk for? What do you do?",
        },
        None,
        None,
    ),
    # production · practical
    175: (
        "75a649eab5fd1aba",
        {
            "uz": "Bugungi mahsulotingizning tex kartasini SAP'da oching. Qaysi tranzaksiya yoki menyudan kirdingiz?",
            "ru": "Откройте в SAP техкарту вашего сегодняшнего продукта. Через какую транзакцию или меню вы вошли?",
            "en": "Open the technical card of today's product in SAP. Which transaction or menu did you use to get there?",
        },
        None,
        None,
    ),
    # production · practical
    176: (
        "dff11155c1737f8f",
        {
            "uz": "Mahsulot kodini bilmaysiz, faqat nomini bilasiz. Kodni SAP'da qidirib toping",
            "ru": "Вы не знаете код продукта, знаете только название. Найдите код в SAP",
            "en": "You do not know the product code, only its name. Find the code in SAP",
        },
        None,
        None,
    ),
    # production · practical
    177: (
        "013c9a65d78ad90d",
        {
            "uz": "Operatsiyalar (operatsiya va faza) qismini oching. Nechta operatsiya bor? Ular qaysi ish joyida bajariladi?",
            "ru": "Откройте раздел операций (операция и фаза). Сколько операций? На каком рабочем месте они выполняются?",
            "en": "Open the operations section (operation and phase). How many operations are there? At which work centre is each one performed?",
        },
        None,
        None,
    ),
    # production · practical
    178: (
        "c4d5cea52922589f",
        {
            "uz": "Bitta yarim tayyor mahsulot (masalan, krem) qaysi tayyor mahsulotlarda ishlatilishini toping",
            "ru": "Найдите, в каких готовых продуктах используется полуфабрикат (например, крем)",
            "en": "Find which finished products use a given semi-finished product (for example, a cream)",
        },
        None,
        None,
    ),
}
