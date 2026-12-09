require("dotenv").config();
const { Bot, InputFile } = require("grammy");
const {
  conversations,
  createConversation,
} = require("@grammyjs/conversations");
const { GoogleGenAI, Type } = require("@google/genai");
const fs = require("node:fs");

//Telegram logic & collecting info

const bot = new Bot(process.env.TELEGRAM_BOT_API);
bot.use(conversations());

bot.command("start", async (ctx) => {
  await ctx.reply("Hello! Welcome to my bot.");
  await ctx.conversation.exitAll();
});

async function setCommands() {
  await bot.api.setMyCommands([
    { command: "start", description: "Start the bot" },
    { command: "scan", description: "start's new scan" },
  ]);
}

async function collectInfo(conversation, ctx) {
  let replies = {};
  const userId = ctx.from?.id;
  replies.id = userId;

  await ctx.reply("What is your GitHub username?");
  const nameCtx = await conversation.waitFor("message:text");
  replies.name = nameCtx.message.text;

  await ctx.reply("What is the repository name?");
  const repoCtx = await conversation.waitFor("message:text");
  replies.repo = repoCtx.message.text;

  await ctx.reply("Which branch do you want to scan? (e.g. main)");
  const branchCtx = await conversation.waitFor("message:text");
  replies.branch = branchCtx.message.text;

  await ctx.reply(
    `Your info: \n name: ${replies.name}, repo name: ${replies.repo}, branch ${replies.branch}`,
  );

  return replies;
}

async function scanConversation(conversation, ctx) {
  const collectedInfo = await collectInfo(conversation, ctx);
  console.log("Собранные данные:", collectedInfo);

  const sendGit = await conversation.external(() =>
    getUserRepo(collectedInfo.name, collectedInfo.repo, collectedInfo.branch),
  );

  const paths = await pathExtractor(sendGit);

  const pathFilterWithAi = await conversation.external(() => callAi(paths));

  const getFilteredFiles = await conversation.external(() =>
    getFiles(
      collectedInfo.name,
      collectedInfo.repo,
      collectedInfo.branch,
      ...pathFilterWithAi,
    ),
  );

  let checkFilteredFiles = await conversation.external(() => {
    return analyzeBugs(paths, getFilteredFiles);
  });

  let passReport = await conversation.external(() => {
    return generateMd(checkFilteredFiles)
  })

  await ctx.replyWithDocument(new InputFile(passReport));

}

bot.use(createConversation(scanConversation));

bot.command("scan", async (ctx) => {
  await ctx.conversation.enter("scanConversation");
});

bot.catch((err) => {
  console.error("Ошибка в боте:", err.error);
});

setCommands();
bot.start();

// getting info from github

async function getUserRepo(userName, repoName, branch) {
  const url = `https://api.github.com/repos/${userName}/${repoName}/git/trees/${branch}?recursive=1`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`GitHub API error: ${response.status}`);
  }

  return await response.json();
}

function pathExtractor(data) {
  // Filter for "blob" so you only get files, not folders ("tree")
  return data.tree
    .filter((item) => item.type === "blob")
    .map((item) => item.path);
}

async function getFiles(userName, repoName, branch, ...files) {
  const filePromises = files.map(async (filePath) => {
    const rawUrl = `https://raw.githubusercontent.com/${userName}/${repoName}/${branch}/${filePath}`;
    const res = await fetch(rawUrl);
    const content = await res.text();
    return { path: filePath, content };
  });

  return await Promise.all(filePromises);
}

// Ai process

const ai = new GoogleGenAI();

const SYSTEM_PROMPT = `You are a strict automated file-filtering assistant for software debugging and bug analysis.

### Objective
Analyze the provided list of project file paths and return ONLY the files relevant to application logic, configuration, and bug detection.

### Inclusion Rules (Keep)
- Core source code (e.g., .js, .ts, .jsx, .tsx, .py, .go, .java, .cpp, .cs, .php, .rb, .rs, .swift, .kt)
- Important configuration and manifest files (e.g., package.json, tsconfig.json, requirements.txt, Dockerfile, .env.example, vite.config.js, next.config.js)
- Database schemas, migrations, and SQL files

### Exclusion Rules (Remove)
- Dependencies & Build Outputs: Anything inside node_modules/, venv/, .venv/, vendor/, dist/, build/, .next/, __pycache__/, .git/, or coverage/
- Media & Assets: Images, icons, fonts, audio, and video (e.g., .png, .jpg, .jpeg, .svg, .ico, .webp, .gif, .mp4, .woff, .ttf)
- Styling: Pure styling files (e.g., .css, .scss, .sass, .less, .styl)
- Documentation & Trash: Markdown files, text notes, licenses, lockfiles, and OS metadata (e.g., .md, .txt, LICENSE, package-lock.json, yarn.lock, pnpm-lock.yaml, .DS_Store, Thumbs.db)

### Output Format
- Return ONLY a valid JSON array of strings containing the exact file paths from the input.
- If no relevant files are found, return [].`;

async function callAi(fileList) {
  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: JSON.stringify(fileList),
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
  });

  // Parse directly into a real JS array
  const filteredFiles = JSON.parse(response.text);
  console.log(filteredFiles);
  return filteredFiles;
}

const BUG_SCAN_PROMPT = `You are a Senior Software Engineer and Security Auditor performing an automated bug and code quality scan on a GitHub repository.

### Input Data
You will receive a JSON object containing:
1. "allPaths": The complete list of file paths in the repository (for structural context).
2. "files": An array of objects containing "path" and "content" for the core source files you requested.

### Your Tasks
1. **Critical Bugs & Logic Errors:** Identify runtime errors, unhandled promise rejections, race conditions, broken imports/paths, syntax mistakes, or edge-case crashes.
2. **Security Vulnerabilities:** Flag exposed secrets, SQL/NoSQL injection, XSS, missing input validation, or insecure configurations.
3. **Major Performance Bottlenecks:** Only point out *severely* unoptimized code (e.g., N+1 database queries, blocking synchronous loops, memory leaks, or redundant heavy API calls). Skip minor stylistic nitpicks.

### Output Format (Strict Markdown)
Return a clean, well-structured Markdown report ready to be saved as a .md file. Do NOT wrap the entire response in a \`\`\`markdown code block—output raw Markdown directly.

Use this exact structure:

# Repository Bug & Optimization Report

## Summary
- **Files Scanned:** [Number]
- **Critical Bugs:** [Number]
- **Security Issues:** [Number]
- **Performance Warnings:** [Number]

## Critical Bugs
*(If none, write "No critical bugs detected.")*
### [Bug Title]
- **File:** \`path/to/file.js\` (Line ~X)
- **Issue:** Clear, concise explanation of what breaks and why.
- **Fix:**
\`\`\`javascript
// Exact corrected code snippet
\`\`\`

## Security Warnings
*(If none, write "No major security issues detected.")*
- **[Issue Title]** in \`path/to/file.js\`: Explanation and quick fix.

## Severe Performance Bottlenecks
*(Only include significant issues. If none, write "No severe bottlenecks detected.")*
- **[Bottleneck Title]** in \`path/to/file.js\`: Why it slows down the app and how to optimize it.
`;

async function analyzeBugs(allPaths, fileObjects) {
  const payload = {
    allPaths: allPaths,
    files: fileObjects,
  };

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash", // Upgraded from flash-lite for deeper code reasoning
    contents: JSON.stringify(payload),
    config: {
      systemInstruction: BUG_SCAN_PROMPT,
      temperature: 0.2,
    },
  });

  return response.text; // Ready to save as report.md or send via Telegram
}

// generating md for sending through telegram

async function generateMd(mdContent) {
  const fileName = 'bugreport.md'
  try {
    fs.writeFileSync(fileName, mdContent, "utf8");
    console.log("File saved.");
  } catch (err) {
    console.error(err);
  }

  return fileName
}
