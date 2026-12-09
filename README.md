# AI GitHub Bug Scanner Telegram Bot

An automated Telegram bot powered by **Google Gemini** and **grammY** that scans public GitHub repositories, filters out non-logic assets, audits the core source code for bugs, security risks, and severe performance bottlenecks, and delivers a downloadable Markdown (`.md`) report directly in Telegram.

## Features
- **Smart File Filtering:** Uses Gemini to automatically filter out images, CSS, lockfiles, and `node_modules`, scanning only core logic and configuration files.
- **Deep Bug & Security Audit:** Detects runtime errors, broken imports, unhandled promises, security flaws, and major performance bottlenecks.
- **Downloadable `.md` Report:** Sends a structured `bug-report.md` document directly in chat, bypassing Telegram's 4,096-character message limit.

## Tech Stack
- **Runtime:** Node.js (v18+ recommended)
- **Telegram Framework:** [grammY](https://grammy.dev) (`@grammyjs/conversations`)
- **AI Engine:** [Google Gen AI SDK](https://npmjs.com) (`gemini-3.5-flash` & `gemini-3.5-flash-lite`)

---

## Setup & Installation

### 1. Clone the repository
```bash
git clone https://github.com
cd your-repo-name
```

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment variables
Create a `.env` file in the root directory and add your API keys:

```env
TELEGRAM_BOT_TOKEN=your_telegram_bot_token_here
GEMINI_API_KEY=your_google_gemini_api_key_here
```

* **Telegram Bot Token:** Get one from [@BotFather](https://t.me) on Telegram.
* **Gemini API Key:** Generate one in [Google AI Studio](https://google.com). *(Note: `@google/genai` automatically reads `GEMINI_API_KEY` from your environment).*

### 4. Start the bot
```bash
npm start
```
*(Or run directly with `node app.js`)*

---

## Usage
1. Open your bot in Telegram and send `/start` (or your scan command).
2. Follow the prompts to enter the GitHub **username/owner**, **repository name**, and **branch**.
3. Wait a few seconds while the bot fetches the repository tree, filters relevant source files, and runs the AI audit.
4. Download and open the generated `bug-report.md` file.

## Project Structure
```text
├── app.js           # Main Telegram bot & conversation flow
├── package.json     # Dependencies and start scripts
├── .env             # API keys (ignored by Git)
└── README.md        # Project documentation
```

## License
MIT
