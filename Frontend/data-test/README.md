# LaunchGate data test

A simple web page for checking the LaunchGate data. It reads everything live from the LaunchGate API on the uni server and shows how it all links together: products, gates, sign-offs, people and permissions. It also runs automatic checks on the data and the permission rules.

---

## What you need

- **The uni VPN**: the API is on the uni server (`10.244.135.57`), which you can only reach through the VPN.
- **Python 3**, to run a small local web server. Install it from [python.org](https://www.python.org/downloads/) and tick **"Add python.exe to PATH"** during setup. Check it works with `python --version`.
- **VS Code** (or any terminal) and a browser: Chrome or Edge.

---

## Start it

1. Connect to the **uni VPN**.
2. In VS Code, open this folder: **File → Open Folder → `launchgate-data-test`**.
3. Open a terminal: **Terminal → New Terminal**.
4. Start the web server:
   ```
   python -m http.server 8080
   ```
   If Windows asks whether to allow Python through the firewall, click **Allow**.
5. Open **http://localhost:8080** in your browser.

To stop it, click in the terminal and press **Ctrl+C**.

The line under the menu should say **Data: live from http://10.244.135.57:8000**. That means you're seeing the live data.

---

## Using the page

**View as** (top right) picks who you are. Every page then shows only what that person is allowed to see. For example, an engineer can't open products from another product line, and never sees costs or prices.

Every product ID, person and site is a link to its own page.

| Page | What it shows |
|---|---|
| **Products** | Every product the chosen person can see, with its phase, status (red, amber or green), the reason, and the next gate. |
| **Product page** (click an ID) | Everything about one product: its record, how the status was worked out, each gate and who signs it, costs and forecast, technical specs, history, and who can open it. |
| **People** | Everyone, their role, who they report to, and how many products they can see. Click a person for their sign-offs, proxies and permissions. |
| **Gates and commitments** | Gates coming up, soonest first, with who must sign and any proxy covering that date. Below that, each product line's yearly target against the products due to reach Volume Production. |
| **Data checks** | 17 automatic checks that the data links up and follows the gate rules. A ✓ means no problems. |
| **Permission tests** | 20 tests of the permission rules, each compared with the expected result. |
| **Raw sheets** | Any table in full, with IDs as links. Pick one from the list. |

**Status colours** always come with a shape: ■ Red, ▲ Amber, ● Green, – no status.

---

## If something goes wrong

| Problem | Fix |
|---|---|
| "Couldn't load from the API" | Check the VPN is connected, then open http://10.244.135.57:8000/docs. If that doesn't load, the API is down or the VPN isn't working. |
| `'python' is not recognized` or the Microsoft Store opens | Use `py -m http.server 8080` instead, or reinstall Python from python.org with **"Add python.exe to PATH"** ticked. |
| `[WinError 10048]` (port in use) | The server is already running in another terminal. Stop it with Ctrl+C, or use another port: `python -m http.server 8081`, then open http://localhost:8081. |
| The terminal can't find the files | You're in the wrong folder. Open the `launchgate-data-test` folder in VS Code (step 2) and start a new terminal. |
| The page is blank or doesn't update | Reload with **Ctrl+F5** to skip the browser's cache. |
| A check fails | Open **Data checks** to see which records are wrong. Someone has changed data on the server that breaks a rule. |

---

## Files

| File | What it does |
|---|---|
| `index.html` | The page. |
| `styles.css` | How the page looks. |
| `api.js` | Gets the data from the API, then loads the rest of the code. The API address is at the top. |
| `lib.js` | Shared helpers, and `calc()`, which works out each product's red, amber or green status. |
| `permissions.js` | Who can see and sign what, plus the 20 permission tests. |
| `checks.js` | The 17 data checks. |
| `app.js` | The pages. Each page is one function, e.g. `productsPage()`. |
| `fixtures.js` | The expected results the checks and tests compare against. Don't edit by hand. |

**Reading the code:** start with `lib.js`, then `permissions.js`, then `app.js`. Each file starts with a note on what it does, and sections are marked `// ---------- Name ----------`.

---

## Good to know

- **The permission rules run in the browser here**, because the API doesn't have a login yet. In the finished app they must run on the server, so nobody is ever sent data they aren't allowed to see.
- **The checks use 1 December 2026 as "today"**, the date the sample data is current to (`as_of_date` in Thresholds).
