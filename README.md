# لوطی (Luti)

Called *Neon Coast* until v2.1; the address, the names of the files and the saves keep the old name.

A mobile-first open-world 3D game for the browser. Drive, run, fight and cause trouble in
a scaled-down **Tehran** (since v2.0): its real avenues and highways, 88 named neighbourhoods, landmarks
from the Azadi tower to the bazaar, the mountains in the north and a forest in the east. Everything is built in code: the city, the cars, the
characters, the textures, the sound effects and the radio music are all generated at runtime.
There are a few exceptions: the hero himself (since v1.7), a skinned glTF model (`assets/hero.glb`,
about 6 MB) built by the scripts in `tools/hero` from the CC0 MakeHuman base mesh, and the Persian
voices (since v1.21, `assets/voices.mp3`), recorded by `tools/voice`. If they cannot load, the game
falls back to the procedural hero and to subtitles. The people of the town are real bodies as well since v2.6
(`assets/people.bin`, 2 MB, built by `tools/people` from MakeHuman's CC0 data), with the modelled ones behind them. Since v1.32 steps, doors, crashes, glass, fire and
birds are recordings too (`assets/sounds.mp3`, 0.5 MB, CC0), with the synthesised ones behind them. Since v2.13 all the cars and
motorcycles are modelled after photographs of the real ones (`assets/cars/*.glb`, built by `tools/cars` with Blender's Python; see
[VEHICLE_PROGRESS.md](VEHICLE_PROGRESS.md)), with the bodies built in code behind them. Since v2.12 the light of the sky
between the houses is baked (`assets/light.bin`, 0.9 MB): after a change to the town's layout run `node tools/light/bake.mjs`.

**▶ Play: https://gvhd76.github.io/neon-coast/** · offline single file:
[neon-coast-offline.html](https://gvhd76.github.io/neon-coast/neon-coast-offline.html)

> **بازی کن:** لینک بالا را در Chrome (اندروید) یا Safari (آیفون) باز کن. با «Add to Home Screen»
> مثل یک اپ روی گوشی نصب می‌شود و بعد از اولین بار بدون اینترنت هم اجرا می‌شود.

> **تازه‌های نسخهٔ ۲٫۳:** راه رفتن اصلاح شده: زانوها رو به جلو خم می‌شوند، پاها نزدیک هم قدم برمی‌دارند و
> موقع پیچیدن بدن صاف می‌ماند (عددها در `GAIT` در `src/config/tuning.js`). خطوط عضلات لوطی هم عمیق‌تر و واضح‌تر است.

> **تازه‌های نسخهٔ ۲٫۴:** لوطی از نو پرداخت شده: رکابی مشکی و شلوار و کفش تیره، هشت حالت چهره، نگاه و سر هماهنگ، نفس کشیدن سینه و شکم،
> مو و ریش پُرتر. در دعوا گارد، جاخالی و آپرکات دارد، در ماشین و روی موتور با ترمز، گاز و پیچ تکان می‌خورد و پاهایش روی پله و سکو می‌نشیند.

> **تازه‌های نسخهٔ ۲٫۵:** سوار و پیاده شدن از نو ساخته شده و گرافیک بازی جلوتر رفته: آسفالت و خاک و سنگ برجسته، خیابان خیس که ماشین و
> خانه‌ها را نشان می‌دهد، سایهٔ نرم زیر ماشین‌ها و گوشه‌ها، غروب با آفتاب پایین، مه کوه با پرتو نور، تاری حرکت و شعلهٔ درخشان.
> ماشین اول بازی «پیکان» آبی با بدنهٔ پرجزئیات است. عددها در `LOOK` و `STARTER` در `src/config/tuning.js` و سطح کیفیت‌ها در `src/core/Settings.js` است.

> **تازه‌های نسخهٔ ۲٫۶:** مردم شهر، پلیس‌ها، راننده‌ها و شاپور پوست، صورت، مو و لباس واقعی دارند. همهٔ ماشین‌ها از نزدیک بدنهٔ پرجزئیات دارند
> و در سمت شاگرد هم باز می‌شود: از هر طرف ماشین ایستاده باشی از همان در سوار می‌شوی. عددها در `FINE` و `PEOPLE` در `src/config/tuning.js` است.

> **تازه‌های نسخهٔ ۲٫۷:** ۲۰۶، ۲۰۷، ۴۰۵ جی‌ال‌ایکس، سمند سورن، پراید ۱۳۱ و پراید هاچ‌بک در خیابان و نمایشگاه‌اند (اسم‌ها در `src/config/names.js`).
> کلاش و آرپی‌جی اضافه شده و مغازهٔ اسلحه تصویر واقعی هر تفنگ را نشان می‌دهد. قنداق‌ها روی شانه می‌نشینند، چوب و کلت در مشت بسته‌اند و فقط
> تفنگی که در دست است دیده می‌شود. لباس مشکی و جلیقه دیگر روی گوشی کرم‌رنگ نمی‌شوند و عینک روی صورت می‌نشیند. عددها در `src/config/weapons.js` است.
>
> **تازه‌های نسخهٔ ۲٫۸:** هر ۱۸ ماشین از روی ماشین واقعی خودش و با طول، عرض و ارتفاع واقعی از نو ساخته شده و اسم اصلی‌اش را دارد:
> پیکان، پژو ۴۰۵، ۲۰۶ و ۲۰۷، سمند سورن، پراید ۱۳۱ و هاچ‌بک، نیسان آبی، رنو ۵، پاترول، هایلوکس، اسپرینتر، هیوندای کوپه، موستانگ ۱۹۶۹،
> پورشه ۹۱۱، تاکسی پیکان و سمند و سمند پلیس. شکل هر ماشین در `src/vehicles/CarDefs.js` و اسم‌ها در `src/config/names.js` است.
>
> **تازه‌های نسخهٔ ۲٫۹:** سمند سورن از روی عکس‌های ماشین واقعی مدل‌سازی شده: بدنه، درزها، چراغ‌ها، رینگ و شیشه‌های خودش. چراغ ترمز، دنده‌عقب و
> راهنمای چپ و راست جدا روشن می‌شوند. ماشین‌های دیگر به نوبت می‌آیند؛ وضعیتشان در [VEHICLE_PROGRESS.md](VEHICLE_PROGRESS.md) است.
>
> **تازه‌های نسخهٔ ۲٫۱۰:** پنج ماشین دیگر از روی عکس ماشین واقعی مدل‌سازی شدند: تاکسی سمند، سمند پلیس با چراغ گردان، پیکان، تاکسی پیکان و پژو ۴۰۵ جی‌ال‌ایکس.
> در ۲٫۱۰٫۱ عقب پژو ۴۰۵ (گوشه‌ها، شیار دور صندوق، شیشه، چراغ‌ها و نوشته‌ها) از روی عکس دوباره ساخته شد.
>
> **تازه‌های نسخهٔ ۲٫۱۱:** نیسان آبی، پراید ۱۳۱، پراید هاچ‌بک، پژو ۲۰۶ و پژو ۲۰۷ از روی عکس مدل‌سازی شدند و جلو و پهلوی ۴۰۵ بازنگری شد. حالا ۱۱ ماشین از ۱۸ ماشین مدل خودشان را دارند ([سند](VEHICLE_PROGRESS.md)).
>
> **تازه‌های نسخهٔ ۲٫۱۲:** دنا پلاس و پژو پارس از روی عکس مدل‌سازی و به بازی اضافه شدند (۱۳ ماشین از ۲۰). شهر جزئیات تازه دارد: پنجرهٔ فرورفته با اتاق پشتش، آجر و سنگ برجسته،
> جدول و جوی آب، نوار نابینایان، درخت با برگ تک‌تک، چمن، پرچین و گل. نور آسمان بین ساختمان‌ها از پیش محاسبه شده و سطح کیفیت «فوق‌العاده» اضافه شد ([سند گرافیک](docs/GRAPHICS_AUDIT.md)).
>
> **تازه‌های نسخهٔ ۲٫۱۳:** هفت ماشین باقی‌مانده (رنو ۵، پاترول، هایلوکس، اسپرینتر، هیوندای کوپه، موستانگ ۱۹۶۹ و پورشه ۹۱۱) و موتورها (هوندا CG 125، اسکوتر CH 80،
> XR 250 و یاماها R6) از روی عکس مدل‌سازی شدند. حالا هر ۲۰ ماشین و ۵ موتور مدل خودشان را دارند؛ موتور پلیس روی بدنهٔ XR 250 و طراحی خود بازی است ([سند](VEHICLE_PROGRESS.md)).

The site is rebuilt and updated automatically on every push to `main`
(see `.github/workflows/pages.yml`).

- 3D in **Three.js / WebGL** with a day–night cycle, sunset sky, mountains, soft shadows and a
  more realistic look since v1.4: HDR post-processing (filmic tone mapping, bloom, colour
  grade, vignette, film grain), occasional rain showers with wet, glossy streets, puddles and
  light reflections, and clear-coated car paint, chrome and clear glass you can see the cabin
  through. Nights are bright enough to
  see the city, people and cars clearly.
- Plays in Chrome on Android and in Safari on iPhone and iPad, in landscape and fullscreen. Desktop works too, with keyboard and mouse.
- **Always landscape**: if the phone shows the page in portrait (rotation lock, or an in-app
  browser that never rotates), the game turns itself 90° — just hold the phone sideways. A
  *Flip landscape* setting turns it the other way.
- **PWA**: you can install it to the home screen, and it works offline after the first visit.

> **راهنمای فارسی:** اجرای سریع: `npm install` و سپس `npm run dev` و باز کردن
> `http://localhost:8080`. نسخهٔ نهایی با `npm run build` در پوشهٔ `dist/` ساخته می‌شود (برای
> میزبانی روی هر وب‌سرور) و یک فایل تکی `dist-standalone/neon-coast.html` هم ساخته می‌شود که
> بدون سرور با دوبار کلیک اجرا می‌شود. زبان بازی از منوی تنظیمات بین English و فارسی عوض می‌شود.
>
> **نسخهٔ ۲.۱.۱:** اسم بازی «لوطی» شد: صفحهٔ شروع، تابلوی میدان، عنوان و آیکون برنامه (برج میلاد و البرز). ذخیره‌های قبلی سر جایشان‌اند.
>
> **تازه‌های نسخهٔ ۲.۱:** می‌شود وارد خانه شد. جلوی در سبز «برو تو» را بزن: راهرو، راه‌پله و آپارتمان طبقهٔ اول با پذیرایی،
> آشپزخانه، اتاق خواب و حمام، که از پنجره‌هایش خیابان دیده می‌شود. روی تخت استراحت و ذخیره می‌کنی، جلوی کمد لباس عوض می‌کنی،
> روی مبل می‌نشینی، تلویزیون را روشن می‌کنی و از سماور چای می‌ریزی. وقتی پلیس دنبالت است یا وسط مأموریتی، در باز نمی‌شود.
> نخل‌های میدان شروع هم چنار شدند. نقشهٔ خانه در `src/home/plan.js` و عددها در `HOME` در `src/config/tuning.js` است.
>
> **تازه‌های نسخهٔ ۲.۰:** نقشهٔ بازی حالا تهران است. خیابان‌ها و بزرگراه‌های اصلی از ولیعصر و انقلاب تا همت و چمران، ۸۸ محلهٔ
> نام‌دار با ساختمان‌های هم‌حال‌وهوای خودشان، برج میلاد، میدان آزادی، بازار، راه‌آهن، پل طبیعت، فرودگاه مهرآباد، دریاچهٔ
> چیتگر و کوه‌های شمال شهر. همهٔ مأموریت‌ها، داستان شاپور و کارهای موبایل روی همین خیابان‌ها هستند. ماشین‌ها از سمت راست
> می‌روند. تاری تصویر هم درست شد: وضوح فقط وقتی کم می‌شود که بازی واقعاً کند باشد و بعد خودش برمی‌گردد.
>
> **تازه‌های نسخهٔ ۱.۳۵:** موبایل و کوله‌پشتی. با دکمهٔ موبایل کنار نقشهٔ کوچک می‌شود تاکسی، وانت‌بار یا پیک موتوری کار کرد:
> سفارش‌ها پشت سر هم و بدون تمام شدن می‌آیند، امتیاز مشتری و انعام دارند و با ماشین یا موتور خودت پولش بیشتر است.
> کوله‌پشتی ۱۲ خانه دارد: خوراکی (از کباب‌سرا)، تیر اضافه و تفنگ؛ روی پشت قهرمان هم دیده می‌شود. بدنهٔ ماشین‌ها کاملاً
> قرینه شد و شکلشان به ماشین‌های واقعی نزدیک‌تر. راه رفتن و دویدن هم از نو تنظیم شد تا پاها هماهنگ باشند.
>
> **تازه‌های نسخهٔ ۱.۳۴:** قهرمان واقعی‌تر. پوست صورت و بدن دیگر رنگ ساخته‌شده با فرمول نیست و از عکس‌های پوست واقعی
> (مجوز آزاد CC0) ساخته می‌شود: سرخی گوش و بینی، لک و رگه، چین‌های ریز، منافذ. برق پلاستیکی پوست گرفته شد و از نزدیک
> بافت ریز پوست دیده می‌شود. صورت چند سال پخته‌تر شد (خط کنار لب، زیر چشم، پلک)، چشم‌ها قهوه‌ای واقعی، ابرو و ریش
> تار به تار و مو ریزتر و خوابیده‌تر است. اندازهٔ شانه، کمر و عضله هم به یک آدم ورزیدهٔ واقعی نزدیک شد.
>
> **تازه‌های نسخهٔ ۱.۳۳:** قهرمان. هیکلش از نو تراشیده شد: سینه، سرشانه، شکم، پشت، بازو و ساعد حجم واقعی دارند و
> با خم شدن آرنج جلوبازو جمع می‌شود. صورتش زنده است: پلک می‌زند، نگاهش جابه‌جا می‌شود، موقع نشانه‌گیری چشم تنگ
> می‌کند، با ضربه درد می‌کشد و بعد از دوِ سریع نفس‌نفس می‌زند. مو، ابرو، چشم و لب هم بهتر شد. ایستادنش وزن دارد،
> دست‌ها و انگشت‌ها آزاد آویزان‌اند و اگر بیکار بماند شانه و گردنش را نرم می‌کند، مشتش را باز و بسته می‌کند یا
> ساعتش را می‌بیند. عددها در `FACE` در `src/config/tuning.js` و حرکت‌ها در `src/entities/Motion.js` است.
>
> **تازه‌های نسخهٔ ۱.۳۲:** نور و صدا. شب‌ها چراغ خیابان، نئون، ویترین، چراغ ماشین، آژیر پلیس، آتش و نورافکن
> هلی‌کوپتر واقعاً آدم‌ها، ماشین‌ها و دیوارهای اطراف را روشن می‌کنند و چراغ شکسته خاموش می‌شود. پنجره‌ها هرکدام نور
> خودشان را دارند، غروب پرتو آفتاب و مه رنگی دارد و سایهٔ مهتاب نرم‌تر است. قدم، در ماشین، تصادف، شیشه، انفجار، بوق،
> آتش و پرنده حالا صدای ضبط‌شده دارند. عددها در `LIGHTS`، `LOOK` و `AUDIO` در `src/config/tuning.js` است.
>
> **تازه‌های نسخهٔ ۱.۳۱:** مأموریت‌ها و جنگل. هر هفت شغل آزاد پنج مرحله دارد؛ هر مرحله سخت‌تر است و بیشتر پول می‌دهد
> (تا ۴ برابر). داستان شاپور یک زنجیرهٔ ۹ فصلی است و با بردن هر فصل، فصل بعد روی نقشه پیدا می‌شود. در جنگل ۱۵ راه خاکی،
> کلبهٔ متروک، گورستان، غار و کورهٔ زغال هست و شب‌ها گرگ، گراز، خرس، آل و دیو در کمین‌اند.
>
> **تازه‌های نسخهٔ ۱.۳۰:** داخل ماشین‌ها. هر ۱۵ ماشین اتاق واقعی دارند: صندلی جلو و عقب با پشت‌سری و کمربند، داشبورد،
> فرمان پره‌دار، دنده، ترمزدستی، پدال، ضبط و دریچهٔ هوا، هرکدام با رنگ خودش. عقربه‌ها زنده‌اند و دست راست موقع
> تعویض دنده روی دسته‌دنده می‌رود. درخت‌ها، نخل‌ها و چمن هم برگ و بافت گرفتند.
>
> **تازه‌های نسخهٔ ۱.۲۹:** گرافیک. آتش سر لوله با نور لحظه‌ای، دود کم، رد تیر و پوکه؛ اثر برخورد و جای گلولهٔ
> جدا برای فلز، بتن، شیشه، چوب و خاک که روی خود ماشین و دیوار می‌نشیند و بعد از نیم دقیقه محو می‌شود (همه از
> مخزن ثابت). آسفالت با دانه، ترک و وصله، سایهٔ نرم، درخشش فقط روی چراغ و نئون، ساختمان‌ها در بازتاب بدنهٔ
> ماشین، پوست و پارچهٔ بهتر، و کیفیت «خودکار» در تنظیمات. عددها در `src/config/weapons.js` و `LOOK` در
> `src/config/tuning.js` است.
>
> **تازه‌های نسخهٔ ۱.۲۱:** آدم‌ها با صدای فارسی حرف می‌زنند: همهٔ جمله‌های داستان و خیابان ضبط شده است،
> هر شخصیت داستان صدای خودش را دارد و مردم خیابان سه صدا (یک زن، دو مرد) با زیر و بم متفاوت. وقتی یکی
> از داستان حرف می‌زند رادیو و شلوغی کم می‌شود؛ بلندی صدا در تنظیمات ← «صدای آدم‌ها» است. صورت قهرمان از نو
> ساخته شد: ریش از تار موست و روی خط فک تمام می‌شود و گردن رنگ پوست است. طرف مقابل دریا (شرق شهر) جنگل
> سپیدار و رشته‌کوه البرز است، با جادهٔ جنگلی از خیابان آزادی تا بام جنگل و برگشت از خیابان نیلوفر
> (`src/world/Wilds.js`، `src/world/Forest.js`).
>
> **تازه‌های نسخهٔ ۱.۱۱:** نقشه حدود ۳ برابر شد و محله‌های قبلی سر جایشان ماندند. محلهٔ تازهٔ «تهران» در شرق:
> برج آزادی (۴۵ متر، سنگ سفید، چهار پایهٔ خمیده، طاق بزرگ که می‌شود از زیرش رد شد، نورپردازی شب)، میدان
> بیضی با چمن، مسیر پیاده و حوض، خیابان سه‌بانده با ترافیک روان، مغازه‌ها با تابلوی فارسی خیالی و پایانهٔ
> اتوبوس و تاکسی. شهر به قطعه‌های ۱۲۰ متری تقسیم شده و فقط قطعه‌های نزدیک بارگذاری می‌شوند
> (`src/world/ChunkStream.js`). نقشهٔ بزرگ حالا بزرگ‌نمایی و کشیدن با انگشت دارد.
>
> **تازه‌های نسخهٔ ۱.۱۰:** حرکت‌ها از نو با کی‌فریم و منحنی نرم ساخته شد (`src/entities/Motion.js`):
> راه رفتن، دویدن، شروع، توقف، چرخش و برخاستن؛ بین همهٔ حالت‌ها ۰٫۱۵ تا ۰٫۲۵ ثانیه گذر نرم هست و پا روی زمین
> سُر نمی‌خورد. مشت: چپ، راست، هوک. چوب: از راست، از چپ، از بالا، با دو دست روی دسته. هنگام راه رفتن هم
> می‌شود ضربه زد. برخورد: مکث کوتاه، لرزش کم دوربین و واکنش حریف در جهت ضربه. عددها در `MELEE` در
> `src/config/tuning.js` است.

> **تازه‌های نسخهٔ ۱.۹:** لباس‌ها دیگر رنگ روی پوست نیستند. هر لباس یک مش جدا روی همان اسکلت است،
> با فاصلهٔ واقعی از بدن، یقه و سرآستین و لبهٔ ضخیم، و چین در آرنج، زانو و کمر. شلوار یک تکهٔ پیوسته از
> کمر تا مچ پاست با کمربند و جیب، و تی‌شرت روی کمر آن می‌افتد. پوست زیر لباس پنهان می‌شود. پیراهن
> دکمه‌باز و شلوار اسلش هم به فروشگاه اضافه شد (`src/entities/HeroTailor.js`).
>
> **تازه‌های نسخهٔ ۱.۵:** باران فقط گاهی می‌بارد (تنظیمات ← آب‌وهوا: متغیر / همیشه صاف / بارانی)؛
> سه ماشین تازه با حال‌وهوای ایرانی (آریا ۴۰۵، رخش و وانت)؛ شیشهٔ شفاف ماشین‌ها با داخل کابین،
> صندلی، فرمان و رانندهٔ پیدا، قطره‌های باران روی شیشه و بدنهٔ خیس؛ تفنگ‌های پرجزئیات با
> گلنگدن و پمپ متحرک، حالت آماده‌باش دو‌دستی، خشاب‌گذاری واقعی، لگد و شعلهٔ دهانه؛ و فروشگاه لباس
> «پوشاک ساحل» (علامت C روی نقشه) برای خرید و پوشیدن لباس.
>
> **تازه‌های نسخهٔ ۱.۵.۱:** دوربین داخل ماشین (دکمهٔ دوربین سه حالت دارد: نزدیک، دور، پشت فرمان)
> با فرمانی که می‌چرخد و دست‌هایی که روی فرمان‌اند؛ پوکه‌های برنجی و فشنگ‌های قرمز ساچمه‌ای که
> از تفنگ بیرون می‌پرند و روی زمین می‌غلتند، خشاب خالی که روی زمین می‌افتد و صداهای خشاب‌گذاری
> هم‌زمان با حرکت دست؛ رعد و برق در رگبارهای شدید و آب‌پاشی پشت چرخ ماشین‌ها روی آسفالت خیس.
>
> **تازه‌های نسخهٔ ۱.۶:** اسکلت تازهٔ ۲۸ استخوانی برای قهرمان و عابرها (ستون فقرهٔ سه‌تکه، ترقوه،
> مچ، انگشت‌ها، مچ پا و پنجه) با پوست نرم روی مفصل‌ها؛ راه رفتن و دویدن کاملاً تازه (پاشنه تا پنجه،
> بالا و پایین رفتن لگن، چرخش مخالف شانه و لگن، پای ثابت روی زمین بدون سُر خوردن، پا روی لبهٔ جدول
> با IK، خم شدن در شتاب و پیچ)، پرش با آمادگی و فرود با خم شدن زانو، مشت با چرخش لگن و شانه؛
> دو ماشین تازه: «نسیم» (هاچ‌بک کوچک جعبه‌ای) و «تاکسی رخش» (تاکسی زرد شهری)؛ گیربکس اتومات ۵ دنده با
> منحنی گشتاور، تعویض دنده روی دور موتور و کیک‌داون؛ نمایشگاه ماشین «نمایشگاه ساحل» در پارکینگ مرکزی
> (علامت M روی نقشه) برای دیدن، چرخاندن، رنگ کردن و خرید ماشین؛ و محافظ نرخ فریم که زیر ۴۰ فریم
> اول وضوح، بعد سایه و بعد افکت‌ها را کم می‌کند.
>
> **تازه‌های نسخهٔ ۱.۶.۱:** شخصیت داخل ماشین درست می‌نشیند (پا از کف و مو از سقف بیرون نمی‌زند؛
> صندلی و حالت نشستن برای هر ماشین جدا اندازه‌گیری می‌شود و در ماشین‌های اسپرت پایین‌تر و خوابیده‌تر
> می‌نشیند)؛ راه رفتن و دویدن نرم و بی‌لرزش با بالا و پایین رفتن خیلی کمتر؛ دکمه‌های رانندگی تازه:
> گاز، ترمز و ترمز دستیِ بلند سمت چپ و فلش‌های فرمان سمت راست، با کشیدن انگشت از یک دکمه به دکمهٔ
> کناری؛ دریفت قابل نگه داشتن با گاز و فرمان؛ خیابان‌ها پهن‌تر (اصلی ۲۰ متر، فرعی ۱۵ متر) و میدان
> بزرگ‌تر، با تیر چراغ، درخت و وسایل پیاده‌رو کمتر کنار خیابان؛ و ماشین‌هایی با بدنهٔ پایین‌تر،
> گلگیرهای چسبیده به لاستیک، کابین پهن‌تر، کف کابین و صندلی‌های پشتی‌دار با پشت‌سری.
>
> **تازه‌های نسخهٔ ۱.۶.۲:** قهرمان بازی از نو و واقعی‌تر، مثل تصویر تبلیغاتی ساخته شد: بالاتنهٔ
> حجاری‌شده با سینهٔ برجسته، شکم هشت‌تکه، خط‌های V کنار شکم، عضلات پهلو و دندانه‌ای، ذوزنقه‌ای
> شیب‌دار تا شانه، کتف‌ها و عضلات پشت؛ بازوهای کلفت با سرشانهٔ گرد، دوسر و سه‌سر و ساعد پرعضله و دست‌های
> بزرگ‌تر؛ پوست برنزه با سایهٔ عضله‌ها، موی سینه و شکم، موی ساعد و رگ‌های دست؛ موی پرپشت و آشفتهٔ
> قهوه‌ای تیره که به بالا و عقب شانه شده (با خط موی طبیعی، خط ریش کنار گوش و چند تار ریخته روی
> پیشانی) و مات است، نه براق؛ ابروهای پرپشت تار به تار، چشم‌های خاکستری‌سبز گود، ریش و سبیل پرتر،
> گردن کلفت‌تر و سر کمی کوچک‌تر به نسبت بدن.
>
> **تازه‌های نسخهٔ ۱.۷:** قهرمان مرد کاملاً عوض شد. حالا یک مدل سه‌بعدی واقعی و پیوسته (فایل glTF
> با SkinnedMesh) است، نه بدنی ساخته‌شده از شکل‌های ساده: مش انسانی با تناسبات واقعی (حدود ۷٫۷ سر
> قد)، انگشت‌های جدا، چشم و پلک، بدون درز و مفصل‌های عروسکی. بافت پوست PBR دارد (رنگ، normal،
> زبری و AO با منافذ، موی سینه و ساعد و رگ)، موی آشفته با hair card، ریش پر با لایه‌های shell و
> تارهای کوتاه، ابرو و مژهٔ تار به تار، و چشم‌های قهوه‌ای گود با پلک سنگین. جین سرمه‌ای با درز و
> دوخت، کمربند چرمی با سگک فلزی و چکمهٔ چرم پنجه‌گرد، و همهٔ لباس‌های فروشگاه، از خود بدن ساخته
> می‌شوند. برای همین با بدن خم می‌شوند و از آن بیرون نمی‌زنند. سه سطح جزئیات دارد: حدود ۵۱، ۲۳ و ۱۴
> هزار مثلث (در کیفیت پایین مدل سبک‌تر استفاده می‌شود). انیمیشن همان سیستم رویه‌ای بازی است (راه
> رفتن، دویدن، پرش، مشت، نشانه‌گیری، رانندگی) که روی اسکلت ۲۸ استخوانی مدل اجرا می‌شود. اندازهٔ
> نشستن در ماشین برای مدل تازه دوباره گرفته شد. راهنمای ساخت مدل و ارتقای آن در Blender:
> `docs/HERO_PIPELINE.md`.
>
> **تازه‌های نسخهٔ ۱.۸:** رانندگی تازه (وزن، چسبندگی، فرمان آرام‌تر در سرعت بالا، دریفت با ترمز دستی،
> رد لاستیک، خم شدن بدنه، دوربینی که از دیوار رد نمی‌شود)؛ حرکت قهرمان بدون سُر خوردن پا و با
> سوار و پیاده شدن کامل از هر دو طرف؛ گاراژ با خرید، رنگ و ارتقای موتور، ترمز و لاستیک؛ نوار فرار از
> پلیس؛ نئون یکدست، بازتاب رنگی روی خیابان خیس و صدای موتور هماهنگ با دور موتور؛ دکمه‌های حداقل
> ۴۸ پیکسلی؛ و تنظیم خودکار کیفیت برای نزدیک ماندن به ۵۰ فریم. همهٔ عددهای قابل تنظیم (سرعت،
> چسبندگی، قیمت‌ها، پلیس) در `src/config/tuning.js` و `src/vehicles/VehicleCatalog.js` هستند.
> حرف‌هایی که مردم می‌زنند در `src/config/dialogue.js` است.

---

## Contents

- [Run it](#run-it)
- [Controls](#controls)
- [Features](#features)
- [Graphics presets and performance](#graphics-presets-and-performance)
- [Project structure](#project-structure)
- [Architecture](#architecture)
- [Extending the game](#extending-the-game)
- [Testing](#testing)
- [Licences](#licences)

## Run it

Requirements: Node.js 18 or newer.

```bash
npm install
npm run dev        # dev server with live rebuild at http://localhost:8080 (PORT=… to change)
npm run build      # dist/ (PWA) + dist-standalone/neon-coast.html (single file)
```

- **`dist/`**: upload it to any static host, such as GitHub Pages, Netlify or nginx. To install
  the PWA and run offline, serve it over HTTPS (localhost also works).
- **`dist-standalone/neon-coast.html`**: one self-contained 1.2 MB file. Open it straight from disk;
  no server is needed. It does not register a service worker.
- To test on a phone, run `npm run dev` (it listens on all interfaces) and open
  `http://<your computer's LAN IP>:8080` on a phone on the same Wi-Fi network. Installing the PWA
  on a phone needs HTTPS.

## Controls

| Action | Touch | Keyboard |
|---|---|---|
| Move (on foot) | Left joystick | W A S D / arrow keys |
| Steer (driving) | ◀ ▶ arrow buttons on the right (on the left in the *Classic* layout) | A D / ← → |
| Look around | Drag on the right half of the screen | Mouse drag on the right half |
| Sprint | Sprint button (on foot) | Shift |
| Crouch | Crouch button | Z or B |
| Take cover (near a wall, car or crate; again: next cover or leave) | Cover button (appears when there is something to hide behind) | G |
| Jump / handbrake | Jump button / ✋ handbrake button | Space |
| Gas / brake & reverse | ▲ ▼ buttons on the left (pedals on the right in the *Classic* layout) | W / S |
| Enter / exit a vehicle | Door button (appears next to cars) | F or Enter |
| Interact (shops, services, missions) | Hand button (appears when available) | E |
| Punch / swing / shoot | Fire button (crosshair when a gun is out); slide the thumb on it to aim while shooting | J or X |
| Guard (fists or bat in a fight) | Shield button, held (takes the place of the aim button) | K, or hold the right mouse button |
| Dodge (fists or bat in a fight) | Jump button; the joystick gives the direction, without it a step back | Space |
| Aim (over the shoulder; scope on the sniper) | Aim button (appears when a gun is out) | K, or hold the right mouse button |
| Reload | Small button above the aim button (hidden with a full magazine, gold when it runs low) | R (on foot) |
| Switch weapon | The gun in the top right corner | Q or Tab |
| Horn | Horn button | H |
| Radio station | Radio button in the top bar | R (in a car) |
| Camera (in a car: close chase, far chase, driver's seat; on foot: close or far) | Camera button in the top bar | C |
| Map / waypoint | Map button, then tap the map (**+** zooms in, drag moves it) | M |
| Pause | Pause button | Esc / P |

The default driving layout (v1.6.1) puts gas, brake and a tall handbrake on the left, and the
steering arrows and the tachometer on the right, so the handbrake is always on the side opposite
the arrows. A thumb can slide from one button to its neighbour without lifting: from left to
right steering, or from the gas onto the handbrake to throw the car into a drift and back onto
the gas to hold it. Settings → *Driving layout* → *Classic* brings back the old layout
(steering on the left, pedals and handbrake on the right).

Approach a car to steal it. Walk into a glowing mission beacon and press the hand button to see
the mission briefing. Without aiming, shots go to the nearest person in front of you. Press aim
to raise the gun: the camera moves over your shoulder, the target nearest the crosshair is locked
on, you strafe instead of turning, and a head hit does extra damage. The sniper rifle zooms
through its scope.

## Features

**City**
- Tehran, scaled down to 2.4 × 1.5 km and drawn by hand (`scripts/map/plan.mjs`, turned into streets and
  blocks by `npm run map`):
  - the avenues and highways people know: Valiasr, Enghelab, Azadi, Shariati, Karimkhan, Hemmat,
    Chamran, Modarres, Navvab, Hakim and more, with signals at any angle, one-way ring roads and squares;
  - 88 neighbourhoods with their own names, colours, heights and gates (`Quarters.js`), from the villas
    of the north to the workshops of the south-west; about 2,600 houses (`TownPlan.js`);
  - landmarks (`Sites.js`, `Landmarks.js`, `SkyMarks.js`): the Azadi and Milad towers, the bazaar, the
    railway station, the City Theatre, the university, the Tabiat bridge, the stadium, Ekbatan,
    the airport, the bus terminal, shrines and mosques, the lake of Chitgar;
  - mountains all along the north, a forest with dirt tracks in the east;
  - a petrol station, a repair shop, a car showroom, a gun shop, a kebab house, a clothing shop, the player's
    home, a police station and a hospital.
- Varied procedural buildings, both modern and art-deco, with lit windows at night.
- Wide streets: highways, four-lane avenues and two-lane streets. The kerbs are kept fairly clear: street lamps and trees every 30 m,
  and only a few benches, bins, planters and hydrants, set back towards the buildings.
- Street furniture: plane trees, street lamps, benches, hydrants, bins, signs and billboards.
- Shop, hotel and landmark signs all face the street (v1.5 fixes signs that faced the wall).
- Natural-looking vegetation (v1.4.1): trees with branches and full, clumpy crowns shaded dark
  underneath and lighter on top; palms with arched, feathered fronds; leafy bushes and planters.
  Distant trees and palms switch to lighter versions.
- Traffic lights with real signal phases. AI traffic follows the lanes, stops at red lights,
  pulls over for sirens and honks at you.
- Pedestrians walk the sidewalks (never through a wall, which a test checks) and use crosswalks when the walk signal is on. They also sit on
  benches, dodge cars, flinch at your horn, flee from danger and get knocked over.

**Main character (v1.7)**
- Since v1.7 the hero is a real skinned glTF character (`public/assets/hero.glb`, loaded with
  `GLTFLoader`): one continuous human mesh from the CC0 MakeHuman base, morphed to the
  reference (about 30, athletic, V-shaped, olive-tanned, 7.7 heads tall), with separate
  fingers, eyes and lids. It has PBR skin (albedo, glTF normal map, roughness/AO with pores,
  body hair and veins), messy swept hair made of alpha-tested hair cards over a short-hair
  shell, a full beard of fur shells plus short strand cards, brows and lashes hair by hair,
  and deep-set brown eyes. Jeans (seams, stitching, denim twill), belt and buckle, round-toed
  leather boots and every shop outfit are built as shells of the body itself
  (`src/entities/HeroClothes.js`), so they bend with it and never clip. Three levels of detail
  (about 51k / 23k / 14k triangles; low quality uses the middle one). The game's own procedural
  animator drives his 36 bones (gait blending, foot IK, aiming, steering), so every animation
  and the seat fitting carry over. `docs/HERO_PIPELINE.md` explains how the model is made,
  its limits, and how an artist can sculpt it further in Blender without code changes.

**Main character (v1.4) and clothes (v1.5)**
- The hero is modelled on the reference picture: tall and muscular, shirtless, with messy dark
  hair, a full beard, light grey-green eyes, dark-blue jeans, a leather belt with a steel buckle
  and boots. Since v1.6.2 his body is sculpted, not only painted: pecs, an eight-pack, V-lines,
  obliques and serratus in front, traps sloping into round deltoids, shoulder blades and lats
  behind, and thick arms (biceps, triceps, forearms) on their own painted skin with veins and
  arm hair. His chest hair, brows (hair by hair) and muscle shading are painted into a large
  texture, his thick swept-back hair is a volume covered in locks, hair and beard are matte, and
  a warm rim light picks him out at night. The picture itself appears on the start screen and as the HUD portrait.
- **Coast Threads** (پوشاک ساحل), the clothing shop (the T-shirt on the
  map): press the hand button at the door to open the fitting room. The camera circles the hero
  while you try things on. There are 7 slots (top, jacket, trousers, shoes, hat, glasses,
  extras) and 37 items (30 to buy), from tees, polos, a Hawaiian shirt, a flannel, a hoodie and a suit
  to leather, suede, denim and bomber jackets, cargo shorts, oxfords, caps, a fedora,
  sunglasses, a watch and a chain. Buy once, then wear or swap for free. The wardrobe and outfit
  are saved with the game.
- **Coast Motors** (نمایشگاه ساحل, v1.6), the car showroom beside the car park
  (the square car symbol on the map): press the hand button by the kiosk. The car stands on a neon
  turntable; ◀ ▶ step through 12 cars, dragging turns the car (it also turns slowly by itself),
  bars compare top speed, acceleration, handling and brakes, and the swatches repaint it. Buy
  with your money; cars you own stay yours (with their colour, saved with the game) and *Drive
  it* takes one out at any time. Repainting an owned car is free.

**Weather and look (v1.4, v1.5, v1.5.1)**
- Rain only falls now and then (v1.5): mostly dry skies, with a shower of a minute or two every
  few minutes, a little likelier at night, and then several minutes of clear sky while the
  streets dry. Settings → *Weather* switches between *Changing* (the default), *Always clear*
  and *Rainy*.
- In a shower, rain streaks fall around the camera, drops splash on the street, and the ground
  darkens, turns glossy and grows puddles with ripples.
- Heavy showers bring lightning (v1.5.1): the sky and the streets flash, and thunder follows a
  few seconds later, a sharp crack when it is close and a long rumble when it is far away.
- Fast cars throw up a fine spray from their rear tyres on wet roads (v1.5.1).
- Street lamps, neon signs and car lights are mirrored on the wet asphalt as long streaks.
- Rain clouds hide the sun, moon and stars; at night they glow with the city's warm light.
- Car paint is metallic under a clear coat, rims are polished metal; at night the reflections
  pick up the city lights.
- **Car glass and cabins (v1.5)**: windows on nearby cars are clear, reflective glass. You can
  see the cabin through them: dashboard, steering wheel, seats with head restraints, rear bench,
  mirror, and the driver (or you) at the wheel.
- **Wet cars (v1.5)**: in the rain, drops bead on glass and run down the windows, and the paint
  turns darker and glossier with beads on the clear coat; they dry off slowly after the shower.

**Characters**
- Detailed low-poly people with layered clothing (jackets, shirts, shorts or trousers, shoes,
  hats, glasses and bags) and hair styles.
- Faces are painted into a procedural face atlas: 8 skin tones × 8 face types (young, middle-aged
  and older men; women with and without make-up), with real eye shapes, irises, lids, brows,
  nose shading, lips, age lines, freckles and moles. Each person also gets their own head shape,
  nose, brows, ears, beard or stubble.
- Up close, hands have a shaped palm, four jointed fingers and a thumb in a relaxed curl
  (v1.4.1); further away they are simple blocks.
- Bodies differ too: height (about 1.55–1.95 m), build, weight from slim to heavy (belly, hips,
  thicker arms and legs) and shoulder width, with the skeleton fitted to each body.
- 10 pedestrian types, each with its own clothes, walking pace and temper: casual, business,
  tourist, jogger, beachgoer, worker, elderly, street, skater and medic. They chat, gesture, wait
  with crossed arms, flee or fight back.
- The player: third-person character with walk, run, sprint and jump animations, plus animated getting in and
  out of cars, including carjacking.
- **Skeleton and motion (v1.6)**: everyone shares a 36-bone rig: pelvis, a three-part spine,
  chest, neck and head; collarbones, upper arms, forearms, hands, and since v1.25 an index finger, the
  other fingers and a thumb with two joints each;
  thighs, shins, feet and toes. Joints sit on the real pivots, the skin blends smoothly across
  elbows, knees, wrists, ankles, shoulders and the waist, knees only bend backwards and elbows
  only forwards. Walking, running and sprinting blend with speed; the stride follows speed so
  the feet do not slide. Each step rolls from heel to toe, the pelvis bobs twice per stride and
  turns against the shoulders, the arms swing against the legs with bent elbows, and the head
  stays steady. Two-bone leg IK keeps the feet on the ground, including with one foot on a
  curb. The body leans into acceleration and turns; idle has breathing and a slow weight shift;
  a jump crouches first, tucks at the top and bends the knees on landing; punches drive from the
  hips and shoulders. Distant pedestrians use a lighter version of the rig.
- Physical collision against buildings, props and vehicles.
- Health. Death sends you to the hospital, an arrest to the police station; each charges a fee.

**Vehicles**
- 20 cars and 5 motorcycles, each with its own acceleration, top speed, mass, grip, handling,
  gearbox and engine sound. Since v2.8 every car is modelled on a real one, with its true length,
  width and height, and goes by its real name:
  - Iranian streets: Paykan (the starter car), Peugeot 405 GLX, Samand Soren, Pride 131, Pride
    hatchback, Peugeot 206 and 207, the blue Nissan pickup, Renault 5, Nissan Patrol, the orange
    Paykan taxi, the yellow Samand taxi and the Samand patrol car, Peugeot Pars and Dena Plus;
  - from further away: Hyundai Coupe, Ford Mustang 1969, Porsche 911 Carrera, Toyota Hilux and
    Mercedes Sprinter;
  - motorcycles: a Honda CG 125, a CH 80 scooter, an XR 250 Tornado, a Yamaha R6 and the police bike. They lean into
    corners, lift the front wheel (gas + the handbrake button) and throw the rider in a hard crash;
  - each has its own mesh in three levels of detail (`assets/cars/*.glb`, sources and sizes in
    [VEHICLE_PROGRESS.md](VEHICLE_PROGRESS.md)), with the bodies built in code behind them: plain lettering on the
    boot, no makers' logos. This is a fan-made game; the names belong to their makers.
- Rounded, smooth-shaded bodies: tucked sills, shoulder lines, wheel arches cut into the body,
  window glass with pillars and seals, lamps, grilles, number plates, door seams, handles, mirrors
  and wipers on the surface, plus per-model details (spoiler, hood scoop and stripes, roof rails
  and spare wheel, pickup bed, taxi sign and checkers, police push bar and light bar). Detailed
  wheels with tyres, dished rims and spokes on nearby cars.
- Arcade physics with weight transfer, handbrake drifts, tyre smoke and skid marks.
- **Gearbox (v1.6)**: an automatic with 4–6 forward gears plus reverse. Low gears are short and
  high gears long; the engine follows a torque curve that peaks in the middle of the rev range,
  the drive is cut for a moment on each upshift, light throttle changes up early, full throttle
  holds to the redline and a stab of throttle kicks down. The tachometer and engine sound show
  the real revs.
- Headlights (real spotlights on Medium and High), tail lights, brake lights, light pools on
  the road at night, and flashing police light bars.
- Damage: smoke, then fire, then an explosion. Fuel runs down while you drive.
- Low, close chase camera that follows the car's velocity (so drifts are framed well) and
  widens its field of view with speed; the camera button switches to a higher, further view.
- **Driver's seat view (v1.5.1)**: press the camera button a second time in a car to sit
  behind the wheel. The steering wheel turns with your input and the driver's hands stay on it;
  the view leans a little into turns and widens with speed. Drag to look around; the view
  settles back to the road when you let go. Press the button again to return to the chase view.
- Round tachometer (scaled to each engine's redline, with a red zone and needle), digital
  km/h, gear indicator and a small fuel gauge.
- **Driving assist** (on by default; can be turned off in Settings): stability control that
  catches slides, yaw limited to what the tyres can hold, and arrow steering that gives a little
  less lock and ramps in more smoothly at speed. Tyres scrub speed in corners. It switches off
  while the handbrake is held, so drifts still work.
- **Holding a drift (v1.6.1)**: flick the handbrake at speed, then stay on the gas and steer into
  the turn: the rear stays loose and the slide holds for as long as you keep the throttle open.
  Lift off or counter-steer and the car straightens up within about a second. Arrow steering
  turns in faster while sliding, and catches the car faster still when you steer back.

**Weapons and fighting**
- Fists, baseball bat and six made-up guns (v1.24): the Negin pistol, Sohreh revolver, Zanbur SMG,
  Gorz shotgun, Kavir rifle and Ofogh sniper rifle. Every number (damage, shots a second, magazine,
  range, spread, reload, recoil, length, prices) is in `config/weapons.js`. Old saves keep their
  guns; what was the M4 is now the Kavir rifle.
- **Gun models (v1.24)**: `combat/guns/` builds each gun at its real size (20 cm for the pistol, 115 cm
  for the sniper rifle) with rounded edges that catch the light. `GunKit.js` is the modelling kit and the
  one material (metal, brushed steel, grained polymer, chequered grips, wood; edges worn to bare metal),
  `models.js` the seven weapons with their hand, muzzle, ejection, magazine, stock and sight points, and
  `GunMotion.js` the works: slide, bolt, pump, trigger, hammer, and the revolver's cylinder that turns with
  every shot and swings out to be loaded. The player holds the full model, everybody else a plain one.
- **Shooting range (v1.24)**, in the hidden test menu (`systems/ShootingRange.js`): every gun with endless
  ammunition, dummies at 5, 15, 30 and 60 m that get up again, damage numbers, the hit boxes, low and tall
  covers, and a close look at every gun (turn it, fire it, open it). The city sleeps meanwhile, nothing is
  saved, and leaving puts everything back as it was.
- **Holding a gun (v1.25)**: `entities/GunHold.js`. The gun gets its place first (in the shoulder,
  lowered, across the chest on the run, in front of the chest while loading, folded up at a wall, hanging in
  the right hand) and then both arms are solved so that the hands lie on it exactly as fitted in
  `combat/guns/grips.js`, on every body size. The index finger lies along the frame and goes to the trigger
  only to fire. The upper body turns to the target before the feet do; the stance has the left foot
  forward and the head down to the stock. The kick runs from the hand to the shoulder and the chest, for
  every gun in its own way (`FEEL` in `config/weapons.js`).
- **Loading (v1.25)**: the left hand pulls the magazine, drops it, brings a new one from the belt, seats it
  and works the charging handle, slide or (right hand) the sniper's bolt; the revolver swings open, drops its
  cases and takes a speed loader; the shotgun takes one shell after the other and can be fired in between.
- **Shots and damage (v1.26)**: `combat/Hitboxes.js` gives everybody 18 capsules fixed to the bones (head,
  chest, belly, arms, legs), and bullets hit nothing else. The middle of the picture finds the point aimed
  at, then the bullet flies there from the muzzle, so walls and covers in between stop it
  (`PhysicsWorld.bulletCast`, which also knows the tops of low walls). Chest 1, belly 0.85, leg 0.6, arm
  0.55; full up to the effective range, half at twice that. The player's bullet to a head kills at any
  distance (people the story needs give up instead); one to the player's head hurts badly but never takes
  more than 55. A hit leg limps, a hit arm spoils the aim for a while. All numbers: `config/weapons.js`.
- **Falls (v1.26)**: `entities/Falls.js` makes up each fall from where the bullet hit and came from: back,
  crumpling, onto the knees, doubled up, spun round or forwards, never twice the same.
- **Crouching and cover (v1.27)**: `entities/TakeCover.js` puts the player behind a wall, car or crate:
  hidden, leaning round an end, up over the top (on the toes for a tall car) or firing blindly; the stick
  moves along it, pulled back it leaves, the button again runs to the next one. `combat/Cover.js` finds the
  places and keeps each for one person; `ai/Gunner.js` makes police and crooks use the same ones, look out
  to shoot and stay down to load. `CROUCH`, `COVER` and `NPC_COVER` in `config/weapons.js`.
- **Cars and bullets (v1.27)**: `vehicles/Shell.js` reads the shape of a car from its model: the bodywork
  stops bullets, the windows break one by one and let them through. A repair puts the glass back.
- **Touch and feedback (v1.28)**: sliding on the fire button looks round and raises the gun
  (`TouchControls.bindButton`, `aimDrag`). The aim assist (`CombatSystem.assist`, setting *Aim assist*)
  turns the camera softly towards the chest of whoever is near the sights; the thumb always wins, and it
  never moves sights that are on a head. The gap in the sights is the real cone of the gun in pixels.
  A hit, a kill and a head shot have their own mark and tick (`setMark`). Large buttons keep clear of
  each other and of the top bar (`TouchControls.fit`). Numbers: `ASSIST`, `SIGHTS` in `config/weapons.js`.
- **Gun sounds (v1.28)**: `SOUND` in `config/weapons.js` holds a recipe for each gun. With distance the shot
  comes later (speed of sound) and fades from its sharp near version into a dull far one with more echo.
- **What bullets do (v1.29)**: `combat/Impacts.js` finds the exact spot on what was hit (car bodies and street
  props triangle by triangle, walls from `world/Facades.js`, the ground by its height) and what it is
  made of; `IMPACT`, `MARKS`, `FLASH` and `TRACER` in `config/weapons.js` say what that looks like.
  Marks ride along on cars and go when the car is mended. The light of shots and explosions
  (`fx/FlashLight.js`) is two extra lights worked into the shaders, so it costs no recompiling.
- **Inside the cars (v1.30)**: `vehicles/Cabin.js` cuts the finished bodywork open under the windows and
  behind the driver's door, builds a room into it and furnishes it (`TRIMS` holds the colours and style of
  each model). The furniture is one extra mesh that is only drawn close up. `vehicles/CabinLive.js` moves
  the needles and the gear stick of the player's car; `entities/WheelHold.js` closes the hands round the
  rim and takes the right one to the stick when a gear is changed.
- **The hero's face and muscles (v1.33)**: `tools/hero/sculpt.py` models the muscles into the mesh,
  `tools/hero/expr.py` bakes seven expressions as a small table into `hero.glb`; `entities/HeroFace.js` mixes them
  in the vertex shader (one texture, no morph targets) and decides what the face does. Idle fidgets: `FIDGETS` in
  `entities/Motion.js`.
- **The light of the night (v1.32)**: `fx/LightField.js` draws every lamp, sign, shop window, headlight, siren
  and fire near the player from above into one small picture (80 to 144 points wide, one draw call); every lit
  material looks into it once, a step in the direction it faces. `game/NightLights.js` says what shines.
  Further off the flat pools under the lamps take over. The same file gives the distant haze the colour of the
  low sun; `PostFX.js` adds its rays (medium and high quality). Numbers: `LIGHTS` and `LOOK`.
- **Recorded sounds (v1.32)**: `tools/sounds/pack.py` cuts and mixes 40 takes from a CC0 collection into one
  file; `audio/Samples.js` unpacks it. A click in front tells where the takes start, whatever silence the
  decoder adds. A name without a recording falls back to its recipe in `Audio.js`.
- **Levels and chapters (v1.31)**: `JOBS` in `config/tuning.js` holds the pay and the difficulty of the five
  levels of every free job; `missions/data/levels.js` the routes of taxi, courier and pickup (`atLevel` turns
  one into ordinary mission data). The story is a chain through `after:` in its data files; a chapter is on
  the map only once the one before is won. Old saves: a job once done counts as level 1.
- **The wild forest (v1.31)**: `world/Wilds.js` lays 15 dirt tracks and joins them and the road to one net for
  the GPS; `world/ForestPlaces.js` builds the lonely places, signposts and night fires; `entities/BeastModel.js`
  the seven animals, `ai/Beasts.js` what they do (numbers: `BEASTS` in `config/tuning.js`).
- **Leaves and lawns (v1.30)**: `addLeaves` in `world/Materials.js` covers whatever is green in a tree in
  leaves and frays the edge of its crown (medium and high quality); lawns are part of `ground.glsl.js`.
- **Surfaces (v1.29)**: asphalt with stones, stains, tarred cracks and patches (`world/ground.glsl.js`);
  skin, hair and cloth told apart on every pedestrian; metallic paint and road dust on cars; houses in
  the HDR reflections by day, city lights by night; soft shadows that fade out at the edge of their area.
- **Worn guns (v1.25)**: the guns you own hang on the belt and across the back (two of each, those used last
  first), one draw call each, and are drawn from there and put back. Officers wear their pistol on the hip.
- **Brass and reload sounds (v1.5.1)**: every shot throws a brass case out to the right of the
  gun (a red hull from the shotgun as it is pumped, a long case from the sniper as the bolt is
  worked). Cases bounce, tumble and roll on the ground with a small metallic tink, then fade
  out. Empty magazines fall from the gun and lie on the ground. Reload sounds follow the
  animation: magazine out, magazine in, then the slide, charging handle or bolt; the shotgun
  clicks in each shell and is pumped at the end.
- Melee punches and swings with knockback. Guns fire visible tracers with muzzle flashes and
  recoil, and can hit people, cars and walls. Headshots while aiming.
- Buy weapons and ammo at **Neon Arms**. Weapons also lie around the city and respawn later.
- Two **gangs** hang out on their turf. Attack one member, or aim a gun at them, and the whole gang
  fights back. Some pedestrians fight back too.

**Police (1–6 stars)**
- Crimes raise the wanted level:
  - carjacking;
  - hitting, shooting or killing pedestrians;
  - ramming, stealing or destroying police cars;
  - attacking officers;
  - explosions.
- Police patrol the city by car and on foot, and join a chase only when they can see you.
- What each star level brings:
  - 1★ and up: patrol cars pursue you, and officers on foot chase you and arrest you if you stop;
  - 2★: they ram your car;
  - 3★: officers draw their guns (already at 2★ if you are armed or driving), tasers and
    roadblocks;
  - 4★: some officers carry SMGs, and a helicopter comes (with a searchlight at night);
  - 5★: some officers carry rifles;
  - 6★: a marksman shoots from the helicopter.
- The **helicopter** can be shot down (any gun; aim locks on to it). It trails smoke, burns,
  spins out of control and crashes; that pays a reward, and no other comes for a while. Or lose
  it: it cannot see through houses, under a roof (petrol station, Azadi, forest shelters) or under
  the trees of the forest, and a fast car outruns it. By night it only finds you with its
  searchlight. All its numbers are in `HELI` in `src/config/tuning.js`.
- A **bulletproof vest** (gun shop, or lying at three places in the city) stops most of every
  bullet until it is worn out. It shows on the hero, has a blue bar under the health, and is
  saved with the game (`VEST` in `src/config/tuning.js`).
- To lose them, break line of sight until the stars stop flashing. A respray at Coast Customs
  also clears the stars, if no cop sees you go in. Escaping pays a bonus.

**City chaos** (Settings → City chaos: low / medium / high)
- Things happen without you, at most two at a time and only near you:
  - a police chase after a getaway car or motorcycle (police cars and motorcycles, sirens on);
  - a shop robbery: masked robbers, the alarm, a getaway vehicle at the kerb, a shoot-out;
  - a street fight, until the police break it up;
  - drivers who get out and argue, or fight, after a crash (also with you, if you hit them).
- Officers chase, take cover, handcuff whoever gives up and lead them to the car. Crooks flee,
  shoot from behind cars, give up when their nerve goes, or get away.
- Passers-by run; drivers brake, wait, and turn round.
- Take a side: stop the crooks and the police pay you, or hold up the police and the crooks pay
  more, but you become wanted. Numbers are in `CHAOS` in `config/tuning.js`.

**Economy and missions**
- Money from missions, 12 hidden cash stashes, drift combos (score × multiplier) and escape bonuses.
- Spend it on fuel, repair and respray, snacks and healing.
- 4 missions with briefings, timers, a GPS route, checkpoints, five levels each and saved records:
  1. **Neon Sprint**: a city race against 3 AI drivers. The prize depends on your finishing place.
  2. **City Courier**: deliver parcels to 3 drop-offs against the clock. Crashing damages
     the cargo and lowers the pay.
  3. **Sunset Rush**: a timed drive through the old centre for a gold, silver or bronze medal.
  4. **Hot Pursuit**: start with 3 stars and shake the police off.
- Story missions (v1.18). People of the town offer them beside their marker. The first three are jobs with
  five levels, the others the chapters of one story, each opening the next: someone called Shapour is squeezing the shopkeepers. Each has save points, starts again at
  once after losing (from the last save point or from the start) and gives 1 to 3 stars:
  1. **مسافرکشی** (taxi): three passengers. Hits, hard braking, pavements, police and lateness eat
     the tip.
  2. **پیک موتوری** (courier): four hot orders in any order; each dish cools at its own speed.
  3. **بار وانت آبی** (blue pickup): twelve crates of pottery; every hit breaks some of them.
  4. **ماشین عروس** (v1.19, wedding convoy): ride with four cars to the hall. Others push in between
     them: stay beside those, honk or nudge until they leave.
  5. **کیف‌قاپ** (bag snatcher): after a thief on a motorcycle, through streets and alleys. He tires while
     you are close; then pick up the bag and take it back.
  6. **ماشین دزدی** (stolen car): three witnesses tell the model, the colour and the place. Try the key
     on the right car on the top deck of the car park, then bring it home with two cars after you.
  7. **کورس شبانه** (night race): only at night, against a clean, a dirty and a wild driver. The police
     arrive half-way.
  8. **سایه‌به‌سایه** (v1.20, the shadow): follow Shapour's bookkeeper unseen, first by car (he looks in
     his mirror; other cars hide you), then on foot, and listen to what he says.
  9. **دفاع از مغازه** (shop defence): fetch boards, then beat back three waves of thugs who arrive by
     car. Whoever smashes the shop turns on you once you hit them.
  10. **شب آزادی** (Azadi night): opens after 6 missions. Chase Shapour to the square, fight his people
     and him under the tower, and get away with the evidence.
  11. **شکایت محل** (The complaint, v1.23): opens after Azadi night. Shapour is free because nobody dares
      to sue him. Collect six signatures in any order before the neighbourhood loses heart, drive his men
      off, and take the papers to the magistrate, where everybody has come.
  12. **حکم جلب** (The warrant, v1.23): opens after the complaint. Lead the police to his warehouse, fight
      beside the officers, wear his car down on the way to a road block, catch him on foot and walk him in
      handcuffs past the neighbours.
- The central car park is a real one (v1.19, `world/ParkingLayout.js`): two decks joined by ramps.
- Hidden test menu: tap the title of the pause menu (or the version on the start screen) five times
  within three seconds. It starts any mission at any stage, or ends it as won or lost, and opens the shooting range.
- **Auto-save** to localStorage every 20 s, after every reward or purchase, and on pause.
  Continue or reset from the menus.

**UI and audio**
- Mobile HUD:
  - live rotating minimap with symbols and the GPS route;
  - health, fuel and car-damage bars;
  - money, wanted stars and a speedometer;
  - mission objective and timer;
  - toasts and a district name.
- Touch controls you can resize and make more or less transparent. They switch between the
  on-foot and driving layouts, and supports multi-touch.
- Menus: start, pause (with stats), settings, mission list and a full-screen map.
- Map symbols (v1.16, `src/ui/Symbols.js`): every place and mission has its own picture, colour and
  plate (missions round, shops square, services six-sided). A mission's symbol shows its state:
  locked (grey with a lock), ready, active (blinking) or done (tick). Tap a symbol on the big map
  for a card with its name, one line about it, the distance, the reward or price and a *Navigate*
  button. The map has a filter (missions, shops, services) and a legend, and symbols that would
  cover each other are moved apart with a line to their true place.
- Minds (v1.17, `src/ai/Mind.js`, `PedMind.js`, `Tactics.js`; numbers in `AI` in `config/tuning.js`):
  everybody has eyes (angle and distance, no looking through walls), ears (horns, crashes, fights,
  shots), a short memory and a temper — timid, curious, hot or brave — so the same crash makes one run,
  one film it, one shout and one help. People follow the hours of the day: shopping, the bakery
  queue, benches, a chat, hailing a taxi that really stops for them. An unseen crime reaches the police
  when a witness gets to finish the phone call.
- Drivers have tempers too: they overtake, go round broken-down cars, brake hard for whoever jumps out,
  stop after a crash and turn back from blocked streets and shots.
- Police work as a group: one car follows, one cuts off the junction ahead, officers come from
  several sides; out of sight they reckon where you went, then comb the streets one each.
- Gangs and crooks take cover, come round the side, call for help and run when badly hurt. Only a
  few attack at the same time; the others wait for their turn.
- Short Persian lines over people's heads (`src/ai/Talk.js`); all of them are in
  `src/config/dialogue.js`, sorted by situation, ready to be changed.
- Home (v1.16, open inside since v2.1): the green door near Enghelab Square. Behind it are the hall, the stairs
  and the flat on the first floor, with the street outside its windows. Sleep in the bed to save, get your
  health back and let eight hours pass; change at the wardrobe, sit on the sofa, watch television, have tea.
  The plan is data (`src/home/plan.js`); while somebody is inside, its walls, steps and furniture replace the
  solid block of flats (`src/systems/HomeSystem.js`).
- Fullscreen in landscape (with an orientation lock where the browser allows it). On a portrait
  screen the whole game is turned to landscape by `ui/Viewport.js`, which also maps touches,
  sliders and scrolling to the turned layout. Respects iPhone safe areas.
- Persian (default) and English menus with right-to-left layout. Every place, street, shop, car and
  station name lives in `src/config/names.js` and is Persian in both.
- Street life (`src/ai/StreetScenes.js`): bakery queues, street vendors, tea-house regulars. Shop
  fronts, water channels, plane trees, roof coolers, direction signs: `src/world/StreetLife.js`,
  `src/world/Signs.js`. Number plates: `src/vehicles/Plates.js`.
- Procedural WebAudio:
  - engine sound that follows RPM, throttle and gears;
  - tyre squeal, crashes, horn, sirens and a helicopter;
  - footsteps, city ambience with distant traffic and waves (its own volume in the settings, v1.23);
  - no live noise generators (v1.23): surf, rain, rotor and tyre squeal are seamless loops made at the start
    (`audio/Loops.js`), and the buffer grows by itself when the phone cannot keep up.
- 4 original procedural radio stations: Radio Nava and Radio Shesh-o-Hasht play Iranian music in the
  modes of Persian music (quarter tones, santur, tar, ney, violin, tombak, daf), the other two synths.

## Graphics presets and performance

| | Low | Medium | High |
|---|---|---|---|
| Max pixel ratio × render scale | 1 × 0.85 | 1.5 × 1 | 1.5 × 1 |
| Shadows (sun only, around the player) | off | 1024² | 2048² soft (1024² on phones) |
| Draw distance | 170 m | 250 m | 340 m |
| Traffic / pedestrians / police units | 8 / 10 / 3 | 14 / 18 / 5 | 20 / 26 / 6 |
| Car headlight spots, reflections, clouds | off | on | on |
| Post-processing (HDR, bloom, grade), MSAA | off | on, 2× | on, 4× |
| Bullet marks (at most) | 40 | 96 | 160 |
| Rain drops / wet streets and reflections | 700 / off | 1600 / on | 2800 / on |
| Car glass | tinted, no drops | clear, reflective, raindrops | clear, reflective, raindrops |

- **Auto** (the default) picks a preset from the device: High on desktop; on phones from the graphics
  chip, memory and CPU cores (`pickLevel` in `core/Settings.js`). If the phone keeps 57 FPS or more
  with everything on for four minutes, the next start is one level higher; if it only runs with its
  effects taken away, one lower. A level chosen by hand is left alone.
- **Hold 50 FPS** is on by default. While the frame rate stays under 50 FPS it lowers the
  render resolution to 80%, then takes quality steps one at a time (multisampling and hero detail,
  shadows, post effects, view distance and traffic), and only then goes down to 60% resolution.
  With time to spare (57 FPS or more) it goes back up the same way. Choosing a preset in Settings starts again from the
  full preset. Settings → *Show FPS* puts a frame counter on screen.

Optimizations:
- Static city geometry merged per 100 m chunk and per material.
- `InstancedMesh` for street props (lamps, palms, benches, hydrants and so on) and traffic lights,
  with near and far LOD versions.
- Distance-based level of detail (LOD) for cars, characters and props.
- Throttled animation and AI updates for distant pedestrians.
- Particles, casings, tracers, muzzle flashes and bullet marks come from pools of a fixed size.
- Pooled pedestrians; traffic cars are recycled when they get far away.
- Cars that are not moving sleep in the physics.
- A spatial-hash grid for collisions, and fixed-step physics.
- Pedestrians come from a fixed cast modelled while the game loads, so none is built during play.
- The hero's shadow is cast by a coarse body, and he uses a lighter model behind car glass.
- The city's geometry is streamed (`world/ChunkStream.js`): builder functions run once at start-up
  for their data only (colliders, props, lights) and again, with the same random numbers, to make
  the meshes of a 120 m chunk when the camera comes near, a few milliseconds per frame.
- The sea is cut into tiles: only the water in view is drawn, in a coarser version from inland.
- Draw calls stay around 90–200 depending on the preset and scene.
- The JS bundle is about 300 KB gzipped, Three.js included.

## Project structure

```
src/
  main.js              boot: settings, i18n, Game, service worker
  core/                EventBus, Settings (presets), SaveSystem, storage, i18n, math
  game/                Engine (renderer + adaptive res), World (sky/sun/time), Game (orchestrator)
  world/               tehranMap (baked by scripts/map), CityLayout, TownPlan (houses, kerbs, street furniture),
                       RoadNetwork, SquareLayout, CityBuilder, Houses, Quarters, Streets, Sites, Landmarks,
                       SkyMarks, Airport, Azadi, Lake, Outskirts, Forest, ChunkStream, TrafficLights,
                       Props, Materials, Textures, MeshBuilder, Sky
  physics/             Collision (OBB/circle), PhysicsWorld (grid, raycast, character/vehicle)
  entities/            Character, CharacterModel, CharacterAnimator, Player, Helicopter
  vehicles/            VehicleCatalog (specs), VehicleModels, Vehicle (physics), VehicleManager
  ai/                  Mind, PedMind, Tactics, Talk (what people notice, decide and say),
                       Driver (path following), TrafficSystem, PedGraph, PedSystem, PoliceSystem,
                       ChaosSystem (chases, robberies, fights)
  combat/              Weapons (table and models), CombatSystem (fighting, shooting, gun shop)
  missions/            Mission (base), MissionSystem, Race/Delivery/Timed/Heat, Markers,
                       StoryMission (plays a data file), steps (what a stage can be), Actor (people
                       with a part), props (food box, crates), stops (kerbs);
                       courses (ways of the race and the timed drive); data/: one file for each story
                       mission, places (of the other free jobs), levels, people (looks), remarks
  systems/             VehicleEffects (lights, damage FX), EconomySystem, HomeSystem
  home/                the inside of the player's home: plan (data), Interior (meshes, light), paint (textures)
  fx/                  Particles, SkidMarks
  audio/               Audio (WebAudio engine & SFX), Radio (procedural music)
  camera/              CameraRig
  input/               Input (keyboard + virtual axes)
  ui/                  HUD, Minimap, Symbols, MapPlaces, TouchControls, Menus, Viewport (landscape turn), icons, styles.css
  assets/fonts/        Russo One, Vazirmatn (woff2, OFL)
public/                index.html, manifest, service worker template, icons, assets/hero.glb
tools/voice/           records the Persian voices (voices.mp3 + voices.json) from the lines in the game
tools/sounds/          cuts the recorded sound effects (sounds.mp3 + sounds.json) from their CC0 sources
tools/people/          Python pipeline that builds people.bin (twelve bodies, faces, clothes, hair, hats)
tools/hero/            Python pipeline that builds hero.glb (body, rig, textures, hair cards),
                       preview.mjs for quick renders of the hero
docs/                  HERO_PIPELINE.md (the hero model, its limits, the Blender workflow)
scripts/               build.mjs, dev.mjs, icons.mjs; map/: the plan of Tehran and what turns it into data
tests/                 unit tests (node --test)
e2e/                   smoke.mjs: plays the built game in headless Chromium with touch input
licenses/              third-party licence texts
```

## Architecture

- **`Game`** owns the engine, world, player, vehicles, camera, HUD and menus, plus a list of
  **systems**. A system is any object that implements some of these methods:
  - `update(dt)`, `lateUpdate(dt)`, `reset()`;
  - `serialize()` and `load(data)` for saving;
  - `blips(list)` for the minimap;
  - `context()` for the action button (`{ label, prompt, run }`);
  - `onRespawn(kind)`.

  Traffic, pedestrians, police, missions, the economy and vehicle effects are all systems. The
  game loop and the save file know nothing about them in particular.
- **`EventBus`** decouples gameplay. Events include `crime`, `impact`, `character-hit`,
  `carjack`, `vehicle-enter`, `explosion`, `wanted`, `money`, `mission-pass`, `settings` and
  `saved`. For example, the police listen for `crime`, pedestrians listen for `explosion`, and
  missions listen for `impact`.
- **Data-driven content**:
  - `CityLayout` describes blocks, roads, districts, services and mission starts as plain data;
  - `VehicleCatalog` holds the car specs;
  - `Settings.QUALITY` holds the presets;
  - `PedGraph` builds the walkway graph from the layout.

  All of these are pure modules, covered by unit tests.
- **Physics** is a custom, lightweight 2.5D solver, chosen to suit mobile devices:
  - oriented boxes and circles on a spatial grid;
  - arcade tyre model with a fixed 60 Hz step and sleeping bodies;
  - height only where it matters: jumping, the lake shore, the car park's ramps and the forest hills.

  A full 3D physics engine would cost too much CPU on phones for a city of this size.
- **Strings** live in `core/i18n.js`. Feature modules add their own with `addStrings('en'|'fa', {...})`.

## Extending the game

- **New car**: add a spec to `vehicles/VehicleCatalog.js` (physics numbers, colours, model
  options). `VehicleModels` builds its mesh from the spec.
- **New story mission**: write a data file in `missions/data/` (start, stages, ways to lose, pay,
  stars, dialogue) like `taxi.js`, and add it to `data/index.js`. Its symbol comes from
  `ui/Symbols.js` under the same id, names from `config/names.js`, looks of people from
  `data/people.js`. A stage is one of the steps in `missions/steps.js`: board, drive, pickup, drop,
  visit, load, unload, or in `missions/action.js`: convoy, chase, grab, meet, search, escape, race;
  in `missions/stealth.js`: follow, shadow, listen; in `missions/fights.js`: defend, pursuit, arena,
  flee; in `missions/law.js`: sign, carry, crowd, column, raid, hunt, nab, lead (`LAW` in `config/tuning.js`;
  officers and suspect: `missions/Officer.js`), whose people are `missions/Foe.js` (numbers: `FOES` in `config/tuning.js`)
  (their other cars are driven by `missions/Pilot.js` along a `missions/Track.js`). Raise `rev` when the stages change, so that old save points are dropped.
- **New mission with its own code**:
  1. Subclass `missions/Mission.js`. It gives you `spawnCar`, `target`, `pass`, `fail`, timers
     and cleanup.
  2. Register it in `MISSIONS` in `MissionSystem.js`.
  3. Add a start point to `MISSION_STARTS` in `CityLayout.js`.
- **New system**: create a class with `update(dt)`, plus any of the hooks listed under
  [Architecture](#architecture), and push it into `game.systems`.
- **Balance**: driving, prices, upgrades and police numbers are in `config/tuning.js`.
- **New crime**: add a row to `POLICE.crimes` in `config/tuning.js` and emit `crime` with that type.
- **New weapon**: add its numbers to `config/weapons.js`, a name to `GUN_NAMES` in `config/names.js`, a row to
  `WEAPONS` in `combat/Weapons.js` and a model to `combat/guns/models.js`.

## Testing

Known bugs, their causes and status are listed in [BUGS.md](BUGS.md) (in Persian).

```bash
npm test           # unit tests: physics, gearbox, city layout, the Tehran map, road and walk graphs
npm run build && npm run e2e   # end-to-end smoke test in headless Chromium (Playwright)
PORTRAIT=1 npm run e2e         # the same test on a portrait screen (game turned to landscape)
```

The e2e smoke test loads the built game in a landscape phone viewport, then plays it with real
touch events. It currently covers 132 checks:

- **Screen**: the game is turned on a portrait screen and not turned in landscape.
- **On foot**: walking, camera drag, jumping.
- **Driving**: getting into a car, gas, arrow-button steering, handbrake drift, getting out.
- **Menus**: pause, graphics settings, map waypoint and GPS route.
- **Gameplay systems**:
  - pedestrians and traffic;
  - refuelling with the action button;
  - wanted stars and losing the police;
  - getting arrested and respawning;
  - starting a mission from its marker and winning the race;
  - the mission list, the hidden test menu, and each story mission: offered, started, lost and tried
    again from the save point, won with stars;
  - saving;
  - fighting: punching, shooting, buying an SMG at the gun shop and switching weapons;
  - aiming by sliding on the fire button, reloading, aim assist on and off, hit marks, the width of the sights;
  - the shooting range: six guns, dummies at four distances, nothing kept on leaving; old saves with an M4;
  - buying, upgrading and painting a car in the garage;
  - riding a motorcycle, a wheelie and a fall;
  - a robbery, a street fight and a police chase;
  - four tempers reacting to one crash, drivers going round a broken-down car;
  - what bullets hit (ground, cars, walls) and that all effects come from pools;
  - automatic quality.

The test fails on any console error and saves screenshots to `e2e/shots/`. It needs Playwright
with Chromium installed (`npm i -D playwright && npx playwright install chromium`).

## Licences

- Game code, 3D models, textures, sound effects and music are original work made for this game.
  Everything is generated procedurally at runtime, except the hero model, the voices and the recorded sounds.
- The Persian voices (`assets/voices.mp3`) were made by `tools/voice` with text-to-speech voices whose
  recordings are in the public domain (CC0): Ganji and Ganji-adabi (Piper) and Haaniye (Mimic 3).
- The sound effects in `assets/sounds.mp3` were cut by `tools/sounds` from
  [SFXMint CC0 Sound Effects](https://huggingface.co/datasets/flreey/sfxmint-cc0-sound-effects), **CC0 1.0**.
  They are AI-generated (Stability AI's Stable Audio 3).
- The hero model (`assets/hero.glb`) is derived from the [MakeHuman](http://www.makehumancommunity.org)
  base mesh, targets, skeleton and eye proxy, released under **CC0 1.0** (`licenses/MakeHuman-CC0.txt`).
- The people of the town (`assets/people.bin`) are made by `tools/people` from the same project's bodies, skins,
  clothes, hair and eyebrows (its `data` folder and the `makehuman-data` package 1.1.1), **CC0 1.0** as well.
- [three.js](https://threejs.org): MIT License, © 2010–2026 three.js authors.
- [Russo One](https://fonts.google.com/specimen/Russo+One) (© Jovanny Lemonad) and
  [Vazirmatn](https://github.com/rastikerdar/vazirmatn) (© The Vazirmatn Project Authors): SIL Open Font License 1.1.

The full texts are in `licenses/`. The build copies them to `dist/THIRD_PARTY_LICENSES.txt` and
embeds them in the standalone HTML.
