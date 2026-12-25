import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { findMongod } from "./mongod-path.mjs";
dotenv.config({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
  quiet: true,
});
const dataDirectory = path.resolve(
  fileURLToPath(new URL("../.local-data/mongo", import.meta.url)),
);
// Existing local data directories keep the replica set configured in .env.
const configuredUri = process.env.MONGODB_URI;
const replicaSet = configuredUri?.startsWith("mongodb://127.0.0.1:27018/")
  ? new URL(configuredUri).searchParams.get("replicaSet") ||
    "thehometownkart-rs"
  : "thehometownkart-rs";
const localUri = "mongodb://127.0.0.1:27018/?directConnection=true";

async function localDatabaseIsRunning() {
  const probe = new MongoClient(localUri, { serverSelectionTimeoutMS: 1000 });
  try {
    await probe.connect();
    const admin = probe.db("admin");
    const { parsed } = await admin.command({ getCmdLineOpts: 1 });
    const { setName } = await admin.command({ hello: 1 });
    if (parsed.storage?.dbPath !== dataDirectory || setName !== replicaSet)
      throw new Error(
        "Port 27018 belongs to another process. Refusing to modify it.",
      );
    return true;
  } catch (error) {
    if (error.cause?.cause?.code === "ECONNREFUSED") return false;
    throw error;
  } finally {
    await probe.close();
  }
}

if (await localDatabaseIsRunning()) {
  console.log(
    "TheHometownKart MongoDB is already running on port 27018. Use the existing instance.",
  );
} else {
  await startLocalDatabase();
}

async function startLocalDatabase() {
  await fs.mkdir(dataDirectory, { recursive: true });
  const mongod = spawn(
    findMongod(),
    [
      "--dbpath",
      dataDirectory,
      "--port",
      "27018",
      "--bind_ip",
      "127.0.0.1",
      "--replSet",
      replicaSet,
      "--logpath",
      path.join(dataDirectory, "mongod.log"),
      "--logappend",
    ],
    { stdio: "ignore", windowsHide: true },
  );
  mongod.on("error", (error) => {
    console.error(
      "Cannot start mongod. Install MongoDB Community Server or set MONGOD_PATH in .env.",
    );
    process.exitCode = 1;
  });
  let exited = false;
  mongod.on("exit", (code) => {
    exited = true;
    if (code) {
      console.error(
        "MongoDB stopped. Check .local-data/mongo/mongod.log for a port or data-directory conflict.",
      );
      process.exitCode = 1;
    }
  });
  const client = new MongoClient(localUri, { serverSelectionTimeoutMS: 1000 });
  let connected = false;
  for (let i = 0; i < 30 && !exited; i++) {
    try {
      await client.connect();
      connected = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!connected) {
    mongod.kill();
    throw new Error("Local MongoDB did not start.");
  }
  try {
    const status = await client.db("admin").command({ serverStatus: 1 });
    if (Number(status.pid) !== mongod.pid)
      throw new Error(
        "Port 27018 belongs to another process. Refusing to modify it.",
      );
    const hello = await client.db("admin").command({ hello: 1 });
    if (hello.setName && hello.setName !== replicaSet)
      throw new Error(
        "Unexpected replica set on port 27018. Refusing to modify it.",
      );
    if (!hello.setName)
      await client.db("admin").command({
        replSetInitiate: {
          _id: replicaSet,
          members: [{ _id: 0, host: "127.0.0.1:27018" }],
        },
      });
    console.log(
      "Persistent local MongoDB replica set ready on port 27018. Keep this terminal open. Data: .local-data/mongo",
    );
  } catch (error) {
    mongod.kill();
    throw error;
  } finally {
    await client.close();
  }
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    mongod.kill();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
