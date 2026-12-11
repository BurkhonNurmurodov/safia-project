"""TEMPORARY one-shot (2026-12-11) for the «Nomzodlarni baholash» bank: the
spelling slips in the Latin ORIGINALS of the Kaizen cases edited on
2026-12-08 corrected (the operator: «imlo xatolarini ham lotinchada tuzatib
yubor»), after their translations were rewritten the same day
(`assessment_tr_kaizen_cases_dec11.py`, which already reads them as meant):

  97  «zonasiada» → zonasida, «xarakat» → harakat, «tashishni» → tashishning,
      «ta'siri» → ta’siri
  98  «tuti» → turi, «ko'pligi» → ko‘pligi
  102 «maxoratga» → mahoratga (its own answer writes «Mahoratlar»)
  103 the title's double space and trailing space; the answer's «muddatI» →
      muddatni
  104 «bo'yicha» → bo‘yicha

The straight apostrophes the 2026-12-08 titles were typed with become the
‘ / ’ the rest of every case is written with. Russian terms used on purpose
(«переналадка», «List razbivki rabot», «granitsa liniyasi», «podacha») stay.

Keyed by question id and the FINGERPRINT (sha256, first 16 hex) of the text
— and of the answer — as production held it on 2026-12-11 (read through the
report door): a question edited since is left as it is. Drawn sittings keep
their copies, as with every bank edit. Its translations are untouched.

Delete this module, the startup function and both calls once the flag reads
«done».
"""

FLAG = "assessment_kaizen_cases_spelling_2026_12_11_v1"

# id: (fingerprint of the text, corrected text | None,
#      fingerprint of the answer | None, corrected answer | None)
FIXES = {
    97: (
        "f4b00898cc14066b",
        "Ish zonasida ortiqcha yurish, harakat va material tashishning ish jarayoniga salbiy ta’siri.\n\nVaziyat. Operatorlar xomashyo va qadoq olish uchun hujayradan chiqib, tor yo‘lakdan aylanib yuradi. Palletlar logistika hududini to‘sib qo‘yadi. Harakatlar va masofa bo‘yicha ma’lumot yo‘q.\n\nTopshiriq. Jamoa bilan oqim va ergonomikani qayta loyihalash uchun tahlil qiling.\n\nMuammoni aniqlang, vakolatingiz doirasidagi birinchi chorani, eskalatsiya nuqtasini va o‘lchanadigan natijani tushuntiring.",
        None,
        None,
    ),
    98: (
        "65cbf338c9a4569f",
        "Kunlik ish rejasida mahsulot turi ko‘pligi sababli ish oqimi beqaror va samaradorlik pasaygan\n\nVaziyat. Yacheykada 18 xil mahsulot ishlab chiqariladi. Uch tur mahsulot hajmning 75 foizini tashkil qiladi, qolganlari kamdan-kam ishlab chiqariladi. Rahbar har bir mahsulot uchun alohida liniya taklif qildi.\n\nTopshiriq. Mahsulotlarni tahlil qilib mos yacheyka va navbatni tanlang.\n\nMuammoni aniqlang, vakolatingiz doirasidagi birinchi chorani, eskalatsiya nuqtasini va o‘lchanadigan natijani tushuntiring.",
        None,
        None,
    ),
    102: (
        "63873004d2b88562",
        "Liderlar o‘qitish natijasini nazorat qilmayapti\n\nVaziyat. Bir nechta liderlar xodimlarni yangi mahoratga o‘rgatgan, lekin ta’lim rejasidan natija yo‘q, matritsa o‘zgarmagan. Bir xil xatolar takrorlanmoqda.\n\nTopshiriq. Brigadir sifatida o‘qitish tizimini tiklang.\n\nMuammoni aniqlang, vakolatingiz doirasidagi birinchi chorani, eskalatsiya nuqtasini va o‘lchanadigan natijani tushuntiring.",
        None,
        None,
    ),
    103: (
        "f77a69c1177057eb",
        "Takroriy xavotirlar javobsiz qolyapti. Tizimli yondashuv yetarli emas.\n\nVaziyat. Liderlar uchrashuviga bir xil xavotirlar kelmoqda: tayyor mahsulotni keyingi bo‘limga topshirish vaqti noma’lum. Avvalgi uchrashuvlarda mas’ul tayinlanmagan, xavotir mualliflari javob olmayapti.\n\nTopshiriq. Kaskadli uchrashuvni natijaga yo‘naltiring va muammolarni yopish tartibini ayting.\n\nMuammoni aniqlang, vakolatingiz doirasidagi birinchi chorani, eskalatsiya nuqtasini va o‘lchanadigan natijani tushuntiring.",
        "3a7aa3ddc1ad2369",
        "Oldingi xavotirlar statusini ko‘rib chiqing, egalarini tinglang, holatni 5W1H bilan aniqlashtiring. Har bir masala uchun yechim/vaqtinchalik chora, mas’ul, kelishilgan muddatni belgilang; mas’ul rolini mas’ul bu vazifani qabul qilganini tasdiqlang. Brigadir hal qilolmaydigan muammoni keyingi darajaga muddatni kutmasdan eskalatsiya qiling. Muallifga status qaytsin, yechim tasdiqlangach yutuqlar qismiga ko‘chirsin. Takrorlanish soni va topshirish vaqti bilan tekshiring.",
    ),
    104: (
        "7362463acecd2a1c",
        "Yangi komponovka joriy qilindi, ammo joylashuv standart bo‘yicha emas\n\nVaziyat. Uskunalar joyi o‘zgartirilgan. Dastlab ish tezlashdi, ammo ikki haftada operatorlar materiallarni turlicha joylashtira boshladi, yo‘lak yana to‘sildi. Chizma eskirgan.\n\nTopshiriq. Yangi holatni barqarorlashtirish mexanizmini tuzing.\n\nMuammoni aniqlang, vakolatingiz doirasidagi birinchi chorani, eskalatsiya nuqtasini va o‘lchanadigan natijani tushuntiring.",
        None,
        None,
    ),
}
