# Necron Wars — Warhammer 40,000 Learning App

A mobile-first web app for learning the Warhammer 40,000 11th Edition core rules, built around a Necrons theme.

## Features

- 🧭 **Learning Path** — The home screen: short lessons, drills, practice, checkpoints and battles in order, always with one clear next step
- 🔁 **Spaced Review** — Rules come back after 1, 3, 7, 14 and 30 days. Anything you miss comes back straight away
- 🗺️ **Tabletop Battle** — Move units on a board, hold objectives, and roll your own saves against an enemy that takes real turns
- 🎯 **Training Drills** — A hands-on exercise for each of the 9 lessons
- 🧠 **Quiz Mode** — 60 questions across 10 categories, with explanations and XP rewards
- 🎲 **Dice Simulator** — A simpler battle with no board, where you can enter your own dice results
- 📖 **Rules Reference** — Fast searchable reference for every core rule
- 🏆 **Dynasty Honours** — 17 achievement badges to unlock
- ⬆️ **10 Player Levels** — From Dormant Warrior to The Silent King

## Getting Started (Local)

Open `index.html` directly in a browser, or serve it:

```bash
cd warhammer-app
python3 -m http.server 8080
# Then open http://localhost:8080
```

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository
2. Go to Settings → Pages
3. Set source to **main branch**, root folder
4. Your app will be live at `https://yourusername.github.io/your-repo-name/`

## Editing on Your Phone

Since this is plain HTML/CSS/JS with no build step, you can edit any file directly in GitHub's web editor or the GitHub mobile app.

To add quiz questions, edit `data.js` and add to the `QUIZ_QUESTIONS` array.

## Tests

```bash
node --test tests/engine.test.js tests/path.test.js
```

## Based On

Warhammer 40,000 11th Edition Core Rules (© Games Workshop)
