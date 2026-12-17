# NET Vocabulary Dashboard

Static site (no build step). Files: index.html, app.js, words.js.

## Deploy on Vercel
1. Put these files in a Git repo (root of the repo) and push to GitHub.
2. vercel.com -> Add New Project -> import the repo -> Framework "Other" -> Deploy.
3. Open the link. Progress is saved in that browser's localStorage (one device).

## Adding or enriching words
Words live in words.js. Each entry needs id, word, definition. To enrich a word add:
synonyms[], antonyms[], urdu, pronunciation, example, origin, breakdown, urduRoot, connection, memoryTrick.
Words with synonyms get synonym/antonym questions; the rest get meaning questions.
