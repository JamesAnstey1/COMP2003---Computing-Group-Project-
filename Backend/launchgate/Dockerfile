# Start from an official, lightweight Python 3.12 Linux image
FROM python:3.12-slim

# Set the working directory inside the container to /app
WORKDIR /app

# Copy requirements first so Docker caches installed packages between code edits
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the FastAPI application code and the Excel datasets into the image
COPY app ./app
COPY data ./data

# Document that the backend container listens on port 8000
EXPOSE 8000

# Start the FastAPI app via Uvicorn
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
