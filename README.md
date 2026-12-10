# Formula Bench: deploy on Netlify

Static site + one Netlify Function + Supabase for login, private data and file uploads.

## What is in the folder
- `index.html` the app
- `formulas-extra.js` extra Physics, Maths, Calculus and engineering formulas (add your own here)
- `config.js` your Supabase URL and anon key
- `netlify/functions/ai.js` AI tutor and syllabus import (keeps your Anthropic key on the server)
- `supabase/schema.sql` database table, private upload bucket and security rules
- `netlify.toml` build settings and security headers

## 1. Supabase (login, data, uploads)
1. Create a free project at supabase.com.
2. SQL Editor > New query > paste `supabase/schema.sql` > Run.
3. Authentication > Providers: keep Email enabled. For quick testing you can turn off "Confirm email".
4. Project Settings > API: copy the Project URL and the anon public key into `config.js`.
5. After you have your Netlify address, set Authentication > URL Configuration > Site URL to it.

## 2. Netlify
Use Git or the CLI (functions need a build step, so plain drag-and-drop of the folder is not enough):
- Git: push this folder to a GitHub repo, then Netlify > Add new site > Import from Git. No build command, publish directory `.`
- CLI: `npm i -g netlify-cli`, then `netlify deploy --prod`

Set these under Site configuration > Environment variables:
- `ANTHROPIC_API_KEY` your key from console.anthropic.com
- `SUPABASE_URL` and `SUPABASE_ANON_KEY` same values as in `config.js` (the function uses them to check the user is signed in)
- `ANTHROPIC_MODEL` optional, defaults to `claude-sonnet-5-5`
- To use Gemini instead: set `AI_PROVIDER` to `gemini`, `GEMINI_API_KEY` to your key from aistudio.google.com, and optionally `GEMINI_MODEL` (default `gemini-2.5-flash`)

Redeploy after adding variables. Test locally with `netlify dev`.

## Notes
- Leave `config.js` empty to run without login (data stays in the browser, the AI still needs the function).
- "Delete my data" removes the saved profile row. Deleting the login itself is done in Supabase > Authentication > Users.
- Add formulas by copying an entry in `formulas-extra.js`. The app self-tests each one on load (hand value plus every rearrangement), shown at the top of the page.
- Self-tests prove a formula is internally consistent, not that it is the right formula. Check against your textbook before exams.
- The syllabus presets are starter outlines, not official university syllabi.
- Consider a spending limit on your Anthropic account, since signed-in users can call the AI.
