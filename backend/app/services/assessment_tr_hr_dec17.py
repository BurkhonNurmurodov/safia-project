"""TEMPORARY one-shot (2026-12-17) for the «Nomzodlarni baholash» bank: the
14 HR questions of 2026-11-09 («HR- тест саволлари», written in Cyrillic
Uzbek only) translated into the other three UI languages — uz (Latin) · ru ·
en (the operator, asked whether HR's older questions should be translated
like the six of 2026-12-17: «Translate the 14»).

Each entry carries the FINGERPRINT of the text — and of the answer — it was
translated from: sha256 of the text with whitespace folded and case ignored,
first 16 hex (`fingerprint`), taken from `assessment_seed_hr_kaizen_nov09`'s
own text. Production's ids were not read, so `startup.translate_hr_questions`
finds a question by that fingerprint among the HR questions: one edited since
is LEFT untranslated (the translation would describe another text), one that
already carries a translation is never overwritten. The original's own
language (uz_cyrl) is not in a map: its reader reads the original as
written. The option letters are the original's own Latin A–D. Wording follows
the HR guide «HR: jamoa va kommunikatsiya», which teaches the same ideas
(«Guest» / «Гость», «Growth» / «Развитие», «Shared result» / «Общий
результат», the mission sentence).

Delete this module, its test, the startup function and both calls once the
flag reads «done».
"""

import hashlib

FLAG = "assessment_tr_hr_2026_12_17_v1"
DEPARTMENT = "hr"
LANGS = ("uz", "ru", "en")


def fold(text):
    """Whitespace folded, case ignored — the bank's own «already there» test."""
    return " ".join((text or "").split()).lower()


def fingerprint(text):
    return hashlib.sha256(fold(text).encode("utf-8")).hexdigest()[:16]


# (number in the 2026-11-09 document, fingerprint of the text, {lang: text},
#  fingerprint of the answer, {lang: answer})
TRANSLATIONS = (
    (1, '5897afa703e5b016',
     {
         'uz': 'SAFIA kompaniyasining missiyasi qaysi javobda toʻgʻri koʻrsatilgan?\n\nA) Faqat qandolat mahsulotlarini sotish\nB) Qandolatchilik sanʼatini rivojlantirish orqali har bir xonadonga bayram shukuhini olib kirish\nC) Eng koʻp filial ochish\nD) Faqat ishlab chiqarish hajmini oshirish',
         'ru': 'В каком ответе верно указана миссия компании SAFIA?\n\nA) Только продавать кондитерские изделия\nB) Через развитие кондитерского искусства приносить праздничное настроение в каждый дом\nC) Открывать как можно больше филиалов\nD) Только наращивать объём производства',
         'en': 'Which answer states the mission of SAFIA correctly?\n\nA) Only selling confectionery\nB) Bringing a festive spirit into every home by developing the art of confectionery\nC) Opening as many branches as possible\nD) Only increasing production volume',
     },
     '5a4274c4c0a8818f',
     {
         'uz': 'Toʻgʻri javob: B) Qandolatchilik sanʼatini rivojlantirish orqali har bir xonadonga bayram shukuhini olib kirish',
         'ru': 'Правильный ответ: B) Через развитие кондитерского искусства приносить праздничное настроение в каждый дом',
         'en': 'Correct answer: B) Bringing a festive spirit into every home by developing the art of confectionery',
     }),
    (2, '8339f4092a137d48',
     {
         'uz': 'Motivatsiya nima?\n\nA) Xodimni faqat nazorat qilish usuli\nB) Xodimni maqsadga yoʻnaltiruvchi va harakat qilish istagini kuchaytiruvchi omillar tizimi\nC) Faqat maosh oshirish jarayoni\nD) Faqat xodimni jazolash vositasi',
         'ru': 'Что такое мотивация?\n\nA) Лишь способ контролировать сотрудника\nB) Система факторов, которые направляют сотрудника к цели и усиливают желание действовать\nC) Только процесс повышения зарплаты\nD) Только средство наказания сотрудника',
         'en': 'What is motivation?\n\nA) Only a way of controlling an employee\nB) A system of factors that directs an employee toward a goal and strengthens the wish to act\nC) Only the process of raising pay\nD) Only a means of punishing an employee',
     },
     'c3da9e0f52b8c4aa',
     {
         'uz': 'Toʻgʻri javob: B) Xodimni maqsadga yoʻnaltiruvchi va harakat qilish istagini kuchaytiruvchi omillar tizimi',
         'ru': 'Правильный ответ: B) Система факторов, которые направляют сотрудника к цели и усиливают желание действовать',
         'en': 'Correct answer: B) A system of factors that directs an employee toward a goal and strengthens the wish to act',
     }),
    (3, 'dd1c1ee51e51ebd0',
     {
         'uz': 'SAFIA’da «Mehmon» qadriyati nimani anglatadi?\n\nA) Mehmon faqat xaridor\nB) Mehmon SAFIA oilasidagi eng muhim inson\nC) Mehmon faqat shikoyat qilganda muhim\nD) Faqat doimiy mehmonlarga eʼtibor berish kerak',
         'ru': 'Что означает ценность «Гость» в SAFIA?\n\nA) Гость — только покупатель\nB) Гость — самый важный человек в семье SAFIA\nC) Гость важен, только когда жалуется\nD) Внимание нужно уделять только постоянным гостям',
         'en': 'What does the value «Guest» mean at SAFIA?\n\nA) A guest is only a buyer\nB) The guest is the most important person in the SAFIA family\nC) A guest matters only when they complain\nD) Only regular guests need attention',
     },
     'f5e690b388c2b139',
     {
         'uz': 'Toʻgʻri javob: B) Mehmon SAFIA oilasidagi eng muhim inson',
         'ru': 'Правильный ответ: B) Гость — самый важный человек в семье SAFIA',
         'en': 'Correct answer: B) The guest is the most important person in the SAFIA family',
     }),
    (4, '4b4de69fa3a0e36e',
     {
         'uz': 'Yangi xodimni moslashtirishda qaysi instrumentlardan foydalanish maqsadga muvofiq?\n\nA) Welcome trening, nastavnik, chek-list va muntazam qayta aloqa\nB) Faqat lavozim nomini aytib qoʻyish\nC) Xodimni birinchi kundan nazoratsiz qoldirish\nD) Faqat oy oxirida natijasini tekshirish',
         'ru': 'Какие инструменты целесообразно использовать при адаптации нового сотрудника?\n\nA) Welcome-тренинг, наставник, чек-лист и регулярная обратная связь\nB) Только назвать должность\nC) Оставить сотрудника без присмотра с первого дня\nD) Проверять результат только в конце месяца',
         'en': 'Which tools are best used when onboarding a new employee?\n\nA) A welcome training, a mentor, a checklist and regular feedback\nB) Just announcing the job title\nC) Leaving the employee unsupervised from day one\nD) Checking results only at the end of the month',
     },
     'd5d95ff7c7718be8',
     {
         'uz': 'Toʻgʻri javob: A) Welcome trening, nastavnik, chek-list va muntazam qayta aloqa',
         'ru': 'Правильный ответ: A) Welcome-тренинг, наставник, чек-лист и регулярная обратная связь',
         'en': 'Correct answer: A) A welcome training, a mentor, a checklist and regular feedback',
     }),
    (5, '6c1f48635fdee5d6',
     {
         'uz': 'SAFIA’ning «Mahsulot» qadriyati nimada?\n\nA) Faqat mahsulotning tashqi koʻrinishida\nB) Ingrediyentlarning tabiiyligi va taʼmning nozikligida\nC) Faqat past narxda\nD) Mahsulot hajmida',
         'ru': 'В чём заключается ценность SAFIA «Продукт»?\n\nA) Только во внешнем виде продукта\nB) В натуральности ингредиентов и нежности вкуса\nC) Только в низкой цене\nD) В объёме продукта',
         'en': 'What does SAFIA’s value «Product» lie in?\n\nA) Only in how the product looks\nB) In natural ingredients and a delicate taste\nC) Only in a low price\nD) In the product’s size',
     },
     '13ea799e530dafd9',
     {
         'uz': 'Toʻgʻri javob: B) Ingrediyentlarning tabiiyligi va taʼmning nozikligida',
         'ru': 'Правильный ответ: B) В натуральности ингредиентов и нежности вкуса',
         'en': 'Correct answer: B) In natural ingredients and a delicate taste',
     }),
    (6, '260e9233fd435363',
     {
         'uz': 'Xodimga samarali qayta aloqa berishdan asosiy maqsad nima?\n\nA) Xodimni ayblash\nB) Kamchiliklarini boshqalar oldida aytish\nC) Kuchli tomonlari va rivojlanish zonalarini koʻrsatib, keyingi harakatni aniqlash\nD) Xodim oʻrniga qaror qabul qilish',
         'ru': 'Какова главная цель эффективной обратной связи сотруднику?\n\nA) Обвинить сотрудника\nB) Высказать его недостатки при других\nC) Показать сильные стороны и зоны развития и определить следующее действие\nD) Принять решение вместо сотрудника',
         'en': 'What is the main aim of giving an employee effective feedback?\n\nA) Blaming the employee\nB) Naming their shortcomings in front of others\nC) Showing strengths and areas for growth, and setting the next action\nD) Making the decision for the employee',
     },
     '13e7e90eefd0f8ab',
     {
         'uz': 'Toʻgʻri javob: C) Kuchli tomonlari va rivojlanish zonalarini koʻrsatib, keyingi harakatni aniqlash',
         'ru': 'Правильный ответ: C) Показать сильные стороны и зоны развития и определить следующее действие',
         'en': 'Correct answer: C) Showing strengths and areas for growth, and setting the next action',
     }),
    (7, '04bcc67c4d669553',
     {
         'uz': '«Tadbirkor kabi fikrlash» tamoyiliga qaysi harakat mos keladi?\n\nA) Muammoni boshqalarga yuklash\nB) Har qanday vaziyatda imkoniyatlarni koʻrish va oʻz harakatlari uchun masʼuliyat olish\nC) Faqat rahbar koʻrsatmasini kutish\nD) Muammoni eʼtiborsiz qoldirish',
         'ru': 'Какое действие соответствует принципу «Мыслить как предприниматель»?\n\nA) Перекладывать проблему на других\nB) В любой ситуации видеть возможности и брать ответственность за свои действия\nC) Только ждать указаний руководителя\nD) Оставлять проблему без внимания',
         'en': 'Which action fits the principle «Think like an entrepreneur»?\n\nA) Passing the problem on to others\nB) Seeing opportunities in any situation and taking responsibility for one’s own actions\nC) Only waiting for the manager’s instructions\nD) Ignoring the problem',
     },
     'c63cfad3938d6952',
     {
         'uz': 'Toʻgʻri javob: B) Har qanday vaziyatda imkoniyatlarni koʻrish va oʻz harakatlari uchun masʼuliyat olish',
         'ru': 'Правильный ответ: B) В любой ситуации видеть возможности и брать ответственность за свои действия',
         'en': 'Correct answer: B) Seeing opportunities in any situation and taking responsibility for one’s own actions',
     }),
    (8, 'cbae5e4b4c9ffcc1',
     {
         'uz': 'KPI nima uchun kerak?\n\nA) Faqat xodimlarni jazolash uchun\nB) Maqsad va natijalarni aniq, oʻlchanadigan koʻrsatkichlar orqali baholash uchun\nC) Faqat ishga kelish vaqtini tekshirish uchun\nD) Xodimning lavozimini oʻzgartirish uchun',
         'ru': 'Для чего нужен KPI?\n\nA) Только для наказания сотрудников\nB) Чтобы оценивать цели и результаты через чёткие, измеримые показатели\nC) Только для проверки времени прихода на работу\nD) Для смены должности сотрудника',
         'en': 'What are KPIs for?\n\nA) Only for punishing employees\nB) To assess goals and results through clear, measurable indicators\nC) Only for checking the time of arrival at work\nD) For changing an employee’s position',
     },
     '82b129cc8a49ab68',
     {
         'uz': 'Toʻgʻri javob: B) Maqsad va natijalarni aniq, oʻlchanadigan koʻrsatkichlar orqali baholash uchun',
         'ru': 'Правильный ответ: B) Чтобы оценивать цели и результаты через чёткие, измеримые показатели',
         'en': 'Correct answer: B) To assess goals and results through clear, measurable indicators',
     }),
    (9, '3fb8daa44308086a',
     {
         'uz': 'SAFIA’ning rivojlanish tamoyiliga qaysi harakat mos keladi?\n\nA) Faqat oʻzimiz rivojlanish\nB) Oʻzimiz rivojlanish, hamkasblarga yordam berish va boshqalarni ilhomlantirish\nC) Hamkasblarning rivojlanishiga aralashmaslik\nD) Faqat trening vaqtida oʻrganish',
         'ru': 'Какое действие соответствует принципу развития SAFIA?\n\nA) Развиваться только самим\nB) Развиваться самим, помогать коллегам и вдохновлять других\nC) Не вмешиваться в развитие коллег\nD) Учиться только во время тренингов',
         'en': 'Which action fits SAFIA’s principle of growth?\n\nA) Growing only ourselves\nB) Growing ourselves, helping colleagues and inspiring others\nC) Staying out of colleagues’ development\nD) Learning only during trainings',
     },
     '257429e87808c145',
     {
         'uz': 'Toʻgʻri javob: B) Oʻzimiz rivojlanish, hamkasblarga yordam berish va boshqalarni ilhomlantirish',
         'ru': 'Правильный ответ: B) Развиваться самим, помогать коллегам и вдохновлять других',
         'en': 'Correct answer: B) Growing ourselves, helping colleagues and inspiring others',
     }),
    (10, '3c6274edd7b8012b',
     {
         'uz': 'Jamoada konflikt yuzaga kelganda rahbarning birinchi toʻgʻri harakati qaysi?\n\nA) Darhol aybdorni belgilash\nB) Konfliktni eʼtiborsiz qoldirish\nC) Tomonlarni tinglash, faktlarni aniqlash va yechimga yoʻnaltirilgan muloqot olib borish\nD) Ikkala xodimni ham jazolash',
         'ru': 'Каково первое правильное действие руководителя, когда в команде возникает конфликт?\n\nA) Сразу назначить виноватого\nB) Не обращать внимания на конфликт\nC) Выслушать стороны, выяснить факты и вести разговор, направленный на решение\nD) Наказать обоих сотрудников',
         'en': 'When conflict arises in the team, what is the manager’s first right move?\n\nA) Naming the culprit straight away\nB) Ignoring the conflict\nC) Hearing both sides, establishing the facts and keeping the talk focused on a solution\nD) Punishing both employees',
     },
     'afcd6ad9688f9ddb',
     {
         'uz': 'Toʻgʻri javob: C) Tomonlarni tinglash, faktlarni aniqlash va yechimga yoʻnaltirilgan muloqot olib borish',
         'ru': 'Правильный ответ: C) Выслушать стороны, выяснить факты и вести разговор, направленный на решение',
         'en': 'Correct answer: C) Hearing both sides, establishing the facts and keeping the talk focused on a solution',
     }),
    (11, '5e3b877d7b8fbd8e',
     {
         'uz': 'Ichki oʻrinbosarlik tizimi nima uchun kerak?\n\nA) Barcha xodimlarga bir xil lavozim berish uchun\nB) Muhim lavozimlar uchun tayyor kadrlar zaxirasini shakllantirish va ish uzluksizligini taʼminlash uchun\nC) Faqat tashqi nomzodlarni ishga olish uchun\nD) Xodimlarning vazifalarini kamaytirish uchun',
         'ru': 'Для чего нужна система внутреннего замещения?\n\nA) Чтобы дать всем сотрудникам одинаковую должность\nB) Чтобы сформировать резерв готовых кадров на ключевые должности и обеспечить непрерывность работы\nC) Чтобы нанимать только внешних кандидатов\nD) Чтобы сократить обязанности сотрудников',
         'en': 'What is an internal succession system for?\n\nA) To give every employee the same position\nB) To build a reserve of ready people for key positions and keep work running without interruption\nC) To hire only outside candidates\nD) To reduce employees’ duties',
     },
     'eafc824019545442',
     {
         'uz': 'Toʻgʻri javob: B) Muhim lavozimlar uchun tayyor kadrlar zaxirasini shakllantirish va ish uzluksizligini taʼminlash uchun',
         'ru': 'Правильный ответ: B) Чтобы сформировать резерв готовых кадров на ключевые должности и обеспечить непрерывность работы',
         'en': 'Correct answer: B) To build a reserve of ready people for key positions and keep work running without interruption',
     }),
    (12, '666045e3501b3477',
     {
         'uz': 'Jamoa aʼzolari oʻrtasida samarali kommunikatsiyani taʼminlash uchun rahbar nima qilishi kerak?\n\nA) Faqat topshiriq berish\nB) Maqsad va vazifalarni aniq tushuntirish, xodimlarni tinglash va muntazam qayta aloqa berish\nC) Maʼlumotni faqat ayrim xodimlarga berish\nD) Muammolar haqida gaplashmaslik',
         'ru': 'Что должен делать руководитель, чтобы обеспечить эффективную коммуникацию между членами команды?\n\nA) Только давать поручения\nB) Чётко объяснять цели и задачи, слушать сотрудников и регулярно давать обратную связь\nC) Давать информацию только некоторым сотрудникам\nD) Не говорить о проблемах',
         'en': 'What should a manager do to ensure effective communication between team members?\n\nA) Only hand out tasks\nB) Explain goals and tasks clearly, listen to employees and give regular feedback\nC) Share information with only some employees\nD) Avoid talking about problems',
     },
     'db3a86be7546e85c',
     {
         'uz': 'Toʻgʻri javob: B) Maqsad va vazifalarni aniq tushuntirish, xodimlarni tinglash va muntazam qayta aloqa berish',
         'ru': 'Правильный ответ: B) Чётко объяснять цели и задачи, слушать сотрудников и регулярно давать обратную связь',
         'en': 'Correct answer: B) Explain goals and tasks clearly, listen to employees and give regular feedback',
     }),
    (13, '362fc49f476997d5',
     {
         'uz': 'Xodimlarning yuqori tekuchkasi qanday oqibatlarga olib kelishi mumkin?\n\nA) Yollash va oʻqitish xarajatlari ortishi, tajriba yoʻqolishi va jamoa samaradorligi pasayishi\nB) Barcha jarayonlar avtomatik yaxshilanishi\nC) Xodimlarni oʻqitishga ehtiyoj yoʻqolishi\nD) Jamoaning tajribasi avtomatik ravishda ortishi',
         'ru': 'К каким последствиям может привести высокая текучесть кадров?\n\nA) Рост затрат на найм и обучение, потеря опыта и снижение эффективности команды\nB) Все процессы автоматически улучшатся\nC) Исчезнет необходимость обучать сотрудников\nD) Опыт команды автоматически вырастет',
         'en': 'What can high staff turnover lead to?\n\nA) Higher hiring and training costs, lost experience and lower team efficiency\nB) Every process improving automatically\nC) No more need to train employees\nD) The team’s experience growing automatically',
     },
     '1e0a28f81afc0895',
     {
         'uz': 'Toʻgʻri javob: A) Yollash va oʻqitish xarajatlari ortishi, tajriba yoʻqolishi va jamoa samaradorligi pasayishi',
         'ru': 'Правильный ответ: A) Рост затрат на найм и обучение, потеря опыта и снижение эффективности команды',
         'en': 'Correct answer: A) Higher hiring and training costs, lost experience and lower team efficiency',
     }),
    (14, '1356ce19ce8be1cf',
     {
         'uz': 'SAFIA korporativ tamoyillariga koʻra umumiy natijaga erishish uchun har bir xodim nima qilishi kerak?\n\nA) Faqat oʻz vazifasini bajarishi\nB) Barcha masʼuliyatni rahbarga qoldirishi\nC) Jamoa va biznes rivojiga oʻz hissasini qoʻshishi\nD) Faqat shaxsiy natijasi haqida oʻylashi',
         'ru': 'Что, согласно корпоративным принципам SAFIA, должен делать каждый сотрудник для достижения общего результата?\n\nA) Только выполнять свою задачу\nB) Оставлять всю ответственность руководителю\nC) Вносить свой вклад в развитие команды и бизнеса\nD) Думать только о своём личном результате',
         'en': 'Under SAFIA’s corporate principles, what should every employee do to reach the shared result?\n\nA) Only do their own task\nB) Leave all responsibility to the manager\nC) Contribute to the growth of the team and the business\nD) Think only about their personal result',
     },
     'fcbcb41548680776',
     {
         'uz': 'Toʻgʻri javob: C) Jamoa va biznes rivojiga oʻz hissasini qoʻshishi',
         'ru': 'Правильный ответ: C) Вносить свой вклад в развитие команды и бизнеса',
         'en': 'Correct answer: C) Contribute to the growth of the team and the business',
     }),
)
