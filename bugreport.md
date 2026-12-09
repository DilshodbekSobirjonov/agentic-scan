# Repository Bug & Optimization Report

## Summary
- **Files Scanned:** 8
- **Critical Bugs:** 3
- **Security Issues:** 2
- **Performance Warnings:** 1

## Critical Bugs

### Unhandled Error Catch Blocks Hanging HTTP Requests
- **File:** `app.js` (Lines 24-52)
- **Issue:** All route handlers (`/`, `/delete-item`, `/add-plan`) wrap database calls in `try...catch` blocks that log the error to `console.log`, but fail to send a response back to the client (`res.status(500)...`). If an error occurs (such as an invalid MongoDB `ObjectId`), the client HTTP request hangs indefinitely until timeout.
- **Fix:**
```javascript
app.post("/delete-item", async (req, res) => {
  try {
    const id = req.body.id;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ state: "fail", message: "Invalid ID format" });
    }
    await db.collection("plan").deleteOne({ _id: new ObjectId(id) });
    res.json({ state: "success" });
  } catch (err) {
    console.error('Error deleting item:', err);
    res.status(500).json({ state: "error", message: "Server error occurred" });
  }
});
```

### Invalid Package Entry Point Throwing Runtime Error
- **File:** `package.json` (Line 5) / `script.js`
- **Issue:** `package.json` specifies `"main": "script.js"`. However, `script.js` contains client-side browser DOM manipulation code (`document.querySelector`, `axios`). Running `node .` or referencing the package entry point in Node.js will fail with `ReferenceError: document is not defined`.
- **Fix:**
In `package.json`:
```json
{
  "name": "lesson-4",
  "version": "1.0.0",
  "description": "",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js"
  }
}
```

### Asynchronous Export Race Condition & Circular Dependency
- **File:** `server.js` (Line 19) & `app.js` (Lines 4-5)
- **Issue:** `server.js` sets `module.exports = client` inside an asynchronous database connection callback and then requires `./app`. Meanwhile, `app.js` immediately attempts `const client = require('./server')` and calls `client.db()` at top-level module load time. If `app.js` is required anywhere prior to connection completion, `client` will be `undefined`, crashing the app with `TypeError: client.db is not a function`.
- **Fix:**
Separate database initialization from Express application loading. Pass `db` instance via Express application locals or standard database module connection singleton.
```javascript
// server.js
const http = require("http");
const mongodb = require("mongodb");
const app = require("./app");

const connectionString = process.env.MONGODB_URI;

mongodb.connect(connectionString, { useNewUrlParser: true, useUnifiedTopology: true }, (err, client) => {
  if (err) {
    console.error("ERROR connecting to MongoDB:", err);
    process.exit(1);
  }
  
  app.locals.db = client.db();
  const server = http.createServer(app);
  const PORT = process.env.PORT || 3004;
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
});
```

---

## Security Warnings

- **Exposed Database Credentials** in `server.js` (Line 6): The MongoDB Atlas URI containing cleartext database username and password (`dilshodbeksobirjonov2_db_user:nErhZtng...`) is hardcoded into source control. Anyone with access to this repository can read, modify, or delete database contents. Move connection strings into a `.env` file managed with `dotenv` and add `.env` to `.gitignore`.

- **DOM Cross-Site Scripting (XSS)** in `public/script/script.js` (Line 13) & `script.js` (Line 14): User-supplied input (`item.plan`) is directly interpolated into raw HTML strings and inserted into the DOM using `insertAdjacentHTML`. If a user submits input containing malicious HTML tags or attribute breakouts (e.g. `"><script>alert(1)</script>`), arbitrary script execution can occur. Sanitize user inputs or populate element text content safely using `document.createElement` and `textContent`.

---

## Severe Performance Bottlenecks

- **Unvalidated Input Persistence & Redundant Root Script File** in `app.js` (Line 41) & `script.js`:
  1. `app.post('/add-plan')` accepts any user payload without validation or trimming, allowing empty strings or arbitrary large strings to be stored directly in MongoDB.
  2. Root file `script.js` is a duplicate of `public/script/script.js`. Having identical scripts in multiple locations causes confusion, bloats repository footprint, and increases drift risk. Remove the root `script.js` file.