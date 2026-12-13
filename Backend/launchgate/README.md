# LaunchGate Backend

This is the server-side application for LaunchGate. It stores all product, gate approval, financial, and user data in a database and serves it to the web interface.

## How It Is Organized

* **`app/models.py` (The Database Structure)**
  Defines the tables where information is saved—such as products, gate review stages, financial numbers, forecasts, technical specs, sites, and user roles.

* **`app/seed.py` (The Excel Importer)**
  Runs automatically when the server starts. It reads the sample data Excel spreadsheets, cleans up messy formatting (like extra spaces, blank cells, or "Yes/No" text), and loads the data into the database.

* **`app/main.py` (The Web API)**
  Connects the database to the front-end webpage. It handles incoming requests (like loading the product list, creating a new product, or updating a status), checks that submitted data is valid, and sends back clean results.

* **`data/launchgate.db` (The Database File)**
  The actual file on the server where all records are saved. Because it lives outside the app container, saved data stays safe whenever code is updated

---

## Running & Updating the Server

**Start or apply code updates:**
```bash
docker compose up --build -d