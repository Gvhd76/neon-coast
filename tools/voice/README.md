# صدای فارسی آدم‌ها

همهٔ جمله‌های `src/config/dialogue.js`، `src/missions/data/remarks.js` و فایل‌های ماموریت این‌جا ضبط می‌شوند.
خروجی: `public/assets/voices.mp3` و `voices.json` (جای هر جمله در فایل).

**اگر جمله‌ای را عوض یا اضافه کردی:** تلفظش را به `pronounce.txt` اضافه کن (الفبا در `say.py`) و دوباره بساز.
تا وقتی ساخته نشده، بازی همان جمله را فقط با نوشته نشان می‌دهد و تست `tests/voices.test.js` هشدار می‌دهد.

```bash
pip install piper-tts onnxruntime numpy sherpa-onnx      # و ffmpeg و node
python3 make.py takes MODELS OUT --asr ASR               # فقط جمله‌های تازه را می‌سازد
python3 make.py pack OUT ../../public/assets
```

- `MODELS`: پوشهٔ صداهای بازشده با نام‌های `ganji`، `ganji_adabi`، `haaniye`
  (`vits-piper-fa_IR-ganji-medium`، `vits-piper-fa_IR-ganji_adabi-medium` و `vits-mimic3-fa-haaniye_low` از بخش
  tts-models در نسخه‌های k2-fsa/sherpa-onnx). هر سه CC0 هستند.
- `ASR` (اختیاری): مدل‌های `sherpa-onnx-whisper-turbo` و `sherpa-onnx-omnilingual-asr-…-300M-ctc-int8` از بخش asr-models؛
  هر جمله چند بار گفته می‌شود و آن که بهتر فهمیده شود نگه داشته می‌شود.
- صدای هر شخصیت (`CAST`) و مردم خیابان (`STREET`) در `make.py` است: مدل، اندازهٔ حنجره، سرعت.
