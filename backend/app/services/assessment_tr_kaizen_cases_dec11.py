"""TEMPORARY one-shot (2026-12-11) for the «Nomzodlarni baholash» bank: the
Kaizen CASES («Amaliy») whose Latin Uzbek text was edited on 2026-12-08
(11:26–11:42 UTC, after the translations of that morning were written) get
their uz_cyrl / ru / en translations rewritten to the edited text (the operator:
«Kaizen Amaliy savollari uzbekcha-lotinchada o'zgartirish kiritildi, qolgan
tillarda ham ushanga asosan to'g'irlab yuborgin»).

Read from production through the report door on 2026-12-11 (Abbos allowed
it): eight of the ten cases were edited — 96, 97, 98, 100, 103, 104 a new
title, 102 two words of its situation («yangi maxoratga», «rejasidan»), 103
its answer too («va KPI» dropped), 105 one word already put into its Cyrillic
by hand (left out: its translations match). Only what changed was rewritten;
every other line keeps the 2026-12-08 wording. Typos of the original are
translated as meant («tuti» → тури, «zonasiada» → зонасида, «muddatI» →
муддатни) and the original stays as written.

Keyed by question id, the FINGERPRINT (sha256, first 16 hex) of the text the
translation was made from, and the fingerprint of the STALE translation it
replaces (json, keys sorted): a question edited again since, or a translation
somebody corrected by hand since, is left as it is. A sitting's copy gets the
new translation only where its text IS the edited text and its translation is
still the stale one.

Delete this module, the startup function and both calls once the flag reads
«done».
"""

FLAG = "assessment_tr_kaizen_cases_2026_12_11_v1"
LANGS = ("uz_cyrl", "ru", "en")

# id: (fingerprint of the text, fingerprint of the stale text_tr, {lang: text},
#      fingerprint of the answer | None, fingerprint of the stale answer_tr | None,
#      {lang: answer} | None)
TRANSLATIONS = {
    96: (
        "e56aeb4739e77557", "9c216197b5a4f703",
        {
            "uz_cyrl": "Бир турдаги материал етишмовчилиги, учта ячейкани тўхтатяпти\n\nВазият. Учта ячейкада бир хил турдаги крем қадоқлари кечикмоқда. Ҳар бир лидер алоҳида хавотир юборган, лекин муаммо бригадир каскадига чиқмаган. Тўхташлар ҳафтада тўрт марта такрорланган.\n\nТопшириқ. Муаммони бригадир даражасида бирлаштириб бошқаринг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Нехватка материала одного вида останавливает три ячейки\n\nСитуация. В трёх ячейках задерживается упаковка для крема одного и того же типа. Каждый лидер отправил отдельную обеспокоенность, но проблема не дошла до каскада бригадира. Остановки повторялись четыре раза в неделю.\n\nЗадание. Объедините проблему на уровне бригадира и управляйте ею.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "A shortage of one type of material is stopping three cells\n\nSituation. In three cells, the same type of cream packaging is arriving late. Each leader has sent a separate concern, but the problem has not reached the supervisor's cascade. The stoppages have recurred four times a week.\n\nTask. Consolidate the problem at the supervisor level and manage it.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        None, None, None,
    ),
    97: (
        "f4b00898cc14066b", "7f9e2a185d51d879",
        {
            "uz_cyrl": "Иш зонасида ортиқча юриш, ҳаракат ва материал ташишнинг иш жараёнига салбий таъсири.\n\nВазият. Операторлар хомашё ва қадоқ олиш учун ҳужайрадан чиқиб, тор йўлакдан айланиб юради. Паллетлар логистика ҳудудини тўсиб қўяди. Ҳаракатлар ва масофа бўйича маълумот йўқ.\n\nТопшириқ. Жамоа билан оқим ва эргономикани қайта лойиҳалаш учун таҳлил қилинг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Негативное влияние лишней ходьбы, перемещений и переноса материалов в рабочей зоне на рабочий процесс.\n\nСитуация. Операторы выходят из ячейки за сырьём и упаковкой и ходят в обход по узкому проходу. Паллеты загораживают логистическую зону. Данных о перемещениях и расстояниях нет.\n\nЗадание. Вместе с командой проведите анализ для перепроектирования потока и эргономики.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "The negative effect of excess walking, movement and material handling in the work area on the work process.\n\nSituation. Operators leave the cell to fetch raw materials and packaging and walk the long way round through a narrow aisle. Pallets block the logistics area. There is no data on movements and distances.\n\nTask. Together with the team, analyse the area in order to redesign the flow and ergonomics.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        None, None, None,
    ),
    98: (
        "65cbf338c9a4569f", "d9f4eb12f4e550be",
        {
            "uz_cyrl": "Кунлик иш режасида маҳсулот тури кўплиги сабабли иш оқими беқарор ва самарадорлик пасайган\n\nВазият. Ячейкада 18 хил маҳсулот ишлаб чиқарилади. Уч тур маҳсулот ҳажмнинг 75 фоизини ташкил қилади, қолганлари камдан-кам ишлаб чиқарилади. Раҳбар ҳар бир маҳсулот учун алоҳида линия таклиф қилди.\n\nТопшириқ. Маҳсулотларни таҳлил қилиб мос ячейка ва навбатни танланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Из-за большого числа видов продукции в дневном плане поток работ нестабилен и эффективность снизилась\n\nСитуация. В ячейке производится 18 видов продукции. Три вида дают 75 % объёма, остальные производятся редко. Руководитель предложил отдельную линию для каждого продукта.\n\nЗадание. Проанализируйте продукцию и выберите подходящую ячейку и очерёдность.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "With many product types in the daily work plan, the work flow is unstable and efficiency has dropped\n\nSituation. The cell makes 18 different products. Three of them account for 75% of the volume; the rest are produced rarely. The manager has proposed a separate line for each product.\n\nTask. Analyse the products and choose a suitable cell and sequence.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        None, None, None,
    ),
    100: (
        "3d7c6eb915f4e12f", "9244928b6f4064b9",
        {
            "uz_cyrl": "Маҳсулот алмашинувида узоқ қайта созлаш (переналадка)\n\nВазият. Бир ячейкада маҳсулот тури алмашганда созлаш 28 дақиқагача кетади. Баъзи кетма-кетликларда 8 дақиқа, бошқаларида 28 дақиқа. Режалаштириш бўлими маҳсулот тартибини алмаштира олади, аммо аниқ маълумот йўқ.\n\nТопшириқ. Алмашувни қисқартириш учун маълумот тўпланг ва ишни келиштиринг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Долгая переналадка при смене продукта\n\nСитуация. В одной ячейке при смене вида продукта наладка занимает до 28 минут. При одних последовательностях — 8 минут, при других — 28 минут. Отдел планирования может изменить порядок продукции, но точных данных нет.\n\nЗадание. Соберите данные для сокращения переналадки и согласуйте работу.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Long changeover when switching products\n\nSituation. In one cell, setup takes up to 28 minutes when the product type changes. In some sequences it is 8 minutes, in others 28 minutes. The planning department can change the product order, but there is no precise data.\n\nTask. Gather data to shorten the changeover and coordinate the work.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        None, None, None,
    ),
    102: (
        "63873004d2b88562", "81559bc058641479",
        {
            "uz_cyrl": "Лидерлар ўқитиш натижасини назорат қилмаяпти\n\nВазият. Бир нечта лидерлар ходимларни янги маҳоратга ўргатган, лекин таълим режасидан натижа йўқ, матрица ўзгармаган. Бир хил хатолар такрорланмоқда.\n\nТопшириқ. Бригадир сифатида ўқитиш тизимини тикланг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Лидеры не контролируют результат обучения\n\nСитуация. Несколько лидеров обучили сотрудников новому навыку, но план обучения не дал результата, матрица не изменилась. Повторяются одни и те же ошибки.\n\nЗадание. Как бригадир, восстановите систему обучения.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Leaders are not checking the results of training\n\nSituation. Several leaders have trained workers in a new skill, but the training plan has produced no result and the matrix has not changed. The same mistakes keep recurring.\n\nTask. As the supervisor, restore the training system.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        None, None, None,
    ),
    103: (
        "f77a69c1177057eb", "f4c98502644c6ae8",
        {
            "uz_cyrl": "Такрорий хавотирлар жавобсиз қоляпти. Тизимли ёндашув етарли эмас.\n\nВазият. Лидерлар учрашувига бир хил хавотирлар келмоқда: тайёр маҳсулотни кейинги бўлимга топшириш вақти номаълум. Аввалги учрашувларда масъул тайинланмаган, хавотир муаллифлари жавоб олмаяпти.\n\nТопшириқ. Каскадли учрашувни натижага йўналтиринг ва муаммоларни ёпиш тартибини айтинг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Повторяющиеся обеспокоенности остаются без ответа. Системного подхода не хватает.\n\nСитуация. На встречу лидеров поступают одни и те же обеспокоенности: неизвестно время передачи готовой продукции в следующий отдел. На прошлых встречах ответственный не был назначен, авторы обеспокоенностей не получают ответа.\n\nЗадание. Направьте каскадную встречу на результат и назовите порядок закрытия проблем.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "Recurring concerns go unanswered. The approach is not systematic enough.\n\nSituation. The same concerns keep coming to the leaders' meeting: the time for handing finished products over to the next department is unknown. No owner was assigned at earlier meetings, and the authors of the concerns get no answer.\n\nTask. Make the cascade meeting result-oriented and state the procedure for closing problems.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        "3a7aa3ddc1ad2369", "123be379043cb0a8",
        {
            "uz_cyrl": "Олдинги хавотирлар статусини кўриб чиқинг, эгаларини тингланг, ҳолатни 5W1H билан аниқлаштиринг. Ҳар бир масала учун ечим/вақтинчалик чора, масъул, келишилган муддатни белгиланг; масъул ролини масъул бу вазифани қабул қилганини тасдиқланг. Бригадир ҳал қилолмайдиган муаммони кейинги даражага муддатни кутмасдан эскалация қилинг. Муаллифга статус қайтсин, ечим тасдиқлангач ютуқлар қисмига кўчирсин. Такрорланиш сони ва топшириш вақти билан текширинг.",
            "ru": "Рассмотрите статус прежних обеспокоенностей, выслушайте тех, кто их поднял, уточните ситуацию по 5W1H. Для каждого вопроса определите решение/временную меру, ответственного и согласованный срок; подтвердите роль ответственного — что ответственный принял эту задачу. Проблему, которую бригадир решить не может, эскалируйте на следующий уровень, не дожидаясь срока. Статус должен вернуться к автору, а после подтверждения решения — перейти в раздел достижений. Проверяйте по числу повторений и времени передачи.",
            "en": "Review the status of earlier concerns, listen to the people who raised them, and clarify the situation with 5W1H. For each issue set a solution/temporary measure, an owner and an agreed deadline; confirm the owner role — that the owner has accepted this task. Escalate a problem the supervisor cannot solve to the next level without waiting for the deadline. The status should go back to the author, and once the solution is confirmed it moves to the achievements section. Check by the number of recurrences and the handover time.",
        },
    ),
    104: (
        "7362463acecd2a1c", "a3f25edafe9686ec",
        {
            "uz_cyrl": "Янги компоновка жорий қилинди, аммо жойлашув стандарт бўйича эмас\n\nВазият. Ускуналар жойи ўзгартирилган. Дастлаб иш тезлашди, аммо икки ҳафтада операторлар материалларни турлича жойлаштира бошлади, йўлак яна тўсилди. Чизма эскирган.\n\nТопшириқ. Янги ҳолатни барқарорлаштириш механизмини тузинг.\n\nМуаммони аниқланг, ваколатингиз доирасидаги биринчи чорани, эскалация нуқтасини ва ўлчанадиган натижани тушунтиринг.",
            "ru": "Новая компоновка внедрена, но расположение не соответствует стандарту\n\nСитуация. Расположение оборудования изменено. Сначала работа ускорилась, но за две недели операторы начали раскладывать материалы по-разному, проход снова загромождён. Чертёж устарел.\n\nЗадание. Создайте механизм стабилизации нового состояния.\n\nОпределите проблему и объясните первую меру в пределах ваших полномочий, точку эскалации и измеримый результат.",
            "en": "A new layout was introduced, but the arrangement does not follow the standard\n\nSituation. The equipment has been moved. At first the work sped up, but within two weeks the operators began placing materials in different ways and the aisle was blocked again. The drawing is out of date.\n\nTask. Build a mechanism to stabilise the new state.\n\nDefine the problem and explain the first measure within your authority, the escalation point and the measurable result.",
        },
        None, None, None,
    ),
}
