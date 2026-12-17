"""TEMPORARY one-shot (2026-12-17) for the «Nomzodlarni baholash» bank: the
operator's document «HR бўйича аттестация» («Кондитер лидерлари ва
бригадирлар учун корпоратив маданият бўйича аттестация») — 6 multiple-choice
questions, all THEORY — join the HR department's questions (the operator:
«HR Savollariga manashu 6ta savolni ham qo'sh»). The 14 HR questions already
in the bank stay.

As with HR and Kaizen (2026-11-09) and TB (2026-12-09) the options are part
of the question and the expected answer is «Тўғри жавоб: X) …», the keyed
option as the question prints it. The document marks its key with ✅ after
the option — option А in every question — and the mark itself is dropped from
the text. The text is the document's own, word for word (extracted by
script, never retyped; numbering dropped). Each question and its answer also
carry their TRANSLATIONS (`text_tr` / `answer_tr`: uz · ru · en; the original
is Uzbek Cyrillic, so `uz_cyrl` reads it as written), the same text the HR
guide's self-check shows.

`startup.seed_hr_attestation_questions` writes them once (flag below), in ONE
transaction with the flag, skipping a question HR already holds (whitespace
and case folded) — filling in its expected answer or translations where it
has none. Delete this module, its test, the startup function and both calls
once the flag reads «done».
"""

FLAG = "assessment_hr_attestation_2026_12_17_v1"
DEPARTMENT = "hr"
QTYPE = "theory"
SOURCE = "Import: HR бўйича аттестация (docx)"

# (question with its options, expected answer, {lang: question}, {lang: answer})
QUESTIONS = (
    (
        'Safia Coins геймификация лойиҳасининг асосий мақсади нима?\n\nА) Ходимларни рағбатлантириш, мотивациясини ошириш ва яхши натижаларини эътироф этиш.\nБ) Ходимларнинг иш натижаларини фақат назорат қилиш.\nВ) Ходимлар ўртасида рақобатни кучайтириш.',
        'Тўғри жавоб: А) Ходимларни рағбатлантириш, мотивациясини ошириш ва яхши натижаларини эътироф этиш.',
        {
            'uz': 'Safia Coins geymifikatsiya loyihasining asosiy maqsadi nima?\n\nA) Xodimlarni ragʻbatlantirish, motivatsiyasini oshirish va yaxshi natijalarini eʼtirof etish.\nB) Xodimlarning ish natijalarini faqat nazorat qilish.\nC) Xodimlar oʻrtasida raqobatni kuchaytirish.',
            'ru': 'Какова главная цель проекта геймификации Safia Coins?\n\nА) Поощрять сотрудников, повышать их мотивацию и признавать их хорошие результаты.\nБ) Только контролировать результаты работы сотрудников.\nВ) Усиливать соперничество между сотрудниками.',
            'en': "What is the main goal of the Safia Coins gamification project?\n\nA) To reward employees, raise their motivation and recognise their good results.\nB) Only to monitor employees' work results.\nC) To fuel competition between employees.",
        },
        {
            'uz': 'Toʻgʻri javob: A) Xodimlarni ragʻbatlantirish, motivatsiyasini oshirish va yaxshi natijalarini eʼtirof etish.',
            'ru': 'Правильный ответ: А) Поощрять сотрудников, повышать их мотивацию и признавать их хорошие результаты.',
            'en': 'Correct answer: A) To reward employees, raise their motivation and recognise their good results.',
        },
    ),
    (
        'Ходим сизга нисбатан танқидий фикр билдирди. Қандай муносабат билдирасиз?\n\nА) Ходимнинг фикрини хотиржам тинглайман, вазиятни таҳлил қиламан ва тўғри ечим топишга ҳаракат қиламан.\nБ) Ўз қароримни тўғри деб ҳисоблаб, ходимнинг фикрини инобатга олмайман.\nВ) Ходимга раҳбарни танқид қилиш нотўғри эканлигини тушунтираман.',
        'Тўғри жавоб: А) Ходимнинг фикрини хотиржам тинглайман, вазиятни таҳлил қиламан ва тўғри ечим топишга ҳаракат қиламан.',
        {
            'uz': 'Xodim sizga nisbatan tanqidiy fikr bildirdi. Qanday munosabat bildirasiz?\n\nA) Xodimning fikrini xotirjam tinglayman, vaziyatni tahlil qilaman va toʻgʻri yechim topishga harakat qilaman.\nB) Oʻz qarorimni toʻgʻri deb hisoblab, xodimning fikrini inobatga olmayman.\nC) Xodimga rahbarni tanqid qilish notoʻgʻri ekanligini tushuntiraman.',
            'ru': 'Сотрудник высказал критику в ваш адрес. Как вы отреагируете?\n\nА) Спокойно выслушаю сотрудника, разберу ситуацию и постараюсь найти верное решение.\nБ) Буду считать своё решение верным и не учту мнение сотрудника.\nВ) Объясню сотруднику, что критиковать руководителя неправильно.',
            'en': "An employee has criticised you. How do you respond?\n\nA) I listen to the employee calmly, analyse the situation and try to find the right solution.\nB) I consider my decision right and ignore the employee's opinion.\nC) I explain to the employee that criticising a leader is wrong.",
        },
        {
            'uz': 'Toʻgʻri javob: A) Xodimning fikrini xotirjam tinglayman, vaziyatni tahlil qilaman va toʻgʻri yechim topishga harakat qilaman.',
            'ru': 'Правильный ответ: А) Спокойно выслушаю сотрудника, разберу ситуацию и постараюсь найти верное решение.',
            'en': 'Correct answer: A) I listen to the employee calmly, analyse the situation and try to find the right solution.',
        },
    ),
    (
        'Инклюзия ходимлари билан мулоқотни қандай олиб борасиз?\n\nА) Ҳурмат ва тенглик асосида мулоқот қиламан, ходимнинг индивидуал эҳтиёжларини инобатга оламан ва зарур ҳолатда ёрдам таклиф қиламан.\nБ) Улар билан фақат бошқа ходимлар орқали мулоқот қиламан.\nВ) Уларнинг имкониятларини ўзим баҳолаб, фақат енгил вазифаларни бераман.',
        'Тўғри жавоб: А) Ҳурмат ва тенглик асосида мулоқот қиламан, ходимнинг индивидуал эҳтиёжларини инобатга оламан ва зарур ҳолатда ёрдам таклиф қиламан.',
        {
            'uz': 'Inklyuziya xodimlari bilan muloqotni qanday olib borasiz?\n\nA) Hurmat va tenglik asosida muloqot qilaman, xodimning individual ehtiyojlarini inobatga olaman va zarur holatda yordam taklif qilaman.\nB) Ular bilan faqat boshqa xodimlar orqali muloqot qilaman.\nC) Ularning imkoniyatlarini oʻzim baholab, faqat yengil vazifalarni beraman.',
            'ru': 'Как вы общаетесь с сотрудниками инклюзии?\n\nА) Общаюсь на основе уважения и равенства, учитываю индивидуальные потребности сотрудника и при необходимости предлагаю помощь.\nБ) Общаюсь с ними только через других сотрудников.\nВ) Сам оцениваю их возможности и даю только лёгкие задачи.',
            'en': "How do you communicate with inclusion employees?\n\nA) With respect and as equals: I take the employee's individual needs into account and offer help when it is needed.\nB) Only through other employees.\nC) I judge their abilities myself and give them only light tasks.",
        },
        {
            'uz': 'Toʻgʻri javob: A) Hurmat va tenglik asosida muloqot qilaman, xodimning individual ehtiyojlarini inobatga olaman va zarur holatda yordam taklif qilaman.',
            'ru': 'Правильный ответ: А) Общаюсь на основе уважения и равенства, учитываю индивидуальные потребности сотрудника и при необходимости предлагаю помощь.',
            'en': "Correct answer: A) With respect and as equals: I take the employee's individual needs into account and offer help when it is needed.",
        },
    ),
    (
        'Ходим ўз вазифасини бажаришда қийналяпти, бошқа ходимлар эса унга ёрдам бермаяпти. Қандай чора кўрасиз?\n\nА) Қийинчилик сабабини аниқлайман, ходимга ёрдам бераман ва жамоада ўзаро ёрдам муҳитини шакллантираман.\nБ) Ходимга ўз вазифасини мустақил бажариши кераклигини айтаман.\nВ) Вазифани бошқа тажрибали ходимга топшираман.',
        'Тўғри жавоб: А) Қийинчилик сабабини аниқлайман, ходимга ёрдам бераман ва жамоада ўзаро ёрдам муҳитини шакллантираман.',
        {
            'uz': 'Xodim oʻz vazifasini bajarishda qiynalyapti, boshqa xodimlar esa unga yordam bermayapti. Qanday chora koʻrasiz?\n\nA) Qiyinchilik sababini aniqlayman, xodimga yordam beraman va jamoada oʻzaro yordam muhitini shakllantiraman.\nB) Xodimga oʻz vazifasini mustaqil bajarishi kerakligini aytaman.\nC) Vazifani boshqa tajribali xodimga topshiraman.',
            'ru': 'Сотруднику трудно выполнить свою задачу, а другие сотрудники ему не помогают. Что вы сделаете?\n\nА) Выясню причину трудностей, помогу сотруднику и создам в команде атмосферу взаимопомощи.\nБ) Скажу сотруднику, что он должен выполнить свою задачу самостоятельно.\nВ) Передам задачу другому опытному сотруднику.',
            'en': "An employee is struggling with their task, and the other employees aren't helping. What do you do?\n\nA) I find the cause of the difficulty, help the employee and build an atmosphere of mutual help in the team.\nB) I tell the employee they must do their task on their own.\nC) I hand the task to another experienced employee.",
        },
        {
            'uz': 'Toʻgʻri javob: A) Qiyinchilik sababini aniqlayman, xodimga yordam beraman va jamoada oʻzaro yordam muhitini shakllantiraman.',
            'ru': 'Правильный ответ: А) Выясню причину трудностей, помогу сотруднику и создам в команде атмосферу взаимопомощи.',
            'en': 'Correct answer: A) I find the cause of the difficulty, help the employee and build an atmosphere of mutual help in the team.',
        },
    ),
    (
        'Устоз-шогирд жараёнини қандай самарали ташкил этиш мумкин? Устознинг асосий вазифалари нималардан иборат?\n\nА) «Устоз-шогирд» мактабини муваффақиятли тамомлаган ва сертификатга эга бўлган устоз янги ходимга иш жараёнларини, Safia Learn платформасидан фойдаланишни ўргатиши, мослашув даврида қўллаб-қувватлаши ва мустақил ишлаш даражасига етишига кўмаклашиши керак.\nБ) Устоз янги ходимга фақат иш жараёнларини кўрсатиши ва вазифаларни бажаришини назорат қилиши керак.\nВ) Устоз янги ходимга вазифаларни тақсимлаши ва мустақил ўрганиши учун шароит яратиши билан чекланиши керак.',
        'Тўғри жавоб: А) «Устоз-шогирд» мактабини муваффақиятли тамомлаган ва сертификатга эга бўлган устоз янги ходимга иш жараёнларини, Safia Learn платформасидан фойдаланишни ўргатиши, мослашув даврида қўллаб-қувватлаши ва мустақил ишлаш даражасига етишига кўмаклашиши керак.',
        {
            'uz': 'Ustoz-shogird jarayonini qanday samarali tashkil etish mumkin? Ustozning asosiy vazifalari nimalardan iborat?\n\nA) «Ustoz-shogird» maktabini muvaffaqiyatli tamomlagan va sertifikatga ega boʻlgan ustoz yangi xodimga ish jarayonlarini, Safia Learn platformasidan foydalanishni oʻrgatishi, moslashuv davrida qoʻllab-quvvatlashi va mustaqil ishlash darajasiga yetishiga koʻmaklashishi kerak.\nB) Ustoz yangi xodimga faqat ish jarayonlarini koʻrsatishi va vazifalarni bajarishini nazorat qilishi kerak.\nC) Ustoz yangi xodimga vazifalarni taqsimlashi va mustaqil oʻrganishi uchun sharoit yaratishi bilan cheklanishi kerak.',
            'ru': 'Как эффективно организовать наставничество «Устоз-шогирд»? Из чего состоят главные задачи наставника?\n\nА) Наставник, успешно окончивший школу «Устоз-шогирд» и получивший сертификат, должен обучить нового сотрудника рабочим процессам и работе на платформе Safia Learn, поддерживать его в период адаптации и помочь выйти на уровень самостоятельной работы.\nБ) Наставник должен только показать новому сотруднику рабочие процессы и контролировать выполнение задач.\nВ) Наставник должен ограничиться распределением задач и созданием условий для самостоятельного обучения.',
            'en': "How can «Ustoz-shogird» mentoring be organised well? What are a mentor's main duties?\n\nA) A mentor who has completed the «Ustoz-shogird» school and holds its certificate should teach the new employee the work processes and how to use the Safia Learn platform, support them during adaptation and help them reach the level of working independently.\nB) A mentor should only show the new employee the work processes and check that tasks are done.\nC) A mentor should limit themselves to handing out tasks and creating conditions for self-study.",
        },
        {
            'uz': 'Toʻgʻri javob: A) «Ustoz-shogird» maktabini muvaffaqiyatli tamomlagan va sertifikatga ega boʻlgan ustoz yangi xodimga ish jarayonlarini, Safia Learn platformasidan foydalanishni oʻrgatishi, moslashuv davrida qoʻllab-quvvatlashi va mustaqil ishlash darajasiga yetishiga koʻmaklashishi kerak.',
            'ru': 'Правильный ответ: А) Наставник, успешно окончивший школу «Устоз-шогирд» и получивший сертификат, должен обучить нового сотрудника рабочим процессам и работе на платформе Safia Learn, поддерживать его в период адаптации и помочь выйти на уровень самостоятельной работы.',
            'en': 'Correct answer: A) A mentor who has completed the «Ustoz-shogird» school and holds its certificate should teach the new employee the work processes and how to use the Safia Learn platform, support them during adaptation and help them reach the level of working independently.',
        },
    ),
    (
        'Ходимларнинг иш ҳақини ошириш бўйича аттестация қандай тартибда ва қайси муддатларда ўтказилади?\n\nА) Расмий ишга қабул қилинган ва тиббий кўрикдан ўтган ходимларга Safia Learn платформаси орқали 1 ой, 6 ой, 1 йил, 2 йил, 3 йил ва 4 йиллик иш стажига мувофиқ аттестация юборилади. Аттестация натижаларига асосан иш ҳақини ошириш масаласи белгиланган тартибда кўриб чиқилади.\nБ) Ходимларга ҳар 6 ойда иш стажи ва тиббий кўрик ҳолатидан қатъи назар аттестация юборилади.\nВ) Ходимнинг иш ҳақи лидер ёки бригадирнинг тавсияси асосида, аттестациясиз оширилади.',
        'Тўғри жавоб: А) Расмий ишга қабул қилинган ва тиббий кўрикдан ўтган ходимларга Safia Learn платформаси орқали 1 ой, 6 ой, 1 йил, 2 йил, 3 йил ва 4 йиллик иш стажига мувофиқ аттестация юборилади. Аттестация натижаларига асосан иш ҳақини ошириш масаласи белгиланган тартибда кўриб чиқилади.',
        {
            'uz': 'Xodimlarning ish haqini oshirish boʻyicha attestatsiya qanday tartibda va qaysi muddatlarda oʻtkaziladi?\n\nA) Rasmiy ishga qabul qilingan va tibbiy koʻrikdan oʻtgan xodimlarga Safia Learn platformasi orqali 1 oy, 6 oy, 1 yil, 2 yil, 3 yil va 4 yillik ish stajiga muvofiq attestatsiya yuboriladi. Attestatsiya natijalariga asosan ish haqini oshirish masalasi belgilangan tartibda koʻrib chiqiladi.\nB) Xodimlarga har 6 oyda ish staji va tibbiy koʻrik holatidan qatʼi nazar attestatsiya yuboriladi.\nC) Xodimning ish haqi lider yoki brigadirning tavsiyasi asosida, attestatsiyasiz oshiriladi.',
            'ru': 'В каком порядке и в какие сроки проводится аттестация для повышения зарплаты сотрудников?\n\nА) Официально принятым на работу и прошедшим медосмотр сотрудникам через платформу Safia Learn присылается аттестация по стажу: 1 месяц, 6 месяцев, 1 год, 2, 3 и 4 года. По результатам аттестации вопрос о повышении зарплаты рассматривается в установленном порядке.\nБ) Аттестация присылается сотрудникам каждые 6 месяцев независимо от стажа и медосмотра.\nВ) Зарплата сотрудника повышается по рекомендации лидера или бригадира, без аттестации.',
            'en': "How and when is the attestation for employees' pay rises held?\n\nA) Employees who are officially hired and have passed the medical check are sent an attestation through the Safia Learn platform at 1 month, 6 months, 1, 2, 3 and 4 years of service. Based on its results, a pay rise is considered in the established order.\nB) Employees are sent an attestation every 6 months, whatever their length of service or medical check.\nC) An employee's pay is raised on a leader's or brigadir's recommendation, without an attestation.",
        },
        {
            'uz': 'Toʻgʻri javob: A) Rasmiy ishga qabul qilingan va tibbiy koʻrikdan oʻtgan xodimlarga Safia Learn platformasi orqali 1 oy, 6 oy, 1 yil, 2 yil, 3 yil va 4 yillik ish stajiga muvofiq attestatsiya yuboriladi. Attestatsiya natijalariga asosan ish haqini oshirish masalasi belgilangan tartibda koʻrib chiqiladi.',
            'ru': 'Правильный ответ: А) Официально принятым на работу и прошедшим медосмотр сотрудникам через платформу Safia Learn присылается аттестация по стажу: 1 месяц, 6 месяцев, 1 год, 2, 3 и 4 года. По результатам аттестации вопрос о повышении зарплаты рассматривается в установленном порядке.',
            'en': 'Correct answer: A) Employees who are officially hired and have passed the medical check are sent an attestation through the Safia Learn platform at 1 month, 6 months, 1, 2, 3 and 4 years of service. Based on its results, a pay rise is considered in the established order.',
        },
    ),
)
