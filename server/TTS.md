# Reva voice

Edge-TTS is the default provider. Arabic uses `ar-JO-SanaNeural` and English
uses `en-US-JennyNeural`. It needs internet and sends the spoken text to
Microsoft; it does not require an OpenAI key. Voice delivery follows the
selected voice. Arabic keeps Sana's native rate, pitch and volume (`+0%`,
`+0Hz`, `+0%`) to avoid affected delivery; English keeps its original settings.
Jordanian wording comes from the secretary's Arabic phrases and response prompt.
Edge-TTS does not use OpenAI's style instructions.

No Python? The server falls back to the `msedge-tts` Node package (a dev
dependency) and speaks with the same voices, so `npm install` and
`npm run tts:server` are enough. Python below is optional.

For clarity the Arabic voice speaks 6% slower and every clip is 8% louder, as 96 kbps
MP3. Override in `server/.env.local`: `EDGE_TTS_RATE_AR=-8%` (slower) and
`EDGE_TTS_VOLUME=+12%`. Restart `npm run tts:server` after changing them.

One-time Windows setup from the project directory:

```powershell
python -m venv server/.venv-tts
server/.venv-tts/Scripts/python.exe -m pip install -r server/requirements-tts.txt
```

Run `npm run tts:server` and `npm start` in separate terminals. Restart the
Angular dev server after proxy changes, then refresh the page.
Optional settings belong in the ignored `server/.env.local`; see `.env.example`.
The optional OpenAI provider is selected explicitly with `TTS_PROVIDER=openai`.
The local setup currently selects Edge-TTS in the ignored `.env.local`.
The optional OpenAI configuration uses `gpt-4o-mini-tts` and `coral`.
Its Arabic instructions request everyday Jordanian
conversation, connected phrasing, normal pace, and gentle expression.
API billing must have available credit; a key alone does not provide credit.
If the upstream service rejects a request, browser speech still takes over.
Upstream failures log only HTTP status and an allowlisted error code, never the key.

The current Speech API model is scheduled to shut down on January 6, 2027.
Before then, migrate this provider to the Realtime API workflow; the replacement
Realtime model cannot simply be substituted in `/v1/audio/speech`.
See https://developers.openai.com/api/docs/guides/text-to-speech.

The local HTTP interface is unchanged:

- `GET /api/tts`: JSON `{ "configured": true }` when the provider is installed/configured.
  This checks local setup, not live availability of Microsoft's service.
- `POST /api/tts`: JSON `{ "text": "مرحبا", "lang": "ar" }` returns `audio/mpeg`.
  Trimmed text must contain 1–700 UTF-16 code units. `lang: "en"` selects English;
  other values default to Arabic.
- Invalid text: 400 `INVALID_TEXT`; rejected Origin: 403 `FORBIDDEN`;
  body over 8192 bytes: 413 `TOO_LARGE`; over 60 requests/minute: 429 `RATE_LIMITED`;
  missing provider: 503 `NOT_CONFIGURED`; synthesis failure: 502 `TTS_FAILED`.
- Requests without Origin are accepted for local command-line clients. Browser
  POST requests must match `TTS_APP_ORIGIN` (default `http://localhost:4200`).
  The server binds to loopback only and retains up to 150 clips in memory.

If synthesis fails, the UI continues from the failed segment using browser speech.
If the browser itself has no Arabic voice, install one or restore the online service.

Run the live HTTP checks with:

```powershell
postman collection run postman/collections/tts
```
