// Starts the FastAPI backend with the project's virtualenv, on Windows or Unix.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const backend = join(process.cwd(), "backend");
const python = [
  join(backend, ".venv", "Scripts", "python.exe"),
  join(backend, ".venv", "bin", "python"),
].find(existsSync);

if (!python) {
  console.error(
    "backend/.venv not found. Create it once:\n" +
      "  cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt"
  );
  process.exit(1);
}

const child = spawn(
  python,
  [
    "-m",
    "uvicorn",
    "app.main:app",
    "--host",
    "127.0.0.1",
    "--port",
    "8000",
    "--reload",
    "--no-server-header",
  ],
  { cwd: backend, stdio: "inherit" }
);
child.on("exit", (code) => process.exit(code ?? 0));
